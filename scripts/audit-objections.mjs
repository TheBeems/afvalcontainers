import { readFile } from 'node:fs/promises';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { sites, official } from '../src/bezwaar/decision.js';
import { buildNetwork } from '../src/bezwaar/routes.js';
import assert from 'node:assert/strict';
const pdf = await getDocument({ data: new Uint8Array(await readFile('data/tekeningen.pdf')) }).promise;
assert.equal(pdf.numPages, 24);
for (const [i, c] of sites.entries()) {
  const text = (await (await pdf.getPage(i + 1)).getTextContent()).items.map((x) => x.str).join(' ');
  assert(
    text.includes(official(c.id)) && text.toLowerCase().includes(c.address.split(' ')[0].toLowerCase()),
    c.id,
  );
}
const { houses } = JSON.parse(await readFile('data/places/warmenhuizen/house-coverage.json'));
const net = buildNetwork(JSON.parse(await readFile('data/walkways.json')));
const map = JSON.parse(await readFile('data/places/warmenhuizen/container-locations.json'));
let lines = 0,
  missing = 0,
  large = 0;
for (const h of houses) {
  for (const r of h.nearestContainers) {
    const c = map.find((c) => c.id === r.id);
    assert(r.routeCacheKey.includes(c.lat.toFixed(6)) && r.routeCacheKey.includes(c.lon.toFixed(6)), c.id);
    const path = net.route(h, c);
    if (path) {
      lines++;
      if (Math.abs(path.meters - r.walkingDistance) > 100) large++;
    } else {
      missing++;
      console.log('No route', h.address, r.id);
    }
  }
}
console.log({
  lines,
  missing,
  large,
  houses: houses.length,
  over150: houses.filter((h) => h.walkingDistance > 150).length,
  over275: houses.filter((h) => h.walkingDistance > 275).length,
});
