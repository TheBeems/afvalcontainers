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
  ['7', 'Wat ligt er onder de grond?', 'De kleur van elk nieuw punt toont de afstand tot de dichtstbijzijnde openbare kaartlijn voor stroom, gas of riolering. De werkelijke ligging en diepte zijn onzeker.'],
  ['8', 'Ruimte, verkeer en looproutes', 'V27 op de doorgaande weg vervalt. V27N ligt in de berm bij de Oudevaart, op basis van de schets van WH22. Selecteer het punt voor de luchtfoto en de verkeerstoets.'],
  ['9', 'Ruimte op gemeentegrond', 'Alle nieuwe vakken liggen volgens de kaarten volledig op gemeentegrond, buiten rijbaan en erf. Kies een punt om het vak en de toegang op de luchtfoto te zien.'],
  ['10', 'Spreiding en bereik', 'Vergelijk 30, 33, 36 en 39 locaties. Kies een punt om te zien wat er voor bewoners verandert als die plek vervalt.'],
  ['11', 'Gemeentelijke plekken getoetst', 'Vergelijk de gemeentelijst inclusief WH33–35 met alternatieven voor 28 tot 33 locaties. Kies een punt voor de luchtfoto en de ruimtetoets.'],
  ['12', 'Definitieve gemeentelijke locaties', 'Vergelijk 33 gemeentelijke locaties met de variant met 31 locaties uit fase 11. Kies een punt voor de luchtfoto en de ruimtetoets.']
];
const el = id => document.getElementById(id);
const fmt = n => n.toLocaleString('nl-NL');
const meters = n => n.toFixed(1).replace('.', ',') + ' m';
const signed = n => n > 0 ? '+' + n : String(n);
const colors = { fixed: '#195db2', added: '#007557', outside: '#cd6500', far: '#bf1535', previous: '#792d99' };
const map = L.map('map', { preferCanvas: true, zoomSnap: .1, zoomControl: false });
addBackground(map);
map.setMaxZoom(21);
L.control.zoom({ zoomInTitle: 'Inzoomen', zoomOutTitle: 'Uitzoomen' }).addTo(map);
const layers = Object.fromEntries(['circles', 'ghost', 'sites'].map(key => [key, L.layerGroup().addTo(map)]));
let catalog, current, previous, bounds;
const markers = [];

const bands = ['tot en met 2 m', 'meer dan 2 t/m 5 m', 'meer dan 5 m'];
const pos = p => [p.lat, p.lon];
const siteName = p => p.label === 'Noord' ? 'V27N · Oudevaart bij de Nijverheidsstraat' : (p.label.startsWith('WH') ? p.label : 'Punt ' + p.label) + (p.name ? ' · ' + p.name : '');
const balanced = () => reviewing() || el('balance').checked;

async function get(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error('Bestand ontbreekt: ' + url);
  return response.json();
}

const photoLayers = L.layerGroup().addTo(map);
const statusNames = ['Ander punt zoeken', 'Boom binnen 5 m', 'Ter plaatse toetsen'];
const phase9 = () => catalog['9'].includes(current);
const phase10 = () => catalog['10'].includes(current);
const phase12 = () => catalog['12'].includes(current);
const municipalPhase = () => phase12() || catalog['11'].includes(current);
const auditStage = () => phase12() ? '12' : '11';
const reviewing = () => municipalPhase() || phase10() || phase9() || catalog['8'].includes(current);
const reviewFor = p => municipalPhase() ? (catalog['11'][0].reviews[p.label] || catalog[auditStage()][0].audit.find(r => r.label === p.label)) : phase10() ? catalog['10'][0].reviews[p.label] : phase9() ? catalog['9'][0].reviews[p.label] : reviewing() ? catalog['8'][0].reviews[p.label] : null;
const aerialUrl = label => '../../data/research/aerial/' + label + '.jpg';

function clearPhoto() {
  photoLayers.clearLayers();
  el('field').hidden = true;
  el('photo-tools').hidden = true;
  el('photo-error').hidden = true;
  el('alternate').checked = false;
  el('test-layer').checked = false;
  el('map').classList.remove('aerial', 'ground-view');
}

// Map the top view of a collection truck to the long and short edges of the 10 × 3 m bay.
function drawTruck(bay) {
  const [a, b, , d] = bay;
  const along = map.distance(a, b) > map.distance(a, d) ? b : d;
  const across = along === b ? d : b;
  function point(x, y) {
    return a.map((v, i) => v + (along[i] - v) * x / 10 + (across[i] - v) * y / 3);
  }
  function panel(x, y, length, width, fillColor, weight = 1) {
    L.polygon([point(x, y), point(x + length, y), point(x + length, y + width), point(x, y + width)],
      { interactive: false, color: '#192d35', weight, fillColor, fillOpacity: 1 }).addTo(photoLayers);
  }
  L.polygon(bay, { interactive: false, color: '#ffcd60', weight: 2, fill: false, dashArray: '4 3' }).addTo(photoLayers);
  for (const x of [1.2, 6.6, 8]) panel(x, .11, .85, 2.78, '#192d35');
  panel(.18, .27, 9.64, 2.46, '#f79023', 1.6);
  panel(.38, .38, 1.92, 2.24, '#fff6db');
  panel(.44, .48, .5, 2.04, '#264956');
  panel(2.55, .28, .92, 2.44, '#314850');
  panel(3.62, .43, 5.52, 2.14, '#ffb245');
  panel(3.03, 1.21, 4.77, .58, '#fff6db');
}

