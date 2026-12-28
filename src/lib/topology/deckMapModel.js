/**
 * Deck Map model: which layer a device belongs to and what its tag reads.
 *
 * Used by the browser and by mock-server/lib/deckMap.js, so keep it free of
 * React and browser APIs.
 *
 * Every device sits on two layers at once, like an AutoCAD object that can be
 * picked by kind or by discipline: its type (access point, speaker, ...) and
 * its system (network, AV, ...). It is drawn only when both are switched on.
 */
import { isNotADevice } from "./controlPathModel.js";

export const DEVICE_TYPES = [
  { id: "access-point", label: "Access points", prefix: "AP", color: "#22d3ee", icon: "wifi", system: "network" },
  { id: "av", label: "AV devices", prefix: "AV", color: "#60a5fa", icon: "av", system: "av", implied: true },
  { id: "display", label: "Displays", prefix: "TV", color: "#818cf8", icon: "display", system: "av", implied: true },
  { id: "speaker", label: "Speakers", prefix: "SPK", color: "#c084fc", icon: "speaker", system: "av", implied: true },
  { id: "touch-panel", label: "Touch panels", prefix: "TP", color: "#2dd4bf", icon: "touch", system: "av", implied: true },
  { id: "lighting-panel", label: "Lighting panels", prefix: "LP", color: "#fbbf24", icon: "light", system: "lighting", implied: true },
  { id: "keypad", label: "Keypads", prefix: "KP", color: "#fde047", icon: "keypad", system: "lighting" },
  { id: "junction-box", label: "Junction boxes", prefix: "JB", color: "#fb923c", icon: "junction", system: "other" },
  { id: "camera", label: "Cameras", prefix: "CAM", color: "#f472b6", icon: "camera", system: "security", implied: true },
  { id: "switch", label: "Switches & routers", prefix: "SW", color: "#38bdf8", icon: "switch", system: "network" },
  { id: "data-outlet", label: "Data outlets", prefix: "DO", color: "#94a3b8", icon: "outlet", system: "network" },
  { id: "patch-panel", label: "Patch panels", prefix: "PP", color: "#a8a29e", icon: "patch", system: "network" },
  { id: "phone", label: "Phones & intercoms", prefix: "TEL", color: "#4ade80", icon: "phone", system: "comms", implied: true },
  { id: "processor", label: "Control processors", prefix: "CP", color: "#e879f9", icon: "processor", system: "control" },
  { id: "server", label: "Servers", prefix: "SRV", color: "#34d399", icon: "server", system: "network" },
  { id: "power", label: "Power", prefix: "PWR", color: "#facc15", icon: "power", system: "power" },
  { id: "antenna", label: "Antennas", prefix: "ANT", color: "#a3e635", icon: "antenna", system: "antenna", implied: true },
  { id: "hvac", label: "HVAC", prefix: "AC", color: "#fb7185", icon: "hvac", system: "hvac", implied: true },
  { id: "other", label: "Other devices", prefix: "DEV", color: "#cbd5e1", icon: "other", system: "other" },
];

export const SYSTEMS = [
  { id: "network", label: "Network & Wi-Fi", color: "#22d3ee" },
  { id: "av", label: "AV", color: "#60a5fa" },
  { id: "lighting", label: "Lighting", color: "#fbbf24" },
  { id: "control", label: "Control", color: "#e879f9" },
  { id: "security", label: "Security & CCTV", color: "#f472b6" },
  { id: "comms", label: "Phones & intercom", color: "#4ade80" },
  { id: "antenna", label: "Satellite & antennas", color: "#a3e635" },
  { id: "hvac", label: "HVAC", color: "#fb7185" },
  { id: "power", label: "Power", color: "#facc15" },
  { id: "other", label: "Other", color: "#cbd5e1" },
];

export const TYPE_ICONS = [...new Set(DEVICE_TYPES.map((t) => t.icon))];

/** Inventory category given to a device added by hand, by system. */
export const CATEGORY_BY_SYSTEM = {
  network: "Network", av: "AV", lighting: "Lighting", control: "Control", security: "Security",
  comms: "Comms", antenna: "Network", hvac: "Other", power: "Power", other: "Other",
};

/** System codes from the vessel spreadsheet, plus the inventory categories. */
const SYSTEM_BY_CODE = {
  IT: "network", NETWORK: "network", ROUTER: "network", SERVER: "network", AV: "av", LUT: "lighting", LIGHTING: "lighting",
  SEC: "security", CCTV: "security", SECURITY: "security", CAMERA: "security", TEL: "comms", COMMS: "comms",
  ANT: "antenna", HVAC: "hvac", POWER: "power", CONTROL: "control",
};

