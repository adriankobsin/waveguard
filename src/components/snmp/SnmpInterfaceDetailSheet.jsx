import { Link } from "react-router-dom";
import {
  EthernetPort,
  Loader2,
  Zap,
  ExternalLink,
  Server,
  Monitor,
} from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { Badge } from "@/components/ui/badge";
import { ConnectedDeviceList } from "@/components/cisco/ConnectedDeviceCard";
import { useConnectedDeviceDetails } from "@/hooks/useConnectedDeviceDetails";
import { portKey } from "@/lib/av/avFlowModel";
import { buildConnectedDevices } from "@/lib/network/connectedDevices";
import { resolveConnectedEquipment } from "@/lib/snmp/resolveConnectedEquipment";
import { formatSpeedMbps } from "@/lib/snmp/snmpAnalytics";

const STATUS_BADGE = {
  up: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
  down: "bg-red-500/15 text-red-400 border-red-500/30",
  disabled: "bg-secondary text-muted-foreground",
  unknown: "bg-secondary text-muted-foreground",
};

function DetailRow({ label, value, mono = false, className = "" }) {
  if (value == null || value === "") return null;
  return (
    <div className={`flex justify-between gap-4 py-2 border-b border-border/50 last:border-0 ${className}`}>
      <span className="text-xs text-muted-foreground shrink-0">{label}</span>
      <span className={`text-xs text-foreground text-right break-all ${mono ? "font-mono" : "font-medium"}`}>
        {value}
      </span>
    </div>
  );
}

function Section({ title, icon: Icon, children }) {
  return (
    <div className="rounded-xl border border-border bg-card/40 overflow-hidden">
      <div className="px-4 py-2.5 border-b border-border/60 flex items-center gap-2">
        {Icon && <Icon size={14} className="text-primary" />}
        <h4 className="text-xs font-semibold uppercase tracking-wide text-foreground">{title}</h4>
      </div>
      <div className="px-4 py-1">{children}</div>
    </div>
  );
}

/** Devices on this port, from the switch's live tables when WaveGuard has its login, else from the last poll. */
function connectedDevicesOnPort({ port, connected, equipmentList, lookup }) {
  const onPort = (row) => portKey(row.port) === portKey(port.name);
  const live = lookup.snapshot;
  const macs = (live?.macs || []).filter(onPort);
  const neighbors = {
    lldp: (live?.neighbors?.lldp || []).filter(onPort),
    cdp: (live?.neighbors?.cdp || []).filter(onPort),
  };
  if (!macs.length && !neighbors.lldp.length && !neighbors.cdp.length && port.macAddr) {
    macs.push({ port: port.name, mac: port.macAddr, vlan: port.vlan });
  }
  // A record matched by name has no MAC of its own, so tie it to the only MAC on the port.
  const equipment = connected && !connected.mac && macs.length === 1
    ? equipmentList.map((e) => (e.id === connected.id ? { ...e, mac: macs[0].mac } : e))
    : equipmentList;
  return buildConnectedDevices({ snapshot: { macs, neighbors }, equipment, details: lookup.details })[0]?.devices || [];
}

