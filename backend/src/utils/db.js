const {
  getBaseDynamoClient,
  getDynamoDocClient,
  isDynamoAvailable,
  isDynamoConnectivityError,
  markDynamoUnavailable,
  resetDynamoClient,
} = require('../config/dynamoClient');

module.exports = {
  getBaseDynamoClient,
  getDynamoDocClient,
  isDynamoEnabled: isDynamoAvailable,
  isDynamoConnectivityError,
  markDynamoUnavailable,
  resetDynamoClient,
};
