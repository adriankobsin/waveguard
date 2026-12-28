import { useCallback, useEffect, useMemo, useState } from "react";
import { Plus, Trash2, Wifi, KeyRound, Activity, Settings2, Server } from "lucide-react";
import { toast } from "sonner";
import CiscoSwitchWorkspace from "@/components/cisco/CiscoSwitchWorkspace";
import CiscoConnectionModal from "@/components/cisco/CiscoConnectionModal";
import CiscoWirelessPage from "@/pages/CiscoWirelessPage";
import { addCiscoSwitch, listCiscoSwitches, removeCiscoSwitch, saveCiscoSwitch } from "@/api/ciscoApi";
import { syncNetworkDevices } from "@/api/snmpSwitchApi";
import { NETWORK_CISCO_SWITCHES_CHANGED_EVENT } from "@/lib/network/ciscoSwitchSettings";

const HEALTH_BORDER = {
  healthy: "border-l-emerald-500",
  warning: "border-l-amber-500",
  critical: "border-l-red-500",
  disabled: "border-l-slate-600",
  unknown: "border-l-slate-500",
};

const WIRELESS_ID = "__wireless__";

/**
 * One place for every switch and wireless controller: ports and traffic from
 * the Core Network poll, and SSH management (port control, PoE, VLANs, config)
 * for switches with a saved login. Adding a switch here also adds it to the
 * inventory, monitoring and the dashboard.
 */
