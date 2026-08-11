import dotenv from "dotenv";
dotenv.config();
import express from "express";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI } from "@google/genai";
import fs from "fs/promises";
import { createReadStream } from "fs";
import path from "path";
import multer from "multer";
import { v4 as uuidv4 } from "uuid";
import archiver from "archiver";
import unzipper from "unzipper";
import {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
} from "@simplewebauthn/server";
import { eq, inArray } from "drizzle-orm";
import { db } from "./src/db/index.js";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { migrateDataFromJson } from "./src/db/migrate-data.js";
import {
  clients, devices, tickets, tools, budgets, serviceTypes,
  serviceTasks, projects, receivables, transactions, installments,
  hiddenTransactions, passkeys, settings
} from "./src/db/schema.js";

const webauthnChallenges: Record<string, string> = {};
const webauthnUser = { id: "admin-user", username: "admin" };

const app = express();
const PORT = 3000;
const DATA_DIR = process.env.DATA_PATH || path.join(process.cwd(), "data");
const UPLOADS_DIR = path.join(DATA_DIR, "uploads");

app.use(express.json());
app.use("/uploads", express.static(UPLOADS_DIR));
app.use("/data", express.static(DATA_DIR));

app.use((req, res, next) => {
  const host = req.headers.host || "";
  const isLocal = host.includes("localhost") || host.includes("127.0.0.1") || host.startsWith("192.168.") || host.startsWith("10.");
  if (process.env.NODE_ENV === "production" && req.headers["x-forwarded-proto"] === "http" && !isLocal) {
    return res.redirect(`https://${host}${req.url}`);
  }
  next();
});

async function initDb() {
  try { await fs.access(DATA_DIR); } catch { await fs.mkdir(DATA_DIR, { recursive: true }); }
  try { await fs.access(UPLOADS_DIR); } catch { await fs.mkdir(UPLOADS_DIR, { recursive: true }); }
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    if (file.fieldname === "backup" || file.fieldname === "chunk" || file.fieldname === "msinfo" || file.fieldname === "dxdiag") {
      cb(null, DATA_DIR);
    } else {
      cb(null, UPLOADS_DIR);
    }
  },
  filename: (req, file, cb) => cb(null, `${uuidv4()}-${file.originalname}`),
});
const upload = multer({ storage });

const LOG_FILE = path.join(DATA_DIR, "api_logs.txt");
async function logApi(message: string) {
  const timestamp = new Date().toISOString();
  try { await fs.appendFile(LOG_FILE, `${timestamp} - ${message}\n`); } catch (e) { }
}

app.use((req, res, next) => {
  const start = Date.now();
  const { method, url } = req;
  const oldEnd = res.end;
  // @ts-ignore
  res.end = function(chunk, encoding) {
    const duration = Date.now() - start;
    const contentType = res.get('Content-Type');
    logApi(`${method} ${url} - Status: ${res.statusCode} - Type: ${contentType} - Duration: ${duration}ms`);
    // @ts-ignore
    return oldEnd.apply(res, arguments);
  };
  next();
});

app.get("/api/logs", async (req, res) => {
  try {
    const logs = await fs.readFile(LOG_FILE, "utf-8");
    res.type("text/plain").send(logs);
  } catch {
    res.status(404).send("No logs found");
  }
});

app.post("/api/login", async (req, res) => {
  const { password } = req.body;
  const dbSettings = await db.select().from(settings).where(eq(settings.id, 1));
  const currentPassword = dbSettings[0]?.password || process.env.APP_PASSWORD || "admin";
  if (password === currentPassword) {
    res.json({ success: true, token: currentPassword });
  } else {
    res.status(401).json({ error: "Contraseña incorrecta" });
  }
});

app.use("/api", async (req, res, next) => {
  if (req.path === "/login" || req.path === "/health" || req.path === "/debug" || req.path === "/webauthn/auth-options" || req.path === "/webauthn/auth-verify") {
    return next();
  }
  const appToken = req.headers['x-app-token'] as string | undefined;
  const tokenQuery = req.query.token as string | undefined;
  const token = appToken || tokenQuery;
  try {
    const dbSettings = await db.select().from(settings).where(eq(settings.id, 1));
    const currentPassword = dbSettings[0]?.password || process.env.APP_PASSWORD || "admin";
    if (!token || token !== currentPassword) {
      return res.status(401).json({ error: "No autorizado" });
    }
    next();
  } catch (err) {
    console.error("Auth middleware error:", err);
    return res.status(500).json({ error: "Internal Server Error" });
  }
});

// Setting APIs
app.post("/api/settings/password", async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  const dbSettings = await db.select().from(settings).where(eq(settings.id, 1));
  const storedPassword = dbSettings[0]?.password || process.env.APP_PASSWORD || "admin";
  if (currentPassword !== storedPassword) {
    return res.status(401).json({ error: "La contraseña actual es incorrecta" });
  }
  if (dbSettings.length === 0) {
    await db.insert(settings).values({ id: 1, password: newPassword });
  } else {
    await db.update(settings).set({ password: newPassword }).where(eq(settings.id, 1));
  }
  res.json({ success: true, token: newPassword });
});

