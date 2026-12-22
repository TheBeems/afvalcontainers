import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

export async function checkResearch(dir) {
  const catalog = JSON.parse(await readFile(join(dir, 'locations.json'), 'utf8'));
  verifyPhase12(catalog);
  for (const stage of ['11', '12']) {
    for (const r of catalog[stage][0].audit) {
      const [west, south, east, north] = r.bounds;
      const inside = ([lat, lon]) => south < lat && lat < north && west < lon && lon < east;
      if (r.vehicle?.length !== 4 || !r.vehicle.every(inside)) throw new Error('Check truck ' + r.label);
      if (!r.page) continue;
      const [[s, w], [n, e]] = r.planBounds;
      if (r.container.length !== 4 || !r.container.every(inside) || !r.planBounds.every(inside) ||
          !r.container.every(([lat, lon]) => s < lat && lat < n && w < lon && lon < e)) {
        throw new Error('Check plan bounds ' + r.label);
      }
      const photo = await readFile(join(dir, 'aerial', 'final-' + r.label + '.jpg'));
      const plan = await readFile(join(dir, 'aerial', 'plan-' + r.label + '.png'));
      if (photo.readUInt16BE() !== 0xffd8 || plan.readUInt32BE() !== 0x89504e47) {
        throw new Error('Missing aerial image or drawing ' + r.label);
      }
    }
  }
  const keys = new Set(['label', 'fixed', 'lat', 'lon', 'name', 'building', 'high', 'flags', 'load', 'assigned', 'unique', 'alone', 'band', 'near25', 'streetCheck']);
  for (const stage of ['1', '2', '3', '3b', '3c', '4', '5', '6', '7', '8', '9', '10', '11', '12']) {
    if (!catalog[stage]?.length) throw new Error('Missing phase ' + stage);
    for (const info of catalog[stage]) {
      const { points, sites, total, miss, far } = info;
      if (stage === '9' || stage === '10') {
        const reviews = catalog[stage][0].reviews;
        const added = points.filter(p => !p.fixed);
        if (total !== 2574 || info.units !== sites || new Set(points.map(p => p.label)).size !== sites ||
            miss !== info.distance + info.pass + info.capacity + 4 || far > info.distance ||
            info.rights !== added.filter(p => reviews[p.label]?.rights).length ||
            points.some(p => !Number.isInteger(p.assigned) || p.assigned < (stage === '10' ? 0 : 1) || p.assigned > 100)) {
          throw new Error('Check coverage and capacity in phase ' + stage);
        }
        if (stage === '10') {
          const parking = added.filter(p => reviews[p.label]?.parking).length;
          if (![30, 33, 36, 39].includes(sites) || info.parking !== parking || parking > (info.rebuild ? 5 : 0) ||
              ![info.mean, info.p95, info.higher, info.double, info.pairs, info.minimum].every(Number.isFinite) ||
              info.minimum < 69.5 || info.far > info.distance || Object.keys(info.impact).length !== added.length ||
              JSON.stringify(points.filter(p => p.fixed).map(p => [p.label, p.lat, p.lon])) !==
                JSON.stringify(catalog['9'][1].points.filter(p => p.fixed).map(p => [p.label, p.lat, p.lon]))) {
            throw new Error('Invalid phase 10 scenario');
          }
          for (const p of added) {
            const item = info.impact[p.label];
            if (!points.some(q => q.label === item.near && p !== q) || item.meters < 69.5 ||
                ![item.far, item.loss, item.longer].every(Number.isInteger)) throw new Error('Check impact ' + p.label);
          }
        }
        for (const p of added) {
          const r = reviews[p.label];
          if (!r?.parcel || !r.plot.length || r.space.length !== 4 || r.truck.length !== 4 ||
              r.approach.length < 4 || r.road < 0.25 || r.boundary < 0.09 || r.tree < 5 ||
              r.building < 3 || r.junction < 10 || !r.bounds.every(Number.isFinite) ||
              r.access[0] !== p.lat || r.access[1] !== p.lon ||
              (info === catalog['9'][0] && r.rights)) throw new Error('Check footprint ' + p.label);
          const photo = await readFile(join(dir, 'aerial', p.label + '.jpg'));
          if (photo.readUInt16BE() !== 0xffd8) throw new Error('Missing photo ' + p.label);
        }
      }
      if (stage === '11' || stage === '12') {
        const { audit } = catalog[stage][0];
        const { reviews } = catalog['11'][0];
        const checks = new Map(audit.map(item => [item.label, item]));
        const fixed = plan => plan.points.filter(p => p.fixed).map(p => [p.label, p.lat, p.lon]);
        const proposed = points.filter(p => !p.fixed && reviews[p.label]);
        if (checks.size !== 33 || audit.filter(a => a.fixed).length !== 9 ||
            JSON.stringify(fixed(info)) !== JSON.stringify(fixed(catalog['10'][0])) ||
            total !== 2574 || sites < 28 || sites > 33 || sites !== info.units ||
            new Set(points.map(p => p.label)).size !== sites ||
            total - miss !== total - catalog[stage][1].miss + info.win - info.loss ||
            miss !== info.distance + info.pass + info.capacity + 4 ||
            points.some(p => !Number.isInteger(p.assigned) || p.assigned < 0 || p.assigned > 100) ||
            !['reference', 'hybrid'].includes(info.kind) && (info.minimum < 84 || proposed.length !== sites - 9)) {
          throw new Error('Invalid comparison in phase ' + stage);
        }
        for (const field of ['parking', 'utilities', 'rights']) {
          if (info[field] !== proposed.filter(p => reviews[p.label][field]).length) throw new Error('Review ' + field);
        }
        for (const p of points) {
          const r = reviews[p.label] || checks.get(p.label);
          if (!r || !r.bounds.every(Number.isFinite) || Math.abs(r.access[0] - p.lat) > 1e-7 || Math.abs(r.access[1] - p.lon) > 1e-7 ||
              (!r.issues && (!r.parcel || !r.plot.length || r.space.length !== 4 || r.truck.length !== 4 ||
                r.approach.length < 4 || r.road < .25 || r.boundary < .09 || r.tree < 5 || r.building < 3 || r.junction < 13))) {
            throw new Error('Invalid location in phase ' + stage + ' · ' + p.label);
          }
          const photo = await readFile(join(dir, 'aerial', p.label + '.jpg'));
          if (photo.readUInt16BE() !== 0xffd8) throw new Error('Missing photo ' + p.label);
        }
      }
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
        if (sum !== (stage === '9' || stage === '10' || stage === '11' || stage === '12' ? total - miss : total) || (capacity && units !== capacity)) throw new Error('Check totals for phase ' + stage);
      }
    }
  }
}

