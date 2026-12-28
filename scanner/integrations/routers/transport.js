import https from "node:https";

const DEFAULT_TIMEOUT = 10000;

/**
 * HTTPS request to a router on the vessel LAN. Routers answer on an IP address with a
 * certificate for another name (Peplink: captive-portal.peplink.com) or a self-signed
 * one, so the certificate can't be checked. Never use this for internet hosts.
 */
export function deviceFetch(url, { method = "GET", headers = {}, body, timeout = DEFAULT_TIMEOUT } = {}) {
  return new Promise((resolve, reject) => {
    const req = https.request(url, {
      method,
      headers: { Accept: "application/json", ...headers, ...(body ? { "Content-Length": Buffer.byteLength(body) } : {}) },
      rejectUnauthorized: false,
      signal: AbortSignal.timeout(timeout),
    }, (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("error", reject);
      res.on("end", () => {
        const text = Buffer.concat(chunks).toString("utf8");
        resolve({
          ok: res.statusCode >= 200 && res.statusCode < 300,
          status: res.statusCode,
          cookies: res.headers["set-cookie"] || [],
          text: async () => text,
          json: async () => JSON.parse(text),
        });
      });
    });
    req.on("error", (err) => {
      reject(err.name === "AbortError" || err.name === "TimeoutError"
        ? Object.assign(new Error("Connection timeout"), { code: "ETIMEDOUT" })
        : err);
    });
    req.end(body);
  });
}

export async function fetchWithTimeout(url, opts = {}) {
  const { timeout = DEFAULT_TIMEOUT, ...rest } = opts;
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeout);
  try {
    const res = await fetch(url, { ...rest, signal: controller.signal });
    return res;
  } finally {
    clearTimeout(id);
  }
}

export async function fetchJson(url, opts = {}) {
  const { device = false, ...rest } = opts;
  const res = await (device ? deviceFetch : fetchWithTimeout)(url, rest);
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    // Leave the query string out: it can hold an access token.
    throw new Error(`${String(url).split("?")[0]} returned ${res.status}: ${text.slice(0, 200)}`);
  }
  const body = await res.json();
  if (body.stat === "fail") {
    throw new Error(`API error ${body.code || "?"}: ${body.message || "unknown"}`);
  }
  return body;
}

export function authHeader(token) {
  return { Authorization: `Bearer ${token}` };
}

export function cookieHeader(cookie) {
  return { Cookie: cookie };
}
