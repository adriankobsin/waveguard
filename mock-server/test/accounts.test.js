import { describe, it, expect } from "vitest";
import * as XLSX from "xlsx";
import { createAccounts, findWifiEntries, redactBackup, withoutVault } from "../lib/accounts.js";
import { encryptSecrets } from "../lib/secrets.js";
import { parseWorkbook } from "../../src/lib/spreadsheet/parseWorkbook.js";

const VAULT = "device-credentials-vault";
const admin = { username: "adrian" };
const src = (row) => ({ sheet: "WLAN", row });

/** The layout older imports left on the vessel, with made-up values. */
const imported = () => [
  { id: "ap", name: "101-AP", ip: "192.168.99.5", mac: "AA:BB:CC:DD:EE:01", serial: "S1", importSource: src(9) },
  { id: "ap2", name: "102-AP", ip: "", serial: "S2", location: "Cabin 2", importSource: src(12) },
  { id: "t", name: "SSIDs", model: "WLC table", importSource: src(70) },
  { id: "h", name: "VLAN ID", model: "Provisioned & Tested", location: "Password", firmware: "Notes", importSource: src(71) },
  { id: "w1", name: "20", model: "Test Crew", location: "not-a-real-pw-1", firmware: "Hidden Network", importSource: src(72) },
  { id: "w2", name: "30", location: "not-a-real-pw-2", importSource: src(73) },
  { id: "sw", name: "Password", location: "Rack", importSource: { sheet: "Core SW", row: 80 } },
];
const makeDb = (over = {}) => ({ systemSettings: [{ id: "s", key: "general", value: {} }], equipment: imported(), backups: [], ...over });

describe("accounts store", () => {
  it("never lists a password, keeps it on a blank edit, and logs who revealed it", () => {
    const db = makeDb();
    const accounts = createAccounts(db);
    const { id } = accounts.create({ label: "Router", platform: "web", username: "admin", password: "pw-123" }, admin);
    expect(JSON.stringify(accounts.list())).not.toContain("pw-123");
    expect(accounts.list()[0].hasPassword).toBe(true);

    accounts.update(id, { label: "Bridge router", password: "" }, admin);
    expect(accounts.reveal(id, admin, "view")).toEqual({ password: "pw-123" });
    expect(accounts.activity()[0]).toMatchObject({ user: "adrian", action: "viewed", label: "Bridge router" });
    expect(JSON.stringify(db.accountLog)).not.toContain("pw-123");
    expect(() => accounts.update(id, { loginUrl: "javascript:alert(1)" }, admin)).toThrow(/http/);
  });

  it("is encrypted on disk, even when an older version saved it as one string", () => {
    const value = JSON.stringify([{ id: "c1", label: "Old", username: "u", password: "old-secret" }]);
    const db = makeDb({ systemSettings: [{ id: "v", key: VAULT, value }] });
    const accounts = createAccounts(db);
    expect(accounts.list()).toHaveLength(1);
    expect(JSON.stringify(encryptSecrets(db.systemSettings))).not.toContain("old-secret");
  });

  it("stays out of the settings API and out of older backups", () => {
    const rows = [{ key: "general" }, { key: VAULT, value: [{ password: "x" }] }];
    expect(withoutVault(rows)).toEqual([{ key: "general" }]);
    expect(redactBackup({ id: "b", snapshot: { systemSettings: rows, cables: [] } }).snapshot).toEqual({ systemSettings: [{ key: "general" }], cables: [] });
  });

  it("keeps the stored device password unless a new one was typed", () => {
    const accounts = createAccounts(makeDb());
    const login = { equipmentId: "sw", platform: "web", username: "admin", label: "Switch login" };
    const { credentialId } = accounts.saveDeviceLogin({ ...login, password: "first" }, admin);
    accounts.saveDeviceLogin({ ...login, password: "stale" }, admin);
    expect(accounts.reveal(credentialId, admin).password).toBe("first");
    accounts.saveDeviceLogin({ ...login, password: "second", passwordChanged: true }, admin);
    expect(accounts.reveal(credentialId, admin).password).toBe("second");
    expect(accounts.list()).toHaveLength(1);
  });
});

describe("Wi-Fi rows in the equipment list", () => {
  it("finds the table by its headings and leaves access points alone", () => {
    const found = findWifiEntries(imported());
    expect(found.map((e) => [e.equipmentId, e.isHeading])).toEqual([["t", true], ["h", true], ["w1", false], ["w2", false]]);
    expect(found[2]).toMatchObject({ passwordField: "location", name: "Wi-Fi VLAN 20" });
    expect(findWifiEntries(imported().filter((e) => e.id !== "h"))).toEqual([]);
  });

  it("moves them, keeps the other columns as notes, and clears the backup copies", () => {
    const db = makeDb({ backups: [{ id: "b", snapshot: { equipment: imported().map((e) => ({ ...e, id: "old-id" })) } }] });
    const accounts = createAccounts(db);
    const items = accounts.wifiEntries().map((e) => (e.equipmentId === "w1" ? { ...e, name: "Test Crew" } : e));
    expect(accounts.moveWifiEntries(items, admin)).toEqual({ moved: 2, headingsRemoved: 2, backupCopiesRemoved: 4 });

    expect(db.equipment.map((e) => e.id)).toEqual(["ap", "ap2", "sw"]);
    expect(JSON.stringify([db.equipment, db.backups])).not.toContain("not-a-real-pw");
    const crew = accounts.list().find((a) => a.label === "Test Crew");
    expect(crew).toMatchObject({ platform: "wifi", notes: "VLAN ID: 20 · Notes: Hidden Network" });
    expect(accounts.reveal(crew.id, admin).password).toBe("not-a-real-pw-1");
    expect(accounts.wifiEntries()).toEqual([]);
  });

  it("moves nothing when one entry is incomplete", () => {
    const db = makeDb();
    const accounts = createAccounts(db);
    const items = accounts.wifiEntries().map((e) => (e.equipmentId === "w2" ? { ...e, passwordField: "" } : e));
    expect(() => accounts.moveWifiEntries(items, admin)).toThrow(/row 73/);
    expect(db.equipment).toHaveLength(7);
    expect(accounts.list()).toEqual([]);
  });
});

describe("spreadsheet import", () => {
  it("sends the Wi-Fi table to accounts instead of equipment", () => {
    const ws = XLSX.utils.aoa_to_sheet([
      ["Hostname", "MAC Address", "Location", "Firmware", "Model No", "Management IP", "Serial Number"],
      ["101-AP", "AA:BB:CC:DD:EE:01", "Cabin 1", "", "C9120", "192.168.99.5", "S1"],
      ["SSIDs"],
      ["VLAN ID", "", "Password", "Notes", "Provisioned & Tested"],
      ["20", "", "not-a-real-pw-1", "Hidden Network", "Yes"],
      ["VLAN 30", "", "not-a-real-pw-2"],
    ]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "WLAN");
    const parsed = parseWorkbook(XLSX.write(wb, { type: "array", bookType: "xlsx" }));
    expect(parsed.sheets[0].rows.map((r) => r.hostname)).toEqual(["101-AP"]);
    expect(parsed.credentials.map((c) => [c.label, c.platform, c.password])).toEqual([
      ["Wi-Fi VLAN 20", "wifi", "not-a-real-pw-1"],
      ["Wi-Fi VLAN 30", "wifi", "not-a-real-pw-2"],
    ]);
  });
});
