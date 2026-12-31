import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sites, byId, official, term } from '../../src/bezwaar/decision.js';
import { readDraft, empty, entry } from '../../src/bezwaar/model.js';
import { buildNetwork } from '../../src/bezwaar/routes.js';
test('Amsterdam deadline is inclusive and independent of system timezone', () => {
  assert.equal(term(new Date('2027-02-02T22:59:59Z')).days, 0);
  assert.equal(term(new Date('2027-02-02T23:00:00Z')).days, -1);
  assert.equal(term(new Date('2026-12-28T12:00:00Z')).days, 36);
});
test('new locations, official code and private exclusions', () => {
  assert.equal(sites.length, 24);
  assert.equal(official('WH22'), 'WH22-1');
  for (const id of ['WH03', 'WH08', 'WH23', 'WH24', 'WH26', 'WH31']) assert(!byId.has(id));
});
test('draft validation rejects unknown codes and remote pictures', () => {
  const raw = { ...empty(), version: 1 };
  for (const edit of [
    { ids: ['WH08'] },
    { photos: [{ src: 'https://example.com/photo' }] },
    { ids: ['__proto__'] },
  ]) {
    assert.throws(() => readDraft(JSON.stringify({ ...raw, ...edit })));
  }
});
test('preserve a single narrative and old drafts', () => {
  const raw = { ...empty(), version: 2, ids: ['WH18'], WH18: entry(), story: 'Zelf geschreven' };
  assert.equal(readDraft(JSON.stringify(raw)).story, raw.story);
  raw.version = 1;
  raw.WH18.why = 'Verkeer';
  assert.match(readDraft(JSON.stringify(raw)).story, /Verkeer/);
});
test('shortest path remains on graph, not straight across the corner', () => {
  const net = buildNetwork([
    [
      'Straat',
      [
        [4.73, 52.72],
        [4.73, 52.721],
        [4.731, 52.721],
      ],
    ],
  ]);
  assert.equal(net.route({ lon: 4.73, lat: 52.72 }, { lon: 4.731, lat: 52.721 }).meters, 179);
  assert.equal(net.route({ lon: 4.73, lat: 52.74 }, { lon: 4.731, lat: 52.721 }), null);
});