function drawPhotoLayers(r, label) {
  const test = r.test && r.meters > 0 && el('test-layer').checked;
  el('photo-tools').hidden = !r.vehicle && !Array.isArray(r.truck);
  el('plan-wrap').hidden = !r.planBounds;
  el('test-wrap').hidden = !r.test || !r.meters;
  if (r.planBounds && el('plan-layer').checked) {
    const plan = L.imageOverlay('../../data/research/aerial/plan-' + label + '.png', r.planBounds, {
      pane: 'tilePane', zIndex: 6, opacity: .75, alt: 'Nieuwe situatie ' + label,
      attribution: 'Plattegrond © Gemeente Schagen / Prommenz'
    });
    plan.on('error', () => { if (photoLayers.hasLayer(plan)) el('photo-error').hidden = false; });
    plan.addTo(photoLayers);
  }
  if (test || (r.test && !r.meters && el('outlines').checked)) {
    L.polygon(r.testPath, { interactive: false, weight: 2, color: '#fc8cff', fillOpacity: .5 }).addTo(photoLayers);
    L.polygon(r.test, { interactive: false, weight: 2, color: 'white', fillColor: '#103245', fillOpacity: .9 }).addTo(photoLayers);
    if (test) L.polygon(r.truck, { interactive: false, color: '#fc8cff', dashArray: '5 4', fillOpacity: .18 }).addTo(photoLayers);
  }
  if (r.container) {
    L.polygon(r.container, { interactive: false, color: 'white', weight: 2, fillColor: '#512da8', fillOpacity: .85 }).addTo(photoLayers);
  }
  const bay = r.vehicle || r.truck;
  if (Array.isArray(bay) && el('vehicle-layer').checked) drawTruck(bay);
  return test;
}

function drawPhoto(p, r, alternative, keepView = false) {
  photoLayers.clearLayers();
  el('photo-error').hidden = true;
  el('map').classList.add('aerial');
  el('map').classList.toggle('ground-view', !!r.space || !!r.issues);
  const center = r.access;
  const [west, south, east, north] = r.bounds;
  const label = p.label === 'V27N' ? 'N27' : alternative ? p.label.replace('V', 'A') : p.label;
  const photo = L.imageOverlay(aerialUrl(r.page ? 'final-' + label : label), [[south, west], [north, east]], {
    pane: 'tilePane', zIndex: 5, alt: 'Luchtfoto ' + label,
    attribution: 'Luchtfoto © Samenwerkingsverband Beeldmateriaal 2026 · CC BY'
  });
  photo.on('error', () => { if (photoLayers.hasLayer(photo)) el('photo-error').hidden = false; });
  photo.addTo(photoLayers);
  const line = { interactive: false, weight: 2 };
  if (el('outlines').checked) {
    if (r.plot) L.polygon(r.plot, { ...line, color: '#56ffac', fillOpacity: .15 }).addTo(photoLayers);
    for (const coords of r.paths) L.polygon(coords, { ...line, color: '#64f2ff', fillOpacity: .32 }).addTo(photoLayers);
    for (const coords of r.parcels) L.polyline(coords, { ...line, color: '#fff', dashArray: '6 5' }).addTo(photoLayers);
    for (const point of r.trees) L.circleMarker(point, { ...line, color: '#143727', fillColor: '#a5ff69', fillOpacity: 1, radius: 5 }).addTo(photoLayers);
  }
  if (r.space) {
    L.polygon(r.approach, { ...line, color: '#fc8cff', fillOpacity: .5 }).addTo(photoLayers);
    L.polygon(r.space, { ...line, weight: 2.5, color: '#fff', fillColor: '#103245', fillOpacity: .95 }).addTo(photoLayers);
  }
  L.circle(center, { ...line, radius: 5, color: '#fff300', fill: false }).addTo(photoLayers);
  if (alternative || (r.issues && !r.container)) {
    L.circleMarker(center, { ...line, radius: 7, color: 'white', fillColor: '#512da8', fillOpacity: 1 }).addTo(photoLayers);
  }
  const test = drawPhotoLayers(r, label);
  if (keepView) return;
  if (r.vehicle) {
    const area = L.latLng(center).toBounds(14);
    for (const point of r.vehicle) area.extend(point);
    if (test) for (const point of [...r.test, ...r.testPath, ...r.truck]) area.extend(point);
    map.fitBounds(area, { paddingTopLeft: [30, 58], paddingBottomRight: [30, 100], maxZoom: 20.6, animate: false });
    return;
  }
  const photoCenter = L.latLngBounds([[south, west], [north, east]]).getCenter();
  const focus = map.project(center, 20);
  const offset = map.project(photoCenter, 20).subtract(focus);
  const clamp = (d, size) => Math.sign(d) * Math.min(Math.abs(d), size * .22);
  const { x, y } = map.getSize();
  map.setView(map.unproject(focus.add([clamp(offset.x, x), clamp(offset.y, y)]), 20), 20, { animate: false });
}

