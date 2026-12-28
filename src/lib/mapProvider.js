/**
 * Base map provider: OpenFreeMap (https://openfreemap.org).
 * Free for commercial use, with no API key or request limit.
 * Do not point this at tile.openstreetmap.org: those volunteer-run servers block apps that send
 * no Referer, and WaveGuard deliberately withholds it (Referrer-Policy: same-origin).
 */
export const MAP_STYLES = {
  dark: "https://tiles.openfreemap.org/styles/dark",
  light: "https://tiles.openfreemap.org/styles/positron",
};

export const MAP_ATTRIBUTION =
  '<a href="https://openfreemap.org" target="_blank" rel="noopener noreferrer">OpenFreeMap</a> ' +
  '&copy; <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener noreferrer">OpenMapTiles</a> ' +
  'Data from <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>';
