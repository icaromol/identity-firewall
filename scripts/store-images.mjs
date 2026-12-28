// Draws the package icons and the store images from the brand artwork and the screenshots in
// docs/store/screenshots (see store-screenshots.mjs). Output: public/icon/*.png and
// docs/store/images/*.png.
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from '@playwright/test';

const iconDir = 'public/icon';
const outDir = 'docs/store/images';
// 96 of 128 pixels of artwork, the measure Chrome asks for, kept at every size.
const ART_SHARE = 96 / 128;
const ICON_SIZES = [16, 32, 48, 96, 128];

const data = async (path, type) =>
  `data:${type};base64,${(await readFile(path)).toString('base64')}`;

const gabarito = await data('assets/fonts/gabarito-700.woff2', 'font/woff2');
const jakarta = await data('assets/fonts/plus-jakarta-sans-500.woff2', 'font/woff2');
const logo = await data(
  'brand/horizontal-1line/identity-firewall-horizontal-1line-color-light.svg',
  'image/svg+xml',
);
const markSvg = await readFile('brand/icon/identity-firewall-icon-color-light.svg', 'utf8');
const mark = `data:image/svg+xml;base64,${Buffer.from(markSvg).toString('base64')}`;

const NAVY = '#141f4d';
const BLUE = '#2e5dc9';

const base = (w, h, body, transparent = false) => `<!doctype html><meta charset="utf-8"><style>
@font-face { font-family: Gabarito; font-weight: 700; src: url(${gabarito}); }
@font-face { font-family: Jakarta; font-weight: 500; src: url(${jakarta}); }
* { margin: 0; padding: 0; box-sizing: border-box; }
html, body { width: ${w}px; height: ${h}px; overflow: hidden; background: ${transparent ? 'transparent' : '#fff'}; }
body { position: relative; color: ${NAVY}; font-family: Jakarta; }
h1 { font-family: Gabarito; font-weight: 700; }
.abs { position: absolute; }
svg { display: block; }
</style>${body}`;

// The brick band, the same drawing as the popup.
const bricks = (x, y, w, rows, bw, bh, gap, color) => {
  let rects = '';
  for (let r = 0; r < rows; r++) {
    for (let bx = r % 2 ? -bw / 2 : 0; bx < w; bx += bw + gap) {
      rects += `<rect x="${bx}" y="${r * (bh + gap)}" width="${bw}" height="${bh}" fill="${color}"/>`;
    }
  }
  const h = rows * (bh + gap) - gap;
  return `<svg class="abs" style="left:${x}px;top:${y}px" width="${w}" height="${h}">${rects}</svg>`;
};

// crop: the part of the 1280x800 screenshot that goes in, without cutting a field or a card.
const SHOTS = [
  {
    file: '01-in-page-menu',
    title: 'Alias or generated, right next to the field',
    note: 'Aliases use your own addy.io or SimpleLogin account',
    crop: [96, 88, 766, 500],
  },
  {
    file: '02-popup',
    title: 'Real, generated or nothing, field by field',
    note: 'You decide before the form is filled',
    crop: [446, 174, 388, 452],
  },
  {
    file: '03-dashboard-overview',
    title: 'See what each site got from you',
    note: 'A local record, one card per site',
    crop: [168, 18, 944, 553],
  },
  {
    file: '04-personal-data',
    title: 'Your details, with a rule for each',
    note: 'Stored encrypted in your browser',
    crop: [168, 148, 944, 392],
  },
  {
    file: '05-backup',
    title: 'Encrypted backup, in a file you keep',
    note: 'Preview an import before anything is saved',
    crop: [168, 90, 944, 438],
  },
];

const AREA = { x: 40, y: 168, w: 1200, h: 596 };
const MAX_ZOOM = 1.4;

