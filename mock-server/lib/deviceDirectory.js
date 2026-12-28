/**
 * Finds the IP address, maker and network name behind a MAC address, using
 * what this server, the switches and the router already know. It only reads:
 * nothing here scans the network.
 */
import os from "os";
import { normMac } from "../../src/lib/av/avFlowModel.js";

const SWITCH_WAIT_MS = 8000;

const withTimeout = (promise, ms, fallback) => {
  let timer;
  return Promise.race([
    promise.catch(() => fallback),
    new Promise((resolve) => { timer = setTimeout(() => resolve(fallback), ms); }),
  ]).finally(() => clearTimeout(timer));
};

const isUseful = (ip) => ip && ip !== "0.0.0.0" && !/^(fe80|ff|169\.254\.)/i.test(ip);

function ownAddresses() {
  return Object.values(os.networkInterfaces()).flat().filter((a) => a && !a.internal)
    .map((a) => ({ mac: a.mac, ip: a.address, hostname: os.hostname() }));
}

/**
 * @param {object} deps
 * @param {() => Array<{name: string, client: object}>} deps.getSwitches switches with a live session
 * @param {() => Promise<{neighbours: Array}>} deps.neighbours this server's ARP table
 * @param {() => Array} deps.routerClients clients from the router's last poll
 * @param {(mac: string) => string|null} deps.macVendor
 */
export function createDeviceDirectory({ getSwitches, neighbours, routerClients, macVendor, own = ownAddresses, switchWaitMs = SWITCH_WAIT_MS }) {
  return async function lookup(macs) {
    const [switchRows, server] = await Promise.all([
      Promise.all(getSwitches().map(async ({ name, client }) => ({
        name,
        rows: await withTimeout(client.getIpBindings(), switchWaitMs, []),
      }))),
      neighbours().catch(() => ({ neighbours: [] })),
    ]);

    const byMac = new Map();
    const add = ({ mac, ip, hostname }, source) => {
      const key = normMac(mac);
      if (!key) return;
      if (!byMac.has(key)) byMac.set(key, { ips: [], hostname: null });
      const entry = byMac.get(key);
      entry.hostname ||= hostname || null;
      if (!isUseful(ip)) return;
      const known = entry.ips.find((x) => x.ip === ip);
      if (!known) entry.ips.push({ ip, sources: [source] });
      else if (!known.sources.includes(source)) known.sources.push(source);
    };
    for (const a of own()) add(a, "WaveGuard server");
    for (const { name, rows } of switchRows) for (const r of rows) add(r, `Switch ${name}`);
    for (const n of server.neighbours) add({ mac: n.mac, ip: n.ip }, "WaveGuard server");
    for (const c of routerClients()) add({ mac: c.mac, ip: c.ip, hostname: c.name }, "Router");

    const out = {};
    for (const raw of macs) {
      const mac = normMac(raw);
      if (!mac) continue;
      const entry = byMac.get(mac) || { ips: [], hostname: null };
      const ips = [...entry.ips].sort((a, b) => Number(a.ip.includes(":")) - Number(b.ip.includes(":")));
      out[mac] = { ips, hostname: entry.hostname, vendor: macVendor(mac) };
    }
    return out;
  };
}
