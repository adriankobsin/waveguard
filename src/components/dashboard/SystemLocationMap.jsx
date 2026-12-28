import { Suspense, lazy, useEffect, useState } from "react";
import { AttributionControl, MapContainer, Marker, useMap } from "react-leaflet";
import L from "leaflet";
import markerIcon2x from "leaflet/dist/images/marker-icon-2x.png";
import markerIcon from "leaflet/dist/images/marker-icon.png";
import markerShadow from "leaflet/dist/images/marker-shadow.png";
import { useTheme } from "@/contexts/ThemeContext";

// MapLibre is large, so it is only fetched when a map is shown.
const VectorBaseLayer = lazy(() => import("./VectorBaseLayer"));

const STATUS_MESSAGES = {
  offline: "Map unavailable: the map server can't be reached. Retrying…",
  unsupported: "Map unavailable: this browser has no WebGL support.",
};

const defaultIcon = L.icon({
  iconUrl: markerIcon,
  iconRetinaUrl: markerIcon2x,
  shadowUrl: markerShadow,
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowSize: [41, 41],
});
L.Marker.prototype.options.icon = defaultIcon;

function MapViewUpdater({ latitude, longitude, zoom = 11, active }) {
  const map = useMap();
  useEffect(() => {
    if (!active) return;
    map.invalidateSize();
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return;
    map.setView([latitude, longitude], zoom, { animate: false });
  }, [map, latitude, longitude, zoom, active]);
  return null;
}

/**
 * Leaflet map for system geolocation. Supports compact (widget) and full-page layouts.
 */
export default function SystemLocationMap({
  latitude,
  longitude,
  hasCoords,
  center,
  zoom = 11,
  active = true,
  compact = false,
  className = "",
}) {
  const { theme } = useTheme();
  const [status, setStatus] = useState("loading");
  const mapCenter = hasCoords ? [latitude, longitude] : center || [51.505, -0.09];
  const mapZoom = hasCoords ? zoom : 3;

  return (
    <div className="relative h-full w-full">
      <MapContainer
        center={mapCenter}
        zoom={mapZoom}
        scrollWheelZoom={!compact}
        dragging={!compact}
        zoomControl={!compact}
        attributionControl={false}
        className={`h-full w-full z-0 ${className}`}
        style={{ minHeight: compact ? "140px" : "360px", background: "hsl(var(--muted))" }}
      >
        {/* prefix={false} drops Leaflet's own logo and link; the map data credits stay. */}
        <AttributionControl prefix={false} />
        <Suspense fallback={null}>
          <VectorBaseLayer theme={theme} onStatus={setStatus} />
        </Suspense>
        {hasCoords && (
          <>
            <Marker position={[latitude, longitude]} />
            <MapViewUpdater
              latitude={latitude}
              longitude={longitude}
              zoom={mapZoom}
              active={active}
            />
          </>
        )}
      </MapContainer>
      {STATUS_MESSAGES[status] && (
        <p className="absolute inset-x-0 top-0 z-10 bg-background/80 px-2 py-1 text-center text-[10px] text-muted-foreground">
          {STATUS_MESSAGES[status]}
        </p>
      )}
    </div>
  );
}
