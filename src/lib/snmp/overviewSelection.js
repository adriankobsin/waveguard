/**
 * Which devices appear on Core Network → Overview. The hidden ones are stored
 * (by equipment id), so a newly added switch shows up without extra steps.
 */

export function normalizeHiddenIds(raw) {
  if (!Array.isArray(raw)) return [];
  return [...new Set(raw.filter((id) => typeof id === "string" && id))];
}

export function filterForOverview(devices, hiddenIds) {
  const hidden = new Set(normalizeHiddenIds(hiddenIds));
  return (devices || []).filter((d) => !hidden.has(d.equipmentId));
}
