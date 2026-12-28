import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { generateKeyPairSync } from "node:crypto";
import { createRequire } from "node:module";
import { CiscoSshClient } from "../../scanner/integrations/cisco/ciscoSshClient.js";

const require = createRequire(import.meta.url);
const { Server } = require("../../scanner/node_modules/ssh2");
const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs1", format: "pem" }, publicKeyEncoding: { type: "pkcs1", format: "pem" } });

/**
 * mode "kbd":   only keyboard-interactive auth (common on Catalyst with AAA)
 * mode "shell": accepts "none", then asks User Name / Password inside the shell (CBS / C1300)
 */
function fakeSwitch(mode) {
  const server = new Server({ hostKeys: [privateKey] }, (client) => {
    client.on("authentication", (ctx) => {
      if (mode === "kbd") {
        if (ctx.method !== "keyboard-interactive") return ctx.reject(["keyboard-interactive"]);
        return ctx.prompt([{ prompt: "Password: ", echo: false }], (answers) => (answers[0] === "pw" ? ctx.accept() : ctx.reject()));
      }
      if (ctx.method === "none") return ctx.accept();
      return ctx.reject(["none"]);
    });
    client.on("session", (accept) => {
      const session = accept();
      session.on("pty", (a) => a && a());
      session.on("shell", (acc) => {
        const st = acc();
        let stage = mode === "shell" ? "user" : "cli";
        st.write(mode === "shell" ? "\r\nUser Name:" : "\r\nSW1#");
        let buf = "";
        st.on("data", (d) => {
          buf += d.toString();
          let i;
          while ((i = buf.indexOf("\n")) >= 0) {
            const line = buf.slice(0, i).replace(/\r$/, "");
            buf = buf.slice(i + 1);
            if (stage === "user") { stage = line === "u" ? "pass" : "bad"; st.write("\r\nPassword:"); continue; }
            if (stage === "pass" || stage === "bad") {
              if (stage === "pass" && line === "pw") { stage = "cli"; st.write("\r\nSW1#"); }
              else { stage = "user"; st.write("\r\n% Authentication failed\r\nUser Name:"); }
              continue;
            }
            const out = line === "show clock" ? "12:00:00 UTC Wed Dec 23 2026\r\n" : "";
            st.write(`${line}\r\n${out}SW1#`);
          }
        });
      });
    });
  });
  return new Promise((r) => server.listen(0, "127.0.0.1", () => r(server)));
}

describe("Cisco SSH login methods", () => {
  const servers = {};
  beforeAll(async () => { servers.kbd = await fakeSwitch("kbd"); servers.shell = await fakeSwitch("shell"); });
  afterAll(() => Object.values(servers).forEach((s) => s.close()));

  const client = (srv, password = "pw") => new CiscoSshClient({ host: "127.0.0.1", port: srv.address().port, username: "u", password, timeoutMs: 4000 });

  it("logs in to a switch that only allows keyboard-interactive", async () => {
    const c = client(servers.kbd);
    expect((await c.ping()).raw).toMatch(/12:00:00/);
    c.dispose();
  }, 20000);

  it("answers the in-shell User Name / Password prompts", async () => {
    const c = client(servers.shell);
    expect((await c.ping()).raw).toMatch(/12:00:00/);
    c.dispose();
  }, 20000);

  it("gives a plain-English error for a wrong password", async () => {
    await expect(client(servers.kbd, "nope").connect()).rejects.toThrow(/refused the username or password/);
    await expect(client(servers.shell, "nope").connect()).rejects.toThrow(/refused the username or password/);
  }, 30000);
});
