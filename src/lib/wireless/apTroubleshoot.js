/**
 * Access point view helpers: join the WLC's AP list with the vessel inventory,
 * the ping checks and the switch port tables, and turn what is known about an
 * AP into plain troubleshooting steps.
 */

export function normMac(mac) {
  const hex = String(mac || "").toLowerCase().replace(/[^0-9a-f]/g, "");
  return hex.length === 12 ? hex.match(/../g).join(":") : "";
}

const AP_NAME = /(^|[\s_-])APX?\d*($|[\s_-])|access\s*point/i;
const AP_MODEL = /^(CW9\d|C91\d\d|AIR-|C9105|C9115|C9120|C9130|C9136)/i;

export function isInventoryAp(eq) {
  if (!eq) return false;
  return AP_NAME.test(String(eq.name || "")) || AP_MODEL.test(String(eq.model || ""));
}

/**
 * One row per access point: every AP the WLC reports, plus inventory APs the
 * WLC doesn't know about (not joined: powered off, unplugged, or can't reach it).
 */
export function mergeAccessPoints({ wlcAps = [], equipment = [], monitors = [] } = {}) {
  const monitorByIp = new Map(
    monitors.filter((m) => m.type === "ping" || !m.type).map((m) => [String(m.target || "").trim(), m])
  );
  const used = new Set();
  const invByMac = new Map();
  const invByIp = new Map();
  const invByName = new Map();
  for (const eq of equipment) {
    const mac = normMac(eq.mac);
    if (mac) invByMac.set(mac, eq);
    if (eq.ip) invByIp.set(String(eq.ip).trim(), eq);
    if (eq.name) invByName.set(String(eq.name).trim().toLowerCase(), eq);
  }

  const rows = wlcAps.map((ap) => {
    const eq =
      invByMac.get(normMac(ap.ethMac)) ||
      invByMac.get(normMac(ap.wtpMac)) ||
      (ap.ip && invByIp.get(String(ap.ip).trim())) ||
      invByName.get(String(ap.name || "").trim().toLowerCase()) ||
      null;
    if (eq) used.add(eq);
    const ip = ap.ip || eq?.ip || null;
    return {
      ...ap,
      key: ap.id || ap.wtpMac || ap.name,
      ip,
      ethMac: ap.ethMac || eq?.mac || null,
      location: eq?.location || eq?.room || "",
      equipmentId: eq?.id || null,
      source: "wlc",
      wlcState: ap.status === "online" ? "joined" : "down",
      ping: pingState(ip ? monitorByIp.get(String(ip).trim()) : null),
    };
  });

  // The inventory lists most APs twice (Device List and WLAN sheets), so skip
  // any MAC or IP already shown, and rows with neither (nothing to match or ping).
  const seenMacs = new Set(rows.flatMap((r) => [normMac(r.ethMac), normMac(r.wtpMac)]).filter(Boolean));
  const seenIps = new Set(rows.map((r) => r.ip).filter(Boolean));
  for (const eq of [...equipment].sort((a, b) => Number(Boolean(b.ip)) - Number(Boolean(a.ip)))) {
    if (used.has(eq) || !isInventoryAp(eq)) continue;
    const ip = eq.ip ? String(eq.ip).trim() : null;
    const mac = normMac(eq.mac);
    if ((!mac && !ip) || (mac && seenMacs.has(mac)) || (ip && seenIps.has(ip))) continue;
    if (mac) seenMacs.add(mac);
    if (ip) seenIps.add(ip);
    rows.push({
      key: `inv-${eq.id}`,
      id: `inv-${eq.id}`,
      name: eq.name,
      model: eq.model || null,
      ip,
      ethMac: eq.mac || null,
      wtpMac: null,
      location: eq.location || eq.room || "",
      equipmentId: eq.id,
      source: "inventory",
      // With an IP it should be on the controller; without one it may just be a
      // duplicate inventory row, so it is shown as "not seen" rather than offline.
      wlcState: !wlcAps.length ? "unknown" : ip ? "not-joined" : "not-seen",
      status: wlcAps.length && ip ? "offline" : "unknown",
      radios: [],
      ssids: [],
      ping: pingState(ip ? monitorByIp.get(ip) : null),
    });
  }

  const order = { "not-joined": 0, down: 1, joined: 2, "not-seen": 3, unknown: 4 };
  return rows.sort(
    (a, b) => (order[a.wlcState] ?? 9) - (order[b.wlcState] ?? 9) || String(a.name).localeCompare(String(b.name))
  );
}

