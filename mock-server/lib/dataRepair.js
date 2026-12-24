/**
 * One-off clean-ups for equipment data that older imports left behind.
 * Safe to run on every start: each step does nothing once the data is clean.
 *
 *  1. Duplicate ids. Bulk spreadsheet imports built ids from Date.now(), so
 *     hundreds of rows ended up sharing an id. Anything keyed on id (topology,
 *     monitors, switch profiles, edits) then picked the wrong row. Every row
 *     after the first one with a given id gets a fresh id.
 *  2. Discovery twins. The network discovery scan added a row named after the
 *     IP ("192.168.10.1") even when the inventory already had that device
 *     ("552-Sw1C"). The unnamed twin is dropped.
 *  3. Leftover discovery rows (an IP answered but nothing in the inventory
 *     matches) move from "Unknown" to "Discovered", so they are easy to spot.
 *  4. Monitors point at the equipment row that owns their target IP.
 *  5. Switch profiles point at the row named like the switch they last polled.
 */
import crypto from "crypto";

const DISCOVERED_NOTE = /^Discovered on /i;

function isDiscoveryRow(eq) {
  const ip = String(eq?.ip || "").trim();
  return Boolean(ip) && String(eq.name || "").trim() === ip && DISCOVERED_NOTE.test(String(eq.notes || ""));
}

export function repairEquipmentData(db, { newId = () => `dev-${crypto.randomUUID()}`, switchProfiles = [] } = {}) {
  const report = { reassignedIds: 0, removedDiscoveryTwins: 0, markedDiscovered: 0, relinkedMonitors: 0, relinkedProfiles: 0 };
  if (!Array.isArray(db.equipment)) return report;

  // 1. Unique ids.
  const seen = new Set();
  for (const eq of db.equipment) {
    if (!eq.id || seen.has(eq.id)) {
      eq.id = newId();
      report.reassignedIds += 1;
    }
    seen.add(eq.id);
  }

  // 2. Drop discovery rows that duplicate a named inventory row.
  const namedIps = new Set(
    db.equipment.filter((e) => e.ip && !isDiscoveryRow(e)).map((e) => String(e.ip).trim())
  );
  const before = db.equipment.length;
  db.equipment = db.equipment.filter((e) => !(isDiscoveryRow(e) && namedIps.has(String(e.ip).trim())));
  report.removedDiscoveryTwins = before - db.equipment.length;

  // 3. Label what discovery found but the inventory does not know.
  for (const eq of db.equipment) {
    if (isDiscoveryRow(eq) && (!eq.category || eq.category === "Unknown")) {
      eq.category = "Discovered";
      report.markedDiscovered += 1;
    }
  }

  // 4. Monitors follow their target IP.
  if (Array.isArray(db.monitors)) {
    const byIp = new Map();
    for (const eq of db.equipment) {
      const ip = String(eq.ip || "").trim();
      if (ip && !byIp.has(ip)) byIp.set(ip, eq.id);
    }
    for (const m of db.monitors) {
      const owner = byIp.get(String(m.target || "").trim());
      if (owner && m.equipmentId !== owner) {
        m.equipmentId = owner;
        report.relinkedMonitors += 1;
      }
    }
  }

  // 5. Switch profiles follow the switch name they last polled.
  const byName = new Map();
  for (const eq of db.equipment) {
    const name = String(eq.name || "").trim();
    if (name) byName.set(name, byName.has(name) ? null : eq.id);
  }
  for (const profile of switchProfiles || []) {
    const sysName = String(profile?.lastPoll?.sysName || "").trim();
    const current = db.equipment.find((e) => e.id === profile.equipmentId);
    const target = sysName ? byName.get(sysName) : null;
    if (target && current?.name !== sysName) {
      profile.equipmentId = target;
      report.relinkedProfiles += 1;
    }
  }

  return report;
}
