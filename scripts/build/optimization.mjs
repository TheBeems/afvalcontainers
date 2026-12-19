import { readFile, writeFile } from 'node:fs/promises';
import { getContainerRestafvalStream, hasPrivateContainerAccess } from '../../src/shared/containers.js';
import { RESIDENTIAL_RADIUS_METERS as radius } from '../../src/shared/coverage.js';
import { haversineMeters } from '../../src/shared/geometry.js';

function verifyMinimum(houses, model) {
  // Orthographic projection shortens distances, so this also tests every
  // possible spherical cover. Use only addresses outside all fixed disks.
  const weighted = houses.filter(h => Object.hasOwn(model.weights, h.id));
  const points = weighted.map(h => {
    const weight = model.weights[h.id];
    if (h.fixed.length || !Number.isSafeInteger(weight) || weight <= 0) {
      throw new Error('Invalid address in cover certificate');
    }
    const lat = h.lat * Math.PI / 180;
    const lon = (h.lon - 4.74) * Math.PI / 180;
    const ref = 52.72 * Math.PI / 180;
    return {
      x: 6371000 * Math.cos(lat) * Math.sin(lon),
      y: 6371000 * (Math.cos(ref) * Math.sin(lat) - Math.sin(ref) * Math.cos(lat) * Math.cos(lon)),
      weight
    };
  });

  // A disk with maximum weight can be moved until two different points
  // touch its rim. Also test singletons and coincident addresses.
  const r = radius + 0.00001;
  function check(x, y) {
    const sum = points.reduce((total, p) =>
      total + (Math.hypot(p.x - x, p.y - y) <= r + 1e-7 ? p.weight : 0), 0);
    if (sum > model.maxWeight) throw new Error('Cover certificate exceeds weight limit');
  }
  for (const [i, a] of points.entries()) {
    check(a.x, a.y);
    for (const b of points.slice(i + 1)) {
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      if (!d || d > 2 * r) continue;
      const k = Math.sqrt(r ** 2 - (d / 2) ** 2) / d;
      for (const sign of [-1, 1]) {
        check(a.x + dx / 2 - sign * k * dy, a.y + dy / 2 + sign * k * dx);
      }
    }
  }
  const total = points.reduce((sum, p) => sum + p.weight, 0);
  if (Math.ceil(total / model.maxWeight) !== model.centers.length) {
    throw new Error('Cover lower bound does not match the number of proposed sites');
  }
  return { count: points.length, total, limit: model.maxWeight };
}

export async function buildOptimization(distDir) {
  const read = async name => JSON.parse(await readFile(
    new URL('../../data/places/warmenhuizen/' + name + '.json', import.meta.url), 'utf8'));
  const [model, containers, addresses, index, summary] = await Promise.all(
    ['optimal-cover', 'container-locations', 'house-map', 'address-index.compact', 'coverage-summary'].map(read));
  const fixed = containers.filter(c => !hasPrivateContainerAccess(c)
    && getContainerRestafvalStream(c)?.status === 'existing');
  if (model.radius !== radius || model.fixedIds.join() !== fixed.map(c => c.id).join()
    || summary.analysisScope.type !== 'built_up_area' || !addresses.length) {
    throw new Error('Check Warmenhuizen optimization inputs');
  }
  const sites = [
    ...fixed.map(({ id, lat, lon, address }) => ({ label: id, lat, lon, address, fixed: true })),
    ...model.centers.map((center, i) => ({ ...center, label: String(i + 1), fixed: false }))
  ];
  const names = new Map(index.map(h => [h.id, h.address]));
  const houses = addresses.map(({ id, lat, lon }) => {
    const house = { id, lat, lon, address: names.get(id), fixed: [], added: [] };
    sites.forEach((s, i) => {
      const d = haversineMeters(lat, lon, s.lat, s.lon);
      if (d <= radius) house[s.fixed ? 'fixed' : 'added'].push([i, d]);
    });
    if (!house.address || !(house.fixed.length + house.added.length)) {
      throw new Error('Check optimization coverage for ' + id);
    }
    return house;
  });
  const proof = verifyMinimum(houses, model);
  const data = { sites, houses, proof, radius, date: summary.generatedAt };
  for (const h of houses) delete h.id;
  await writeFile(distDir + '/optimalisatie/coverage.json', JSON.stringify(data));
}
