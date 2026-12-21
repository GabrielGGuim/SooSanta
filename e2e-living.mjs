import puppeteer from 'puppeteer-core';
import fs from 'node:fs';

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const URL = 'http://localhost:4173/';
const OUT = '/tmp/giftshots';
fs.mkdirSync(OUT, { recursive: true });

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: [
    '--no-sandbox', '--disable-setuid-sandbox',
    '--use-gl=swiftshader', '--enable-unsafe-swiftshader',
    '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows',
    '--window-size=1280,800'
  ]
});

const logs = [];
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 });
page.on('console', (m) => { if (m.type() === 'error') logs.push(m.text()); });
page.on('pageerror', (e) => logs.push(`pageerror: ${e.message}`));
await page.goto(URL, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.getElementById('dialogue')?.classList.contains('show'), { timeout: 40000 });
await page.click('#dialogueBtn');
await new Promise(r => setTimeout(r, 400));
await page.click('#dialogueBtn');
await new Promise(r => setTimeout(r, 1800));

// jump to living room
await page.evaluate(() => {
  const s = window.__soo;
  s.bedroom.door.open = true;
  s.soo.root.position.set(1.6, 0, 0.45);
});
await page.waitForFunction(() => window.__soo.living.group.visible === true, { timeout: 30000 });
await new Promise(r => setTimeout(r, 1200));
const state = await page.evaluate(() => ({
  visibleLiving: window.__soo.living.group.visible,
  visibleBed: window.__soo.bedroom.group.visible,
  mode: window.__soo.mode,
  soo: window.__soo.soo.root.position.toArray()
}));
console.log('STATE', JSON.stringify(state));

await page.evaluate(() => {
  window.__soo.soo.root.visible = false;
  const d = document.querySelectorAll('#topbar, #toast, #actionBtn, #controls, #locationPill');
  d.forEach(el => el && (el.style.display = 'none'));
  document.body.classList.remove('playing');
});

const views = {
  ref: { x: 0.3, y: 2.1, z: 2.6, tx: 0.0, ty: 1.25, tz: -6.4, fov: 52 },
  wide: { x: 0.0, y: 2.55, z: 5.0, tx: 0.0, ty: 1.18, tz: -4.5, fov: 50 },
  left: { x: 2.2, y: 1.7, z: -0.8, tx: -4.5, ty: 1.5, tz: -2.7, fov: 55 },
  right: { x: -1.2, y: 1.7, z: -0.8, tx: 4.8, ty: 1.5, tz: -4.4, fov: 55 },
};
for (const [name, v] of Object.entries(views)) {
  await page.evaluate((v) => { window.__view = v; }, v);
  await new Promise(r => setTimeout(r, 700));
  await page.screenshot({ path: `${OUT}/living-${name}.png` });
}

const infoBefore = await page.evaluate(() => {
  const r = window.__soo.renderer.info;
  return { calls: r.render.calls, triangles: r.render.triangles, geometries: r.memory.geometries, textures: r.memory.textures };
});
console.log('RENDER_LIVING', JSON.stringify(infoBefore));

// gift focus framing check
await page.waitForFunction(() => window.__soo.mode === 'play', { timeout: 30000 });
await page.evaluate(() => {
  window.__view = null;
  const s = window.__soo;
  s.soo.root.visible = true;
  s.soo.root.position.set(0.86, 0, -3.7);
});
await new Promise(r => setTimeout(r, 1200));
const modal = await page.evaluate(() => document.getElementById('giftModal')?.classList.contains('show'));
if (modal) {
  await page.click('#openGiftBtn');
  await new Promise(r => setTimeout(r, 2200));
  await page.screenshot({ path: `${OUT}/living-giftfocus.png` });
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press('Space');
    await new Promise(r => setTimeout(r, 650));
  }
  await page.screenshot({ path: `${OUT}/living-gift-stage3.png` });
  await page.keyboard.press('Space');
  await new Promise(r => setTimeout(r, 300));
  await page.evaluate(() => { const v = document.getElementById('giftVideo'); try { v.pause(); } catch (_) {} });
  await page.screenshot({ path: `${OUT}/living-gift-open1.png` });
}
const info = await page.evaluate(() => {
  const r = window.__soo.renderer.info;
  return { calls: r.render.calls, triangles: r.render.triangles, geometries: r.memory.geometries, textures: r.memory.textures };
});
console.log('MODAL', modal, 'RENDER', JSON.stringify(info));

await browser.close();
console.log('ERRORS:', JSON.stringify(logs, null, 1));
