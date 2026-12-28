import { useState } from "react";
import { ListChecks, Loader2 } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Checkbox } from "@/components/ui/checkbox";

/** Choose which devices appear on Core Network → Overview. */
export default function OverviewSwitchPicker({ devices, hiddenIds, onSave }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(() => new Set());
  const [saving, setSaving] = useState(false);

  const hidden = new Set(hiddenIds);
  const shownCount = devices.filter((d) => !hidden.has(d.equipmentId)).length;
  const draftShown = devices.filter((d) => !draft.has(d.equipmentId)).length;

  const handleOpenChange = (next) => {
    if (next) setDraft(new Set(hiddenIds));
    setOpen(next);
  };

  const toggle = (id) =>
    setDraft((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const save = async () => {
    setSaving(true);
    const known = new Set(devices.map((d) => d.equipmentId));
    const saved = await onSave([...draft].filter((id) => known.has(id)));
    setSaving(false);
    if (saved) setOpen(false);
  };

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm text-muted-foreground">
        {shownCount === devices.length
          ? `Showing all ${devices.length} devices`
          : `Showing ${shownCount} of ${devices.length} devices. Hidden ones are still polled and still raise alerts in the Alerts tab.`}
      </p>
      <Popover open={open} onOpenChange={handleOpenChange}>
        <PopoverTrigger asChild>
          <button
            type="button"
            className="flex items-center gap-2 text-sm border border-border rounded-xl px-3 py-2 hover:border-primary/40"
          >
            <ListChecks size={14} /> Choose switches
          </button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-80 max-w-[calc(100vw-2rem)] p-0">
          <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-border">
            <p className="text-sm font-semibold">Show on Overview</p>
            <div className="flex gap-3 text-xs">
              <button type="button" className="text-primary hover:underline" onClick={() => setDraft(new Set())}>
                All
              </button>
              <button
                type="button"
                className="text-primary hover:underline"
                onClick={() => setDraft(new Set(devices.map((d) => d.equipmentId)))}
              >
                None
              </button>
            </div>
          </div>
          <div className="max-h-72 overflow-y-auto p-2">
            {devices.map((d) => (
              <label
                key={d.id}
                className="flex items-center gap-3 px-2 py-2 rounded-lg hover:bg-secondary/50 cursor-pointer"
              >
                <Checkbox
                  checked={!draft.has(d.equipmentId)}
                  onCheckedChange={() => toggle(d.equipmentId)}
                />
                <span className="min-w-0">
                  <span className="block text-sm truncate">{d.displayName}</span>
                  <span className="block text-xs text-muted-foreground font-mono truncate">{d.ip || "No IP"}</span>
                </span>
              </label>
            ))}
          </div>
          <div className="flex items-center justify-between gap-2 px-4 py-3 border-t border-border">
            <span className="text-xs text-muted-foreground">
              {draftShown} of {devices.length} selected
            </span>
            <button
              type="button"
              onClick={save}
              disabled={saving}
              className="flex items-center gap-2 text-sm bg-primary text-primary-foreground rounded-lg px-4 py-1.5 disabled:opacity-50"
            >
              {saving && <Loader2 size={14} className="animate-spin" />} Save
            </button>
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}
