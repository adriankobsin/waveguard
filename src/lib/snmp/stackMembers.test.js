import { describe, it, expect } from "vitest";
import { splitStackMembers } from "./stackMembers.js";

describe("stack members", () => {
  it("splits a two-member stack and keeps uplinks with their member", () => {
    const ports = [
      { index: 1, name: "Gi1/0/1", status: "up", inMbps: 2, poeWatts: 7.5 },
      { index: 2, name: "Gi1/0/2", status: "down" },
      { index: 49, name: "Te1/1/1", status: "up" },
      { index: 53, name: "Gi2/0/1", status: "up", outMbps: 4 },
      { index: 54, name: "Gi2/0/2", status: "down" },
      { index: 99, name: "Po10", status: "up" },
      { index: 100, name: "Vlan10", status: "up" },
    ];
    const m = splitStackMembers(ports);
    expect(m.map((x) => [x.member, x.access.length, x.uplinks.length, x.up])).toEqual([
      [1, 2, 1, 2],
      [2, 2, 0, 1],
    ]);
    expect(m[1].access[0]).toMatchObject({ index: 1, name: "Gi2/0/1" });
    expect(m[1].access[0]._original.index).toBe(53);
    expect(m[0]).toMatchObject({ poeWatts: 7.5, inMbps: 2 });
  });
});
