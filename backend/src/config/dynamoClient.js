const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../../.env') });

const {
  CreateTableCommand,
  DescribeTableCommand,
  DynamoDBClient,
  waitUntilTableExists,
} = require('@aws-sdk/client-dynamodb');
const { DynamoDBDocumentClient } = require('@aws-sdk/lib-dynamodb');

const TABLE_NAMES = Object.freeze({
  USERS: (process.env.DYNAMODB_USERS_TABLE || 'JeevanSetu_Users').trim(),
  HOSPITALS: (process.env.DYNAMODB_HOSPITALS_TABLE || 'JeevanSetu_Hospitals').trim(),
  BEDS: (process.env.DYNAMODB_BEDS_TABLE || 'JeevanSetu_Beds').trim(),
});

const isPlaceholder = (value) => {
  if (!value) return true;
  const trimmed = String(value).trim();
  return (
    trimmed.length === 0 ||
    trimmed.startsWith('your-google-') ||
    trimmed.startsWith('replace-with-') ||
    trimmed.startsWith('your-aws-')
  );
};

function getAwsSettings() {
  const accessKeyId = isPlaceholder(process.env.AWS_ACCESS_KEY_ID)
    ? ''
    : process.env.AWS_ACCESS_KEY_ID.trim();
  const secretAccessKey = isPlaceholder(process.env.AWS_SECRET_ACCESS_KEY)
    ? ''
    : process.env.AWS_SECRET_ACCESS_KEY.trim();
  const region = isPlaceholder(process.env.AWS_REGION)
    ? 'ap-south-1'
    : process.env.AWS_REGION.trim();
  const useDefaultCredentials =
    process.env.AWS_USE_DEFAULT_CREDENTIALS === 'true' ||
    Boolean(process.env.AWS_LAMBDA_FUNCTION_NAME);

  const configured = Boolean((accessKeyId && secretAccessKey && region) || useDefaultCredentials);

  return {
    configured,
    region,
    accessKeyId,
    secretAccessKey,
    useDefaultCredentials,
  };
}

let cachedBaseClient = null;
let cachedDocClient = null;
let dynamoReachable = true;
let ensurePromise = null;
let detectedHospitalSortKey = 'NINId';
let detectedBedPartitionKey = 'NINId';

function isDynamoConnectivityError(err) {
  if (!err) return false;
  const code = String(err.code || err.name || '');
  const message = String(err.message || '');
  return (
    code === 'ENOTFOUND' ||
    code === 'ECONNREFUSED' ||
    code === 'EAI_AGAIN' ||
    code === 'ETIMEDOUT' ||
    code === 'NetworkingError' ||
    code === 'TimeoutError' ||
    code === 'CredentialsProviderError' ||
    code === 'UnrecognizedClientException' ||
    code === 'InvalidSignatureException' ||
    code === 'ExpiredTokenException' ||
    code === 'AccessDeniedException' ||
    message.includes('ENOTFOUND') ||
    message.includes('ECONNREFUSED') ||
    message.includes('Could not load credentials')
  );
}

function markDynamoUnavailable(err) {
  if (dynamoReachable) {
    dynamoReachable = false;
    console.warn(
      '[DDB] DynamoDB unreachable or unauthorized; falling back to in-memory store:',
      err?.message || 'unknown error'
    );
  }
}

function getBaseDynamoClient() {
  const settings = getAwsSettings();
  if (!settings.configured || !dynamoReachable) {
    return null;
  }

  if (!cachedBaseClient) {
    const clientConfig = {
      region: settings.region,
    };
    if (settings.accessKeyId && settings.secretAccessKey) {
      clientConfig.credentials = {
        accessKeyId: settings.accessKeyId,
        secretAccessKey: settings.secretAccessKey,
      };
    }
    cachedBaseClient = new DynamoDBClient(clientConfig);
  }

  return cachedBaseClient;
}

function getDynamoDocClient() {
  const baseClient = getBaseDynamoClient();
  if (!baseClient) {
    return null;
  }

  if (!cachedDocClient) {
    cachedDocClient = DynamoDBDocumentClient.from(baseClient, {
      marshallOptions: {
        removeUndefinedValues: true,
        convertEmptyValues: false,
      },
    });
  }

  return cachedDocClient;
}