export default function SwitchesAndWirelessTab({
  enriched,
  equipment,
  selectedId,
  onSelect,
  onRemoveFromFleet,
  onChanged,
  renderFleetWorkspace,
}) {
  const [ciscoSwitches, setCiscoSwitches] = useState([]);
  const [view, setView] = useState("ports");
  const [modal, setModal] = useState({ open: false, record: null });

  const refreshCisco = useCallback(async () => {
    const payload = await listCiscoSwitches().catch(() => ({ switches: [] }));
    setCiscoSwitches(payload.switches || []);
  }, []);

  useEffect(() => {
    refreshCisco();
    const onChange = (e) => (e?.detail?.switches ? setCiscoSwitches(e.detail.switches) : refreshCisco());
    window.addEventListener(NETWORK_CISCO_SWITCHES_CHANGED_EVENT, onChange);
    return () => window.removeEventListener(NETWORK_CISCO_SWITCHES_CHANGED_EVENT, onChange);
  }, [refreshCisco]);

  const ciscoByIp = useMemo(() => new Map(ciscoSwitches.map((c) => [String(c.host).trim(), c])), [ciscoSwitches]);
  const fleetIps = useMemo(() => new Set(enriched.map((sw) => String(sw.ip || "").trim())), [enriched]);

  // Switches saved with a login but not yet in the fleet list (sync runs every 30 s).
  const pending = ciscoSwitches.filter((c) => !fleetIps.has(String(c.host).trim()));
  const items = [
    ...enriched.map((sw) => ({ kind: "fleet", id: sw.id, sw, cisco: ciscoByIp.get(String(sw.ip || "").trim()) || null })),
    ...pending.map((c) => ({ kind: "cisco", id: `cisco-${c.id}`, sw: null, cisco: c })),
  ];
  const selected = selectedId === WIRELESS_ID ? null : items.find((i) => i.id === selectedId) || items[0] || null;

  async function handleSave(draft) {
    const existing = ciscoSwitches.find((s) => s.id === draft.id);
    const next = existing ? await saveCiscoSwitch(draft) : await addCiscoSwitch(draft);
    setCiscoSwitches(next.switches || []);
    await syncNetworkDevices();
    onChanged?.();
    toast.success(`${draft.label || draft.host} saved. It now shows here, in the inventory and on the dashboard.`);
    return next;
  }

  async function handleDelete(record) {
    if (!record?.id) return;
    const next = await removeCiscoSwitch(record.id);
    setCiscoSwitches(next.switches || []);
    onChanged?.();
  }

  return (
    <div className="grid lg:grid-cols-[270px_1fr] gap-5">
      <aside className="space-y-2">
        <div className="flex items-center justify-between px-1">
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Switches ({items.length})</p>
          <button
            type="button"
            onClick={() => setModal({ open: true, record: null })}
            className="inline-flex items-center gap-1 text-xs font-semibold text-sky-400 hover:text-sky-300"
          >
            <Plus size={12} /> Add switch
          </button>
        </div>
        {items.length === 0 && (
          <p className="text-xs text-muted-foreground px-1">
            No switches yet. Add one with its IP address and SSH login.
          </p>
        )}
        {items.map((item) => {
          const sw = item.sw;
          const name = sw?.displayName || item.cisco?.label || item.cisco?.system?.hostname || item.cisco?.host;
          const ip = sw?.ip || item.cisco?.host;
          const up = sw ? sw.ports.filter((p) => p.status === "up").length : 0;
          const isSelected = selected?.id === item.id && selectedId !== WIRELESS_ID;
          return (
            <div
              key={item.id}
              className={`relative rounded-xl border border-border border-l-4 transition-all ${
                HEALTH_BORDER[sw?.health?.status] || HEALTH_BORDER.unknown
              } ${isSelected ? "bg-primary/10 ring-1 ring-primary/30" : "bg-card/40 hover:bg-secondary/30"}`}
            >
              <div
                role="button"
                tabIndex={0}
                onClick={() => onSelect(item.id)}
                onKeyDown={(e) => e.key === "Enter" && onSelect(item.id)}
                className="w-full text-left p-3 cursor-pointer pr-10"
              >
                <div className="flex items-center gap-2">
                  <p className="font-medium text-sm truncate flex-1">{name}</p>
                  {sw?.deviceRole === "wan_router" && (
                    <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-primary/15 text-primary border border-primary/25 shrink-0">WAN</span>
                  )}
                </div>
                <p className="text-xs font-mono text-muted-foreground">{ip || "No IP"}</p>
                <p className="text-xs text-muted-foreground mt-1 flex items-center gap-1.5">
                  {item.cisco ? (
                    <span className={item.cisco.lastError ? "text-amber-400" : "text-emerald-400"}>
                      {item.cisco.lastError ? "SSH login failing" : "Managed over SSH"}
                    </span>
                  ) : (
                    <span className="text-amber-400">No SSH login</span>
                  )}
                  <span>· {sw?.ports?.length ? `${up}/${sw.ports.length} ports up` : "not polled yet"}</span>
                </p>
              </div>
              {sw && (
                <button
                  type="button"
                  title="Remove from Core Network"
                  onClick={(e) => {
                    e.stopPropagation();
                    onRemoveFromFleet(sw.id);
                  }}
                  className="absolute top-2 right-2 p-1.5 rounded-lg text-muted-foreground hover:text-red-400 hover:bg-red-500/10"
                >
                  <Trash2 size={14} />
                </button>
              )}
            </div>
          );
        })}

        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide px-1 pt-3">Wireless</p>
        <div
          role="button"
          tabIndex={0}
          onClick={() => onSelect(WIRELESS_ID)}
          onKeyDown={(e) => e.key === "Enter" && onSelect(WIRELESS_ID)}
          className={`rounded-xl border border-border border-l-4 border-l-sky-500 p-3 cursor-pointer ${
            selectedId === WIRELESS_ID ? "bg-primary/10 ring-1 ring-primary/30" : "bg-card/40 hover:bg-secondary/30"
          }`}
        >
          <p className="font-medium text-sm flex items-center gap-2">
            <Wifi size={14} className="text-sky-400" /> Wireless controllers
          </p>
          <p className="text-xs text-muted-foreground mt-1">Access points and clients from the WLC</p>
        </div>
      </aside>

      <section className="min-w-0">
        {selectedId === WIRELESS_ID ? (
          <div className="rounded-2xl border border-border overflow-hidden min-h-[calc(100vh-16rem)]">
            <CiscoWirelessPage embedded />
          </div>
        ) : !selected ? (
          <div className="glass rounded-2xl p-12 text-center border border-border">
            <Server size={40} className="mx-auto text-muted-foreground mb-3 opacity-60" />
            <p className="text-sm text-muted-foreground">Add a switch to start monitoring its ports and traffic.</p>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-lg border border-border bg-secondary/40 p-0.5">
                <button
                  type="button"
                  onClick={() => setView("ports")}
                  disabled={!selected.sw}
                  className={`px-3 py-1.5 text-xs rounded-md inline-flex items-center gap-1.5 ${view === "ports" && selected.sw ? "bg-card text-foreground shadow" : "text-muted-foreground"}`}
                >
                  <Activity size={12} /> Ports &amp; traffic
                </button>
                <button
                  type="button"
                  onClick={() => setView("manage")}
                  className={`px-3 py-1.5 text-xs rounded-md inline-flex items-center gap-1.5 ${view === "manage" || !selected.sw ? "bg-card text-foreground shadow" : "text-muted-foreground"}`}
                >
                  <Settings2 size={12} /> Manage (SSH)
                </button>
              </div>
              <button
                type="button"
                onClick={() =>
                  setModal({ open: true, record: selected.cisco || { host: selected.sw?.ip || "", label: selected.sw?.displayName || "" } })
                }
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-border text-xs text-muted-foreground hover:text-foreground"
              >
                <KeyRound size={12} /> {selected.cisco ? "SSH login" : "Add SSH login"}
              </button>
            </div>

            {view === "ports" && selected.sw ? (
              renderFleetWorkspace(selected.sw)
            ) : selected.cisco ? (
              <div className="rounded-2xl border border-border overflow-hidden min-h-[60vh] flex">
                <CiscoSwitchWorkspace switchRecord={selected.cisco} equipment={equipment} />
              </div>
            ) : (
              <div className="glass rounded-2xl p-10 text-center border border-border">
                <KeyRound size={32} className="mx-auto text-amber-400 mb-3" />
                <p className="text-sm text-foreground font-medium">No SSH login saved for this switch</p>
                <p className="text-xs text-muted-foreground mt-1 max-w-md mx-auto">
                  With a login, WaveGuard reads port status, traffic, PoE and connected devices, and you can turn ports
                  on and off, change VLANs and save the config from here.
                </p>
                <button
                  type="button"
                  onClick={() => setModal({ open: true, record: { host: selected.sw?.ip || "", label: selected.sw?.displayName || "" } })}
                  className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-primary text-primary-foreground text-sm font-medium"
                >
                  <KeyRound size={14} /> Add SSH login
                </button>
              </div>
            )}
          </div>
        )}
      </section>

      <CiscoConnectionModal
        open={modal.open}
        switchRecord={modal.record}
        onClose={() => setModal({ open: false, record: null })}
        onSave={handleSave}
        onDelete={handleDelete}
      />
    </div>
  );
}
