const {
  GetCommand,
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

function resolveDisplayName({ name, givenName, familyName, email } = {}) {
  const trimmedName = typeof name === 'string' ? name.trim() : '';
  if (trimmedName) return trimmedName;
  const combined = [givenName, familyName]
    .map((part) => (typeof part === 'string' ? part.trim() : ''))
    .filter(Boolean)
    .join(' ');
  if (combined) return combined;
  return typeof email === 'string' ? email.trim() : '';
}

/**
 * Builds an UpdateCommand parameter object dynamically, skipping undefined values
 * and only including ExpressionAttributeNames / ExpressionAttributeValues actually referenced.
 */
function buildUpdateCommandInput(key, { setClauses = [], removeClauses = [], names = {}, values = {} }) {
  const expressionParts = [];
  if (setClauses.length > 0) {
    expressionParts.push(`SET ${setClauses.join(', ')}`);
  }
  if (removeClauses.length > 0) {
    expressionParts.push(`REMOVE ${removeClauses.join(', ')}`);
  }

  const input = {
    TableName: TABLE_NAMES.USERS,
    Key: key,
    UpdateExpression: expressionParts.join(' '),
  };

  if (Object.keys(names).length > 0) {
    input.ExpressionAttributeNames = names;
  }
  if (Object.keys(values).length > 0) {
    input.ExpressionAttributeValues = values;
  }

  return input;
}

/**
 * Appends `if_not_exists` guards for existing profile columns so booking/release
 * can never create a bare JeevanSetu_Users item missing name/email.
 */
function appendProfileIfNotExists({
  setClauses,
  names,
  values,
  userId,
  userProfile,
  nowIso,
}) {
  if (!userProfile) return;

  names['#id'] = 'id';
  values[':id'] = String(userProfile.id || userId);
  setClauses.push('#id = if_not_exists(#id, :id)');

  const resolvedName = resolveDisplayName(userProfile);
  if (resolvedName) {
    names['#name'] = 'name';
    values[':name'] = resolvedName;
    setClauses.push('#name = if_not_exists(#name, :name)');
  }

  const given = typeof userProfile.givenName === 'string' ? userProfile.givenName.trim() : '';
  if (given) {
    names['#gn'] = 'givenName';
    values[':gn'] = given;
    setClauses.push('#gn = if_not_exists(#gn, :gn)');
  }

  const family = typeof userProfile.familyName === 'string' ? userProfile.familyName.trim() : '';
  if (family) {
    names['#fn'] = 'familyName';
    values[':fn'] = family;
    setClauses.push('#fn = if_not_exists(#fn, :fn)');
  }

  const email = typeof userProfile.email === 'string' ? userProfile.email.trim() : '';
  if (email) {
    names['#em'] = 'email';
    values[':em'] = email;
    setClauses.push('#em = if_not_exists(#em, :em)');
  }

  const picture = typeof userProfile.picture === 'string' ? userProfile.picture.trim() : '';
  if (picture) {
    names['#pic'] = 'picture';
    values[':pic'] = picture;
    setClauses.push('#pic = if_not_exists(#pic, :pic)');
  }

  const authProvider =
    typeof userProfile.authProvider === 'string' && userProfile.authProvider.trim()
      ? userProfile.authProvider.trim()
      : 'google';
  names['#ap'] = 'authProvider';
  values[':ap'] = authProvider;
  setClauses.push('#ap = if_not_exists(#ap, :ap)');

  names['#ca'] = 'createdAt';
  values[':ca'] = nowIso;
  setClauses.push('#ca = if_not_exists(#ca, :ca)');

  names['#lla'] = 'lastLoginAt';
  values[':lla'] = nowIso;
  setClauses.push('#lla = if_not_exists(#lla, :lla)');
}

function mergeMemoryProfileDefaults(existing, normalizedUserId, userProfile, nowIso) {
  const base = existing ? { ...existing } : { userId: normalizedUserId };
  if (!userProfile) return base;

  if (!base.id) base.id = String(userProfile.id || normalizedUserId);
  const resolvedName = resolveDisplayName(userProfile);
  if (!base.name && resolvedName) base.name = resolvedName;
  if (!base.givenName && userProfile.givenName) base.givenName = userProfile.givenName;
  if (!base.familyName && userProfile.familyName) base.familyName = userProfile.familyName;
  if (!base.email && userProfile.email) base.email = userProfile.email;
  if (!base.picture && userProfile.picture) base.picture = userProfile.picture;
  if (!base.authProvider) base.authProvider = userProfile.authProvider || 'google';
  if (!base.createdAt) base.createdAt = nowIso;
  if (!base.lastLoginAt) base.lastLoginAt = nowIso;
  return base;
}

/**
 * Updates/creates a user profile row via UpdateCommand using strictly the 15 allowed columns,
 * leaving activeBooking, linkedNINId, patientId, and phone untouched.
 */
async function upsertUserOnLogin({
  userId,
  email = '',
  name = '',
  givenName = '',
  familyName = '',
  picture = '',
  authProvider = 'google',
}) {
  const normalizedUserId = String(userId);
  const nowIso = new Date().toISOString();
  const trimmedEmail = typeof email === 'string' ? email.trim() : '';
  const trimmedGiven = typeof givenName === 'string' ? givenName.trim() : '';
  const trimmedFamily = typeof familyName === 'string' ? familyName.trim() : '';
  const trimmedPicture = typeof picture === 'string' ? picture.trim() : '';
  const resolvedName =
    resolveDisplayName({ name, givenName: trimmedGiven, familyName: trimmedFamily, email: trimmedEmail }) ||
    'JeevanSetu User';
  const resolvedGiven = trimmedGiven || resolvedName.split(' ')[0] || '';

  const existing = memoryUsers.get(normalizedUserId);
  const memoryRecord = {
    ...(existing || {}),
    userId: normalizedUserId,
    id: normalizedUserId,
    authProvider: authProvider || 'google',
    createdAt: existing?.createdAt || nowIso,
    email: trimmedEmail || existing?.email || '',
    name: resolvedName,
    ...(resolvedGiven ? { givenName: resolvedGiven } : {}),
    ...(trimmedFamily ? { familyName: trimmedFamily } : {}),
    ...(trimmedPicture ? { picture: trimmedPicture } : {}),
    lastLoginAt: nowIso,
    updatedAt: nowIso,
  };
  memoryUsers.set(normalizedUserId, memoryRecord);

  const client = getDynamoDocClient();
  if (client) {
    try {
      const setClauses = [
        '#id = :id',
        '#name = :name',
        '#em = :email',
        '#ap = :authProvider',
        '#ca = if_not_exists(#ca, :now)',
        '#lla = :now',
        '#upd = :now',
      ];
      const names = {
        '#id': 'id',
        '#name': 'name',
        '#em': 'email',
        '#ap': 'authProvider',
        '#ca': 'createdAt',
        '#lla': 'lastLoginAt',
        '#upd': 'updatedAt',
      };
      const values = {
        ':id': normalizedUserId,
        ':name': resolvedName,
        ':email': trimmedEmail,
        ':authProvider': authProvider || 'google',
        ':now': nowIso,
      };

      if (resolvedGiven) {
        names['#gn'] = 'givenName';
        values[':gn'] = resolvedGiven;
        setClauses.push('#gn = :gn');
      }
      if (trimmedFamily) {
        names['#fn'] = 'familyName';
        values[':fn'] = trimmedFamily;
        setClauses.push('#fn = :fn');
      }
      if (trimmedPicture) {
        names['#pic'] = 'picture';
        values[':pic'] = trimmedPicture;
        setClauses.push('#pic = :pic');
      }

      const res = await client.send(
        new UpdateCommand({
          ...buildUpdateCommandInput({ userId: normalizedUserId }, { setClauses, names, values }),
          ReturnValues: 'ALL_NEW',
        })
      );
      if (res?.Attributes) {
        memoryUsers.set(normalizedUserId, res.Attributes);
        return res.Attributes;
      }
    } catch (err) {
      if (isDynamoConnectivityError(err)) {
        markDynamoUnavailable(err);
      } else {
        console.warn('[userService] DynamoDB JeevanSetu_Users update fallback:', err.message);
      }
    }
  }

  return memoryRecord;
}

/**
 * Updates lastLoginAt and updatedAt on sign-out without deleting or clearing any profile fields.
 */
async function recordUserSignOut(userId) {
  if (!userId) return { updated: false };
  const normalizedUserId = String(userId);
  const signOutTime = new Date().toISOString();

  const existing = memoryUsers.get(normalizedUserId);
  if (existing) {
    memoryUsers.set(normalizedUserId, {
      ...existing,
      lastLoginAt: signOutTime,
      updatedAt: signOutTime,
    });
  }

  const client = getDynamoDocClient();
  if (client) {
    try {
      await client.send(
        new UpdateCommand(
          buildUpdateCommandInput(
            { userId: normalizedUserId },
            {
              setClauses: ['#lla = :signOutTime', '#upd = :signOutTime'],
              names: {
                '#lla': 'lastLoginAt',
                '#upd': 'updatedAt',
              },
              values: {
                ':signOutTime': signOutTime,
              },
            }
          )
        )
      );
    } catch (err) {
      if (isDynamoConnectivityError(err)) {
        markDynamoUnavailable(err);
      } else {
        console.warn('[userService] DynamoDB sign-out timestamp warning:', err.message);
      }
    }
  }

  return { updated: true, signOutTime };
}

/**
 * Generates patientId on booking and saves patientId, linkedNINId, activeBooking, updatedAt
 * on JeevanSetu_Users via UpdateCommand (with if_not_exists profile guards when available).
 */
async function assignBookingToUser(
  userId,
  { specialty = null, bedType = null, linkedNINId, activeBooking, userProfile = null }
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
  const nextMem = mergeMemoryProfileDefaults(existing, normalizedUserId, userProfile, nowIso);
  memoryUsers.set(normalizedUserId, {
    ...nextMem,
    patientId,
    linkedNINId: String(linkedNINId),
    activeBooking: bookingPayload,
    updatedAt: nowIso,
  });

  const client = getDynamoDocClient();
  if (client) {
    try {
      const setClauses = ['#pid = :pid', '#lnin = :nin', '#ab = :ab', '#upd = :upd'];
      const names = {
        '#pid': 'patientId',
        '#lnin': 'linkedNINId',
        '#ab': 'activeBooking',
        '#upd': 'updatedAt',
      };
      const values = {
        ':pid': patientId,
        ':nin': String(linkedNINId),
        ':ab': bookingPayload,
        ':upd': nowIso,
      };

      appendProfileIfNotExists({
        setClauses,
        names,
        values,
        userId: normalizedUserId,
        userProfile,
        nowIso,
      });

      await client.send(
        new UpdateCommand(
          buildUpdateCommandInput({ userId: normalizedUserId }, { setClauses, names, values })
        )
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
 * Generates patientId on waitlist and updates patientId, linkedNINId, and updatedAt
 * on JeevanSetu_Users via UpdateCommand (strictly within the 15 allowed columns).
 */
async function assignWaitlistToUser(
  userId,
  { specialty = null, bedType = null, linkedNINId, userProfile = null }
) {
  const patientId = generatePatientId({ specialty, bedType });
  if (!userId) {
    return patientId;
  }

  const normalizedUserId = String(userId);
  const nowIso = new Date().toISOString();

  const existing = memoryUsers.get(normalizedUserId);
  const nextMem = mergeMemoryProfileDefaults(existing, normalizedUserId, userProfile, nowIso);
  memoryUsers.set(normalizedUserId, {
    ...nextMem,
    patientId,
    linkedNINId: String(linkedNINId),
    updatedAt: nowIso,
  });

  const client = getDynamoDocClient();
  if (client) {
    try {
      const setClauses = ['#pid = :pid', '#lnin = :nin', '#upd = :upd'];
      const names = {
        '#pid': 'patientId',
        '#lnin': 'linkedNINId',
        '#upd': 'updatedAt',
      };
      const values = {
        ':pid': patientId,
        ':nin': String(linkedNINId),
        ':upd': nowIso,
      };

      appendProfileIfNotExists({
        setClauses,
        names,
        values,
        userId: normalizedUserId,
        userProfile,
        nowIso,
      });

      await client.send(
        new UpdateCommand(
          buildUpdateCommandInput({ userId: normalizedUserId }, { setClauses, names, values })
        )
      );
    } catch (err) {
      if (isDynamoConnectivityError(err)) {
        markDynamoUnavailable(err);
      } else {
        console.warn('[userService] Failed to save waitlist link:', err.message);
      }
    }
  }

  return patientId;
}

/**
 * Removes patientId, linkedNINId, and activeBooking via UpdateCommand and sets updatedAt
 * when a bed hold is released or expires.
 */
async function clearUserBookingLink(userId, userProfile = null) {
  if (!userId) return;
  const normalizedUserId = String(userId);
  const nowIso = new Date().toISOString();

  const existing = memoryUsers.get(normalizedUserId);
  if (existing || userProfile) {
    const nextUser = mergeMemoryProfileDefaults(existing, normalizedUserId, userProfile, nowIso);
    delete nextUser.patientId;
    delete nextUser.linkedNINId;
    delete nextUser.activeBooking;
    nextUser.updatedAt = nowIso;
    memoryUsers.set(normalizedUserId, nextUser);
  }

  const client = getDynamoDocClient();
  if (client) {
    try {
      const setClauses = ['#upd = :upd'];
      const removeClauses = ['#pid', '#lnin', '#ab'];
      const names = {
        '#upd': 'updatedAt',
        '#pid': 'patientId',
        '#lnin': 'linkedNINId',
        '#ab': 'activeBooking',
      };
      const values = {
        ':upd': nowIso,
      };

      appendProfileIfNotExists({
        setClauses,
        names,
        values,
        userId: normalizedUserId,
        userProfile,
        nowIso,
      });

      await client.send(
        new UpdateCommand(
          buildUpdateCommandInput(
            { userId: normalizedUserId },
            { setClauses, removeClauses, names, values }
          )
        )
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
  if (local && local.name && local.email) return local;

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

  return local || null;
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
  recordUserSignOut,
  assignBookingToUser,
  assignWaitlistToUser,
  clearUserBookingLink,
  generatePatientId,
  getUserById,
  getUserByIdAsync,
  resetMemoryUsers,
};