function showLocation(p, keepView = false) {
  const original = reviewFor(p);
  if (!original) return;
  const alt = current === catalog['8'][0] && el('alternate').checked && original.alternative;
  const r = alt || original;
  el('field').hidden = false;
  el('alternate-wrap').hidden = current !== catalog['8'][0] || !original.alternative;
  el('field-name').textContent = alt ? 'Alternatief · ' + r.street : siteName(p);
  el('space-key').hidden = !r.space;
  el('photo-key').textContent = photoKey;
  el('drawing-note').hidden = !r.page;
  if (r.page) {
    el('drawing').hash = 'page=' + r.page;
    el('drawing').textContent = 'Tekening ' + (p.label === 'WH22' ? 'WH22-1' : p.label) +
      ' · blad ' + r.page + (r.semi ? ' · semi-ondergronds' : '');
    el('prior').textContent = meters(r.movement) + ' van het rekenpunt in fase 11. Toen ' +
      (r.previousIssues.length ? 'gesignaleerd bij dit punt · ' + r.previousIssues.join(', ') : 'paste het vak in het model') + '.';
  }
  if (r.issues) return showAudit(p, r, keepView);
  if (r.space) {
    el('advice').textContent = 'Gemeente Schagen · ' + r.parcel;
    el('finding').textContent = p.assigned === 0 ? 'Deze plek heeft in dit model geen toewijzingen. ' + r.note : r.note;
    el('terrain').textContent = 'Vanaf de vakrand tot de rijbaan ' + meters(r.road) + ', tot de perceelgrens ' + meters(r.boundary) +
      ' en tot het gebouw ' + meters(r.building) + '. Dichtstbijzijnde boom vanaf het midden op ' + meters(r.tree) + '.';
    el('walking').textContent = 'Bedieningsruimte van 1,50 × 1,50 m. Vanaf het midden daarvan is het ' + meters(r.path) + ' tot het voetpad. Controleer de verharding en het hoogteverschil.';
    el('traffic').textContent = 'Het proefvak voor de wagen past. De dichtstbijzijnde wegsplitsing ligt op ' + meters(r.junction) + ' van het midden van het proefvak. Beoordeel de oversteek en het zicht bij het legen.';
    el('service-info').textContent = p.assigned + ' adressen bij één bak. Controleer de plek met HVC, gemeente en bewoners.';
    if (phase10() || municipalPhase()) {
      const impact = current.impact[p.label];
      el('service-info').textContent = p.assigned + ' adressen bij deze bak. De dichtstbijzijnde andere locatie is ' +
        (impact.near === 'Noord' ? 'V27N' : impact.near) + ' op ' + meters(impact.meters) + '. Zonder deze plek verandert het aantal toewijzingen met ' +
        signed(-impact.loss) + '. Voor ' + impact.longer + ' adressen wordt de kortste route meer dan 50 m langer. ' +
        impact.far + ' extra adressen komen boven 275 m.';
    }
    drawPhoto(p, r, false, keepView);
    return;
  }
  el('advice').textContent = alt ? meters(r.shift) + ' verplaatst · afzonderlijk getest' : statusNames[r.status];
  el('finding').textContent = r.note;
  el('terrain').textContent = 'Kaartvlak · ' + r.surface + '. Boom op ' + meters(r.tree) +
    ', gebouw op ' + meters(r.building) + ', perceelgrens op ' + meters(r.boundary) + '. ' +
    (r.shared ? 'Zelfde perceel als het opstelpunt.' : 'Ander perceel dan het opstelpunt.');
  el('walking').textContent = 'Voetpad op ' + meters(r.path) + '. ' +
    (r.clear ? 'Controleer vrije doorgang en hoogteverschillen.' : 'Controleer de verbinding en de eventuele oversteek vanaf het pad.');
  el('traffic').textContent = (r.junction < 10 ? 'Let op het zicht bij de kruising. ' : 'Rijbaan circa ' + meters(r.width) + ' breed. ') +
    (r.fit ? 'Het proefvak past geometrisch. Veilig stoppen is nog niet vastgesteld.' : 'Het proefvak past hier niet op de rijbaan.') +
    ' Dichtstbijzijnde wegsplitsing in het model op ' + meters(r.junction) + '.';
  const count = balanced() ? p.assigned : p.load;
  el('service-info').textContent = alt ? 'Alleen dit punt verplaatst · ' + r.miss +
    ' afstandsuitzonderingen, 37 bakken en ' + r.detour + ' adressen met meer dan 50 m extra lopen. De overige punten blijven staan.' :
    count + ' toegewezen adressen · ' + Math.max(1, Math.ceil(count / 100)) + (count <= 100 ? ' bak. ' : ' bakken. ') + 'Als deze plek vervalt, komen ' +
    p.alone + ' extra adressen boven 275 m lopen.';
  drawPhoto(p, r, alt, keepView);
}

