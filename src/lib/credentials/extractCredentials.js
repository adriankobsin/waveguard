import { normalizeHeader } from "../spreadsheet/schemas.js";

const USERNAME_HEADERS = new Set([
  "username",
  "user name",
  "user",
  "login",
  "login name",
  "admin user",
  "admin username",
  "snmp user",
  "ssh user",
]);

const PASSWORD_HEADERS = new Set([
  "password",
  "passwd",
  "pwd",
  "pass",
  "admin password",
  "admin pass",
  "snmp community",
  "community",
  "snmp v2 community",
  "ssh password",
  "enable password",
  "secret",
]);

const HOST_HEADERS = new Set([
  "management ip",
  "mgmt ip",
  "ip address",
  "ipv4",
  "ip",
  "host",
  "host ip",
  "device ip",
]);

const NAME_HEADERS = new Set([
  "hostname",
  "host name",
  "equipment name",
  "device name",
  "asset name",
  "end device",
  "device",
  "equipment",
  "name",
  "label",
]);

const PLATFORM_HEADERS = new Set([
  "platform",
  "system",
  "vendor",
  "device type",
]);

const LOGIN_URL_HEADERS = new Set([
  "login url",
  "web url",
  "management url",
  "url",
  "portal url",
]);

const NOTES_HEADERS = new Set(["notes", "comments", "remarks"]);

function cellStr(v) {
  if (v == null || v === "") return "";
  if (typeof v === "number" && !Number.isNaN(v)) return String(v);
  return String(v).trim();
}

function isEmptyRow(row) {
  return !row || row.every((c) => cellStr(c) === "");
}

function findColumn(headers, candidates) {
  for (let i = 0; i < headers.length; i++) {
    const h = headers[i];
    if (!h) continue;
    if (candidates.has(h)) return i;
    for (const c of candidates) {
      // Avoid empty-string / tiny substring false positives ("pass" in random text).
      if (!c || c.length < 3) continue;
      if (h === c) return i;
      if (h.length >= c.length && h.includes(c)) return i;
    }
  }
  return -1;
}

function mapCredentialColumns(headers) {
  const username = findColumn(headers, USERNAME_HEADERS);
  const password = findColumn(headers, PASSWORD_HEADERS);
  const host = findColumn(headers, HOST_HEADERS);
  const name = findColumn(headers, NAME_HEADERS);
  const platform = findColumn(headers, PLATFORM_HEADERS);
  const loginUrl = findColumn(headers, LOGIN_URL_HEADERS);
  const notes = findColumn(headers, NOTES_HEADERS);
  const hasCredentialData = username >= 0 || password >= 0;
  return { username, password, host, name, platform, loginUrl, notes, hasCredentialData };
}

function inferPlatform(sheetName, deviceName, explicit) {
  const p = String(explicit || "").trim().toLowerCase();
  if (p.includes("peplink")) return "peplink";
  if (p.includes("cisco")) return "cisco";
  if (p.includes("fortinet") || p.includes("fortigate")) return "fortinet";
  if (p.includes("unifi") || p.includes("ubiquiti")) return "unifi";
  if (p.includes("kerio")) return "kerio";
  if (p.includes("lutron")) return "lutron";
  if (p.includes("snmp")) return "snmp";
  if (p.includes("ssh")) return "ssh";

  const sheet = String(sheetName || "").toLowerCase();
  if (sheet.includes("wan") || sheet.includes("router") || sheet.includes("peplink")) return "peplink";
  if (sheet.includes("firewall") || sheet.includes("forti")) return "fortinet";
  if (sheet.includes("wlan") || sheet.includes("unifi")) return "unifi";
  if (/\bsw\b|switch|core sw/i.test(sheet)) return "cisco";

  const name = String(deviceName || "").toLowerCase();
  if (name.includes("peplink")) return "peplink";
  if (name.includes("cisco") || /^sw\d/i.test(name)) return "cisco";
  if (name.includes("forti")) return "fortinet";
  if (name.includes("unifi")) return "unifi";

  return "web";
}

