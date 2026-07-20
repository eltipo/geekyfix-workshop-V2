import fs from 'fs/promises';
import path from 'path';
import { db } from '../src/db';
import {
  clients, devices, tickets, tools, budgets, serviceTypes,
  serviceTasks, projects, receivables, transactions, installments,
  hiddenTransactions, passkeys
} from '../src/db/schema';
import { count } from 'drizzle-orm';

const DATA_DIR = process.env.DATA_PATH || path.join(process.cwd(), "data");
const DB_FILE = path.join(DATA_DIR, "db.json");

async function runVerification() {
  console.log("Verifying migration...");
  let rawData;
  try {
    const fileContent = await fs.readFile(DB_FILE, 'utf-8');
    rawData = JSON.parse(fileContent);
  } catch (error) {
    console.error("Failed to read db.json", error);
    process.exit(1);
  }

  let failed = false;

  async function checkCount(table: any, tableName: string, jsonCount: number) {
    const res = await db.select({ value: count() }).from(table);
    const dbCount = res[0].value;
    if (dbCount !== jsonCount) {
      console.error(`❌ Mismatch in ${tableName}: db.json has ${jsonCount}, SQLite has ${dbCount}`);
      failed = true;
    } else {
      console.log(`✅ ${tableName} matches (${dbCount})`);
    }
  }

  const jsonClients = (rawData.clients || []).length;
  await checkCount(clients, 'Clients', jsonClients);

  const jsonDevices = (rawData.devices || []).length;
  await checkCount(devices, 'Devices', jsonDevices);

  let jsonTickets = 0;
  for (const device of (rawData.devices || [])) {
    jsonTickets += (device.tickets || []).length;
  }
  await checkCount(tickets, 'Tickets', jsonTickets);

  const jsonTools = (rawData.tools || []).length;
  await checkCount(tools, 'Tools', jsonTools);

  const jsonBudgets = (rawData.budgets || []).length;
  await checkCount(budgets, 'Budgets', jsonBudgets);

  const jsonProjects = (rawData.projects || []).length;
  await checkCount(projects, 'Projects', jsonProjects);

  const jsonServiceTypes = (rawData.serviceTypes || []).length;
  await checkCount(serviceTypes, 'ServiceTypes', jsonServiceTypes);

  const jsonServiceTasks = (rawData.serviceTasks || []).length;
  await checkCount(serviceTasks, 'ServiceTasks', jsonServiceTasks);

  const jsonReceivables = (rawData.receivables || []).length;
  await checkCount(receivables, 'Receivables', jsonReceivables);

  let jsonInstallments = 0;
  for (const rec of (rawData.receivables || [])) {
    jsonInstallments += (rec.installments || []).length;
  }
  await checkCount(installments, 'Installments', jsonInstallments);

  const jsonTransactions = (rawData.transactions || []).length;
  await checkCount(transactions, 'Transactions', jsonTransactions);

  const jsonHiddenTransactions = (rawData.hiddenTransactions || []).length;
  await checkCount(hiddenTransactions, 'HiddenTransactions', jsonHiddenTransactions);

  const jsonPasskeys = (rawData.passkeys || []).length;
  await checkCount(passkeys, 'Passkeys', jsonPasskeys);

  if (failed) {
    console.error("Migration verification failed.");
    process.exit(1);
  } else {
    console.log("Migration verification passed. SQLite database is in sync with db.json.");
    process.exit(0);
  }
}

runVerification().catch(console.error);