function choosePoint(i) {
  clearPhoto();
  map.closePopup();
  el('spot').value = i;
  const p = current.points[i];
  if (municipalPhase() && current.kind === 'reference') history.replaceState(null, '', '#' + auditStage() + '-1-' + p.label);
  if (reviewFor(p)) {
    showLocation(p);
    if (innerWidth <= 800) el('map').scrollIntoView({ block: 'center' });
    else el('field').scrollIntoView({ block: 'nearest' });
  } else {
    if (innerWidth <= 800) el('map').scrollIntoView({ block: 'center' });
    map.setView(pos(p), 17, { animate: false });
    markers[i].openPopup();
  }
}

const isReference = info => ['reference', 'hybrid'].includes(info.kind);
const photoKey = el('photo-key').textContent;

function showAudit(p, r, keepView) {
  el('photo-key').textContent = (r.page
    ? 'Paars toont de container op schaal. De plattegrond is uitgelijnd op het containersymbool van de gemeente. '
    : 'Paars markeert het kaartpunt. ') +
    'De oranje vuilniswagen is een schatting in een vak van 3 × 10 m. Geel markeert 5 m. ' +
    (r.test && r.meters ? 'Bij Alternatief zie je het witte proefvak met de toegang en het opstelvak in roze. ' : '') +
    'Blauw is voetpad, groen is boom en wit gestreept is perceelgrens.';
  el('advice').textContent = p.fixed ? 'Bestaand · blijft staan' : r.issues.length ? 'Aandachtspunt in het model' : 'Ruimte gevonden in het model';
  el('finding').textContent = (r.issues.length ? 'Bij nieuwbouw vraagt dit punt aandacht vanwege ' + r.issues.join(', ') + '. ' : '') +
    (r.raw ? 'Het oorspronkelijke kaartpunt is ' + meters(r.shift) + ' verschoven. Daar signaleert het model ' + r.raw.join(' en ') + '. ' : '') +
    (r.owned ? 'Het midden ligt volgens de kaart op gemeentegrond · ' + r.parcel + '.' : 'Gemeentelijk eigendom van het midden is niet bevestigd.');
  el('walking').textContent = p.fixed ? 'De bestaande bak telt mee, ook als het kaartpunt de nieuwbouwtoets niet doorstaat.' :
    r.meters ? 'Dichtstbijzijnde gevonden alternatief op ' + meters(r.meters) + '. ' +
      (r.nearRisk ? 'Controleer hier de ondergrond. ' : '') + (r.nearPark ? 'Hier is herinrichting van parkeren nodig.' : '') :
      'Vak, aansluiting en opstelruimte passen op de gebruikte modelpositie.';
  const vehicleCenter = L.latLngBounds(r.vehicle).getCenter();
  el('traffic').textContent = 'Van de container tot de rijbaan is het ' + meters(r.road) +
    ' en tot het midden van de ingetekende wagen circa ' + meters(map.distance(r.access, vehicleCenter)) +
    '. De opstelling is indicatief. Controleer ter plaatse de hijsruimte en verkeersveiligheid.';
  el('terrain').textContent = (r.rights ? 'Controleer een nutsrecht op het perceel. ' : '') +
    (r.utilities ? 'Er is een leidinglijn in de buurt. ' : '') + 'De kaart is geen inmeting.';
  el('service-info').textContent = p.assigned + ' toegewezen adressen in deze indeling.';
  if (r.page) {
    const effect = current.impact[p.label];
    el('service-info').textContent += ' Dichtstbijzijnde andere plek · ' + effect.near + ' op ' + meters(effect.meters) +
      '. Zonder deze locatie verandert het aantal toewijzingen met ' + signed(-effect.loss) + '. Voor ' +
      effect.longer + ' adressen wordt de kortste route meer dan 50 m langer. ' + effect.far + ' extra routes komen boven 275 m.';
    el('terrain').textContent += ' Vanaf het midden is het ' + meters(r.tree) + ' tot een boom of mast, ' +
      meters(r.water) + ' tot water, ' + meters(r.building) + ' tot een pand en ' + meters(r.pathDistance) + ' tot een voetpad.' +
      (r.parkingNear ? ' Controleer de aangrenzende parkeerruimte.' : '');
    if (r.custom) el('walking').textContent += ' Dit is het oude proefvak met een afzonderlijk getoetst toegangspad.';
  }
  drawPhoto(p, r, false, keepView);
}

