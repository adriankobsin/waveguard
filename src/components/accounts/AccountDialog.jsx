import { useEffect, useState } from "react";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { CREDENTIAL_PLATFORMS } from "@/lib/credentials/credentialsVault";
import { createAccount, updateAccount } from "@/api/accountsApi";

const INPUT = "w-full bg-secondary border border-border rounded-lg px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary/50";
const LABEL = "block text-xs font-medium text-muted-foreground mb-1";
const EMPTY = { label: "", platform: "wifi", host: "", loginUrl: "", username: "", password: "", equipmentId: "", notes: "" };

export default function AccountDialog({ open, account, equipment, onClose, onSaved }) {
  const [form, setForm] = useState(EMPTY);
  const [show, setShow] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setForm({ ...EMPTY, ...(account || {}), password: "" });
    setShow(false);
  }, [open, account]);

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const isWifi = form.platform === "wifi";

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const { label, platform, host, loginUrl, username, password, equipmentId, notes } = form;
      const payload = { label, platform, host, loginUrl, username, password, equipmentId, notes };
      if (account) await updateAccount(account.id, payload);
      else await createAccount(payload);
      toast.success(account ? "Account updated" : "Account added");
      onSaved();
      onClose();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{account ? "Edit account" : "Add account"}</DialogTitle>
          <DialogDescription className="sr-only">Name, type, username, password and notes</DialogDescription>
        </DialogHeader>
        <form onSubmit={save} className="grid grid-cols-1 sm:grid-cols-2 gap-3" autoComplete="off">
          <div>
            <label className={LABEL} htmlFor="acc-type">Type</label>
            <select id="acc-type" className={INPUT} value={form.platform} onChange={set("platform")}>
              {CREDENTIAL_PLATFORMS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
            </select>
          </div>
          <div>
            <label className={LABEL} htmlFor="acc-name">{isWifi ? "Network name (SSID)" : "Name"}</label>
            <input id="acc-name" className={INPUT} value={form.label} onChange={set("label")} placeholder={isWifi ? "Crew Wi-Fi" : "Bridge router"} required />
          </div>
          {!isWifi && (
            <div className="sm:col-span-2">
              <label className={LABEL} htmlFor="acc-user">Username or email</label>
              <input id="acc-user" className={`${INPUT} font-mono`} value={form.username} onChange={set("username")} autoComplete="off" />
            </div>
          )}
          <div className="sm:col-span-2">
            <label className={LABEL} htmlFor="acc-pass">Password</label>
            <div className="relative">
              <input
                id="acc-pass"
                type={show ? "text" : "password"}
                className={`${INPUT} font-mono pr-10`}
                value={form.password}
                onChange={set("password")}
                placeholder={account?.hasPassword ? "Leave blank to keep the stored password" : ""}
                autoComplete="new-password"
              />
              <button
                type="button"
                onClick={() => setShow((s) => !s)}
                aria-label={show ? "Hide what I type" : "Show what I type"}
                className="absolute inset-y-0 right-0 px-3 text-muted-foreground hover:text-foreground"
              >
                {show ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
            </div>
          </div>
          {!isWifi && (
            <>
              <div>
                <label className={LABEL} htmlFor="acc-host">IP address or host</label>
                <input id="acc-host" className={`${INPUT} font-mono`} value={form.host} onChange={set("host")} />
              </div>
              <div>
                <label className={LABEL} htmlFor="acc-url">Login page</label>
                <input id="acc-url" className={`${INPUT} font-mono`} value={form.loginUrl} onChange={set("loginUrl")} placeholder="https://" />
              </div>
              <div className="sm:col-span-2">
                <label className={LABEL} htmlFor="acc-eq">Device in the equipment list</label>
                <select id="acc-eq" className={INPUT} value={form.equipmentId} onChange={set("equipmentId")}>
                  <option value="">None</option>
                  {equipment.map((e) => <option key={e.id} value={e.id}>{e.name}{e.ip ? ` (${e.ip})` : ""}</option>)}
                </select>
              </div>
            </>
          )}
          <div className="sm:col-span-2">
            <label className={LABEL} htmlFor="acc-notes">Notes</label>
            <textarea id="acc-notes" rows={2} className={INPUT} value={form.notes} onChange={set("notes")} />
            <p className="text-xs text-muted-foreground mt-1">Notes stay visible in the list, so keep passwords and PINs out of them.</p>
          </div>
          <div className="sm:col-span-2 flex justify-end gap-2 pt-1">
            <button type="button" onClick={onClose} className="px-4 py-2 text-sm rounded-lg border border-border text-foreground hover:bg-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="inline-flex items-center gap-2 px-4 py-2 text-sm rounded-lg bg-primary text-primary-foreground disabled:opacity-50">
              {saving && <Loader2 size={14} className="animate-spin" />} {account ? "Save changes" : "Add account"}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
