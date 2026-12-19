const { DynamoDBClient } = require('@aws-sdk/client-dynamodb');
const { DynamoDBDocumentClient, GetCommand, PutCommand } = require('@aws-sdk/lib-dynamodb');
const config = require('../config');

const memoryUsers = new Map();
let docClient = null;

function getDocClient() {
  if (!config.aws.enabled) return null;
  if (!docClient) {
    const client = new DynamoDBClient({
      region: config.aws.region,
      credentials: {
        accessKeyId: config.aws.accessKeyId,
        secretAccessKey: config.aws.secretAccessKey,
      },
    });
    docClient = DynamoDBDocumentClient.from(client);
  }
  return docClient;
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
  const nowIso = new Date().toISOString();
  const resolvedName = (name || '').trim() || phone || email || 'JeevanSetu User';
  const resolvedGivenName = (givenName || '').trim() || resolvedName.split(' ')[0];

  const existing = memoryUsers.get(userId);
  const userRecord = {
    userId,
    id: userId,
    email: email || existing?.email || '',
    phone: phone || existing?.phone || '',
    name: resolvedName,
    givenName: resolvedGivenName,
    familyName: familyName || existing?.familyName || '',
    picture: picture || existing?.picture || '',
    authProvider,
    createdAt: existing?.createdAt || nowIso,
    lastLoginAt: nowIso,
  };

  memoryUsers.set(userId, userRecord);

  const client = getDocClient();
  if (client) {
    try {
      const existingRemote = await client
        .send(
          new GetCommand({
            TableName: config.aws.usersTable,
            Key: { userId },
          })
        )
        .catch(() => null);

      const itemToSave = {
        ...userRecord,
        createdAt: existingRemote?.Item?.createdAt || userRecord.createdAt,
      };

      await client.send(
        new PutCommand({
          TableName: config.aws.usersTable,
          Item: itemToSave,
        })
      );
      return itemToSave;
    } catch (err) {
      console.warn('[userService] DynamoDB Users upsert fallback:', err.message);
    }
  }

  return userRecord;
}

function getUserById(userId) {
  return memoryUsers.get(userId) || null;
}

module.exports = {
  upsertUserOnLogin,
  getUserById,
};
