import puppeteer from 'puppeteer-core';

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const URL = 'http://localhost:4173/';
const OUT = '/tmp/giftshots';

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: [
    '--no-sandbox', '--disable-setuid-sandbox',
    '--use-gl=swiftshader', '--enable-unsafe-swiftshader',
    '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required',
    '--window-size=420,900'
  ]
});

const logs = [];
async function newPage(mobile) {
  const page = await browser.newPage();
  await page.setViewport(mobile
    ? { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 1 }
    : { width: 1280, height: 800, deviceScaleFactor: 1 });
  page.on('console', (m) => { if (m.type() === 'error') logs.push(`[${mobile ? 'mob' : 'desk'}] ${m.text()}`); });
  page.on('pageerror', (e) => logs.push(`[${mobile ? 'mob' : 'desk'}] pageerror: ${e.message}`));
  return page;
}

async function toPlay(page) {
  await page.goto(URL, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.getElementById('dialogue')?.classList.contains('show'), { timeout: 40000 });
  await page.click('#dialogueBtn');
  await new Promise(r => setTimeout(r, 400));
  await page.click('#dialogueBtn');
  await new Promise(r => setTimeout(r, 1500));
}

const mob = await newPage(true);
await mob.goto(URL, { waitUntil: 'domcontentloaded' });
let sleepShot = false;
for (let i = 0; i < 200; i++) {
  const st = await mob.evaluate(() => ({
    date: document.getElementById('dateOverlay')?.classList.contains('show'),
    dlg: document.getElementById('dialogue')?.classList.contains('show')
  }));
  if (st.dlg) break;
  if (st.date && !sleepShot) {
    sleepShot = true;
    await mob.evaluate(() => document.getElementById('dateOverlay').classList.remove('show'));
    await new Promise(r => setTimeout(r, 400));
    await mob.screenshot({ path: `${OUT}/look-sleep-mobile.png` });
  }
  await new Promise(r => setTimeout(r, 150));
}
await mob.waitForFunction(() => document.getElementById('dialogue')?.classList.contains('show'), { timeout: 40000 });
await mob.click('#dialogueBtn');
await new Promise(r => setTimeout(r, 400));
await mob.click('#dialogueBtn');
await new Promise(r => setTimeout(r, 1500));
await mob.evaluate(() => { window.__soo.soo.root.rotation.y = 0; });
await new Promise(r => setTimeout(r, 800));
await mob.screenshot({ path: `${OUT}/look-front-mobile.png` });
const music1 = await mob.evaluate(() => {
  const m = window.__soo.sfx.music;
  return m ? { paused: m.paused, vol: +m.volume.toFixed(3), dur: m.duration } : null;
});
await new Promise(r => setTimeout(r, 2500));
const music2 = await mob.evaluate(() => {
  const m = window.__soo.sfx.music;
  return m ? { paused: m.paused, vol: +m.volume.toFixed(3), t: +m.currentTime.toFixed(1) } : null;
});
await mob.evaluate(() => { window.__soo.soo.root.rotation.y = Math.PI; });
await new Promise(r => setTimeout(r, 700));
await mob.screenshot({ path: `${OUT}/look-back-mobile.png` });
// mute toggle check
await mob.click('#soundBtn');
await new Promise(r => setTimeout(r, 600));
const musicMuted = await mob.evaluate(() => +window.__soo.sfx.music.volume.toFixed(3));
await mob.click('#soundBtn');
await new Promise(r => setTimeout(r, 600));
const musicUnmuted = await mob.evaluate(() => +window.__soo.sfx.music.volume.toFixed(3));
await mob.close();

const desk = await newPage(false);
await toPlay(desk);
await desk.evaluate(() => { window.__soo.soo.root.rotation.y = 0; window.__soo.camera.fov = 30; window.__soo.camera.updateProjectionMatrix(); });
await new Promise(r => setTimeout(r, 800));
await desk.screenshot({ path: `${OUT}/look-portrait-desktop.png` });
await desk.close();

await browser.close();
console.log('music after play:', JSON.stringify(music1));
console.log('music after fade:', JSON.stringify(music2));
console.log('muted vol:', musicMuted, '-> unmuted vol:', musicUnmuted);
console.log('ERRORS:', JSON.stringify(logs, null, 1));
