/**
 * Control path model — which control processor runs which devices.
 *
 * A device sits under a processor for one of two reasons, and the page must
 * never blur them:
 *   "confirmed" — someone saved the link (SignalLink, kind "control")
 *   "likely"    — worked out from the device make or its deck; `reason` says how
 * Anything else is listed as having no processor recorded.
 */

export const CONTROL_SYSTEMS = {
  crestron: { label: "Crestron", color: "#38bdf8" },
  nvx: { label: "Crestron NVX", color: "#818cf8" },
  qsys: { label: "Q-SYS", color: "#34d399" },
  lutron: { label: "Lutron", color: "#fbbf24" },
  hvac: { label: "HVAC", color: "#fb7185" },
  other: { label: "Other", color: "#94a3b8" },
};

const KIND_ORDER = [
  "Touch panels", "Keypads", "Control I/O", "Audio zones", "Video encoders", "Video decoders",
  "Amplifiers", "Paging stations", "Dante adapters", "Displays", "Video players", "Servers", "Power", "Heaters", "Other devices",
];

const DECKS = [
  { code: "TD", words: ["TANK"], label: "Tank Deck" },
  { code: "LD", words: ["LOWER"], label: "Lower Deck" },
  { code: "MD", words: ["MAIN"], label: "Main Deck" },
  { code: "OD", words: ["OWNER", "OWNERS"], label: "Owner Deck" },
  { code: "BD", words: ["BRIDGE", "BOAT"], label: "Bridge Deck" },
  { code: "SD", words: ["SUN"], label: "Sun Deck" },
];

const text = (e) => `${e.name || ""} ${e.model || ""} ${e.make || ""} ${e.vendor || ""}`;
const clean = (v) => (["", "0", "none", "null", "unknown", "unassigned"].includes(String(v ?? "").trim().toLowerCase()) ? "" : String(v).trim());

function deckFromText(value) {
  const first = String(value || "").trim().toUpperCase().split(/[^A-Z]+/)[0];
  return DECKS.find((d) => d.words.includes(first)) || null;
}

/** Patch-panel outlets and imported header rows are not devices. */
export function isNotADevice(e) {
  return e.importSource?.sheet === "Patch Panels" || /-PP\d+-P\d+$/i.test(e.name || "") || e.waveguardClassification === "ignored";
}

export function processorSystem(e) {
  if (isNotADevice(e)) return null;
  const t = text(e);
  const model = String(e.model || "");
  if (/lutron/i.test(t) && /processor/i.test(t)) return "lutron";
  if (/nvx[\s-]*dir\b|nvx controller/i.test(t)) return "nvx";
  if (/\b(q-?sys|qsc)\b.*\bcore\b/i.test(t)) return "qsys";
  if (/\b(CP[34]N?|MC4|RMC[34]|PRO[34]|VC-?4|AP[34])\b/i.test(t) && /crestron/i.test(t)) return "crestron";
  if (/crestron/i.test(t) && /\bprocessor\b/i.test(t)) return "crestron";
  if (e.systemCategory === "HVAC" && /gateway/i.test(model)) return "hvac";
  if (/\b(knx|dali|amx|extron|savant)\b/i.test(t) && /\b(gateway|processor|controller|router)\b/i.test(t)) return "other";
  return null;
}

export function deviceKind(e) {
  const t = text(e);
  if (/touch panel|\bTSW\b/i.test(t)) return "Touch panels";
  if (/video encoder/i.test(t)) return "Video encoders";
  if (/video decoder/i.test(t)) return "Video decoders";
  if (/audio streamer/i.test(t)) return "Audio zones";
  if (/heater/i.test(t)) return "Heaters";
  if (/\bamp\b|amplifier/i.test(t)) return "Amplifiers";
  if (/\bpager\b/i.test(t)) return "Paging stations";
  if (/dante/i.test(t)) return "Dante adapters";
  if (/\bdisplay\b|qled/i.test(t)) return "Displays";
  if (/video streamer/i.test(t)) return "Video players";
  if (/\bserver\b/i.test(t)) return "Servers";
  if (/\bPDU\b/i.test(t)) return "Power";
  if (/\bIO\b/i.test(t)) return "Control I/O";
  return "Other devices";
}

