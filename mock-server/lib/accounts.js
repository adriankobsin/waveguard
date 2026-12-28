/**
 * Accounts & Passwords: the vessel's logins and Wi-Fi passwords.
 *
 * The entries live in the "device-credentials-vault" settings row, so they are
 * encrypted on disk by persistence.js and travel with the administrator's data
 * export. Nothing else may read that row: the generic settings API and the
 * in-app backups leave it out, and the routes here never send a password
 * except for one entry at a time, to an administrator, with a log entry.
 */
import crypto from "crypto";
import {
  CREDENTIALS_VAULT_KEY,
  normalizeCredential,
  normalizeCredentialsVault,
  mergeCredentialsIntoVault,
  linkCredentialsToEquipment,
  upsertEquipmentCredential,
} from "../../src/lib/credentials/credentialsVault.js";
import { WIFI_NAME_HEADING, WIFI_PASSWORD_HEADING, WIFI_VLAN_HEADING, wifiVlanName } from "../../src/lib/credentials/extractCredentials.js";

const LOG_LIMIT = 500;
const EDITABLE = ["label", "platform", "host", "loginUrl", "username", "equipmentId", "notes"];

const httpError = (status, message) => Object.assign(new Error(message), { status });
const text = (v) => (v == null ? "" : String(v).trim());

export const isVaultSetting = (row) => row?.key === CREDENTIALS_VAULT_KEY;

/** Settings rows without the vault, for anything that is not this module. */
export const withoutVault = (rows) => (rows || []).filter((r) => !isVaultSetting(r));

/** A stored in-app backup without the vault (older ones were saved with it). */
export function redactBackup(backup) {
  if (!backup?.snapshot?.systemSettings) return backup;
  return { ...backup, snapshot: { ...backup.snapshot, systemSettings: withoutVault(backup.snapshot.systemSettings) } };
}

// ------------------------------------------------- Wi-Fi rows in the equipment list
const WIFI_SHEET = /wlan|wi-?fi|wireless|ssid/i;
const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;
const MAC = /^([0-9a-f]{2}[:.-]?){5}[0-9a-f]{2}$/i;
/** Text columns the spreadsheet import may have put a password or network name in. */
export const WIFI_FIELDS = ["name", "location", "model", "firmware", "notes", "serial", "mac"];

/**
 * Equipment rows that came from the workbook's Wi-Fi sheet but are not devices
 * (no address). Below the access points, that sheet has a small table titled
 * "SSIDs" with the headings "VLAN ID" and "Password". Older imports turned the
 * title, the headings and the networks into equipment; the headings tell which
 * field each column landed in. Without a heading row nothing is reported,
 * because an access point with no address yet looks much the same.
 */
export function findWifiEntries(equipment) {
  const found = [];
  const bySheet = new Map();
  for (const e of equipment || []) {
    const sheet = text(e.importSource?.sheet);
    if (!WIFI_SHEET.test(sheet)) continue;
    if (IPV4.test(text(e.ip)) || MAC.test(text(e.mac))) continue;
    if (!bySheet.has(sheet)) bySheet.set(sheet, []);
    bySheet.get(sheet).push(e);
  }

  for (const [sheet, rows] of bySheet) {
    const fieldWith = (e, re) => WIFI_FIELDS.find((f) => re.test(text(e[f])));
    const heading = rows.find((e) => fieldWith(e, WIFI_PASSWORD_HEADING));
    if (!heading) continue;
    const headingRow = Number(heading.importSource?.row) || 0;
    const passwordField = fieldWith(heading, WIFI_PASSWORD_HEADING);
    const nameField = fieldWith(heading, WIFI_NAME_HEADING);
    const vlanField = fieldWith(heading, WIFI_VLAN_HEADING);

    for (const e of rows) {
      const row = Number(e.importSource?.row) || 0;
      const isTitle = row === headingRow - 1 && WIFI_NAME_HEADING.test(text(e.name));
      if (row < headingRow && !isTitle) continue;
      const fields = Object.fromEntries(WIFI_FIELDS.map((f) => [f, text(e[f])]).filter(([, v]) => v));
      const vlan = fields[vlanField];
      found.push({
        equipmentId: e.id,
        sheet,
        row: row || null,
        isHeading: isTitle || e === heading,
        fields,
        columns: Object.fromEntries(Object.keys(fields).map((f) => [f, text(heading[f]) || f])),
        passwordField: fields[passwordField] ? passwordField : "",
        name: fields[nameField] || (vlan ? wifiVlanName(vlan) : ""),
      });
    }
  }
  return found.sort((a, b) => (a.row || 0) - (b.row || 0));
}

