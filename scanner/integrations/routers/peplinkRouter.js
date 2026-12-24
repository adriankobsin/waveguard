import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { RouterAdapter, normalizePortShape, ERROR_CODES } from "./baseAdapter.js";
import { runMockSpeedTest, simulateSpeedTestLatency, mockWanTraffic } from "./mockRouterData.js";
import { deviceFetch, fetchJson, fetchWithTimeout, authHeader, cookieHeader } from "./transport.js";

const INCONTROL_BASE = process.env.PEPLINK_INCONTROL_URL || "https://api.ic.peplink.com";
const DEFAULT_TIMEOUT = 8000;

function buildMockPoll(model, ip) {
  const m = String(model || "").toLowerCase();
  const polledAt = new Date().toISOString();
  let ports = [];

  if (/br2/.test(m)) {
    ports = [
      { index: 1, name: "WAN1", status: "up", speedMbps: 1000, ...mockWanTraffic(24.3, 12.1, { publicIp: "203.0.113.10", vpnUp: true, isp: "Starlink Maritime", gateway: "203.0.113.1", dns: "1.1.1.1", latencyMs: 22 }) },
      { index: 2, name: "WAN2", status: "down", speedMbps: 1000, ...mockWanTraffic(0, 0, { publicIp: null, isp: "4G LTE Backup" }) },
      { index: 3, name: "Cellular", status: "up", speedMbps: 150, inMbps: 8.4, outMbps: 2.1, meta: { type: "cellular", signalDbm: -72, carrier: "LTE", isp: "Maritime LTE", publicIp: "100.64.12.88" } },
      { index: 4, name: "LAN", status: "up", speedMbps: 1000, meta: { type: "lan" } },
      { index: 5, name: "LAN2", status: "up", speedMbps: 1000, meta: { type: "lan" } },
    ];
  } else if (/br1/.test(m)) {
    ports = [
      { index: 1, name: "WAN", status: "up", speedMbps: 1000, ...mockWanTraffic(18.6, 9.2, { publicIp: "198.51.100.5", isp: "VSAT Primary", gateway: "198.51.100.1", latencyMs: 540 }) },
      { index: 2, name: "Cellular", status: "up", speedMbps: 120, inMbps: 11.2, outMbps: 3.4, meta: { type: "cellular", signalDbm: -68, carrier: "5G", isp: "5G Backup", publicIp: "100.64.8.44" } },
      { index: 3, name: "LAN", status: "up", speedMbps: 1000, meta: { type: "lan" } },
      { index: 4, name: "LAN2", status: "up", speedMbps: 1000, meta: { type: "lan" } },
    ];
  } else {
    ports = [
      { index: 1, name: "WAN1", status: "up", speedMbps: 1000, ...mockWanTraffic(42.8, 16.5, { publicIp: "203.0.113.1", isp: "Starlink", gateway: "203.0.113.254", dns: "8.8.8.8", latencyMs: 19, vpnUp: true }) },
      { index: 2, name: "WAN2", status: "up", speedMbps: 1000, ...mockWanTraffic(6.2, 1.8, { publicIp: "203.0.113.2", isp: "Shore 4G", gateway: "203.0.113.2", latencyMs: 38 }) },
      { index: 3, name: "WAN3", status: "down", speedMbps: 1000, ...mockWanTraffic(0, 0, { isp: "VSAT spare" }) },
      { index: 4, name: "WAN4", status: "disabled", speedMbps: 0, meta: { type: "wan" } },
      { index: 5, name: "LAN", status: "up", speedMbps: 1000, meta: { type: "lan" } },
      { index: 6, name: "LAN2", status: "up", speedMbps: 1000, meta: { type: "lan" } },
      { index: 7, name: "SFP+", status: "up", speedMbps: 10000, meta: { type: "uplink" } },
    ];
  }

  return {
    sysName: model || "Peplink",
    sysUptime: 864000,
    polledAt,
    source: "peplink-mock",
    ports,
    routerMeta: { online: true, vendor: "Peplink", firmware: "8.5.0", model, serial: null, mac: null, hostname: null },
    deviceInfo: { serial: null, mac: null, model, hostname: null },
  };
}

