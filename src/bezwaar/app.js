import './style.css';
import {generate,available} from './ai-client.js';
import { sites, byId, official, source, reference, term, formUrl, today } from './decision.js';
import { escapeHtml as esc } from '../shared/html.js';
import { questions } from './content.js';
import { network, nearestSites } from './routes.js';
import { draw, altInfo } from './plan.js';
import { place, description, empty, entry, readDraft } from './model.js';

const $ = (sel) => document.querySelector(sel);
const view = $('#view');
const slug = location.pathname.split('/').filter(Boolean)[1] || '';
const names = ['Locatie', 'Je bezwaar', 'Controle', 'Indienen'];
const faq = slug === 'veelgestelde-vragen';
const links = `<p><a href="${source}" target="_blank" rel="noopener">Besluit en beantwoording ↗</a> · <a href="/bezwaar/tekeningen.pdf" target="_blank" rel="noopener">Alle tekeningen ↗</a></p>`;
let s = empty(),
  addresses = [],
  net,
  step = 0,
  dirty = false,
  busy = false,
  timer;
const home = () => addresses.find((a) => a.address === s.address);
const selected = () => s.ids.map((id) => byId.get(id));
const field = (k, label, value = '', type = 'text') =>
  `<label>${esc(label)}<input data-key="${k}" type="${type}" value="${esc(value)}"></label>`;
const area = (k, label, v = '', rows = 3) =>
  `<label>${esc(label)}<textarea rows="${rows}" data-key="${k}">${esc(v)}</textarea></label>`;
const check = (key, label, yes) =>
  `<label><input type="checkbox" data-key="${key}" ${yes ? 'checked' : ''}> ${esc(label)}</label>`;
const button = (op, label, primary = false) =>
  `<button data-do="${op}" class="${primary ? 'primary' : ''}">${esc(label)}</button>`;
