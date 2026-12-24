import { useEffect, useState } from "react";
import { useMap } from "react-leaflet";
import { maplibreGL } from "@maplibre/maplibre-gl-leaflet";
import { setWorkerUrl } from "maplibre-gl";
// Plain ?url, not ?worker&url: Vite's re-bundled worker fails at runtime with "e is not defined".
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import "maplibre-gl/dist/maplibre-gl.css";
import { MAP_STYLES, MAP_ATTRIBUTION } from "@/lib/mapProvider";

setWorkerUrl(workerUrl);

const RETRY_MS = 60_000;

/** Draws the vector base map under the Leaflet markers, retrying while the provider is unreachable. */
export default function VectorBaseLayer({ theme, onStatus }) {
  const map = useMap();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let retryTimer;
    let ready = false;
    let layer = null;
    const fail = (status) => {
      onStatus(status);
      if (status === "offline" && !retryTimer) {
        retryTimer = setTimeout(() => setAttempt((n) => n + 1), RETRY_MS);
      }
    };

    try {
      layer = maplibreGL({
        style: MAP_STYLES[theme] || MAP_STYLES.dark,
        attributionControl: { customAttribution: MAP_ATTRIBUTION },
      }).addTo(map);
      const glMap = layer.getMaplibreMap();
      glMap.on("load", () => {
        ready = true;
        clearTimeout(retryTimer);
        onStatus("ready");
      });
      // Errors after the first load are single missing tiles; MapLibre handles those itself.
      glMap.on("error", ({ error }) => {
        if (ready) return;
        console.warn("[SystemLocationMap] map failed to load:", error);
        fail("offline");
      });
    } catch (err) {
      console.warn("[SystemLocationMap] map could not start:", err);
      fail("unsupported");
    }

    return () => {
      clearTimeout(retryTimer);
      if (layer?.getMaplibreMap()) map.removeLayer(layer);
    };
  }, [map, theme, attempt, onStatus]);

  return null;
}
