import { useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SYSTEMS, guessType, nextTag } from "@/lib/topology/deckMapModel";

export const selectClass =
  "w-full h-9 px-2 rounded-md bg-secondary border border-border text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-primary";

const IP = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;

/** Add a device that is not in Equipment yet, such as a junction box or a speaker. */
export default function DeckMapDeviceDialog({ initialName, types, tags, onSave, onClose }) {
  const [form, setForm] = useState(() => {
    const typeId = initialName ? guessType({ name: initialName }) : "junction-box";
    const type = types.find((t) => t.id === typeId);
    return { name: initialName, typeId, system: type.system, tag: nextTag(type.prefix, tags), model: "", location: "", ip: "" };
  });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const changeType = (e) => {
    const type = types.find((t) => t.id === e.target.value);
    setForm((f) => {
      const old = types.find((t) => t.id === f.typeId);
      const untouched = !f.tag || f.tag === nextTag(old.prefix, tags);
      return { ...f, typeId: type.id, system: type.system, tag: untouched ? nextTag(type.prefix, tags) : f.tag };
    });
  };

  const submit = async (e) => {
    e.preventDefault();
    if (form.ip.trim() && !IP.test(form.ip.trim())) return setError("That IP address is not valid");
    setError("");
    setBusy(true);
    try {
      await onSave({ ...form, name: form.name.trim() || form.tag.trim(), tag: form.tag.trim(), ip: form.ip.trim() });
      onClose();
    } catch (err) {
      setError(err.message || "Could not add the device");
      setBusy(false);
    }
  };

  const field = "text-xs text-muted-foreground space-y-1 block";
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="bg-card border-border max-w-lg max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Add a device</DialogTitle>
          <DialogDescription>It is saved in Equipment, then you click the drawing to place it.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <label className={field}>Type
              <select value={form.typeId} onChange={changeType} className={selectClass}>
                {types.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
              </select>
            </label>
            <label className={field}>System
              <select value={form.system} onChange={set("system")} className={selectClass}>
                {SYSTEMS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
              </select>
            </label>
            <label className={field}>Tag on the drawing
              <Input value={form.tag} onChange={set("tag")} maxLength={40} className="text-foreground" />
            </label>
            <label className={field}>Name
              <Input value={form.name} onChange={set("name")} maxLength={120} placeholder={form.tag || "Same as the tag"} className="text-foreground" />
            </label>
            <label className={field}>Location
              <Input value={form.location} onChange={set("location")} maxLength={120} placeholder="e.g. Main Deck, Room 303" className="text-foreground" />
            </label>
            <label className={field}>Model
              <Input value={form.model} onChange={set("model")} maxLength={120} placeholder="Optional" className="text-foreground" />
            </label>
            <label className={field}>IP address
              <Input value={form.ip} onChange={set("ip")} placeholder="Leave empty if none" className="text-foreground font-mono" />
            </label>
          </div>
          {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={busy || !(form.name.trim() || form.tag.trim())}>{busy ? "Saving…" : "Save and place"}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
