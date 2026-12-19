import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import './compare.css';
import { escapeHtml } from '../../shared/html.js';
import { RESIDENTIAL_RADIUS_METERS } from '../../shared/coverage.js';
import { addBackground } from '../background.js';

const stages = [
  ['1', 'Alleen de straal', 'De 150-metercirkels dekken alle woonadressen. Hier tellen wegen, sloten en de beschikbare ruimte nog niet mee.'],
  ['2', 'Wat verandert er door lopen?', 'Dezelfde punten als in fase 1. We toetsen nu ook de route over wegen en paden. Kies een andere meetwijze om het effect van de aansluitstukken te zien.'],
  ['3', 'Opnieuw spreiden op wegen en paden', 'Nieuwe punten liggen nu op het loopnetwerk. Voor volledige dekking is met aansluitstukken één extra plek nodig ten opzichte van meten op het netwerk.'],
  ['3b', 'Maximaal 1% uitzonderingen', 'We laten maximaal 25 adressen buiten één of beide grenzen vallen. De eerste indeling houdt de loopafstand voor iedereen binnen 275 meter.'],
  ['3c', 'De Huisweid buiten de telling', 'Zeven adressen houden in dit scenario de grijze bak. De eerste twee indelingen houden ook het geschatte terrein vrij van nieuwe punten.'],
  ['4', 'Ruimte en capaciteit', 'We zoeken naast de rijbaan, met afstand tot ingetekende gebouwen en obstakels. Vergelijk ook wat er gebeurt als punt 3 bij De Fuik vervalt.'],
  ['5', 'Maatwerk aan huis', 'Wat als enkele woningen hun grijze bak houden? De gekozen adressen zijn een rekenvoorbeeld.'],
  ['6', 'Gemeentelijst en eigen plan', 'Eigen berekening met de voorlopige locaties van Schagen. Vergelijk ook de lijst met WH33–35 erbij en het plan uit fase 5. De ondergrond telt vanaf fase 7 mee.'],
  ['7', 'Wat ligt er onder de grond?', 'De kleur van elk nieuw punt toont de afstand tot de dichtstbijzijnde openbare kaartlijn voor stroom, gas of riolering. De werkelijke ligging en diepte zijn onzeker.']
];
const el = id => document.getElementById(id);
const fmt = n => n.toLocaleString('nl-NL');
const meters = n => n.toFixed(1).replace('.', ',') + ' m';
const signed = n => n > 0 ? '+' + n : String(n);
const colors = { fixed: '#195db2', added: '#007557', outside: '#cd6500', far: '#bf1535', previous: '#792d99' };
const map = L.map('map', { preferCanvas: true, zoomSnap: .1, zoomControl: false });
addBackground(map);
L.control.zoom({ zoomInTitle: 'Inzoomen', zoomOutTitle: 'Uitzoomen' }).addTo(map);
const layers = Object.fromEntries(['circles', 'ghost', 'sites'].map(key => [key, L.layerGroup().addTo(map)]));
let catalog, current, previous, bounds;
const markers = [];

const bands = ['tot en met 2 m', 'meer dan 2 t/m 5 m', 'meer dan 5 m'];
const pos = p => [p.lat, p.lon];
const siteName = p => (p.label.startsWith('WH') ? p.label : 'Punt ' + p.label) + (p.name ? ' · ' + p.name : '');
const balanced = () => el('balance').checked;

async function get(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error('Bestand ontbreekt: ' + url);
  return response.json();
}

function reset() {
  map.closePopup();
  el('spot').value = '';
  map.fitBounds(bounds, { padding: [18, 54], animate: false });
}

function drawGhost() {
  layers.ghost.clearLayers();
  if (!previous || !el('ghost').checked) return;
  for (const p of previous.points.filter(p => !p.fixed)) {
    L.circleMarker(pos(p), { radius: 16, weight: 3, color: colors.previous, dashArray: '5 3', fill: false, interactive: false }).addTo(layers.ghost);
  }
}

