import { getMockAppApiBase } from "@/api/mockApiHelpers";

const base = () => `${getMockAppApiBase()}/deck-map`;
const enc = encodeURIComponent;

async function request(path, { method = "GET", body } = {}) {
  const token = localStorage.getItem("base44_access_token");
  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  const isForm = body instanceof FormData;
  if (body && !isForm) headers["Content-Type"] = "application/json";
  let res;
  try {
    res = await fetch(`${base()}${path}`, { method, headers, body: !body || isForm ? body : JSON.stringify(body) });
  } catch {
    throw new Error("Could not reach the WaveGuard server. Nothing was saved.");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || `Request failed (${res.status})`);
  return data;
}

function drawingForm({ blob, name, sourceName, width, height }) {
  const form = new FormData();
  // Text fields go first so the server has them when the file arrives.
  if (name !== undefined) form.append("name", name);
  form.append("sourceName", sourceName || "");
  form.append("width", String(width));
  form.append("height", String(height));
  form.append("file", blob, "drawing");
  return form;
}

/** Every call answers with the whole saved deck map: { deckMap }. */
export const deckMapApi = {
  load: () => request(""),
  addDrawing: (drawing) => request("/drawings", { method: "POST", body: drawingForm(drawing) }),
  replaceFile: (id, drawing) => request(`/drawings/${enc(id)}/file`, { method: "PUT", body: drawingForm({ ...drawing, name: undefined }) }),
  updateDrawing: (id, changes) => request(`/drawings/${enc(id)}`, { method: "PATCH", body: changes }),
  removeDrawing: (id) => request(`/drawings/${enc(id)}`, { method: "DELETE" }),
  placeDevice: (id, device, x, y) =>
    request(`/drawings/${enc(id)}/pins/${enc(device.id)}`, { method: "PUT", body: { x, y, name: device.name } }),
  removeDevice: (id, deviceId) => request(`/drawings/${enc(id)}/pins/${enc(deviceId)}`, { method: "DELETE" }),
  addCable: (id, cable) => request(`/drawings/${enc(id)}/cables`, { method: "POST", body: cable }),
  removeCable: (id, cableId) => request(`/drawings/${enc(id)}/cables/${enc(cableId)}`, { method: "DELETE" }),
  updateDevice: (deviceId, changes) => request(`/devices/${enc(deviceId)}`, { method: "PUT", body: changes }),
  saveType: (typeId, type) => request(`/types/${enc(typeId)}`, { method: "PUT", body: type }),
  removeType: (typeId) => request(`/types/${enc(typeId)}`, { method: "DELETE" }),
};

/** The file name changes with each new version, so browsers can keep it cached. */
export const drawingUrl = (drawing) => `${base()}/drawings/${enc(drawing.id)}/file?v=${enc(drawing.file)}`;
