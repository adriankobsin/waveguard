import fs from "fs";
import path from "path";
import { pingHost } from "../scanner/ping.js";
import { config } from "./lib/config.js";
import { encryptSecrets, decryptSecrets } from "./lib/secrets.js";

const DATA_PATH = config.dataPath;

let saveTimer = null;
let pendingDb = null;

export function extractPersistentState(db) {
  return {
    equipment: db.equipment || [],
    cables: db.cables || [],
    actionLogs: db.actionLogs || [],
    maintenanceTasks: db.maintenanceTasks || [],
    automationRules: db.automationRules || [],
    systemSettings: db.systemSettings || [],
    layoutTopology: db.layoutTopology || [],
    rackLayouts: db.rackLayouts || [],
    signalLinks: db.signalLinks || [],
    deviceGroups: db.deviceGroups || [],
    speedTests: db.speedTests || [],
    documents: db.documents || [],
    users: db.users || [],
    sessions: db.sessions || {},
    monitors: db.monitors || [],
    notificationChannels: db.notificationChannels || [],
    alertEvents: db.alertEvents || [],
    configBackups: db.configBackups || [],
    backups: db.backups || [],
    accountLog: db.accountLog || [],
    deckMap: db.deckMap || null,
  };
}

function doSave(db) {
  try {
    const dir = path.dirname(DATA_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const tmp = DATA_PATH + ".tmp";
    const serializable = encryptSecrets(extractPersistentState(db));
    const json = JSON.stringify(serializable, null, 2);
    fs.writeFileSync(tmp, json, { encoding: "utf-8", mode: 0o600 });
    try {
      fs.renameSync(tmp, DATA_PATH);
    } catch (renameErr) {
      // Windows/OneDrive often blocks atomic rename — fall back to overwrite.
      if (renameErr.code === "EPERM" || renameErr.code === "EEXIST") {
        fs.writeFileSync(DATA_PATH, json, "utf-8");
        try {
          fs.unlinkSync(tmp);
        } catch {
          /* ignore */
        }
      } else {
        throw renameErr;
      }
    }
  } catch (err) {
    console.error("[persistence] Write failed:", err.message);
  }
}

export function queueSave(db) {
  pendingDb = db;
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    if (pendingDb) doSave(pendingDb);
    pendingDb = null;
  }, 500);
}

/** Write immediately (used on shutdown). */
export function flushSave(db) {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = null;
  pendingDb = null;
  doSave(db);
}

export function loadPersistedDb() {
  try {
    if (fs.existsSync(DATA_PATH)) {
      const raw = fs.readFileSync(DATA_PATH, "utf-8");
      const parsed = decryptSecrets(JSON.parse(raw));
      console.log(`[persistence] Restored from ${DATA_PATH}`);
      return parsed;
    }
  } catch (err) {
    console.error("[persistence] Load failed:", err.message);
  }
  console.log("[persistence] No data file found, starting fresh");
  return null;
}

export async function pingAllOnStartup(equipment, maxConcurrent = 20) {
  const withIp = equipment.filter(e => e.ip);
  if (!withIp.length) return;
  console.log(`[persistence] Pinging ${withIp.length} devices to refresh status…`);
  const batches = [];
  for (let i = 0; i < withIp.length; i += maxConcurrent) {
    batches.push(withIp.slice(i, i + maxConcurrent));
  }
  for (const batch of batches) {
    const results = await Promise.allSettled(
      batch.map(async (eq) => {
        try {
          const result = await pingHost(eq.ip);
          eq.status = result.alive ? "online" : "offline";
          if (result.ms != null) eq.responseTimeMs = result.ms;
        } catch {
          eq.status = "offline";
        }
      })
    );
  }
  const online = equipment.filter(e => e.status === "online").length;
  const offline = equipment.filter(e => e.status === "offline").length;
  console.log(`[persistence] Status refresh complete: ${online} online, ${offline} offline`);
}
