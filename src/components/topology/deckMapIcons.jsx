import {
  AirVent, Box, Cctv, Cpu, EthernetPort, LayoutGrid, Lightbulb, MonitorPlay, Network, Phone, Rows3,
  SatelliteDish, Server, Speaker, Tablet, Tv, Wifi, Zap,
} from "lucide-react";

/** Square box with a cable leaving each side, as drawn on electrical plans. */
function JunctionBox({ size = 24, ...props }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <rect x="6" y="6" width="12" height="12" rx="1.5" />
      <path d="M12 2v4M12 18v4M2 12h4M18 12h4" />
      <circle cx="12" cy="12" r="1.8" fill="currentColor" stroke="none" />
    </svg>
  );
}

const ICONS = {
  wifi: Wifi, av: MonitorPlay, display: Tv, speaker: Speaker, touch: Tablet, light: Lightbulb, keypad: LayoutGrid,
  junction: JunctionBox, camera: Cctv, switch: Network, outlet: EthernetPort, patch: Rows3, phone: Phone,
  processor: Cpu, server: Server, power: Zap, antenna: SatelliteDish, hvac: AirVent, other: Box,
};

export function TypeIcon({ icon, ...props }) {
  const Icon = ICONS[icon] || Box;
  return <Icon aria-hidden="true" {...props} />;
}

export const STATUS = {
  online: { dot: "#22c55e", label: "Online" },
  warning: { dot: "#f59e0b", label: "Warning" },
  offline: { dot: "#ef4444", label: "Offline" },
  unknown: { dot: "#64748b", label: "Not monitored" },
};

export const statusOf = (device) => STATUS[device?.status] || STATUS.unknown;