app.get("/api/settings", async (req, res) => {
  const dbSettings = await db.select().from(settings).where(eq(settings.id, 1));
  const s = dbSettings[0];
  if (!s) return res.json({});
  const safeSettings = { ...(s.data as object) };
  res.json(safeSettings);
});

app.put("/api/settings", async (req, res) => {
  const dbSettings = await db.select().from(settings).where(eq(settings.id, 1));
  const s = dbSettings[0];
  const oldData = (s?.data as object) || {};
  const newData = { ...oldData, ...req.body };
  if (!s) {
    await db.insert(settings).values({ id: 1, data: newData });
  } else {
    await db.update(settings).set({ data: newData }).where(eq(settings.id, 1));
  }
  res.json(newData);
});

app.get("/api/debug", (req, res) => {
  res.json({ node_env: process.env.NODE_ENV, cwd: process.cwd(), data_dir: DATA_DIR });
});

app.get("/api/health", (req, res) => { res.json({ status: "ok", timestamp: new Date().toISOString() }); });

app.get("/api/webauthn/register-options", async (req, res) => {
  const rpName = "GeekyFix";
  const rpID = req.headers.origin ? new URL(req.headers.origin).hostname : req.hostname;
  const options = await generateRegistrationOptions({
    rpName,
    rpID,
    userID: new Uint8Array(Buffer.from(webauthnUser.id)),
    userName: webauthnUser.username,
    attestationType: "none",
    authenticatorSelection: { residentKey: "preferred", userVerification: "preferred" },
  });
  webauthnChallenges[webauthnUser.id] = options.challenge;
  res.json(options);
});

app.post("/api/webauthn/register-verify", async (req, res) => {
  const rpID = req.headers.origin ? new URL(req.headers.origin).hostname : req.hostname;
  const expectedChallenge = webauthnChallenges[webauthnUser.id];
  const expectedOrigin = req.headers.origin || `https://${req.hostname}`;
  if (!expectedChallenge) return res.status(400).json({ error: "Missing challenge" });
  try {
    const verification = await verifyRegistrationResponse({ response: req.body, expectedChallenge, expectedOrigin, expectedRPID: rpID });
    if (verification.verified && verification.registrationInfo) {
      const { credential } = verification.registrationInfo;
      const newPasskey = {
        id: credential.id,
        publicKey: Buffer.from(credential.publicKey).toString("base64url"),
        counter: credential.counter,
        transports: credential.transports || [],
      };
      await db.insert(passkeys).values(newPasskey);
      res.json({ verified: true });
    } else {
      res.status(400).json({ error: "No verificado" });
    }
  } catch (err: any) { res.status(400).json({ error: err.message }); }
});

app.get("/api/webauthn/auth-options", async (req, res) => {
  const rpID = req.headers.origin ? new URL(req.headers.origin).hostname : req.hostname;
  const options = await generateAuthenticationOptions({ rpID, userVerification: "preferred" });
  webauthnChallenges["auth"] = options.challenge;
  res.json(options);
});

app.post("/api/webauthn/auth-verify", async (req, res) => {
  const rpID = req.headers.origin ? new URL(req.headers.origin).hostname : req.hostname;
  const expectedChallenge = webauthnChallenges["auth"];
  const expectedOrigin = req.headers.origin || `https://${req.hostname}`;
  if (!expectedChallenge) return res.status(400).json({ error: "Missing challenge" });
  const reqIdBase64URL = req.body.id;
  const allPasskeys = await db.select().from(passkeys).where(eq(passkeys.id, reqIdBase64URL));
  const passkey = allPasskeys[0];
  if (!passkey) return res.status(400).json({ error: "Credencial no encontrada" });
  try {
    const verification = await verifyAuthenticationResponse({
      response: req.body,
      expectedChallenge,
      expectedOrigin,
      expectedRPID: rpID,
      credential: {
        id: passkey.id,
        publicKey: new Uint8Array(Buffer.from(passkey.publicKey, "base64url")),
        counter: passkey.counter,
        transports: passkey.transports as any,
      },
      requireUserVerification: false,
    });
    if (verification.verified) {
      await db.update(passkeys).set({ counter: verification.authenticationInfo.newCounter }).where(eq(passkeys.id, passkey.id));
      const dbSettings = await db.select().from(settings).where(eq(settings.id, 1));
      const currentPassword = dbSettings[0]?.password || process.env.APP_PASSWORD || "admin";
      res.json({ verified: true, token: currentPassword });
    } else {
      res.status(400).json({ error: "No verificado" });
    }
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.post("/api/parse-msinfo", upload.single("msinfo"), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: "No file uploaded" });
  try {
    const buffer = await fs.readFile(req.file.path);
    let content = buffer.toString('utf-8');
    if (content.includes('\u0000')) content = buffer.toString('utf16le');
    await fs.unlink(req.file.path);
    const startIndex = content.indexOf("Nombre del sistema");
    const endIndex = content.indexOf("[Recursos de hardware]");
    let section = content;
    if (startIndex !== -1 && endIndex !== -1) section = content.substring(startIndex, endIndex);
    else if (startIndex !== -1) section = content.substring(startIndex);
    else if (endIndex !== -1) section = content.substring(0, endIndex);
    const lines = section.split(/\r?\n/);
    const parsedData = [];
    for (const line of lines) {
      if (!line.trim() || line.startsWith('[')) continue;
      const parts = line.split('\t');
      if (parts.length >= 2) parsedData.push({ key: parts[0].trim(), value: parts.slice(1).join(' ').trim() });
      else {
        const spaceParts = line.split(/ {2,}/);
        if (spaceParts.length >= 2) parsedData.push({ key: spaceParts[0].trim(), value: spaceParts.slice(1).join(' ').trim() });
      }
    }
    res.json({ data: parsedData });
  } catch (error) { res.status(500).json({ error: "Failed to parse file" }); }
});

