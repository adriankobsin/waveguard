import { useState, useEffect, useMemo, useCallback } from "react";
import { Search, RefreshCw, Loader2, Cpu, Check, X, AlertTriangle, CircleHelp } from "lucide-react";
import { toast } from "sonner";
import { listEquipment } from "@/api/equipmentApi";
import { listCables } from "@/api/cableApi";
import { loadLightingHouse, loadLutronConnection } from "@/api/lightingApi";
import { listSignalLinks, saveControlLinks, deleteSignalLink } from "@/api/topologyApi";
import { EQUIPMENT_CHANGED_EVENT } from "@/lib/discoveryRegistration";
import { useAuth } from "@/lib/AuthContext";
import { isTechnician } from "@/lib/permissions";
import { buildControlPath, groupByKind, matchesQuery, CONTROL_SYSTEMS } from "@/lib/topology/controlPathModel";

const STATUS = {
  online: { dot: "bg-emerald-500", label: "Online" },
  warning: { dot: "bg-amber-500", label: "Warning" },
  offline: { dot: "bg-red-500", label: "Offline" },
  unknown: { dot: "bg-slate-500", label: "Not monitored" },
};

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function StatusDot({ status }) {
  const s = STATUS[status] || STATUS.unknown;
  return <span title={s.label} className={`inline-block w-2 h-2 rounded-full flex-shrink-0 ${s.dot}`} />;
}

function DeviceTile({ device, color, selected, onSelect }) {
  const confirmed = device.state === "confirmed";
  const detail = device.ip || device.port?.port || device.location || device.model;
  return (
    <button
      type="button"
      onClick={() => onSelect(device.id)}
      title={device.name}
      className={`flex flex-col justify-start text-left rounded-lg border px-2.5 py-2 min-w-0 bg-secondary/60 hover:bg-secondary transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
        confirmed ? "border-solid" : "border-dashed"
      } ${selected ? "ring-2 ring-primary" : ""}`}
      style={{ borderColor: device.state === "none" ? undefined : `${color}${confirmed ? "b3" : "66"}` }}
    >
      <span className="flex items-start gap-2 w-full">
        <span className="mt-1.5 flex"><StatusDot status={device.status} /></span>
        <span className="text-[13px] leading-snug font-medium text-foreground break-words min-w-0 flex-1">{device.name}</span>
        {confirmed && <Check size={13} className="text-emerald-400 flex-shrink-0 mt-0.5" aria-label="Confirmed" />}
      </span>
      <span className="block w-full text-xs text-muted-foreground truncate pl-4 mt-0.5">{detail || "No details recorded"}</span>
    </button>
  );
}

