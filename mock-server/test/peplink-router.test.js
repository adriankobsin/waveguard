import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import https from "node:https";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  PeplinkRouterAdapter,
  applyLiveReadings,
  sumClientSpeeds,
} from "../../scanner/integrations/routers/peplinkRouter.js";
import { applyPollResults } from "../../src/lib/snmp/snmpSwitchProfiles.js";

const WANS = {
  1: { name: "Sat A", enable: true, statusLed: "green", type: "ethernet", ip: "10.9.0.2", priority: 1 },
  2: { name: "Shore", enable: true, statusLed: "red", type: "ethernet", priority: 2 },
  order: [1, 2],
};

let server, ip, dir;
let logins = 0;
let validSession = null;

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), "peplink-test-"));
  // Like the real router: a certificate for another name than the address it is reached on.
  execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1", "-subj", "/CN=captive-portal.example",
    "-keyout", join(dir, "k.pem"), "-out", join(dir, "c.pem")], { stdio: "ignore" });
  server = https.createServer({ key: readFileSync(join(dir, "k.pem")), cert: readFileSync(join(dir, "c.pem")) }, (req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const send = (data, headers = {}) => res.writeHead(200, headers).end(JSON.stringify(data));
      if (req.url === "/api/login") {
        logins += 1;
        if (JSON.parse(body).password !== "right") return send({ stat: "fail", code: 401, message: "Invalid login" });
        validSession = `s${logins}`;
        return send({ stat: "ok" }, { "Set-Cookie": `bauth=${validSession}; path=/` });
      }
      if (req.headers.cookie !== `bauth=${validSession}`) return send({ stat: "fail", code: 401, message: "Unauthorized" });
      if (req.url === "/api/status.wan.connection") return send({ stat: "ok", response: WANS });
      if (req.url.startsWith("/api/status.client?")) {
        return send({ stat: "ok", response: { list: [
          { speed: { download: 12000, upload: 900, unit: "kbps" } },
          { speed: { download: 500, upload: 100, unit: "kbps" } },
          { active: true },
        ] } });
      }
      return send({ stat: "fail", code: 404, message: "Not found" });
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  ip = `127.0.0.1:${server.address().port}`;
  // Only the public IP lookup uses fetch; keep the test off the internet.
  vi.stubGlobal("fetch", async () => ({ ok: true, json: async () => ({ ip: "198.51.100.7" }) }));
});

afterAll(() => {
  vi.unstubAllGlobals();
  server.close();
  rmSync(dir, { recursive: true, force: true });
});

beforeEach(() => {
  logins = 0;
});

const profile = (password) => ({ browserLogin: { username: "admin", password } });

describe("Peplink polling", () => {
  it("reads WAN links and throughput despite the certificate, and keeps one session", async () => {
    const adapter = new PeplinkRouterAdapter();
    const poll = await adapter.pollStatus(profile("right"), { ip });
    const [sat, shore] = poll.ports;
    expect(poll.source).toBe("peplink-local");
    expect(sat).toMatchObject({ name: "Sat A", status: "up", inMbps: 12.5, outMbps: 1, meta: { publicIp: "198.51.100.7", trafficKnown: true } });
    expect(shore.status).toBe("down");

    await adapter.pollStatus(profile("right"), { ip });
    expect(logins).toBe(1);

    validSession = "expired";
    await adapter.pollStatus(profile("right"), { ip });
    expect(logins).toBe(2);
  });

  it("reports a rejected login once instead of retrying it or showing sample data", async () => {
    const adapter = new PeplinkRouterAdapter();
    await expect(adapter.pollStatus(profile("wrong"), { ip })).rejects.toThrow(/Login failed/);
    await expect(adapter.pollStatus(profile("wrong"), { ip })).rejects.toThrow(/Login failed/);
    expect(logins).toBe(1);
  });

  it("asks for a login or an address when there is none", async () => {
    const adapter = new PeplinkRouterAdapter();
    await expect(adapter.pollStatus({}, { ip })).rejects.toThrow(/No Peplink login saved/);
    await expect(adapter.pollStatus(profile("right"), { ip: "" })).rejects.toThrow(/no IP address/);
  });

  it("gives only the router total when several links are up", () => {
    const wan = (name, wanPriority) => ({ name, status: "up", meta: { type: "wan", wanPriority } });
    const out = applyLiveReadings({ ports: [wan("B", 2), wan("A", 1)], routerMeta: {} }, {
      publicIp: "198.51.100.7", traffic: { downloadMbps: 5, uploadMbps: 1 },
    });
    expect(out.ports.map((p) => p.meta.publicIp)).toEqual([undefined, "198.51.100.7"]);
    expect(out.ports.some((p) => p.meta.trafficKnown)).toBe(false);
    expect(out.routerMeta.downloadMbps).toBe(5);
    expect(sumClientSpeeds({ response: { list: [{ active: true }] } })).toBeNull();
  });
});

describe("saving poll results", () => {
  it("keeps routers, logins and settings saved while the poll was running", () => {
    const now = {
      global: { overviewHiddenIds: ["x"] },
      profiles: [{ id: "sw", browserLogin: { username: "new" }, lastPoll: null }, { id: "router" }],
    };
    const next = applyPollResults(now, [
      { id: "sw", browserLogin: { username: "old" }, lastPoll: { ports: [] }, lastPollAt: "t" },
      { id: "removed", lastPollAt: "t" },
    ]);
    expect(next.global.overviewHiddenIds).toEqual(["x"]);
    expect(next.profiles.map((p) => p.id)).toEqual(["sw", "router"]);
    expect(next.profiles[0]).toMatchObject({ browserLogin: { username: "new" }, lastPollAt: "t" });
  });
});
