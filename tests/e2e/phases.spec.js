import { test, expect } from '@playwright/test';

for (const width of [1280, 390]) {
  test('Compare Warmenhuizen research phases ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('response', r => { if (r.status() >= 400) errors.push(r.url()); });
    await page.goto('/optimalisatie/fases/');
    await expect(page.locator('#heading')).toContainText('Fase 5');
    await expect(page.locator('#special')).toContainText('24 van 2.574');
    await expect(page.locator('#capacity')).toContainText('37 containers');
    await expect(page.locator('#estimate')).toContainText('68,13');
    await page.fill('#service', '100');
    await expect(page.locator('#estimate')).toContainText('1.275,00');
    await page.locator('#balance').uncheck();
    await expect(page.locator('#capacity')).toContainText('45 containers');
    await page.locator('#balance').check();
    await page.locator('#spot').selectOption('9');
    await expect(page.locator('.leaflet-popup-content')).toContainText('toegewezen adressen');
    await page.click('#reset');
    await page.click('#steps a[href="#4"]');
    await expect(page.locator('#heading')).toContainText('Fase 4');
    await page.locator('#scenario').selectOption('1');
    await expect(page.locator('#capacity')).toContainText('482,3 m');
    await page.check('#ghost');
    for (const [phase, sites, miss] of [['1',34,0],['2',34,132],['3',42,0],['3b',35,23],['3c',35,19],['4',36,22],['5',35,20]]) {
      await page.click('#steps a[href="#' + phase + '"]');
      await expect(page.locator('#steps [aria-current]')).toHaveText(phase);
      await expect(page.locator('#miss')).toHaveText(String(miss));
      await expect(page.locator('.pin')).toHaveCount(sites);
      await expect(page.locator('.pin.fixed')).toHaveCount(9);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    }
    await page.locator('#scenario').selectOption('4');
    await expect(page.locator('#special')).toContainText('26 van 2.574');
    await expect(page.locator('#total')).toHaveText('34');
    await expect(page.locator('.leaflet-tile-loaded').first()).toBeVisible();
    expect(errors).toEqual([]);
  });
}
