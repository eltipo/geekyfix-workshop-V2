import { db } from './index';
import {
  clients, devices, tickets, tools, budgets, serviceTypes,
  serviceTasks, projects, receivables, transactions, installments,
  hiddenTransactions, passkeys, settings
} from './schema';

export async function migrateDataFromJson(rawData: any) {
  const orphans: { table: string, id: string, error: string }[] = [];

  const safeInsert = async (tableData: any, tableName: string, insertFn: () => Promise<any>) => {
    try {
      await insertFn();
    } catch (e: any) {
      if (e.message && e.message.includes('FOREIGN KEY constraint failed')) {
        orphans.push({ table: tableName, id: tableData.id || 'unknown', error: e.message });
      } else {
        // Unhandled error
        throw e;
      }
    }
  };

  // 1. Settings
  console.log("Migrating settings...");
  const oldSettings = rawData.settings || {};
  try {
    await db.insert(settings).values({
      id: 1,
      password: oldSettings.password || null,
      geminiApiKey: oldSettings.geminiApiKey || null,
      data: { ...oldSettings, password: undefined, geminiApiKey: undefined }
    }).onConflictDoUpdate({
      target: settings.id,
      set: {
        password: oldSettings.password || null,
        geminiApiKey: oldSettings.geminiApiKey || null,
        data: { ...oldSettings, password: undefined, geminiApiKey: undefined }
      }
    });
  } catch (e) {
    console.error("Error migrating settings:", e);
  }

  // 2. Clients
  console.log(`Migrating ${rawData.clients?.length || 0} clients...`);
  for (const client of (rawData.clients || [])) {
    let services = { workshop: true, projects: false };
    if (client.type === 'project') services = { workshop: false, projects: true };
    else if (client.type === 'workshop') services = { workshop: true, projects: false };

    await safeInsert(client, 'clients', () => db.insert(clients).values({
      id: client.id,
      firstName: client.firstName || "",
      lastName: client.lastName || "",
      whatsapp: client.whatsapp || "",
      email: client.email || "",
      address: client.address,
      photoURL: client.photoURL,
      urls: client.urls,
      customFields: client.customFields,
      services
    }).onConflictDoNothing());
  }

  // 3. Devices
  console.log(`Migrating ${rawData.devices?.length || 0} devices...`);
  for (const device of (rawData.devices || [])) {
    await safeInsert(device, 'devices', () => db.insert(devices).values({
      id: device.id,
      clientId: device.clientId,
      entryDate: device.entryDate || new Date().toISOString().split('T')[0],
      brand: device.brand || "",
      model: device.model || "",
      deviceType: device.deviceType || "",
      deviceTypeOther: device.deviceTypeOther,
      hardware: device.hardware || "",
      hardwareDetails: device.hardwareDetails,
      problem: device.problem || "",
      photos: device.photos || [],
      msinfo: device.msinfo,
      dxdiag: device.dxdiag,
    }).onConflictDoNothing());

    // Tickets
    for (const ticket of (device.tickets || [])) {
      await safeInsert(ticket, 'tickets', () => db.insert(tickets).values({
        id: ticket.id,
        deviceId: device.id,
        date: ticket.date || new Date().toISOString().split('T')[0],
        description: ticket.description || "",
        resolution: ticket.resolution,
        resolutionItems: ticket.resolutionItems,
        isCompleted: !!ticket.isCompleted,
        photos: ticket.photos || [],
      }).onConflictDoNothing());
    }
  }

  // 4. Tools
  console.log(`Migrating ${rawData.tools?.length || 0} tools...`);
  for (const tool of (rawData.tools || [])) {
    await safeInsert(tool, 'tools', () => db.insert(tools).values({
      id: tool.id,
      name: tool.name || "",
      url: tool.url || "",
      description: tool.description,
      type: tool.type || 'link',
      fileName: tool.fileName,
    }).onConflictDoNothing());
  }

  // 5. Projects
  console.log(`Migrating ${rawData.projects?.length || 0} projects...`);
  for (const project of (rawData.projects || [])) {
    await safeInsert(project, 'projects', () => db.insert(projects).values({
      id: project.id,
      clientId: project.clientId,
      name: project.name || "",
      startDate: project.startDate || new Date().toISOString().split('T')[0],
      description: project.description || "",
      status: project.status || 'active',
      documents: project.documents || [],
      notes: project.notes,
      noteHistory: project.noteHistory,
      customFields: project.customFields,
    }).onConflictDoNothing());
  }

  // 6. Budgets
  console.log(`Migrating ${rawData.budgets?.length || 0} budgets...`);
  for (const budget of (rawData.budgets || [])) {
    await safeInsert(budget, 'budgets', () => db.insert(budgets).values({
      id: budget.id,
      clientId: budget.clientId,
      deviceId: budget.deviceId,
      projectId: budget.projectId,
      date: budget.date || new Date().toISOString().split('T')[0],
      items: budget.items || [],
      total: budget.total || 0,
      notes: budget.notes,
      status: budget.status,
      type: budget.type,
      title: budget.title,
      summary: budget.summary,
      scope: budget.scope,
      directCosts: budget.directCosts,
      professionalFees: budget.professionalFees,
      timeline: budget.timeline,
      paymentTerms: budget.paymentTerms,
      validityDays: budget.validityDays,
    }).onConflictDoNothing());
  }

  // 7. ServiceTypes
  console.log(`Migrating ${rawData.serviceTypes?.length || 0} service types...`);
  for (const st of (rawData.serviceTypes || [])) {
    await safeInsert(st, 'serviceTypes', () => db.insert(serviceTypes).values({
      id: st.id,
      name: st.name || "",
      defaultPrice: st.defaultPrice || 0,
      category: st.category,
    }).onConflictDoNothing());
  }

  // 8. ServiceTasks
  console.log(`Migrating ${rawData.serviceTasks?.length || 0} service tasks...`);
  for (const st of (rawData.serviceTasks || [])) {
    await safeInsert(st, 'serviceTasks', () => db.insert(serviceTasks).values({
      id: st.id,
      clientId: st.clientId,
      projectId: st.projectId,
      budgetId: st.budgetId,
      date: st.date || new Date().toISOString().split('T')[0],
      description: st.description || "",
      duration: st.duration || "",
      amount: st.amount || 0,
      isCompleted: !!st.isCompleted,
    }).onConflictDoNothing());
  }

  // 9. Receivables and Installments
  console.log(`Migrating ${rawData.receivables?.length || 0} receivables...`);
  for (const rec of (rawData.receivables || [])) {
    await safeInsert(rec, 'receivables', () => db.insert(receivables).values({
      id: rec.id,
      clientId: rec.clientId,
      title: rec.title || "",
      description: rec.description,
      type: rec.type || 'one-time',
      totalAmount: rec.totalAmount || 0,
      paidAmount: rec.paidAmount || 0,
      startDate: rec.startDate || new Date().toISOString().split('T')[0],
      dueDate: rec.dueDate,
      period: rec.period,
      status: rec.status || 'pending',
      referenceType: rec.referenceType,
      referenceId: rec.referenceId,
    }).onConflictDoNothing());

    if (rec.installments) {
      for (const inst of rec.installments) {
        await safeInsert(inst, 'installments', () => db.insert(installments).values({
          id: inst.id,
          receivableId: rec.id,
          number: inst.number || 1,
          amount: inst.amount || 0,
          dueDate: inst.dueDate || new Date().toISOString().split('T')[0],
          isPaid: !!inst.isPaid,
          status: inst.status,
          paidDate: inst.paidDate,
          transactionId: inst.transactionId,
        }).onConflictDoNothing());
      }
    }
  }

  // 10. Transactions
  console.log(`Migrating ${rawData.transactions?.length || 0} transactions...`);
  for (const tx of (rawData.transactions || [])) {
    await safeInsert(tx, 'transactions', () => db.insert(transactions).values({
      id: tx.id,
      type: tx.type || 'income',
      amount: tx.amount || 0,
      date: tx.date || new Date().toISOString().split('T')[0],
      description: tx.description || "",
      category: tx.category || 'general',
      referenceId: tx.referenceId,
      createdAt: tx.createdAt,
      isAuto: tx.isAuto,
      receivableId: tx.receivableId,
      installmentId: tx.installmentId,
    }).onConflictDoNothing());
  }

  // 11. Hidden Transactions
  console.log(`Migrating ${rawData.hiddenTransactions?.length || 0} hidden transactions...`);
  for (const htid of (rawData.hiddenTransactions || [])) {
    await safeInsert({ id: htid }, 'hiddenTransactions', () => db.insert(hiddenTransactions).values({ id: htid }).onConflictDoNothing());
  }

  // 12. Passkeys
  console.log(`Migrating ${rawData.passkeys?.length || 0} passkeys...`);
  for (const pk of (rawData.passkeys || [])) {
    await safeInsert(pk, 'passkeys', () => db.insert(passkeys).values({
      id: pk.id,
      publicKey: pk.publicKey,
      counter: pk.counter || 0,
      transports: pk.transports || [],
    }).onConflictDoNothing());
  }

  console.log("Migration completed!");
  
  if (orphans.length > 0) {
    console.warn(`\n--- Orphan Records Found: ${orphans.length} ---`);
    for (const orphan of orphans) {
      console.warn(`Table: ${orphan.table}, ID: ${orphan.id} -> ${orphan.error}`);
    }
    console.warn("--- End of Orphan Records ---\n");
  }
}
