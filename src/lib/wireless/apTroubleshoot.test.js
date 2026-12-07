import { describe, it, expect } from "vitest";
import { mergeAccessPoints, findSwitchPort, troubleshootAp, isInventoryAp } from "./apTroubleshoot.js";

const equipment = [
  { id: "e1", name: "101-AP", ip: "192.168.10.101", mac: "AC:C3:E5:1E:40:10", model: "CW9172I-CFG", location: "Massage 101" },
  { id: "e2", name: "108A-AP", ip: "192.168.10.105", mac: "AC:C3:E5:1E:9F:60", model: "CW9172I-CFG" },
  { id: "e3", name: "552-Sw1C", ip: "192.168.10.1", model: "C9300L-48P-4G" },
];
const monitors = [
  { id: "m1", type: "ping", target: "192.168.10.101", status: "up", lastMs: 1.2 },
  { id: "m2", type: "ping", target: "192.168.10.105", status: "down", lastChange: "2026-11-24T05:44:15Z" },
];

describe("access point view", () => {
  it("spots APs in the inventory by name or model", () => {
    expect(isInventoryAp(equipment[0])).toBe(true);
    expect(isInventoryAp({ name: "Guest Cabin 210", model: "CW9172I-CFG" })).toBe(true);
    expect(isInventoryAp(equipment[2])).toBe(false);
  });

  it("joins WLC APs with inventory and ping, and lists inventory APs the WLC doesn't have", () => {
    const rows = mergeAccessPoints({
      wlcAps: [{ id: "a", name: "101-AP", ethMac: "ac:c3:e5:1e:40:10", status: "online", radios: [] }],
      equipment,
      monitors,
    });
    expect(rows).toHaveLength(2);
    const missing = rows[0];
    expect(missing).toMatchObject({ name: "108A-AP", source: "inventory", wlcState: "not-joined", status: "offline" });
    expect(missing.ping.state).toBe("down");
    const joined = rows[1];
    expect(joined).toMatchObject({ name: "101-AP", wlcState: "joined", ip: "192.168.10.101", location: "Massage 101" });
    expect(joined.ping).toMatchObject({ state: "up", ms: 1.2 });
  });

  it("finds the switch port from the MAC table", () => {
    const profiles = [{ equipmentId: "e3", lastPoll: { ports: [{ index: 7, name: "Gi1/0/7", status: "up", poeWatts: 0, macAddr: "AC-C3-E5-1E-9F-60" }] } }];
    const port = findSwitchPort({ ethMac: "AC:C3:E5:1E:9F:60" }, profiles, new Map([["e3", equipment[2]]]));
    expect(port).toMatchObject({ switchName: "552-Sw1C", port: "Gi1/0/7", poeWatts: 0 });
  });

  it("explains the likely cause in plain words", () => {
    const rows = mergeAccessPoints({ wlcAps: [{ id: "x", name: "other", status: "online" }], equipment, monitors });
    const missing = rows.find((r) => r.name === "108A-AP");
    const noPoe = troubleshootAp(missing, { switchName: "552-Sw1C", port: "Gi1/0/7", status: "up", poeWatts: 0 });
    expect(noPoe.some((s) => /no PoE/.test(s.text))).toBe(true);
    expect(noPoe.some((s) => /does not answer ping/.test(s.text))).toBe(true);

    const pingsNotJoined = troubleshootAp(missing, null, { alive: true });
    expect(pingsNotJoined.some((s) => /has not joined the controller/.test(s.text))).toBe(true);

    const fine = troubleshootAp(rows.find((r) => r.name === "other"), null, { alive: true });
    expect(fine[0].level).toBe("ok");
  });
});

describe("inventory duplicates", () => {
  it("shows an AP listed twice in the inventory only once, and skips rows with no MAC or IP", () => {
    const rows = mergeAccessPoints({
      wlcAps: [{ id: "w", name: "ECR-255-AP", ethMac: "AC:C3:E5:1E:8F:30", status: "online" }],
      equipment: [
        { id: "a", name: "AP - 101 Massage", mac: "AC:C3:E5:1E:A0:10", model: "CW9172I" },
        { id: "b", name: "101-AP", ip: "192.168.10.101", mac: "ac-c3-e5-1e-a0-10", model: "CW9172I-CFG" },
        { id: "c", name: "AP - 255 ECR", mac: "AC:C3:E5:1E:8F:30", model: "CW9172I" },
        { id: "d", name: "AP - spare", model: "CW9172I" },
      ],
    });
    expect(rows.map((r) => r.name)).toEqual(["101-AP", "ECR-255-AP"]);
  });
});
