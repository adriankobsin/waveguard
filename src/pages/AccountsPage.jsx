import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { Copy, ExternalLink, Eye, EyeOff, History, KeyRound, Loader2, Pencil, Plus, Search, Trash2, Upload, Wifi } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/AuthContext";
import { isAdmin } from "@/lib/permissions";
import { CREDENTIAL_PLATFORMS } from "@/lib/credentials/credentialsVault";
import { copyText } from "@/lib/copyText";
import { listEquipment } from "@/api/equipmentApi";
import { deleteAccount, importAccounts, listAccountActivity, listAccounts, listWifiEntries, revealAccount } from "@/api/accountsApi";
import AccountDialog from "@/components/accounts/AccountDialog";
import WifiMoveDialog from "@/components/accounts/WifiMoveDialog";

const TYPE_LABELS = Object.fromEntries(CREDENTIAL_PLATFORMS.map((p) => [p.id, p.label]));
const SHOW_FOR_MS = 30 * 1000;
const BUTTON = "inline-flex items-center gap-2 px-3 py-2 text-sm rounded-lg border border-border text-foreground hover:bg-secondary disabled:opacity-50";
const ICON_BUTTON = "p-2 rounded-lg text-muted-foreground hover:text-foreground hover:bg-secondary";

function PasswordCell({ account }) {
  const [password, setPassword] = useState(null);
  const timer = useRef(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      clearTimeout(timer.current);
    };
  }, []);

  if (!account.hasPassword) return <span className="text-sm text-muted-foreground">Not stored</span>;

  const toggle = async () => {
    clearTimeout(timer.current);
    if (password != null) return setPassword(null);
    try {
      const value = await revealAccount(account.id, "view");
      if (!mounted.current) return;
      setPassword(value);
      timer.current = setTimeout(() => setPassword(null), SHOW_FOR_MS);
    } catch (e) {
      toast.error(e.message);
    }
  };
  const copy = async () => {
    try {
      await copyText(password ?? (await revealAccount(account.id, "copy")));
      toast.success("Password copied");
    } catch (e) {
      toast.error(e.message);
    }
  };

  return (
    <div className="flex items-center gap-1 min-w-0">
      <span className="font-mono text-sm text-foreground break-all min-w-[7rem]">{password ?? "••••••••••"}</span>
      <button type="button" className={ICON_BUTTON} onClick={toggle} title={password != null ? "Hide" : "Show for 30 seconds"} aria-label={`${password != null ? "Hide" : "Show"} password for ${account.label}`}>
        {password != null ? <EyeOff size={14} /> : <Eye size={14} />}
      </button>
      <button type="button" className={ICON_BUTTON} onClick={copy} title="Copy" aria-label={`Copy password for ${account.label}`}>
        <Copy size={14} />
      </button>
    </div>
  );
}

function Activity() {
  const [rows, setRows] = useState(null);
  useEffect(() => {
    listAccountActivity().then(setRows).catch((e) => { toast.error(e.message); setRows([]); });
  }, []);
  if (!rows) return <Loader2 size={18} className="animate-spin text-muted-foreground" />;
  if (!rows.length) return <p className="text-sm text-muted-foreground">Nothing yet. Every time a password is shown, copied or changed, it is listed here.</p>;
  return (
    <ul className="rounded-xl border border-border divide-y divide-border">
      {rows.map((r, i) => (
        <li key={i} className="px-4 py-2.5 text-sm flex flex-wrap gap-x-4 gap-y-1 justify-between">
          <span className="text-foreground"><b className="font-medium">{r.user}</b> {r.action} {r.label}</span>
          <span className="text-muted-foreground tabular-nums">{new Date(r.at).toLocaleString()}</span>
        </li>
      ))}
    </ul>
  );
}