function drawSites() {
  layers.sites.clearLayers();
  layers.circles.clearLayers();
  markers.length = 0;
  el('spot').replaceChildren(new Option('Kies een locatie', ''));
  current.points.forEach((p, i) => {
    const kind = p.fixed ? 'fixed' : 'added';
    const title = siteName(p) + (p.band == null ? '' : ' · ' + bands[p.band]);
    L.circle(pos(p), { radius: RESIDENTIAL_RADIUS_METERS, color: colors[kind], weight: 1.5, fillOpacity: .12, interactive: false }).addTo(layers.circles);
    const amount = balanced() ? p.assigned : p.load;
    const label = el('loads').checked ? String(amount) : p.fixed ? p.label : p.label.replace(/^WH/, '');
    const icon = L.divIcon({ className: 'pin ' + kind + (p.band == null ? '' : ' band' + p.band), html: escapeHtml(label), iconSize: null });
    const marker = L.marker(pos(p), { title, icon }).addTo(layers.sites);
    marker.getElement().dataset.short = el('loads').checked ? label : label.slice(-2);
    markers.push(marker);
    el('spot').add(new Option(title + ' · ' + fmt(amount), i));
    marker.on('click', () => { el('spot').value = i; });
    const lines = [fmt(amount) + ' toegewezen adressen'];
    if (current.units) lines.push(Math.max(1, Math.ceil(amount / 100)) + ' × capaciteit voor 100 adressen');
    if (p.flags) lines.push('Gebouw ' + meters(p.building) + ' · hoog object ' + meters(p.high), ...p.flags);
    if (p.band != null) {
      if (p.band === 1 && p.near25) lines.push('Kaartlijn binnen 2,5 m');
      if (p.streetCheck) lines.push('Controleer ook put, kast of lichtmast');
      lines.push('Controle ter plaatse en KLIC blijven nodig');
    }
    if (p.unique != null) lines.push('Bij vervallen zonder vervanging', p.unique + ' extra buiten de eisen', p.alone + ' extra boven 275 m lopen', p.band == null ? 'Ondergrond nog te toetsen' : 'Uitval berekend zonder verschuiving');
    marker.bindPopup('<strong>' + escapeHtml(title) + '</strong><br>' + lines.map(escapeHtml).join('<br>'));
  });
  layers.circles.eachLayer(layer => layer.bringToBack());
}

const euros = new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR' });

function estimate() {
  const info = current;
  el('costs').hidden = !info.special;
  if (!info.special) return;
  const property = balanced() ? 'units' : 'raw';
  const difference = previous[property] - info[property];
  el('cost-delta').textContent = 'Ten opzichte van fase 4 ' + (Math.abs(difference) === 1 ? 'is er ' : 'zijn er ') + Math.abs(difference) +
    (Math.abs(difference) === 1 ? ' put' : ' putten') + (difference < 0 ? ' meer' : ' minder') +
    ' en ' + info.special + ' extra grijze bakken.';
  const price = el('price').valueAsNumber;
  const years = el('years').valueAsNumber;
  const service = el('service').valueAsNumber;
  if (!Number.isFinite(price + years) || ['price', 'years', 'service'].some(id => !el(id).validity.valid)) {
    el('estimate').textContent = 'Controleer de bedragen en het aantal jaren.';
    return;
  }
  const investment = difference * price;
  const amount = info.special * years;
  let result = investment > 0
    ? 'De uitgespaarde investering is ' + euros.format(investment) + '. Dat is ' +
      euros.format(investment / amount) + ' per extra grijze bak per jaar.'
    : 'De investering in putten neemt met ' + euros.format(-investment) + ' toe.';
  if (Number.isFinite(service)) {
    const net = investment - amount * service;
    result += ' Over ' + years + ' jaar komt deze berekening uit op ' + euros.format(Math.abs(net)) +
      (net < 0 ? ' aan extra kosten.' : ' voordeel.');
  }
  el('estimate').textContent = result;
}

