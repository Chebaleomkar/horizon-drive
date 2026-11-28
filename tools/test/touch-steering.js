// Checks the touch steering choice on an emulated phone: buttons by default, switch to the wheel in
// Settings, drag it, confirm the game's input sees the steer value, release, and reload to check the
// choice is remembered.
// usage: node tools/test/touch-steering.js <path/to/index.html> [screenshot.png]
// needs: npm i playwright-core (any 1.x) and a Chromium at /usr/bin/chromium (or set CHROMIUM)
const fs = require('fs');
const http = require('http');
const { chromium } = require('playwright-core');
const { WHEEL_LOCK } = require('../patches/steering-wheel');
const LOCK_DEG = WHEEL_LOCK * 180 / Math.PI;

const [src, shot] = process.argv.slice(2);
let html = fs.readFileSync(src, 'utf8');
const hook = 'd=new k5(t,e),';
if (html.split(hook).length !== 2) throw new Error('input hook anchor not unique');
html = html.replace(hook, 'd=new k5(t,e),__hdIn=window.__input=d,');

const T0 = Date.now(); const step = (m) => console.error(`[${((Date.now() - T0) / 1000).toFixed(0)}s] ${m}`);
const check = (ok, what) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}`); if (!ok) process.exitCode = 1; };

(async () => {
  const server = http.createServer((_, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(html); }).listen(0);
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM || '/usr/bin/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const context = await browser.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  page.on('pageerror', (e) => check(false, 'page error: ' + e.message));
  const load = async () => {
    step('goto'); await page.goto(`http://localhost:${server.address().port}/?q=low`);
    await page.waitForFunction(() => window.__input && !document.querySelector('.hd.is-loading'), null, { timeout: 240000, polling: 500 });
  };
  const visible = (sel) => page.evaluate((s) => { const e = document.querySelector(s); const cs = e && getComputedStyle(e); return !!e && cs.display !== 'none' && cs.visibility !== 'hidden' && e.getBoundingClientRect().width > 0; }, sel);

  await load(); step('loaded');
  check(await page.evaluate(() => document.querySelector('.hd').classList.contains('is-touch')), 'phone gets touch controls');
  check(await visible('.hd-steer') && !(await visible('.hd-wheel')), 'default is left/right buttons');

  step('open settings'); await page.getByRole('button', { name: /settings/i }).first().tap({ force: true, timeout: 120000 });
  await page.waitForTimeout(3000);
  const row = page.locator('.hd-row--steering');
  check(await row.isVisible(), 'Settings shows "Touch steering"');
  await row.getByRole('button', { name: 'Wheel' }).tap({ force: true, timeout: 120000 });
  // the drawer reflects the choice on its next frame
  const pressed = await page.waitForFunction(() => document.querySelector('.hd-row--steering [aria-pressed="true"]')?.textContent === 'Wheel', null, { timeout: 60000, polling: 500 }).then(() => true, () => false);
  check(pressed, 'Wheel is selected');
  await page.getByRole('button', { name: /close settings/i }).first().tap({ force: true, timeout: 120000 });
  const closed = await page.waitForFunction(() => !document.querySelector('.hd').classList.contains('has-drawer'), null, { timeout: 60000, polling: 500 }).then(() => true, () => false);
  check(closed, 'Settings closes');
  await page.waitForTimeout(3000);
  check(await visible('.hd-wheel') && !(await visible('.hd-steer')), 'wheel replaces the buttons');

  // turn the wheel 60° clockwise by dragging a finger along its rim
  step('drag'); const box = await page.locator('.hd-wheel').boundingBox();
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2, r = box.width * 0.42;
  const cdp = await context.newCDPSession(page);
  const touch = (type, a) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: cx + r * Math.sin(a), y: cy - r * Math.cos(a), id: 1 }] });
  await touch('touchStart', 0);
  for (let deg = 5; deg <= 60; deg += 5) await touch('touchMove', deg * Math.PI / 180);
  const held = await page.evaluate(() => ({ ext: window.__input._external?.steer, game: window.__input.update(1 / 60).steer }));
  check(Math.abs(held.ext - 60 / LOCK_DEG) < 0.03, `wheel at 60° sends steer ${held.ext?.toFixed(2)} (expect ${(60 / LOCK_DEG).toFixed(2)})`);
  check(Math.abs(held.game - held.ext) < 0.01, `game input reads steer ${held.game?.toFixed(2)}`);
  if (shot) await page.screenshot({ path: shot, timeout: 180000 }).catch((e) => console.error('screenshot skipped:', e.message.split('\n')[0]));
  // keep turning left, past half a turn and on to the lock
  for (let deg = 50; deg >= -150; deg -= 10) await touch('touchMove', deg * Math.PI / 180);
  const mid = await page.evaluate(() => window.__input._external?.steer);
  check(Math.abs(mid + 150 / LOCK_DEG) < 0.03, `wheel at -150° sends steer ${mid?.toFixed(2)} (expect ${(-150 / LOCK_DEG).toFixed(2)})`);
  for (let deg = -160; deg >= -260; deg -= 10) await touch('touchMove', deg * Math.PI / 180);
  const left = await page.evaluate(() => window.__input._external?.steer);
  check(left === -1, `turning past full lock left clamps to ${left}`);
  await touch('touchEnd');
  check(await page.evaluate(() => window.__input._external?.steer) === 0, 'releasing re-centres to 0');

  await load();
  check(await visible('.hd-wheel'), 'choice survives a reload');
  await browser.close(); server.close();
})().catch((e) => { console.error(e); process.exit(1); });
