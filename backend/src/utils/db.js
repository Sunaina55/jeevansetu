const { DynamoDBClient } = require('@aws-sdk/client-dynamodb');
const { DynamoDBDocumentClient } = require('@aws-sdk/lib-dynamodb');
const config = require('../config');

let cachedDocClient = null;

/**
 * Returns a shared AWS SDK v3 DynamoDBDocumentClient when DynamoDB is configured.
 * Supports both:
 *  - IAM execution roles / AWS default credential chain (e.g., AWS Lambda, ECS, EC2)
 *    when AWS_USE_DEFAULT_CREDENTIALS=true or AWS_LAMBDA_FUNCTION_NAME is present.
 *  - Explicit local dev credentials via AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY in .env.
 *
 * Returns null when AWS is not configured so local dev falls back cleanly to in-memory mode.
 */
function getDynamoDocClient() {
  if (!config.aws.enabled) {
    return null;
  }

  if (!cachedDocClient) {
    const clientConfig = {
      region: config.aws.region,
    };

    if (config.aws.accessKeyId && config.aws.secretAccessKey) {
      clientConfig.credentials = {
        accessKeyId: config.aws.accessKeyId,
        secretAccessKey: config.aws.secretAccessKey,
      };
    }

    const baseClient = new DynamoDBClient(clientConfig);
    cachedDocClient = DynamoDBDocumentClient.from(baseClient, {
      marshallOptions: {
        removeUndefinedValues: true,
        convertEmptyValues: false,
      },
    });
  }

  return cachedDocClient;
}

function isDynamoEnabled() {
  return Boolean(getDynamoDocClient());
}

function resetDynamoClient() {
  cachedDocClient = null;
}

module.exports = {
  getDynamoDocClient,
  isDynamoEnabled,
  resetDynamoClient,
};