async function getIncontrolToken(clientId, clientSecret) {
  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    grant_type: "client_credentials",
  });
  const data = await fetchJson(`${INCONTROL_BASE}/api/oauth2/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
    timeout: 10000,
  });
  return data.access_token;
}

export function normalizePeplinkResponse(wanData, firmwareData, systemData) {
  const ports = [];
  let idx = 1;
  const conns = wanData?.response || {};
  const order = conns.order || Object.keys(conns).filter((k) => k !== "order").sort((a, b) => Number(a) - Number(b));

  const macMap = new Map();
  if (systemData?.response?.macInfo) {
    for (const m of systemData.response.macInfo) {
      if (m.connId != null) macMap.set(Number(m.connId), m.mac);
      else macMap.set(m.name?.toLowerCase(), m.mac);
    }
  }

  for (const connId of order) {
    const conn = conns[connId];
    if (!conn) continue;
    const name = conn.name || `WAN ${connId}`;
    const isCellular = conn.type === "cellular" || conn.type === "modem" || conn.virtualType === "cellular" || conn.virtualType === "modem";
    const portType = isCellular ? "cellular" : "wan";
    const signalDbm = extractSignalDbm(conn);
    const mac = macMap.get(Number(connId)) || null;
    const cellularInfo = isCellular ? extractCellularInfo(conn) : undefined;
    ports.push({
      index: idx++,
      name,
      status: conn.enable !== false && conn.statusLed === "green" ? "up" : conn.enable === false ? "disabled" : "down",
      speedMbps: conn.type === "cellular" ? 150 : 1000,
      ifAlias: conn.message || "",
      mac,
      meta: {
        type: portType,
        publicIp: conn.ip || null,
        gateway: conn.gateway || null,
        dns: Array.isArray(conn.dns) ? conn.dns.join(", ") : conn.dns || null,
        isp: conn.carrier?.name || conn.carrier?.carrierName || extractCarrier(conn) || conn.name || "WAN",
        signalDbm,
        carrier: isCellular ? (conn.cellular?.network || conn.modem?.carrier?.carrierName || null) : null,
        imei: cellularInfo?.imei,
        iccid: cellularInfo?.iccid,
        imsi: cellularInfo?.imsi,
        eid: cellularInfo?.eid,
        cellModule: cellularInfo?.module,
        latencyMs: null,
        vpnUp: null,
        connId,
        wanPriority: conn.priority ?? null,
        uptime: conn.uptime || null,
      },
    });
  }

  const lanMac = macMap.get("lan") || null;
  ports.push({
    index: idx++,
    name: "LAN",
    status: "up",
    speedMbps: 1000,
    mac: lanMac,
    meta: { type: "lan", mac: lanMac },
  });

  let firmware = null;
  if (firmwareData?.response) {
    const fw = firmwareData.response;
    const fwOrder = fw.order || [];
    for (const id of fwOrder) {
      if (fw[id]?.inUse) {
        firmware = fw[id].version;
        break;
      }
    }
    if (!firmware) {
      const first = fwOrder[0];
      if (first && fw[first]) firmware = fw[first].version;
    }
  }

  const dev = systemData?.response?.device || {};
  const serial = dev.serialNumber || null;
  const model = dev.model || dev.productCode || null;
  const hostname = dev.host || dev.name || null;

  return {
    ports,
    routerMeta: {
      online: ports.some((p) => p.status === "up"),
      firmware,
      vendor: "Peplink",
      serial,
      mac: lanMac,
      model,
      hostname,
    },
    deviceInfo: { serial, mac: lanMac, model, hostname },
  };
}

function extractCellularInfo(conn) {
  const cell = conn.cellular || conn.modem;
  if (!cell) return null;
  const speedfusion = cell.speedfusionConnect5gLte;
  return {
    imei: cell.imei || null,
    iccid: speedfusion?.iccid || cell.iccid || null,
    imsi: speedfusion?.imsi || cell.imsi || null,
    eid: cell.eid || null,
    module: cell.manufacturer && cell.model ? `${cell.manufacturer} ${cell.model}` : null,
  };
}

function extractSignalDbm(conn) {
  if (conn.signal?.strength != null) return conn.signal.strength;
  if (conn.cellular?.signalLevel != null) return -100 + conn.cellular.signalLevel * 20;
  if (conn.modem?.signalLevel != null) return -100 + conn.modem.signalLevel * 20;
  const bands = conn.cellular?.rat || conn.cellular?.band || conn.modem?.band || [];
  for (const b of bands) {
    if (b.rssi != null) return b.rssi;
    if (b.rsrp != null) return b.rsrp;
    if (b.strength != null) return b.strength;
  }
  return null;
}

function extractCarrier(conn) {
  const cell = conn.cellular;
  if (cell?.carrier?.name) return cell.carrier.name;
  if (cell?.carrier?.carrierName) return cell.carrier.carrierName;
  if (cell?.network) return cell.network;
  if (conn.modem?.carrier?.carrierName) return conn.modem.carrier.carrierName;
  if (conn.modem?.manufacturer) return conn.modem.manufacturer;
  return null;
}

async function sessionLogin(ip, username, password) {
  const res = await deviceFetch(`https://${ip}/api/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
    timeout: DEFAULT_TIMEOUT,
  });
  if (res.status === 401 || res.status === 403) {
    throw new Error("Login failed: the Peplink rejected the username or password");
  }
  if (!res.ok) throw new Error(`The Peplink login page returned ${res.status}`);
  const body = await res.json();
  if (body.stat === "fail") {
    throw new Error(`Login failed: ${body.message || "the Peplink rejected the username or password"}`);
  }
  const cookie = res.cookies.map((c) => c.split(";")[0]).join("; ");
  if (!cookie) {
    throw new Error("The Peplink accepted the login but gave no session. Admin access may be limited to certain IP addresses.");
  }
  return cookie;
}