function compareDefinitive(variant, town, proposed) {
  const table = el('metrics12');
  table.replaceChildren();
  for (const [label, key, format = fmt] of [
    ['Zonder toewijzing', 'miss'], ['Afstandseisen niet gehaald', 'distance'],
    ['Buiten de drie paslocaties', 'pass'], ['Capaciteit bereikt', 'capacity'],
    ['Gem. kortste route', 'mean', meters], ['Kortste route (95e percentiel)', 'p95', meters],
    ['Kortste route (maximum)', 'longest', meters], ['Gem. na toewijzing', 'balancedAvg', meters],
    ['Omweg boven 50 m', 'detour'], ['Extra bij 120 per bak', 'higher'],
    ['Kleinste tussenafstand', 'minimum', meters], ['Paren binnen 100 m', 'pairs'],
    ['Paren binnen 150 m', 'near150']
  ]) {
    const row = table.insertRow();
    for (const text of [label, format(town[key]), format(variant[key])]) row.insertCell().textContent = text;
  }
  el('alerts12').textContent = 'Bij ' + proposed.filter(r => !r.owned).length + ' punten is gemeentegrond niet bevestigd. Bij ' +
    proposed.filter(r => r.utilities).length + ' ligt een openbare leidinglijn in de buurt en bij ' +
    proposed.filter(r => r.rights).length + ' vraagt een nutsrecht aandacht. Deze groepen kunnen overlappen.';
  const streets = el('streets12');
  streets.replaceChildren();
  for (const [name, , won, lost, farTown, farOwn] of variant.streets) {
    const row = streets.insertRow();
    for (const text of [name, won, lost, farTown, farOwn]) row.insertCell().textContent = text;
  }
}

function municipalSummary() {
  const stage = auditStage();
  const plans = catalog[stage];
  const audit = plans[0].audit;
  const ref = plans.find(plan => plan.kind === 'reference');
  const change = current.win - current.loss;
  el('capacity').textContent = 'Gemiddelde kortste route ' + meters(current.mean) + ' · ' + current.detour + ' adressen lopen na toewijzing meer dan 50 m extra.';
  const difference = current.far - ref.far;
  const routes = difference === 0 ? 'evenveel routes' :
    Math.abs(difference) + (Math.abs(difference) === 1 ? ' route' : ' routes') + (difference < 0 ? ' minder' : ' meer');
  if (current === ref) {
    el('special').textContent = phase12()
      ? 'Definitieve locaties. Rood markeert een aandachtspunt in het model. Kies een punt om de tekening en de toets te bekijken.'
      : 'Eigen reconstructie met WH33–35. Rood markeert een aandachtspunt in het model. Kies een punt voor de toets.';
  } else {
    el('special').textContent = (phase12() ? 'Vergeleken met de gemeente · ' : 'Tegenover de referentie · ') +
      signed(change) + ' toewijzingen en ' + routes + ' boven 275 m. ' +
      (isReference(current) ? 'Twee wissels, met de overige kaartpunten ongewijzigd.' : 'Parkeerruimte aanpassen op ' + current.parking + ' plekken.');
  }
  el('exchange').textContent = current === ref ? 'De referentie telt negen bestaande openbare punten en 24 voorstellen. De afstanden zijn berekend vóór eventuele verplaatsingen.' :
    current.win + ' adressen krijgen een toewijzing die zij in de referentie missen. ' + current.loss + ' verliezen hun toewijzing. Het netto verschil is ' + signed(change) + '.';
  el('loss11').hidden = current === ref;
  el('loss11').textContent = 'De meeste verloren toewijzingen per straat · ' +
    current.lostStreets.map(([street, count]) => street + ' (' + count + ')').join(', ') + '.';
  el('spacing11').textContent = 'Kleinste tussenafstand ' + meters(current.minimum) + ' · ' + current.pairs + (current.pairs === 1 ? ' paar' : ' paren') + ' binnen 100 meter. ' +
    current.distance + ' adressen halen de afstandseisen niet bij dezelfde plek, ' + current.pass + ' vallen af door de pas en ' + current.capacity + ' door capaciteit. Vier adressen houden een grijze bak.';
  el('ground-result').textContent = isReference(current) ? 'Bekijk de kaarttoets per WH-code. Ook punten met aandachtspunten tellen in deze vergelijking mee.' :
    'Bij ' + current.utilities + ' nieuwe plekken raakt of nadert een openbare leidinglijn het vak. Bij ' + current.rights + ' is controle van een nutsrecht nodig. Die groepen kunnen overlappen.';
  const body = el('plans11');
  body.replaceChildren();
  const ordered = [...plans].sort((a,b) => Number(isReference(b)) - Number(isReference(a)) || a.sites - b.sites);
  for (const plan of ordered) {
    const row = body.insertRow();
    const link = document.createElement('a');
    const index = plans.indexOf(plan);
    link.href = variantHash(stage, index);
    link.textContent = phase12() ? (plan === ref ? '33 · gemeente' : '31 · parkeren') : plan === ref ? '33 · referentie' : plan === plans[0] ? '31 · parkeren' : plan.label;
    if (current === plan) {
      row.classList.add('active');
      link.setAttribute('aria-current', 'true');
    }
    row.insertCell().append(link);
    for (const item of [fmt(plan.total - plan.miss), plan.far, isReference(plan) ? '—' : plan.parking]) row.insertCell().textContent = item;
  }
  const proposed = audit.filter(r => !r.fixed);
  if (phase12()) {
    compareDefinitive(plans[0], ref, proposed);
    el('exchange').textContent = plans[0].loss + ' adressen krijgen alleen in de gemeentelijke indeling een toewijzing en ' +
      plans[0].win + ' adressen alleen bij 31 locaties. Het verschil is ' + (plans[0].win - plans[0].loss) + ' toewijzingen.';
  }
  const open = proposed.filter(r => r.issues.length);
  const nearby = open.filter(r => r.meters <= 25);
  el('audit-summary').textContent = 'Bij ' + (proposed.length - open.length) + ' locaties passen het vak, de toegang en de wagen volgens het model. Bij ' + nearby.length +
    ' andere is binnen 25 m een alternatief gevonden. Bij ' + (open.length - nearby.length) + ' ligt de dichtstbijzijnde gevonden plek verder weg.';
  el('audit11').replaceChildren();
  el('fixed11').replaceChildren();
  for (const r of audit) {
    const row = el(r.fixed ? 'fixed11' : 'audit11').insertRow();
    const link = document.createElement('a');
    link.href = '#' + stage + '-1-' + r.label;
    link.textContent = r.label;
    link.setAttribute('aria-label', r.label + ' · ' + r.name);
    row.insertCell().append(link);
    const result = row.insertCell();
    result.textContent = r.issues.length ? r.issues.join(', ') : 'Ruimte in model';
    if (r.issues.length && !r.fixed) result.className = 'check';
    if (!r.fixed) row.insertCell().textContent = meters(r.meters);
  }
}