const TABLE_DEFINITIONS = [
  {
    TableName: TABLE_NAMES.USERS,
    AttributeDefinitions: [{ AttributeName: 'userId', AttributeType: 'S' }],
    KeySchema: [{ AttributeName: 'userId', KeyType: 'HASH' }],
    BillingMode: 'PAY_PER_REQUEST',
  },
  {
    TableName: TABLE_NAMES.HOSPITALS,
    AttributeDefinitions: [
      { AttributeName: 'city', AttributeType: 'S' },
      { AttributeName: 'NINId', AttributeType: 'S' },
    ],
    KeySchema: [
      { AttributeName: 'city', KeyType: 'HASH' },
      { AttributeName: 'NINId', KeyType: 'RANGE' },
    ],
    BillingMode: 'PAY_PER_REQUEST',
  },
  {
    TableName: TABLE_NAMES.BEDS,
    AttributeDefinitions: [
      { AttributeName: 'NINId', AttributeType: 'S' },
      { AttributeName: 'bed_id', AttributeType: 'S' },
    ],
    KeySchema: [
      { AttributeName: 'NINId', KeyType: 'HASH' },
      { AttributeName: 'bed_id', KeyType: 'RANGE' },
    ],
    BillingMode: 'PAY_PER_REQUEST',
  },
];

async function ensureSingleTable(client, definition) {
  const tableName = definition.TableName;

  try {
    const desc = await client.send(new DescribeTableCommand({ TableName: tableName }));
    if (desc?.Table?.TableStatus !== 'ACTIVE') {
      await waitUntilTableExists({ client, maxWaitTime: 60 }, { TableName: tableName });
    }
    if (tableName === TABLE_NAMES.HOSPITALS && Array.isArray(desc?.Table?.KeySchema)) {
      const rangeAttr = desc.Table.KeySchema.find((k) => k.KeyType === 'RANGE')?.AttributeName;
      if (rangeAttr) detectedHospitalSortKey = rangeAttr;
    }
    if (tableName === TABLE_NAMES.BEDS && Array.isArray(desc?.Table?.KeySchema)) {
      const hashAttr = desc.Table.KeySchema.find((k) => k.KeyType === 'HASH')?.AttributeName;
      if (hashAttr) detectedBedPartitionKey = hashAttr;
    }
    console.log(`[DDB] Table ${tableName} ready`);
    return true;
  } catch (err) {
    if (err?.name !== 'ResourceNotFoundException') {
      throw err;
    }
  }

  try {
    await client.send(new CreateTableCommand(definition));
  } catch (createErr) {
    if (createErr?.name !== 'ResourceInUseException') {
      throw createErr;
    }
  }

  await waitUntilTableExists({ client, maxWaitTime: 60 }, { TableName: tableName });
  console.log(`[DDB] Table ${tableName} ready`);
  return true;
}

/**
 * Ensures JeevanSetu_Users, JeevanSetu_Hospitals, and JeevanSetu_Beds exist and are ACTIVE
 * using PAY_PER_REQUEST billing mode.
 */
async function ensureTablesExist() {
  const client = getBaseDynamoClient();
  if (!client) {
    return { ready: false, fallback: true };
  }

  if (ensurePromise) {
    return ensurePromise;
  }

  ensurePromise = (async () => {
    try {
      for (const definition of TABLE_DEFINITIONS) {
        await ensureSingleTable(client, definition);
      }
      return { ready: true, fallback: false };
    } catch (err) {
      if (isDynamoConnectivityError(err)) {
        markDynamoUnavailable(err);
      } else {
        console.warn('[DDB] Table initialization warning; using safe fallback:', err.message);
      }
      return { ready: false, fallback: true, error: err.message };
    }
  })();

  return ensurePromise;
}

function isDynamoAvailable() {
  return Boolean(getDynamoDocClient());
}

function getHospitalSortKeyName() {
  return detectedHospitalSortKey;
}

function getBedPartitionKeyName() {
  return detectedBedPartitionKey;
}

function resetDynamoClient() {
  cachedBaseClient = null;
  cachedDocClient = null;
  dynamoReachable = true;
  ensurePromise = null;
  detectedHospitalSortKey = 'NINId';
  detectedBedPartitionKey = 'NINId';
}

module.exports = {
  TABLE_NAMES,
  TABLE_DEFINITIONS,
  getAwsSettings,
  getBaseDynamoClient,
  getDynamoDocClient,
  getHospitalSortKeyName,
  getBedPartitionKeyName,
  ensureTablesExist,
  isDynamoAvailable,
  isDynamoConnectivityError,
  markDynamoUnavailable,
  resetDynamoClient,
};