/** Remove a moved row from the in-app backups, where it is still readable. */
function scrubFromBackups(backups, row) {
  const same = (e) =>
    text(e.name) === text(row.name) &&
    text(e.importSource?.sheet) === text(row.importSource?.sheet) &&
    text(e.importSource?.row) === text(row.importSource?.row);
  let removed = 0;
  for (const b of backups || []) {
    if (!Array.isArray(b?.snapshot?.equipment)) continue;
    const kept = b.snapshot.equipment.filter((e) => !same(e));
    removed += b.snapshot.equipment.length - kept.length;
    b.snapshot.equipment = kept;
  }
  return removed;
}

// ---------------------------------------------------------------- store
export function createAccounts(db) {
  if (!Array.isArray(db.accountLog)) db.accountLog = [];

  function vaultRow() {
    return db.systemSettings.find(isVaultSetting);
  }

  function all() {
    let raw = vaultRow()?.value;
    if (typeof raw === "string") {
      try {
        raw = JSON.parse(raw);
      } catch {
        raw = [];
      }
    }
    return normalizeCredentialsVault(raw || []);
  }

  function write(list) {
    const value = normalizeCredentialsVault(list);
    const row = vaultRow();
    if (row) row.value = value;
    else db.systemSettings.push({ id: `setting-cred-vault-${crypto.randomUUID()}`, key: CREDENTIALS_VAULT_KEY, value });
    return value;
  }

  // A vault saved as one JSON string would escape the per-field encryption on disk.
  if (typeof vaultRow()?.value === "string") write(all());

  function log(user, action, account) {
    db.accountLog.push({
      at: new Date().toISOString(),
      user: user?.username || "unknown",
      action,
      accountId: account.id,
      label: account.label,
    });
    if (db.accountLog.length > LOG_LIMIT) db.accountLog = db.accountLog.slice(-LOG_LIMIT);
  }

  function publicView({ password, ...rest }) {
    return { ...rest, hasPassword: !!password };
  }

  function find(list, id) {
    const account = list.find((a) => a.id === id);
    if (!account) throw httpError(404, "That account no longer exists. Reload the page.");
    return account;
  }

  function clean(input) {
    const patch = {};
    for (const k of EDITABLE) if (input?.[k] !== undefined) patch[k] = text(input[k]);
    if (patch.loginUrl && !/^https?:\/\//i.test(patch.loginUrl)) {
      throw httpError(400, "The login page must start with http:// or https://");
    }
    // A blank password means "unchanged"; removing one is explicit.
    if (typeof input?.password === "string" && input.password !== "") patch.password = input.password;
    else if (input?.clearPassword === true) patch.password = "";
    return patch;
  }

  return {
    all,
    list: () => all().map(publicView),

    create(input, user) {
      const patch = clean(input);
      if (!patch.label) throw httpError(400, "Give the account a name");
      const account = normalizeCredential({ ...patch, id: `cred-${crypto.randomUUID()}` });
      write([...all(), account]);
      log(user, "added", account);
      return publicView(account);
    },

    update(id, input, user) {
      const list = all();
      const account = find(list, id);
      const patch = clean(input);
      if (patch.label === "") throw httpError(400, "Give the account a name");
      Object.assign(account, patch, { updatedAt: new Date().toISOString() });
      write(list);
      log(user, "changed", account);
      return publicView(account);
    },

    remove(id, user) {
      const list = all();
      const account = find(list, id);
      write(list.filter((a) => a !== account));
      log(user, "deleted", account);
      return { success: true };
    },

    reveal(id, user, action) {
      const account = find(all(), id);
      log(user, action === "copy" ? "copied" : "viewed", account);
      return { password: account.password };
    },

    importBatch(incoming, user) {
      if (!Array.isArray(incoming)) throw httpError(400, "Nothing to import");
      const linked = linkCredentialsToEquipment(incoming, db.equipment)
        .map((c) => ({ ...c, id: `cred-${crypto.randomUUID()}` }));
      const usable = linked.filter((c) => c.username || c.password);
      write(mergeCredentialsIntoVault(all(), usable));
      if (usable.length) log(user, "imported", { id: "", label: `${usable.length} account${usable.length === 1 ? "" : "s"}` });
      return { credentialsImported: usable.length };
    },

    /**
     * Save the web login typed in a device's settings. The password already
     * stored here wins unless a new one was typed there.
     */
    saveDeviceLogin(input, user) {
      const equipmentId = text(input?.equipmentId);
      if (!equipmentId) throw httpError(400, "equipmentId required");
      const platform = text(input.platform) || "web";
      const list = all();
      const existing = list.find((c) => c.equipmentId === equipmentId && c.platform === platform);
      const patch = { ...clean(input), platform };
      if (existing?.password && !input.passwordChanged) delete patch.password;
      const { credentials, credentialId } = upsertEquipmentCredential(list, equipmentId, patch, patch.label);
      write(credentials);
      log(user, existing ? "changed" : "added", { id: credentialId, label: patch.label || "Device login" });
      return { credentialId };
    },

    wifiEntries: () => findWifiEntries(db.equipment),

    /**
     * Move Wi-Fi rows out of the equipment list. Every row is checked before
     * anything changes, so a bad request moves nothing.
     */
    moveWifiEntries(items, user) {
      if (!Array.isArray(items) || !items.length) throw httpError(400, "Choose at least one entry");
      const candidates = new Map(findWifiEntries(db.equipment).map((c) => [c.equipmentId, c]));
      const plan = [...new Map(items.map((i) => [i.equipmentId, i])).values()].map((item) => {
        const candidate = candidates.get(item.equipmentId);
        if (!candidate) throw httpError(409, "The equipment list has changed. Reload the page and try again.");
        if (candidate.isHeading) return { candidate };
        const field = text(item.passwordField);
        const label = text(item.name);
        if (!label) throw httpError(400, "Every entry needs a network name");
        if (!WIFI_FIELDS.includes(field) || !candidate.fields[field]) {
          throw httpError(400, `Choose which column holds the password for row ${candidate.row}`);
        }
        const rest = Object.entries(candidate.fields)
          .filter(([f, v]) => f !== field && v !== label && v !== candidate.fields[field])
          .map(([f, v]) => `${candidate.columns[f]}: ${v}`);
        return {
          candidate,
          account: normalizeCredential({
            id: `cred-${crypto.randomUUID()}`,
            label,
            platform: "wifi",
            password: candidate.fields[field],
            notes: rest.join(" · "),
          }),
        };
      });

      const accounts = plan.map((p) => p.account).filter(Boolean);
      write([...all(), ...accounts]);
      accounts.forEach((a) => log(user, "moved out of Equipment:", a));
      const ids = new Set(plan.map((p) => p.candidate.equipmentId));
      let backupCopiesRemoved = 0;
      for (const row of db.equipment.filter((e) => ids.has(e.id))) backupCopiesRemoved += scrubFromBackups(db.backups, row);
      db.equipment = db.equipment.filter((e) => !ids.has(e.id));
      return { moved: accounts.length, headingsRemoved: plan.length - accounts.length, backupCopiesRemoved };
    },

    activity: () => [...db.accountLog].reverse().slice(0, 100),
  };
}

