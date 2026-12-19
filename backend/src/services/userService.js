const {
  DeleteCommand,
  GetCommand,
  PutCommand,
  UpdateCommand,
} = require('@aws-sdk/lib-dynamodb');
const {
  TABLE_NAMES,
  getDynamoDocClient,
  isDynamoConnectivityError,
  markDynamoUnavailable,
} = require('../config/dynamoClient');

const memoryUsers = new Map();
const patientCounters = {
  C: 0,
  N: 0,
  T: 0,
  R: 0,
  E: 0,
};

function resolvePatientPrefix({ specialty = null, bedType = null } = {}) {
  switch (String(specialty || '').toLowerCase()) {
    case 'cardiac':
      return 'C';
    case 'neuro':
      return 'N';
    case 'trauma':
      return 'T';
    case 'respiratory':
      return 'R';
    default:
      break;
  }

  switch (String(bedType || '').toLowerCase()) {
    case 'emergency':
    case 'icu':
    case 'normal':
    default:
      return 'E';
  }
}

/**
 * Generates patientId strictly on BOOK BED or WAITLIST:
 *   C0001 (Cardiac), N0001 (Neuro), T0001 (Trauma), R0001 (Respiratory), E0001 (General)
 */
function generatePatientId({ specialty = null, bedType = null } = {}) {
  const prefix = resolvePatientPrefix({ specialty, bedType });
  patientCounters[prefix] = (patientCounters[prefix] || 0) + 1;
  return `${prefix}${String(patientCounters[prefix]).padStart(4, '0')}`;
}

async function upsertUserOnLogin({
  userId,
  email = '',
  phone = '',
  name = 'JeevanSetu User',
  givenName = '',
  familyName = '',
  picture = '',
  authProvider = 'google',
}) {
  const normalizedUserId = String(userId);
  const nowIso = new Date().toISOString();
  const resolvedName = (name || '').trim() || phone || email || 'JeevanSetu User';
  const resolvedGivenName = (givenName || '').trim() || resolvedName.split(' ')[0];

  const existing = memoryUsers.get(normalizedUserId);
  // Strictly omit patientId, linkedNINId, and activeBooking on sign-in
  const userRecord = {
    userId: normalizedUserId,
    id: normalizedUserId,
    authProvider,
    createdAt: existing?.createdAt || nowIso,
    email: email || existing?.email || '',
    name: resolvedName,
    givenName: resolvedGivenName,
    familyName: familyName || existing?.familyName || '',
    lastLoginAt: nowIso,
    phone: phone || existing?.phone || '',
    picture: picture || existing?.picture || '',
  };

  if (existing?.patientId) {
    userRecord.patientId = existing.patientId;
  }
  if (existing?.linkedNINId) {
    userRecord.linkedNINId = existing.linkedNINId;
  }
  if (existing?.activeBooking) {
    userRecord.activeBooking = existing.activeBooking;
  }
  if (existing?.activeWaitlist) {
    userRecord.activeWaitlist = existing.activeWaitlist;
  }

  memoryUsers.set(normalizedUserId, userRecord);

  const client = getDynamoDocClient();
  if (client) {
    try {
      const existingRemote = await client
        .send(
          new GetCommand({
            TableName: TABLE_NAMES.USERS,
            Key: { userId: normalizedUserId },
          })
        )
        .catch((err) => {
          if (isDynamoConnectivityError(err)) {
            markDynamoUnavailable(err);
          }
          return null;
        });

      const itemToSave = {
        ...userRecord,
        createdAt: existingRemote?.Item?.createdAt || userRecord.createdAt,
      };
      if (existingRemote?.Item?.patientId) {
        itemToSave.patientId = existingRemote.Item.patientId;
      }
      if (existingRemote?.Item?.linkedNINId) {
        itemToSave.linkedNINId = existingRemote.Item.linkedNINId;
      }
      if (existingRemote?.Item?.activeBooking) {
        itemToSave.activeBooking = existingRemote.Item.activeBooking;
      }
      if (existingRemote?.Item?.activeWaitlist) {
        itemToSave.activeWaitlist = existingRemote.Item.activeWaitlist;
      }

      if (getDynamoDocClient()) {
        await client.send(
          new PutCommand({
            TableName: TABLE_NAMES.USERS,
            Item: itemToSave,
          })
        );
        memoryUsers.set(normalizedUserId, itemToSave);
        return itemToSave;
      }
    } catch (err) {
      if (isDynamoConnectivityError(err)) {
        markDynamoUnavailable(err);
      } else {
        console.warn('[userService] DynamoDB JeevanSetu_Users upsert fallback:', err.message);
      }
    }
  }

  return userRecord;
}

/**
 * Generates patientId on booking and saves patientId, linkedNINId, activeBooking on JeevanSetu_Users.
 */
async function assignBookingToUser(
  userId,
  { specialty = null, bedType = null, linkedNINId, activeBooking }
) {
  const patientId = generatePatientId({ specialty, bedType });
  if (!userId) {
    return patientId;
  }

  const normalizedUserId = String(userId);
  const nowIso = new Date().toISOString();
  const bookingPayload = {
    ...activeBooking,
    patientId,
  };

  const existing = memoryUsers.get(normalizedUserId);
  if (existing) {
    memoryUsers.set(normalizedUserId, {
      ...existing,
      patientId,
      linkedNINId: String(linkedNINId),
      activeBooking: bookingPayload,
      updatedAt: nowIso,
    });
  }

  const client = getDynamoDocClient();
  if (client) {
    try {
      await client.send(
        new UpdateCommand({
          TableName: TABLE_NAMES.USERS,
          Key: { userId: normalizedUserId },
          UpdateExpression: 'SET #pid = :pid, #lnin = :nin, #ab = :ab, #upd = :upd',
          ExpressionAttributeNames: {
            '#pid': 'patientId',
            '#lnin': 'linkedNINId',
            '#ab': 'activeBooking',
            '#upd': 'updatedAt',
          },
          ExpressionAttributeValues: {
            ':pid': patientId,
            ':nin': String(linkedNINId),
            ':ab': bookingPayload,
            ':upd': nowIso,
          },
        })
      );
    } catch (err) {
      if (isDynamoConnectivityError(err)) {
        markDynamoUnavailable(err);
      } else {
        console.warn('[userService] Failed to save activeBooking:', err.message);
      }
    }
  }

  return patientId;
}

