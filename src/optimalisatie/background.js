import L from 'leaflet';
import { MAP_MAX_ZOOM } from '../app/config.js';

export function addBackground(map) {
  const tiles = new URL('/data/research/tiles/', location.origin);
  L.tileLayer(tiles.href + '{z}-{x}-{y}.png', {
    minNativeZoom: 14, maxNativeZoom: 17, maxZoom: MAP_MAX_ZOOM,
    bounds: [[52.7097, 4.7187], [52.7362, 4.7598]],
    attribution: 'BRT © Kadaster via PDOK · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a> · <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap-bijdragers</a>'
  }).addTo(map);
  map.setMaxBounds([[52.706, 4.713], [52.742, 4.764]]);
}