async function screenshot({ file, title, note, crop: [cx, cy, cw, ch] }) {
  const png = await data(`docs/store/screenshots/${file}.png`, 'image/png');
  const z = Math.min(MAX_ZOOM, AREA.w / cw, AREA.h / ch);
  const w = Math.round(cw * z);
  const h = Math.round(ch * z);
  const x = Math.round(AREA.x + (AREA.w - w) / 2);
  const y = Math.round(AREA.y + (AREA.h - h) / 2);
  return base(
    1280,
    800,
    `
    <h1 class="abs" style="left:0;width:1280px;top:38px;text-align:center;font-size:48px;line-height:58px">${title}</h1>
    <p class="abs" style="left:0;width:1280px;top:106px;text-align:center;font-size:23px;color:${BLUE}">${note}</p>
    <div class="abs" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;overflow:hidden;border-radius:14px;box-shadow:0 0 0 2px #d5ddf4,0 14px 34px rgb(20 31 77 / .12)">
      <img class="abs" src="${png}" style="left:${-cx * z}px;top:${-cy * z}px;width:${1280 * z}px;height:${800 * z}px">
    </div>
    ${bricks(0, 784, 1280, 2, 58, 7, 3, BLUE)}`,
  );
}

const smallTile = base(
  440,
  280,
  `
  <img class="abs" src="${mark}" style="left:24px;top:24px;height:44px">
  <p class="abs" style="left:82px;top:30px;font-family:Gabarito;font-size:26px;line-height:32px">Identity <span style="color:${BLUE}">Firewall</span></p>
  <h1 class="abs" style="left:24px;top:94px;font-size:42px;line-height:47px">You choose what<br>each site gets</h1>
  <div class="abs" style="left:0;top:214px;width:440px;height:66px;background:${NAVY}"></div>
  ${bricks(0, 222, 440, 4, 46, 11, 4, BLUE)}`,
);

const marquee = base(
  1400,
  560,
  `
  <div class="abs" style="left:900px;top:0;width:500px;height:560px;background:${NAVY}"></div>
  ${bricks(900, 6, 500, 32, 74, 13, 4, '#233477')}
  <div class="abs" style="left:1000px;top:130px;width:300px;height:300px;border-radius:64px;background:#fff;display:flex;align-items:center;justify-content:center">
    <img src="${mark}" style="width:220px">
  </div>
  <img class="abs" src="${logo}" style="left:84px;top:92px;width:520px">
  <h1 class="abs" style="left:84px;top:220px;font-size:76px;line-height:86px">Real, generated<br>or nothing</h1>
  <p class="abs" style="left:84px;top:418px;font-size:32px;color:${BLUE}">You choose what each site gets, field by field</p>`,
);

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  const render = async (path, w, h, html, transparent = false) => {
    await page.setViewportSize({ width: w, height: h });
    await page.setContent(html, { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate(() => Promise.all([...document.images].map((i) => i.decode())));
    const missing = await page.evaluate(() =>
      [...document.fonts].some((f) => f.status === 'error'),
    );
    if (missing) throw new Error(`a font did not load in ${path}`);
    await page.screenshot({ path, omitBackground: transparent });
    console.log(path, `${w}x${h}`);
  };

  // The square around the drawing, not the SVG's own canvas, which has its own padding.
  await page.setContent(markSvg);
  const art = await page.evaluate(() => {
    const { x, y, width, height } = document.querySelector('svg > g').getBoundingClientRect();
    return { x, y, width, height };
  });
  const side = Math.max(art.width, art.height) / ART_SHARE;
  const viewBox = [art.x + art.width / 2 - side / 2, art.y + art.height / 2 - side / 2, side, side];
  const icon = (size, style = '') =>
    base(
      size,
      size,
      markSvg.replace(
        /viewBox="[^"]*" width="[^"]*" height="[^"]*"/,
        `viewBox="${viewBox.join(' ')}" width="${size}" height="${size}" style="${style}"`,
      ),
      true,
    );

  await mkdir(outDir, { recursive: true });
  for (const size of ICON_SIZES) {
    await render(join(iconDir, `${size}.png`), size, size, icon(size), true);
  }
  // The store field gets a faint white edge, so the navy lines show on a dark page.
  const glow = 'filter:drop-shadow(0 0 2px rgb(255 255 255 / .9))';
  await render(join(outDir, 'icon-128.png'), 128, 128, icon(128, glow), true);
  await render(join(outDir, 'promo-small-440x280.png'), 440, 280, smallTile);
  await render(join(outDir, 'promo-marquee-1400x560.png'), 1400, 560, marquee);
  for (const shot of SHOTS) {
    await render(join(outDir, `screenshot-${shot.file}.png`), 1280, 800, await screenshot(shot));
  }
} finally {
  await browser.close();
}
