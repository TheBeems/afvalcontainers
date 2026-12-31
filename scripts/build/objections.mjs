import { cp } from "node:fs/promises";
import { mkdir, readFile, writeFile, copyFile } from "node:fs/promises";
import { sites, official } from "../../src/bezwaar/decision.js";
import { escapeHtml } from "../../src/shared/html.js";
export async function buildObjections(dir) {
  await cp("data/research/tiles", dir + "/data/research/tiles", {
    recursive: true,
  });
  const root = dir + "/bezwaar";
  await copyFile(
    "node_modules/dejavu-fonts-ttf/LICENSE",
    root + "/lettertype.txt",
  );
  let html = await readFile(root + "/index.html", "utf8");
  const { WH_API: origin, WH_SITEKEY: sitekey } = process.env;
  if (origin || sitekey) {
    if (
      !/^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/.test(origin || "") ||
      !/^[-_a-zA-Z0-9]{15,80}$/.test(sitekey || "")
    )
      throw Error("Controleer Worker-adres en publieke sitekey");
    html = html
      .replace(
        "</head>",
        `<meta name="bezwaar-api" data-origin="${origin}" data-sitekey="${sitekey}"></head>`,
      )
      .replace(
        "script-src 'self';",
        `script-src 'self' https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; connect-src 'self' ${origin};`,
      );
    if (!html.includes("connect-src")) throw Error("CSP ontbreekt");
    await writeFile(root + "/index.html", html);
  }
  const { houses } = JSON.parse(
    await readFile("data/places/warmenhuizen/house-coverage.json"),
  );
  const data = houses.map(({ id, address, lat, lon, nearestContainers }) => ({
    id,
    address,
    lat,
    lon,
    routes: nearestContainers.map(
      ({ id, walkingDistance, straightDistance }) => ({
        id,
        walkingDistance,
        straightDistance,
      }),
    ),
  }));
  if (sites.length !== 24 || new Set(sites.map((c) => c.id)).size !== 24)
    throw Error("Controleer de 24 locaties");
  await writeFile(root + "/addresses.json", JSON.stringify(data));
  for (const f of ["tekeningen.pdf", "walkways.json"])
    await copyFile("data/" + f, root + "/" + f);
  const audit = JSON.parse(await readFile("data/research/locations.json"))[
    "12"
  ][0].audit;
  for (const c of sites) {
    const [w, s, e, n] = audit.find((a) => a.label === c.id && a.page).bounds;
    if (
      Math.abs((e + w) / 2 - c.lon) > 0.000005 ||
      Math.abs((n + s) / 2 - c.lat) > 0.000005
    )
      throw Error("Controleer fotomidden " + c.id);
    await copyFile(
      "data/research/aerial/final-" + c.id + ".jpg",
      root + "/" + c.id + ".jpg",
    );
  }
  for (const c of sites)
    await copyFile(
      "data/research/aerial/plan-" + c.id + ".png",
      root + "/" + c.id + ".png",
    );
  for (const slug of [
    ...sites.map((c) => c.id.toLowerCase()),
    "veelgestelde-vragen",
    "schriftelijk",
  ]) {
    await mkdir(root + "/" + slug, { recursive: true });
    const c = sites.find((c) => c.id.toLowerCase() === slug);
    await writeFile(
      root + "/" + slug + "/index.html",
      html
        .replaceAll("../assets/", "../../assets/")
        .replace(
          "<title>",
          "<title>" +
            escapeHtml(c ? official(c.id) + " · " + c.address : slug) +
            " | ",
        ),
    );
  }
  for (const path of ["optimalisatie", "optimalisatie/fases"]) {
    await mkdir(dir + "/" + path, { recursive: true });
    await writeFile(
      dir + "/" + path + "/index.html",
      '<!doctype html><html lang="nl"><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=/"><title>Definitieve locaties</title><a href="/">Bekijk de definitieve locaties</a></html>',
    );
  }
}