function networkSummary() {
  const plan = current;
  const base = catalog['10'][0];
  const reference = base.reference[2];
  const served = info => info.total - info.miss;
  const name = code => code === 'Noord' ? 'V27N' : code;
  el('special').textContent = 'Tegenover fase 9 ruim · ' + signed(served(plan) - served(reference)) +
    ' toewijzingen en ' + signed(plan.far - reference.far) + ' routes boven 275 m. ' +
    (plan.parking ? 'Herinrichting van parkeerruimte bij ' + plan.parking + ' locaties.' : 'Alle parkeervakken blijven behouden.');
  el('capacity').textContent = 'Kortste looproute gemiddeld ' + meters(plan.mean) + ' · 95% loopt hoogstens ' +
    meters(plan.p95) + '. ' + plan.pairs + ' locatieparen binnen 100 m.';
  el('compare-rows').replaceChildren();
  const ordered = [...catalog['10']].sort((a, b) => a.sites - b.sites || Number(a.rebuild) - Number(b.rebuild));
  for (const info of [...ordered, ...base.reference]) {
    const row = el('compare-rows').insertRow();
    const cell = row.insertCell();
    const index = catalog['10'].indexOf(info);
    if (index >= 0) {
      const link = document.createElement('a');
      link.href = index ? '#10-' + index : '#10';
      link.textContent = info.sites + (info.rebuild ? ' · ombouw' : ' · behoud');
      link.setAttribute('aria-label', info.label);
      if (info === plan) {
        row.classList.add('active');
        link.setAttribute('aria-current', 'true');
      }
      cell.append(link);
    } else {
      cell.textContent = info.label + ' (' + info.sites + ')';
    }
    for (const value of [served(info), info.far, info.pairs]) row.insertCell().textContent = fmt(value);
  }
  el('distribution').textContent = 'Kleinste tussenafstand ' + meters(plan.minimum) + '. ' + plan.near150 +
    ' paren liggen binnen 150 m. Bij ' + plan.little + ' nieuwe plekken kost weglaten hooguit één toewijzing.';
  const empty = plan.points.filter(p => !p.assigned).map(p => p.label);
  if (empty.length) el('distribution').textContent += ' Geen toewijzingen bij ' + empty.join(', ') + '. Deze variant dient alleen als grensgeval.';
  el('reasons').textContent = 'Van de ' + plan.miss + ' adressen zonder toewijzing halen ' + plan.distance +
    ' de twee afstanden niet bij dezelfde plek. De afvalpas sluit er nog ' + plan.pass +
    ' uit en de capaciteit nog ' + plan.capacity + '. Vier adressen houden in het model de grijze bak.';
  el('capacity-test').textContent = 'Bij 120 in plaats van 100 huishoudens per bak kunnen ' + plan.higher +
    ' extra adressen worden toegewezen. ' + (plan.double ? 'Eén extra bak bij ' + name(plan.doubleSite) +
    ' zou maximaal ' + plan.double + ' extra adressen bedienen.' : 'Een tweede bak op één plek levert geen extra toewijzingen op.');
  const list = el('impact-rows');
  list.replaceChildren();
  const entries = Object.entries(plan.impact).sort((a,b) => a[1].meters - b[1].meters);
  for (const [code, value] of entries) {
    const index = plan.points.findIndex(p => p.label === code);
    const row = list.insertRow();
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = name(code);
    button.setAttribute('aria-label', siteName(plan.points[index]));
    button.onclick = () => choosePoint(index);
    row.insertCell().append(button);
    for (const item of [name(value.near), meters(value.meters), signed(-value.loss)]) row.insertCell().textContent = item;
    if (value.meters < 100) row.classList.add('close-pair');
  }
}

