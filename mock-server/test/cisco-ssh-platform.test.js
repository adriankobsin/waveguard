import { describe, it, expect, afterEach } from "vitest";
import { generateKeyPairSync } from "node:crypto";
import { createRequire } from "node:module";
import { CiscoSshClient, __test as t } from "../../scanner/integrations/cisco/ciscoSshClient.js";

const require = createRequire(import.meta.url);
const { Server } = require("../../scanner/node_modules/ssh2");
const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs1", format: "pem" }, publicKeyEncoding: { type: "pkcs1", format: "pem" } });

const VERSION = "Cisco IOS XE Software, Version 17.15.05\r\nModel Number                       : C9300L-48P-4X\r\n";
const STATUS = [
  "Port         Name               Status       Vlan       Duplex  Speed Type",
  "Gi1/0/1      Test port A        connected    10         a-full a-1000 10/100/1000BaseTX",
  "Gi1/0/2                         notconnect   1            auto   auto 10/100/1000BaseTX",
].join("\r\n") + "\r\n";

const servers = [];
const clients = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** IOS-XE switch that answers after a short delay, like a busy real one. */
function fakeIosXe({ failVersion = 0 } = {}) {
  let versionCalls = 0;
  const server = new Server({ hostKeys: [privateKey] }, (conn) => {
    conn.on("error", () => {});
    conn.on("authentication", (ctx) => ctx.accept());
    conn.on("session", (accept) => {
      const session = accept();
      session.on("pty", (a) => a && a());
      session.on("shell", (acc) => {
        const st = acc();
        let buf = "";
        let queue = Promise.resolve();
        setTimeout(() => st.write("\r\nSW1#"), 50);
        st.on("data", (d) => {
          buf += d.toString();
          let i;
          while ((i = buf.indexOf("\n")) >= 0) {
            const line = buf.slice(0, i).replace(/\r$/, "");
            buf = buf.slice(i + 1);
            queue = queue.then(() => sleep(40)).then(() => {
              let out = "";
              if (line === "show version") out = ++versionCalls <= failVersion ? "" : VERSION;
              if (line === "show interfaces status") out = STATUS;
              st.write(`${line}\r\n${out}SW1#`);
            });
          }
        });
      });
    });
  });
  servers.push(server);
  return new Promise((r) => server.listen(0, "127.0.0.1", () => r(server)));
}

function client(server) {
  const c = new CiscoSshClient({ host: "127.0.0.1", port: server.address().port, username: "u", password: "pw", timeoutMs: 3000 });
  clients.push(c);
  return c;
}

afterEach(() => {
  clients.splice(0).forEach((c) => c.dispose());
  servers.splice(0).forEach((s) => s.close());
});

describe("Cisco platform detection on 'auto'", () => {
  it.each([20, 70, 100, 130])("is right when a second poll starts %i ms into session setup", async (delay) => {
    const c = client(await fakeIosXe());
    const first = c.getInterfaces();
    while (!c._shell) await sleep(2);
    await sleep(delay);
    const second = c.getInterfaces();
    for (const ports of await Promise.all([first, second])) {
      expect(ports.map((p) => p.status)).toEqual(["up", "down"]);
    }
    expect(await c.getSystem()).toMatchObject({ platform: "ios-xe", model: "C9300L-48P-4X" });
  }, 20000);

  it("does not remember a guess made from an empty 'show version'", async () => {
    const c = client(await fakeIosXe({ failVersion: 2 }));
    await c.getInterfaces();
    await c.getSystem();
    expect(await c.getSystem()).toMatchObject({ platform: "ios-xe", model: "C9300L-48P-4X" });
  }, 20000);

  it("refuses to save the config on a switch it could not identify", async () => {
    const c = client(await fakeIosXe({ failVersion: 99 }));
    await expect(c.saveConfig()).rejects.toThrow(/could not identify/);
  }, 20000);

  it("reads IOS-XE port status even when the platform is not known", () => {
    const ports = t.parseInterfaces({ status: STATUS, description: "", power: "" });
    expect(ports[0]).toMatchObject({ name: "Gi1/0/1", status: "up", vlan: 10, speedMbps: 1000 });
    expect(ports[1].status).toBe("down");
  });

  it("still reads CBS / Catalyst 1300 port status", () => {
    const status = "gi1/0/1  1G-Copper    Full    1000  Enabled  Off  Up          Disabled Off\ngi1/0/2  1G-Copper      --      --     --     --  Down           --     --";
    const ports = t.parseInterfaces({ status, description: "", power: "" });
    expect(ports.map((p) => p.status)).toEqual(["up", "down"]);
  });
});
