import { useState } from "react";
import { ChevronDown } from "lucide-react";

function Row({ label, value, mono = false }) {
  if (value == null || value === "") return null;
  return (
    <div className="flex justify-between gap-4 py-1.5 border-b border-border/50 last:border-0">
      <dt className="text-xs text-muted-foreground shrink-0">{label}</dt>
      <dd className={`text-xs text-foreground text-right break-words min-w-0 ${mono ? "font-mono" : "font-medium"}`}>{value}</dd>
    </div>
  );
}

/** Everything WaveGuard knows about one device on a switch port. */
export default function ConnectedDeviceCard({ device, loading = false, defaultOpen = false }) {
  const [open, setOpen] = useState(defaultOpen);
  const d = device;
  const title = d.name || (d.vendor ? `${d.vendor} device` : "Unnamed device");
  const ipText = d.ips.length ? d.ips[0].ip : loading ? "Looking up…" : "Not known";
  const sources = [...new Set(d.ips.flatMap((x) => x.sources))].join(", ");

  return (
    <div className="rounded-lg border border-border bg-muted/30">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="w-full flex items-center gap-3 px-3 py-2.5 text-left rounded-lg hover:bg-muted/50"
      >
        <span className="flex-1 min-w-0">
          <span className={`block text-sm font-semibold truncate ${d.name ? "text-foreground" : "text-muted-foreground"}`}>{title}</span>
          <span className="mt-0.5 flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-muted-foreground">
            <span>IP <span className={d.ips.length ? "font-mono text-foreground" : ""}>{ipText}</span></span>
            <span>MAC <span className={d.mac ? "font-mono text-foreground" : ""}>{d.mac || "Not known"}</span></span>
          </span>
        </span>
        <ChevronDown size={15} className={`shrink-0 text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <dl className="px-3 pb-2 border-t border-border/60">
          <Row label={d.ips.length > 1 ? "IP addresses" : "IP address"} value={d.ips.map((x) => x.ip).join(", ") || ipText} mono={d.ips.length > 0} />
          <Row label="IP found by" value={sources} />
          <Row label="MAC address" value={d.mac || "Not known"} mono={!!d.mac} />
          <Row label="Network name" value={d.hostname} />
          <Row label="Make" value={d.vendor} />
          <Row label="Model" value={d.model} />
          <Row label="Category" value={d.category} />
          <Row label="Location" value={d.location} />
          <Row label="Serial" value={d.serial} mono />
          <Row label="Firmware" value={d.firmware} mono />
          <Row label="Equipment status" value={d.status} />
          <Row label="VLAN" value={d.vlans.join(", ")} />
          <Row label="Device's own port" value={d.remotePort} mono />
          <Row label="Capabilities" value={d.capabilities} />
          <Row label="Description" value={d.description} />
          <Row label="Software" value={d.software} />
          <Row label="Notes" value={d.notes} />
          <Row label="Equipment record" value={d.equipmentId ? "Matched" : "Not in Equipment"} />
        </dl>
      )}
    </div>
  );
}

const FIRST_SHOWN = 5;

/** Devices on one port. A port with a single device opens with its details showing. */
export function ConnectedDeviceList({ devices, loading }) {
  const [showAll, setShowAll] = useState(false);
  const shown = showAll ? devices : devices.slice(0, FIRST_SHOWN);
  return (
    <div className="space-y-2">
      {shown.map((d) => (
        <ConnectedDeviceCard key={d.key} device={d} loading={loading} defaultOpen={devices.length === 1} />
      ))}
      {devices.length > FIRST_SHOWN && (
        <button type="button" onClick={() => setShowAll((v) => !v)} className="text-xs font-semibold text-primary hover:underline">
          {showAll ? "Show fewer" : `Show all ${devices.length} devices`}
        </button>
      )}
    </div>
  );
}