export default function SnmpInterfaceDetailSheet({
  open,
  onOpenChange,
  port,
  sw,
  equipmentList = [],
  testingPort,
  onTestPort,
}) {
  const lookup = useConnectedDeviceDetails({
    host: sw?.ip,
    macs: port?.macAddr ? [port.macAddr] : [],
    refreshKey: sw?.lastPollAt,
    enabled: open && !!port,
  });
  if (!port) return null;

  const connected = resolveConnectedEquipment(equipmentList, port);
  const devices = connectedDevicesOnPort({ port, connected, equipmentList, lookup });
  const status = port.status || "unknown";
  const poeLabel =
    port.poeWatts != null
      ? `${port.poeWatts} W${port.poeStatus ? ` (${port.poeStatus})` : ""}`
      : null;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-lg overflow-y-auto">
        <SheetHeader className="text-left pr-8">
          <SheetTitle className="flex items-center gap-2 flex-wrap">
            <EthernetPort size={18} className="text-primary" />
            {port.name || `Interface ${port.index}`}
          </SheetTitle>
          <SheetDescription className="text-left">
            {sw?.displayName}
            {sw?.ip ? ` · ${sw.ip}` : ""}
          </SheetDescription>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <Badge variant="outline" className={STATUS_BADGE[status] || STATUS_BADGE.unknown}>
              {(status || "unknown").toUpperCase()}
            </Badge>
            {port.isUplink && (
              <Badge variant="outline" className="text-cyan-400 border-cyan-500/30">
                Uplink
              </Badge>
            )}
            {port.slotEmpty && (
              <Badge variant="outline" className="text-muted-foreground">
                Awaiting poll
              </Badge>
            )}
          </div>
        </SheetHeader>

        <div className="mt-6 space-y-4">
          <Section title="Interface" icon={EthernetPort}>
            <DetailRow label="Index" value={port.index} mono />
            <DetailRow label="Name" value={port.name} mono />
            <DetailRow label="Alias" value={port.ifAlias} />
            <DetailRow label="Oper status" value={(port.status || "unknown").toUpperCase()} />
            <DetailRow label="Speed" value={formatSpeedMbps(port.speedMbps || port.speed)} />
            <DetailRow label="MTU" value={port.mtu ?? 1500} />
            <DetailRow label="VLAN" value={port.vlan != null ? String(port.vlan) : null} />
            <DetailRow label="Inbound" value={`${(port.inMbps || 0).toFixed(1)} Mbps`} />
            <DetailRow label="Outbound" value={`${(port.outMbps || 0).toFixed(1)} Mbps`} />
            {port.inOctets != null && (
              <DetailRow label="In octets" value={String(port.inOctets)} mono />
            )}
            {port.outOctets != null && (
              <DetailRow label="Out octets" value={String(port.outOctets)} mono />
            )}
            <DetailRow label="PoE" value={poeLabel} />
            {port.portRole && <DetailRow label="Port role" value={port.portRole} />}
          </Section>

          {port.meta && (
            <Section title="WAN / cellular" icon={Server}>
              <DetailRow label="Type" value={port.meta.type} />
              <DetailRow label="Public IP" value={port.meta.publicIp} mono />
              <DetailRow
                label="Signal"
                value={
                  port.meta.signalDbm != null ? `${port.meta.signalDbm} dBm` : null
                }
              />
              <DetailRow label="Carrier" value={port.meta.carrier} />
              <DetailRow
                label="VPN"
                value={
                  port.meta.vpnUp == null ? null : port.meta.vpnUp ? "Connected" : "Down"
                }
              />
            </Section>
          )}

          <Section title={devices.length > 1 ? "Connected devices" : "Connected device"} icon={Monitor}>
            <div className="py-3 space-y-3">
              {devices.length > 0 ? (
                <ConnectedDeviceList key={port.name} devices={devices} loading={lookup.loading} />
              ) : connected ? (
                <div>
                  <DetailRow label="Name" value={connected.name} />
                  <DetailRow label="IP address" value={connected.ip} mono />
                  <DetailRow label="MAC address" value={connected.mac} mono />
                  <DetailRow label="Make" value={connected.make || connected.vendor} />
                  <DetailRow label="Model" value={connected.model} mono />
                  <DetailRow label="Category" value={connected.category} />
                  <DetailRow label="Serial" value={connected.serial} mono />
                  <DetailRow label="Location" value={connected.location} />
                  <DetailRow label="Status" value={connected.status} />
                  <DetailRow label="Firmware" value={connected.firmware || connected.firmwareVersion} />
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">
                  {lookup.loading ? "Looking up devices…" : port.connectedDevice || "No device seen on this interface."}
                </p>
              )}
              {lookup.error && <p className="text-xs text-amber-400">Couldn&apos;t look up IP addresses: {lookup.error}</p>}
              {(connected || devices.some((d) => d.equipmentId)) && (
                <Link to="/equipment" className="inline-flex items-center gap-1.5 text-xs text-primary hover:underline">
                  <ExternalLink size={12} /> Open in Equipment
                </Link>
              )}
            </div>
          </Section>

          {sw?.lastPoll?.trafficHistory?.length > 0 && (
            <Section title="Switch context" icon={Server}>
              <DetailRow
                label="Last fleet poll"
                value={sw.lastPollAt ? new Date(sw.lastPollAt).toLocaleString() : "—"}
              />
              <DetailRow label="SysName" value={sw.sysName} mono />
            </Section>
          )}

          <button
            type="button"
            onClick={onTestPort}
            disabled={testingPort || port.slotEmpty}
            className="w-full flex items-center justify-center gap-2 text-sm border border-border rounded-xl px-4 py-2.5 hover:bg-secondary/40 disabled:opacity-50"
          >
            {testingPort ? <Loader2 size={14} className="animate-spin" /> : <Zap size={14} />}
            Test interface
          </button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
