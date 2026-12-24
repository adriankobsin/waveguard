import { useEffect, useState } from "react";
import { Server, Wifi, Globe, Activity } from "lucide-react";
import { useDashboardSummary } from "@/hooks/useDashboardSummary";
import { listCiscoSwitches } from "@/api/ciscoApi";
import { listCiscoWlcControllers } from "@/api/ciscoWlcApi";

function Tile({ icon: Icon, title, value, detail, tone = "text-foreground", onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      className="text-left rounded-2xl border border-border bg-card/60 p-4 hover:bg-secondary/30 disabled:hover:bg-card/60 transition-colors"
    >
      <p className="text-xs uppercase tracking-wide text-muted-foreground flex items-center gap-1.5">
        <Icon size={13} /> {title}
      </p>
      <p className={`text-xl font-semibold mt-1 ${tone}`}>{value}</p>
      {detail && <p className="text-xs text-muted-foreground mt-1">{detail}</p>}
    </button>
  );
}

/** Top of Core Network → Overview: switches, wireless, internet and checks in one row. */
export default function NetworkAtAGlance({ enriched = [], hiddenCount = 0, onOpenSwitches, onOpenWan }) {
  const summary = useDashboardSummary();
  const [cisco, setCisco] = useState([]);
  const [wlcs, setWlcs] = useState([]);

  useEffect(() => {
    listCiscoSwitches().then((p) => setCisco(p.switches || [])).catch(() => {});
    Promise.resolve(listCiscoWlcControllers?.())
      .then((p) => setWlcs(p?.controllers || []))
      .catch(() => {});
  }, []);

  const switches = enriched.filter((s) => s.deviceRole !== "wan_router");
  const shownIps = new Set(switches.map((s) => s.ip));
  const managed = cisco.filter((c) => shownIps.has(c.host) && !c.lastError && c.lastConnectedAt).length;
  const portsUp = switches.reduce((n, s) => n + s.ports.filter((p) => p.status === "up").length, 0);
  const portsTotal = switches.reduce((n, s) => n + s.ports.length, 0);
  const wan = summary?.wan;
  const m = summary?.monitors;

  return (
    <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-3">
      <Tile
        icon={Server}
        title="Switches"
        value={`${switches.length} switch${switches.length === 1 ? "" : "es"}`}
        detail={
          switches.length
            ? `${managed} managed over SSH · ${portsUp} of ${portsTotal} ports in use`
            : hiddenCount
              ? "None selected for this page."
              : "None added yet. Add one in Switches."
        }
        onClick={onOpenSwitches}
      />
      <Tile
        icon={Wifi}
        title="Wireless"
        value={`${wlcs.length} controller${wlcs.length === 1 ? "" : "s"}`}
        detail={wlcs.length ? wlcs.map((w) => w.label || w.host).join(", ") : "No wireless controller added yet."}
        onClick={onOpenSwitches}
      />
      <Tile
        icon={Globe}
        title="Internet"
        value={!wan ? "…" : wan.status === "down" ? "Not reachable" : wan.lastMs != null ? `${Math.round(wan.lastMs)} ms` : "Measuring"}
        tone={wan?.status === "down" ? "text-red-400" : "text-emerald-400"}
        detail={wan ? `Ping to ${wan.target} every minute. Links and routers are in WAN Management.` : ""}
        onClick={onOpenWan}
      />
      <Tile
        icon={Activity}
        title="Devices answering"
        value={m ? `${m.up} of ${m.total}` : "…"}
        tone={m?.down ? "text-amber-400" : "text-emerald-400"}
        detail={m ? `${m.down} not answering ping right now` : ""}
      />
    </div>
  );
}
