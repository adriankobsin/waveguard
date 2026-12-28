import { describe, expect, it } from "vitest";
import { filterForOverview } from "./overviewSelection";
import { normalizeSnmpSwitchesState } from "./snmpSwitchProfiles";

const devices = [{ equipmentId: "a" }, { equipmentId: "b" }, { equipmentId: "c" }];

describe("overview switch selection", () => {
  it("shows every device when nothing has been chosen", () => {
    expect(filterForOverview(devices, undefined)).toEqual(devices);
  });

  it("leaves out hidden devices and shows ones added later", () => {
    const shown = filterForOverview([...devices, { equipmentId: "new" }], ["b"]);
    expect(shown.map((d) => d.equipmentId)).toEqual(["a", "c", "new"]);
  });

  it("can hide every device", () => {
    expect(filterForOverview(devices, ["a", "b", "c"])).toEqual([]);
  });

  it("survives the settings round trip, and older settings default to all shown", () => {
    const state = normalizeSnmpSwitchesState({
      global: { overviewHiddenIds: ["b", "b", null, ""] },
      profiles: devices,
    });
    expect(state.global.overviewHiddenIds).toEqual(["b"]);
    expect(normalizeSnmpSwitchesState({ profiles: devices }).global.overviewHiddenIds).toEqual([]);
  });
});
