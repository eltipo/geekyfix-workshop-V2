import { db } from './src/db/index.js';
import { settings } from './src/db/schema.js';
async function run() {
  const dbSettings = await db.select().from(settings).where({ id: 1 });
  const currentPassword = dbSettings[0]?.password || process.env.APP_PASSWORD || "admin";
  console.log("Current PW used by server:", currentPassword, "Type:", typeof currentPassword);
}
run();