function verifyPhase12(catalog) {
  const [variant, town] = catalog['12'];
  const { streets, audit } = variant;
  const total = index => streets.reduce((sum, row) => sum + row[index], 0);
  if (catalog['12'].length !== 2 || town.kind !== 'reference' || town.sites !== 33 ||
      JSON.stringify(variant.points) !== JSON.stringify(catalog['11'][0].points) ||
      total(1) + 4 !== variant.miss || total(2) !== variant.win || total(3) !== variant.loss ||
      total(4) !== town.far || total(5) !== variant.far || audit.length !== 33) {
    throw new Error('Invalid phase 12 comparison or street totals');
  }
  for (const [i, r] of audit.filter(r => !r.fixed).entries()) {
    const hasPlot = r.meters <= 25;
    if (r.page !== i + 1 || !Array.isArray(r.previousIssues) || !Number.isFinite(r.movement) ||
        !Number.isFinite(r.meters) || (r.meters === 0) !== (r.issues.length === 0) ||
        hasPlot !== Boolean(r.test) || (hasPlot && (r.test.length !== 4 || r.truck.length !== 4 || r.testPath.length < 4)) ||
        !town.points.some(p => p.label === r.label && !p.fixed)) throw new Error('Invalid phase 12 audit ' + r.label);
  }
  for (const plan of [variant, town]) {
    for (const p of plan.points.filter(p => !p.fixed)) {
      const impact = plan.impact[p.label];
      if (!plan.points.some(q => q.label === impact.near && q !== p) ||
          ![impact.loss, impact.far, impact.longer].every(Number.isInteger)) throw new Error('Missing phase 12 impact ' + p.label);
    }
  }
}
