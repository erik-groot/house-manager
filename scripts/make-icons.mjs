// Genereert PNG-app-iconen uit public/icons/icon.svg (eenmalig; resultaat staat in de repo).
// Gebruik: node scripts/make-icons.mjs
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright'); // voorgeïnstalleerd of via npx playwright
import { readFileSync } from 'node:fs';

const svg = readFileSync('public/icons/icon.svg', 'utf8');
const square = svg.replace('rx="114"', 'rx="0"'); // iOS rondt zelf af
const targets = [
  { file: 'public/icons/apple-touch-icon.png', size: 180, src: square, pad: 0 },
  { file: 'public/icons/icon-192.png', size: 192, src: svg, pad: 0 },
  { file: 'public/icons/icon-512.png', size: 512, src: svg, pad: 0 },
  { file: 'public/icons/icon-maskable-512.png', size: 512, src: square, pad: 0.1 },
];

const browser = await chromium.launch();
const page = await browser.newPage();
for (const t of targets) {
  await page.setViewportSize({ width: t.size, height: t.size });
  const inner = Math.round(t.size * (1 - t.pad * 2));
  await page.setContent(
    `<html><body style="margin:0;background:${t.pad ? '#1F7A5B' : 'transparent'};display:grid;place-items:center;width:${t.size}px;height:${t.size}px">
      <div style="width:${inner}px;height:${inner}px">${t.src.replace('<svg ', `<svg width="${inner}" height="${inner}" `)}</div></body></html>`,
  );
  await page.screenshot({ path: t.file, omitBackground: !t.pad, clip: { x: 0, y: 0, width: t.size, height: t.size } });
  console.log('✓', t.file);
}
await browser.close();
