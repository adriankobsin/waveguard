/**
 * Works out what is plugged into each switch port by joining the switch's MAC
 * table and LLDP/CDP neighbours with Equipment records and the address lookups
 * from the WaveGuard server. Pure functions only, no network access.
 */
import { normMac, portKey } from "../av/avFlowModel.js";

const clean = (v) => {
  const s = String(v ?? "").trim();
  return s && s !== "—" ? s : null;
};
const isPlaceholder = (v) => !v || /^unknown$/i.test(v);
const firstReal = (...values) => values.map(clean).find((v) => !isPlaceholder(v)) || null;

function addIp(ips, ip, source) {
  const value = clean(ip);
  if (!value) return;
  const known = ips.find((x) => x.ip === value);
  if (!known) ips.push({ ip: value, sources: [source] });
  else if (!known.sources.includes(source)) known.sources.push(source);
}

// IOS-XE prints LLDP capabilities as letters.
const LLDP_CAPABILITIES = { R: "Router", B: "Bridge", T: "Telephone", C: "Cable device", W: "Wi-Fi access point", P: "Repeater", S: "Station", O: "Other" };

function capabilityNames(value) {
  const text = clean(value);
  if (!text || !/^[A-Z](\s*,\s*[A-Z])*$/.test(text)) return text;
  return text.split(/\s*,\s*/).map((c) => LLDP_CAPABILITIES[c] || c).join(", ");
}

/** One neighbour per physical device: a device may announce itself over both LLDP and CDP. */
function mergeNeighbours(lldp, cdp) {
  const out = lldp.map((l) => ({ lldp: l, cdp: null, name: clean(l.systemName), mac: normMac(l.chassisId) || normMac(l.portId), ip: clean(l.managementIp) }));
  const shortName = (n) => String(n || "").split(".")[0].toLowerCase();
  for (const c of cdp) {
    const same = out.find((n) => !n.cdp && ((n.ip && n.ip === c.ip) || (n.name && shortName(n.name) === shortName(c.deviceId))))
      || (out.length === 1 && cdp.length === 1 && !out[0].cdp ? out[0] : null);
    if (same) {
      same.cdp = c;
      same.name ||= clean(c.deviceId);
      same.ip ||= clean(c.ip);
    } else {
      out.push({ lldp: null, cdp: c, name: clean(c.deviceId), mac: null, ip: clean(c.ip) });
    }
  }
  return out;
}

function describeDevice({ mac, vlans = [], type = null, neighbour = null, detail = null, equipmentByMac, equipmentByIp }) {
  const ips = [];
  for (const row of detail?.ips || []) for (const source of row.sources) addIp(ips, row.ip, source);
  if (neighbour?.ip) addIp(ips, neighbour.ip, neighbour.lldp?.managementIp === neighbour.ip ? "LLDP" : "CDP");

  const equipment = equipmentByMac.get(mac) || ips.map((x) => equipmentByIp.get(x.ip)).find(Boolean) || null;
  addIp(ips, equipment?.ip || equipment?.ipAddress, "Equipment record");

  const { lldp, cdp } = neighbour || {};
  const vendor = firstReal(equipment?.make, equipment?.vendor, detail?.vendor);
  const hostname = firstReal(detail?.hostname, lldp?.systemName, cdp?.deviceId);
  return {
    key: mac || `neighbour-${neighbour?.name || neighbour?.ip}`,
    mac,
    ips,
    name: firstReal(equipment?.name, neighbour?.name, hostname),
    hostname,
    vendor,
    model: firstReal(equipment?.model, cdp?.platform),
    category: firstReal(equipment?.category),
    location: firstReal(equipment?.location),
    serial: firstReal(equipment?.serial),
    firmware: firstReal(equipment?.firmware, equipment?.firmwareVersion),
    status: firstReal(equipment?.status),
    notes: firstReal(equipment?.notes),
    description: firstReal(lldp?.systemDescription),
    software: firstReal(cdp?.version),
    capabilities: firstReal(capabilityNames(lldp?.capabilities), cdp?.capabilities),
    remotePort: firstReal(lldp?.portDescription, cdp?.remotePort, lldp?.portId),
    vlans,
    macType: type,
    equipmentId: equipment?.id || null,
  };
}

