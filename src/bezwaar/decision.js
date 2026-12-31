import locations from '../../data/places/warmenhuizen/container-locations.json' with { type: 'json' };
import { escapeHtml } from '../shared/html.js';

export const sites = locations.filter(
  (c) =>
    c.id.startsWith('WH') &&
    c.streams.some((s) => s.status === 'new' && ['semi-rest', 'rest'].includes(s.type)),
);
export const byId = new Map(sites.map((c) => [c.id, c]));
export const official = (id) => (id === 'WH22' ? 'WH22-1' : id);
export const source = 'https://zoek.officielebekendmakingen.nl/gmb-2026-592636.html';
export const reference = 'Gemeenteblad 2026, nr. 592636';
export const formUrl = 'https://www.schagen.nl/bezwaarschrift';
export const today = (date = new Date()) =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Amsterdam' }).format(date);
export function term(date) {
  const days = (Date.parse('2027-02-02') - Date.parse(today(date))) / 86400000;
  return {
    days,
    label:
      days < 0
        ? 'De reguliere termijn liep tot en met 2 februari 2027.'
        : days === 0
          ? 'Vandaag, 2 februari 2027, is de laatste dag voor bezwaar.'
          : 'Bezwaar mogelijk tot en met dinsdag 2 februari 2027 · nog ' +
            days +
            (days === 1 ? ' dag' : ' dagen'),
  };
}
export const action = () => (term().days < 0 ? 'Bezwaar en vervolgprocedure' : 'Bezwaar indienen →');
export function initDecision() {
  const header = document.querySelector('#decision');
  function update() {
    const { days, label } = term();
    header.querySelector('[data-term]').textContent = label;
    header.dataset.stage = days < 0 ? 'closed' : days <= 7 ? 'urgent' : days <= 14 ? 'soon' : 'open';
    document.querySelectorAll('[data-action]').forEach((el) => (el.textContent = action()));
  }
  update();
  setInterval(update, 15000);
  addEventListener('pageshow', update);
  new ResizeObserver(() => {
    document.documentElement.style.setProperty('--bar', header.offsetHeight + 'px');
    dispatchEvent(new Event('resize'));
  }).observe(header);
  document.querySelector('#find-me').onclick = () => document.querySelector('#house-search').focus();
  document.addEventListener(
    'click',
    (e) => {
      const link = e.target.closest('[data-house]');
      if (link && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
        try {
          sessionStorage.setItem('wh-once', link.dataset.house);
        } catch {
          /* handmatig kiezen blijft mogelijk */
        }
      }
    },
    true,
  );
}
export function houseLink(house, ranking) {
  if (house.nearestContainerId ? !house.nearestContainerId.startsWith('WH') : house.city !== 'Warmenhuizen')
    return '';
  const id = house.nearestContainerId;
  return `<p>${ranking[0]?.walkingDistance > 275 ? 'Boven het gemeentelijke streven van 275 m. Controleer de afstand vanaf de perceelgrens. ' : ''}Lokale routeschets kan afwijken. Controleer route en pasrechten.</p><a class="action" data-action data-house="${escapeHtml(house.id)}" href="/bezwaar/${byId.has(id) ? id.toLowerCase() + '/' : ''}">${action()}</a>`;
}
export function locationLink(c) {
  if (!byId.has(c.id)) return '';
  return `<p>Definitief aangewezen · ${official(c.id)}</p><a class="action" data-action href="/bezwaar/${c.id.toLowerCase()}/">${action()}</a>`;
}
