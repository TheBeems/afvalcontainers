import { sites, official } from './decision.js';
import { distance } from './routes.js';
export function draw(canvas, net, site, home, alt, pick) {
  canvas.width = 1200;
  canvas.height = 690;
  const ctx = canvas.getContext('2d');
  const route = net.route(home, site);
  const coords = [site, home, alt, ...(route?.points || []).map(([lat, lon]) => ({ lat, lon }))].filter(
    Boolean,
  );
  const extent = (k) => [Math.min(...coords.map((c) => c[k])), Math.max(...coords.map((c) => c[k]))];
  const [south, north] = extent('lat'),
    [west, east] = extent('lon');
  const x0 = (west + east) / 2,
    y0 = (north + south) / 2;
  const scale = Math.min(pick ? 1.8 : 3, 900 / ((east - west) * 67500), 460 / ((north - south) * 111250));
  const xy = ({ lat, lon }) => [600 + (lon - x0) * 67500 * scale, 330 - (lat - y0) * 111250 * scale];
  ctx.fillStyle = '#e4efeb';
  ctx.fillRect(0, 0, 1200, 690);
  ctx.font = '21px sans-serif';
  const names = new Map();
  for (const [name, points] of net.ways) {
    const line = points.map(([lon, lat]) => xy({ lon, lat }));
    if (!line.some(([x, y]) => x > -200 && x < 1400 && y > -200 && y < 890)) continue;
    ctx.strokeStyle = 'white';
    ctx.lineWidth = 9;
    ctx.beginPath();
    for (const [x, y] of line) {
      ctx.lineTo(x, y);
      if (name && x > 35 && x < 970 && y > 40 && y < 580 && !names.has(name)) names.set(name, [x, y]);
    }
    ctx.stroke();
  }
  ctx.fillStyle = '#516564';
  const used = [];
  for (const [name, [x, y]] of names) {
    if (used.some(([a, b]) => Math.abs(a - x) < 205 && Math.abs(y - b) < 32)) continue;
    ctx.fillText(name, x, y);
    used.push([x, y]);
  }
  function dot(c, label, color, size) {
    const [x, y] = xy(c);
    if (x < 14 || x > 1180 || y < 14 || y > 605) return;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, 2 * Math.PI);
    ctx.fill();
    ctx.font = 'bold 23px sans-serif';
    ctx.lineWidth = 6;
    ctx.strokeStyle = 'white';
    ctx.strokeText(label, x + 13, y - 10);
    ctx.fillText(label, x + 13, y - 10);
  }
  for (const c of sites) if (c !== site) dot(c, c.id, '#648784', 6);
  if (route) {
    ctx.lineWidth = 7;
    ctx.strokeStyle = '#155dba';
    for (let i = 1; i < route.points.length; i++) {
      const [lat, lon] = route.points[i - 1];
      const [b, d] = route.points[i];
      ctx.beginPath();
      ctx.setLineDash(i === 1 || i === route.points.length - 1 ? [8, 8] : []);
      ctx.moveTo(...xy({ lat, lon }));
      ctx.lineTo(...xy({ lat: b, lon: d }));
      ctx.stroke();
    }
    ctx.setLineDash([]);
  }
  if (home) dot(home, 'Start', '#155dba', 12);
  dot(site, official(site.id), '#ad3617', 14);
  if (alt) dot(alt, 'Alternatief', '#71328a', 13);
  ctx.fillStyle = '#17393c';
  ctx.fillRect(0, 617, 1200, 73);
  ctx.font = '22px sans-serif';
  ctx.fillStyle = 'white';
  ctx.fillText(
    'Oranje  gekozen plek     Groen  andere nieuwe plek     Blauw  routeschets     Paars  alternatief',
    20,
    660,
  );
  ctx.fillStyle = '#17393c';
  ctx.fillText('↑ N', 1120, 42);
  const meters = scale < 1 ? 200 : 50;
  ctx.fillRect(1160 - meters * scale, 586, meters * scale, 5);
  ctx.fillText(meters + ' m', 1080, 580);
  if (pick)
    canvas.onclick = (e) => {
      const r = canvas.getBoundingClientRect();
      const y = (690 * (e.clientY - r.top)) / r.height;
      if (y < 617)
        pick({
          lat: y0 + (330 - y) / scale / 111250,
          lon: x0 + ((1200 * (e.clientX - r.left)) / r.width - 600) / scale / 67500,
        });
    };
  return route;
}
export function altInfo(c, a, home, net) {
  const path = net.route(home, a);
  return (
    'Alternatief op ' +
    a.lat.toFixed(6) +
    ', ' +
    a.lon.toFixed(6) +
    ' · ' +
    Math.round(distance(c, a)) +
    ' m hemelsbreed vanaf de aangewezen plek.' +
    (path
      ? ' Geschatte looproute vanaf adrespunt naar alternatief ' + path.meters + ' m.'
      : home
        ? ' Geen route gevonden.'
        : '')
  );
}
