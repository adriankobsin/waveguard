/**
 * Deck Map: GA drawings, the devices placed on them, and their tags and layers.
 *
 * Drawing files live in <data>/deck-drawings; everything else is in
 * db.deckMap, which is saved with the rest of the vessel data. Each change has
 * its own small endpoint so two people editing at once don't undo each other.
 */
import crypto from "crypto";
import fs from "fs";
import path from "path";
import multer from "multer";
import { DEVICE_TYPES, SYSTEMS, TYPE_ICONS } from "../../src/lib/topology/deckMapModel.js";

const MAX_FILE_MB = 60;
const MIME = { png: "image/png", jpg: "image/jpeg", webp: "image/webp", gif: "image/gif", svg: "image/svg+xml" };

export const emptyDeckMap = () => ({ rev: Date.now(), drawings: [], devices: {}, types: {} });

function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}

const text = (value, max = 120) => String(value ?? "").trim().slice(0, max);

function percent(value) {
  const n = Number(value);
  if (value == null || value === "" || !Number.isFinite(n) || n < 0 || n > 100) fail(400, "Position is outside the drawing");
  return Math.round(n * 1000) / 1000;
}

function size(value) {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n) || n < 1 || n > 100000) fail(400, "Drawing size is missing");
  return n;
}

/** Keys come from the URL, so never let one reach Object.prototype. */
function safeKey(value) {
  const key = text(value, 200);
  if (!key || ["__proto__", "constructor", "prototype"].includes(key)) fail(400, "Invalid id");
  return key;
}

/** Go by the file's contents, not the name or type the browser sent. */
export function imageType(buffer) {
  if (!buffer?.length) return null;
  if (buffer.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))) return "png";
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return "jpg";
  if (buffer.toString("latin1", 0, 4) === "RIFF" && buffer.toString("latin1", 8, 12) === "WEBP") return "webp";
  if (buffer.toString("latin1", 0, 4) === "GIF8") return "gif";
  if (/<svg[\s>]/i.test(buffer.toString("utf8", 0, 4096))) return "svg";
  return null;
}