/** Which family of processor a device belongs to, from its make or model number. */
function deviceSystem(e) {
  const t = text(e);
  if (/nvx/i.test(t)) return { system: "nvx", why: "Crestron NVX unit" };
  if (/\bIO-COM-\d+|\b\dZSP\b|\bNAX\b/i.test(t)) return { system: "crestron", why: "Crestron model number" };
  if (/crestron|\bTSW\b|touch panel/i.test(t)) return { system: "crestron", why: "Crestron device" };
  if (/\bTSC-?G3\b|\b\dK[48]\b/i.test(t)) return { system: "qsys", why: "model number matches QSC Q-SYS" };
  return null;
}

const isTouchPanel = (e) => deviceKind(e) === "Touch panels";
const roomToken = (s) => (String(s || "").match(/(\d{3}[A-Z]?)\s*$/i) || [])[1]?.toUpperCase() || "";
const panelKey = (e) => roomToken(e.name) && (/TSW|touch|^\d{3}[A-Z]$/i.test(e.name) ? roomToken(e.name) : roomToken(e.model));

/**
 * The vessel spreadsheet lists each touch panel twice: once as a device and
 * once as a phone extension (which has the IP address). Join them by room.
 */
function mergeTouchPanels(rows) {
  const out = [];
  const byRoom = new Map();
  const ranked = [...rows].sort((a, b) => Number(b.systemCategory === "AV") - Number(a.systemCategory === "AV"));
  for (const e of ranked) {
    const key = isTouchPanel(e) ? panelKey(e) : "";
    if (!key) { out.push(e); continue; }
    const found = byRoom.get(key);
    if (!found) {
      const row = { ...e, name: /TSW/i.test(e.name) ? e.name : `Crestron TSW - ${key}`, aliasIds: [e.id] };
      byRoom.set(key, row);
      out.push(row);
      continue;
    }
    found.aliasIds.push(e.id);
    for (const f of ["ip", "mac", "serial", "location"]) if (!clean(found[f]) && clean(e[f])) found[f] = e[f];
    if ((!found.status || found.status === "unknown") && e.status) found.status = e.status;
  }
  return out;
}

/**
 * Long keypad models wrap in the Lutron PDF, so part of the path ends up in
 * the model column and the row can repeat. Rebuild deck, room and position.
 */
export function readKeypad(d) {
  const model = (String(d.model || "").match(/\S+$/) || [""])[0];
  const prefix = String(d.model || "").slice(0, -model.length || undefined).trim();
  let path = String(d.fullPath || "").split("\t")[0];
  if (prefix) {
    const at = path.indexOf(prefix);
    if (at > 0) path = path.slice(0, at);
    path = path.split(model).join("");
    if (!path.startsWith(prefix)) path = `${prefix}\\${path}`;
  }
  const parts = path.split("\\").map((p) => p.trim()).filter(Boolean);
  const deck = deckFromText(parts[0]);
  const rest = (deck ? parts.slice(1) : parts).join(" ")
    .replace(/\bDevice(\s+\d+)?\s*$/i, "").replace(/\bControl Station\b/i, "Station").replace(/\s+/g, " ").trim()
    .replace(/[A-Z]{2,}/g, (w) => (/^(VIP|LHS|RHS)$/.test(w) ? w : w[0] + w.slice(1).toLowerCase()));
  return { model, deck, label: rest || model };
}

function portIndex(cables) {
  const byName = new Map();
  for (const c of cables || []) {
    if (c.type !== "Patch" || !c.to_equipment) continue;
    const key = c.to_equipment.trim().toLowerCase();
    byName.set(key, byName.has(key) ? null : { port: c.from_equipment, vlan: (String(c.notes || "").match(/VLAN\s*(\d+)/i) || [])[1] || "" });
  }
  return (name) => byName.get(String(name || "").trim().toLowerCase()) || null;
}

function toNode(e, extra) {
  return {
    id: e.id,
    aliasIds: e.aliasIds || [e.id],
    name: e.name || e.ip || "Unnamed device",
    model: clean(e.model),
    ip: clean(e.ip),
    mac: clean(e.mac),
    serial: clean(e.serial),
    location: clean(e.location),
    status: ["online", "offline", "warning"].includes(e.status) ? e.status : "unknown",
    ...extra,
  };
}

const natural = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true });

/** Group devices by kind, in a fixed order. */
export function groupByKind(devices) {
  const groups = new Map();
  for (const d of devices) {
    if (!groups.has(d.kind)) groups.set(d.kind, []);
    groups.get(d.kind).push(d);
  }
  return [...groups.entries()]
    .sort((a, b) => KIND_ORDER.indexOf(a[0]) - KIND_ORDER.indexOf(b[0]))
    .map(([kind, items]) => ({ kind, items: items.sort(natural) }));
}