function describeSpecial(info) {
  if (!info.special) return '';
  const count = info.miss + info.special;
  const total = info.total + info.special;
  const areas = { 2: 'De Fuik', 4: 'De Fuik en Veilingweg', 9: 'De Fuik, Veilingweg, Kanaalweg en Oudevaart' };
  return info.special + ' extra grijze bakken aan ' + areas[info.special] + '. Met maatwerk meegeteld vallen ' +
    count + ' van ' + fmt(total) + ' adressen buiten de eisen (' +
    (count / total).toLocaleString('nl-NL', { style: 'percent', minimumFractionDigits: 2 }) + ').';
}

function comparePlans() {
  const section = el('comparison');
  section.hidden = !catalog['6'].includes(current);
  if (section.hidden) return;
  el('group').textContent = fmt(current.total) + ' adressen · ' + (balanced() ? 'met' : 'zonder') + ' herverdeling';
  el('plans').replaceChildren();
  catalog['6'].forEach((plan, i) => {
    if (plan.total !== current.total) return;
    const row = el('plans').insertRow();
    const link = document.createElement('a');
    link.textContent = plan.label.split(' · ')[0];
    link.href = i ? '#6-' + i : '#6';
    row.insertCell().append(link);
    if (plan === current) {
      row.classList.add('active');
      link.setAttribute('aria-current', 'true');
    }
    for (const n of [plan.sites, plan.miss, plan.far, balanced() ? plan.units : plan.raw]) row.insertCell().textContent = fmt(n);
  });
}

function showScreening() {
  const options = catalog['7'];
  const active = options.includes(current);
  el('screening').hidden = el('bands').hidden = !active;
  el('new-key').hidden = active;
  if (!active) return;

  const points = current.points.filter(p => !p.fixed);
  const close = points.filter(p => p.near25).length;
  el('sensitivity').textContent = 'Bij een grens van 2,5 m vallen ' + close + ' van de ' + points.length +
    ' nieuwe punten binnen die afstand. Bij 2 m zijn dat er ' + points.filter(p => p.band === 0).length + '.';
  el('screen-rows').replaceChildren();
  options.forEach((plan, i) => {
    const row = el('screen-rows').insertRow();
    const link = document.createElement('a');
    link.textContent = plan.label;
    link.href = i ? '#7-' + i : '#7';
    row.insertCell().append(link);
    if (plan === current) {
      row.classList.add('active');
      link.setAttribute('aria-current', 'true');
    }
    for (const n of [plan.sites, plan.miss, plan.points.filter(p => p.band === 0).length, balanced() ? plan.units : plan.raw]) {
      row.insertCell().textContent = fmt(n);
    }
  });
}

function display() {
  showScreening();
  comparePlans();
  estimate();
  const info = current;
  el('capacity').textContent = [
    info.mean != null ? 'Gemiddeld ' + meters(balanced() ? info.balancedAvg : info.avg) + ' na toewijzing' : '',
    info.longest != null ? 'Langste route ' + meters(info.longest) : '',
    info.units ? (balanced() ? info.units : info.raw) + ' containers bij maximaal 100 adressen per bak' : ''
  ].filter(Boolean).join(' · ');
  el('balance-wrap').hidden = !info.units;
  drawSites();

}

