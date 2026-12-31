import { official, byId, reference } from './decision.js';
import { topics, interests } from './content.js';

export const place = (id) => official(id) + ' (omgeving ' + byId.get(id).address + ')';
export const description = (ids) =>
  'Aanwijzingsbesluit locaties ondergrondse containers Warmenhuizen van het college van B&W van Schagen van 15 december 2026, gepubliceerd op 22 december 2026 in ' +
  reference +
  ', voor zover dit betrekking heeft op ' +
  ids.map(place).join(', ') +
  '.';
export function measurements(home, id, net) {
  const stored = home?.routes.find((r) => r.id === id);
  const route = net.route(home, byId.get(id));
  return [
    Number.isFinite(stored?.walkingDistance)
      ? 'Onderzoeksroute vanaf adrespunt: ' +
        stored.walkingDistance +
        ' m lopen, ' +
        stored.straightDistance +
        ' m hemelsbreed.'
      : 'Geen opgeslagen afstand voor deze combinatie.',
    route
      ? 'Lokale routeschets: circa ' +
        route.meters +
        ' m, inclusief rechte aansluitingen van ' +
        route.gap +
        ' en ' +
        route.endGap +
        ' m. Controleer deze stukken ter plaatse.'
      : 'Geen lokale route gevonden.',
  ].join(' ');
}
export const empty = () => ({
  ids: [],
  address: '',
  showHome: true,
  story: '',
  photos: [],
  name: '',
  street: '',
  city: '',
  phone: '',
});
export const entry = () => ({ interest: [], selected: [], why: '', request: '' });
export function readDraft(json) {
  const raw = JSON.parse(json);
  if (
    ![1, 2].includes(raw.version) ||
    !Array.isArray(raw.ids) ||
    raw.ids.some((id) => !byId.has(id)) ||
    !Array.isArray(raw.photos) ||
    raw.photos.length > 10
  )
    throw Error();
  const data = empty();
  function copyText(to, from, keys) {
    for (const key of keys) if (typeof from[key] === 'string') to[key] = from[key];
  }
  copyText(data, raw, ['address', 'name', 'street', 'city', 'phone', 'text', 'story', 'base', 'ref']);
  data.showHome = raw.showHome === true;
  data.ids = [...new Set(raw.ids)];
  for (const id of data.ids) {
    const from = raw[id],
      to = (data[id] = entry());
    copyText(to, from, ['why', 'request', ...Object.keys(topics)]);
    to.interest = from.interest.filter((x) => interests.includes(x));
    to.selected = from.selected.filter((x) => Object.hasOwn(topics, x));
    if (
      from.alt &&
      Number.isFinite(from.alt.lat) &&
      Number.isFinite(from.alt.lon) &&
      Math.abs(from.alt.lat - 52.723) < 0.04 &&
      Math.abs(from.alt.lon - 4.74) < 0.07
    )
      to.alt = { lat: from.alt.lat, lon: from.alt.lon };
  }
  for (const p of raw.photos) {
    if (!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(p.src)) throw Error();
    const photo = { src: p.src };
    copyText(photo, p, ['caption', 'date']);
    data.photos.push(photo);
  }
  if (raw.version === 1) {
    data.story = data.ids
      .map((id) => {
        const r = data[id];
        return [official(id), r.why, ...r.selected.map((k) => r[k]), r.request].filter(Boolean).join('\n');
      })
      .join('\n\n');
    data.base = JSON.stringify([data.ids, data.story]);
  }
  return data;
}