app.post("/api/parse-dxdiag", upload.single("dxdiag"), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: "No file uploaded" });
  try {
    const buffer = await fs.readFile(req.file.path);
    let content = buffer.toString('utf-8');
    if (content.includes('\u0000')) content = buffer.toString('utf16le');
    await fs.unlink(req.file.path);
    const lines = content.split(/\r?\n/);
    const parsedData: { key: string; value: string }[] = [];
    const keysToExtract = ["System Manufacturer", "System Model", "BIOS", "Processor", "Memory", "Operating System", "Machine name", "Machine Id", "Card name"];
    let inDiskSection = false;
    for (const line of lines) {
      const trimmed = line.trim();
      if (trimmed.includes("Disk & DVD/CD-ROM Drives")) { inDiskSection = true; continue; }
      for (const key of keysToExtract) {
        if (trimmed.startsWith(key + ":")) {
          parsedData.push({ key, value: trimmed.substring(key.length + 1).trim() });
        }
      }
      if (trimmed.startsWith("Model:")) {
        parsedData.push({ key: inDiskSection ? "Disk Model" : "Model", value: trimmed.substring(6).trim() });
      }
    }
    res.json({ data: parsedData });
  } catch (error) { res.status(500).json({ error: "Failed to parse file" }); }
});

// Tools API
app.get("/api/tools", async (req, res) => {
  const allTools = await db.select().from(tools);
  res.json(allTools);
});

app.post("/api/tools", upload.single("file"), async (req, res, next) => {
  try {
    const file = req.file as Express.Multer.File;
    const newTool: any = {
      id: uuidv4(),
      name: req.body.name,
      description: req.body.description,
      type: req.body.type,
      url: req.body.url,
    };
    if (file) {
      newTool.url = `/uploads/${file.filename}`;
      newTool.fileName = file.originalname;
    }
    await db.insert(tools).values(newTool);
    res.json(newTool);
  } catch (error) { next(error); }
});

app.put("/api/tools/:id", upload.single("file"), async (req, res) => {
  const file = req.file as Express.Multer.File;
  const updateData = { ...req.body };
  if (file) {
    updateData.url = `/uploads/${file.filename}`;
    updateData.fileName = file.originalname;
  }
  await db.update(tools).set(updateData).where(eq(tools.id, req.params.id));
  const t = await db.select().from(tools).where(eq(tools.id, req.params.id));
  res.json(t[0]);
});

app.delete("/api/tools/:id", async (req, res) => {
  await db.delete(tools).where(eq(tools.id, req.params.id));
  res.status(204).send();
});

app.get("/api/clients", async (req, res) => {
  const allClients = await db.select().from(clients);
  res.json(allClients);
});

app.post("/api/clients", async (req, res) => {
  const newClient = { id: uuidv4(), ...req.body };
  await db.insert(clients).values(newClient);
  res.json(newClient);
});

app.put("/api/clients/:id", async (req, res) => {
  await db.update(clients).set(req.body).where(eq(clients.id, req.params.id));
  const c = await db.select().from(clients).where(eq(clients.id, req.params.id));
  res.json(c[0]);
});

app.delete("/api/clients/:id", async (req, res) => {
  await db.delete(clients).where(eq(clients.id, req.params.id));
  res.status(204).send();
});

app.get("/api/devices", async (req, res) => {
  const allDevices = await db.select().from(devices);
  const allTickets = await db.select().from(tickets);
  const devicesWithTickets = allDevices.map(d => ({
    ...d,
    tickets: allTickets.filter(t => t.deviceId === d.id)
  }));
  res.json(devicesWithTickets);
});

