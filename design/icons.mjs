// Draws the toolbar icons: node design/icons.mjs
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { bracePath } from '../extension/lib/brace.js';

const { chromium } = createRequire(import.meta.url)('playwright');
const ON = ['#78d9ec', '#ff8bcb', '#fdd663'];
const OFF = ['#8a8a8a', '#8a8a8a', '#8a8a8a'];

// 16 pixels is too small for the big drawing, so it has its own, set on whole pixels.
const small = (c) => `<svg viewBox="0 0 16 16"><rect width="16" height="16" rx="4"/><path transform="translate(2 2)" fill="#fff" d="${bracePath(5.4, 12, 2)}"/>
${[3, 7, 11].map((y, i) => `<rect x="8.5" y="${y}" width="5" height="2" rx=".7" fill="${c[i]}"/>`).join('')}</svg>`;
const large = (c) => `<svg viewBox="0 0 128 128"><rect width="128" height="128" rx="30"/><path transform="translate(20 22)" fill="#fff" d="${bracePath(36, 84, 12)}"/>
${[22, 54, 86].map((y, i) => `<rect x="66" y="${y}" width="40" height="20" rx="6.5" fill="${c[i]}"/>`).join('')}</svg>`;

const browser = await chromium.launch();
const page = await browser.newPage();
for (const [name, colors] of [['on', ON], ['off', OFF]]) {
  for (const size of [16, 32, 48, 128]) {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(`<style>*{margin:0}svg{display:block;width:${size}px}</style>${size === 16 ? small(colors) : large(colors)}`);
    await page.screenshot({ path: new URL(`../extension/icons/${name}-${size}.png`, import.meta.url).pathname, omitBackground: true });
  }
}
for (const [name, colors] of [['on', ON], ['off', OFF]]) {
  fs.writeFileSync(new URL(`../extension/icons/${name}.svg`, import.meta.url), `${large(colors).replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"')}\n`);
}
await browser.close();
