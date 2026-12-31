import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { sites } from '../src/bezwaar/decision.js';
import { haversineMeters, roundMetric } from '../src/shared/geometry.js';
import { createRateLimiter, fetchWalkingMatrixBatch } from './generator/house-coverage.mjs';

const file = 'data/objection-routes.json';
function fingerprint(houses) {
  const points = items => items.map(({ id, lat, lon }) => [id, lat, lon]);
  return createHash('sha256').update(JSON.stringify([points(houses), points(sites)])).digest('hex');
}

export function rankRoutes(houses, { source, distances }) {
  if (!houses.length || new Set(houses.map(h => h.id)).size !== houses.length ||
      source !== fingerprint(houses) || distances.length !== houses.length)
    throw Error('Adressen of locaties gewijzigd. Voer npm run generate:objection-routes uit.');
  return houses.map(({ id, address, lat, lon }, i) => {
    const row = distances[i];
    if (!Array.isArray(row) || row.length !== sites.length || row.some(d => !Number.isFinite(d) || d < 0))
      throw Error('Onvolledige loopafstanden voor ' + id);
    const routes = sites.map((c, j) => ({
      id: c.id,
      walkingDistance: row[j],
      straightDistance: roundMetric(haversineMeters(lat, lon, c.lat, c.lon)),
    })).sort((a, b) => a.walkingDistance - b.walkingDistance).slice(0, 3);
    return { id, address, lat, lon, routes };
  });
}

export async function objectionAddresses(houses) {
  return rankRoutes(houses, JSON.parse(await readFile(file)));
}

if (import.meta.main) {
  const { houses } = JSON.parse(await readFile('data/places/warmenhuizen/house-coverage.json'));
  const options = { osrmRateLimiter: createRateLimiter(1150) };
  const distances = [];
  for (let i = 0; i < houses.length; i += 60) {
    const jobs = houses.slice(i, i + 60).map(house => ({ house, candidates: sites }));
    const { matrix, destinationContainers } = await fetchWalkingMatrixBatch(jobs, options);
    if (matrix.distances.length !== jobs.length || sites.some((c, j) => c.id !== destinationContainers[j]?.id))
      throw Error('Onverwachte OSRM-matrix');
    distances.push(...matrix.distances);
    console.log(distances.length, '/', houses.length);
  }
  const data = { source: fingerprint(houses), distances };
  rankRoutes(houses, data);
  await writeFile(file, JSON.stringify(data) + '\n');
}