// The router is polled every few seconds: keep one admin session instead of logging in
// each time, and leave a rejected login alone for a while so the account isn't locked.
const sessions = new Map();
const rejectedLogins = new Map();
const LOGIN_RETRY_MS = 5 * 60_000;

function credsKey(ip, ...parts) {
  return createHash("sha256").update(JSON.stringify([ip, ...parts])).digest("hex");
}

async function guardedLogin(key, login) {
  const rejected = rejectedLogins.get(key);
  if (rejected && Date.now() < rejected.until) throw new Error(rejected.message);
  rejectedLogins.delete(key);
  try {
    return await login();
  } catch (err) {
    if (/login failed|api error 40[13]|returned 40[13]/i.test(err.message)) {
      rejectedLogins.set(key, { until: Date.now() + LOGIN_RETRY_MS, message: err.message });
    }
    throw err;
  }
}

async function getLocalToken(ip, clientId, clientSecret) {
  const data = await fetchJson(`https://${ip}/api/auth.token.grant`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ clientId, clientSecret, scope: "api" }),
    timeout: DEFAULT_TIMEOUT,
    device: true,
  });
  if (!data.response?.accessToken) {
    throw new Error("No access token in Peplink response");
  }
  return data.response.accessToken;
}

function probeDeviceConnectivity(ip) {
  return deviceFetch(`https://${ip}/api/status.wan.connection`, {
    method: "GET",
    timeout: 5000,
  }).then((res) => ({ reachable: true, status: res.status })).catch((err) => {
    const msg = `${err?.code || ""} ${err?.message || ""}`.toLowerCase();
    if (msg.includes("econnrefused") || msg.includes("connection refused")) return { reachable: false, reason: "connection_refused" };
    if (msg.includes("timeout") || msg.includes("abort")) return { reachable: false, reason: "timeout" };
    if (/enotfound|ehostunreach|enetunreach/.test(msg)) return { reachable: false, reason: "unreachable" };
    return { reachable: false, reason: "unknown", error: msg };
  });
}

const NO_LOGIN = "No Peplink login saved. Add it in Core Network → WAN Management → Connect.";

function resolveSessionCreds(profile) {
  const u = profile.browserLogin?.username || "admin";
  const p = profile.browserLogin?.password;
  return p ? { username: u, password: p } : null;
}

/** Runs `read(auth)` on the router, logging in again once if the kept session has expired. */
async function withDeviceAuth(ip, profile, read) {
  const { localClientId, localClientSecret } = profile.peplink || {};
  const login = resolveSessionCreds(profile);
  const useToken = !!(localClientId && localClientSecret);
  if (!useToken && !login) throw new Error(NO_LOGIN);

  const key = useToken
    ? credsKey(ip, "token", localClientId, localClientSecret)
    : credsKey(ip, "login", login.username, login.password);
  const authenticate = () => guardedLogin(key, async () => (useToken
    ? { query: `accessToken=${encodeURIComponent(await getLocalToken(ip, localClientId, localClientSecret))}`, headers: {} }
    : { query: "", headers: cookieHeader(await sessionLogin(ip, login.username, login.password)) }));

  const kept = sessions.get(key);
  if (kept) {
    try {
      return await read(kept);
    } catch (err) {
      if (!/\b40[13]\b/.test(err.message)) throw err;
      sessions.delete(key);
    }
  }
  const auth = await authenticate();
  const result = await read(auth);
  sessions.set(key, auth);
  return result;
}

/**
 * Internet use right now, in Mbps: the sum of what the router reports for each client.
 * The Peplink API has no per-WAN rate. Returns null when no client carries a speed.
 */
export function sumClientSpeeds(clientData) {
  const speeds = (clientData?.response?.list || []).map((c) => c.speed).filter(Boolean);
  if (!speeds.length) return null;
  const total = (field) => Math.round(speeds.reduce((sum, s) => sum + (Number(s[field]) || 0), 0) / 100) / 10;
  return { downloadMbps: total("download"), uploadMbps: total("upload") };
}