const note = (text) => {
  clearTimeout(timer);
  $('#status').textContent = text;
  timer = setTimeout(() => ($('#status').textContent = ''), 7000);
};
function download(data, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(data);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
function deadline() {
  const { days, label } = term();
  $('#deadline').textContent = label;
  if (days < 0 && !faq && !$('#closed')) {
    view.innerHTML =
      '<h1 id="closed">Bezwaar en vervolgprocedure</h1><p>De reguliere termijn is voorbij. Heb je bezwaar gemaakt? Bewaar de ontvangstbevestiging en let op post over de hoorzitting en de beslissing. Neem bij bijzondere omstandigheden of een gemiste termijn contact op met Schagen of een juridisch adviseur.</p>' +
      links +
      faqList();
    $('#steps').replaceChildren();
    $('footer').hidden = true;
  }
  return days < 0;
}
const faqList = () =>
  questions.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('') +
  '<p><a href="https://www.schagen.nl/bezwaar-en-beroep">Bezwaar en beroep bij Schagen</a></p>';
function alternative(c) {
  const a = s[c.id].alt;
  return `<p>Klik op de kaart om een alternatief aan te wijzen, of beschrijf de plek in de tekst. De plaatsbaarheid moet nog worden onderzocht.</p>
  <canvas class="pick" data-map="${c.id}" aria-label="Schets van de omgeving bij ${c.id}"></canvas>
  <small>© OpenStreetMap-bijdragers · schets, geen officiële tekening</small>
  ${a ? `<p>${esc(altInfo(c, a, home(), net))}</p>${button('remove:' + c.id, 'Markering verwijderen')}` : ''}`;
}
function photos() {
  return `<p>Vermijd herkenbare personen, kentekens en medische details. Kies maximaal tien foto’s. Locatiegegevens worden verwijderd.</p>
  <input type="file" id="photos" aria-label="Foto’s toevoegen" multiple accept="image/jpeg,image/png,image/webp">
  ${s.photos.map((p, i) => `<aside><img width="320" src="${p.src}" alt="Foto ${i + 1}">${field('photo' + i + '.caption', 'Wat zie je hier en bij welke locatie?', p.caption)}${field('photo' + i + '.date', 'Datum foto indien bekend', p.date, 'date')}${button('delete:' + i, 'Foto verwijderen')}</aside>`).join('')}`;
}
function card(c) {
  return `<article class="site">
    <div class="aerial"><img src="/bezwaar/${c.id}.jpg" alt="Luchtfoto met de geschatte plek van ${official(c.id)} in het midden"></div>
    <div class="site-info">
      <div class="site-top"><strong>${official(c.id)}</strong>${button('drop:' + c.id, 'Verwijderen')}</div>
      <h2>Bij ${esc(c.address)}</h2>
      <p class="caption">Het rode vierkant geeft de plek bij benadering aan.</p>
      <details><summary>Bekijk de situatietekening</summary><img src="/bezwaar/${c.id}.png" alt="Nieuwe situatie volgens de gemeente voor ${official(c.id)}"><a href="/bezwaar/tekeningen.pdf" target="_blank" rel="noopener">Alle tekeningen ↗</a></details>
    </div>
  </article>`;
}
function locations() {
  const chosen = s.ids.length > 0;
  const address = `<label>Woonadres (optioneel)<input data-key="address" list="addresses" autocomplete="off" placeholder="Straat en huisnummer" value="${esc(s.address)}"></label>
  <datalist id="addresses">${addresses.map((a) => '<option value="' + esc(a.address) + '"></option>').join('')}</datalist>`;
  return `<h1>${chosen ? (s.ids.length === 1 ? 'Bezwaar tegen ' + official(s.ids[0]) : 'Je gekozen locaties') : 'Waar wil je bezwaar tegen maken?'}</h1>
    ${chosen ? selected().map(card).join('') + '<small>Luchtfoto © Samenwerkingsverband Beeldmateriaal 2026 · CC BY</small>' : ''}
    ${home() ? '<details><summary>Woonadres wijzigen</summary>' + address + '</details>' : address}
    <div id="nearby">${nearby()}</div>`;
}
const suggestions = new WeakMap();
function nearby() {
  const a = home();
  if (a && !suggestions.has(a)) suggestions.set(a, nearestSites(a, sites, net));
  const routes = suggestions.get(a) || [];
  const available = sites.filter((c) => !s.ids.includes(c.id) && !routes.some(r => r.id === c.id));
  const picker = `<label>Locatie<select id="picker"><option value="">Kies een straat of code</option>${available
    .sort((a, b) => a.address.localeCompare(b.address, 'nl', { numeric: true }))
    .map((c) => `<option value="${c.id}">${esc(c.address)} · ${official(c.id)}</option>`)
    .join('')}</select></label>`;
  const more = !available.length ? '' : !a && !s.ids.length ? picker :
    '<details><summary>Een andere locatie kiezen</summary>' + picker + '</details>';
  if (!a) return more;
  return `<h2>Nieuwe locaties bij jou in de buurt</h2>
    <p>Vanaf ${esc(a.address)}</p>
    ${routes.map(({id, walkingDistance, estimated}) => {
      const chosen = s.ids.includes(id);
      const code = official(id);
      return `<button type="button" class="near" data-do="${chosen ? 'drop' : 'pick'}:${id}" aria-pressed="${chosen}">
        <span><strong>${code}</strong> · ${esc(byId.get(id).address)}
        <small>${Math.round(walkingDistance)} m lopen${estimated ? ' (schatting)' : ''}</small></span>
        <span>${chosen ? '✓ Gekozen' : 'Kies'}</span></button>`;
    }).join('')}${more}`;
}
function grounds() {
  return `<h1>Vertel wat er speelt</h1>
    <p>${s.ids.map((id) => esc(place(id))).join(' · ')}</p>
    ${area('story', 'Wat betekent deze plek voor jou en wat zou je graag anders zien?', s.story, 8)}
    <small>Schrijf zoals je het zelf zou vertellen. Laat namen, adressen en medische details weg.${s.ids.length > 1 ? ' Benoem per locatie wat je bezwaar is.' : ''}</small>
    <details><summary>Hulp bij het schrijven</summary><p>Wat merk je straks zelf van de container? Beschrijf bijvoorbeeld waar je moet oversteken, wat het lopen lastig maakt of hoe de plek je uitzicht beïnvloedt. Leg uit wat je hebt gezien en welke oplossing je voorstelt.</p></details>
    <details ${s.photos.length ? 'open' : ''}><summary>Foto’s toevoegen${s.photos.length ? ' (' + s.photos.length + ')' : ''}</summary>${photos()}</details>
    ${selected()
      .map(
        (c) =>
          `<details ${s[c.id].alt ? 'open' : ''}><summary>Andere plek voorstellen voor ${official(c.id)}</summary>${alternative(c)}</details>`,
      )
      .join('')}
    ${home() ? check('showHome', 'Neem mijn adres en route op in het PDF-dossier', s.showHome) : ''}
    <p class="privacy">OpenAI ontvangt alleen je toelichting en de gekozen containercodes. Je geselecteerde woonadres sturen we niet mee. Typ je zelf een adres in je toelichting, dan gaat het wél mee. Laat namen, adressen en medische gegevens weg. <a href="#privacy">Meer over privacy</a></p>`;
}
function review() {
  return `<h1>Lees je bezwaar na</h1>
  <p>${s.ids.map((id) => esc(place(id))).join(' · ')}</p>
  ${s.warning ? '<p role="alert">' + esc(s.warning) + '</p>' : ''}
  ${area('text', 'Pas de tekst gerust aan', s.text, 11)}
  <small id="count">${s.text.length} tekens</small>
  ${s.undo ? button('undo', 'Vorige versie terugzetten') : ''}
  <details><summary>Tekst opnieuw laten schrijven</summary><p>Alleen je oorspronkelijke toelichting en de locatiecodes gaan naar OpenAI. Je huidige tekst blijft beschikbaar als vorige versie.</p>${button('ai', 'Opnieuw met OpenAI')}</details>
  ${check('ok', 'Ik heb de tekst en de gekozen locaties gecontroleerd.', false)}`;
}
function copyField(id, title, val, multi = false) {
  return `<div class="copy"><label>${title}${multi ? `<textarea id="${id}" rows="${id === 'reason' ? 8 : 3}" readonly>${esc(val)}</textarea>` : `<input id="${id}" value="${esc(val)}" ${id === 'ref' ? 'data-key="ref"' : 'readonly'}>`}</label>${button('copy:' + id, 'Kopieer')}</div>`;
}
function submit() {
  if (!s.method)
    return `<h1>Hoe wil je het bezwaar indienen?</h1><div class="methods">${button('digital', 'Digitaal met DigiD', true)}${button('paper', 'Brief per post')}</div>`;
  const paper = s.method === 'paper';
  return `<h1>${paper ? 'Brief per post' : 'Digitaal met DigiD'}</h1>
  ${
    paper
      ? `${field('name', 'Naam', s.name)}${field('street', 'Straat en huisnummer', s.street)}${field('city', 'Postcode en woonplaats', s.city)}${field('phone', 'Telefoonnummer (optioneel)', s.phone, 'tel')}
  ${button('letter', 'Download bezwaarbrief', true)}
  <p>Print en onderteken de brief. Stuur hem met eventuele bijlagen naar het college van B&amp;W van Schagen, Postbus 8, 1740 AA Schagen. Je kunt de brief ook afgeven op het gemeentehuis. Bewaar het bewijs.</p>`
      : `<p>Kopieer de vier velden naar het formulier van Schagen. Je hebt daar 15 minuten per pagina. Verstuur zelf en bewaar de bevestiging.</p>
  <a class="btn primary" href="${formUrl}" target="_blank" rel="noopener noreferrer">Open het formulier van Schagen ↗</a>
  ${copyField('date', 'Datum besluit', '15-12-2026')}
  ${copyField('ref', 'Ons kenmerk', s.ref ?? reference)}
  <small>Dit is het publicatienummer. Vul hier het kenmerk van Schagen in als je dat hebt gekregen.</small>
  ${copyField('description', 'Omschrijving besluit', description(s.ids), true)}
  ${copyField('reason', 'Waarom bent u het niet eens met het besluit?', s.text, true)}
  <details><summary>Past de tekst niet?</summary><p>Vat de kern samen en voeg je volledige dossier toe. Schagen accepteert maximaal vijf bestanden van elk 5 MB en samen 22 MB.</p></details>`
  }
  <p>${button('pdf', 'Download PDF-dossier (optioneel)')}</p>
  <small>De Dorpsraad verstuurt niets namens jou.</small>`;
}
function valid() {
  if (!s.ids.length) return 'Kies een locatie.';
  if (!step && s.address && !home()) return 'Kies een adres uit de lijst of maak het adresveld leeg.';
  if (step === 1 && !s.story.trim()) return 'Vertel kort wat je bezwaar is.';
  if (step === 2 && (!s.text.trim() || !view.querySelector('[data-key="ok"]').checked))
    return 'Lees je tekst na en vink de controle aan.';
}
function select(id, yes) {
  if (!byId.has(id)) return;
  if (yes) {
    s[id] ??= entry();
    if (!s.ids.includes(id)) s.ids.push(id);
  } else {
    s.ids = s.ids.filter((x) => x !== id);
    delete s[id];
  }
}
async function prepare(ai) {
  const base = JSON.stringify([s.ids, s.story]);
  const unchanged = base === s.base && s.text?.trim();
  if (!ai && unchanged) {
    step = 2;
    render(true);
    return;
  }
  const previous = s.text;
  if (
    previous &&
    !unchanged &&
    !confirm('Je invoer is gewijzigd. Een nieuw concept maken? Je kunt de vorige versie nog terugzetten.')
  )
    return;
  s.warning = '';
  let result = s.story.trim();
  if (ai && s.story.trim().length > 6000)
    return note(
      'OpenAI kan hier maximaal 6.000 tekens verwerken. Kort je toelichting in of kies Zelf schrijven.',
    );
  if (ai) {
    busy = true;
    view.inert = true;
    $('footer').inert = true;
    note('Je concept wordt geschreven…');
    try {
      const response = await generate(s.ids,s.story.trim());
      if (!response.ok) throw Error(String(response.status));
      const data = await response.json();
      if (!data.text?.trim()) throw Error();
      result = data.text.trim();
    } catch (error) {
      s.warning =
        error.message === '403'
          ? 'De beveiligingscontrole is niet afgerond. Je kunt zelf verder schrijven.'
          : error.message === '503'
          ? 'De schrijfhulp is tijdelijk niet beschikbaar. Je tekst blijft behouden.'
          : error.message === '429'
            ? 'De aanvraaglimiet is bereikt. Probeer het later opnieuw of schrijf zelf verder.'
            : 'OpenAI is nu niet beschikbaar. Je kunt hieronder zelf verder schrijven.';
      if (unchanged) result = previous;
    } finally {
      busy = false;
      view.inert = false;
      $('footer').inert = false;
      note('');
    }
  }
  if (previous && previous !== result) s.undo = previous;
  s.text = result;
  s.base = base;
  step = 2;
  dirty = true;
  render(true);
}
view.oninput = (e) => {
  const el = e.target,
    key = el.dataset.key;
  if (!key || key === 'ok') return;
  dirty = true;
  if (key.startsWith('photo')) {
    const [photo, prop] = key.split('.');
    s.photos[Number(photo.slice(5))][prop] = el.value;
  } else s[key] = el.type === 'checkbox' ? el.checked : el.value;
  if (key === 'address') $('#nearby').innerHTML = nearby();
  if (key === 'ref') el.closest('.copy').querySelector('button').textContent = 'Kopieer';
  if (key === 'text') {
    $('#count').textContent = s.text.length + ' tekens';
    view.querySelector('[data-key="ok"]').checked = false;
  }
};
function render(focus = false) {
  if (deadline()) return;
  $('#steps').innerHTML = names
    .map((n, i) => `<span ${step === i ? 'aria-current="step"' : ''}>${i + 1} · ${n}</span>`)
    .join('');
  const y = scrollY;
  view.innerHTML =
    [locations, grounds, review, submit][step]() +
    `<div class="row">${step ? button('back', step === 3 && s.method ? '← Andere manier' : '← Terug') : '<span></span>'}${step === 1 ? button('next', s.text ? 'Naar mijn concept' : 'Zelf schrijven') + button('ai', 'Concept maken met OpenAI', true) : step === 0 && s.ids.length ? button('next', 'Verder naar je bezwaar →', true) : step === 2 ? button('next', 'Verder naar indienen →', true) : ''}</div>`;
  for (const canvas of view.querySelectorAll('canvas')) {
    const id = canvas.dataset.map;
    draw(canvas, net, byId.get(id), home(), s[id].alt, (a) => {
      if (confirm('Deze plek als alternatief markeren?')) {
        s[id].alt = a;
        dirty = true;
        render();
      }
    });
  }
  if(!available) view.querySelectorAll('[data-do=ai]').forEach(el=>el.closest('details')?.remove()||el.remove())
  if (focus) {
    view.focus({ preventScroll: true });
    scrollTo(0, 0);
  } else scrollTo(0, y);
}
view.onchange = async (e) => {
  if (e.target.id === 'picker' && e.target.value) {
    select(e.target.value, true);
    dirty = true;
    render(true);
    return;
  }
  if (e.target.id !== 'photos' || busy) return;
  busy = true;
  dirty = true;
  try {
    for (const file of e.target.files) {
      if (file.size > 25000000 || s.photos.length >= 10)
        throw Error('Limiet bereikt. Maximaal 10 foto’s van elk 25 MB.');
      const image = await createImageBitmap(file);
      const c = document.createElement('canvas'),
        scale = Math.min(1, 1200 / Math.max(image.width, image.height));
      c.width = image.width * scale;
      c.height = image.height * scale;
      c.getContext('2d').drawImage(image, 0, 0, c.width, c.height);
      image.close();
      let src = c.toDataURL('image/jpeg', 0.8);
      for (let q = 0.65; src.length > 420000 && q > 0.12; q -= 0.12) src = c.toDataURL('image/jpeg', q);
      if (src.length > 420000) throw Error('Gebruik een kleinere foto.');
      s.photos.push({ src, caption: '', date: '' });
    }
  } catch (error) {
    note('Foto niet verwerkt. ' + error.message);
  } finally {
    busy = false;
    render();
  }
};
view.onclick = async (e) => {
  const op = e.target.closest('[data-do]')?.dataset.do;
  if (!op || busy || deadline()) return;
  const [name, id] = op.split(':');
  if (name === 'copy') {
    const input = $('#' + id);
    try {
      await navigator.clipboard.writeText(input.value);
      e.target.textContent = '✓ Gekopieerd';
      note('Tekst gekopieerd');
    } catch {
      input.focus();
      input.select();
      note('Tekst geselecteerd. Kopieer handmatig.');
    }
    return;
  }
  if (name === 'pdf' || name === 'letter') {
    if (name === 'letter' && (!s.name.trim() || !s.street.trim() || !s.city.trim()))
      return note('Vul naam en volledig adres in.');
    busy = true;
    view.inert = true;
    note('PDF maken…');
    try {
      const { documents } = await import('./pdf.js');
      const files = await documents(s, home(), net, name === 'letter');
      if (deadline()) return;
      for (const [title, bytes] of files)
        download(
          new Blob([bytes], { type: 'application/pdf' }),
          title + '-' + s.ids.join('-') + '-' + today() + '.pdf',
        );
      note('PDF gemaakt. Controleer de download voor verzending.');
    } catch (error) {
      note('PDF niet gemaakt. ' + error.message);
    } finally {
      busy = false;
      view.inert = false;
    }
    return;
  }

  if (name === 'next' || name === 'ai') {
    const msg = valid();
    if (msg && !(name === 'ai' && step === 2)) return note(msg);
    if (name === 'ai' || step === 1) return prepare(name === 'ai');
    step++;
    s.method = null;
  }
  if (name === 'back') {
    if (step === 3 && s.method) s.method = null;
    else step--;
  }
  if (name === 'undo') {
    [s.text, s.undo] = [s.undo, s.text];
    s.warning = 'Controleer of deze versie nog bij de gekozen locaties past.';
  }
  if (name === 'drop' || name === 'pick') select(id, name === 'pick');
  if (name === 'remove') delete s[id].alt;
  if (name === 'delete') s.photos.splice(Number(id), 1);
  if (name === 'paper' || name === 'digital') s.method = name;
  dirty = true;
  note('');
  render(!['delete', 'remove'].includes(name));
};
$('#clear').onclick = () => {
  if (!busy && confirm('Alle ingevulde gegevens in deze pagina wissen?')) {
    dirty = false;
    location.replace('/bezwaar/');
  }
};
$('#save').onclick = () => {
  if (busy) return;
  const draft = { ...s, version: 2 };
  for (const c of sites) if (!s.ids.includes(c.id)) delete draft[c.id];
  download(new Blob([JSON.stringify(draft)], { type: 'application/json' }), 'concept-bezwaar.json');
  dirty = false;
};
$('#load').onchange = async (e) => {
  const file = e.target.files[0];
  if (!file || busy || !net) return;
  try {
    if (file.size > 10000000) throw Error();
    const next = readDraft(await file.text());
    if (dirty && !confirm('Huidig concept vervangen?')) return;
    s = next;
    step = 0;
    dirty = true;
    render(true);
  } catch {
    note('Dit concept kan niet worden gelezen.');
  } finally {
    e.target.value = '';
  }
};
addEventListener('beforeunload', (e) => {
  if (dirty) {
    e.preventDefault();
    e.returnValue = '';
  }
});
addEventListener('pageshow', deadline);
setInterval(deadline, 10000);
async function start() {
  if (faq) {
    deadline();
    view.innerHTML =
      '<h1>Veelgestelde vragen</h1>' +
      links +
      faqList() +
      '<a class="btn" href="/bezwaar/">Naar bezwaar en procedure</a>';
    $('footer').hidden = true;
    return;
  }
  if (deadline()) return;
  [addresses, net] = await Promise.all([fetch('/bezwaar/addresses.json').then((r) => r.json()), network()]);
  try {
    const id = sessionStorage.getItem('wh-once');
    sessionStorage.removeItem('wh-once');
    s.address = addresses.find((a) => a.id === id)?.address || '';
  } catch {}

  if (byId.has(slug.toUpperCase())) select(slug.toUpperCase(), true);
  render(true);
}
start().catch((e) => {
  console.error(e);
  view.innerHTML =
    'De kaartgegevens laden niet. Vernieuw deze pagina of ga naar <a href="https://www.schagen.nl/bezwaar-en-beroep">Schagen</a>.';
});
