import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

export async function checkResearch(dir) {
  const catalog = JSON.parse(await readFile(join(dir, 'locations.json'), 'utf8'));
  const keys = new Set(['label', 'fixed', 'lat', 'lon', 'name', 'building', 'high', 'flags', 'load', 'assigned', 'unique', 'alone', 'band', 'near25', 'streetCheck']);
  for (const stage of ['1', '2', '3', '3b', '3c', '4', '5', '6', '7']) {
    if (!catalog[stage]?.length) throw new Error('Missing phase ' + stage);
    for (const info of catalog[stage]) {
      const { points, sites, total, miss, far } = info;
      if (stage === '7' && points.some(p => !p.fixed && (![0, 1, 2].includes(p.band) ||
          typeof p.near25 !== 'boolean' || typeof p.streetCheck !== 'boolean' ||
          (p.band === 0 && !p.near25) || (p.band === 2 && p.near25)))) {
        throw new Error('Invalid public distance band');
      }
      if (['6', '7'].includes(stage) && (catalog[stage].length !== (stage === '6' ? 6 : 5) || ![info.mean, info.p95, info.avg, info.balancedAvg].every(Number.isFinite) ||
          points.some(p => ['WH23', 'WH24', 'WH31', 'WH32'].includes(p.label) ||
            (!p.fixed && ![p.unique, p.alone].every(n => Number.isInteger(n) && n >= 0 && n <= total))))) {
        throw new Error('Invalid comparison data');
      }
      if (points.length !== sites || points.filter(s => s.fixed).length !== 9 ||
          miss < 0 || miss > total || far > miss ||
          points.some(p => Object.keys(p).some(key => !keys.has(key)))) {
        throw new Error('Inconsistent coverage snapshot for phase ' + stage);
      }
      for (const [field, capacity] of [['load', info.raw], ['assigned', info.units]]) {
        const sum = points.reduce((n, p) => n + p[field], 0);
        const units = points.reduce((n, p) => n + Math.max(1, Math.ceil(p[field] / 100)), 0);
        if (sum !== total || (capacity && units !== capacity)) throw new Error('Check totals for phase ' + stage);
      }
    }
  }
}
