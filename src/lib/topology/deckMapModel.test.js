import { describe, it, expect } from "vitest";
import { describeDevice, findPinDevice, guessType, isMappable, matchesSearch, nextTag, resolveTypes } from "./deckMapModel.js";

describe("deck map layers", () => {
  it.each([
    [{ name: "101-AP", model: "CW9172I-CFG" }, "access-point", "network"],
    [{ name: "AP Ext. - 344 Aft", model: "Access Point", systemCategory: "IT" }, "access-point", "network"],
    [{ name: "Crestron NVX 360 - 551 2", model: "Video Encoder", systemCategory: "AV" }, "av", "av"],
    [{ name: "X 4K8 - 303 1", model: "Amp", systemCategory: "AV" }, "av", "av"],
    [{ name: "Ceiling speaker 303", category: "Other" }, "speaker", "av"],
    [{ name: "Lutron lighting panel LD", category: "Lighting" }, "lighting-panel", "lighting"],
    [{ name: "JB-04", category: "Power" }, "junction-box", "power"],
    [{ name: "Axis M5526-E PTZ Camera - 190", model: "Camera", systemCategory: "SEC" }, "camera", "security"],
    // Phones and touch panels come in on the IT phone list but belong elsewhere.
    [{ name: "212", model: "Cisco 8851 - 320", systemCategory: "IT" }, "phone", "comms"],
    [{ name: "228", model: "Crestron TSW - 183", systemCategory: "IT" }, "touch-panel", "av"],
    [{ name: "552-Sw1C", model: "C9300L-48P-E", systemCategory: "IT" }, "switch", "network"],
    [{ name: "MD", model: "Processor", systemCategory: "LUT" }, "processor", "lighting"],
    [{ name: "192.168.1.134", model: "Unknown", category: "Unknown" }, "other", "other"],
  ])("puts %o on the %s and %s layers", (device, type, system) => {
    expect(describeDevice(device)).toMatchObject({ typeId: type, systemId: system });
  });

  it("uses what someone saved before any guess, and falls back if that type was deleted", () => {
    const device = { name: "101-AP", model: "Access Point" };
    const types = resolveTypes({ "type-smoke": { label: "Smoke detectors", prefix: "SD", color: "#ff0000", icon: "other" } });
    expect(describeDevice(device, { type: "type-smoke", system: "security", tag: "SD-01" }, types))
      .toMatchObject({ typeId: "type-smoke", systemId: "security", tag: "SD-01", name: "101-AP" });
    expect(describeDevice(device, { type: "type-smoke" })).toMatchObject({ typeId: "access-point", tag: "101-AP" });
  });

  it("leaves out patch-panel outlets and spreadsheet header rows", () => {
    const rows = [{ name: "101-AP" }, { name: "Device Hostname" }, { name: "MEC552-R2-PP5-P3" }, { name: "x", waveguardClassification: "ignored" }];
    expect(rows.filter(isMappable).map((r) => r.name)).toEqual(["101-AP"]);
  });
});

describe("tags and lookups", () => {
  it("suggests the next free tag", () => {
    expect(nextTag("JB", ["JB-01", "jb-02", "JB-04"])).toBe("JB-03");
  });

  it("finds a device again after a re-import, but never guesses between two", () => {
    const pin = { deviceId: "old", name: "101-AP" };
    expect(findPinDevice(pin, [{ id: "new", name: "101-ap" }])?.id).toBe("new");
    expect(findPinDevice(pin, [{ id: "a", name: "101-AP" }, { id: "b", name: "101-AP" }])).toBeNull();
  });

  it("searches name, tag, IP and type together", () => {
    const d = { name: "Box 4", tag: "JB-04", ip: "", location: "Main Deck" };
    expect(matchesSearch(d, "jb main", "Junction boxes")).toBe(true);
    expect(matchesSearch(d, "junction", "Junction boxes")).toBe(true);
    expect(matchesSearch(d, "owner", "Junction boxes")).toBe(false);
  });

  it("does not take every C9xxx switch or controller for an access point", () => {
    expect(guessType({ name: "552-WLC", model: "C9800-L-C-K9" })).toBe("switch");
  });
});