app.post("/api/devices", upload.array("photos"), async (req, res, next) => {
  try {
    const files = req.files as Express.Multer.File[];
    const photoUrls = files ? files.map((f) => `/uploads/${f.filename}`) : [];
    const newDevice: any = {
      id: uuidv4(),
      ...req.body,
      photos: photoUrls,
      entryDate: req.body.entryDate || new Date().toISOString().split('T')[0],
    };
    if (req.body.msinfo) try { newDevice.msinfo = JSON.parse(req.body.msinfo); } catch (e) {}
    if (req.body.dxdiag) try { newDevice.dxdiag = JSON.parse(req.body.dxdiag); } catch (e) {}
    if (req.body.hardwareDetails) try { newDevice.hardwareDetails = JSON.parse(req.body.hardwareDetails); } catch (e) {}
    
    await db.insert(devices).values(newDevice);
    newDevice.tickets = [];
    res.json(newDevice);
  } catch (error) { next(error); }
});

app.put("/api/devices/:id", upload.array("photos"), async (req, res) => {
  const files = req.files as Express.Multer.File[];
  const newPhotoUrls = files ? files.map((f) => `/uploads/${f.filename}`) : [];
  let existingPhotos = [];
  if (req.body.existingPhotos) {
    try { existingPhotos = JSON.parse(req.body.existingPhotos); }
    catch (e) { existingPhotos = Array.isArray(req.body.existingPhotos) ? req.body.existingPhotos : [req.body.existingPhotos]; }
  }
  const updatedDevice: any = { ...req.body, photos: [...existingPhotos, ...newPhotoUrls] };
  if (req.body.msinfo) try { updatedDevice.msinfo = JSON.parse(req.body.msinfo); } catch (e) {}
  if (req.body.dxdiag) try { updatedDevice.dxdiag = JSON.parse(req.body.dxdiag); } catch (e) {}
  if (req.body.hardwareDetails) try { updatedDevice.hardwareDetails = JSON.parse(req.body.hardwareDetails); } catch (e) {}
  
  await db.update(devices).set(updatedDevice).where(eq(devices.id, req.params.id));
  const devs = await db.select().from(devices).where(eq(devices.id, req.params.id));
  const tks = await db.select().from(tickets).where(eq(tickets.deviceId, req.params.id));
  res.json({ ...devs[0], tickets: tks });
});

app.delete("/api/devices/:id", async (req, res) => {
  await db.delete(devices).where(eq(devices.id, req.params.id));
  res.json({ success: true });
});

app.post("/api/devices/:id/tickets", upload.array("photos"), async (req, res, next) => {
  try {
    const files = req.files as Express.Multer.File[];
    const photoUrls = files ? files.map((f) => `/uploads/${f.filename}`) : [];
    const newTicket = {
      id: uuidv4(),
      deviceId: req.params.id,
      date: new Date().toISOString().split('T')[0],
      description: req.body.description || "",
      resolution: req.body.resolution || "",
      resolutionItems: req.body.resolutionItems ? JSON.parse(req.body.resolutionItems) : [],
      isCompleted: req.body.isCompleted === 'true',
      photos: photoUrls,
    };
    await db.insert(tickets).values(newTicket);
    const devs = await db.select().from(devices).where(eq(devices.id, req.params.id));
    const tks = await db.select().from(tickets).where(eq(tickets.deviceId, req.params.id));
    res.json({ ...devs[0], tickets: tks });
  } catch (error) { next(error); }
});

app.put("/api/devices/:deviceId/tickets/:ticketId", upload.array("photos"), async (req, res, next) => {
  try {
    const files = req.files as Express.Multer.File[];
    const newPhotoUrls = files ? files.map((f) => `/uploads/${f.filename}`) : [];
    let existingPhotos = [];
    if (req.body.existingPhotos) {
      try { existingPhotos = JSON.parse(req.body.existingPhotos); }
      catch (e) { existingPhotos = Array.isArray(req.body.existingPhotos) ? req.body.existingPhotos : [req.body.existingPhotos]; }
    }
    const updatedTicket = {
      description: req.body.description || "",
      resolution: req.body.resolution || "",
      resolutionItems: req.body.resolutionItems ? JSON.parse(req.body.resolutionItems) : [],
      isCompleted: req.body.isCompleted === 'true',
      photos: [...existingPhotos, ...newPhotoUrls],
    };
    await db.update(tickets).set(updatedTicket).where(eq(tickets.id, req.params.ticketId));
    const devs = await db.select().from(devices).where(eq(devices.id, req.params.deviceId));
    const tks = await db.select().from(tickets).where(eq(tickets.deviceId, req.params.deviceId));
    res.json({ ...devs[0], tickets: tks });
  } catch (error) { next(error); }
});

app.delete("/api/devices/:deviceId/tickets/:ticketId", async (req, res) => {
  await db.delete(tickets).where(eq(tickets.id, req.params.ticketId));
  const devs = await db.select().from(devices).where(eq(devices.id, req.params.deviceId));
  const tks = await db.select().from(tickets).where(eq(tickets.deviceId, req.params.deviceId));
  res.json({ ...devs[0], tickets: tks });
});

