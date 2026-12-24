import { useMemo, useState } from "react";
import { Cable, Search } from "lucide-react";
import { matchesQuery } from "@/lib/network/connectedDevices";
import { ConnectedDeviceList } from "./ConnectedDeviceCard";

function portFacts(iface) {
  if (!iface) return [];
  const speed = iface.speedMbps >= 1000 ? `${iface.speedMbps / 1000}G` : iface.speedMbps ? `${iface.speedMbps}M` : null;
  return [
    iface.status === "up" ? "Link up" : `Link ${iface.status}`,
    speed,
    iface.trunk ? "Trunk" : iface.vlan ? `VLAN ${iface.vlan}` : null,
    iface.poeWatts > 0 ? `PoE ${iface.poeWatts} W` : null,
    iface.isUplink ? "Uplink" : null,
  ].filter(Boolean);
}

/** What is plugged into each interface, with every detail WaveGuard has on it. */
export default function CiscoConnectedDevicesPanel({ ports, loading, error }) {
  const [query, setQuery] = useState("");
  const rows = useMemo(() => ports.filter((p) => matchesQuery(p, query)), [ports, query]);

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-border bg-secondary">
        <Search size={12} className="text-muted-foreground" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by name, IP, MAC, make, model, port or VLAN…"
          className="flex-1 bg-transparent text-xs text-foreground placeholder:text-muted-foreground focus:outline-none"
        />
      </div>
      {error && <p className="text-xs text-amber-400">Couldn&apos;t look up IP addresses: {error}</p>}

      {rows.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-card/40 p-8 text-center">
          <Cable size={28} className="mx-auto text-muted-foreground/40 mb-2" />
          <p className="text-sm font-semibold text-foreground">{ports.length ? "No matching devices" : "No connected devices"}</p>
          <p className="text-xs text-muted-foreground mt-1">
            {ports.length ? "Try another name, address or port." : "The switch hasn't reported any devices yet."}
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {rows.map(({ port, iface, devices }) => (
            <div key={port} className="rounded-xl border border-border bg-card p-3">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mb-2">
                <Cable size={13} className="text-sky-400" />
                <span className="text-sm font-mono font-bold text-foreground">{port}</span>
                {iface?.ifAlias && <span className="text-xs text-foreground/80">{iface.ifAlias}</span>}
                <span className="ml-auto text-xs text-muted-foreground">
                  {[...portFacts(iface), `${devices.length} device${devices.length === 1 ? "" : "s"}`].join(" · ")}
                </span>
              </div>
              <ConnectedDeviceList devices={devices} loading={loading} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