function buildLoginUrl(host, loginUrl) {
  const url = String(loginUrl || "").trim();
  if (url) return url;
  const h = String(host || "").trim();
  if (!h) return "";
  if (/^https?:\/\//i.test(h)) return h;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h)) return `https://${h}/`;
  return "";
}

function pickCell(row, index) {
  return index >= 0 ? cellStr(row[index]) : "";
}

function rowToCredential(sheetName, row, cols, headerRow, rowNumber) {
  const username = pickCell(row, cols.username);
  const password = pickCell(row, cols.password);
  // Require a real login pair — password-only rows from mis-detected headers
  // were creating junk vault entries (e.g. password "AV" / "3").
  if (!username || !password) return null;

  const host = pickCell(row, cols.host);
  const deviceName = pickCell(row, cols.name);
  if (!host && !deviceName) return null;

  const platform = inferPlatform(sheetName, deviceName, pickCell(row, cols.platform));
  const loginUrl = buildLoginUrl(host, pickCell(row, cols.loginUrl));
  const notes = pickCell(row, cols.notes);
  const labelBase = deviceName || host || sheetName;

  return {
    label: `${labelBase} login`.trim(),
    equipmentName: deviceName,
    platform,
    host,
    loginUrl,
    username,
    password,
    notes: notes || `Imported from ${sheetName} row ${rowNumber}`,
    importSource: { sheet: sheetName, row: rowNumber, headerRow, source: "spreadsheet" },
  };
}

/**
 * Scan raw sheet rows for username/password columns and extract credential records.
 */
export function extractCredentialsFromSheetRows(sheetName, rows) {
  if (!rows?.length) return [];
  const found = [];
  const scanLimit = Math.min(rows.length, 40);

  for (let h = 0; h < scanLimit; h++) {
    const headers = (rows[h] || []).map(cellStr).map(normalizeHeader);
    // Need an explicit username column — "password"/"pass" alone matches too many sheets.
    const cols = mapCredentialColumns(headers);
    if (cols.username < 0 || cols.password < 0) continue;

    let rowsFromHeader = 0;
    for (let r = h + 1; r < rows.length; r++) {
      if (isEmptyRow(rows[r])) continue;
      const cred = rowToCredential(sheetName, rows[r], cols, h + 1, r + 1);
      if (cred) {
        found.push(cred);
        rowsFromHeader += 1;
      }
    }
    // First header row that yields credentials wins — avoid re-scanning data rows as headers.
    if (rowsFromHeader > 0) break;
  }

  return found;
}

export const WIFI_NAME_HEADING = /^(ssid|wlan|wi-?fi|wlan name|network name|wi-?fi name)s?$/i;
export const WIFI_PASSWORD_HEADING = /^(password|passphrase|psk|pre-?shared key|wpa[23]? key|wi-?fi password)s?$/i;
export const WIFI_VLAN_HEADING = /^vlan( id)?$/i;

/** Stand-in name for a network whose SSID is not in the sheet. */
export const wifiVlanName = (vlan) => `Wi-Fi VLAN ${String(vlan).replace(/^vlan\s*/i, "")}`;

/**
 * Wi-Fi networks listed in a small table inside a sheet: a heading row with a
 * password column and a network name or VLAN column, but no username column.
 * `rowIndexes` are the rows the table takes up, so the equipment parser can
 * skip them; read as devices, they would show passwords in the equipment list.
 */
export function extractWifiNetworks(sheetName, rows) {
  const none = { credentials: [], rowIndexes: new Set() };
  const cells = (row) => (row || []).map(cellStr);
  const h = (rows || []).findIndex((row) => {
    const c = cells(row);
    return (
      c.some((v) => WIFI_PASSWORD_HEADING.test(v)) &&
      c.some((v) => WIFI_NAME_HEADING.test(v) || WIFI_VLAN_HEADING.test(v)) &&
      !c.some((v) => USERNAME_HEADERS.has(normalizeHeader(v)) || HOST_HEADERS.has(normalizeHeader(v)))
    );
  });
  if (h < 0) return none;

  const headings = cells(rows[h]);
  const passwordCol = headings.findIndex((v) => WIFI_PASSWORD_HEADING.test(v));
  const nameCol = headings.findIndex((v) => WIFI_NAME_HEADING.test(v));
  const vlanCol = headings.findIndex((v) => WIFI_VLAN_HEADING.test(v));
  const rowIndexes = new Set([h]);
  // The table's title, such as "SSIDs", sits on the row above.
  if (cells(rows[h - 1]).some((v) => WIFI_NAME_HEADING.test(v))) rowIndexes.add(h - 1);

  const credentials = [];
  for (let r = h + 1; r < rows.length; r++) {
    const row = cells(rows[r]);
    if (isEmptyRow(row)) continue;
    // Another table starts here.
    if (row.some((v) => NAME_HEADERS.has(v.toLowerCase()) || HOST_HEADERS.has(v.toLowerCase()))) break;
    rowIndexes.add(r);
    const password = pickCell(row, passwordCol);
    if (!password) continue;
    const vlan = pickCell(row, vlanCol);
    credentials.push({
      label: pickCell(row, nameCol) || (vlan ? wifiVlanName(vlan) : `Wi-Fi ${sheetName} row ${r + 1}`),
      platform: "wifi",
      host: "",
      loginUrl: "",
      username: "",
      password,
      notes: row
        .map((v, i) => (v && i !== passwordCol && i !== nameCol ? `${headings[i] || "Other"}: ${v}` : ""))
        .filter(Boolean)
        .join(" · "),
      importSource: { sheet: sheetName, row: r + 1, headerRow: h + 1, source: "spreadsheet" },
    });
  }
  return { credentials, rowIndexes };
}

export function dedupeExtractedCredentials(credentials) {
  const byKey = new Map();
  for (const cred of credentials || []) {
    const host = (cred.host || "").trim().toLowerCase();
    const user = (cred.username || "").trim().toLowerCase();
    const platform = cred.platform || "web";
    const name = (cred.equipmentName || cred.label || "").trim().toLowerCase();
    if (platform === "wifi") {
      // Two networks can share a name; only an identical row is a duplicate.
      byKey.set(`wifi|${name}|${cred.password}`, cred);
      continue;
    }
    const key = host ? `${platform}|${host}|${user}` : `${platform}|${name}|${user}`;
    byKey.set(key, { ...byKey.get(key), ...cred });
  }
  return [...byKey.values()];
}
