import { useState } from "react";
import { X, Radio, Wifi, Stethoscope, Activity, Loader2, CheckCircle2, AlertTriangle, Info, XCircle } from "lucide-react";
import { runTool } from "@/api/standaloneApi";
import { troubleshootAp } from "@/lib/wireless/apTroubleshoot";

const STEP_ICON = {
  ok: <CheckCircle2 size={13} className="text-emerald-400 shrink-0 mt-0.5" />,
  info: <Info size={13} className="text-sky-400 shrink-0 mt-0.5" />,
  warn: <AlertTriangle size={13} className="text-amber-400 shrink-0 mt-0.5" />,
  bad: <XCircle size={13} className="text-red-400 shrink-0 mt-0.5" />,
};

function Troubleshoot({ ap }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  async function pingNow() {
    setBusy(true);
    try {
      setResult(await runTool("ping", { host: ap.ip, count: 5 }));
    } catch (err) {
      setResult({ error: err.message });
    } finally {
      setBusy(false);
    }
  }
  const steps = troubleshootAp(ap, ap.switchPort, result && !result.error ? result : null);
  return (
    <div className="rounded-lg border border-border p-3 space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-[10px] uppercase tracking-widest font-bold text-muted-foreground flex items-center gap-1">
          <Stethoscope size={12} /> Troubleshoot
        </p>
        <button
          type="button"
          onClick={pingNow}
          disabled={busy || !ap.ip}
          className="px-2.5 py-1 rounded-md border border-border text-xs inline-flex items-center gap-1.5 disabled:opacity-50"
        >
          {busy ? <Loader2 size={12} className="animate-spin" /> : <Activity size={12} />} Ping now
        </button>
      </div>
      {result && (
        <p className="text-xs font-mono text-muted-foreground">
          {result.error
            ? result.error
            : `${result.alive ? "Replied" : "No reply"} · ${result.lossPct ?? "?"}% loss${result.avg != null ? ` · avg ${result.avg} ms` : ""}`}
        </p>
      )}
      <ul className="space-y-2">
        {steps.map((s, i) => (
          <li key={i} className="flex gap-2 text-xs leading-snug">
            {STEP_ICON[s.level]}
            <span>{s.text}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function CiscoAccessPointDetail({ ap, onClose }) {
  if (!ap) return null;

  const clientTotal = ap.radios?.reduce((s, r) => s + (Number(r.clientCount) || 0), 0) || 0;

  return (
    <div className="fixed inset-y-0 right-0 w-full max-w-md z-50 bg-card border-l border-border shadow-2xl flex flex-col">
      <div className="flex items-center justify-between px-4 py-3 border-b border-border">
        <div>
          <h3 className="text-sm font-bold text-foreground">{ap.name}</h3>
          <p className="text-[10px] font-mono text-muted-foreground">
            {[ap.location, ap.ethMac || ap.wtpMac].filter(Boolean).join(" · ")}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-2 rounded-lg hover:bg-muted text-muted-foreground"
        >
          <X size={16} />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4 text-sm">
        <div className="grid grid-cols-2 gap-2 text-xs">
          <div className="rounded-lg border border-border p-3">
            <p className="text-[10px] uppercase text-muted-foreground font-bold">Status</p>
            <p className="font-semibold mt-1">
              {ap.wlcState === "joined" ? "Joined to WLC" : ap.wlcState === "not-joined" ? "Not joined to WLC" : ap.status}
            </p>
          </div>
          <div className="rounded-lg border border-border p-3">
            <p className="text-[10px] uppercase text-muted-foreground font-bold">Clients</p>
            <p className="font-semibold mt-1">{clientTotal}</p>
          </div>
          <div className="rounded-lg border border-border p-3">
            <p className="text-[10px] uppercase text-muted-foreground font-bold">IP</p>
            <p className="font-mono mt-1">{ap.ip || "—"}</p>
          </div>
          <div className="rounded-lg border border-border p-3">
            <p className="text-[10px] uppercase text-muted-foreground font-bold">Model</p>
            <p className="mt-1">{ap.model || "—"}</p>
          </div>
        </div>

        <Troubleshoot ap={ap} />

        {ap.switchPort && (
          <div className="rounded-lg border border-border p-3 text-xs">
            <p className="text-[10px] uppercase text-muted-foreground font-bold">Switch port</p>
            <p className="mt-1">
              {ap.switchPort.switchName} · {ap.switchPort.port} · {ap.switchPort.status}
              {ap.switchPort.poeWatts != null && ` · ${ap.switchPort.poeWatts} W PoE`}
            </p>
          </div>
        )}

        {!ap.joinError && ap.lastDisconnectReason && (
          <p className="text-[11px] text-muted-foreground">
            Last time it dropped off the controller, the reason given was "{ap.lastDisconnectReason}".
          </p>
        )}

        {ap.joinError && (
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-xs text-amber-300">
            Join error: {ap.joinError}
          </div>
        )}

        <div>
          <p className="text-[10px] uppercase tracking-widest font-bold text-muted-foreground mb-2 flex items-center gap-1">
            <Radio size={12} /> Radios
          </p>
          {ap.radios?.length ? (
            <div className="space-y-2">
              {ap.radios.map((r) => (
                <div key={r.slot} className="rounded-lg border border-border p-3 text-xs">
                  <p className="font-semibold">
                    Slot {r.slot} · {r.band || "Radio"}
                  </p>
                  <p className="text-muted-foreground mt-1">
                    Ch {r.channel ?? "—"} · Tx {r.txPower ?? "—"} · Util{" "}
                    {r.channelUtil != null ? `${r.channelUtil}%` : "—"} · Clients{" "}
                    {r.clientCount ?? "—"}
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">No radio data.</p>
          )}
        </div>

        <div>
          <p className="text-[10px] uppercase tracking-widest font-bold text-muted-foreground mb-2 flex items-center gap-1">
            <Wifi size={12} /> SSIDs
          </p>
          {ap.ssids?.length ? (
            <div className="space-y-1">
              {ap.ssids.map((s, i) => (
                <div
                  key={`${s.ssid}-${i}`}
                  className="flex items-center justify-between rounded-lg border border-border px-3 py-2 text-xs"
                >
                  <span className="font-semibold">{s.ssid}</span>
                  <span className="text-muted-foreground font-mono">{s.bssid || ""}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">No SSID broadcast data.</p>
          )}
        </div>

        {(ap.siteTag || ap.policyTag || ap.serial) && (
          <div className="text-xs text-muted-foreground space-y-1 border-t border-border pt-3">
            {ap.serial && <p>Serial: {ap.serial}</p>}
            {ap.swVersion && <p>Firmware: {ap.swVersion}</p>}
            {ap.siteTag && <p>Site tag: {ap.siteTag}</p>}
            {ap.policyTag && <p>Policy tag: {ap.policyTag}</p>}
          </div>
        )}
      </div>
    </div>
  );
}
