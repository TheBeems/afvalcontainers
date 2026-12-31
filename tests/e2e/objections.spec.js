import { test, expect } from '@playwright/test';
import { sites, official } from '../../src/bezwaar/decision.js';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { readFile, writeFile } from 'node:fs/promises';
import sharp from 'sharp';

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2027-01-22T12:00:00Z'));
  page.on('dialog', (d) => d.accept());
});
test('all 24 direct links, plans, query privacy and no third party requests', async ({ page }) => {
  test.setTimeout(90000);
  const outside = [],
    errors = [];
  page.on('request', (req) => {
    if (req.url().startsWith('http') && !['127.0.0.1', 'localhost'].includes(new URL(req.url()).hostname))
      outside.push(req.url());
  });
  page.on('pageerror', (e) => errors.push(e.message));
  for (const c of sites) {
    await page.goto('/bezwaar/' + c.id.toLowerCase() + '/');
    await expect(page.locator('h1')).toContainText(official(c.id));
    await expect(page.locator('#picker')).toBeHidden();
    await page.locator('summary').first().click();
    await expect
      .poll(() => page.locator('.site-info img').evaluate((i) => i.naturalWidth))
      .toBeGreaterThan(10);
    await expect
      .poll(() =>
        page
          .locator('img')
          .first()
          .evaluate((i) => i.naturalWidth),
      )
      .toBeGreaterThan(10);
  }
  expect(errors).toEqual([]);
  expect(outside).toEqual([]);
});
test('address handover and navigation from an existing and a new location', async ({ page }) => {
  await page.goto('/warmenhuizen/?container=WH03#kaart');
  await expect(page.locator('#coverage-status')).toContainText('WH03');
  await expect(page.locator('.container-map-info a.action')).toHaveCount(0);
  await page.goto('/warmenhuizen/?container=WH18#kaart');
  await expect(page.locator('.container-map-info a.action')).toHaveAttribute('href', '/bezwaar/wh18/');
  await page.locator('#house-search').fill('Appelvinkstraat 12');
  await page.getByRole('option', { name: /Appelvinkstraat 12/ }).click();
  await page.locator('[data-house]').click();
  await expect(page.locator('[data-key=address]')).toHaveValue('Appelvinkstraat 12');
  expect(page.url()).not.toContain('Appelvink');
  await expect(page.locator('h1')).toContainText('WH10');
});
test('mobile multi-site, photo, resume, alternative, PDF and letter', async ({ page, context }, testInfo) => {
  test.setTimeout(75000);
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const requests = [];
  page.on('request', (r) => {
    if (r.url().startsWith('http') && !r.url().includes('127.0.0.1')) requests.push(r.url());
  });
  await page.setViewportSize({ width: 375, height: 750 });
  await page.goto('/bezwaar/wh18/');
  const op = (name) => page.locator('[data-do="' + name + '"]').click();
  const key = (k) => page.locator('[data-key="' + k + '"]');
  const go = () => op('next');
  await key('address').fill('Goudsboer 11');
  await expect(page.locator('.near')).toHaveCount(3);
  await page.getByText('Een andere locatie kiezen').click();
  await page.selectOption('#picker', 'WH22');
  await go();
  await go();
  await expect(page.locator('#status')).toContainText('bezwaar');
  await expect(page.locator('textarea')).toHaveCount(1);
  await key('story').fill('De stoep eindigt bij de hoek. Kijk naar de oversteek bij WH18 en WH22-1.');
  await page.getByText('Andere plek voorstellen voor WH18').click();
  await page.locator('canvas').first().click();
  await page.getByText('Foto’s toevoegen').click();
  const buffer = await sharp({ create: { width: 1600, height: 1200, channels: 3, background: '#348777' } })
    .png()
    .toBuffer();
  await page.locator('#photos').setInputFiles({ name: 'test.png', mimeType: 'image/png', buffer });
  await key('photo0.caption').fill('Fictieve foto');
  await go();
  await key('text').fill((await key('text').inputValue()) + '\nExtra controle – café.');
  const save = page.waitForEvent('download');
  await page.locator('#save').click();
  const draft = await (await save).path();
  await page.reload();
  await expect(page.locator('h1')).toContainText('WH18');
  await page.locator('#load').setInputFiles(draft);
  await expect(page.locator('.site')).toHaveCount(2);
  await go();
  await go();
  await expect(key('text')).toHaveValue(/Extra controle/);
  await expect(page.locator('section input[type=checkbox]')).toHaveCount(1);
  await key('ok').check();
  await go();
  await expect(page.locator('#description')).toHaveCount(0);
  await op('digital');
  for (const id of ['date', 'ref', 'description', 'reason']) {
    await op('copy:' + id);
    await expect
      .poll(() => page.evaluate(() => navigator.clipboard.readText().then((t) => t.replaceAll('\r\n', '\n'))))
      .toBe(await page.locator('#' + id).inputValue());
  }
  await expect(page.locator('#description')).toHaveValue(/WH22-1/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
  await page.evaluate(() => {
    const makeUrl = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (blob) => {
      if (blob.type === 'application/pdf') window.testBlob = blob;
      return makeUrl(blob);
    };
  });
  async function verify(name, terms) {
    const pending = page.waitForEvent('download', { timeout: 11000 });
    await op(name);
    const file = await pending;
    const path = testInfo.outputPath(name + '.pdf');
    expect(file.suggestedFilename()).toMatch(/\.pdf$/);
    const bytes = await page.evaluate(async () =>
      Array.from(new Uint8Array(await window.testBlob.arrayBuffer())),
    );
    await writeFile(path, new Uint8Array(bytes));
    const data = new Uint8Array(await readFile(path));
    expect(data.length).toBeLessThan(4500000);
    const doc = await getDocument({ data }).promise;
    let text = '';
    for (let i = 1; i <= doc.numPages; i++)
      text += (await (await doc.getPage(i)).getTextContent()).items.map((x) => x.str).join(' ');
    for (const term of terms) expect(text).toContain(term);
  }
  await verify('pdf', [
    'WH22-1',
    'café',
    'Fictieve foto',
    'Alternatief op',
    'De stoep eindigt',
    'Onderzoeksroute',
    'Geen opgeslagen afstand',
  ]);
  await op('back');
  await op('paper');
  await key('name').fill('Test Persoon');
  await key('street').fill('Teststraat 1');
  await key('city').fill('0000 AA Test');
  await verify('letter', ['Handtekening', 'Test Persoon', 'WH22-1', 'Postbus 8', 'café']);
  expect(requests).toEqual([]);
  await page.locator('#clear').click();
  await expect(key('address')).toHaveValue('');
});
test('last day, closed state, FAQ and archive redirect', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2027-02-02T22:59:59Z'));
  await page.goto('/optimalisatie/fases/#12');
  await expect(page.locator('[data-term]')).toContainText('laatste dag');
  await page.clock.setFixedTime(new Date('2027-02-02T23:00:00Z'));
  await page.goto('/bezwaar/wh22/');
  await expect(page.locator('#closed')).toBeVisible();
  await expect(page.locator('[data-do=next]')).toHaveCount(0);
  await page.goto('/bezwaar/veelgestelde-vragen/');
  expect(await page.locator('details').count()).toBeGreaterThan(9);
});
test('three calculated choices even when the map has only existing containers', async ({ page }) => {
  const addresses = JSON.parse(await readFile('dist/bezwaar/addresses.json'));
  await page.goto('/bezwaar/');
  for (const address of ['Heerlijkheid 10', "'t Lange Weidje 1"]) {
    const { routes } = addresses.find(a => a.address === address);
    await page.locator('[data-key=address]').fill(address);
    await expect(page.locator('.near strong')).toHaveText(routes.map(r => official(r.id)));
    await expect(page.locator('.near small')).toHaveText(routes.map(r => Math.round(r.walkingDistance) + ' m lopen'));
    await expect(page.locator('#picker option:not([value=""])')).toHaveCount(21);
  }
});
test('WH34 photo, deselect, privacy and assisted review', async ({page})=>{
  const calls=[];
  await page.route('**/api/bezwaar',route=>{
    calls.push(route.request().postDataJSON());
    return route.fulfill({json:{text:'Bij WH34 is de stoep erg smal. Ik wil graag dat u de plek opnieuw bekijkt.'}});
  });
  await page.goto('/bezwaar/wh34/');
  await expect(page.locator('#steps span')).toHaveCount(4);
  await expect(page.locator('#picker')).toBeHidden();
  await expect(page.locator('.aerial img')).toBeVisible();
  await page.locator('[data-do="drop:WH34"]').click();
  await expect(page.locator('#picker')).toBeVisible();
  await page.selectOption('#picker','WH34');
  await page.locator('[data-key=address]').fill('Dorpsstraat 205');
  await expect(page.locator('.near strong')).toHaveText(['WH34','WH25','WH15']);
  await expect(page.locator('.near').first()).toHaveAttribute('aria-pressed','true');
  await page.locator('.near strong').nth(1).click();
  await expect(page.locator('.site')).toHaveCount(2);
  await page.locator('.near').nth(1).click();
  await expect(page.locator('.site')).toHaveCount(1);
  await page.locator('[data-do=next]').click();
  await expect(page.locator('.privacy')).toContainText('Je geselecteerde woonadres sturen we niet mee');
  await page.locator('textarea').fill('De stoep is erg smal.');
  expect(calls).toHaveLength(0);
  await page.locator('[data-do=ai]').click();
  await expect(page.locator('textarea')).toHaveValue(/Bij WH34/);
  expect(calls).toEqual([{ids:['WH34'],story:'De stoep is erg smal.'}]);
  await page.locator('[data-key=ok]').check();
  await page.locator('textarea').fill('Mijn eigen versie');
  await expect(page.locator('[data-key=ok]')).not.toBeChecked();
  await page.locator('[data-key=ok]').check();
  await page.locator('[data-do=next]').click();
  await expect(page.locator('.methods button')).toHaveCount(2);
  await page.locator('[data-do=digital]').click();
  await expect(page.locator('#reason')).toHaveValue('Mijn eigen versie');
});