function showReview() {
  const active = reviewing();
  const audit = municipalPhase();
  const network = phase10() || audit;
  el('municipal').hidden = !audit;
  el('variants11').hidden = el('reference11').hidden = !audit || phase12();
  el('comparison12').hidden = el('audit12').hidden = el('reference12').hidden = !phase12();
  el('old-ground').hidden = audit;
  el('issue-key').hidden = !audit || !isReference(current);
  el('network').hidden = !phase10();
  el('rights9').hidden = network;
  el('parking-key').hidden = !network || !current.parking;
  el('purple-key').hidden = active;
  el('north-btn').hidden = !current.points.some(p => ['V27N', 'Noord'].includes(p.label));
  el('review').hidden = el('review-key').hidden = !active || phase9() || network;
  el('ground').hidden = !phase9() && !network;
  if (phase9() || network) {
    el('balance-wrap').hidden = el('ghost-wrap').hidden = el('delta').hidden = true;
    el('new-key').hidden = false;
    el('capacity').textContent = current.units + ' bakken · maximaal 100 adressen per bak · gemiddeld ' + meters(current.balancedAvg) + ' lopen bij toewijzing';
    const share = (100 * current.miss / current.total).toFixed(1).replace('.', ',');
    el('special').textContent = share + '% zonder toewijzing. De eerdere 1% is alleen een vergelijking. ' +
      current.distance + ' halen de twee afstanden niet bij dezelfde locatie, ' + current.pass +
      ' vallen af door de pas en ' + current.capacity + ' door capaciteit. Vier adressen houden in het model de grijze bak.';
    el('coverage').textContent = fmt(current.total - current.miss) + ' van ' + fmt(current.total) + ' toegewezen binnen beide grenzen. Van de ' +
      fmt(current.total - 4) + ' onderzochte routes zijn er ' + current.far + ' langer dan 275 m.';
    el('gap-rows').replaceChildren();
    for (const [name, count] of current.gaps) {
      const row = el('gap-rows').insertRow();
      row.insertCell().textContent = name;
      row.insertCell().textContent = fmt(count);
    }
    el('ground-result').textContent = (current.rights ? current.rights + ' nieuwe plekken vragen controle van een nutsrecht. ' : '') +
      current.detour + ' adressen lopen meer dan 50 m extra door de toewijzing.';
    if (audit) municipalSummary();
    else if (network) networkSummary();
    else el('ground-result').textContent += ' Alle ingetekende parkeervakken blijven vrij.';
    return;
  }
  if (!active) return;
  if (current.sites === 35) el('change').textContent = 'In deze variant vervallen zowel het oude punt op de kruising als het nieuwe noordpunt bij WH22. Kies een punt om de luchtfoto te zien.';
  el('new-key').hidden = true;
  el('ghost-wrap').hidden = el('delta').hidden = true;
  el('comfort-rows').replaceChildren();
  catalog['8'].forEach((info, i) => {
    const row = el('comfort-rows').insertRow();
    const link = document.createElement('a');
    link.href = i ? '#8-' + i : '#8';
    link.textContent = info.sites === 35 ? 'Zonder WH22' : 'Met WH22';
    link.setAttribute('aria-label', info.label);
    row.insertCell().append(link);
    if (info === current) row.classList.add('active');
    for (const value of [info.units, info.detour, meters(info.maxExtra)]) row.insertCell().textContent = value;
  });
  el('special').textContent = (current.sites === 35 ? 'Zonder het noordpunt houden vijf extra adressen hun grijze bak. Inclusief de negen thuisbakken zijn er 24 uitzonderingen op 2.574 (0,93%). ' : 'Eén extra grijze bak voorkomt een route van 374 m. Inclusief vijf thuisbakken zijn er 18 uitzonderingen op 2.574 (0,70%). ') + current.detour + ' adressen lopen meer dan 50 m extra. Grootste omweg ' +
    meters(current.maxExtra) + ' ten opzichte van de kortste route naar een container.';
  el('balance-wrap').hidden = true;
}

function reset() {
  clearPhoto();
  map.closePopup();
  el('spot').value = '';
  map.fitBounds(bounds, { padding: [18, 54], animate: false });
}

function drawGhost() {
  layers.ghost.clearLayers();
  if (reviewing() || !previous || !el('ghost').checked) return;
  for (const p of previous.points.filter(p => !p.fixed)) {
    L.circleMarker(pos(p), { radius: 16, weight: 3, color: colors.previous, dashArray: '5 3', fill: false, interactive: false }).addTo(layers.ghost);
  }
}

