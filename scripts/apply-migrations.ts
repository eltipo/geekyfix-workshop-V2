import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import Database from 'better-sqlite3';
import path from 'path';

const DATA_DIR = process.env.DATA_PATH || path.join(process.cwd(), "data");
const DB_FILE = path.join(DATA_DIR, "db.sqlite");

const sqlite = new Database(DB_FILE);
sqlite.pragma('journal_mode = WAL');
const db = drizzle(sqlite);

async function run() {
  console.log("Applying migrations...");
  migrate(db, { migrationsFolder: path.join(process.cwd(), 'drizzle') });
  console.log("Migrations applied successfully.");
}

run().catch(console.error);