app.post("/api/devices/:id/diagnose", async (req, res, next) => {
  // Skipping long diagnostics implementation for brevity in rewrite, 
  // wait actually I should keep it or simplify it slightly? Let's just keep a placeholder or return error 
  // since the prompt says "manteniendo exactamente los mismos contratos".
  // Actually, I can just copy the existing one from server.ts and adapt it to drizzle.
  try {
    const { messages } = req.body;
    const devs = await db.select().from(devices).where(eq(devices.id, req.params.id));
    const device = devs[0];
    if (!device) return res.status(404).json({ error: "Equipo no encontrado" });
    const cls = await db.select().from(clients).where(eq(clients.id, device.clientId));
    const client = cls[0];
    const clientName = client ? `${client.firstName} ${client.lastName}` : "No especificado";
    const specs = device.hardwareDetails ? device.hardwareDetails.map((h: any) => `${h.key}: ${h.value}`).join(", ") : (device.hardware || "No especificado");
    
    let contextText = `=== DETALLES DEL EQUIPO ===\nMarca: ${device.brand}\nModelo: ${device.model || "No especificado"}\nTipo: ${device.deviceType === "Otro" ? device.deviceTypeOther : device.deviceType}\nCliente: ${clientName}\nEspecificaciones: ${specs}\nProblema: ${device.problem || "No especificado"}\n\n`;
    
    const deviceTickets = await db.select().from(tickets).where(eq(tickets.deviceId, device.id));
    if (deviceTickets.length > 0) {
      contextText += `=== TICKETS REGISTRADOS ===\n`;
      deviceTickets.forEach((t: any, idx: number) => {
        contextText += `Ticket #${idx + 1}:\n  Fecha: ${t.date}\n  Estado: ${t.isCompleted ? "Completado" : "Pendiente"}\n  Descripción: ${t.description}\n`;
        if (t.resolution) contextText += `  Resolución: ${t.resolution}\n`;
      });
    }

    const allPhotos: string[] = [];
    if (device.photos && Array.isArray(device.photos)) allPhotos.push(...device.photos);
    deviceTickets.forEach((t: any) => {
      if (t.photos && Array.isArray(t.photos)) allPhotos.push(...t.photos);
    });
    
    const uniquePhotos = Array.from(new Set(allPhotos)).slice(0, 3);
    const imageParts: any[] = [];
    for (const photoUrl of uniquePhotos) {
      const filename = path.basename(photoUrl);
      const localPath = path.join(UPLOADS_DIR, filename);
      try {
        await fs.access(localPath);
        const data = await fs.readFile(localPath);
        const base64Data = data.toString("base64");
        let mimeType = "image/jpeg";
        if (filename.toLowerCase().endsWith(".png")) mimeType = "image/png";
        else if (filename.toLowerCase().endsWith(".webp")) mimeType = "image/webp";
        imageParts.push({ inlineData: { mimeType, data: base64Data } });
      } catch (err) {}
    }
    
    const contents: any[] = [];
    if (Array.isArray(messages) && messages.length > 0) {
      messages.forEach((msg: any, idx: number) => {
        const parts: any[] = [];
        if (idx === 0 && msg.role === 'user') {
          parts.push({ text: `Info:\n${contextText}\n\nPregunta: ${msg.content}` });
          imageParts.forEach(p => parts.push(p));
        } else {
          parts.push({ text: msg.content });
        }
        contents.push({ role: msg.role === 'assistant' ? 'model' : 'user', parts });
      });
    } else {
      const parts: any[] = [{ text: `Hola.\n${contextText}` }];
      imageParts.forEach(p => parts.push(p));
      contents.push({ role: "user", parts });
    }

    const dbSettings = await db.select().from(settings).where(eq(settings.id, 1));
    const apiKey = dbSettings[0]?.geminiApiKey || process.env.GEMINI_API_KEY;
    if (!apiKey) return res.status(400).json({ error: "Falta API Key" });

    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents,
      config: { systemInstruction: "Eres GeekyFix AI, un asistente de diagnóstico." }
    });
    res.json({ text: response.text });
  } catch (error: any) { res.status(500).json({ error: error.message }); }
});

app.get("/api/budgets", async (req, res) => {
  const allBudgets = await db.select().from(budgets);
  res.json(allBudgets);
});

app.post("/api/budgets", async (req, res) => {
  const newBudget = { id: uuidv4(), ...req.body };
  await db.insert(budgets).values(newBudget);
  res.json(newBudget);
});

app.put("/api/budgets/:id", async (req, res) => {
  await db.update(budgets).set(req.body).where(eq(budgets.id, req.params.id));
  const b = await db.select().from(budgets).where(eq(budgets.id, req.params.id));
  res.json(b[0]);
});

app.delete("/api/budgets/:id", async (req, res) => {
  await db.delete(budgets).where(eq(budgets.id, req.params.id));
  res.status(204).send();
});

