import fs from 'fs/promises';
import path from 'path';
import { migrateDataFromJson } from '../src/db/migrate-data';

const DATA_DIR = process.env.DATA_PATH || path.join(process.cwd(), "data");
const DB_FILE = path.join(DATA_DIR, "db.json");

async function runMigration() {
  console.log("Starting migration from db.json to SQLite...");
  let rawData;
  try {
    const fileContent = await fs.readFile(DB_FILE, 'utf-8');
    rawData = JSON.parse(fileContent);
  } catch (error) {
    console.error("Failed to read db.json", error);
    process.exit(1);
  }

  await migrateDataFromJson(rawData);
}

runMigration().catch(console.error).finally(() => process.exit(0));
