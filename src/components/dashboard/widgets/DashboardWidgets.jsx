import { motion } from "framer-motion";
import { Link } from "react-router-dom";
import {
  Wifi, Camera, Monitor, Zap, AlertTriangle, CheckCircle2,
  WifiOff, Activity, Globe, ArrowDownToLine, ArrowUpFromLine,
  Radio, BarChart3, Server, Clock, Lightbulb, Cpu, Loader2, ArrowRight,
  MapPin, RefreshCw, Cloud, CloudRain, CloudSnow, CloudLightning, CloudFog, Sun,
} from "lucide-react";
import {
  AreaChart, Area, BarChart, Bar, LineChart, Line, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer, ReferenceLine
} from "recharts";
import StatusPulse from "../../StatusPulse";
import { useSystemData } from "@/contexts/SystemDataContext";
import SystemLocationMap from "../SystemLocationMap";
import { formatLocationLine, useSystemLocation } from "@/hooks/useSystemLocation";
import { useLiveWeather } from "@/hooks/useLiveWeather";
import { useDashboardSummary } from "@/hooks/useDashboardSummary";
import { useDashboardLive, clockLabel } from "@/hooks/useDashboardLive";
import { useState } from "react";

const CATEGORY_WIDGETS = [
  { key: "network", label: "Network", icon: Wifi, color: "#06b6d4" },
  { key: "av", label: "AV Systems", icon: Monitor, color: "#60a5fa" },
  { key: "cctv", label: "Cameras", icon: Camera, color: "#a78bfa" },
  { key: "lighting", label: "Lighting", icon: Lightbulb, color: "#fbbf24" },
  { key: "control", label: "Control", icon: Cpu, color: "#38bdf8" },
  { key: "power", label: "Power", icon: Zap, color: "#34d399" },
  { key: "other", label: "Other", icon: Server, color: "#94a3b8" },
];

function emptyTrafficSeries() {
  return Array.from({ length: 24 }, (_, i) => ({
    time: `${String(i).padStart(2, "0")}:00`,
    inMbps: 0,
    outMbps: 0,
  }));
}

function emptyWanLatencySeries() {
  return Array.from({ length: 24 }, (_, i) => ({
    hour: `${String(i).padStart(2, "0")}:00`,
    latency: 0,
  }));
}

// ─── Widget Types ─────────────────────────────────────────────────────────────
export const WIDGET_TYPES = {
  stats_grid: {
    id: "stats_grid",
    name: "System Stats",
    description: "What the ping checks see right now, in plain words",
    icon: Activity,
    minSize: { w: 2, h: 1 },
    defaultSize: { w: 4, h: 1 },
  },
  alarms: {
    id: "alarms",
    name: "Not answering",
    description: "Devices whose ping check is failing, longest first",
    icon: AlertTriangle,
    minSize: { w: 1, h: 1 },
    defaultSize: { w: 1, h: 2 },
  },
  categories: {
    id: "categories",
    name: "System Categories",
    description: "Device categories with online counts",
    icon: Server,
    minSize: { w: 1, h: 1 },
    defaultSize: { w: 1, h: 2 },
  },
  wan_status: {
    id: "wan_status",
    name: "WAN Connection",
    description: "WAN status and bandwidth metrics",
    icon: Globe,
    minSize: { w: 1, h: 1 },
    defaultSize: { w: 1, h: 2 },
  },
  traffic_chart: {
    id: "traffic_chart",
    name: "Network Traffic",
    description: "24-hour network traffic visualization",
    icon: BarChart3,
    minSize: { w: 2, h: 1 },
    defaultSize: { w: 3, h: 2 },
  },
  wan_latency: {
    id: "wan_latency",
    name: "WAN Latency",
    description: "24-hour WAN latency chart",
    icon: Radio,
    minSize: { w: 2, h: 1 },
    defaultSize: { w: 2, h: 2 },
  },
  lutron_lights: {
    id: "lutron_lights",
    name: "Lutron lights",
    description: "Lutron processor connection and live light status",
    icon: Lightbulb,
    minSize: { w: 2, h: 2 },
    defaultSize: { w: 2, h: 3 },
  },
  cisco_switches: {
    id: "cisco_switches",
    name: "Cisco switches",
    description: "Catalyst / CBS350 SSH switch fleet status",
    icon: Cpu,
    minSize: { w: 2, h: 2 },
    defaultSize: { w: 2, h: 3 },
  },
  system_location: {
    id: "system_location",
    name: "System location",
    description: "Approximate geolocation from public IP on an interactive map",
    icon: MapPin,
    minSize: { w: 3, h: 3 },
    defaultSize: { w: 4, h: 4 },
  },
  live_weather: {
    id: "live_weather",
    name: "Live weather",
    description: "Current conditions from Open-Meteo at the system location",
    icon: Cloud,
    minSize: { w: 2, h: 2 },
    defaultSize: { w: 4, h: 3 },
  },
};

