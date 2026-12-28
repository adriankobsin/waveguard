/** Accounts & Passwords. Lists never contain passwords; revealAccount fetches one. */
async function request(method, path, body) {
  const res = await fetch(`/api/accounts${path}`, {
    method,
    credentials: "same-origin",
    cache: "no-store",
    headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || `Request failed (${res.status})`);
  return data;
}

export const listAccounts = () => request("GET", "").then((d) => d.accounts || []);
export const createAccount = (account) => request("POST", "", account);
export const updateAccount = (id, account) => request("PUT", `/${encodeURIComponent(id)}`, account);
export const deleteAccount = (id) => request("DELETE", `/${encodeURIComponent(id)}`);
/** @param {"view"|"copy"} action - what the activity log records */
export const revealAccount = (id, action = "view") =>
  request("POST", `/${encodeURIComponent(id)}/reveal`, { action }).then((d) => d.password);
export const importAccounts = (accounts) => request("POST", "/import", { accounts });
export const saveDeviceLogin = (login) => request("POST", "/device-login", login);
export const listAccountActivity = () => request("GET", "/activity").then((d) => d.activity || []);
export const listWifiEntries = () => request("GET", "/wifi-entries").then((d) => d.entries || []);
export const moveWifiEntries = (items) => request("POST", "/wifi-entries/move", { items });
