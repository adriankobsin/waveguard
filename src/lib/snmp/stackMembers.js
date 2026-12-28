/**
 * Split a Cisco switch's ports into stack members. Interface names carry the
 * member number: Gi2/0/14 is member 2, access port 14; Te2/1/1 is member 2's
 * uplink module. Port-channels, VLANs and other logical interfaces are left out.
 */
const PHYSICAL = /^(Gi|Te|Tw|Fo|Hu|Fa|Mg)[a-zA-Z]*(\d+)\/(\d+)\/(\d+)$/;

export function parseMemberPort(name) {
  const m = PHYSICAL.exec(String(name || "").trim());
  if (!m) return null;
  return { member: Number(m[2]), module: Number(m[3]), port: Number(m[4]), kind: m[1] };
}

export function splitStackMembers(ports = []) {
  const members = new Map();
  for (const p of ports) {
    const pos = parseMemberPort(p.name);
    if (!pos || pos.kind === "Mg") continue;
    const row = members.get(pos.member) || { member: pos.member, access: [], uplinks: [] };
    const copy = { ...p, index: pos.port, _original: p, isUplink: pos.module > 0 || p.isUplink };
    (pos.module > 0 ? row.uplinks : row.access).push(copy);
    members.set(pos.member, row);
  }
  return [...members.values()]
    .sort((a, b) => a.member - b.member)
    .map((m) => {
      m.access.sort((a, b) => a.index - b.index);
      m.uplinks.sort((a, b) => a.index - b.index);
      const all = [...m.access, ...m.uplinks];
      return {
        ...m,
        ports: all,
        up: all.filter((p) => p.status === "up").length,
        total: all.length,
        poeWatts: Math.round(all.reduce((s, p) => s + (Number(p.poeWatts) > 0 ? Number(p.poeWatts) : 0), 0) * 10) / 10,
        inMbps: Math.round(all.reduce((s, p) => s + (Number(p.inMbps) || 0), 0) * 10) / 10,
        outMbps: Math.round(all.reduce((s, p) => s + (Number(p.outMbps) || 0), 0) * 10) / 10,
      };
    });
}
