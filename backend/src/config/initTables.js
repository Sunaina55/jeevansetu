const {
  TABLE_DEFINITIONS,
  ensureTablesExist,
  resetDynamoClient,
} = require('./dynamoClient');

module.exports = {
  TABLE_DEFINITIONS,
  ensureTablesExist,
  resetInitTablesState: resetDynamoClient,
};
