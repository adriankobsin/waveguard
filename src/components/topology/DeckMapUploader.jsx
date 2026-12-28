import { useEffect, useRef, useState } from "react";
import { FileText, Image, Loader2, Map } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { readDrawingFile } from "@/lib/topology/readDrawingFile";

const ACCEPT = "image/*,.pdf";

/** Empty state: drop or pick the first drawing. */
export function DrawingDropzone({ onFile, canEdit }) {
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef(null);

  if (!canEdit) {
    return (
      <div className="flex-1 flex items-center justify-center p-8 text-center">
        <div>
          <Map size={28} className="text-muted-foreground mx-auto mb-3" />
          <p className="text-sm font-semibold text-foreground">No drawings yet</p>
          <p className="text-sm text-muted-foreground mt-1">You can view drawings here once someone with edit access adds one.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex items-center justify-center p-8">
      <button
        type="button"
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => { e.preventDefault(); setDragging(false); if (e.dataTransfer.files[0]) onFile(e.dataTransfer.files[0]); }}
        onClick={() => inputRef.current?.click()}
        className={`w-full max-w-lg text-center rounded-2xl border-2 border-dashed p-12 transition-colors ${
          dragging ? "border-primary bg-primary/10" : "border-border hover:border-primary/40 hover:bg-muted/50"
        }`}
      >
        <span className="w-16 h-16 rounded-2xl bg-primary/10 border border-primary/20 flex items-center justify-center mx-auto mb-5">
          <Map size={28} className="text-primary" />
        </span>
        <span className="block text-base font-semibold text-foreground mb-1">Add a GA drawing</span>
        <span className="block text-sm text-muted-foreground mb-4">
          Drop a file here or click to choose one. It is saved on the server, and each PDF page can be its own tab.
        </span>
        <span className="flex items-center gap-3 justify-center text-xs text-muted-foreground">
          <span className="flex items-center gap-1"><FileText size={11} /> PDF</span>
          <span className="flex items-center gap-1"><Image size={11} /> PNG, JPG, SVG</span>
        </span>
      </button>
      <input ref={inputRef} type="file" accept={ACCEPT} className="hidden" onChange={(e) => { if (e.target.files[0]) onFile(e.target.files[0]); e.target.value = ""; }} />
    </div>
  );
}

/** Name the pages and save them. With `replacing` set, one page takes over that drawing's file. */
export function DrawingImportDialog({ file, replacing, onSave, onClose }) {
  const [source, setSource] = useState(null);
  const [rows, setRows] = useState([]);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState("");

  useEffect(() => {
    let cancelled = false;
    let opened = null;
    readDrawingFile(file)
      .then((result) => {
        opened = result;
        if (cancelled) return result.close();
        setSource(result);
        setRows(result.pages.map((p, i) => ({ key: p.key, name: p.name, use: !replacing || i === 0 })));
      })
      .catch((err) => !cancelled && setError(err.message || "Could not read this file"));
    return () => {
      cancelled = true;
      opened?.close();
    };
  }, [file, replacing]);

  const change = (key, patch) =>
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : replacing && patch.use ? { ...r, use: false } : r)));
  const chosen = rows.filter((r) => r.use);
  const nameless = !replacing && chosen.some((r) => !r.name.trim());

  const save = async (e) => {
    e.preventDefault();
    setError("");
    try {
      for (const [i, row] of chosen.entries()) {
        setSaving(chosen.length > 1 ? `Saving ${i + 1} of ${chosen.length}…` : "Saving…");
        const picture = await source.pages.find((p) => p.key === row.key).render();
        await onSave({ ...picture, name: row.name.trim() });
        // If a later page fails, the ones already saved must not be sent again.
        setRows((prev) => prev.map((r) => (r.key === row.key ? { ...r, use: false, saved: true } : r)));
      }
      onClose();
    } catch (err) {
      setError(err.message || "Could not save the drawing");
      setSaving("");
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent className="bg-card border-border max-w-xl max-h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>{replacing ? `New file for ${replacing.name}` : "Name the drawing"}</DialogTitle>
          <DialogDescription>
            {replacing
              ? "Devices, tags and cable paths stay where they are. Use a sheet with the same layout so they still line up."
              : rows.length > 1 ? "Each page you keep becomes its own tab." : "This is the name shown on the tab."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={save} className="flex flex-col min-h-0 gap-4">
          {!source && !error && (
            <p className="flex items-center gap-2 text-sm text-muted-foreground py-6 justify-center"><Loader2 size={16} className="animate-spin" /> Reading {file.name}…</p>
          )}
          <div className="overflow-y-auto space-y-3 px-1 -mx-1 py-1">
            {source && rows.map((row, i) => (
              <div key={row.key} className={`flex items-center gap-3 ${row.use ? "" : "opacity-50"}`}>
                {rows.length > 1 && (
                  <input
                    type={replacing ? "radio" : "checkbox"} name="page" checked={row.use} disabled={row.saved || Boolean(saving)}
                    onChange={(e) => change(row.key, { use: e.target.checked })}
                    className="w-4 h-4 accent-cyan-500 flex-shrink-0" aria-label={`Use page ${i + 1}`}
                  />
                )}
                <img src={source.pages[i].thumb} alt="" className="w-28 h-20 object-contain rounded border border-border bg-white flex-shrink-0" />
                {replacing ? (
                  <span className="text-sm text-foreground">{rows.length > 1 ? `Page ${i + 1}` : file.name}</span>
                ) : (
                  <Input
                    value={row.name} disabled={!row.use || Boolean(saving)} maxLength={120} autoFocus={i === 0} onFocus={(e) => e.target.select()}
                    onChange={(e) => change(row.key, { name: e.target.value })} placeholder="e.g. Main Deck" aria-label={`Name for page ${i + 1}`}
                  />
                )}
                {row.saved && <span className="text-xs text-emerald-400 flex-shrink-0">Saved</span>}
              </div>
            ))}
          </div>
          {error && <p role="alert" className="text-sm text-red-400 bg-red-500/10 border border-red-500/20 rounded-lg px-3 py-2">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose} disabled={Boolean(saving)}>Cancel</Button>
            <Button type="submit" disabled={!source || !chosen.length || nameless || Boolean(saving)}>
              {saving || (replacing ? "Replace file" : chosen.length > 1 ? `Save ${chosen.length} drawings` : "Save drawing")}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
