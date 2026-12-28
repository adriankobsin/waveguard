import { afterEach, beforeEach, describe, expect, it } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
import express from "express";
import { createDeckMap, imageType, registerDeckMapRoutes } from "../lib/deckMap.js";

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
const info = { name: "Main Deck", sourceName: "GA.pdf", width: 2000, height: 800 };

let dir;
let db;
let deck;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "deck-"));
  db = { backups: [] };
  deck = createDeckMap(db, { dir });
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

describe("deck map store", () => {
  it("keeps the drawing, its devices and tags through a restart", () => {
    const d = deck.addDrawing({ buffer: PNG }, info);
    deck.placeDevice(d.id, "ap-1", { x: 12.5, y: 80, name: "101-AP" });
    deck.placeDevice(d.id, "ap-1", { x: 20, y: 80, name: "101-AP" });
    deck.updateDevice("ap-1", { tag: "AP-07", system: "network" });

    const reopened = createDeckMap(JSON.parse(JSON.stringify(db)), { dir });
    expect(reopened.get().drawings).toHaveLength(1);
    expect(reopened.get().drawings[0]).toMatchObject({ name: "Main Deck", pins: [{ deviceId: "ap-1", x: 20, y: 80 }] });
    expect(reopened.get().devices).toEqual({ "ap-1": { tag: "AP-07", system: "network" } });
    expect(fs.readFileSync(reopened.file(d.id).path)).toEqual(PNG);
  });

  it("renames, reorders and replaces the file without losing devices", () => {
    const a = deck.addDrawing({ buffer: PNG }, info);
    const b = deck.addDrawing({ buffer: PNG }, { ...info, name: "Sun Deck" });
    deck.placeDevice(a.id, "x", { x: 1, y: 1 });
    deck.updateDrawing(b.id, { index: 0 });
    deck.updateDrawing(a.id, { name: "  Main Deck rev B " });
    deck.replaceFile(a.id, { buffer: SVG }, { sourceName: "b.svg", width: 10, height: 5 });
    expect(deck.get().drawings.map((d) => d.name)).toEqual(["Sun Deck", "Main Deck rev B"]);
    expect(deck.get().drawings[1]).toMatchObject({ width: 10, pins: [{ deviceId: "x" }] });
    expect(fs.readdirSync(dir)).toHaveLength(2);
  });

  it("deletes a drawing's file, unless a backup could still bring it back", () => {
    const a = deck.addDrawing({ buffer: PNG }, info);
    db.backups = [{ id: "b", snapshot: { deckMap: deck.snapshot() } }];
    const b = deck.addDrawing({ buffer: PNG }, info);
    deck.removeDrawing(a.id);
    deck.removeDrawing(b.id);
    expect(fs.readdirSync(dir)).toEqual([a.file]);
    deck.restore(db.backups[0].snapshot.deckMap);
    expect(fs.existsSync(deck.file(a.id).path)).toBe(true);
  });

  it("removes cables with the device they end at, and refuses loose ends", () => {
    const d = deck.addDrawing({ buffer: PNG }, info);
    deck.placeDevice(d.id, "a", { x: 1, y: 1 });
    deck.placeDevice(d.id, "b", { x: 2, y: 2 });
    deck.addCable(d.id, { fromDeviceId: "a", toDeviceId: "b", label: "C-001" });
    expect(() => deck.addCable(d.id, { fromDeviceId: "a", toDeviceId: "zz" })).toThrow(/on this drawing/);
    deck.removeDevice(d.id, "b");
    expect(d.cables).toEqual([]);
  });

  it("puts devices back to their own type when an added type is deleted", () => {
    const type = { label: "Smoke detectors", prefix: "sd", color: "#ff0000", icon: "other" };
    deck.saveType("type-smoke", type);
    deck.updateDevice("a", { type: "type-smoke" });
    deck.updateDevice("b", { type: "type-smoke", tag: "SD-02" });
    deck.removeType("type-smoke");
    expect(deck.get()).toMatchObject({ types: {}, devices: { b: { tag: "SD-02" } } });
    expect(deck.get().devices.a).toBeUndefined();
  });

  it("refuses bad input", () => {
    const d = deck.addDrawing({ buffer: PNG }, info);
    expect(() => deck.addDrawing({ buffer: PNG }, { ...info, name: " " })).toThrow(/name/);
    expect(() => deck.addDrawing({ buffer: Buffer.from("<html>") }, info)).toThrow(/picture/);
    expect(() => deck.addDrawing(undefined, info)).toThrow(/picture/);
    expect(() => deck.placeDevice(d.id, "a", { x: 101, y: 0 })).toThrow(/outside/);
    expect(() => deck.placeDevice(d.id, "a", {})).toThrow(/outside/);
    expect(() => deck.updateDevice("__proto__", { tag: "x" })).toThrow(/Invalid/);
    expect(() => deck.updateDevice("a", { type: "constructor" })).toThrow(/Unknown/);
    expect(() => deck.saveType("nope", { label: "x", prefix: "X", color: "#ffffff", icon: "other" })).toThrow(/Invalid/);
    expect(fs.readdirSync(dir)).toHaveLength(1);
    expect(imageType(Buffer.alloc(0))).toBeNull();
  });
});

describe("deck map API", () => {
  it("takes an upload, serves it so scripts can't run, and answers 404 afterwards", async () => {
    const app = express();
    app.use(express.json());
    registerDeckMapRoutes(app, deck);
    const server = app.listen(0, "127.0.0.1");
    await new Promise((resolve) => server.once("listening", resolve));
    const base = `http://127.0.0.1:${server.address().port}/api/apps/x/deck-map`;
    try {
      const form = new FormData();
      for (const [k, v] of Object.entries(info)) form.append(k, String(v));
      form.append("file", new Blob([SVG]), "ga.svg");
      const { deckMap, drawingId } = await (await fetch(`${base}/drawings`, { method: "POST", body: form })).json();
      expect(deckMap.drawings[0]).toMatchObject({ id: drawingId, name: "Main Deck", width: 2000 });

      const file = await fetch(`${base}/drawings/${drawingId}/file`);
      expect(file.headers.get("content-type")).toContain("image/svg+xml");
      expect(file.headers.get("content-security-policy")).toContain("sandbox");
      expect(Buffer.from(await file.arrayBuffer())).toEqual(SVG);

      expect((await fetch(`${base}/drawings/${drawingId}`, { method: "DELETE" })).status).toBe(200);
      expect((await fetch(`${base}/drawings/${drawingId}/file`)).status).toBe(404);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });
});