/** Device groups hanging off a trunk line. Solid = confirmed, dashed = likely. */
function DeviceGroups({ devices, color, selectedId, onSelect, trunk }) {
  const groups = groupByKind(devices);
  return (
    <div className="min-w-0">
      {groups.map((g, i) => {
        const line = g.items.every((d) => d.state === "confirmed") ? "solid" : "dashed";
        const last = i === groups.length - 1;
        return (
          <div key={g.kind} className={`relative ${trunk ? "lg:pl-10" : ""} ${last ? "" : "pb-4"}`}>
            {trunk && (
              <span aria-hidden="true" className="hidden lg:block">
                <span className="absolute left-0 w-0 border-l-2" style={{ top: i === 0 ? 10 : 0, bottom: last ? "auto" : 0, height: last ? (i === 0 ? 0 : 10) : "auto", borderColor: color, borderLeftStyle: line }} />
                <span className="absolute left-0 w-8 border-t-2" style={{ top: 10, borderColor: color, borderTopStyle: line }} />
              </span>
            )}
            <h4 className="text-sm font-semibold text-foreground leading-5 mb-2">
              {g.kind} <span className="font-normal text-muted-foreground">{g.items.length}</span>
            </h4>
            <div className="grid gap-2 grid-cols-[repeat(auto-fill,minmax(190px,1fr))]">
              {g.items.map((d) => (
                <DeviceTile key={d.id} device={d} color={color} selected={selectedId === d.id} onSelect={onSelect} />
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function ProcessorLane({ processor: p, visible, selectedId, onSelect, onConfirm, canEdit, busy }) {
  const system = CONTROL_SYSTEMS[p.system];
  const likely = p.devices.filter((d) => d.state === "likely");
  return (
    <section className="rounded-xl border border-border bg-card p-4 grid gap-4 lg:gap-0 lg:grid-cols-[270px_minmax(0,1fr)]">
      <div className="self-start lg:sticky lg:top-4">
        <button
          type="button"
          onClick={() => onSelect(p.id)}
          className={`w-full text-left rounded-xl border-2 bg-secondary/70 hover:bg-secondary p-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${selectedId === p.id ? "ring-2 ring-primary" : ""}`}
          style={{ borderColor: system.color }}
        >
          <span className="flex items-center gap-2 text-xs font-semibold text-foreground">
            <Cpu size={14} style={{ color: system.color }} /> {system.label}
          </span>
          <span className="block text-[15px] font-semibold text-foreground mt-1 break-words">{p.name}</span>
          <span className="flex items-center gap-2 text-xs text-muted-foreground mt-1.5"><StatusDot status={p.status} />{STATUS[p.status].label}</span>
          <span className="block text-xs text-muted-foreground mt-1.5">{p.location || "Location not recorded"}</span>
          <span className="block text-xs text-muted-foreground mt-0.5">{p.ip ? <span className="font-mono">{p.ip}</span> : "IP address not recorded"}</span>
          {p.port && <span className="block text-xs text-muted-foreground mt-0.5">{p.port.port}{p.port.vlan && ` · VLAN ${p.port.vlan}`}</span>}
          <span className="block text-sm text-foreground mt-2">{plural(p.devices.length, "device")}</span>
        </button>
        {p.maybeSameAs && (
          <p className="flex gap-2 text-xs text-amber-400 mt-2"><AlertTriangle size={13} className="flex-shrink-0 mt-0.5" />May be the same unit as {p.maybeSameAs}.</p>
        )}
        {canEdit && likely.length > 0 && (
          <button
            type="button"
            disabled={busy}
            onClick={() => onConfirm(p, likely)}
            className="mt-2 w-full px-3 py-2 rounded-lg border border-border text-xs text-foreground hover:bg-secondary flex items-center justify-center gap-2 disabled:opacity-60"
          >
            <Check size={13} /> Confirm {plural(likely.length, "likely link")}
          </button>
        )}
      </div>
      <div className="min-w-0 lg:flex">
        <span aria-hidden="true" className="hidden lg:block w-8 flex-shrink-0 border-t-2 mt-[10px] h-0" style={{ borderColor: visible.length ? system.color : "hsl(var(--border))", borderTopStyle: likely.length || !visible.length ? "dashed" : "solid" }} />
        <div className="flex-1 min-w-0">
          {visible.length ? (
            <DeviceGroups devices={visible} color={system.color} selectedId={selectedId} onSelect={onSelect} trunk />
          ) : (
            <p className="text-sm text-muted-foreground lg:pl-3 leading-5">
              {p.devices.length ? "No devices match the search." : "No devices recorded for this processor."}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}

function Row({ label, value, mono }) {
  return (
    <div className="flex justify-between gap-3 text-sm">
      <dt className="text-muted-foreground flex-shrink-0">{label}</dt>
      <dd className={`text-foreground text-right break-all ${mono ? "font-mono text-[13px]" : ""}`}>{value || "Not recorded"}</dd>
    </div>
  );
}

function DetailPanel({ node, processors, isProcessor, onClose, onAssign, canEdit, busy }) {
  const value = node.state === "confirmed" ? node.processorId : node.state === "excluded" ? "none" : "auto";
  const likely = node.state === "likely" ? processors.find((p) => p.id === node.processorId) : null;
  return (
    <aside className="absolute inset-y-0 right-0 z-20 w-full sm:w-80 lg:static lg:flex-shrink-0 border-l border-border bg-card p-4 overflow-y-auto">
      <div className="flex items-start gap-2">
        <h3 className="text-base font-semibold text-foreground flex-1 break-words">{node.name}</h3>
        <button type="button" onClick={onClose} aria-label="Close details" className="p-1 rounded text-muted-foreground hover:text-foreground"><X size={16} /></button>
      </div>
      <dl className="mt-4 space-y-2">
        <Row label="Status" value={STATUS[node.status].label} />
        <Row label="Model" value={node.model} />
        <Row label="IP address" value={node.ip} mono />
        <Row label="MAC" value={node.mac} mono />
        <Row label="Serial" value={node.serial} mono />
        <Row label="Location" value={node.location} />
        <Row label="Switch port" value={node.port?.port} />
        <Row label="VLAN" value={node.port?.vlan} />
        {isProcessor && <Row label="Devices" value={String(node.devices.length)} />}
      </dl>
      {isProcessor && node.connected && <p className="text-sm text-muted-foreground mt-4">WaveGuard&apos;s lighting page is set up to use this processor.</p>}
      {!isProcessor && (
        <div className="mt-5 border-t border-border pt-4">
          <label htmlFor="controlled-by" className="text-sm font-medium text-foreground">Controlled by</label>
          <select
            id="controlled-by"
            value={value}
            disabled={!canEdit || busy}
            onChange={(e) => onAssign(node, e.target.value)}
            className="mt-2 w-full rounded-lg border border-border bg-secondary text-sm text-foreground px-3 py-2 disabled:opacity-60"
          >
            <option value="auto">{likely ? `Not confirmed (likely ${likely.name})` : "Not recorded"}</option>
            {processors.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            <option value="none">Not controlled by a processor</option>
          </select>
          {node.state === "confirmed" && <p className="text-sm text-emerald-400 mt-2">Confirmed.</p>}
          {node.reason && <p className="text-sm text-muted-foreground mt-2">{node.reason}.</p>}
          {likely && canEdit && (
            <button type="button" disabled={busy} onClick={() => onAssign(node, likely.id)} className="mt-3 w-full px-3 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-semibold disabled:opacity-60">
              Confirm {likely.name}
            </button>
          )}
          {!canEdit && <p className="text-xs text-muted-foreground mt-2">Technicians and administrators can change this.</p>}
        </div>
      )}
    </aside>
  );
}

export default function ControlPathTab() {
  const { user } = useAuth();
  const canEdit = isTechnician(user);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");
  const [system, setSystem] = useState(null);
  const [selectedId, setSelectedId] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [equipment, links, cables, house, lutron] = await Promise.all([
        listEquipment(),
        listSignalLinks({ kind: "control" }),
        listCables().catch(() => []),
        loadLightingHouse().catch(() => null),
        loadLutronConnection().catch(() => null),
      ]);
      setData({ equipment, links, cables, house, lutronHost: lutron?.enabled ? lutron.host : "" });
      setError(null);
    } catch (e) {
      setError(e.message || "Could not load the equipment list");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    window.addEventListener(EQUIPMENT_CHANGED_EVENT, load);
    return () => window.removeEventListener(EQUIPMENT_CHANGED_EVENT, load);
  }, [load]);

  const model = useMemo(() => (data ? buildControlPath(data) : null), [data]);

  const refreshLinks = async () => {
    const links = await listSignalLinks({ kind: "control" });
    setData((prev) => ({ ...prev, links }));
  };

  const save = async (work, done) => {
    setBusy(true);
    try {
      await work();
      await refreshLinks();
      toast.success(done);
    } catch (e) {
      toast.error(e.message || "Could not save the link");
    } finally {
      setBusy(false);
    }
  };

  const confirmAll = (p, devices) => {
    if (!window.confirm(`Confirm that ${p.name} controls ${plural(devices.length, "device")}? You can change any of them later.`)) return;
    save(
      () => saveControlLinks(devices.map((d) => ({ sourceEquipmentId: p.id, targetEquipmentId: d.id }))),
      `${plural(devices.length, "link")} confirmed for ${p.name}`
    );
  };

  const assign = (d, choice) => {
    if (choice === "auto") {
      if (d.linkId) save(() => deleteSignalLink(d.linkId), `Saved link removed for ${d.name}`);
      return;
    }
    const row = choice === "none"
      ? { sourceEquipmentId: "", targetEquipmentId: d.id, noProcessor: true }
      : { sourceEquipmentId: choice, targetEquipmentId: d.id };
    save(() => saveControlLinks([row]), `Saved for ${d.name}`);
  };

  if (!model) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-3 text-muted-foreground">
        {error ? (
          <>
            <p className="text-sm text-red-400">{error}</p>
            <button type="button" onClick={load} className="px-3 py-2 rounded-lg border border-border text-sm text-foreground">Try again</button>
          </>
        ) : (
          <span className="flex items-center gap-2 text-sm"><Loader2 className="animate-spin" size={18} /> Loading control processors…</span>
        )}
      </div>
    );
  }

  const excluded = model.excluded.map((d) => ({ ...d, state: "excluded" }));
  const searching = Boolean(search.trim());
  const lanes = model.processors
    .filter((p) => !system || p.system === system)
    .map((p) => ({ p, visible: matchesQuery(p, search) ? p.devices : p.devices.filter((d) => matchesQuery(d, search)) }))
    .filter(({ p, visible }) => !searching || visible.length || matchesQuery(p, search));
  const loose = system ? [] : model.unassigned.filter((d) => matchesQuery(d, search));
  const looseExcluded = system ? [] : excluded.filter((d) => matchesQuery(d, search));
  const systems = [...new Set(model.processors.map((p) => p.system))];

  const selectedProcessor = model.processors.find((p) => p.id === selectedId);
  const selected = selectedProcessor ||
    [...model.processors.flatMap((p) => p.devices), ...model.unassigned, ...excluded].find((d) => d.id === selectedId);
  const { stats } = model;

  return (
    <div className="relative flex h-full bg-background">
      <div className="flex-1 min-w-0 overflow-y-auto p-4 space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 bg-secondary border border-border rounded-lg px-3 py-2 w-full sm:w-72">
            <Search size={14} className="text-muted-foreground flex-shrink-0" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Search processors and devices"
              placeholder="Search name, room, IP or port"
              className="bg-transparent text-sm text-foreground w-full focus:outline-none"
            />
          </label>
          {[null, ...systems].map((s) => (
            <button
              key={s || "all"}
              type="button"
              aria-pressed={system === s}
              onClick={() => setSystem(s)}
              className={`px-3 py-2 rounded-lg text-sm border flex items-center gap-2 ${system === s ? "border-primary/50 bg-primary/10 text-primary" : "border-border text-muted-foreground hover:text-foreground"}`}
            >
              {s && <span className="w-2 h-2 rounded-full" style={{ background: CONTROL_SYSTEMS[s].color }} />}
              {s ? CONTROL_SYSTEMS[s].label : "All"}
            </button>
          ))}
          <button type="button" onClick={load} disabled={loading} className="px-3 py-2 rounded-lg border border-border text-sm text-muted-foreground hover:text-foreground flex items-center gap-2 sm:ml-auto disabled:opacity-60">
            <RefreshCw size={13} className={loading ? "animate-spin" : ""} /> Refresh
          </button>
        </div>

        {error && <p className="text-sm text-red-400">{error}. Showing the last list that loaded.</p>}

        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-muted-foreground">
          <span className="text-foreground font-medium">{plural(stats.processors, "control processor")}</span>
          <span className="flex items-center gap-2"><span className="w-6 border-t-2 border-solid border-foreground/70" />{stats.confirmed} confirmed</span>
          <span className="flex items-center gap-2"><span className="w-6 border-t-2 border-dashed border-foreground/70" />{stats.likely} likely, not confirmed</span>
          <span className="flex items-center gap-2"><CircleHelp size={14} />{stats.unassigned} with no processor recorded</span>
        </div>

        {model.processors.length === 0 && (
          <p className="text-sm text-muted-foreground rounded-xl border border-border bg-card p-6">
            No control processors in the equipment list yet. Add one under Equipment with its make and the word Processor in the model.
          </p>
        )}

        {lanes.map(({ p, visible }) => (
          <ProcessorLane key={p.id} processor={p} visible={visible} selectedId={selectedId} onSelect={setSelectedId} onConfirm={confirmAll} canEdit={canEdit} busy={busy} />
        ))}

        {loose.length > 0 && (
          <section className="rounded-xl border border-border bg-card p-4">
            <h3 className="text-[15px] font-semibold text-foreground">No processor recorded</h3>
            <p className="text-sm text-muted-foreground mt-1 mb-4">Select a device to choose what controls it.</p>
            <DeviceGroups devices={loose} color="#94a3b8" selectedId={selectedId} onSelect={setSelectedId} />
          </section>
        )}

        {looseExcluded.length > 0 && (
          <section className="rounded-xl border border-border bg-card p-4">
            <h3 className="text-[15px] font-semibold text-foreground mb-4">Not controlled by a processor</h3>
            <DeviceGroups devices={looseExcluded} color="#94a3b8" selectedId={selectedId} onSelect={setSelectedId} />
          </section>
        )}

        {searching && !lanes.length && !loose.length && !looseExcluded.length && (
          <p className="text-sm text-muted-foreground py-8 text-center">Nothing matches “{search.trim()}”.</p>
        )}
      </div>

      {selected && (
        <DetailPanel
          node={selected}
          isProcessor={Boolean(selectedProcessor)}
          processors={model.processors}
          onClose={() => setSelectedId(null)}
          onAssign={assign}
          canEdit={canEdit}
          busy={busy}
        />
      )}
    </div>
  );
}
