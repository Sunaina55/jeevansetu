const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../../.env') });
const { ensureTablesExist, getDynamoDocClient } = require('../config/dynamoClient');
const { seedAllGovtHospitalsToDynamo } = require('../services/hospitalStore');

async function main() {
  console.log('[SEED] Ensuring DynamoDB tables exist...');
  const tableStatus = await ensureTablesExist();
  if (!getDynamoDocClient()) {
    console.warn(
      '[SEED] AWS DynamoDB unavailable or credentials invalid; in-memory catalog ready (0 remote writes).',
      tableStatus?.error ? `Reason: ${tableStatus.error}` : ''
    );
    process.exit(tableStatus?.error ? 1 : 0);
  }

  console.log('[SEED] Seeding 14-city government hospital dataset into DynamoDB...');
  const result = await seedAllGovtHospitalsToDynamo();
  console.log('[SEED] Completed:', JSON.stringify(result));
}

main().catch((err) => {
  console.error('[SEED] Fatal seeding error:', err);
  process.exit(1);
});
