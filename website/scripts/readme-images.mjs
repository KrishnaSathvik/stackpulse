#!/usr/bin/env node
// README image, from the same fictional demo data as the website:
//   assets/card-dark.png  the dark report, cropped above its footer
// The other two (terminal, recap) are drawn by svg-images.mjs.
//
//   PUPPETEER=<puppeteer esm entry> node scripts/readme-images.mjs <dir with dark/card.html> <repo assets dir>
import { join } from 'node:path';

const [cardsDir, assetsDir] = process.argv.slice(2);
const { default: puppeteer } = await import(process.env.PUPPETEER);

const browser = await puppeteer.launch({ headless: true });
const card = await browser.newPage();
await card.setViewport({ width: 1280, height: 1000, deviceScaleFactor: 2 });
await card.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
await card.goto(`file://${join(cardsDir, 'dark', 'card.html')}`, { waitUntil: 'networkidle0' });
await new Promise(r => setTimeout(r, 300));
const box = await (await card.$('.card')).boundingBox();     // page is at scroll 0, so these are page coordinates
const foot = await (await card.$('.footer')).boundingBox();
await card.screenshot({ path: join(assetsDir, 'card-dark.png'), clip: { x: box.x, y: box.y, width: box.width, height: foot.y - box.y }, captureBeyondViewport: true });
await browser.close();
console.log('wrote card-dark.png');