export default function AccountsPage() {
  const { user } = useAuth();
  const admin = isAdmin(user);
  const [accounts, setAccounts] = useState(null);
  const [error, setError] = useState("");
  const [equipment, setEquipment] = useState([]);
  const [wifiEntries, setWifiEntries] = useState([]);
  const [query, setQuery] = useState("");
  const [type, setType] = useState("");
  const [dialog, setDialog] = useState(null);
  const [moving, setMoving] = useState(false);
  const [showActivity, setShowActivity] = useState(false);
  const [importing, setImporting] = useState(false);
  const fileRef = useRef(null);

  const load = useCallback(async () => {
    try {
      const [list, wifi, eq] = await Promise.all([listAccounts(), listWifiEntries(), listEquipment().catch(() => [])]);
      setAccounts(list);
      setWifiEntries(wifi);
      setEquipment([...eq].sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), undefined, { numeric: true })));
      setError("");
    } catch (e) {
      setError(e.message);
    }
  }, []);
  useEffect(() => {
    if (admin) load();
  }, [admin, load]);

  const equipmentById = useMemo(() => new Map(equipment.map((e) => [e.id, e])), [equipment]);
  const types = useMemo(() => {
    const counts = new Map();
    for (const a of accounts || []) counts.set(a.platform, (counts.get(a.platform) || 0) + 1);
    return CREDENTIAL_PLATFORMS.filter((p) => counts.has(p.id)).map((p) => ({ ...p, count: counts.get(p.id) }));
  }, [accounts]);
  // The last account of a type can be deleted or changed while its filter is on.
  const activeType = types.some((t) => t.id === type) ? type : "";
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (accounts || [])
      .filter((a) => !activeType || a.platform === activeType)
      .filter((a) => !q || [a.label, a.username, a.host, a.notes, equipmentById.get(a.equipmentId)?.name].some((v) => String(v || "").toLowerCase().includes(q)))
      .sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
  }, [accounts, activeType, query, equipmentById]);

  if (!admin) return <Navigate to="/" replace />;

  const networkCount = wifiEntries.filter((e) => !e.isHeading).length;

  const importFile = async (file) => {
    if (!file) return;
    setImporting(true);
    try {
      // Loaded on demand: the spreadsheet reader is large.
      const { parseCredentialsDocument } = await import("@/lib/credentials/importCredentialsDocument");
      const found = parseCredentialsDocument(await file.arrayBuffer(), file.name);
      if (!found.length) throw new Error("No accounts found. The file needs Username and Password columns, or a Wi-Fi table with SSID or VLAN ID and Password.");
      const { credentialsImported } = await importAccounts(found);
      toast.success(`Imported ${credentialsImported} account${credentialsImported === 1 ? "" : "s"}`);
      load();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setImporting(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const remove = async (account) => {
    if (!window.confirm(`Delete "${account.label}" and its password? This can't be undone.`)) return;
    try {
      await deleteAccount(account.id);
      toast.success("Account deleted");
      load();
    } catch (e) {
      toast.error(e.message);
    }
  };

  return (
    <div className="p-5 lg:p-6 space-y-5 max-w-6xl">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-foreground">Accounts & Passwords</h1>
          <p className="text-sm text-muted-foreground mt-1">Wi-Fi passwords, device logins and online accounts. Only administrators can open this page.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={BUTTON} aria-pressed={showActivity} onClick={() => setShowActivity((v) => !v)}>
            <History size={14} /> {showActivity ? "Back to accounts" : "Activity"}
          </button>
          <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv,.json" className="hidden" onChange={(e) => importFile(e.target.files?.[0])} />
          <button type="button" className={BUTTON} disabled={importing} onClick={() => fileRef.current?.click()}>
            {importing ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />} Import
          </button>
          <button type="button" onClick={() => setDialog({})} className="inline-flex items-center gap-2 px-3 py-2 text-sm rounded-lg bg-primary text-primary-foreground">
            <Plus size={14} /> Add account
          </button>
        </div>
      </div>

      {networkCount > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3">
          <Wifi size={16} className="text-amber-500 flex-shrink-0" />
          <p className="flex-1 min-w-[14rem] text-sm text-foreground">
            {networkCount} Wi-Fi password{networkCount === 1 ? " is" : "s are"} saved in the equipment list, where every user can read {networkCount === 1 ? "it" : "them"}.
          </p>
          <button type="button" className={BUTTON} onClick={() => setMoving(true)}>Review and move</button>
        </div>
      )}

      {showActivity ? (
        <Activity />
      ) : error ? (
        <div className="rounded-xl border border-border p-6 text-sm text-foreground space-y-3">
          <p>Could not load the accounts: {error}</p>
          <button type="button" className={BUTTON} onClick={load}>Try again</button>
        </div>
      ) : !accounts ? (
        <Loader2 size={20} className="animate-spin text-muted-foreground" />
      ) : accounts.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border p-10 text-center space-y-2">
          <KeyRound size={22} className="mx-auto text-muted-foreground" />
          <p className="text-sm text-foreground">No accounts stored yet</p>
          <p className="text-sm text-muted-foreground">Add one, or import a spreadsheet that has Username and Password columns.</p>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-2 bg-secondary border border-border rounded-lg px-3 py-2 w-full sm:w-72">
              <Search size={14} className="text-muted-foreground flex-shrink-0" />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search accounts" aria-label="Search accounts" className="flex-1 min-w-0 bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none" />
            </div>
            {types.length > 1 && [{ id: "", label: "All", count: accounts.length }, ...types].map((t) => (
              <button
                key={t.id || "all"}
                type="button"
                aria-pressed={activeType === t.id}
                onClick={() => setType(t.id)}
                className={`px-3 py-1.5 text-xs rounded-lg border ${activeType === t.id ? "bg-primary/10 text-primary border-primary/30" : "border-border text-muted-foreground hover:text-foreground"}`}
              >
                {t.label} <span className="tabular-nums">{t.count}</span>
              </button>
            ))}
          </div>

          {visible.length === 0 ? (
            <p className="text-sm text-muted-foreground py-6">No account matches.</p>
          ) : (
            <ul className="rounded-xl border border-border divide-y divide-border">
              {visible.map((a) => {
                const device = equipmentById.get(a.equipmentId);
                return (
                  <li key={a.id} className="px-4 py-3 grid gap-x-4 gap-y-2 items-center grid-cols-[minmax(0,1fr)_auto] lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1.3fr)_6.5rem]">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-foreground break-words">{a.label || "Unnamed"}</p>
                      <p className="text-xs text-muted-foreground break-words">
                        {TYPE_LABELS[a.platform] || a.platform}
                        {device ? <> · <Link to={`/equipment/${device.id}`} className="text-primary hover:underline">{device.name}</Link></> : null}
                        {a.host ? <> · <span className="font-mono">{a.host}</span></> : null}
                      </p>
                      {a.notes && <p className="text-xs text-muted-foreground mt-0.5 break-words">{a.notes}</p>}
                    </div>
                    <div className="min-w-0 row-start-2 lg:row-start-auto col-span-2 lg:col-span-1 text-sm text-foreground font-mono break-all">
                      {a.username || <span className="hidden lg:inline font-sans text-muted-foreground">{a.platform === "wifi" ? "" : "No username"}</span>}
                    </div>
                    <div className="min-w-0 row-start-3 lg:row-start-auto col-span-2 lg:col-span-1"><PasswordCell key={a.updatedAt} account={a} /></div>
                    <div className="flex items-center row-start-1 col-start-2 lg:row-start-auto lg:col-start-auto justify-end">
                      {/^https?:\/\//i.test(a.loginUrl) && (
                        <a href={a.loginUrl} target="_blank" rel="noopener noreferrer" className={ICON_BUTTON} title="Open login page" aria-label={`Open login page for ${a.label}`}><ExternalLink size={14} /></a>
                      )}
                      <button type="button" className={ICON_BUTTON} onClick={() => setDialog(a)} title="Edit" aria-label={`Edit ${a.label}`}><Pencil size={14} /></button>
                      <button type="button" className="p-2 rounded-lg text-red-400 hover:bg-red-500/10" onClick={() => remove(a)} title="Delete" aria-label={`Delete ${a.label}`}><Trash2 size={14} /></button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}

      {window.location.protocol !== "https:" && window.location.hostname !== "localhost" && (
        <p className="text-xs text-muted-foreground max-w-3xl">
          Passwords are encrypted on the server&apos;s disk. This address uses http, so a password you show, copy or save crosses the
          network unencrypted. Use a network you trust, not guest Wi-Fi.
        </p>
      )}

      <AccountDialog open={!!dialog} account={dialog?.id ? dialog : null} equipment={equipment} onClose={() => setDialog(null)} onSaved={load} />
      <WifiMoveDialog open={moving} entries={wifiEntries} onClose={() => setMoving(false)} onMoved={load} />
    </div>
  );
}
