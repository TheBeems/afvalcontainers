import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

export async function checkResearch(dir) {
  const catalog = JSON.parse(await readFile(join(dir, 'locations.json'), 'utf8'));
  const keys = new Set(['label', 'fixed', 'lat', 'lon', 'name', 'building', 'high', 'flags', 'load', 'assigned', 'unique', 'alone', 'band', 'near25', 'streetCheck']);
  for (const stage of ['1', '2', '3', '3b', '3c', '4', '5', '6', '7', '8']) {
    if (!catalog[stage]?.length) throw new Error('Missing phase ' + stage);
    for (const info of catalog[stage]) {
      const { points, sites, total, miss, far } = info;
      if (stage === '8') {
        const reviews = catalog['8'][0].reviews;
        if (catalog['8'].length !== 4 || !Number.isInteger(info.detour) || !Number.isFinite(info.maxExtra) ||
            Object.keys(reviews).length !== 27 || sites !== (total === 2565 ? 35 : 36) || far !== 0 || miss + 2574 - total > 25) throw new Error('Invalid field summary');
        for (const [i, p] of points.entries()) {
          const ref = catalog['7'][0].points[i];
          if (ref.label === 'V27') {
            if (p.label !== 'V27N' || p.lat <= ref.lat || p.band !== 0) throw new Error('Check WH22 near Oudevaart');
          } else if (p.label !== ref.label || p.lat !== ref.lat || p.lon !== ref.lon) throw new Error('Point moved in review');
          if (p.fixed || info !== catalog['8'][0]) continue;
          const r = reviews[p.label];
          if (![0, 1, 2].includes(r.status) || !r.note) throw new Error('Missing site assessment');
          for (const [prefix, item] of [['V', r], ['A', r.alternative]]) {
            if (!item) continue;
            if (!item.bounds.every(Number.isFinite) || item.truck.length !== 4) throw new Error('Invalid map layers');
            const file = p.label === 'V27N' ? 'N27.jpg' : prefix + p.label.slice(1) + '.jpg';
            const photo = await readFile(join(dir, 'aerial', file));
            if (photo.readUInt16BE() !== 0xffd8) throw new Error('Missing photo ' + file);
          }
        }
      }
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