export function buildControlPath({ equipment = [], cables = [], house = null, links = [], lutronHost = "" } = {}) {
  const portFor = portIndex(cables);
  const rows = equipment.filter((e) => e?.id && !isNotADevice(e));

  const processors = [];
  const others = [];
  for (const e of rows) {
    const system = processorSystem(e);
    if (!system) { others.push(e); continue; }
    const deck = deckFromText(e.location) || DECKS.find((d) => new RegExp(`[-\\s]${d.code}$`).test(e.name || "")) || null;
    processors.push(toNode(e, {
      system, deck, port: portFor(e.name), devices: [],
      connected: Boolean(system === "lutron" && lutronHost && e.ip === lutronHost),
    }));
  }
  const order = Object.keys(CONTROL_SYSTEMS);
  processors.sort((a, b) => order.indexOf(a.system) - order.indexOf(b.system) || natural(a, b));

  // An addressed Lutron processor and an unaddressed one on the same deck may be one unit.
  const lutron = processors.filter((p) => p.system === "lutron");
  for (const p of lutron.filter((x) => x.ip)) {
    const twin = lutron.find((x) => !x.ip && x.deck && x.deck === p.deck);
    if (twin) { p.maybeSameAs = twin.name; twin.maybeSameAs = p.name; }
  }

  const linkByTarget = new Map();
  for (const l of links) if ((!l.kind || l.kind === "control") && l.targetEquipmentId) linkByTarget.set(l.targetEquipmentId, l);

  const inScope = (e) =>
    ["AV", "HVAC", "LUT"].includes(e.systemCategory) ||
    ["AV", "Lighting", "Control"].includes(e.category) ||
    Boolean(deviceSystem(e)) ||
    linkByTarget.has(e.id);

  const devices = mergeTouchPanels(others.filter(inScope)).map((e) =>
    toNode(e, { kind: deviceKind(e), port: portFor(e.name), family: deviceSystem(e) }));

  for (const d of house?.devices || []) {
    const k = readKeypad(d);
    const id = `lutron:${d.href || d.id}`;
    devices.push({
      id, aliasIds: [id], name: k.label, model: k.model, ip: "", mac: "", serial: "",
      location: k.deck?.label || "", status: "unknown", kind: "Keypads", port: null, deck: k.deck, family: { system: "lutron" },
    });
  }

  const byId = new Map(processors.map((p) => [p.id, p]));
  const unassigned = [];
  const excluded = [];

  for (const d of devices) {
    const link = d.aliasIds.map((id) => linkByTarget.get(id)).find(Boolean);
    if (link) {
      d.linkId = link.id;
      if (link.noProcessor) { excluded.push(d); continue; }
      const p = byId.get(link.sourceEquipmentId);
      if (p) { p.devices.push({ ...d, state: "confirmed", processorId: p.id }); continue; }
    }
    const candidates = processors.filter((p) => p.system === d.family?.system);
    if (d.family?.system === "lutron") {
      const onDeck = candidates.filter((p) => new RegExp(`[-\\s]${d.deck?.code}$`).test(p.name));
      if (d.deck && onDeck.length === 1) {
        onDeck[0].devices.push({ ...d, state: "likely", processorId: onDeck[0].id, reason: `Keypad on the ${d.deck.label}, same deck as this processor` });
        continue;
      }
      unassigned.push({ ...d, state: "none", reason: "In the Lutron report, which doesn't name the processor" });
      continue;
    }
    if (candidates.length === 1) {
      const p = candidates[0];
      p.devices.push({ ...d, state: "likely", processorId: p.id, reason: `${d.family.why}, and this is the only ${CONTROL_SYSTEMS[p.system].label} controller on record` });
      continue;
    }
    unassigned.push({ ...d, state: "none", reason: candidates.length ? `${candidates.length} possible processors` : "No control link recorded" });
  }

  const attached = processors.flatMap((p) => p.devices);
  return {
    processors,
    unassigned,
    excluded,
    stats: {
      processors: processors.length,
      confirmed: attached.filter((d) => d.state === "confirmed").length,
      likely: attached.filter((d) => d.state === "likely").length,
      unassigned: unassigned.length,
      devices: devices.length,
    },
  };
}

export function matchesQuery(node, query) {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [node.name, node.model, node.ip, node.mac, node.location, node.kind, node.port?.port]
    .some((v) => String(v || "").toLowerCase().includes(q));
}
