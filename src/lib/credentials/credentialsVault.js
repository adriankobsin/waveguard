export const CREDENTIALS_VAULT_KEY = "device-credentials-vault";

export const CREDENTIAL_PLATFORMS = [
  { id: "wifi", label: "Wi-Fi network" },
  { id: "web", label: "Web / browser" },
  { id: "online", label: "Online account" },
  { id: "computer", label: "Computer / server" },
  { id: "peplink", label: "Peplink" },
  { id: "cisco", label: "Cisco" },
  { id: "cisco_wlc", label: "Cisco WLC (RESTCONF)" },
  { id: "fortinet", label: "Fortinet" },
  { id: "unifi", label: "UniFi" },
  { id: "kerio", label: "Kerio" },
  { id: "ssh", label: "SSH" },
  { id: "snmp", label: "SNMP" },
  { id: "lutron", label: "Lutron LEAP" },
  { id: "api", label: "API / other" },
];

export const DEFAULT_BROWSER_LOGIN = {
  loginUrl: "",
  username: "",
  password: "",
  credentialId: "",
};

function normId() {
  // randomUUID does not exist in browsers on a plain http address.
  const random = globalThis.crypto?.randomUUID?.() || Math.random().toString(36).slice(2);
  return `cred-${Date.now()}-${random.slice(0, 8)}`;
}

export function normalizeCredential(raw) {
  if (!raw) return null;
  const id = raw.id || normId();
  return {
    id,
    label: raw.label || "",
    equipmentId: raw.equipmentId || "",
    platform: raw.platform || "web",
    host: raw.host || "",
    loginUrl: raw.loginUrl || "",
    username: raw.username || "",
    password: raw.password || "",
    notes: raw.notes || "",
    tags: Array.isArray(raw.tags) ? raw.tags.filter(Boolean) : [],
    updatedAt: raw.updatedAt || new Date().toISOString(),
  };
}

export function normalizeBrowserLogin(raw) {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_BROWSER_LOGIN };
  return {
    loginUrl: raw.loginUrl || "",
    username: raw.username || "",
    password: raw.password || "",
    credentialId: raw.credentialId || "",
  };
}

export function normalizeCredentialsVault(raw) {
  const list = Array.isArray(raw) ? raw : raw?.credentials || raw?.items || [];
  return list.map(normalizeCredential).filter(Boolean);
}

/** Upsert credential linked to equipment; returns credential id. */
export function upsertEquipmentCredential(credentials, equipmentId, patch, label = "") {
  const list = [...normalizeCredentialsVault(credentials)];
  const idx = list.findIndex((c) => c.equipmentId === equipmentId && c.platform === (patch.platform || "web"));
  const next = normalizeCredential({
    ...(idx >= 0 ? list[idx] : {}),
    ...patch,
    equipmentId,
    label: label || patch.label || list[idx]?.label || "Device login",
    updatedAt: new Date().toISOString(),
    id: idx >= 0 ? list[idx].id : undefined,
  });
  if (idx >= 0) list[idx] = next;
  else list.push(next);
  return { credentials: list, credentialId: next.id };
}

export function findCredentialForEquipment(credentials, equipmentId, platform = "web") {
  return normalizeCredentialsVault(credentials).find(
    (c) => c.equipmentId === equipmentId && (!platform || c.platform === platform)
  );
}

export function credentialDedupKey(cred) {
  const host = (cred.host || "").trim().toLowerCase();
  const user = (cred.username || "").trim().toLowerCase();
  const platform = cred.platform || "web";
  if (host) return `${platform}|${host}|${user}`;
  const label = (cred.label || cred.equipmentName || "").trim().toLowerCase();
  return `${platform}|${label}|${user}`;
}

/** Match imported credentials to equipment by name or IP. */
export function linkCredentialsToEquipment(credentials, equipmentList = []) {
  const byName = new Map();
  const byIp = new Map();
  for (const eq of equipmentList || []) {
    const name = (eq.name || "").trim().toLowerCase();
    if (name) byName.set(name, eq);
    if (eq.ip) byIp.set(eq.ip, eq);
  }

  return (credentials || []).map((cred) => {
    // A Wi-Fi network is not one device, and its name can match one by accident.
    if (cred.platform === "wifi") return cred;
    const nameKey = (cred.equipmentName || cred.label || "").trim().toLowerCase().replace(/\s+login$/i, "");
    let eq = nameKey ? byName.get(nameKey) : null;
    if (!eq && cred.host) eq = byIp.get(cred.host.trim());
    if (!eq && nameKey) {
      for (const [k, candidate] of byName) {
        if (k.includes(nameKey) || nameKey.includes(k)) {
          eq = candidate;
          break;
        }
      }
    }
    return {
      ...cred,
      equipmentId: eq?.id || cred.equipmentId || "",
      host: cred.host || eq?.ip || "",
    };
  });
}

/** Merge imported credentials into an existing vault (upsert by host/platform/username). */
export function mergeCredentialsIntoVault(existing, incoming) {
  const list = [...normalizeCredentialsVault(existing)];
  for (const raw of incoming || []) {
    const next = normalizeCredential(raw);
    if (!next.username && !next.password) continue;
    const key = credentialDedupKey(next);
    const idx = list.findIndex((c) => credentialDedupKey(c) === key);
    if (idx >= 0) {
      list[idx] = {
        ...list[idx],
        ...next,
        id: list[idx].id,
        updatedAt: new Date().toISOString(),
      };
    } else {
      list.push(next);
    }
  }
  return list;
}
