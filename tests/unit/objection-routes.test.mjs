import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { rankRoutes } from '../../scripts/objection-routes.mjs';
import { sites } from '../../src/bezwaar/decision.js';

const { houses } = JSON.parse(await readFile('data/places/warmenhuizen/house-coverage.json'));
const matrix = JSON.parse(await readFile('data/objection-routes.json'));

test('every address gets the three shortest OSRM distances among all new locations', () => {
  assert.equal(sites.length, 24);
  const rows = rankRoutes(houses, matrix);
  assert.equal(rows.length, houses.length);
  for (const [i, { id, routes }] of rows.entries()) {
    assert.equal(id, houses[i].id);
    assert.equal(new Set(routes.map(r => r.id)).size, 3);
    const shortest = matrix.distances[i].toSorted((a, b) => a - b).slice(0, 3);
    assert.deepEqual(routes.map(r => r.walkingDistance), shortest);
    for (const route of routes) {
      const j = sites.findIndex(c => c.id === route.id);
      assert.equal(route.walkingDistance, matrix.distances[i][j]);
      assert.ok(Number.isFinite(route.straightDistance));
    }
  }
});

test('stale coordinates, row order and missing OSRM values block publication', () => {
  assert.throws(() => rankRoutes(houses.toReversed(), matrix), /gewijzigd/);
  assert.throws(() => rankRoutes(houses.with(0, { ...houses[0], lat: 0 }), matrix), /gewijzigd/);
  const distances = matrix.distances.with(0, matrix.distances[0].with(23, null));
  assert.throws(() => rankRoutes(houses, { ...matrix, distances }), /Onvolledige/);
});
