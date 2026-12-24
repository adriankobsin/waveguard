import { describe, it, expect } from "vitest";
import { buildControlPath, readKeypad, processorSystem } from "./controlPathModel.js";

const crestron = { id: "cp", name: "Crestron Processor - 900", model: "Processor", category: "AV", systemCategory: "AV" };
const lutronMain = { id: "lm", name: "Lutron Processor - MD", model: "Processor", category: "Lighting", systemCategory: "LUT", location: "Main Deck · Room 1" };
const panel = { id: "tp", name: "Crestron TSW - 901", model: "Touch Panel", category: "AV", systemCategory: "AV", status: "unknown" };

describe("control path model", () => {
  it("does not treat switches and wireless controllers as processors, even when set to IP control", () => {
    expect(processorSystem({ name: "900-WLC", model: "C9800-L-C-K9", category: "Network", controlType: "IP" })).toBe(null);
    expect(processorSystem({ name: "900-Sw1", model: "C9300L-48PF-4X", category: "Network", controlType: "IP" })).toBe(null);
  });

  it("marks a worked-out link as likely, and a saved one as confirmed", () => {
    const before = buildControlPath({ equipment: [crestron, panel] });
    expect(before.processors[0].devices[0]).toMatchObject({ id: "tp", state: "likely" });
    const after = buildControlPath({ equipment: [crestron, panel], links: [{ id: "l", kind: "control", sourceEquipmentId: "cp", targetEquipmentId: "tp" }] });
    expect(after.processors[0].devices[0]).toMatchObject({ id: "tp", state: "confirmed", linkId: "l" });
    expect(after.stats).toMatchObject({ confirmed: 1, likely: 0 });
  });

  it("does not guess when two processors could own the device", () => {
    const m = buildControlPath({ equipment: [crestron, { ...crestron, id: "cp2", name: "Crestron Processor - 800" }, panel] });
    expect(m.processors.every((p) => p.devices.length === 0)).toBe(true);
    expect(m.unassigned.map((d) => d.id)).toEqual(["tp"]);
  });

  it("keeps devices with no recorded link visible, and honours 'not controlled'", () => {
    const display = { id: "tv", name: "Display - 901", model: "Display", category: "AV", systemCategory: "AV" };
    expect(buildControlPath({ equipment: [crestron, display] }).unassigned).toHaveLength(1);
    const m = buildControlPath({ equipment: [crestron, panel], links: [{ id: "l", kind: "control", targetEquipmentId: "tp", noProcessor: true }] });
    expect(m.excluded.map((d) => d.id)).toEqual(["tp"]);
    expect(m.stats.likely).toBe(0);
  });

  it("shows a touch panel once when it is also listed as a phone extension", () => {
    const ext = { id: "ext", name: "126", model: "Crestron TSW - 901", category: "Other", systemCategory: "IT", ip: "10.0.0.5", status: "offline" };
    const m = buildControlPath({ equipment: [crestron, ext, panel] });
    expect(m.processors[0].devices).toHaveLength(1);
    expect(m.processors[0].devices[0]).toMatchObject({ id: "tp", ip: "10.0.0.5", status: "offline" });
  });

  it("puts keypads under the processor on their deck and leaves other decks open", () => {
    const house = { devices: [
      { href: "/device/1", model: "HQWT-S-P4W-SN", fullPath: "MAIN DECK\\HALL 1\\ENTRANCE\\Device 1" },
      { href: "/device/2", model: "HQWT-S-P4W-SN", fullPath: "BRIDGE DECK\\GYM 2\\ENTRANCE\\Device 1" },
    ] };
    const m = buildControlPath({ equipment: [lutronMain], house });
    expect(m.processors[0].devices).toMatchObject([{ name: "Hall 1 Entrance", state: "likely" }]);
    expect(m.unassigned).toMatchObject([{ name: "Gym 2 Entrance", state: "none" }]);
  });

  it("rebuilds keypad rows that wrapped in the Lutron PDF", () => {
    const wrapped = readKeypad({ model: "LOWER DECK\\GUEST CABIN QSE-CI-WCI", fullPath: "7\\Control Station 002\\Device\\1\\LOWER DECK\\GUEST CABIN QSE-CI-WCI\\7\\Control Station 002\\Device\\1" });
    expect(wrapped).toMatchObject({ model: "QSE-CI-WCI", label: "Guest Cabin 7 Station 002" });
    expect(wrapped.deck.code).toBe("LD");
    expect(readKeypad({ model: "MAIN DECK\\CABIN 5 HQWT-S-P4W-SN", fullPath: "\\DESK\\Device 1" }).label).toBe("Cabin 5 Desk");
  });

  it("reads the switch port from the cable list, and hides patch-panel outlets", () => {
    const m = buildControlPath({
      equipment: [crestron, { id: "o", name: "LEC1-R1-PP1-P1", category: "AV", systemCategory: "AV" }],
      cables: [{ type: "Patch", from_equipment: "Sw1 Gi1/0/3", to_equipment: "Crestron Processor - 900", notes: "VLAN 35" }],
    });
    expect(m.processors[0].port).toEqual({ port: "Sw1 Gi1/0/3", vlan: "35" });
    expect(m.stats.devices).toBe(0);
  });
});
