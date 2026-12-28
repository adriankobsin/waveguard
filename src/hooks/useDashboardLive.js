import { useEffect, useState } from "react";
import { dashboardLive } from "@/api/standaloneApi";

const REFRESH_MS = 10_000;
let cache = null;
let inflight = null;
const listeners = new Set();

function refresh() {
  if (inflight) return inflight;
  inflight = dashboardLive(60)
    .then((data) => {
      cache = data;
      listeners.forEach((fn) => fn(data));
      return data;
    })
    .catch(() => cache)
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

/** Last hour of switch traffic and internet latency, refreshed every 10 seconds. */
export function useDashboardLive(enabled = true) {
  const [data, setData] = useState(cache);
  useEffect(() => {
    if (!enabled) return undefined;
    listeners.add(setData);
    refresh();
    const id = setInterval(refresh, REFRESH_MS);
    return () => {
      listeners.delete(setData);
      clearInterval(id);
    };
  }, [enabled]);
  return data;
}

export function clockLabel(t) {
  const d = new Date(t);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}
