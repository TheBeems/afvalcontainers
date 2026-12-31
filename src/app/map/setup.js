import { MAP_MAX_ZOOM } from '../config.js';

export function createMapContext() {
  const map = L.map('map', { preferCanvas: true });

  // Draw the village-wide circles underneath the selected container circles.
  const coverageOverviewPane = map.createPane('coverageOverviewPane');
  coverageOverviewPane.style.zIndex = 390;
  coverageOverviewPane.style.pointerEvents = 'none';

  // Custom panes keep route and selection overlays above markers without intercepting map clicks.
  map.createPane('houseMarkerPane');
  map.getPane('houseMarkerPane').style.zIndex = 410;

  map.createPane('resultMarkerPane');
  map.getPane('resultMarkerPane').style.zIndex = 420;
  map.getPane('resultMarkerPane').style.pointerEvents = 'none';

  map.createPane('routePane');
  map.getPane('routePane').style.zIndex = 425;
  map.getPane('routePane').style.pointerEvents = 'none';

  map.createPane('selectionMarkerPane');
  map.getPane('selectionMarkerPane').style.zIndex = 435;
  map.getPane('selectionMarkerPane').style.pointerEvents = 'none';

  const houseRenderer = L.canvas({ padding: 0.5, pane: 'houseMarkerPane' });
  const resultRenderer = L.canvas({ padding: 0.5, pane: 'resultMarkerPane' });
  const routeRenderer = L.canvas({ padding: 0.5, pane: 'routePane' });
  const selectionRenderer = L.canvas({ padding: 0.5, pane: 'selectionMarkerPane' });

  const houseLayer = L.layerGroup();
  const coverageOverviewLayer = L.featureGroup();
  const coverageLayer = L.featureGroup().addTo(map);
  const resultLayer = L.layerGroup().addTo(map);
  const routeLayer = L.layerGroup().addTo(map);
  const selectionLayer = L.layerGroup().addTo(map);
  const containerLayer = L.layerGroup().addTo(map);

  const mapInfoControl = L.control({ position: 'bottomleft' });
  const mapLegendControl = L.control({ position: 'bottomright' });
  const containerMarkerLegendControl = L.control({ position: 'bottomright' });
  const containerEditorControl = L.control({ position: 'topright' });

  const remote=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: MAP_MAX_ZOOM,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>-bijdragers'
  });
  const local=L.tileLayer('/data/research/tiles/{z}-{x}-{y}.png',{
    minNativeZoom:14,maxNativeZoom:17,maxZoom:MAP_MAX_ZOOM,
    bounds:[[52.7097,4.7187],[52.7362,4.7598]],
    attribution:'BRT © Kadaster via PDOK · CC BY 4.0 · © OpenStreetMap-bijdragers'
  });
  function background(){
    const other=document.body.classList.contains('other-place');
    map.removeLayer(other?local:remote);
    (other?remote:local).addTo(map);
  }
  new MutationObserver(background).observe(document.body,{attributeFilter:['class']});
  background();

  return {
    map,
    houseRenderer,
    resultRenderer,
    routeRenderer,
    selectionRenderer,
    houseLayer,
    coverageOverviewLayer,
    coverageLayer,
    resultLayer,
    routeLayer,
    selectionLayer,
    containerLayer,
    mapInfoControl,
    mapLegendControl,
    containerMarkerLegendControl,
    containerEditorControl
  };
}