// ─── Base Card ────────────────────────────────────────────────────────────────
function Card({ children, className = "" }) {
  return (
    <div className={`rounded-xl h-full bg-card border border-border overflow-hidden ${className}`}>
      {children}
    </div>
  );
}

// ─── Custom Tooltip ───────────────────────────────────────────────────────────
const ChartTooltip = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg px-3 py-2 text-xs shadow-2xl bg-card border border-border">
      <p className="text-muted-foreground mb-1">{label}</p>
      {payload.map(p => (
        <p key={p.name} style={{ color: p.color }} className="font-medium">
          {p.name}: {p.value}{p.unit || ""}
        </p>
      ))}
    </div>
  );
};

// ─── Statement Card ───────────────────────────────────────────────────────────
function StatementCard({ value, title, detail, icon: Icon, tone }) {
  const tones = {
    good: { color: "#4ade80", bg: "rgba(74,222,128,0.1)" },
    bad: { color: "#f87171", bg: "rgba(248,113,113,0.1)" },
    warn: { color: "#fbbf24", bg: "rgba(251,191,36,0.1)" },
    info: { color: "#22d3ee", bg: "rgba(34,211,238,0.1)" },
  };
  const t = tones[tone] || tones.info;
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      className="relative overflow-hidden rounded-xl px-4 py-3 flex items-start gap-3 bg-card border border-border"
    >
      <div className="w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0" style={{ background: t.bg }}>
        <Icon size={15} style={{ color: t.color }} />
      </div>
      <div className="min-w-0">
        <p className="text-sm text-foreground leading-snug">
          <span className="text-2xl font-bold tabular-nums mr-1.5" style={{ color: t.color }}>{value}</span>
          {title}
        </p>
        {detail && <p className="text-[11px] text-muted-foreground mt-1 leading-snug">{detail}</p>}
      </div>
    </motion.div>
  );
}

function plural(n, one, many) {
  return `${n} ${n === 1 ? one : many}`;
}

// ─── Widget Components ────────────────────────────────────────────────────────
export function StatsGridWidget() {
  const summary = useDashboardSummary();
  if (!summary) {
    return (
      <div className="h-full flex items-center justify-center text-xs text-muted-foreground gap-2">
        <Loader2 size={14} className="animate-spin" /> Reading the latest checks…
      </div>
    );
  }
  const m = summary.monitors;
  const eq = summary.equipment;
  const worst = summary.downBySubnet?.[0];
  const checking = (m.pending || 0) + (m.paused || 0);

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 h-full">
      <StatementCard
        tone="good"
        icon={CheckCircle2}
        value={m.up}
        title={`of ${plural(m.total, "checked device is", "checked devices are")} answering`}
        detail={`WaveGuard pings each one every 30–60 seconds.${checking ? ` ${checking} not checked yet or paused.` : ""}`}
      />
      <StatementCard
        tone={m.down ? "bad" : "good"}
        icon={WifiOff}
        value={m.down}
        title={m.down === 1 ? "device is not answering" : "devices are not answering"}
        detail={
          worst
            ? `Most are on ${worst.subnet} (${worst.down} of ${worst.total} there). Switched off, unplugged, or that network can't be reached from WaveGuard.`
            : "Everything WaveGuard checks is answering."
        }
      />
      <StatementCard
        tone={summary.last24h.wentDown ? "warn" : "good"}
        icon={AlertTriangle}
        value={summary.last24h.wentDown}
        title={`${summary.last24h.wentDown === 1 ? "time a device" : "times a device"} stopped answering in the last 24 hours`}
        detail={`${plural(summary.last24h.cameBack, "came back", "came back")} on its own in the same period.`}
      />
      <StatementCard
        tone="info"
        icon={Server}
        value={eq.total - m.total}
        title="inventory items are not checked"
        detail={`${eq.inventoryOnly} have no IP address (patch panel ports, phone lines, passive kit). ${plural(eq.notMonitored, "has", "have")} an IP but no check yet — add them in Monitoring.`}
      />
    </div>
  );
}

function sinceLabel(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  const days = Math.floor((Date.now() - d.getTime()) / 86400000);
  if (days >= 2) return `down for ${days} days (since ${d.toLocaleDateString()})`;
  return `down since ${d.toLocaleString([], { hour: "2-digit", minute: "2-digit", day: "numeric", month: "short" })}`;
}

