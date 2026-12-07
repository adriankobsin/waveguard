import { describe, it, expect } from "vitest";
import { repairEquipmentData } from "../lib/dataRepair.js";
import { buildDashboardSummary } from "../lib/standalone.js";

describe("equipment data repair", () => {
  it("gives every row its own id, drops discovery twins and relinks monitors and switch profiles", () => {
    let n = 0;
    const db = {
      equipment: [
        { id: "dev-1", name: "552-Sw1C", ip: "192.168.10.1", category: "Network" },
        { id: "dev-1", name: "192.168.10.1", ip: "192.168.10.1", category: "Unknown", notes: "Discovered on 192.168.10.0/24" },
        { id: "dev-1", name: "255-Sw1", ip: "192.168.10.5", category: "Network" },
        { id: "dev-2", name: "192.168.20.9", ip: "192.168.20.9", category: "Unknown", notes: "Discovered on 192.168.20.0/24" },
      ],
      monitors: [{ id: "m1", target: "192.168.10.5", equipmentId: "dev-1" }],
    };
    const profiles = [{ id: "p1", equipmentId: "dev-1", lastPoll: { sysName: "255-Sw1" } }];
    const report = repairEquipmentData(db, { newId: () => `new-${++n}`, switchProfiles: profiles });

    expect(new Set(db.equipment.map((e) => e.id)).size).toBe(db.equipment.length);
    expect(db.equipment.map((e) => e.name)).toEqual(["552-Sw1C", "255-Sw1", "192.168.20.9"]);
    expect(db.equipment.find((e) => e.ip === "192.168.20.9").category).toBe("Discovered");
    const sw = db.equipment.find((e) => e.name === "255-Sw1");
    expect(db.monitors[0].equipmentId).toBe(sw.id);
    expect(profiles[0].equipmentId).toBe(sw.id);
    expect(report.removedDiscoveryTwins).toBe(1);

    const again = repairEquipmentData(db, { newId: () => `new-${++n}`, switchProfiles: profiles });
    expect(Object.values(again).every((v) => v === 0)).toBe(true);
  });
});

describe("dashboard summary", () => {
  it("counts answering and silent checks and explains where the silent ones are", () => {
    const now = Date.parse("2026-12-07T05:00:00Z");
    const db = {
      equipment: [{ ip: "192.168.15.1" }, { ip: "192.168.15.2" }, { ip: "192.168.10.2" }, { ip: "192.168.10.3" }, { name: "PP1-P1" }],
      monitors: [
        { id: "a", target: "192.168.15.1", status: "down", lastChange: "2026-11-24T00:00:00Z" },
        { id: "b", target: "192.168.15.2", status: "down", lastChange: "2026-12-01T00:00:00Z" },
        { id: "c", target: "192.168.10.2", status: "up" },
      ],
      alertEvents: [
        { ts: "2026-12-07T01:00:00Z", monitorId: "a", status: "down" },
        { ts: "2026-12-07T02:00:00Z", monitorId: "a", status: "up" },
        { ts: "2026-12-01T02:00:00Z", monitorId: "b", status: "down" },
      ],
    };
    const s = buildDashboardSummary(db, now);
    expect(s.monitors).toMatchObject({ total: 3, up: 1, down: 2 });
    expect(s.downBySubnet[0]).toEqual({ subnet: "192.168.15.x", total: 2, down: 2 });
    expect(s.longestDown[0].id).toBe("a");
    expect(s.equipment).toEqual({ total: 5, withIp: 4, notMonitored: 1, inventoryOnly: 1 });
    expect(s.last24h).toEqual({ wentDown: 1, cameBack: 1 });
    expect(s.wan).toBeNull();
  });
});

import { buildLiveSeries } from "../lib/standalone.js";

describe("dashboard live series", () => {
  it("adds up switch traffic per 30 s and lists WAN pings for the last hour", () => {
    const now = Date.parse("2026-12-07T06:00:00Z");
    const at = (s) => new Date(now - s * 1000).toISOString();
    const profiles = [
      { lastPoll: { ports: [{ inMbps: 5, outMbps: 1 }], trafficHistory: [{ at: at(4000), inMbps: 99, outMbps: 99 }, { at: at(60), inMbps: 10, outMbps: 2 }, { at: at(15), inMbps: 5, outMbps: 1 }] } },
      { lastPoll: { ports: [{ inMbps: 3, outMbps: 3 }], trafficHistory: [{ at: at(15), inMbps: 3, outMbps: 3 }] } },
    ];
    const db = { monitors: [{ id: "w", group: "WAN", target: "1.1.1.1" }] };
    const history = () => [{ ts: now - 4000_000, up: 1, ms: 5 }, { ts: now - 30_000, up: 1, ms: 12.34 }, { ts: now - 15_000, up: 0, ms: null }];
    const live = buildLiveSeries(db, () => ({ profiles }), { now, history });
    expect(live.traffic).toEqual([
      { t: expect.any(Number), inMbps: 10, outMbps: 2 },
      { t: expect.any(Number), inMbps: 8, outMbps: 4 },
    ]);
    expect(live.trafficNow).toEqual({ inMbps: 8, outMbps: 4, switches: 2 });
    expect(live.wan).toEqual([
      { t: now - 30_000, latency: 12.3, up: true },
      { t: now - 15_000, latency: null, up: false },
    ]);
  });
});