/**
 * Generates patientId on waitlist and saves patientId, linkedNINId, activeWaitlist on JeevanSetu_Users.
 */
async function assignWaitlistToUser(
  userId,
  { specialty = null, bedType = null, linkedNINId, activeWaitlist }
) {
  const patientId = generatePatientId({ specialty, bedType });
  if (!userId) {
    return patientId;
  }

  const normalizedUserId = String(userId);
  const nowIso = new Date().toISOString();
  const waitlistPayload = {
    ...activeWaitlist,
    patientId,
  };

  const existing = memoryUsers.get(normalizedUserId);
  if (existing) {
    memoryUsers.set(normalizedUserId, {
      ...existing,
      patientId,
      linkedNINId: String(linkedNINId),
      activeWaitlist: waitlistPayload,
      updatedAt: nowIso,
    });
  }

  const client = getDynamoDocClient();
  if (client) {
    try {
      await client.send(
        new UpdateCommand({
          TableName: TABLE_NAMES.USERS,
          Key: { userId: normalizedUserId },
          UpdateExpression: 'SET #pid = :pid, #lnin = :nin, #aw = :aw, #upd = :upd',
          ExpressionAttributeNames: {
            '#pid': 'patientId',
            '#lnin': 'linkedNINId',
            '#aw': 'activeWaitlist',
            '#upd': 'updatedAt',
          },
          ExpressionAttributeValues: {
            ':pid': patientId,
            ':nin': String(linkedNINId),
            ':aw': waitlistPayload,
            ':upd': nowIso,
          },
        })
      );
    } catch (err) {
      if (isDynamoConnectivityError(err)) {
        markDynamoUnavailable(err);
      } else {
        console.warn('[userService] Failed to save activeWaitlist:', err.message);
      }
    }
  }

  return patientId;
}

/**
 * Clears patientId, linkedNINId, and activeBooking when a bed hold is released or expires.
 */
async function clearUserBookingLink(userId) {
  if (!userId) return;
  const normalizedUserId = String(userId);

  const existing = memoryUsers.get(normalizedUserId);
  if (existing) {
    const nextUser = { ...existing };
    delete nextUser.patientId;
    delete nextUser.linkedNINId;
    delete nextUser.activeBooking;
    memoryUsers.set(normalizedUserId, nextUser);
  }

  const client = getDynamoDocClient();
  if (client) {
    try {
      await client.send(
        new UpdateCommand({
          TableName: TABLE_NAMES.USERS,
          Key: { userId: normalizedUserId },
          UpdateExpression: 'REMOVE #pid, #lnin, #ab',
          ExpressionAttributeNames: {
            '#pid': 'patientId',
            '#lnin': 'linkedNINId',
            '#ab': 'activeBooking',
          },
        })
      );
    } catch (err) {
      if (isDynamoConnectivityError(err)) {
        markDynamoUnavailable(err);
      } else if (err?.name !== 'ValidationException') {
        console.warn('[userService] Failed to remove booking link:', err.message);
      }
    }
  }
}

function getUserById(userId) {
  if (!userId) return null;
  return memoryUsers.get(String(userId)) || null;
}

async function getUserByIdAsync(userId) {
  if (!userId) return null;
  const normalizedUserId = String(userId);
  const local = memoryUsers.get(normalizedUserId);
  if (local) return local;

  const client = getDynamoDocClient();
  if (client) {
    try {
      const res = await client.send(
        new GetCommand({
          TableName: TABLE_NAMES.USERS,
          Key: { userId: normalizedUserId },
        })
      );
      if (res?.Item) {
        memoryUsers.set(normalizedUserId, res.Item);
        return res.Item;
      }
    } catch (err) {
      if (isDynamoConnectivityError(err)) {
        markDynamoUnavailable(err);
      }
    }
  }
  return null;
}

async function deleteUserById(userId) {
  if (!userId) {
    return { deleted: false };
  }
  const normalizedUserId = String(userId);
  memoryUsers.delete(normalizedUserId);

  const client = getDynamoDocClient();
  if (client) {
    try {
      await client.send(
        new DeleteCommand({
          TableName: TABLE_NAMES.USERS,
          Key: { userId: normalizedUserId },
        })
      );
    } catch (err) {
      if (isDynamoConnectivityError(err)) {
        markDynamoUnavailable(err);
      } else {
        console.warn('[userService] DynamoDB delete warning:', err.message);
      }
    }
  }

  console.log(`[AUTH] Deleted user from DynamoDB on sign-out: ${normalizedUserId}`);
  return { deleted: true };
}

function resetMemoryUsers() {
  memoryUsers.clear();
  patientCounters.C = 0;
  patientCounters.N = 0;
  patientCounters.T = 0;
  patientCounters.R = 0;
  patientCounters.E = 0;
}

module.exports = {
  upsertUserOnLogin,
  assignBookingToUser,
  assignWaitlistToUser,
  clearUserBookingLink,
  generatePatientId,
  getUserById,
  getUserByIdAsync,
  deleteUserById,
  resetMemoryUsers,
};