export function registerAccountRoutes(app, { accounts, auth, save, broadcast }) {
  const admin = auth.requireAdmin;
  const tech = auth.requireRole("admin", "technician");
  const route = (fn, { changes } = {}) => (req, res) => {
    // Responses can carry a password: never keep them in a browser or proxy cache.
    res.setHeader("Cache-Control", "no-store");
    try {
      const result = fn(req);
      if (req.method !== "GET") save();
      if (changes) broadcast("data-changed", { method: req.method, path: req.path });
      res.json(result);
    } catch (err) {
      res.status(err.status || 500).json({ message: err.message });
    }
  };

  app.get("/api/accounts", admin, route(() => ({ accounts: accounts.list() })));
  app.get("/api/accounts/activity", admin, route(() => ({ activity: accounts.activity() })));
  app.get("/api/accounts/wifi-entries", admin, route(() => ({ entries: accounts.wifiEntries() })));
  app.post("/api/accounts/wifi-entries/move", admin, route((req) => accounts.moveWifiEntries(req.body?.items, req.user), { changes: true }));
  app.post("/api/accounts/import", admin, route((req) => accounts.importBatch(req.body?.accounts, req.user)));
  app.post("/api/accounts/device-login", tech, route((req) => accounts.saveDeviceLogin(req.body, req.user)));
  app.post("/api/accounts", admin, route((req) => accounts.create(req.body, req.user)));
  app.put("/api/accounts/:id", admin, route((req) => accounts.update(req.params.id, req.body, req.user)));
  app.delete("/api/accounts/:id", admin, route((req) => accounts.remove(req.params.id, req.user)));
  app.post("/api/accounts/:id/reveal", admin, route((req) => accounts.reveal(req.params.id, req.user, req.body?.action)));
}