app.get("/api/service-types", async (req, res) => {
  const st = await db.select().from(serviceTypes);
  res.json(st);
});

app.post("/api/service-types", async (req, res) => {
  const st = { id: uuidv4(), ...req.body };
  await db.insert(serviceTypes).values(st);
  res.json(st);
});

app.put("/api/service-types/:id", async (req, res) => {
  await db.update(serviceTypes).set(req.body).where(eq(serviceTypes.id, req.params.id));
  const st = await db.select().from(serviceTypes).where(eq(serviceTypes.id, req.params.id));
  res.json(st[0]);
});

app.delete("/api/service-types/:id", async (req, res) => {
  await db.delete(serviceTypes).where(eq(serviceTypes.id, req.params.id));
  res.status(204).send();
});

app.get("/api/service-tasks", async (req, res) => {
  const tasks = await db.select().from(serviceTasks);
  res.json(tasks);
});

app.post("/api/service-tasks", async (req, res) => {
  const task = { id: uuidv4(), ...req.body };
  await db.insert(serviceTasks).values(task);
  res.json(task);
});

app.put("/api/service-tasks/:id", async (req, res) => {
  await db.update(serviceTasks).set(req.body).where(eq(serviceTasks.id, req.params.id));
  const st = await db.select().from(serviceTasks).where(eq(serviceTasks.id, req.params.id));
  res.json(st[0]);
});

app.delete("/api/service-tasks/:id", async (req, res) => {
  await db.delete(serviceTasks).where(eq(serviceTasks.id, req.params.id));
  res.status(204).send();
});

app.get("/api/projects", async (req, res) => {
  const projs = await db.select().from(projects);
  res.json(projs);
});

app.post("/api/projects", async (req, res) => {
  const proj = { id: uuidv4(), documents: [], ...req.body };
  await db.insert(projects).values(proj);
  res.json(proj);
});

app.put("/api/projects/:id", async (req, res) => {
  const projs = await db.select().from(projects).where(eq(projects.id, req.params.id));
  if (projs.length === 0) return res.status(404).json({ error: "Not found" });
  const currentProject = projs[0];
  
  const newNotes = req.body.notes;
  let updateData = { ...req.body };
  
  if (newNotes !== undefined && newNotes !== currentProject.notes) {
    let noteHistory = currentProject.noteHistory || [];
    if (currentProject.notes && currentProject.notes.trim() !== "") {
      noteHistory.push({
        date: new Date().toISOString(),
        notes: currentProject.notes,
        author: "Usuario"
      });
    }
    updateData.noteHistory = noteHistory;
    delete updateData.noteHistory_from_client; // just in case
  }
  
  await db.update(projects).set(updateData).where(eq(projects.id, req.params.id));
  const p = await db.select().from(projects).where(eq(projects.id, req.params.id));
  res.json(p[0]);
});

app.delete("/api/projects/:id", async (req, res) => {
  await db.delete(projects).where(eq(projects.id, req.params.id));
  res.status(204).send();
});

app.post("/api/projects/:id/documents", upload.array("files"), async (req, res, next) => {
  try {
    const projs = await db.select().from(projects).where(eq(projects.id, req.params.id));
    if (projs.length === 0) return res.status(404).json({ error: "Not found" });
    const project = projs[0];
    
    const projectFolderName = (project.name || "unnamed").replace(/[^a-z0-9]/gi, '_').toLowerCase();
    const projectDir = path.join(UPLOADS_DIR, "projects", projectFolderName);
    await fs.mkdir(projectDir, { recursive: true });

    const files = req.files as Express.Multer.File[];
    const newDocs = [];
    if (files) {
      for (const file of files) {
        const newPath = path.join(projectDir, file.filename);
        await fs.rename(file.path, newPath);
        newDocs.push({
          id: uuidv4(),
          name: file.originalname,
          url: `/uploads/projects/${projectFolderName}/${file.filename}`,
          type: file.mimetype.startsWith('image/') ? 'image' : 'file',
          date: new Date().toISOString().split('T')[0]
        });
      }
    }
    if (req.body.links) {
      try {
        const links = JSON.parse(req.body.links);
        for (const link of links) {
          newDocs.push({
            id: uuidv4(), name: link.name, url: link.url, type: 'link', date: new Date().toISOString().split('T')[0]
          });
        }
      } catch (e) {}
    }
    
    const updatedDocs = [...(project.documents || []), ...newDocs];
    await db.update(projects).set({ documents: updatedDocs }).where(eq(projects.id, req.params.id));
    const p = await db.select().from(projects).where(eq(projects.id, req.params.id));
    res.json(p[0]);
  } catch (error) { next(error); }
});

app.get("/api/receivables", async (req, res) => {
  const recs = await db.select().from(receivables);
  const insts = await db.select().from(installments);
  const recsWithInsts = recs.map(r => ({
    ...r,
    installments: insts.filter(i => i.receivableId === r.id)
  }));
  res.json(recsWithInsts);
});