function drawSites() {
  clearPhoto();
  layers.sites.clearLayers();
  layers.circles.clearLayers();
  markers.length = 0;
  el('spot').replaceChildren(new Option('Kies een locatie', ''));
  current.points.forEach((p, i) => {
    const kind = p.fixed ? 'fixed' : 'added';
    const review = reviewFor(p);
    const issue = municipalPhase() && !p.fixed && review?.issues?.length;
    const title = siteName(p) + (issue ? ' · Aandachtspunt' : review?.parking === true ? ' · Parkeerruimte herinrichten' : review ? ' · ' + statusNames[review.status] : p.band == null ? '' : ' · ' + bands[p.band]);
    L.circle(pos(p), { radius: RESIDENTIAL_RADIUS_METERS, color: colors[kind], weight: 1.5, fillOpacity: .12, interactive: false }).addTo(layers.circles);
    const amount = balanced() ? p.assigned : p.load;
    const label = el('loads').checked ? String(amount) : p.label === 'V27N' || p.label === 'Noord' ? '27N' : p.fixed ? p.label : p.label.replace(/^WH/, '');
    const icon = L.divIcon({ className: 'pin ' + kind + (issue ? ' review0' : review?.parking === true ? ' parking' : review && !phase9() && !phase10() && !municipalPhase() ? ' review' + review.status : p.band == null ? '' : ' band' + p.band), html: escapeHtml(label), iconSize: null });
    const marker = L.marker(pos(p), { title, icon }).addTo(layers.sites);
    marker.getElement().dataset.short = el('loads').checked ? label : label.slice(-2);
    markers.push(marker);
    el('spot').add(new Option(title + ' · ' + fmt(amount), i));
    if (review) {
      marker.on('click', () => choosePoint(i));
      return;
    }
    marker.on('click', () => { clearPhoto(); el('spot').value = i; });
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
  showReview();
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
  el('miss-label').textContent = phase9() || phase10() || municipalPhase() ? 'Niet toegewezen' : 'Uitzonderingen';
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
  const options = catalog[id].map((s, i) => new Option(s.label, i));
  const first = defaultVariant(catalog[id]);
  if (first) options.unshift(...options.splice(first, 1));
  el('scenario').replaceChildren(...options);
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

// Keep numbered links stable while opening the municipal plans first.
const defaultVariant = plans => plans === catalog['11'] || plans === catalog['12'] ? 1 : 0;
const variantHash = (id, index) => '#' + id + (index || defaultVariant(catalog[id]) ? '-' + index : '');

function changeStage() {
  const [key, number, code] = location.hash.slice(1).split('-');
  let stage = stages.findIndex(([id]) => id === key);
  if (stage < 0) stage = stages.length - 1;
  const options = catalog[stages[stage][0]];
  const variant = Number.isInteger(+number) && options[+number] ? +number : defaultVariant(options);
  const resetView = current && reviewing();
  const selected = ['11', '12'].includes(key) && code ? code : resetView && !['11','12'].includes(key) ? current.points[el('spot').value]?.label : null;
  current = options[variant];
  if (resetView || reviewing()) reset();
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
  const index = current.points.findIndex(p => p.label === selected);
  if (reviewing() && index >= 0) choosePoint(index);
  if (['11', '12'].includes(key) && code && index >= 0 && innerWidth > 800) el('field').scrollIntoView({ block: 'center' });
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
    const info = catalog[id][defaultVariant(catalog[id])];
    const row = el('rows').insertRow();
    row.dataset.id = id;
    row.insertCell().append(link.cloneNode(true));
    for (const value of [info.total, info.sites, info.miss]) row.insertCell().textContent = fmt(value);
  }
  el('scenario').onchange = () => {
    const id = el('steps').querySelector('[aria-current]').hash;
    location.hash = variantHash(id.slice(1), Number(el('scenario').value));
  };
  for (const id of ['alternate', 'outlines', 'plan-layer', 'vehicle-layer', 'test-layer']) {
    el(id).onchange = () => showLocation(current.points[el('spot').value], !['alternate', 'test-layer'].includes(id));
  }
  el('north-btn').onclick = () => choosePoint(current.points.findIndex(p => ['V27N', 'Noord'].includes(p.label)));
  el('spot').onchange = () => {
    const index = el('spot').value;
    if (index === '') return el('reset').click();
    choosePoint(index);
  };
  el('ghost').onchange = drawGhost;
  el('loads').onchange = () => {
    const selected = el('spot').value;
    drawSites();
    if (reviewing() && selected !== '') choosePoint(selected);
  };
  el('balance').onchange = display;
  el('costs').oninput = estimate;
  el('circles').onchange = () => {
    if (el('circles').checked) layers.circles.addTo(map).eachLayer(layer => layer.bringToBack());
    else layers.circles.remove();
  };
  el('reset').onclick = () => {
    if (municipalPhase() && location.hash.startsWith('#' + auditStage() + '-1-')) history.replaceState(null, '', '#' + auditStage() + '-1');
    reset();
  };

  map.on('zoomend', () => el('map').classList.toggle('compact', map.getZoom() < 14.8));
  window.addEventListener('hashchange', changeStage);
  el('map').classList.toggle('compact', map.getZoom() < 14.8);
  changeStage();
}

start().catch(error => {
  el('status').textContent = 'Onderzoeksgegevens niet beschikbaar. Vernieuw de pagina.';
  console.error(error);
});
