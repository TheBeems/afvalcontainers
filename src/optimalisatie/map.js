import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import './style.css';
import { MAP_MAX_ZOOM } from '../app/config.js';
import { escapeHtml } from '../shared/html.js';

const byId = id => document.getElementById(id);
const count = n => n.toLocaleString('nl-NL');
const meters = n => n.toFixed(1).replace('.', ',') + ' m';
const color = key => getComputedStyle(document.documentElement).getPropertyValue('--' + key).trim();

function describe({ sites, houses, proof, date }) {
  const fixed = sites.filter(s => s.fixed).length;
  const added = sites.length - fixed;
  const distances = houses.map(h => Math.min(...h.fixed.concat(h.added).map(pair => pair[1])));
  const average = distances.reduce((sum, d) => sum + d, 0) / houses.length;
  const existing = houses.filter(h => h.fixed.length).length;
  byId('fixed-count').textContent = fixed;
  byId('added-count').textContent = added;
  byId('total-count').textContent = sites.length;
  byId('result').textContent = `Met ${sites.length} locaties zijn alle ${count(houses.length)} woonadressen gedekt.`;
  byId('method').textContent = `We gebruiken de ${count(houses.length)} BAG-woonadressen van de dorpskaart van ${new Date(date).toLocaleDateString('nl-NL', { dateStyle: 'long' })}. De bestaande locaties bereiken al ${count(existing)} adressen. Ook woonadressen bij privécontainers tellen mee.`;
  byId('distances').textContent = `Met alle ${sites.length} locaties is de gemiddelde afstand tot de dichtstbijzijnde locatie ${meters(average)} en de grootste afstand ${meters(Math.max(...distances))}. We hebben de punten lokaal verschoven om de gemiddelde afstand te verkleinen. Andere indelingen zijn mogelijk.`;
  byId('proof').textContent = `Aan ${proof.count} adressen buiten de bestaande cirkels hebben we samen ${proof.total} punten toegekend. We hebben gecontroleerd dat geen enkele cirkel van 150 meter meer dan ${proof.limit} punten kan bevatten. Met ${added - 1} nieuwe cirkels kom je dus hooguit op ${(added - 1) * proof.limit} punten. De kaart laat zien dat het met ${added} wel lukt.`;
  document.querySelector('.equation').hidden = false;
}

function siteLayers(map, sites, radius) {
  const bounds = L.latLngBounds([]);
  const layers = sites.map(s => {
    const position = [s.lat, s.lon];
    const title = s.fixed ? s.label + ' · ' + s.address : 'Rekenpunt ' + s.label;
    const circle = L.circle(position, {
      radius, color: color(s.fixed ? 'blue' : 'green'), weight: 1.6,
      opacity: .9, fillOpacity: .19, interactive: false
    }).addTo(map);
    bounds.extend(L.latLng(position).toBounds(2 * radius));
    const icon = L.divIcon({
      className: 'pin ' + (s.fixed ? 'fixed' : 'added'),
      html: escapeHtml(s.label), iconSize: null
    });
    const marker = L.marker(position, { icon, title }).addTo(map);
    return { marker, circle, title };
  });
  const compact = () => byId('map').classList.toggle('compact', map.getZoom() < 14.8);
  map.on('zoomend', compact);
  const reset = () => {
    map.closePopup();
    map.fitBounds(bounds, { padding: [24, 34], animate: false });
  };
  byId('reset').disabled = false;
  byId('reset').addEventListener('click', reset);
  reset();
  compact();
  return layers;
}

function renderMap({ sites, houses, radius }) {
  const map = L.map('map', { preferCanvas: true, zoomSnap: .1, zoomControl: false });
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: MAP_MAX_ZOOM,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>-bijdragers'
  }).addTo(map);
  L.control.zoom({ zoomInTitle: 'Inzoomen', zoomOutTitle: 'Uitzoomen' }).addTo(map);
  L.control.scale({ imperial: false }).addTo(map);
  const layers = siteLayers(map, sites, radius);
  const points = L.layerGroup().addTo(map);
  const colors = { one: color('one'), overlap: color('overlap'), outside: color('outside') };

  function update(event) {
    if (event?.target.id === 'circles') {
      for (const { circle, marker } of layers) {
        if (event.target.checked && map.hasLayer(marker)) circle.addTo(map).bringToBack();
        else circle.remove();
      }
      return;
    }
    map.closePopup();
    const fixed = byId('fixed').checked;
    const added = byId('added').checked;
    const filter = byId('addresses').value;
    const totals = { one: 0, overlap: 0, outside: 0 };
    const stats = sites.map(() => ({ all: 0, unique: 0 }));
    points.clearLayers();
    for (const h of houses) {
      const hits = (fixed ? h.fixed : []).concat(added ? h.added : []).sort((a, b) => a[1] - b[1]);
      const type = hits.length === 0 ? 'outside' : hits.length === 1 ? 'one' : 'overlap';
      totals[type]++;
      for (const [i] of hits) {
        stats[i].all++;
        if (hits.length === 1) stats[i].unique++;
      }
      if (filter !== 'all' && filter !== type) continue;
      const dot = L.circleMarker([h.lat, h.lon], {
        radius: type === 'outside' || filter !== 'all' ? 3 : 1.9,
        stroke: false, fillColor: colors[type], fillOpacity: .87
      });
      dot.bindPopup(() => {
        const lines = hits.map(([i, d]) => escapeHtml(layers[i].title) + ' · ' + meters(d));
        return '<strong>' + escapeHtml(h.address) + '</strong><br>' +
          (lines.join('<br>') || 'Geen getoonde locatie binnen 150 meter');
      });
      points.addLayer(dot);
    }
    layers.forEach(({ marker, circle, title }, i) => {
      const s = sites[i];
      const show = s.fixed ? fixed : added;
      if (show && byId('circles').checked) circle.addTo(map).bringToBack();
      else circle.remove();
      if (!show) return marker.remove();
      marker.addTo(map);
      marker.getElement().setAttribute('aria-label', title);
      if (s.fixed) marker.getElement().dataset.short = s.label.slice(-2);
      marker.bindPopup(`<strong>${escapeHtml(title)}</strong><br>
        ${stats[i].all} adressen binnen 150 m<br>${stats[i].unique} alleen bij deze locatie<br>
        ${s.lat.toFixed(6)}, ${s.lon.toFixed(6)}`);
    });
    for (const [key, total] of Object.entries(totals)) byId(key).textContent = count(total);
    byId('covered').textContent = count(houses.length - totals.outside) + ' van ' + count(houses.length);
    byId('covered-bar').style.width = 100 * totals.one / houses.length + '%';
    byId('overlap-bar').style.width = 100 * totals.overlap / houses.length + '%';
  }
  const controls = document.querySelector('fieldset');
  controls.addEventListener('change', update);
  controls.disabled = false;
  update();
}

async function start() {
  const response = await fetch('./coverage.json');
  if (!response.ok) throw new Error('Dekking kon niet worden geladen.');
  const data = await response.json();
  describe(data);
  renderMap(data);
  byId('status').hidden = true;
}

start().catch(error => {
  byId('status').textContent = 'Kaart laden mislukt. Vernieuw de pagina om het opnieuw te proberen.';
  console.error(error);
});
