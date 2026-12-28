import { useState } from "react";
import { Eye, EyeOff, Pencil, Plus } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TYPE_ICONS } from "@/lib/topology/deckMapModel";
import { TypeIcon } from "./deckMapIcons";

function Row({ on, onToggle, label, count, color, icon, children }) {
  return (
    <div className={`flex items-center gap-2 px-3 py-1.5 hover:bg-muted ${on ? "" : "opacity-55"}`}>
      <button
        type="button" onClick={onToggle} role="switch" aria-checked={on} aria-label={`${label} layer`} title={on ? "Hide layer" : "Show layer"}
        className="p-1 rounded text-muted-foreground hover:text-foreground"
      >
        {on ? <Eye size={15} className="text-foreground" /> : <EyeOff size={15} />}
      </button>
      {color && (icon
        ? <span style={{ color }}><TypeIcon icon={icon} size={15} /></span>
        : <span className="w-3 h-3 rounded-sm flex-shrink-0" style={{ background: color }} />)}
      <span className="text-[13px] text-foreground flex-1 truncate">{label}</span>
      {children}
      {count !== undefined && <span className="text-xs text-muted-foreground tabular-nums min-w-[1.25rem] text-right">{count}</span>}
    </div>
  );
}

/** Layer list: switch types or systems on and off, or show one alone. */
export default function DeckMapLayers({
  layers, counts, hidden, byType, canEdit, showDrawing, showCables, cableCount,
  onToggle, onOnly, onSetAll, onToggleDrawing, onToggleCables, onEditType, onAddType,
}) {
  // Layers in use come first; the rest stay reachable below.
  const sorted = [...layers].sort((a, b) => Number(Boolean(counts[b.id])) - Number(Boolean(counts[a.id])));
  return (
    <div className="flex flex-col min-h-0 flex-1">
      <div className="flex items-center justify-between px-3 py-2 border-b border-border">
        <span className="text-xs text-muted-foreground">Count on this drawing</span>
        <span className="flex gap-3 text-xs">
          <button type="button" onClick={() => onSetAll(true)} className="text-primary hover:underline">Show all</button>
          <button type="button" onClick={() => onSetAll(false)} className="text-primary hover:underline">Hide all</button>
        </span>
      </div>
      <div className="flex-1 overflow-y-auto py-1">
        {sorted.map((layer) => (
          <Row
            key={layer.id} on={!hidden.has(layer.id)} onToggle={() => onToggle(layer.id)} label={layer.label}
            count={counts[layer.id] || 0} color={layer.color} icon={layer.icon}
          >
            {canEdit && byType && (
              <button type="button" onClick={() => onEditType(layer)} title="Edit type" aria-label={`Edit ${layer.label}`} className="p-1 text-muted-foreground hover:text-foreground">
                <Pencil size={12} />
              </button>
            )}
            <button type="button" onClick={() => onOnly(layer.id)} aria-label={`Show only ${layer.label}`} className="text-xs text-muted-foreground hover:text-primary px-1">Only</button>
          </Row>
        ))}
        {canEdit && byType && (
          <button type="button" onClick={onAddType} className="flex items-center gap-2 px-4 py-2 text-[13px] text-primary hover:underline">
            <Plus size={13} /> Add device type
          </button>
        )}
        <div className="border-t border-border mt-1 pt-1">
          <Row on={showCables} onToggle={onToggleCables} label="Cable paths" count={cableCount} />
          <Row on={showDrawing} onToggle={onToggleDrawing} label="GA drawing" />
        </div>
      </div>
    </div>
  );
}

const COLORS = ["#22d3ee", "#60a5fa", "#818cf8", "#c084fc", "#f472b6", "#fb7185", "#fb923c", "#fbbf24", "#a3e635", "#4ade80", "#2dd4bf", "#cbd5e1"];

/** Name, icon, colour and tag prefix of one device type. */
export function TypeDialog({ type, onSave, onRemove, onClose }) {
  const [form, setForm] = useState({
    label: type?.label || "", prefix: type?.prefix || "", color: type?.color || COLORS[0], icon: type?.icon || "other",
  });
  const [busy, setBusy] = useState(false);
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const run = async (fn) => {
    setBusy(true);
    if (await fn()) onClose();
    else setBusy(false);
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="bg-card border-border max-w-md">
        <DialogHeader>
          <DialogTitle>{type ? "Edit device type" : "Add device type"}</DialogTitle>
          <DialogDescription>Changes apply to every device of this type, on every drawing.</DialogDescription>
        </DialogHeader>
        <form onSubmit={(e) => { e.preventDefault(); run(() => onSave(form)); }} className="space-y-4">
          <div className="grid grid-cols-[1fr_7rem] gap-3">
            <label className="text-xs text-muted-foreground space-y-1">Name
              <Input value={form.label} maxLength={60} autoFocus onChange={(e) => set({ label: e.target.value })} placeholder="e.g. Smoke detectors" className="text-foreground" />
            </label>
            <label className="text-xs text-muted-foreground space-y-1">Tag prefix
              <Input value={form.prefix} maxLength={8} onChange={(e) => set({ prefix: e.target.value.toUpperCase() })} placeholder="SD" className="text-foreground" />
            </label>
          </div>
          <fieldset>
            <legend className="text-xs text-muted-foreground mb-1.5">Icon</legend>
            <div className="flex flex-wrap gap-1.5">
              {TYPE_ICONS.map((icon) => (
                <button key={icon} type="button" aria-label={`${icon} icon`} aria-pressed={form.icon === icon} onClick={() => set({ icon })}
                  className={`w-9 h-9 rounded-lg border flex items-center justify-center ${form.icon === icon ? "border-primary bg-primary/15" : "border-border hover:bg-muted"}`} style={{ color: form.color }}>
                  <TypeIcon icon={icon} size={17} />
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend className="text-xs text-muted-foreground mb-1.5">Colour</legend>
            <div className="flex flex-wrap gap-2 items-center">
              {COLORS.map((color) => (
                <button key={color} type="button" aria-label={`Colour ${color}`} aria-pressed={form.color === color} onClick={() => set({ color })}
                  className={`w-7 h-7 rounded-full ${form.color === color ? "ring-2 ring-offset-2 ring-offset-card ring-foreground" : ""}`} style={{ background: color }} />
              ))}
              <input type="color" value={form.color} onChange={(e) => set({ color: e.target.value })} aria-label="Other colour" className="w-9 h-7 rounded bg-transparent cursor-pointer" />
            </div>
          </fieldset>
          <div className="flex items-center gap-2 pt-1">
            {type && (
              <Button type="button" variant="ghost" disabled={busy} onClick={() => run(onRemove)} className="text-muted-foreground mr-auto">
                {type.custom ? "Delete type" : "Reset to default"}
              </Button>
            )}
            <Button type="button" variant="outline" onClick={onClose} className="ml-auto">Cancel</Button>
            <Button type="submit" disabled={busy || !form.label.trim() || !form.prefix.trim()}>Save type</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