/** Adds what the WAN list itself doesn't carry: public IP and live throughput. */
export function applyLiveReadings(normalized, { publicIp = null, traffic = null } = {}) {
  const up = normalized.ports.filter((p) => ["wan", "cellular"].includes(p.meta?.type) && p.status === "up");
  const active = [...up].sort((a, b) => (a.meta.wanPriority ?? 99) - (b.meta.wanPriority ?? 99))[0];
  // This server's own public address belongs to the link in use, not to every link.
  if (active && publicIp) active.meta.publicIp = publicIp;
  // The router total is one link's traffic only while a single link is up.
  if (traffic && up.length === 1) {
    active.inMbps = traffic.downloadMbps;
    active.outMbps = traffic.uploadMbps;
    active.meta.trafficKnown = true;
  }
  normalized.routerMeta = { ...normalized.routerMeta, ...(traffic || { downloadMbps: null, uploadMbps: null }) };
  return normalized;
}

const clientsByRouter = new Map();

function rememberClients(ip, clientData) {
  const list = clientData?.response?.list;
  if (!Array.isArray(list)) return;
  clientsByRouter.set(ip, list.filter((c) => c?.mac && c?.ip).map((c) => ({ mac: c.mac, ip: c.ip, name: c.name || null })));
}

/** Devices each router listed at its last poll: MAC, IP and the name they gave the router. */
export function knownRouterClients() {
  return [...clientsByRouter.values()].flat();
}

async function pollLocalDevice(ip, profile) {
  const [wanResult, fwResult, sysResult, clientResult] = await withDeviceAuth(ip, profile, (auth) => {
    const get = (path, query = "") => {
      const qs = [query, auth.query].filter(Boolean).join("&");
      return fetchJson(`https://${ip}/api/${path}${qs ? `?${qs}` : ""}`, { headers: auth.headers, timeout: DEFAULT_TIMEOUT, device: true });
    };
    return Promise.all([
      get("status.wan.connection"),
      get("info.firmware").catch(() => null),
      get("status.system.info").catch(() => null),
      get("status.client", "activeOnly=yes&outputWeight=full").catch(() => null),
    ]);
  });

  rememberClients(ip, clientResult);

  const gateway = extractActiveGateway(wanResult);
  const [publicIp, gatewayPingMs] = await Promise.all([
    fetchPublicIp(),
    gateway ? pingLatency(gateway) : null,
  ]);

  const normalized = applyLiveReadings(normalizePeplinkResponse(wanResult, fwResult, sysResult), {
    publicIp,
    traffic: sumClientSpeeds(clientResult),
  });
  for (const port of normalized.ports) {
    if (gatewayPingMs != null && port.meta?.gateway === gateway) port.meta.latencyMs = gatewayPingMs;
  }

  return {
    ...normalized,
    polledAt: new Date().toISOString(),
    source: "peplink-local",
    peplinkMeta: normalized.routerMeta,
    publicIp,
    gatewayLatencyMs: gatewayPingMs,
  };
}

const PUBLIC_IP_TTL_MS = 5 * 60_000;
let publicIpCache = { ip: null, at: 0 };

async function fetchPublicIp() {
  if (Date.now() - publicIpCache.at < PUBLIC_IP_TTL_MS) return publicIpCache.ip;
  const ip = await fetchWithTimeout("https://api.ipify.org?format=json", { timeout: 5000 })
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => d?.ip || null)
    .catch(() => null);
  publicIpCache = { ip, at: Date.now() };
  return ip;
}

function extractActiveGateway(wanData) {
  const conns = wanData?.response || {};
  const order = conns.order || Object.keys(conns).filter((k) => k !== "order");
  for (const connId of order) {
    const conn = conns[connId];
    if (conn?.statusLed === "green" && conn?.gateway) return conn.gateway;
  }
  return null;
}

function pingLatency(host) {
  return new Promise((resolve) => {
    execFile("ping", ["-c", "2", "-W", "2", host], { timeout: 5000 }, (_err, out) => {
      const m = String(out || "").match(/=\s*[\d.]+\/([\d.]+)/);
      resolve(m ? Math.round(parseFloat(m[1])) : null);
    });
  });
}