function pingState(monitor) {
  if (!monitor) return { state: "none" };
  return {
    state: monitor.status === "up" ? "up" : monitor.status === "down" ? "down" : "pending",
    ms: monitor.lastMs ?? null,
    since: monitor.lastChange || null,
    monitorId: monitor.id,
  };
}

/** The switch port an AP is plugged into, from the MAC address tables the switches report. */
export function findSwitchPort(ap, switchProfiles = [], equipmentById = new Map()) {
  const macs = new Set([normMac(ap?.ethMac), normMac(ap?.wtpMac)].filter(Boolean));
  if (!macs.size) return null;
  for (const profile of switchProfiles) {
    for (const port of profile?.lastPoll?.ports || []) {
      if (macs.has(normMac(port.macAddr))) {
        return {
          switchName: equipmentById.get(profile.equipmentId)?.name || profile.lastPoll?.sysName || "Switch",
          port: port.name || `Port ${port.index}`,
          status: port.status,
          poeWatts: port.poeWatts ?? null,
          speedMbps: port.speedMbps || port.speed || null,
        };
      }
    }
  }
  return null;
}

/**
 * Plain-language next steps from what WaveGuard can see about one AP.
 * @param {object} ap row from mergeAccessPoints
 * @param {object|null} port result of findSwitchPort
 * @param {object|null} pingResult result of a "Ping now" test ({ alive, lossPct, avgMs })
 */
export function troubleshootAp(ap, port = null, pingResult = null) {
  const steps = [];
  const answers = pingResult ? pingResult.alive : ap?.ping?.state === "up" ? true : ap?.ping?.state === "down" ? false : null;
  const joined = ap?.wlcState === "joined";

  if (joined && answers !== false) {
    steps.push({ level: "ok", text: "Joined to the controller and answering ping. Nothing to fix." });
    const busy = (ap.radios || []).find((r) => Number(r.channelUtil) >= 70);
    if (busy) steps.push({ level: "warn", text: `The ${busy.band || "radio"} channel is ${busy.channelUtil}% busy. Clients may be slow; consider another channel or lower power on nearby APs.` });
    return steps;
  }

  if (!ap?.ip) {
    steps.push({ level: "warn", text: "No IP address is known for this AP, so WaveGuard can't ping it. Add its IP in Equipment." });
  }

  if (port) {
    if (port.status !== "up") {
      steps.push({ level: "bad", text: `${port.switchName} ${port.port} is down. Check the cable and patch lead, then whether PoE is enabled on that port.` });
    } else if (port.poeWatts != null && Number(port.poeWatts) === 0) {
      steps.push({ level: "bad", text: `${port.switchName} ${port.port} is up but delivering no PoE. The AP has no power: check PoE on the port and the switch's PoE budget.` });
    } else {
      steps.push({ level: "info", text: `Plugged into ${port.switchName} ${port.port}${port.poeWatts != null ? `, drawing ${port.poeWatts} W PoE` : ""}.` });
    }
  } else if (ap?.ethMac || ap?.wtpMac) {
    steps.push({ level: "info", text: "No switch has reported this AP's MAC address. Either it's unplugged, or its switch isn't added in Core Network → Switches yet." });
  }

  if (answers === false) {
    steps.push({ level: "bad", text: "It does not answer ping. It is off, unplugged, still booting (about 3 minutes), or on a VLAN WaveGuard can't reach." });
  }

  if (answers === true && !joined) {
    steps.push({ level: "bad", text: "It answers ping but has not joined the controller. Check it can reach the WLC (CAPWAP UDP 5246/5247), that the country code matches, and that the AP image download finished. The AP's console or `show ap join stats summary` on the WLC shows the reason." });
  }

  if (ap?.joinError) steps.push({ level: "warn", text: `The controller reports: ${ap.joinError}` });
  if (!steps.length) steps.push({ level: "info", text: "Not enough information yet. Run a ping test." });
  return steps;
}
