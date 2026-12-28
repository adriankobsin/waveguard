import { useEffect, useState } from "react";
import { Cable, Move, Pencil, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SYSTEMS } from "@/lib/topology/deckMapModel";
import { TypeIcon, statusOf } from "./deckMapIcons";
import { selectClass } from "./DeckMapDeviceDialog";

/** Details of the device picked on the drawing, with its tag, type and system. */
export default function DevicePinDrawer({ device, types, color, canEdit, onSave, onMove, onCable, onEditDetails, onRemove, onClose }) {
  const [tag, setTag] = useState(device.tag);
  useEffect(() => setTag(device.tag), [device.id, device.tag]);

  const status = statusOf(device);
  const rows = [
    ["Name", device.name], ["Model", [device.make, device.model].filter(Boolean).join(" ")], ["IP address", device.ip],
    ["MAC", device.mac], ["Location", device.location], ["Serial", device.serial],
  ].filter(([, value]) => value);
  const saveTag = (e) => {
    e.preventDefault();
    // Typing the name back in, or clearing the tag, returns it to the name.
    onSave({ tag: tag.trim() === device.name ? "" : tag.trim() });
  };
  const label = "text-xs text-muted-foreground space-y-1 block";

  return (
    <aside className="absolute inset-y-0 right-0 z-40 w-full max-w-xs md:static md:w-72 flex-shrink-0 border-l border-border bg-card flex flex-col" aria-label={`Details for ${device.tag}`}>
      <div className="flex items-start gap-3 px-4 py-3 border-b border-border">
        <span className="w-9 h-9 rounded-lg border-2 flex items-center justify-center flex-shrink-0 bg-slate-900" style={{ borderColor: color, color }}>
          <TypeIcon icon={device.type.icon} size={18} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-foreground break-words">{device.tag}</p>
          <p className="text-xs text-muted-foreground flex items-center gap-1.5 mt-0.5">
            <span className="w-2 h-2 rounded-full" style={{ background: status.dot }} />{status.label}
          </p>
        </div>
        <button type="button" onClick={onClose} aria-label="Close details" className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted"><X size={15} /></button>
      </div>

      <div className="flex-1 overflow-y-auto">
        {device.missing && (
          <p className="m-4 mb-0 text-xs text-amber-300 bg-amber-500/10 border border-amber-500/25 rounded-lg px-3 py-2">
            This device is no longer in Equipment. Its place on the drawing is kept until you remove it.
          </p>
        )}
        <div className="p-4 space-y-3 border-b border-border">
          <form onSubmit={saveTag} className={label}>
            <label htmlFor="deck-tag">Tag on the drawing</label>
            <div className="flex gap-2">
              <Input id="deck-tag" value={tag} maxLength={40} disabled={!canEdit} onChange={(e) => setTag(e.target.value)} className="h-9 text-foreground" />
              {canEdit && <Button type="submit" size="sm" className="h-9" disabled={tag.trim() === device.tag}>Save</Button>}
            </div>
          </form>
          <label className={label}>Type
            <select value={device.type.id} disabled={!canEdit} onChange={(e) => onSave({ type: e.target.value })} className={selectClass}>
              {types.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
            </select>
          </label>
          <label className={label}>System
            <select value={device.systemId} disabled={!canEdit} onChange={(e) => onSave({ system: e.target.value })} className={selectClass}>
              {SYSTEMS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </select>
          </label>
        </div>
        <dl className="p-4 space-y-2">
          {rows.map(([name, value]) => (
            <div key={name} className="flex justify-between gap-3 text-xs">
              <dt className="text-muted-foreground flex-shrink-0">{name}</dt>
              <dd className="text-foreground text-right break-words min-w-0">{value}</dd>
            </div>
          ))}
          {device.notes && <p className="text-xs text-muted-foreground pt-2 border-t border-border whitespace-pre-wrap break-words">{device.notes}</p>}
        </dl>
      </div>

      {canEdit && (
        <div className="p-3 border-t border-border grid grid-cols-2 gap-2">
          <Button type="button" variant="outline" size="sm" onClick={onMove}><Move size={13} /> Move</Button>
          <Button type="button" variant="outline" size="sm" onClick={onCable}><Cable size={13} /> Cable</Button>
          <Button type="button" variant="outline" size="sm" onClick={onEditDetails} disabled={device.missing}><Pencil size={13} /> Details</Button>
          <Button type="button" variant="outline" size="sm" onClick={onRemove} title="Takes it off this drawing. It stays in Equipment." className="hover:text-red-400"><Trash2 size={13} /> Take off</Button>
        </div>
      )}
    </aside>
  );
}
