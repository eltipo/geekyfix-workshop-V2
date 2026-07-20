import { text, integer, real, sqliteTable, blob, primaryKey } from "drizzle-orm/sqlite-core";
import { relations } from "drizzle-orm";

export const clients = sqliteTable("clients", {
  id: text("id").primaryKey(),
  firstName: text("first_name").notNull(),
  lastName: text("last_name").notNull(),
  whatsapp: text("whatsapp").notNull(),
  email: text("email").notNull(),
  address: text("address"),
  photoURL: text("photo_url"),
  urls: text("urls", { mode: "json" }).$type<{ label: string; url: string }[]>(),
  customFields: text("custom_fields", { mode: "json" }).$type<{ key: string; value: string }[]>(),
  services: text("services", { mode: "json" }).$type<{ workshop: boolean; projects: boolean }>().notNull().default({ workshop: true, projects: false }),
});

export const devices = sqliteTable("devices", {
  id: text("id").primaryKey(),
  clientId: text("client_id").notNull().references(() => clients.id),
  entryDate: text("entry_date").notNull(),
  brand: text("brand").notNull(),
  model: text("model").notNull(),
  deviceType: text("device_type").notNull(),
  deviceTypeOther: text("device_type_other"),
  hardware: text("hardware").notNull(),
  hardwareDetails: text("hardware_details", { mode: "json" }).$type<{ key: string; value: string }[]>(),
  problem: text("problem").notNull(),
  photos: text("photos", { mode: "json" }).$type<string[]>(),
  msinfo: text("msinfo", { mode: "json" }).$type<{ key: string; value: string }[]>(),
  dxdiag: text("dxdiag", { mode: "json" }).$type<{ key: string; value: string }[]>(),
});

export const tickets = sqliteTable("tickets", {
  id: text("id").primaryKey(),
  deviceId: text("device_id").notNull().references(() => devices.id, { onDelete: 'cascade' }),
  date: text("date").notNull(),
  description: text("description").notNull(),
  resolution: text("resolution"),
  resolutionItems: text("resolution_items", { mode: "json" }).$type<{ task: string; amount: number }[]>(),
  isCompleted: integer("is_completed", { mode: "boolean" }).notNull().default(false),
  photos: text("photos", { mode: "json" }).$type<string[]>(),
});

export const tools = sqliteTable("tools", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  url: text("url").notNull(),
  description: text("description"),
  type: text("type").$type<'link' | 'file'>().notNull(),
  fileName: text("file_name"),
});

export const projects = sqliteTable("projects", {
  id: text("id").primaryKey(),
  clientId: text("client_id").notNull().references(() => clients.id),
  name: text("name").notNull(),
  startDate: text("start_date").notNull(),
  description: text("description").notNull(),
  status: text("status").$type<'active' | 'completed' | 'on-hold'>().notNull(),
  documents: text("documents", { mode: "json" }).$type<{ id: string; name: string; url: string; type: 'file' | 'image' | 'link'; date: string; }[]>(),
  notes: text("notes"),
  noteHistory: text("note_history", { mode: "json" }).$type<{ date: string; notes: string; author: string; }[]>(),
  customFields: text("custom_fields", { mode: "json" }).$type<{ id: string; key: string; value: string }[]>(),
});

export const budgets = sqliteTable("budgets", {
  id: text("id").primaryKey(),
  clientId: text("client_id").notNull().references(() => clients.id),
  deviceId: text("device_id").references(() => devices.id),
  projectId: text("project_id").references(() => projects.id),
  date: text("date").notNull(),
  items: text("items", { mode: "json" }).$type<{ title: string; description: string; quantity: number; amount: number; }[]>(),
  total: real("total").notNull(),
  notes: text("notes"),
  status: text("status").$type<'pending' | 'approved' | 'rejected'>(),
  type: text("type").$type<'device' | 'support' | 'service' | 'project'>(),
  title: text("title"),
  summary: text("summary"),
  scope: text("scope", { mode: "json" }).$type<{ title: string; items: { title: string; description: string }[] }[]>(),
  directCosts: text("direct_costs", { mode: "json" }).$type<{ item: string; detail: string; amount: number }[]>(),
  professionalFees: text("professional_fees", { mode: "json" }).$type<{ item: string; description: string; amount: number }[]>(),
  timeline: text("timeline", { mode: "json" }).$type<{ range: string; activity: string }[]>(),
  paymentTerms: text("payment_terms", { mode: "json" }).$type<{ label: string; details: string }[]>(),
  validityDays: integer("validity_days"),
});

