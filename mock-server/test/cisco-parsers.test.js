import { describe, it, expect } from "vitest";
import { __test as t, shortPortName, assertPortName } from "../../scanner/integrations/cisco/ciscoSshClient.js";
import { pick } from "../lib/avFlow.js";

describe("Cisco parsers", () => {
  it("parses IOS-XE interface status incl. descriptions with spaces and 10G", () => {
    const status = [
      "Port         Name               Status       Vlan       Duplex  Speed Type",
      "Gi1/0/1      Saloon NVX enc     connected    40         a-full a-1000 10/100/1000BaseTX",
      "Gi1/0/2                         notconnect   1            auto   auto 10/100/1000BaseTX",
      "Te1/1/1      Uplink core        connected    trunk        full    10G SFP-10GBase-SR",
      "Gi1/0/3      Old cam            err-disabled 20           auto   auto 10/100/1000BaseTX",
    ].join("\n");
    const power = "Gi1/0/1   auto   on         12.9    Ieee PD             4     30.0";
    const ports = t.parseInterfaces({ status, description: "", power, platform: "ios-xe" });
    expect(ports[0]).toMatchObject({ name: "Gi1/0/1", ifAlias: "Saloon NVX enc", status: "up", vlan: 40, speedMbps: 1000, poeWatts: 12.9 });
    expect(ports[1]).toMatchObject({ status: "down", speedMbps: 0 });
    expect(ports[2]).toMatchObject({ trunk: true, speedMbps: 10000 });
    expect(ports[3].status).toBe("err-disabled");
  });
  it("reads the IOS-XE MAC table column order (Vlan Mac Type Ports)", () => {
    const raw = "  40    0010.7fa1.0021    DYNAMIC     Gi1/0/1\n All    0100.0ccc.cccc    STATIC      CPU";
    expect(t.parseMacTable(raw, { platform: "ios-xe" })).toEqual([{ vlan: 40, mac: "00:10:7F:A1:00:21", port: "Gi1/0/1", type: "dynamic" }]);
    expect(t.parseMacTable("1   74:86:0b:aa:bb:cc   gi1/0/3   dynamic")[0].port).toBe("gi1/0/3");
  });
  it("parses IGMP snooping groups and querier", () => {
    const m = t.parseMulticast({
      status: "Global IGMP Snooping configuration:\nIGMP snooping              : Enabled\nVlan 40:\n--------\nIGMP snooping                       : Enabled\nImmediate leave                     : Disabled",
      querier: "Vlan      IP Address               IGMP Version   Port\n-------------------------------------------------------------\n40        192.168.40.1             v2             Te1/1/1",
      groups: "Vlan      Group                    Type        Version     Port List\n-----------------------------------------------------------------------\n40        239.8.0.21               igmp        v2          Gi1/0/4, Gi1/0/7",
    });
    expect(m.snoopingEnabled).toBe(true);
    expect(m.vlans[0]).toMatchObject({ vlan: 40, snooping: true, immediateLeave: false });
    expect(m.queriers[0]).toMatchObject({ vlan: 40, address: "192.168.40.1" });
    expect(m.groups[0]).toEqual({ vlan: 40, group: "239.8.0.21", ports: ["Gi1/0/4", "Gi1/0/7"] });
  });
  it("validates port names before they reach config mode", () => {
    expect(assertPortName("Gi1/0/3")).toBe("Gi1/0/3");
    expect(() => assertPortName("Gi1/0/3\nreload")).toThrow();
    expect(() => assertPortName("vlan 1")).toThrow();
    expect(shortPortName("TenGigabitEthernet1/1/1")).toBe("te1/1/1");
  });
  it("speed parser checks longest values first", () => {
    expect(t.parseIosXeSpeed("a-10000")).toBe(10000);
    expect(t.parseIosXeSpeed("2.5G")).toBe(2500);
    expect(t.parseIosXeSpeed("a-100")).toBe(100);
  });
  it("NVX deep pick is case-insensitive", () => {
    expect(pick({ Device: { StreamTransmit: { Streams: [{ multicastaddress: "239.8.0.1" }] } } }, "MulticastAddress")).toBe("239.8.0.1");
  });
});

describe("Cisco traffic counters", () => {
  it("reads InOctets/OutOctets from IOS-XE's two tables", () => {
    const raw = [
      "Port            InOctets    InUcastPkts    InMcastPkts    InBcastPkts",
      "Gi1/0/1        125000000         1000             10              1",
      "Gi1/0/2                0            0              0              0",
      "",
      "Port           OutOctets   OutUcastPkts   OutMcastPkts   OutBcastPkts",
      "Gi1/0/1         25000000          900             20              2",
    ].join("\n");
    const rows = t.parseOctetCounters(raw);
    expect(rows.find((r) => r.port === "Gi1/0/1")).toMatchObject({ inOctets: 125000000, outOctets: 25000000 });
    expect(rows).toHaveLength(2);
  });

  it("reads the single CBS table and turns two readings into Mbps", () => {
    const raw1 = "Port  InUcastPkts InMcastPkts InBcastPkts InOctets\ngi1/0/1 1 1 1 1000\n\nPort OutUcastPkts OutMcastPkts OutBcastPkts OutOctets\ngi1/0/1 1 1 1 0";
    const raw2 = "Port  InUcastPkts InMcastPkts InBcastPkts InOctets\ngi1/0/1 1 1 1 12501000\n\nPort OutUcastPkts OutMcastPkts OutBcastPkts OutOctets\ngi1/0/1 1 1 1 1250000";
    const rates = t.trafficRates({ at: 0, rows: t.parseOctetCounters(raw1) }, { at: 10_000, rows: t.parseOctetCounters(raw2) });
    const r = [...rates.values()][0];
    expect(r.inMbps).toBe(10);
    expect(r.outMbps).toBe(1);
  });

  it("treats a counter reset as zero traffic", () => {
    const rates = t.trafficRates({ at: 0, rows: [{ port: "Gi1/0/1", inOctets: 500, outOctets: 500 }] }, { at: 1000, rows: [{ port: "Gi1/0/1", inOctets: 10, outOctets: 10 }] });
    expect([...rates.values()][0]).toEqual({ inMbps: 0, outMbps: 0 });
  });
});

describe("Cisco show version", () => {
  it("reads the IOS-XE model number, not 'Revision'", () => {
    const version = [
      "Cisco IOS XE Software, Version 17.15.05",
      "Model Revision Number              : B0",
      "Motherboard Revision Number        : A0",
      "Model Number                       : C9300L-48P-4G",
      "System Serial Number               : FVH2923LCXJ",
    ].join("\n");
    const sys = t.parseSystem({ version, system: "", hostname: "", host: "10.0.0.1", platform: "ios-xe" });
    expect(sys.model).toBe("C9300L-48P-4G");
  });
});

describe("Cisco platform detection", () => {
  it("treats 'Cisco IOS XE Software' as IOS-XE", async () => {
    const { CiscoSshClient } = await import("../../scanner/integrations/cisco/ciscoSshClient.js");
    const c = Object.create(CiscoSshClient.prototype);
    c.platformPref = "auto";
    expect(c._resolvePlatform("Cisco IOS XE Software, Version 17.15.05\nCisco IOS Software [IOSXE]")).toBe("ios-xe");
    expect(c._resolvePlatform("Active-image: flash://system/images/image_tesla.bin\nPID: C1300-48FP-4G")).toBe("smb");
  });
});