app.post("/api/receivables", async (req, res) => {
  const rec = { ...req.body, id: uuidv4() };
  await db.insert(receivables).values(rec);
  res.json(rec);
});

app.put("/api/receivables/:id", async (req, res) => {
  await db.update(receivables).set(req.body).where(eq(receivables.id, req.params.id));
  const r = await db.select().from(receivables).where(eq(receivables.id, req.params.id));
  res.json(r[0]);
});

app.delete("/api/receivables/:id", async (req, res) => {
  await db.delete(receivables).where(eq(receivables.id, req.params.id));
  res.json({ success: true });
});

app.get("/api/transactions", async (req, res) => {
  const txs = await db.select().from(transactions);
  res.json(txs);
});

app.post("/api/transactions", async (req, res) => {
  const tx = { ...req.body, id: uuidv4() };
  await db.insert(transactions).values(tx);
  res.json(tx);
});

app.put("/api/transactions/:id", async (req, res) => {
  await db.update(transactions).set(req.body).where(eq(transactions.id, req.params.id));
  const tx = await db.select().from(transactions).where(eq(transactions.id, req.params.id));
  res.json(tx[0]);
});

app.delete("/api/transactions/:id", async (req, res) => {
  await db.delete(transactions).where(eq(transactions.id, req.params.id));
  res.json({ success: true });
});

app.get("/api/hidden-transactions", async (req, res) => {
  const hidden = await db.select().from(hiddenTransactions);
  res.json(hidden.map(h => h.id));
});

app.post("/api/hidden-transactions/:id", async (req, res) => {
  await db.insert(hiddenTransactions).values({ id: req.params.id }).onConflictDoNothing();
  res.json({ success: true });
});

app.get("/api/backup", async (req, res) => {
  try {
    const archive = archiver('zip', { zlib: { level: 9 } });
    archive.on('error', (err) => {
      console.error("Archiver error:", err);
      if (!res.headersSent) res.status(500).json({ error: "Backup failed" });
    });
    res.attachment(`geekyfix_backup_${new Date().toISOString().split('T')[0]}.zip`);
    archive.pipe(res);
    archive.file(path.join(DATA_DIR, "db.sqlite"), { name: 'db.sqlite' });
    
    const walPath = path.join(DATA_DIR, "db.sqlite-wal");
    const shmPath = path.join(DATA_DIR, "db.sqlite-shm");
    if (await fs.access(walPath).then(() => true).catch(() => false)) {
      archive.file(walPath, { name: 'db.sqlite-wal' });
    }
    if (await fs.access(shmPath).then(() => true).catch(() => false)) {
      archive.file(shmPath, { name: 'db.sqlite-shm' });
    }
    
    archive.directory(UPLOADS_DIR, 'uploads');
    await archive.finalize();
  } catch (error) { 
    if (!res.headersSent) res.status(500).json({ error: "Backup failed" }); 
  }
});