export const serviceTypes = sqliteTable("service_types", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  defaultPrice: real("default_price").notNull(),
  category: text("category"),
});

export const serviceTasks = sqliteTable("service_tasks", {
  id: text("id").primaryKey(),
  clientId: text("client_id").notNull().references(() => clients.id),
  projectId: text("project_id").references(() => projects.id),
  budgetId: text("budget_id").references(() => budgets.id),
  date: text("date").notNull(),
  description: text("description").notNull(),
  duration: text("duration").notNull(),
  amount: real("amount").notNull(),
  isCompleted: integer("is_completed", { mode: "boolean" }).notNull().default(false),
});

export const receivables = sqliteTable("receivables", {
  id: text("id").primaryKey(),
  clientId: text("client_id").references(() => clients.id),
  title: text("title").notNull(),
  description: text("description"),
  type: text("type").$type<'one-time' | 'installment' | 'subscription'>().notNull(),
  totalAmount: real("total_amount").notNull(),
  paidAmount: real("paid_amount").notNull(),
  startDate: text("start_date").notNull(),
  dueDate: text("due_date"),
  period: text("period").$type<'monthly' | 'weekly' | 'yearly'>(),
  status: text("status").$type<'pending' | 'active' | 'completed' | 'cancelled'>().notNull(),
  referenceType: text("reference_type").$type<'project' | 'budget' | 'task' | 'workshop' | 'general'>(),
  referenceId: text("reference_id"),
});

// Since installments depend on transactions and transactions depend on installments,
// we define the structure without circular foreign keys at the DB level for one of them,
// or just standard foreign keys.
// A transaction can refer to an installment, and an installment can refer to a transaction.
export const transactions = sqliteTable("transactions", {
  id: text("id").primaryKey(),
  type: text("type").$type<'income' | 'expense'>().notNull(),
  amount: real("amount").notNull(),
  date: text("date").notNull(),
  description: text("description").notNull(),
  category: text("category").$type<'general' | 'project' | 'budget' | 'task' | 'workshop'>().notNull(),
  referenceId: text("reference_id"),
  createdAt: text("created_at"),
  isAuto: integer("is_auto", { mode: "boolean" }),
  receivableId: text("receivable_id").references(() => receivables.id),
  installmentId: text("installment_id"), // FK to installments, added as loose reference
});

export const installments = sqliteTable("installments", {
  id: text("id").primaryKey(),
  receivableId: text("receivable_id").notNull().references(() => receivables.id, { onDelete: 'cascade' }),
  number: integer("number").notNull(),
  amount: real("amount").notNull(),
  dueDate: text("due_date").notNull(),
  isPaid: integer("is_paid", { mode: "boolean" }).notNull().default(false),
  status: text("status").$type<'paid' | 'pending' | 'unpaid'>(),
  paidDate: text("paid_date"),
  transactionId: text("transaction_id").references(() => transactions.id),
});

export const hiddenTransactions = sqliteTable("hidden_transactions", {
  id: text("id").primaryKey(),
});

export const passkeys = sqliteTable("passkeys", {
  id: text("id").primaryKey(),
  publicKey: text("public_key").notNull(),
  counter: integer("counter").notNull(),
  transports: text("transports", { mode: "json" }).$type<string[]>(),
});

export const settings = sqliteTable("settings", {
  id: integer("id").primaryKey(), // Single row
  password: text("password"),
  geminiApiKey: text("gemini_api_key"),
  data: text("data", { mode: "json" }), // Anything else
});