/**
 * @returns {Array<{port: string, iface: object|null, devices: Array<object>}>} ports with at least one device, in port order
 */
export function buildConnectedDevices({ snapshot, equipment = [], details = {} }) {
  const equipmentByMac = new Map();
  const equipmentByIp = new Map();
  for (const e of equipment || []) {
    const mac = normMac(e?.mac || e?.macAddress);
    const ip = clean(e?.ip || e?.ipAddress);
    if (mac) equipmentByMac.set(mac, e);
    if (ip) equipmentByIp.set(ip, e);
  }

  const ports = new Map();
  const ensure = (name) => {
    const key = portKey(name);
    if (!ports.has(key)) ports.set(key, { port: name, iface: null, macs: new Map(), lldp: [], cdp: [] });
    return ports.get(key);
  };
  for (const p of snapshot?.interfaces || []) Object.assign(ensure(p.name), { port: p.name, iface: p });
  for (const m of snapshot?.macs || []) {
    const mac = normMac(m.mac);
    if (!mac || !m.port) continue;
    const { macs } = ensure(m.port);
    const row = macs.get(mac) || { mac, vlans: [], type: m.type || null };
    if (m.vlan != null && !row.vlans.includes(m.vlan)) row.vlans.push(m.vlan);
    macs.set(mac, row);
  }
  for (const n of snapshot?.neighbors?.lldp || []) if (n.port) ensure(n.port).lldp.push(n);
  for (const n of snapshot?.neighbors?.cdp || []) if (n.port) ensure(n.port).cdp.push(n);

  const out = [];
  for (const { port, iface, macs, lldp, cdp } of ports.values()) {
    const neighbours = mergeNeighbours(lldp, cdp);
    const rows = [...macs.values()];
    const ownerOf = (n) =>
      rows.find((r) => r.mac === n.mac)
      || (n.ip && rows.find((r) => (details[r.mac]?.ips || []).some((x) => x.ip === n.ip)))
      || (rows.length === 1 && neighbours.length === 1 ? rows[0] : null);
    const neighbourByMac = new Map();
    const unplaced = [];
    for (const n of neighbours) {
      const owner = ownerOf(n);
      if (owner && !neighbourByMac.has(owner.mac)) neighbourByMac.set(owner.mac, n);
      else unplaced.push(n);
    }
    const shared = { equipmentByMac, equipmentByIp };
    const devices = [
      ...unplaced.map((n) => describeDevice({ ...shared, mac: n.mac, neighbour: n, detail: details[n.mac] })),
      ...rows.map((r) => describeDevice({ ...shared, ...r, neighbour: neighbourByMac.get(r.mac), detail: details[r.mac] })),
    ];
    if (!devices.length) continue;
    // Devices that announce themselves or are in Equipment first, then the rest.
    devices.sort((a, b) => Number(!!b.name) - Number(!!a.name));
    out.push({ port, iface, devices });
  }
  return out.sort((a, b) => a.port.localeCompare(b.port, undefined, { numeric: true }));
}

/** MAC addresses worth looking up: everything in the MAC table plus what neighbours announce. */
export function snapshotMacs(snapshot) {
  const macs = (snapshot?.macs || []).map((m) => normMac(m.mac));
  for (const n of snapshot?.neighbors?.lldp || []) macs.push(normMac(n.chassisId) || normMac(n.portId));
  return [...new Set(macs.filter(Boolean))];
}

export function matchesQuery({ port, iface, devices }, query) {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const text = [port, iface?.ifAlias];
  for (const d of devices) {
    text.push(d.name, d.hostname, d.mac, d.vendor, d.model, d.category, d.location, d.serial, d.description);
    for (const { ip } of d.ips) text.push(ip);
    for (const v of d.vlans) text.push(`vlan ${v}`);
  }
  return text.filter(Boolean).join(" ").toLowerCase().includes(q);
}