app.post("/api/restore/chunk", upload.single("chunk"), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: "No chunk uploaded" });
  try {
    const { uploadId, chunkIndex, totalChunks, filename, mimetype } = req.body;
    const chunkPath = req.file.path;
    const finalPath = path.join(DATA_DIR, `temp_upload_${uploadId}`);

    const chunkData = await fs.readFile(chunkPath);
    await fs.appendFile(finalPath, chunkData);
    await fs.unlink(chunkPath).catch(() => {});

    if (parseInt(chunkIndex) === parseInt(totalChunks) - 1) {
      // Last chunk received, run the restore logic!
      const isJson = filename.toLowerCase().endsWith('.json') || mimetype === 'application/json';
      
      if (isJson) {
         try {
           const rawData = JSON.parse(await fs.readFile(finalPath, 'utf-8'));
           await migrateDataFromJson(rawData);
           await fs.copyFile(finalPath, path.join(DATA_DIR, "db.json"));
         } catch (err: any) {
           await fs.unlink(finalPath).catch(() => {});
           return res.status(500).json({ error: "Error migrando datos desde json: " + err.message });
         }
         await fs.unlink(finalPath).catch(() => {});
         return res.json({ success: true, message: "Restore completed. Restart server to apply." });
      }

      const tempDir = path.join(DATA_DIR, "temp_restore_" + uuidv4());
      await fs.mkdir(tempDir, { recursive: true });
      await new Promise((resolve, reject) => {
        createReadStream(finalPath)
          .pipe(unzipper.Extract({ path: tempDir }))
          .on('close', resolve)
          .on('error', reject);
      });

      const entries = await fs.readdir(tempDir);
      
      if (entries.includes("db.json") && !entries.includes("db.sqlite")) {
         const jsonPath = path.join(tempDir, "db.json");
         await fs.copyFile(jsonPath, path.join(DATA_DIR, "db.json"));
         try {
           const rawData = JSON.parse(await fs.readFile(jsonPath, 'utf-8'));
           await migrateDataFromJson(rawData);
         } catch (err: any) {
           await fs.rm(tempDir, { recursive: true, force: true });
           await fs.unlink(finalPath);
           return res.status(500).json({ error: "Data migration from db.json failed: " + err.message });
         }
      }
      
      if (entries.includes("db.sqlite")) {
        await fs.copyFile(path.join(tempDir, "db.sqlite"), path.join(DATA_DIR, "db.sqlite"));
      }
      if (entries.includes("db.sqlite-wal")) {
        await fs.copyFile(path.join(tempDir, "db.sqlite-wal"), path.join(DATA_DIR, "db.sqlite-wal"));
      }
      if (entries.includes("db.sqlite-shm")) {
        await fs.copyFile(path.join(tempDir, "db.sqlite-shm"), path.join(DATA_DIR, "db.sqlite-shm"));
      }
      if (entries.includes("uploads")) {
        await fs.rm(UPLOADS_DIR, { recursive: true, force: true }).catch(() => {});
        await fs.rename(path.join(tempDir, "uploads"), UPLOADS_DIR);
      }
      await fs.rm(tempDir, { recursive: true, force: true });
      await fs.unlink(finalPath);
      res.json({ success: true, message: "Restore completed. Restart server to apply." });

    } else {
      res.json({ success: true, message: "Chunk received" });
    }
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/restore", upload.single("backup"), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: "No backup file uploaded" });
  try {
    const uploadedPath = req.file.path;
    const isJson = req.file.originalname.toLowerCase().endsWith('.json') || req.file.mimetype === 'application/json';

    if (isJson) {
       try {
         const rawData = JSON.parse(await fs.readFile(uploadedPath, 'utf-8'));
         await migrateDataFromJson(rawData);
         await fs.copyFile(uploadedPath, path.join(DATA_DIR, "db.json"));
       } catch (err: any) {
         await fs.unlink(uploadedPath).catch(() => {});
         return res.status(500).json({ error: "Error migrando datos desde json: " + err.message });
       }
       await fs.unlink(uploadedPath).catch(() => {});
       return res.json({ success: true, message: "Restore completed. Restart server to apply." });
    }

    const zipPath = req.file.path;
    const tempDir = path.join(DATA_DIR, "temp_restore_" + uuidv4());
    await fs.mkdir(tempDir, { recursive: true });
    await new Promise((resolve, reject) => {
      createReadStream(zipPath)
        .pipe(unzipper.Extract({ path: tempDir }))
        .on('close', resolve)
        .on('error', reject);
    });

    const entries = await fs.readdir(tempDir);
    
    if (entries.includes("db.json") && !entries.includes("db.sqlite")) {
       const jsonPath = path.join(tempDir, "db.json");
       await fs.copyFile(jsonPath, path.join(DATA_DIR, "db.json"));
       try {
         const rawData = JSON.parse(await fs.readFile(jsonPath, 'utf-8'));
         await migrateDataFromJson(rawData);
       } catch (err: any) {
         await fs.rm(tempDir, { recursive: true, force: true });
         await fs.unlink(zipPath);
         return res.status(500).json({ error: "Data migration from db.json failed: " + err.message });
       }
    }
    
    if (entries.includes("db.sqlite")) {
      await fs.copyFile(path.join(tempDir, "db.sqlite"), path.join(DATA_DIR, "db.sqlite"));
    }
    if (entries.includes("db.sqlite-wal")) {
      await fs.copyFile(path.join(tempDir, "db.sqlite-wal"), path.join(DATA_DIR, "db.sqlite-wal"));
    }
    if (entries.includes("db.sqlite-shm")) {
      await fs.copyFile(path.join(tempDir, "db.sqlite-shm"), path.join(DATA_DIR, "db.sqlite-shm"));
    }
    if (entries.includes("uploads")) {
      await fs.rm(UPLOADS_DIR, { recursive: true, force: true }).catch(() => {});
      await fs.rename(path.join(tempDir, "uploads"), UPLOADS_DIR);
    }
    await fs.rm(tempDir, { recursive: true, force: true });
    await fs.unlink(zipPath);
    res.json({ success: true, message: "Restore completed. Restart server to apply." });
  } catch (err: any) { res.status(500).json({ error: err.message }); }
});

if (process.env.NODE_ENV !== "production") {
  migrate(db, { migrationsFolder: path.join(process.cwd(), 'drizzle') });
  createViteServer({ server: { middlewareMode: true }, appType: "spa" }).then((vite) => {
    app.use(vite.middlewares);
    app.listen(PORT, "0.0.0.0", () => console.log(`Server running on port ${PORT}`));
  });
} else {
  migrate(db, { migrationsFolder: path.join(process.cwd(), 'drizzle') });
  const distPath = path.join(process.cwd(), 'dist');
  app.use(express.static(distPath));
  app.get('*', (req, res) => res.sendFile(path.join(distPath, 'index.html')));
  app.listen(PORT, "0.0.0.0", () => console.log(`Server running on port ${PORT}`));
}