/** First match wins, so the specific patterns come before the broad ones. */
const TYPE_RULES = [
  ["patch-panel", /patch panel/i],
  ["junction-box", /junction\s*box|\bJB[-\s]?\d/i],
  ["touch-panel", /touch\s*panel|\bTSW\b|\bTSC-?G3\b(?!.*pager)/i],
  ["camera", /camera|\bcctv\b|\bPTZ\b/i],
  ["phone", /\bphone\b|intercom|\bpager\b|\b(cisco\s*)?88[2-6]1\b|zenitel/i],
  ["access-point", /access point|\bAPX?\d*\b(?!\s*[34]\b)|\b(CW91|IW91|C91[0-9])\d*/i],
  ["antenna", /antenna|starlink|v-?sat|\b[45]G modem\b/i],
  ["speaker", /speaker|subwoofer|\bsub\b/i],
  ["keypad", /keypad|seetouch|palladiom/i],
  ["lighting-panel", /(lighting|dimm(er|ing)|lutron|relay|dali|\bLCP\b)[\s-]*(control )?panel|panelboard|\bdimmer\b/i],
  ["display", /\bdisplay\b|\btv\b|qled|oled|projector/i],
  ["power", /\bPDU\b|\bUPS\b|power supply/i],
  ["processor", /processor|\b(CP[34]N?|MC4|RMC[34]|PRO[34]|VC-?4)\b|q-?sys core/i],
  ["av", /audio|video|\bNVX\b|\bNAX\b|\bamp\b|amplifier|dante|matrix|encoder|decoder|q-?sys|\b\dZSP\b/i],
  ["hvac", /heater|thermostat|hvac|fan ?coil/i],
  ["data-outlet", /lan port|data (outlet|point)/i],
  ["server", /\bserver\b|\bNAS\b|synology/i],
  ["switch", /switch|router|firewall|peplink|\bWLC\b|-Sw\d|\bC9[2-8]00/i],
];

const TYPE_BY_CATEGORY = {
  AV: "av", Camera: "camera", CCTV: "camera", Server: "server", Power: "power", Router: "switch", Comms: "phone",
};

const HEADER_ROW = /^(device hostname|hostname|vlan id|ssids?|extension|port channel|none|)$/i;

/** Rows to offer on the map: no patch-panel outlets, ignored rows or spreadsheet headers. */
export function isMappable(device) {
  return !isNotADevice(device) && !HEADER_ROW.test(String(device.name || "").trim());
}

export function guessType(device) {
  const text = `${device.name || ""} ${device.model || ""}`;
  const rule = TYPE_RULES.find(([, re]) => re.test(text));
  if (rule) return rule[0];
  if (String(device.systemCategory || "").toUpperCase() === "HVAC") return "hvac";
  return TYPE_BY_CATEGORY[device.category] || "other";
}

/** Built-in types with the saved edits on top, then the types people added. */
export function resolveTypes(saved = {}) {
  const builtIn = DEVICE_TYPES.map((t) => ({ ...t, ...(saved[t.id] || {}), id: t.id, custom: false }));
  const custom = Object.entries(saved)
    .filter(([id]) => !DEVICE_TYPES.some((t) => t.id === id))
    .map(([id, t]) => ({ system: "other", icon: "other", color: "#cbd5e1", ...t, id, custom: true }));
  return [...builtIn, ...custom];
}

/** Add `typeId`, `systemId` and `tag` to a device, using what people saved before any guess. */
export function describeDevice(device, meta = {}, types = resolveTypes()) {
  const known = (id) => types.find((t) => t.id === id);
  const type = known(meta.type) || known(guessType(device)) || known("other");
  const recorded =
    SYSTEM_BY_CODE[String(device.systemCategory || "").trim().toUpperCase()] ||
    SYSTEM_BY_CODE[String(device.category || "").trim().toUpperCase()];
  const system = SYSTEMS.some((s) => s.id === meta.system)
    ? meta.system
    : type.implied ? type.system : recorded || type.system;
  return { ...device, typeId: type.id, systemId: system, tag: meta.tag || device.name || "", hasOwnTag: Boolean(meta.tag) };
}

/** Next free tag for a type, e.g. JB-03 when JB-01 and JB-02 are taken. */
export function nextTag(prefix, tags) {
  const used = new Set(tags.map((t) => String(t || "").trim().toUpperCase()));
  for (let n = 1; ; n += 1) {
    const tag = `${prefix}-${String(n).padStart(2, "0")}`;
    if (!used.has(tag.toUpperCase())) return tag;
  }
}

/**
 * Find the inventory row for a pin. A full re-import gives every row a new id,
 * so fall back to the name saved with the pin when exactly one row has it.
 */
export function findPinDevice(pin, devices) {
  const byId = devices.find((d) => d.id === pin.deviceId);
  if (byId) return byId;
  const key = String(pin.name || "").trim().toLowerCase();
  if (!key) return null;
  const named = devices.filter((d) => String(d.name || "").trim().toLowerCase() === key);
  return named.length === 1 ? named[0] : null;
}

export function matchesSearch(device, query, typeLabel = "") {
  const words = String(query || "").trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = [device.name, device.tag, device.model, device.make, device.ip, device.mac, device.location, device.room, device.serial, typeLabel]
    .filter(Boolean).join(" ").toLowerCase();
  return words.every((w) => hay.includes(w));
}