export function createDeckMap(db, { dir }) {
  fs.mkdirSync(dir, { recursive: true });

  const state = () => {
    if (!db.deckMap || typeof db.deckMap !== "object") db.deckMap = emptyDeckMap();
    db.deckMap.drawings ||= [];
    db.deckMap.devices ||= {};
    db.deckMap.types ||= {};
    return db.deckMap;
  };
  /** Browsers ignore an answer older than the one they already show. */
  const touch = () => {
    const s = state();
    s.rev = Math.max((s.rev || 0) + 1, Date.now());
    return s;
  };
  const drawing = (id) => state().drawings.find((d) => d.id === id) || fail(404, "Drawing not found");
  const filePath = (file) => path.join(dir, path.basename(file));

  function writeFile(upload) {
    const ext = imageType(upload?.buffer);
    if (!ext) fail(400, "That file is not a picture WaveGuard can show");
    const file = `${crypto.randomUUID()}.${ext}`;
    fs.writeFileSync(filePath(file), upload.buffer, { mode: 0o600 });
    return file;
  }

  /** Delete pictures no drawing uses, keeping those a backup could still restore. */
  function prune() {
    const used = new Set();
    for (const s of [state(), ...(db.backups || []).map((b) => b.snapshot?.deckMap)]) {
      for (const d of s?.drawings || []) used.add(d.file);
    }
    for (const f of fs.readdirSync(dir)) if (!used.has(f)) fs.rmSync(filePath(f), { force: true });
  }

  return {
    get: state,
    prune,
    snapshot: () => structuredClone(state()),
    restore(saved) {
      db.deckMap = structuredClone(saved);
      return touch();
    },

    file(id) {
      const d = drawing(id);
      return { path: filePath(d.file), type: MIME[path.extname(d.file).slice(1)] };
    },

    addDrawing(upload, { name, sourceName, width, height }) {
      const label = text(name) || fail(400, "Give the drawing a name");
      const dims = { width: size(width), height: size(height) };
      const now = new Date().toISOString();
      const d = {
        id: `deck-${crypto.randomUUID()}`, name: label, sourceName: text(sourceName, 200), file: writeFile(upload),
        ...dims, pins: [], cables: [], createdAt: now, updatedAt: now,
      };
      state().drawings.push(d);
      touch();
      return d;
    },

    replaceFile(id, upload, { sourceName, width, height }) {
      const d = drawing(id);
      const dims = { width: size(width), height: size(height) };
      Object.assign(d, dims, { file: writeFile(upload), sourceName: text(sourceName, 200), updatedAt: new Date().toISOString() });
      touch();
      prune();
      return d;
    },

    updateDrawing(id, { name, index }) {
      const d = drawing(id);
      if (name !== undefined) d.name = text(name) || fail(400, "Give the drawing a name");
      if (index !== undefined) {
        const to = Number(index);
        if (!Number.isInteger(to)) fail(400, "Invalid position");
        const list = state().drawings;
        list.splice(list.indexOf(d), 1);
        list.splice(Math.max(0, Math.min(list.length, to)), 0, d);
      }
      d.updatedAt = new Date().toISOString();
      return touch();
    },

    removeDrawing(id) {
      const d = drawing(id);
      state().drawings = state().drawings.filter((x) => x !== d);
      touch();
      prune();
    },

    placeDevice(id, deviceId, { x, y, name }) {
      const d = drawing(id);
      const key = safeKey(deviceId);
      const pin = { deviceId: key, name: text(name), x: percent(x), y: percent(y) };
      const at = d.pins.findIndex((p) => p.deviceId === key);
      if (at >= 0) d.pins[at] = pin;
      else d.pins.push(pin);
      return touch();
    },

    removeDevice(id, deviceId) {
      const d = drawing(id);
      d.pins = d.pins.filter((p) => p.deviceId !== deviceId);
      d.cables = d.cables.filter((c) => c.fromDeviceId !== deviceId && c.toDeviceId !== deviceId);
      return touch();
    },

    addCable(id, cable) {
      const d = drawing(id);
      const [from, to] = [text(cable.fromDeviceId, 200), text(cable.toDeviceId, 200)];
      if (from === to || ![from, to].every((k) => d.pins.some((p) => p.deviceId === k))) {
        fail(400, "Both ends of the cable must be on this drawing");
      }
      d.cables.push({
        id: `cable-${crypto.randomUUID()}`, fromDeviceId: from, toDeviceId: to, label: text(cable.label),
        category: text(cable.category, 40) || "Other", type: text(cable.type), status: text(cable.status, 40) || "installed",
        notes: text(cable.notes, 1000),
      });
      return touch();
    },

    removeCable(id, cableId) {
      const d = drawing(id);
      d.cables = d.cables.filter((c) => c.id !== cableId);
      return touch();
    },

    /** Tag, type and system belong to the device, so they show on every drawing it is on. */
    updateDevice(deviceId, changes) {
      const key = safeKey(deviceId);
      const s = state();
      const next = { ...(s.devices[key] || {}) };
      if (changes.tag !== undefined) next.tag = text(changes.tag, 40);
      if (changes.type !== undefined) {
        next.type = text(changes.type, 80);
        if (next.type && !DEVICE_TYPES.some((t) => t.id === next.type) && !Object.hasOwn(s.types, next.type)) fail(400, "Unknown device type");
      }
      if (changes.system !== undefined) {
        next.system = text(changes.system, 80);
        if (next.system && !SYSTEMS.some((x) => x.id === next.system)) fail(400, "Unknown system");
      }
      for (const k of Object.keys(next)) if (!next[k]) delete next[k];
      if (Object.keys(next).length) s.devices[key] = next;
      else delete s.devices[key];
      return touch();
    },

    saveType(typeId, { label, prefix, color, icon }) {
      const s = state();
      const key = safeKey(typeId);
      const builtIn = DEVICE_TYPES.some((t) => t.id === key);
      if (!builtIn && !/^type-[a-z0-9-]+$/i.test(key)) fail(400, "Invalid type id");
      const next = {
        label: text(label, 60) || fail(400, "Give the type a name"),
        prefix: text(prefix, 8).toUpperCase() || fail(400, "Give the type a tag prefix"),
        color: /^#[0-9a-f]{6}$/i.test(color) ? color : fail(400, "Invalid colour"),
        icon: TYPE_ICONS.includes(icon) ? icon : fail(400, "Unknown icon"),
      };
      s.types[key] = next;
      return touch();
    },

    /** Removes an added type, or puts a built-in one back to its defaults. */
    removeType(typeId) {
      const s = state();
      const key = safeKey(typeId);
      delete s.types[key];
      if (!DEVICE_TYPES.some((t) => t.id === key)) {
        for (const [id, meta] of Object.entries(s.devices)) {
          if (meta.type !== key) continue;
          delete meta.type;
          if (!Object.keys(meta).length) delete s.devices[id];
        }
      }
      return touch();
    },
  };
}

