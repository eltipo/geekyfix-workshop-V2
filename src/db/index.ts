import { drizzle } from 'drizzle-orm/better-sqlite3';
import Database from 'better-sqlite3';
import path from 'path';
import * as schema from './schema';

const DATA_DIR = process.env.DATA_PATH || path.join(process.cwd(), "data");
const DB_FILE = path.join(DATA_DIR, "db.sqlite");

const sqlite = new Database(DB_FILE);
sqlite.pragma('journal_mode = WAL');

export const db = drizzle(sqlite, { schema });
