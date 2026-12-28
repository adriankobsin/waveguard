import { describe, it, expect } from "vitest";
import { __test as t, CiscoSshClient } from "../../scanner/integrations/cisco/ciscoSshClient.js";
import { createDeviceDirectory } from "../lib/deviceDirectory.js";
import { buildConnectedDevices, matchesQuery } from "../../src/lib/network/connectedDevices.js";

const IOS_LLDP = `
------------------------------------------------
Local Intf: Gi1/0/3
Chassis id: 0010.7fa1.0021
Port id: 0010.7fa1.0021
Port Description: eth0
System Name: NVX-Saloon

System Description:
Crestron DM-NVX-350

Time remaining: 110 seconds
System Capabilities: B,W
Enabled Capabilities: B
Management Addresses:
    IP: 192.0.2.21
Vlan ID: - not advertised
------------------------------------------------
Local Intf: Gi1/0/4
Chassis id: 0010.7fa1.0099
Port id: 1
Port Description - not advertised
System Name - not advertised
System Description - not advertised
Management Addresses - not advertised

Total entries displayed: 2`;

describe("switch parsers for connected devices", () => {
  it("reads IOS-XE LLDP neighbours", () => {
    const [a, b] = t.parseLldpNeighbors(IOS_LLDP);
    expect(a).toEqual({
      port: "Gi1/0/3", chassisId: "0010.7fa1.0021", portId: "0010.7fa1.0021", systemName: "NVX-Saloon",
      systemDescription: "Crestron DM-NVX-350", portDescription: "eth0", capabilities: "B", managementIp: "192.0.2.21",
    });
    expect(b).toMatchObject({ port: "Gi1/0/4", portId: "1", systemName: null, systemDescription: null, managementIp: null });
  });

  it("still reads SMB LLDP neighbours", () => {
    const raw = "Local port: gi1/0/3\nChassis ID subtype: MAC address\nChassis ID: 00:11:22:33:44:55\nPort ID: 1\nSystem Name: AP-Bridge\nSystem description: Aruba AP-535\nPort description: ge-0/0/1\nCapabilities: Bridge";
    expect(t.parseLldpNeighbors(raw)).toEqual([{
      port: "gi1/0/3", chassisId: "00:11:22:33:44:55", portId: "1", systemName: "AP-Bridge",
      systemDescription: "Aruba AP-535", portDescription: "ge-0/0/1", capabilities: "Bridge", managementIp: null,
    }]);
  });

  it("reads IP and MAC pairs from every table format", () => {
    const raw = [
      "Internet  192.0.2.10             5   0010.7fa1.0010  ARPA   Vlan40",
      "Internet  192.0.2.11             0   Incomplete      ARPA",
      "ARP 192.0.2.12        0010.7fa1.0012   Gi1/0/5   40   0005   3mn   REACHABLE   244 s",
      "00:10:7F:A1:00:13   192.0.2.13   85223   dhcp-snooping   40   GigabitEthernet1/0/6",
      "vlan 1     te1/0/1    192.0.2.14      00:10:7f:a1:00:14   dynamic",
      "Internet  192.0.2.10             5   0010.7fa1.0010  ARPA   Vlan40",
      "% Invalid input detected at '^' marker.",
    ].join("\n");
    expect(t.parseIpBindings(raw)).toEqual([10, 12, 13, 14].map((n) => ({ ip: `192.0.2.${n}`, mac: `00:10:7F:A1:00:${n}` })));
  });

  it("asks the switch once for simultaneous and repeated lookups", async () => {
    const client = new CiscoSshClient({ host: "192.0.2.1", platform: "ios-xe" });
    const sent = [];
    client.ensurePlatform = async () => { client._platform = "ios-xe"; };
    client.runCommand = async (cmd) => { sent.push(cmd); return cmd === "show ip arp" ? "Internet 192.0.2.10 5 0010.7fa1.0010 ARPA Vlan40" : "% Invalid input"; };
    const [a, b] = await Promise.all([client.getIpBindings(), client.getIpBindings()]);
    await client.getIpBindings();
    expect(a).toEqual([{ ip: "192.0.2.10", mac: "00:10:7F:A1:00:10" }]);
    expect(b).toEqual(a);
    expect(sent).toHaveLength(3);
  });
});