/** Saving and telling other browsers happens in server.js for every change. */
export function registerDeckMapRoutes(app, deckMap) {
  const base = "/api/apps/:appId/deck-map";
  const receive = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_FILE_MB * 1024 * 1024, files: 1 } }).single("file");
  const upload = (req, res, next) =>
    receive(req, res, (err) => {
      if (!err) return next();
      const tooBig = err.code === "LIMIT_FILE_SIZE";
      res.status(tooBig ? 413 : 400).json({ message: tooBig ? `The drawing is larger than ${MAX_FILE_MB} MB` : err.message });
    });
  const handle = (fn) => (req, res) => {
    try {
      const extra = fn(req) || {};
      res.json({ deckMap: deckMap.get(), ...extra });
    } catch (err) {
      if (!err.status) console.error("[deckMap]", err);
      res.status(err.status || 500).json({ message: err.status ? err.message : "Could not save the deck map" });
    }
  };
  const quiet = (fn) => handle((req) => void fn(req));

  app.get(base, quiet(() => {}));
  app.post(`${base}/drawings`, upload, handle((req) => ({ drawingId: deckMap.addDrawing(req.file, req.body).id })));
  app.patch(`${base}/drawings/:id`, quiet((req) => deckMap.updateDrawing(req.params.id, req.body || {})));
  app.delete(`${base}/drawings/:id`, quiet((req) => deckMap.removeDrawing(req.params.id)));
  app.put(`${base}/drawings/:id/file`, upload, quiet((req) => deckMap.replaceFile(req.params.id, req.file, req.body)));
  app.put(`${base}/drawings/:id/pins/:deviceId`, quiet((req) => deckMap.placeDevice(req.params.id, req.params.deviceId, req.body || {})));
  app.delete(`${base}/drawings/:id/pins/:deviceId`, quiet((req) => deckMap.removeDevice(req.params.id, req.params.deviceId)));
  app.post(`${base}/drawings/:id/cables`, quiet((req) => deckMap.addCable(req.params.id, req.body || {})));
  app.delete(`${base}/drawings/:id/cables/:cableId`, quiet((req) => deckMap.removeCable(req.params.id, req.params.cableId)));
  app.put(`${base}/devices/:deviceId`, quiet((req) => deckMap.updateDevice(req.params.deviceId, req.body || {})));
  app.put(`${base}/types/:typeId`, quiet((req) => deckMap.saveType(req.params.typeId, req.body || {})));
  app.delete(`${base}/types/:typeId`, quiet((req) => deckMap.removeType(req.params.typeId)));

  app.get(`${base}/drawings/:id/file`, (req, res) => {
    let file;
    try {
      file = deckMap.file(req.params.id);
    } catch (err) {
      return res.status(err.status || 500).json({ message: err.message });
    }
    if (!fs.existsSync(file.path)) return res.status(404).json({ message: "The drawing file is missing" });
    res.setHeader("Content-Type", file.type);
    // An SVG can carry scripts; never let one run if the file is opened on its own.
    res.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox");
    res.setHeader("Cache-Control", "private, max-age=31536000, immutable");
    res.sendFile(file.path, { dotfiles: "allow", cacheControl: false });
  });
}
