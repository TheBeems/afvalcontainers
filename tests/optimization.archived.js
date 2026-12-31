import { test, expect } from '@playwright/test';

for (const width of [1280, 390]) {
  test('Warmenhuizen optimization ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/optimalisatie/');
    await expect(page.locator('#covered')).toHaveText('2.581 van 2.581');
    await expect(page.locator('#overlap')).toHaveText('976');
    await expect(page.locator('.pin.fixed')).toHaveCount(9);
    await expect(page.locator('.pin.added')).toHaveCount(25);
    await expect(page.locator('.pin[title^="WH23"], .pin[title^="WH24"]')).toHaveCount(0);
    const inside = await page.locator('#map').evaluate(map => {
      const area = map.getBoundingClientRect();
      return [...map.querySelectorAll('.pin')].every(pin => {
        const rect = pin.getBoundingClientRect();
        return rect.left >= area.left && rect.right <= area.right
          && rect.top >= area.top && rect.bottom <= area.bottom;
      });
    });
    expect(inside).toBe(true);
    await page.getByRole('button', { name: 'Rekenpunt 9', exact: true }).click();
    await expect(page.locator('.leaflet-popup-content')).toContainText('alleen bij deze locatie');
    await page.locator('#reset').click();
    await page.locator('#added').uncheck();
    await expect(page.locator('#covered')).toHaveText('1.060 van 2.581');
    await expect(page.locator('#outside')).toHaveText('1.521');
    await page.locator('#addresses').selectOption('outside');
    await page.locator('#circles').uncheck();
    await page.locator('#fixed').uncheck();
    await expect(page.locator('#outside')).toHaveText('2.581');
    await page.locator('#fixed').check();
    await page.locator('#added').check();
    await page.locator('#circles').check();
    await page.locator('#addresses').selectOption('overlap');
    await expect(page.locator('#outside')).toHaveText('0');
    await page.locator('summary').click();
    await expect(page.locator('#proof')).toContainText('991');
    await expect(page.locator('#distances')).toContainText('149,8 m');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  });
}
