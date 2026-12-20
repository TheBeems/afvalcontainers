import { test, expect } from '@playwright/test';

for (const width of [1280, 390]) {
  test('Compare Warmenhuizen research phases ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('response', r => { if (r.status() >= 400) errors.push(r.url()); });
    await page.goto('/optimalisatie/fases/');
    await expect(page.locator('#heading')).toContainText('Fase 11');
    await expect(page.locator('#plans11 tr')).toHaveCount(12);
    await expect(page.locator('#audit11 tr')).toHaveCount(24);
    await expect(page.locator('#fixed11 tr')).toHaveCount(9);
    await expect(page.locator('#exchange')).toContainText('253 adressen');
    await expect(page.locator('.pin.parking')).toHaveCount(5);
    for (const [index, count, served] of [[0,31,'2.261'],[1,33,'2.158'],[2,33,'2.255'],[3,28,'2.188'],
      [4,29,'2.250'],[5,30,'2.273'],[6,32,'2.307'],[7,33,'2.318'],[8,31,'2.289'],[9,28,'2.235'],[10,31,'2.251'],[11,33,'2.261']]) {
      await page.selectOption('#scenario', String(index));
      await expect(page.locator('#coverage')).toContainText(served + ' van');
      await expect(page.locator('.pin')).toHaveCount(count);
      await expect(page.locator('.pin.fixed')).toHaveCount(9);
    }
    await page.locator('#audit11 [href="#11-1-WH34"]').click();
    await expect(page.locator('.pin.review0')).toHaveCount(21);
    await expect(page.locator('#finding')).toContainText('boom of mast');
    await expect(page.locator('#walking')).toContainText('140,3 m');
    await expect(page.locator('.leaflet-image-layer')).toHaveAttribute('src', /WH34\.jpg/);
    await page.click('#reset');
    await page.selectOption('#scenario', '0');
    await expect(page.locator('.pin')).toHaveCount(31);
    await page.selectOption('#spot', '9');
    await expect(page.locator('#advice')).toContainText('Gemeente Schagen');
    await expect(page.locator('.leaflet-image-layer')).toHaveAttribute('src', /S2\.jpg/);
    await page.click('#reset');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.click('#steps a[href="#10"]');
    await expect(page.locator('#heading')).toContainText('Fase 10');
    await expect(page.locator('#compare-rows tr')).toHaveCount(11);
    await expect(page.locator('#scenario option')).toHaveCount(8);
    await expect(page.locator('#coverage')).toContainText('2.198 van 2.574');
    await expect(page.locator('.pin.parking')).toHaveCount(5);
    await page.selectOption('#spot', '9');
    await expect(page.locator('#service-info')).toContainText('dichtstbijzijnde andere locatie');
    await expect(page.locator('.leaflet-image-layer')).toHaveAttribute('src', /T\d+\.jpg/);
    await page.click('#reset');
    for (const [index, count, served] of [[1,30,'2.170'],[2,36,'2.203'],[3,39,'2.204'],[4,30,'2.000'],[5,33,'1.999'],[6,36,'2.002'],[7,39,'2.004'],[0,33,'2.198']]) {
      await page.selectOption('#scenario', String(index));
      await expect(page.locator('#coverage')).toContainText(served + ' van 2.574');
      await expect(page.locator('.pin')).toHaveCount(count);
      await expect(page.locator('.pin.parking')).toHaveCount(index < 4 ? 5 : 0);
      await expect(page.locator('#impact-rows tr')).toHaveCount(count - 9);
    }
    await page.locator('#network summary').first().click();
    await page.locator('#impact-rows button').first().click();
    await expect(page.locator('#field')).toBeVisible();
    await page.click('#reset');
    await page.click('#steps a[href="#9"]');
    await expect(page.locator('#heading')).toContainText('Fase 9');
    await expect(page.locator('#ground')).toBeVisible();
    await expect(page.locator('#special')).toContainText('36,3% zonder toewijzing');
    await expect(page.locator('#gap-rows tr').first()).toContainText('Beuninge');
    await expect(page.locator('.pin')).toHaveCount(26);
    await page.selectOption('#spot', '9');
    await expect(page.locator('#advice')).toContainText('Gemeente Schagen');
    await expect(page.locator('.leaflet-image-layer')).toHaveAttribute('src', /R1.jpg/);
    await expect(page.locator('#map.ground-view')).toBeVisible();
    await expect.poll(() => page.locator('#map canvas').first().evaluate(canvas => {
      const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
      let area = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        if (pixels[i] < 30 && pixels[i + 1] > 43 && pixels[i + 1] < 65 && pixels[i + 2] > 60 && pixels[i + 2] < 85 && pixels[i + 3] > 230) area++;
      }
      return area;
    })).toBeGreaterThan(100);
    await page.selectOption('#scenario', '1');
    await expect(page.locator('.pin')).toHaveCount(33);
    await expect(page.locator('#special')).toContainText('20,1% zonder toewijzing');
    await expect(page.locator('#gap-rows tr').first()).toContainText('Dorpsstraat');
    await page.click('#north-btn');
    await expect(page.locator('#advice')).toContainText('WMH00 H 1310');
    await expect(page.locator('#finding')).toContainText('nutsrecht');
    await expect(page.locator('.leaflet-image-layer')).toHaveAttribute('src', /Noord.jpg/);
    await page.click('#reset');
    await expect(page.locator('#map.ground-view')).toHaveCount(0);
    await page.click('#steps a[href="#8"]');
    await expect(page.locator('#heading')).toContainText('Fase 8');
    await expect(page.locator('.pin.review0')).toHaveCount(14);
    await expect(page.locator('.pin.review1')).toHaveCount(7);
    await expect(page.locator('.pin.review2')).toHaveCount(6);
    await expect(page.locator('#comfort-rows tr')).toHaveCount(4);
    await expect(page.locator('#special')).toContainText('45 adressen');
    await expect(page.locator('#coverage')).toContainText('2.556 van 2.569');
    await page.click('#north-btn');
    await expect(page.locator('#finding')).toContainText('hemelwaterriool');
    await expect(page.locator('.leaflet-image-layer')).toHaveAttribute('src', /N27.jpg/);
    await page.selectOption('#spot', '34');
    await page.check('#alternate');
    await expect(page.locator('#finding')).toContainText('Verzetslaan');
    await expect(page.locator('.leaflet-image-layer')).toHaveAttribute('src', /A26.jpg/);
    await page.uncheck('#outlines');
    await page.selectOption('#scenario', '3');
    await expect(page.locator('#special')).toContainText('24 uitzonderingen');
    await expect(page.locator('.pin')).toHaveCount(35);
    await expect(page.locator('#coverage')).toContainText('2.550 van 2.565');
    await page.selectOption('#scenario', '1');
    await expect(page.locator('#special')).toContainText('27 adressen');
    await expect(page.locator('#alternate')).not.toBeChecked();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await page.click('#reset');
    await expect(page.locator('#field')).toBeHidden();
    await expect(page.locator('.leaflet-image-layer')).toHaveCount(0);
    await page.click('#steps a[href="#7"]');
    await expect(page.locator('#heading')).toContainText('Fase 7');
    await expect(page.locator('#screen-rows tr')).toHaveCount(5);
    await expect(page.locator('#sensitivity')).toContainText('4 van de 27');
    for (const [i, miss, red, amber, grey] of [[0,15,0,22,5],[1,21,4,16,6],[2,20,20,6,0],[3,511,14,5,2],[4,402,15,7,2]]) {
      await page.selectOption('#scenario', String(i));
      await expect(page.locator('#miss')).toHaveText(String(miss));
      await expect(page.locator('.pin.band0')).toHaveCount(red);
      await expect(page.locator('.pin.band1')).toHaveCount(amber);
      await expect(page.locator('.pin.band2')).toHaveCount(grey);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    }
    await page.locator('#screen-rows a').first().click();
    await expect(page.locator('#miss')).toHaveText('15');
    await page.selectOption('#spot', '20');
    await expect(page.locator('.leaflet-popup-content')).toContainText('Marlequi');
    await expect(page.locator('.leaflet-popup-content')).toContainText('KLIC');
    await page.click('#reset');
    await page.click('#steps a[href="#6"]');
    await expect(page.locator('#bands')).toBeHidden();
    await expect(page.locator('#heading')).toContainText('Fase 6');
    await expect(page.locator('#plans tr')).toHaveCount(3);
    await expect(page.locator('#ghost-key')).toHaveText('Eigen plan');
    for (const [i, sites, miss, far, units] of [[0,30,511,240,34],[1,33,402,134,36],[2,35,20,0,37],[3,30,515,244,34],[4,33,406,138,36],[5,35,24,4,37]]) {
      await page.locator('#scenario').selectOption(String(i));
      await expect(page.locator('#miss')).toHaveText(String(miss));
      await expect(page.locator('#coverage')).toContainText(far + ' verder');
      await expect(page.locator('#capacity')).toContainText(units + ' containers');
      await expect(page.locator('.pin')).toHaveCount(sites);
      await expect(page.locator('.pin.fixed')).toHaveCount(9);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    }
    await page.locator('#plans a').first().click();
    await expect(page.locator('#miss')).toHaveText('515');
    await page.locator('#spot').selectOption('9');
    await expect(page.locator('.leaflet-popup-content')).toContainText('Ondergrond nog te toetsen');
    await page.click('#reset');
    await page.click('#steps a[href="#5"]');
    await expect(page.locator('#comparison')).toBeHidden();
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
