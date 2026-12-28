import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { moveWifiEntries } from "@/api/accountsApi";

const INPUT = "w-full bg-secondary border border-border rounded-lg px-3 py-2 text-sm text-foreground focus:outline-none focus:border-primary/50";
const LABEL = "block text-xs font-medium text-muted-foreground mb-1";

/** Check the names and password columns of Wi-Fi rows, then move them out of Equipment. */
export default function WifiMoveDialog({ open, entries, onClose, onMoved }) {
  const [items, setItems] = useState([]);
  const [moving, setMoving] = useState(false);

  useEffect(() => {
    if (open) setItems(entries.map((e) => ({ ...e, include: true })));
  }, [open, entries]);

  const patch = (id, change) => setItems((list) => list.map((i) => (i.equipmentId === id ? { ...i, ...change } : i)));
  const networks = items.filter((i) => !i.isHeading);
  const headings = items.filter((i) => i.isHeading);
  const chosen = networks.filter((i) => i.include);
  const ready = chosen.length > 0 && chosen.every((i) => i.name.trim() && i.passwordField);

  const move = async () => {
    setMoving(true);
    try {
      // The table's title and headings go once no network is left under them.
      const rows = chosen.length === networks.length ? [...chosen, ...headings] : chosen;
      const result = await moveWifiEntries(rows.map(({ equipmentId, name, passwordField }) => ({ equipmentId, name, passwordField })));
      toast.success(`Moved ${result.moved} Wi-Fi password${result.moved === 1 ? "" : "s"} out of the equipment list`);
      onMoved();
      onClose();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setMoving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Move Wi-Fi passwords out of Equipment</DialogTitle>
          <DialogDescription>
            A spreadsheet import saved these as devices. Check each network name, then move them. They are removed from the
            equipment list and from the backups in Settings.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          {networks.map((i) => {
            const other = Object.entries(i.fields).filter(([f]) => f !== i.passwordField);
            return (
              <div key={i.equipmentId} className="rounded-xl border border-border p-3 space-y-3">
                <label className="flex items-center gap-2 text-xs text-muted-foreground">
                  <input type="checkbox" checked={i.include} onChange={(e) => patch(i.equipmentId, { include: e.target.checked })} />
                  {i.sheet} sheet, row {i.row}
                </label>
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className={LABEL} htmlFor={`n-${i.equipmentId}`}>Network name (SSID)</label>
                    <input id={`n-${i.equipmentId}`} className={INPUT} value={i.name} disabled={!i.include} onChange={(e) => patch(i.equipmentId, { name: e.target.value })} />
                  </div>
                  <div>
                    <label className={LABEL} htmlFor={`p-${i.equipmentId}`}>Column that holds the password</label>
                    <select id={`p-${i.equipmentId}`} className={INPUT} value={i.passwordField} disabled={!i.include} onChange={(e) => patch(i.equipmentId, { passwordField: e.target.value })}>
                      <option value="">Choose…</option>
                      {Object.keys(i.fields).map((f) => <option key={f} value={f}>{i.columns[f]}</option>)}
                    </select>
                  </div>
                </div>
                {other.length > 0 && (
                  <p className="text-xs text-muted-foreground break-words">
                    Kept as notes: {other.map(([f, v]) => `${i.columns[f]}: ${v}`).join(" · ")}
                  </p>
                )}
              </div>
            );
          })}
          {headings.length > 0 && (
            <p className="text-xs text-muted-foreground">
              {chosen.length === networks.length
                ? `Also removed: ${headings.length} title and heading row${headings.length === 1 ? "" : "s"} from the same table.`
                : "The table's title and heading rows stay until every network is moved."}
            </p>
          )}
        </div>
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="px-4 py-2 text-sm rounded-lg border border-border text-foreground hover:bg-secondary">Cancel</button>
          <button type="button" onClick={move} disabled={!ready || moving} className="inline-flex items-center gap-2 px-4 py-2 text-sm rounded-lg bg-primary text-primary-foreground disabled:opacity-50">
            {moving && <Loader2 size={14} className="animate-spin" />} Move {chosen.length} password{chosen.length === 1 ? "" : "s"}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
