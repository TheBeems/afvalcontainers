import { PDFDocument, rgb } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import fontUrl from 'dejavu-fonts-ttf/ttf/DejaVuSans.ttf?url';
import { today, byId, official, source, reference } from './decision.js';
import { description, place, measurements } from './model.js';
import { draw, altInfo } from './plan.js';
const ink = rgb(0.09, 0.18, 0.21),
  green = rgb(0.01, 0.36, 0.34);
export async function documents(s, home, net, letter) {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const font = await doc.embedFont(await fetch(fontUrl).then((r) => r.arrayBuffer()), { subset: true });
  const supported = new Set(font.getCharacterSet());
  const title = letter ? 'Bezwaarschrift' : 'Onderbouwing bezwaar';
  const date = today().split('-').reverse().join('-');
  doc.setTitle(title + ' · Warmenhuizen');
  let page, y;
  function line(text, x, y, size, color = ink) {
    page.drawText(text, { font, x, y, size, color });
  }
  function next() {
    page = doc.addPage([595, 842]);
    y = 755;
    line('WARMENHUIZEN    /    ' + title.toUpperCase(), 44, 798, 11, green);
    line(date, 477, 798, 10);
    page.drawLine({ start: { x: 44, y: 784 }, end: { x: 550, y: 784 }, color: green, thickness: 1 });
    line(reference + '    ·    ' + doc.getPageCount(), 44, 30, 9);
  }
  function space(h) {
    if (y - h < 48) next();
  }
  function write(text, size = 11, color = ink) {
    const clean = String(text).normalize('NFC').replaceAll('\r', '').replaceAll('\t', ' ');
    const missing = [...clean].find((c) => c !== '\n' && !supported.has(c.codePointAt(0)));
    if (missing) throw Error('Vervang het niet ondersteunde teken «' + missing + '» in de tekst.');
    function print(t) {
      space(size * 1.5);
      line(t, 44, y, size, color);
      y -= size * 1.5;
    }
    for (const paragraph of clean.split('\n')) {
      let row = '';
      for (const word of paragraph.split(/ +/)) {
        const candidate = row ? row + ' ' + word : word;
        if (font.widthOfTextAtSize(candidate, size) < 500) {
          row = candidate;
          continue;
        }
        if (row) print(row);
        row = '';
        for (const char of word) {
          if (font.widthOfTextAtSize(row + char, size) > 500) {
            print(row);
            row = '';
          }
          row += char;
        }
      }
      print(row);
    }
    y -= 6;
  }
  function heading(t) {
    space(62);
    write(t, 15, green);
  }
  next();
  if (letter) {
    write([s.name, s.street, s.city, s.phone].filter(Boolean).join('\n'));
    write('Aan het college van burgemeester en wethouders van Schagen\nPostbus 8\n1740 AA Schagen');
    heading('Bezwaar tegen aanwijzing containerlocaties');
    write('Datum ' + date + '\n' + description(s.ids));
    write('Geacht college,');
    write(s.text);
    space(100);
    write('Met vriendelijke groet,\n\nHandtekening   _______________________\n' + s.name);
  } else {
    write('Persoonlijke onderbouwing', 22, green);
    write(description(s.ids));
    heading('Mijn belang, argumenten en verzoek');
    write(s.text);
    for (const id of s.ids) {
      const c = byId.get(id),
        a = s[id].alt;
      const origin = s.showHome ? home : null;
      next();
      heading(place(id));
      const canvas = document.createElement('canvas');
      draw(canvas, net, c, origin, a);
      const img = await doc.embedJpg(canvas.toDataURL('image/jpeg', 0.8));
      y -= 252;
      page.drawImage(img, { x: 76, y, width: 438, height: 252 });
      y -= 18;
      write('Indicatieve schets · © OpenStreetMap-bijdragers (ODbL) · openstreetmap.org/copyright', 9);
      write(c.accuracy, 10);
      if (origin) {
        heading('Vanaf ' + origin.address);
        write(measurements(origin, id, net));
        for (const r of origin.routes.filter((r) => r.id !== id))
          write(
            official(r.id) +
              '  ·  ' +
              (r.walkingDistance ?? '–') +
              ' m lopen   /   ' +
              (r.straightDistance ?? '–') +
              ' m hemelsbreed',
            10,
          );
        write(
          'Onderzoeksafstand via OSRM vanaf een adrespunt. De lokale schets volgt een afzonderlijk voetgangersnetwerk, met gestippelde rechte aansluitingen. Geen veldmeting of bevestiging van toegang met de pas. Het gemeentelijke streven van 275 m geldt vanaf de perceelgrens.',
          10,
        );
      }
      if (a) {
        heading('Voorgestelde plek');
        write(altInfo(c, a, origin, net) + ' Plaatsbaarheid nog te onderzoeken.');
      }
    }
    for (const [i, p] of s.photos.entries()) {
      const image = await doc.embedJpg(p.src);
      const { width, height } = image.scaleToFit(500, 490);
      space(height + 105);
      heading('Foto ' + (i + 1) + (p.date ? ' · ' + p.date : ''));
      y -= height;
      page.drawImage(image, { x: 44, y, width, height });
      y -= 20;
      if (p.caption) write(p.caption);
    }
    heading('Bronnen');
    write(
      'Gemeente Schagen · Besluit van 15 december 2026 met beantwoording en locatietekeningen (exb-2026-44716)\n' +
        source +
        '\nDorpsraad Warmenhuizen · https://afvalcontainers-warmenhuizen.nl/methodiek/\nKaart en lokale routeschets · OpenStreetMap, december 2026',
      10,
    );
  }
  const bytes = await doc.save();
  if (bytes.length > 4500000)
    throw Error('Het dossier is groter dan 4,5 MB. Verwijder een foto of verklein de bijlagen.');
  return [[letter ? 'Bezwaarbrief' : 'Onderbouwing', bytes]];
}