async function pollIncontrolDevice(profile, globalCreds) {
  const pep = profile.peplink || {};
  const orgId = pep.incontrolOrgId || globalCreds?.incontrolOrgId;
  const deviceId = pep.deviceId;
  if (!orgId || !deviceId) {
    throw new Error("InControl org ID and device ID required");
  }
  const clientId = globalCreds?.incontrolClientId;
  const clientSecret = globalCreds?.incontrolClientSecret;
  if (!clientId || !clientSecret) {
    throw new Error("InControl API credentials not configured");
  }
  const token = await getIncontrolToken(clientId, clientSecret);
  const data = await fetchJson(`${INCONTROL_BASE}/rest/o/${orgId}/d/${deviceId}?has_status=true`, {
    headers: authHeader(token),
    timeout: 15000,
  });
  const normalized = normalizeIncontrolStatus(data);
  return {
    ...normalized,
    polledAt: new Date().toISOString(),
    source: "peplink-incontrol",
  };
}

function normalizeIncontrolStatus(data) {
  if (!data) return { ports: [], routerMeta: {} };
  const status = data.status || data;
  const ports = [];
  let idx = 1;
  if (Array.isArray(status.interfaces)) {
    for (const iface of status.interfaces) {
      ports.push(normalizePortShape(iface, idx++));
    }
  }
  if (status.wan) {
    const wans = Array.isArray(status.wan) ? status.wan : [status.wan];
    for (const w of wans) {
      ports.push(normalizePortShape({ ...w, type: "wan" }, idx++));
    }
  }
  return {
    ports,
    routerMeta: {
      online: status.online !== false && status.status !== "offline",
      firmware: status.firmware_version || status.fw,
      deviceId: data.id || data.device_id,
      vendor: "Peplink",
    },
  };
}

export class PeplinkRouterAdapter extends RouterAdapter {
  constructor() {
    super("peplink", "Peplink");
  }

  getCapabilities() {
    return { snmp: true, rest: true, ssh: false, cellular: true, vpn: true };
  }

  getDefaultConfig() {
    return {
      mode: "auto",
      incontrolOrgId: "",
      deviceId: "",
      localClientId: "",
      localClientSecret: "",
      localClientSecretConfigured: false,
    };
  }

  async probeConnectivity(ip) {
    return probeDeviceConnectivity(ip);
  }

  /** Live status, or an error saying why there is none. Sample data only when forced. */
  async pollStatus(profile, opts = {}) {
    return this.withRetry(async () => {
      const { ip, equipment, forceMock, globalRouterCreds } = opts;
      const pep = profile.peplink || {};
      const mode = pep.mode || "auto";

      if (forceMock || process.env.PEPLINK_USE_MOCK === "1") {
        return buildMockPoll(equipment?.model || "", ip);
      }

      let localError = null;
      if (mode !== "incontrol") {
        try {
          if (!ip) throw new Error("The router has no IP address in Equipment");
          return await pollLocalDevice(ip, profile);
        } catch (err) {
          localError = err;
        }
      }
      if (mode === "incontrol" || (mode === "auto" && pep.deviceId)) {
        return pollIncontrolDevice(profile, globalRouterCreds);
      }
      throw localError;
    }, { retries: 1 });
  }

  async testConnection(profile, opts = {}) {
    try {
      const probe = await probeDeviceConnectivity(opts.ip);
      if (!probe.reachable && !opts.forceMock) {
        return {
          success: false,
          reachable: false,
          reason: probe.reason,
          error: `Device at ${opts.ip} not reachable (${probe.reason}). Check network connectivity and admin access control settings.`,
          hint: probe.reason === "timeout" ? "Firewall or admin access list may be blocking this IP." : undefined,
        };
      }
      const result = await this.pollStatus(profile, opts);
      return {
        success: true,
        source: result.source,
        portCount: result.ports?.length || 0,
        online: result.routerMeta?.online !== false,
        reachable: true,
      };
    } catch (err) {
      const classified = this.classifyError(err);
      return {
        success: false,
        error: err.message,
        code: classified,
        hint: classified === ERROR_CODES.ACCESS_DENIED
          ? "Verify credentials. If using browser login, ensure the admin password is correct and this IP is allowed in Admin Access settings."
          : classified === ERROR_CODES.DEVICE_OFFLINE
            ? "Device is not responding on the network. Verify IP address and connectivity."
            : undefined,
      };
    }
  }

  async runSpeedTest(_profile, opts = {}) {
    if (opts.forceMock || process.env.PEPLINK_USE_MOCK === "1" || process.env.WAN_SPEEDTEST_MOCK === "1") {
      await simulateSpeedTestLatency();
      return runMockSpeedTest(opts.portName || "");
    }
    // The Peplink API documents no speed test, so don't send the router an unknown command.
    throw new Error("Peplink has no remote speed test. Run it from the router's own web page.");
  }
}

export const peplinkRouterAdapter = new PeplinkRouterAdapter();