export function AlarmsWidget() {
  const summary = useDashboardSummary();
  const down = summary?.longestDown || [];
  const total = summary?.monitors?.down || 0;

  return (
    <Card>
      <div className="p-5 h-full flex flex-col">
        <h3 className="text-xs font-semibold text-foreground mb-4 flex items-center gap-2 uppercase tracking-widest">
          <AlertTriangle size={12} className="text-yellow-400" />
          Not answering right now
          {total > 0 && (
            <span className="ml-auto text-[9px] px-1.5 py-0.5 rounded-full bg-red-400/10 text-red-400 border border-red-400/20">
              {total}
            </span>
          )}
        </h3>
        {!summary ? (
          <p className="text-xs text-muted-foreground flex-1">Loading…</p>
        ) : down.length === 0 ? (
          <p className="text-xs text-muted-foreground flex-1">Every checked device is answering.</p>
        ) : (
          <div className="space-y-3 flex-1 overflow-y-auto">
            {down.map((d) => (
              <div key={d.id} className="flex items-start gap-3">
                <span className="w-1.5 h-1.5 rounded-full mt-1.5 flex-shrink-0 bg-red-400" />
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-medium text-foreground leading-snug truncate">
                    {d.name}{d.name !== d.target && <span className="text-muted-foreground font-mono"> · {d.target}</span>}
                  </p>
                  <p className="text-[10px] text-muted-foreground mt-0.5 flex items-center gap-1">
                    <Clock size={8} />{sinceLabel(d.since)}
                  </p>
                </div>
              </div>
            ))}
            {total > down.length && (
              <Link to="/monitoring" className="text-[11px] text-primary hover:underline flex items-center gap-1">
                See all {total} in Monitoring <ArrowRight size={10} />
              </Link>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}

export function CategoriesWidget() {
  const { snapshot } = useSystemData();
  const categories = CATEGORY_WIDGETS.map(({ key, label, icon, color }) => {
    const cat = snapshot?.categories?.[key] || { online: 0, total: 0 };
    return {
      label,
      icon,
      color,
      online: cat.online || 0,
      count: (cat.online || 0) + (cat.offline || 0) + (cat.warning || 0),
      unchecked: cat.unknown || 0,
    };
  });

  return (
    <Card>
      <div className="p-5 h-full flex flex-col">
        <h3 className="text-xs font-semibold text-foreground mb-4 uppercase tracking-widest flex items-center gap-2">
          <Server size={12} className="text-primary" />
          System Categories
        </h3>
        <div className="space-y-2.5 flex-1 overflow-y-auto">
          {categories.map((cat) => (
            <div key={cat.label} className="flex items-center gap-3">
              <cat.icon size={13} style={{ color: cat.color, flexShrink: 0 }} />
              <div className="flex-1">
                <div className="flex justify-between text-[10px] mb-1.5">
                  <span className="text-foreground">{cat.label}</span>
                  <span className="text-muted-foreground" title={cat.unchecked ? `${cat.unchecked} more are in the inventory but not checked` : undefined}>
                    {cat.count ? `${cat.online} of ${cat.count} answering` : "none checked"}
                  </span>
                </div>
                <div className="h-1 rounded-full bg-secondary overflow-hidden">
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${cat.count ? (cat.online / cat.count) * 100 : 0}%` }}
                    transition={{ duration: 1, ease: "easeOut" }}
                    className="h-full rounded-full"
                    style={{ background: cat.color }}
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </Card>
  );
}

export function WanStatusWidget() {
  const { snapshot } = useSystemData();
  // The server's own ping to the internet: known even when the router can't be read.
  const internet = useDashboardSummary()?.wan;
  const wan = snapshot?.wan;
  const configured = !!wan?.configured;
  const link = wan?.selected;
  const live = configured && !wan.setupIssue;
  const internetStatus = internet?.status === "up" ? "online" : internet?.status === "down" ? "offline" : "unknown";
  const pulseStatus = live ? wan.status || "unknown" : internetStatus;
  const latencyMs = internet?.status === "up" && internet.lastMs != null
    ? Math.round(internet.lastMs)
    : link?.latencyMs ?? null;
  // The router's total when the traffic of this one link isn't known.
  const linkTraffic = link?.downloadMbps != null;
  const downloadMbps = live ? link?.downloadMbps ?? link?.routerDownloadMbps : null;
  const uploadMbps = live ? link?.uploadMbps ?? link?.routerUploadMbps : null;
  const showsTotal = live && !linkTraffic && downloadMbps != null;
  const speed = (mbps) => (mbps == null ? "—" : Number(mbps).toFixed(1));

  const rows = [
    ...(live
      ? [
          { label: "Provider", value: wan.isp || "—" },
          { label: "Public IP", value: wan.publicIp || "—", mono: true },
        ]
      : [{ label: "Internet", value: { online: "Connected", offline: "Not reachable", unknown: "Checking…" }[internetStatus] }]),
    {
      label: "Latency",
      value: latencyMs != null ? `${latencyMs} ms` : "—",
      good: latencyMs != null && latencyMs < 100,
    },
    ...(live ? [{ label: "Link", value: wan.name || "—" }] : []),
    { label: "Router", value: configured ? wan.routerName || "—" : "Not set up" },
  ];

  return (
    <Card>
      <div className="p-5 h-full flex flex-col">
        <h3 className="text-xs font-semibold text-foreground mb-4 uppercase tracking-widest flex items-center gap-2">
          <Globe size={12} className="text-primary" />
          WAN Connection
          <StatusPulse status={pulseStatus} />
        </h3>
        <div className="space-y-2.5 mb-4 flex-1">
          {rows.map((r) => (
            <div key={r.label} className="flex justify-between text-xs">
              <span className="text-muted-foreground">{r.label}</span>
              <span className={`font-medium ${r.mono ? "font-mono" : ""} ${r.good ? "text-green-400" : "text-foreground"}`}>
                {r.value}
              </span>
            </div>
          ))}
          {!live && (
            <p className="text-[11px] leading-snug text-muted-foreground">
              {wan?.setupIssue || "No WAN router chosen yet."}{" "}
              <Link to="/snmp?tab=wan" className="widget-no-drag text-primary hover:underline">Set up router</Link>
            </p>
          )}
          {showsTotal && <p className="text-[11px] text-muted-foreground">Speeds are the total for all links.</p>}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-lg p-3 text-center bg-primary/10 border border-primary/20">
            <ArrowDownToLine size={11} className="text-primary mx-auto mb-1" />
            <p className="text-base font-bold text-primary">{speed(downloadMbps)}</p>
            <p className="text-[9px] text-muted-foreground uppercase tracking-wider">Mbps ↓</p>
          </div>
          <div className="rounded-lg p-3 text-center bg-cyan-500/10 border border-cyan-500/20">
            <ArrowUpFromLine size={11} className="text-cyan-400 mx-auto mb-1" />
            <p className="text-base font-bold text-cyan-400">{speed(uploadMbps)}</p>
            <p className="text-[9px] text-muted-foreground uppercase tracking-wider">Mbps ↑</p>
          </div>
        </div>
      </div>
    </Card>
  );
}

function RangeToggle({ value, onChange }) {
  return (
    <div className="inline-flex rounded-md border border-border bg-secondary/40 p-0.5 widget-no-drag">
      {[["live", "Live 1 h"], ["day", "24 h"]].map(([v, label]) => (
        <button
          key={v}
          type="button"
          onClick={() => onChange(v)}
          className={`px-2 py-0.5 text-[10px] rounded ${value === v ? "bg-card text-foreground shadow" : "text-muted-foreground"}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

export function TrafficChartWidget() {
  const [range, setRange] = useState("live");
  const liveData = useDashboardLive(range === "live");
  const { snapshot, sources } = useSystemData();
  const equipmentById = new Map((sources?.equipment || []).map((e) => [e.id, e]));
  const switchProblems = (sources?.snmpSwitches?.profiles || [])
    .filter((p) => p.enabled !== false && p.lastPollError)
    .map((p) => `${equipmentById.get(p.equipmentId)?.name || "Switch"}: ${p.lastPollError}`);
  const dayTraffic = snapshot?.traffic?.length ? snapshot.traffic : emptyTrafficSeries();
  const liveTraffic = (liveData?.traffic || []).map((p) => ({ ...p, time: clockLabel(p.t) }));
  const traffic = range === "live" ? liveTraffic : dayTraffic;
  const live = range === "live" && liveData?.trafficNow ? liveData.trafficNow : snapshot?.trafficLive;
  const hasTraffic = range === "live" ? liveTraffic.some((p) => p.inMbps || p.outMbps) : snapshot?.trafficSource === "snmp";

  return (
    <Card>
      <div className="p-5 h-full flex flex-col">
        <div className="flex items-center justify-between mb-4 gap-2">
          <h3 className="text-xs font-semibold text-foreground uppercase tracking-widest flex items-center gap-2">
            <BarChart3 size={12} className="text-primary" />
            Network Traffic
          </h3>
          <div className="flex items-center gap-3 text-[10px] text-muted-foreground">
            <RangeToggle value={range} onChange={setRange} />
            {hasTraffic ? (
              <span className="font-medium text-foreground tabular-nums">
                {Number(live?.inMbps || 0).toFixed(1)} ↓ · {Number(live?.outMbps || 0).toFixed(1)} ↑ Mbps
              </span>
            ) : (
              <span>Waiting for switch counters</span>
            )}
          </div>
        </div>
        <div className="flex-1 min-h-0 relative">
          {!hasTraffic && (
            <p className="absolute inset-x-4 top-1/2 -translate-y-1/2 z-10 text-center text-[11px] text-muted-foreground">
              {switchProblems.length
                ? `No switch is reporting traffic yet. ${switchProblems.slice(0, 2).join(" ")}`
                : "No switch is reporting traffic yet. Add your switches with their SSH login in Core Network → Switches; traffic appears from the second poll (about a minute)."}
            </p>
          )}
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={traffic} margin={{ top: 4, right: 4, bottom: 0, left: -24 }}>
              <defs>
                <linearGradient id="gCyan" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#06b6d4" stopOpacity={0.35} />
                  <stop offset="100%" stopColor="#06b6d4" stopOpacity={0} />
                </linearGradient>
                <linearGradient id="gTeal" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#22d3ee" stopOpacity={0.3} />
                  <stop offset="100%" stopColor="#22d3ee" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(217 33% 17% / 0.8)" />
              <XAxis dataKey="time" tick={{ fontSize: 8, fill: "hsl(215 20% 45%)" }} interval="preserveStartEnd" minTickGap={30} />
              <YAxis tick={{ fontSize: 8, fill: "hsl(215 20% 45%)" }} unit="M" />
              <Tooltip content={<ChartTooltip />} />
              <Area isAnimationActive={false} type="monotone" dataKey="inMbps" stroke="#06b6d4" fill="url(#gCyan)" strokeWidth={1.5} name="In" unit=" Mbps" dot={false} />
              <Area type="monotone" dataKey="outMbps" stroke="#22d3ee" fill="url(#gTeal)" strokeWidth={1.5} name="Out" unit=" Mbps" dot={false} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>
    </Card>
  );
}

export function WanLatencyWidget() {
  const [range, setRange] = useState("live");
  const summary = useDashboardSummary();
  const liveData = useDashboardLive(range === "live");
  const wan = summary?.wan;
  const daySeries = wan?.series?.length ? wan.series : emptyWanLatencySeries();
  const liveSeries = (liveData?.wan || []).map((p) => ({ ...p, hour: clockLabel(p.t) }));
  const measured = (range === "live" ? liveSeries : daySeries).filter((p) => p.latency != null);
  const avg = measured.length ? Math.round(measured.reduce((a, p) => a + p.latency, 0) / measured.length) : null;
  const lost = range === "live" ? liveSeries.filter((p) => !p.up).length : 0;
  const latest = range === "live" ? liveSeries[liveSeries.length - 1] : null;

  return (
    <Card>
      <div className="p-5 h-full flex flex-col">
        <h3 className="text-xs font-semibold text-foreground uppercase tracking-widest flex items-center gap-2 mb-4">
          <Radio size={12} className="text-yellow-400" />
          WAN Latency
          <span className="ml-auto flex items-center gap-2 normal-case tracking-normal font-normal text-[10px] text-muted-foreground">
            {wan && (
              <span>
                {wan.status === "down"
                  ? `Internet not reachable (ping ${wan.target})`
                  : `Now ${Math.round(latest?.latency ?? wan.lastMs ?? 0)} ms${avg != null ? ` · ${range === "live" ? "hour" : "24 h"} avg ${avg} ms` : ""}${lost ? ` · ${lost} lost` : ""}`}
              </span>
            )}
            <RangeToggle value={range} onChange={setRange} />
          </span>
        </h3>
        <div className="flex-1 min-h-0 relative">
          {!measured.length && (
            <p className="absolute inset-x-4 top-1/2 -translate-y-1/2 z-10 text-center text-[11px] text-muted-foreground">
              {wan ? `Measuring the time to reach the internet (ping ${wan.target} every 15 seconds).` : "Loading…"}
            </p>
          )}
          <ResponsiveContainer width="100%" height="100%">
            {range === "live" ? (
              <LineChart data={liveSeries} margin={{ top: 4, right: 4, bottom: 0, left: -24 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(217 33% 17% / 0.8)" vertical={false} />
                <XAxis dataKey="hour" tick={{ fontSize: 8, fill: "hsl(215 20% 45%)" }} interval="preserveStartEnd" minTickGap={30} />
                <YAxis tick={{ fontSize: 8, fill: "hsl(215 20% 45%)" }} unit="ms" />
                <Tooltip content={<ChartTooltip />} />
                <ReferenceLine y={100} stroke="#fbbf24" strokeDasharray="4 2" strokeWidth={1} opacity={0.5} />
                <Line isAnimationActive={false} type="monotone" dataKey="latency" stroke="#06b6d4" strokeWidth={1.5} dot={false} connectNulls={false} name="Latency" unit=" ms" />
              </LineChart>
            ) : (
              <BarChart data={daySeries} margin={{ top: 4, right: 4, bottom: 0, left: -24 }} barSize={5}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(217 33% 17% / 0.8)" vertical={false} />
                <XAxis dataKey="hour" tick={{ fontSize: 8, fill: "hsl(215 20% 45%)" }} interval={5} />
                <YAxis tick={{ fontSize: 8, fill: "hsl(215 20% 45%)" }} unit="ms" />
                <Tooltip content={<ChartTooltip />} />
                <ReferenceLine y={100} stroke="#fbbf24" strokeDasharray="4 2" strokeWidth={1} opacity={0.5} />
                <Bar dataKey="latency" radius={[2, 2, 0, 0]} name="Latency" unit="ms"
                  shape={props => {
                    const { x, y, width, height, value } = props;
                    return <rect x={x} y={y} width={width} height={height} rx={2} ry={2}
                      fill={value > 100 ? "#f87171" : "#06b6d4"} opacity={0.8} />;
                  }}
                />
              </BarChart>
            )}
          </ResponsiveContainer>
        </div>
      </div>
    </Card>
  );
}

function StatRow({ label, value, valueClass = "text-foreground" }) {
  return (
    <div className="flex justify-between gap-2 text-xs">
      <span className="text-muted-foreground">{label}</span>
      <span className={`font-medium tabular-nums ${valueClass}`}>{value}</span>
    </div>
  );
}

export function LutronLightsWidget() {
  const {
    loading,
    lutronConnection,
    lightingProbe,
    lightingStats,
    lightingHouse,
  } = useSystemData();

  const hasHouse = (lightingHouse?.zones?.length || 0) > 0;
  const conn = lutronConnection;
  const probe = lightingProbe;
  const configured = !!(conn?.host);
  const liveEnabled = conn?.enabled !== false;

  let processorLabel = "Not configured";
  let processorDetail = "Add credentials in Lights and Shades.";
  let pulseStatus = "warning";

  if (configured && !liveEnabled) {
    processorLabel = "Mock / demo";
    processorDetail = `${conn.protocol === "leap" ? "LEAP" : "Telnet"} · ${conn.host}:${conn.port}`;
    pulseStatus = "warning";
  } else if (configured && probe?.success) {
    processorLabel = "Connected";
    processorDetail = probe.message || `${conn.host}:${conn.port}`;
    pulseStatus = "online";
  } else if (configured && probe) {
    processorLabel = "Offline";
    processorDetail = probe.message || probe.error || "Connection failed";
    pulseStatus = "offline";
  } else if (configured) {
    processorLabel = "Checking…";
    processorDetail = `${conn.host}:${conn.port}`;
  }

  return (
    <Card>
      <div className="p-5 h-full flex flex-col">
        <h3 className="text-xs font-semibold text-foreground mb-4 uppercase tracking-widest flex items-center gap-2">
          <Lightbulb size={12} className="text-amber-400" />
          Lutron lights
          <StatusPulse status={pulseStatus} />
        </h3>
        {loading && !lutronConnection ? (
          <div className="flex items-center justify-center flex-1 text-muted-foreground text-xs gap-2">
            <Loader2 size={14} className="animate-spin" />
            Loading…
          </div>
        ) : (
          <div className="space-y-3 flex-1 text-xs">
            <div>
              <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wide mb-1">
                Processor
              </p>
              <p className={`font-semibold ${pulseStatus === "online" ? "text-emerald-400" : pulseStatus === "offline" ? "text-red-400" : "text-foreground"}`}>
                {processorLabel}
              </p>
              <p className="text-[10px] text-muted-foreground mt-0.5 truncate">{processorDetail}</p>
            </div>
            <div className="rounded-lg bg-secondary/60 border border-border/60 p-2.5 space-y-1.5">
              <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wide">
                Lights
              </p>
              {hasHouse ? (
                <>
                  <StatRow label="On / total" value={`${lightingStats.on}/${lightingStats.total}`} valueClass="text-amber-400 font-bold" />
                  <div className="h-1 rounded-full bg-muted overflow-hidden mt-2">
                    <div
                      className="h-full rounded-full bg-amber-400"
                      style={{ width: lightingStats.total ? `${(lightingStats.on / lightingStats.total) * 100}%` : "0%" }}
                    />
                  </div>
                </>
              ) : (
                <p className="text-muted-foreground leading-relaxed">
                  Import a Lutron Integration Report to track zones.
                </p>
              )}
            </div>
            <Link to="/lighting" className="inline-flex items-center gap-1 text-[10px] text-primary hover:underline">
              Lights and Shades <ArrowRight size={10} />
            </Link>
          </div>
        )}
      </div>
    </Card>
  );
}

export function CiscoSwitchesWidget() {
  const { loading, ciscoSwitches, ciscoProbes, ciscoStats } = useSystemData();

  return (
    <Card>
      <div className="p-5 h-full flex flex-col">
        <h3 className="text-xs font-semibold text-foreground mb-4 uppercase tracking-widest flex items-center gap-2">
          <Cpu size={12} className="text-sky-400" />
          Cisco switches
          {ciscoStats.total > 0 && (
            <span className="ml-auto text-[9px] px-1.5 py-0.5 rounded-full bg-sky-500/10 text-sky-400 border border-sky-500/20">
              {ciscoStats.online}/{ciscoStats.total}
            </span>
          )}
        </h3>
        {loading && !ciscoSwitches.length ? (
          <div className="flex items-center justify-center flex-1 text-muted-foreground text-xs gap-2">
            <Loader2 size={14} className="animate-spin" />
            Loading…
          </div>
        ) : !ciscoSwitches.length ? (
          <div className="flex-1 text-xs text-muted-foreground">
            <p>No Cisco switches configured.</p>
            <Link to="/snmp?tab=switches" className="mt-3 inline-flex items-center gap-1 text-primary hover:underline">
              Core Network → Switches <ArrowRight size={10} />
            </Link>
          </div>
        ) : (
          <div className="space-y-3 flex-1 text-xs min-h-0">
            <StatRow label="Online" value={ciscoStats.online} valueClass="text-emerald-400" />
            <StatRow label="Offline" value={ciscoStats.offline} valueClass={ciscoStats.offline > 0 ? "text-amber-400" : "text-foreground"} />
            <div className="space-y-1.5 overflow-y-auto flex-1 min-h-0">
              {ciscoSwitches.map((sw) => {
                const probe = ciscoProbes[sw.host];
                const online = probe?.success || !!(sw.enabled && sw.lastConnectedAt && !sw.lastError);
                return (
                  <Link
                    key={sw.id}
                    to="/snmp?tab=switches"
                    className="flex items-center gap-2 py-1 rounded-lg hover:bg-secondary/40 px-1 -mx-1 transition-colors group"
                  >
                    <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${!sw.enabled ? "bg-muted-foreground/50" : online ? "bg-emerald-500" : "bg-red-500"}`} />
                    <span className="text-foreground truncate flex-1 group-hover:text-primary">
                      {sw.label || sw.system?.hostname || sw.host}
                    </span>
                    <span className="text-muted-foreground font-mono text-[10px] shrink-0">{sw.host}</span>
                  </Link>
                );
              })}
            </div>
            <Link to="/snmp?tab=switches" className="inline-flex items-center gap-1 text-[10px] text-primary hover:underline">
              Manage switches <ArrowRight size={10} />
            </Link>
          </div>
        )}
      </div>
    </Card>
  );
}

export function SystemLocationWidget() {
  const { publicIp, location, loading, error, refresh, hasCoords, mapCenter } = useSystemLocation({
    refreshIntervalMs: 15 * 60 * 1000,
  });

  return (
    <Card className="widget-no-drag">
      <div className="p-4 h-full flex flex-col min-h-0">
        <div className="flex items-start justify-between gap-2 mb-2">
          <h3 className="text-xs font-semibold text-foreground uppercase tracking-widest flex items-center gap-2">
            <MapPin size={12} className="text-sky-400" />
            System location
          </h3>
          <button
            type="button"
            onClick={refresh}
            disabled={loading}
            className="text-[10px] text-muted-foreground hover:text-foreground inline-flex items-center gap-1 shrink-0 disabled:opacity-50"
            title="Refresh location"
          >
            {loading ? (
              <Loader2 size={11} className="animate-spin" />
            ) : (
              <RefreshCw size={11} />
            )}
            Refresh
          </button>
        </div>

        {loading && !location ? (
          <div className="flex items-center justify-center flex-1 text-muted-foreground text-xs gap-2 min-h-[160px]">
            <Loader2 size={14} className="animate-spin" />
            Resolving location…
          </div>
        ) : (
          <>
            <p className="text-xs font-medium text-foreground truncate">
              {formatLocationLine(location)}
            </p>
            <p className="text-[10px] text-muted-foreground mt-0.5 mb-1 truncate">
              IP: {location?.ip || publicIp || "auto-detect"}
              {location?.isp ? ` · ${location.isp}` : ""}
            </p>
            <p className="text-[10px] text-muted-foreground mb-2">
              Approximate location from public IP
            </p>
            {error && !loading && (
              <p className="text-[10px] text-red-400 mb-2">{error}</p>
            )}
            <div className="flex-1 min-h-[160px] rounded-lg overflow-hidden border border-border">
              <SystemLocationMap
                latitude={location?.latitude}
                longitude={location?.longitude}
                hasCoords={hasCoords}
                center={mapCenter}
                compact
                zoom={10}
              />
            </div>
          </>
        )}
      </div>
    </Card>
  );
}

function weatherIconForCode(code) {
  const n = Number(code);
  if (n === 0 || n === 1) return Sun;
  if (n === 2 || n === 3) return Cloud;
  if (n === 45 || n === 48) return CloudFog;
  if (n >= 71 && n <= 77) return CloudSnow;
  if (n >= 85 && n <= 86) return CloudSnow;
  if (n >= 95 && n <= 99) return CloudLightning;
  if (n >= 51 && n <= 67) return CloudRain;
  if (n >= 80 && n <= 82) return CloudRain;
  return Cloud;
}

function formatTemp(c) {
  if (c == null || !Number.isFinite(Number(c))) return "—";
  return `${Math.round(Number(c))}°C`;
}

export function LiveWeatherWidget() {
  const { location, weather, loading, error, refresh } = useLiveWeather();
  const WeatherIcon = weatherIconForCode(weather?.weatherCode);

  return (
    <Card className="widget-no-drag">
      <div className="p-4 h-full flex flex-col min-h-0">
        <div className="flex items-start justify-between gap-2 mb-2">
          <h3 className="text-xs font-semibold text-foreground uppercase tracking-widest flex items-center gap-2">
            <Cloud size={12} className="text-sky-400" />
            Live weather
          </h3>
          <button
            type="button"
            onClick={refresh}
            disabled={loading}
            className="text-[10px] text-muted-foreground hover:text-foreground inline-flex items-center gap-1 shrink-0 disabled:opacity-50"
            title="Refresh weather"
          >
            {loading ? (
              <Loader2 size={11} className="animate-spin" />
            ) : (
              <RefreshCw size={11} />
            )}
            Refresh
          </button>
        </div>

        {loading && !weather ? (
          <div className="flex items-center justify-center flex-1 text-muted-foreground text-xs gap-2 min-h-[120px]">
            <Loader2 size={14} className="animate-spin" />
            Loading weather…
          </div>
        ) : weather?.success ? (
          <>
            <p className="text-[10px] text-muted-foreground truncate mb-2">
              {formatLocationLine(location)}
            </p>
            <div className="flex items-center gap-3 mb-3">
              <div className="w-12 h-12 rounded-xl bg-sky-500/10 ring-1 ring-sky-500/20 flex items-center justify-center flex-shrink-0">
                <WeatherIcon size={24} className="text-sky-300" />
              </div>
              <div>
                <p className="text-2xl font-bold text-foreground leading-none">
                  {formatTemp(weather.temperatureC)}
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  {weather.weatherLabel}
                </p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 text-[11px] text-muted-foreground flex-1">
              <div className="rounded-lg bg-muted/40 border border-border px-2 py-1.5">
                <span className="block text-[9px] uppercase tracking-wide">Feels like</span>
                <span className="text-foreground font-medium">
                  {formatTemp(weather.apparentTemperatureC)}
                </span>
              </div>
              <div className="rounded-lg bg-muted/40 border border-border px-2 py-1.5">
                <span className="block text-[9px] uppercase tracking-wide">Humidity</span>
                <span className="text-foreground font-medium">
                  {weather.humidityPct != null ? `${Math.round(weather.humidityPct)}%` : "—"}
                </span>
              </div>
              <div className="rounded-lg bg-muted/40 border border-border px-2 py-1.5">
                <span className="block text-[9px] uppercase tracking-wide">Wind</span>
                <span className="text-foreground font-medium">
                  {weather.windSpeedKmh != null
                    ? `${Math.round(weather.windSpeedKmh)} km/h`
                    : "—"}
                </span>
              </div>
              <div className="rounded-lg bg-muted/40 border border-border px-2 py-1.5">
                <span className="block text-[9px] uppercase tracking-wide">Today</span>
                <span className="text-foreground font-medium">
                  {formatTemp(weather.dailyHighC)} / {formatTemp(weather.dailyLowC)}
                </span>
              </div>
            </div>
            <p className="text-[9px] text-muted-foreground mt-2 pt-2 border-t border-border">
              Data by{" "}
              <a
                href="https://open-meteo.com/"
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary hover:underline"
              >
                Open-Meteo
              </a>
            </p>
          </>
        ) : (
          <div className="flex-1 text-xs text-muted-foreground min-h-[120px]">
            <p>{error || weather?.error || "Weather unavailable"}</p>
            <p className="mt-2 text-[10px]">
              Weather uses coordinates from the system location (public IP).
            </p>
          </div>
        )}
      </div>
    </Card>
  );
}

// Map widget IDs to components
export const WIDGET_COMPONENTS = {
  stats_grid: StatsGridWidget,
  alarms: AlarmsWidget,
  categories: CategoriesWidget,
  wan_status: WanStatusWidget,
  traffic_chart: TrafficChartWidget,
  wan_latency: WanLatencyWidget,
  lutron_lights: LutronLightsWidget,
  cisco_switches: CiscoSwitchesWidget,
  system_location: SystemLocationWidget,
  live_weather: LiveWeatherWidget,
};