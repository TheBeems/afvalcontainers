// Indicatieve route op lokale OSM-wegen. Geen wijziging van de batchafstanden.
export const distance = (a, b) => Math.hypot((a.lat - b.lat) * 111250, (a.lon - b.lon) * 67500);
let loading;
// Behoud de gepubliceerde top drie. Vul alleen plaatsen van bestaande
// containers aan met de kortste lokale routes naar nieuwe locaties.
export function nearestSites(home, sites, net) {
  const known = home.routes.filter(r => Number.isFinite(r.walkingDistance) && sites.some(c => c.id === r.id));
  const byDistance = (a, b) => a.walkingDistance - b.walkingDistance;
  known.sort(byDistance);
  if (known.length === 3) return known;
  const needed = 3 - known.length;
  const extra = [];
  for (const site of sites.filter(c => !known.some(r => r.id === c.id))
    .sort((a, b) => distance(home, a) - distance(home, b))) {
    if (extra.length >= needed && distance(home, site) > extra[needed - 1].walkingDistance + 1) break;
    const route = net.route(home, site);
    if (!route) continue;
    extra.push({ id: site.id, walkingDistance: route.meters, estimated: true });
    extra.sort(byDistance);
  }
  return known.concat(extra.slice(0, needed)).sort(byDistance);
}
export function network() {
  return (loading ??= fetch('/bezwaar/walkways.json')
    .then((r) => r.json())
    .then(buildNetwork)
    .catch((error) => {
      loading = null;
      throw error;
    }));
}
export function buildNetwork(ways) {
  const vertices = new Map(),
    segments = [];
  for (const [name, points] of ways) {
    let prev = null;
    for (const [lon, lat, blocked] of points) {
      if (blocked) {
        prev = null;
        continue;
      }
      const key = lon + ',' + lat;
      if (!vertices.has(key)) vertices.set(key, { lat, lon, edges: [] });
      const node = vertices.get(key);
      if (prev && node !== prev) {
        const length = distance(prev, node);
        prev.edges.push([node, length]);
        node.edges.push([prev, length]);
        segments.push({ a: prev, b: node, length, name });
      }
      prev = node;
    }
  }
  // Alleen aansluitingen op het doorlopende wegennet. Losse paden zijn geen doorgaande route.
  const visited = new Set();
  let connected = new Set();
  for (const v of vertices.values()) {
    if (visited.has(v)) continue;
    const component = new Set([v]);
    for (const current of component) {
      visited.add(current);
      for (const [node] of current.edges) component.add(node);
    }
    if (component.size > connected.size) connected = component;
  }
  const reachable = segments.filter((e) => connected.has(e.a));
  function snap(p) {
    const limit = 125;
    let result = { gap: limit };
    for (const edge of reachable) {
      const { a, b, length } = edge;
      if (
        Math.abs(a.lat - p.lat) * 111250 > length + limit ||
        Math.abs(a.lon - p.lon) * 67500 > length + limit
      )
        continue;
      const t = Math.max(
        0,
        Math.min(
          1,
          ((p.lon - a.lon) * (b.lon - a.lon) * 67500 ** 2 + (p.lat - a.lat) * (b.lat - a.lat) * 111250 ** 2) /
            length ** 2,
        ),
      );
      const point = { lat: a.lat + t * (b.lat - a.lat), lon: a.lon + t * (b.lon - a.lon) };
      const gap = distance(p, point);
      if (gap < result.gap) result = { gap, point, edge };
    }
    return result;
  }
  function route(start, end) {
    if (!start || !end) return null;
    const from = snap(start),
      to = snap(end);
    if (!from.edge || !to.edge) return null;
    const cost = new Map(),
      prev = new Map(),
      queue = new Set();
    let path = [],
      best = from.edge === to.edge ? distance(from.point, to.point) : Infinity;
    for (const n of [from.edge.a, from.edge.b]) {
      cost.set(n, distance(from.point, n));
      queue.add(n);
    }
    while (queue.size) {
      let node;
      for (const v of queue) if (!node || cost.get(v) < cost.get(node)) node = v;
      const d = cost.get(node);
      if (d >= best || d > 4000) break;
      queue.delete(node);
      if (node === to.edge.a || node === to.edge.b) {
        const total = d + distance(node, to.point);
        if (total < best) {
          best = total;
          path = [];
          for (let cur = node; cur; cur = prev.get(cur)) path.unshift(cur);
        }
      }
      for (const [v, w] of node.edges)
        if (d + w < (cost.get(v) ?? Infinity)) {
          cost.set(v, d + w);
          prev.set(v, node);
          queue.add(v);
        }
    }
    if (!Number.isFinite(best)) return null;
    return {
      gap: Math.round(from.gap),
      endGap: Math.round(to.gap),
      meters: Math.round(best + from.gap + to.gap),
      points: [start, from.point, ...path, to.point, end].map(({ lat, lon }) => [lat, lon]),
    };
  }
  return { ways, route };
}
