import { useMemo, useState } from "react";
import { ChevronDown, ChevronRight, Crosshair, Plus, Search, X } from "lucide-react";
import { matchesSearch } from "@/lib/topology/deckMapModel";
import { TypeIcon, statusOf } from "./deckMapIcons";

/** Searchable device list, grouped the same way as the layers. */
export default function DeckMapDevicePanel({
  devices, layers, groupOf, colorOf, drawing, placedOn, placingId, selectedId, canEdit, onPlace, onLocate, onAdd,
}) {
  const [query, setQuery] = useState("");
  const [only, setOnly] = useState("all");
  const [closed, setClosed] = useState(() => new Set());

  const here = useMemo(() => new Set((drawing?.pins || []).map((p) => p.deviceId)), [drawing]);
  const groups = useMemo(() => {
    const shown = devices.filter((d) => {
      if (only === "placed" && !here.has(d.savedId)) return false;
      if (only === "missing" && placedOn.has(d.savedId)) return false;
      return matchesSearch(d, query, d.type.label);
    });
    return layers
      .map((layer) => ({ ...layer, items: shown.filter((d) => groupOf(d) === layer.id) }))
      .filter((g) => g.items.length);
  }, [devices, layers, groupOf, query, only, here, placedOn]);

  const toggle = (id) => setClosed((prev) => {
    const next = new Set(prev);
    if (!next.delete(id)) next.add(id);
    return next;
  });

  return (
    <div className="flex flex-col min-h-0 flex-1">
      <div className="p-3 space-y-2 border-b border-border">
        <div className="relative">
          <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <input
            value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Name, tag, IP, room…" aria-label="Search devices"
            className="w-full h-9 pl-8 pr-8 rounded-lg bg-secondary border border-border text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary"
          />
          {query && (
            <button type="button" onClick={() => setQuery("")} aria-label="Clear search" className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 text-muted-foreground hover:text-foreground">
              <X size={13} />
            </button>
          )}
        </div>
        <div className="flex gap-2">
          <select
            value={only} onChange={(e) => setOnly(e.target.value)} aria-label="Which devices to list"
            className="flex-1 min-w-0 h-8 px-2 rounded-lg bg-secondary border border-border text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
          >
            <option value="all">All devices</option>
            <option value="placed">On this drawing</option>
            <option value="missing">Not on any drawing</option>
          </select>
          {canEdit && (
            <button type="button" onClick={() => onAdd("")} className="h-8 px-2.5 rounded-lg border border-primary/30 bg-primary/15 text-primary text-xs font-medium flex items-center gap-1 hover:bg-primary/25 whitespace-nowrap">
              <Plus size={13} /> Add device
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto py-1">
        {groups.map((group) => {
          const open = query || !closed.has(group.id);
          return (
            <section key={group.id}>
              <button type="button" onClick={() => toggle(group.id)} aria-expanded={Boolean(open)} className="w-full flex items-center gap-2 px-3 py-2 text-left hover:bg-muted">
                {open ? <ChevronDown size={12} className="text-muted-foreground" /> : <ChevronRight size={12} className="text-muted-foreground" />}
                <span className="text-xs font-semibold text-foreground flex-1 truncate">{group.label}</span>
                <span className="text-xs text-muted-foreground tabular-nums">{group.items.length}</span>
              </button>
              {open && group.items.map((device) => {
                const placedHere = here.has(device.savedId);
                const elsewhere = (placedOn.get(device.savedId) || []).filter((n) => n.id !== drawing?.id);
                const placing = placingId === device.savedId;
                const detail = [
                  device.tag !== device.name && device.name, device.model, device.ip || device.location,
                ].filter(Boolean).join(", ");
                const usable = placedHere || (drawing && canEdit);
                return (
                  <button
                    key={device.id} type="button" disabled={!usable}
                    onClick={() => (placedHere ? onLocate(device) : onPlace(device))}
                    title={placedHere ? "Show on the drawing" : usable ? "Place on the drawing" : undefined}
                    className={`w-full flex items-center gap-2.5 pl-4 pr-3 py-1.5 text-left border-l-2 disabled:cursor-default ${
                      placing || selectedId === device.savedId ? "bg-primary/15 border-primary" : `border-transparent ${usable ? "hover:bg-muted" : ""}`
                    }`}
                  >
                    <span className="relative flex-shrink-0" style={{ color: colorOf(device) }}>
                      <TypeIcon icon={device.type.icon} size={16} />
                      <span className="absolute -bottom-0.5 -right-1 w-2 h-2 rounded-full border border-card" style={{ background: statusOf(device).dot }} title={statusOf(device).label} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13px] leading-tight text-foreground truncate">{device.tag}</span>
                      <span className="block text-[11px] leading-tight text-muted-foreground truncate mt-0.5">
                        {elsewhere.length && !placedHere ? `On ${elsewhere.map((d) => d.name).join(", ")}` : detail || "No details recorded"}
                      </span>
                    </span>
                    {placedHere && <Crosshair size={13} className="text-emerald-400 flex-shrink-0" aria-label="On this drawing" />}
                  </button>
                );
              })}
            </section>
          );
        })}
        {!groups.length && (
          <div className="px-4 py-6 text-center">
            <p className="text-sm text-muted-foreground">{query ? `Nothing matches "${query}".` : "No devices to list."}</p>
            {canEdit && query && (
              <button type="button" onClick={() => onAdd(query)} className="mt-3 text-sm text-primary hover:underline">
                Add &quot;{query}&quot; as a new device
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
