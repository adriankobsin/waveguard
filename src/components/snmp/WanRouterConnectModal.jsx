import { useState } from "react";
import { Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { getEquipmentIp } from "@/lib/snmp/snmpSwitchProfiles";

const FIELD = "mt-1 w-full rounded-lg border border-border bg-secondary/30 px-3 py-2 text-sm text-foreground";

/** Address and web admin login of a WAN router; saves them and reads the router once. */
export default function WanRouterConnectModal({ equipment, profile, onConnect, onClose }) {
  const [form, setForm] = useState({
    ip: getEquipmentIp(equipment) || "",
    username: profile?.browserLogin?.username || "admin",
    password: "",
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const hasPassword = !!profile?.browserLogin?.password;
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await onConnect(equipment, { ...form, ip: form.ip.trim(), username: form.username.trim() });
      toast.success(`${equipment.name} connected`);
      onClose();
    } catch (err) {
      setError(err.message || "Could not connect");
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <form onSubmit={submit} className="glass rounded-2xl w-full max-w-md border border-border p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="font-semibold text-foreground">Connect router</h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              {equipment.name}. WaveGuard only reads from it and changes no settings.
            </p>
          </div>
          <button type="button" aria-label="Close" onClick={onClose} className="text-muted-foreground hover:text-foreground">
            <X size={18} />
          </button>
        </div>
        <label className="block text-xs text-muted-foreground">
          IP address
          <input required value={form.ip} onChange={set("ip")} pattern="\s*\d{1,3}(\.\d{1,3}){3}\s*" title="An address such as 192.168.1.1" className={`${FIELD} font-mono`} />
        </label>
        <label className="block text-xs text-muted-foreground">
          Username
          <input required value={form.username} onChange={set("username")} autoComplete="off" className={FIELD} />
        </label>
        <label className="block text-xs text-muted-foreground">
          Password
          <input
            type="password"
            required={!hasPassword}
            value={form.password}
            onChange={set("password")}
            autoComplete="new-password"
            placeholder={hasPassword ? "Saved. Leave empty to keep it" : "The router's web admin password"}
            className={FIELD}
          />
        </label>
        {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
        <button
          type="submit"
          disabled={saving}
          className="w-full flex items-center justify-center gap-2 text-sm bg-primary text-primary-foreground rounded-xl px-3 py-2 hover:opacity-90 disabled:opacity-50"
        >
          {saving && <Loader2 size={14} className="animate-spin" />}
          {saving ? "Connecting…" : "Save and connect"}
        </button>
      </form>
    </div>
  );
}
