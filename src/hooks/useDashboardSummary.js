import { useEffect, useState } from "react";
import { dashboardSummary } from "@/api/standaloneApi";

const REFRESH_MS = 30_000;
let cache = null;
let inflight = null;
const listeners = new Set();

async function refresh() {
  if (inflight) return inflight;
  inflight = dashboardSummary()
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

/** Live dashboard figures from the server's ping checks; shared by every widget. */
export function useDashboardSummary() {
  const [data, setData] = useState(cache);
  useEffect(() => {
    listeners.add(setData);
    refresh();
    const id = setInterval(refresh, REFRESH_MS);
    return () => {
      listeners.delete(setData);
      clearInterval(id);
    };
  }, []);
  return data;
}