describe("device directory", () => {
  const deps = {
    getSwitches: () => [
      { name: "Core", client: { getIpBindings: async () => [{ ip: "192.0.2.10", mac: "00:10:7F:A1:00:10" }] } },
      { name: "Broken", client: { getIpBindings: async () => { throw new Error("offline"); } } },
      { name: "Stuck", client: { getIpBindings: () => new Promise(() => {}) } },
    ],
    neighbours: async () => ({ neighbours: [{ ip: "192.0.2.10", mac: "00:10:7f:a1:00:10" }, { ip: "fe80::1", mac: "00:10:7f:a1:00:10" }] }),
    routerClients: () => [{ mac: "00-10-7f-a1-00-11", ip: "192.0.2.11", name: "Bridge-iPad" }],
    macVendor: () => "Crestron",
    own: () => [],
    switchWaitMs: 20,
  };
  it("combines all sources and survives broken or stuck switches", async () => {
    const out = await createDeviceDirectory(deps)(["0010.7fa1.0010", "00:10:7F:A1:00:11", "00:10:7F:A1:00:77", "junk"]);
    expect(out).toEqual({
      "00:10:7F:A1:00:10": { ips: [{ ip: "192.0.2.10", sources: ["Switch Core", "WaveGuard server"] }], hostname: null, vendor: "Crestron" },
      "00:10:7F:A1:00:11": { ips: [{ ip: "192.0.2.11", sources: ["Router"] }], hostname: "Bridge-iPad", vendor: "Crestron" },
      "00:10:7F:A1:00:77": { ips: [], hostname: null, vendor: "Crestron" },
    });
  });
});

describe("connected devices per port", () => {
  const MAC = "00:10:7F:A1:00:21";
  it("joins MAC table, neighbours, lookups and Equipment despite different port spellings", () => {
    const ports = buildConnectedDevices({
      snapshot: {
        interfaces: [{ name: "Gi1/0/3", status: "up" }, { name: "Gi1/0/9", status: "down" }],
        macs: [{ port: "Gi1/0/3", mac: MAC, vlan: 40 }],
        neighbors: { lldp: t.parseLldpNeighbors(IOS_LLDP).slice(0, 1), cdp: [{ port: "GigabitEthernet1/0/3", deviceId: "NVX-Saloon", ip: "192.0.2.21", platform: "DM-NVX-350" }] },
      },
      equipment: [{ id: "eq1", name: "Saloon TV encoder", mac: "00-10-7f-a1-00-21", serial: "S1", model: "Unknown", password: "secret" }],
      details: { [MAC]: { ips: [{ ip: "192.0.2.21", sources: ["Router"] }], vendor: "Crestron", hostname: null } },
    });
    expect(ports).toHaveLength(1);
    expect(ports[0].devices).toHaveLength(1);
    expect(ports[0].devices[0]).toMatchObject({
      name: "Saloon TV encoder", mac: MAC, ips: [{ ip: "192.0.2.21", sources: ["Router", "LLDP"] }], hostname: "NVX-Saloon",
      vendor: "Crestron", model: "DM-NVX-350", serial: "S1", vlans: [40], equipmentId: "eq1", capabilities: "Bridge",
    });
    expect(JSON.stringify(ports)).not.toContain("secret");
    expect(matchesQuery(ports[0], "192.0.2.21")).toBe(true);
    expect(matchesQuery(ports[0], "vlan 99")).toBe(false);
  });
  it("does not pin a neighbour on the wrong device when a port has several", () => {
    const [{ devices }] = buildConnectedDevices({
      snapshot: {
        macs: [{ port: "Gi1/0/1", mac: MAC }, { port: "Gi1/0/1", mac: "00:10:7F:A1:00:22" }, { port: "Gi1/0/1", mac: MAC, vlan: 5 }],
        neighbors: { cdp: [{ port: "Gi1/0/1", deviceId: "Other-Switch", ip: "192.0.2.50" }] },
      },
    });
    expect(devices.map((d) => [d.name, d.mac])).toEqual([["Other-Switch", null], [null, MAC], [null, "00:10:7F:A1:00:22"]]);
  });
});
