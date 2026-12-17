const fs = require("fs");
const path = require("path");
const { DynamoDBClient } = require("@aws-sdk/client-dynamodb");
const { DynamoDBDocumentClient, BatchWriteCommand } = require("@aws-sdk/lib-dynamodb");

const REGION = "ap-south-1"; // Mumbai region (change if your AWS tables are in another region)
const HOSPITALS_TABLE = "Hospitals";
const LODGES_TABLE = "NearbyLodges";
const DATA_FILE = path.join(__dirname, "mockData.json");

const client = new DynamoDBClient({ region: REGION });
const docClient = DynamoDBDocumentClient.from(client);

async function seedTable(tableName, items) {
  if (!items || items.length === 0) {
    console.log(`[SKIP] No items to insert into '${tableName}'.`);
    return;
  }

  const putRequests = items.map((item) => ({
    PutRequest: { Item: item },
  }));

  try {
    const command = new BatchWriteCommand({
      RequestItems: {
        [tableName]: putRequests,
      },
    });
    await docClient.send(command);
    console.log(`[SUCCESS] Inserted ${items.length} items into '${tableName}'.`);
  } catch (err) {
    console.error(`[ERROR] Failed writing to '${tableName}':`, err.message);
  }
}

async function main() {
  let data;
  try {
    const raw = fs.readFileSync(DATA_FILE, "utf-8");
    data = JSON.parse(raw);
  } catch (err) {
    console.error(`[ERROR] Could not read or parse 'mockData.json':`, err.message);
    return;
  }

  await seedTable(HOSPITALS_TABLE, data.hospitals);
  await seedTable(LODGES_TABLE, data.lodges);
}

main();