function showSummary(stage, variant) {
  const [id, title, description] = stages[stage];
  const info = current;
  el('heading').textContent = 'Fase ' + id + ' · ' + title;
  el('change').textContent = description;
  el('total').textContent = info.sites;
  el('added').textContent = current.points.filter(p => !p.fixed).length;
  el('miss').textContent = info.miss;
  el('coverage').textContent = fmt(info.total - info.miss) + ' van ' + fmt(info.total) +
    (info.far == null ? ' binnen 150 m' : ' binnen beide grenzen · ' + info.far + ' verder dan 275 m lopen');
  const compare = id === '6' || id === '7';
  const reference = compare ? previous.label.split(' · ')[0] : 'Vorige fase';
  el('ghost-key').textContent = reference;
  el('ghost-label').textContent = (compare ? reference : 'Vorige locaties') + ' tonen in paars';
  el('special').textContent = compare
    ? 'Kortste looproute gemiddeld ' + meters(info.mean) + '. Voor 95% hoogstens ' + meters(info.p95) + '. ' +
      (info.total === catalog['5'][0].total ? 'Inclusief vier grijze bakken vallen ' + (info.miss + 4) + ' van ' + fmt(info.total + 4) + ' buiten de telling of de eisen.' : 'Alleen De Huisweid is uitgesloten.')
    : describeSpecial(info);
  el('scenario').replaceChildren(...catalog[id].map((s, i) => new Option(s.label, i)));
  el('scenario').value = variant;
  el('scenario').disabled = catalog[id].length === 1;
  el('ghost-wrap').hidden = !previous;
  el('delta').hidden = !previous;
  if (previous) {
    el('delta').textContent = 'T.o.v. ' + (compare ? reference : 'fase ' + stages[stage - 1][0] + ' (eerste indeling)') + ' · ' +
      signed(info.sites - previous.sites) + (Math.abs(info.sites - previous.sites) === 1 ? ' locatie · ' : ' locaties · ') +
      signed(info.miss - previous.miss) + (Math.abs(info.miss - previous.miss) === 1 ? ' uitzondering' : ' uitzonderingen');
  }
  for (const link of el('steps').children) {
    if (link.hash === '#' + id) link.setAttribute('aria-current', 'step');
    else link.removeAttribute('aria-current');
  }
  for (const row of el('rows').children) row.classList.toggle('active', row.dataset.id === id);
}

function changeStage() {
  const [key, number] = location.hash.slice(1).split('-');
  let stage = stages.findIndex(([id]) => id === key);
  if (stage < 0) stage = stages.length - 1;
  const options = catalog[stages[stage][0]];
  const variant = Number.isInteger(+number) && options[+number] ? +number : 0;
  current = options[variant];
  previous = catalog[stages[stage - 1]?.[0]]?.[0];
  if (stages[stage][0] === '7') previous = options[variant === 2 ? 0 : 2];
  if (stages[stage][0] === '6') {
    const group = options.filter(plan => plan.total === current.total);
    previous = current === group[2] ? group[0] : group[2];
  }
  map.closePopup();
  showSummary(stage, variant);
  display();
  drawGhost();
  el('summary').hidden = false;
  el('status').hidden = true;
}

async function start() {
  catalog = await get('../../data/research/locations.json');
  const sites = Object.values(catalog).flat().flatMap(info => info.points);
  bounds = L.latLngBounds([]);
  for (const p of sites) bounds.extend(L.latLng(pos(p)).toBounds(300));
  reset();
  for (const [id, title] of stages) {
    const link = document.createElement('a');
    link.textContent = id;
    link.title = title;
    link.setAttribute('aria-label', 'Fase ' + id + ' · ' + title);
    link.href = '#' + id;
    el('steps').append(link);
    const info = catalog[id][0];
    const row = el('rows').insertRow();
    row.dataset.id = id;
    row.insertCell().append(link.cloneNode(true));
    for (const value of [info.total, info.sites, info.miss]) row.insertCell().textContent = fmt(value);
  }
  el('scenario').onchange = () => {
    const id = el('steps').querySelector('[aria-current]').hash;
    location.hash = id + (el('scenario').value === '0' ? '' : '-' + el('scenario').value);
  };
  el('spot').onchange = () => {
    const index = el('spot').value;
    if (index === '') return reset();
    if (innerWidth <= 800) el('map').scrollIntoView({ block: 'center' });
    map.setView(pos(current.points[index]), 17, { animate: false });
    markers[index].openPopup();
  };
  el('ghost').onchange = drawGhost;
  el('loads').onchange = drawSites;
  el('balance').onchange = display;
  el('costs').oninput = estimate;
  el('circles').onchange = () => {
    if (el('circles').checked) layers.circles.addTo(map).eachLayer(layer => layer.bringToBack());
    else layers.circles.remove();
  };
  el('reset').onclick = reset;

  map.on('zoomend', () => el('map').classList.toggle('compact', map.getZoom() < 14.8));
  window.addEventListener('hashchange', changeStage);
  el('map').classList.toggle('compact', map.getZoom() < 14.8);
  changeStage();
}

start().catch(error => {
  el('status').textContent = 'Onderzoeksgegevens niet beschikbaar. Vernieuw de pagina.';
  console.error(error);
});
