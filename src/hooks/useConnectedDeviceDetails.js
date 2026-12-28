import { useEffect, useState } from "react";
import { connectedDeviceDetails } from "@/api/standaloneApi";
import { isDemoModeActive } from "@/lib/platformMode";

const EMPTY = { snapshot: null, details: {} };

/**
 * Addresses, names and makers for the devices on a switch. Pass `host` to
 * cover everything the switch has learned, and/or specific `macs`. Asks again
 * whenever `refreshKey` changes, and keeps the last answer if a refresh fails.
 */
export function useConnectedDeviceDetails({ host, macs, refreshKey, enabled = true }) {
  const target = `${host || ""}|${(macs || []).join(",")}`;
  const [state, setState] = useState({ target: null, data: EMPTY, loading: false, error: null });
  const active = enabled && !isDemoModeActive() && target !== "|";

  useEffect(() => {
    if (!active) return undefined;
    let cancelled = false;
    const [forHost, forMacs] = target.split("|");
    setState((s) => ({ target, data: s.target === target ? s.data : EMPTY, loading: true, error: null }));
    connectedDeviceDetails({ host: forHost || undefined, macs: forMacs ? forMacs.split(",") : [] })
      .then((data) => !cancelled && setState({ target, data: { ...EMPTY, ...data }, loading: false, error: null }))
      .catch((err) => !cancelled && setState((s) => ({ ...s, loading: false, error: err.message })));
    return () => {
      cancelled = true;
    };
  }, [active, target, refreshKey]);

  const current = active && state.target === target;
  return {
    ...(current ? state.data : EMPTY),
    loading: active && (!current || state.loading),
    error: current ? state.error : null,
  };
}
