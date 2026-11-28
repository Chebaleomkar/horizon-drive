// Loads a build of the game in Chromium, detaches the player car from the render loop,
// and steps the game's real input (k5) + physics (x5) at fixed 60 Hz to measure handling.
// usage: node tools/test/handling.js <path/to/index.html> [label]
// needs: npm i playwright-core (any 1.x) and a Chromium at /usr/bin/chromium (or set CHROMIUM)
const fs = require('fs');
const path = require('path');
const http = require('http');
const { chromium } = require('playwright-core');

const src = process.argv[2];
const label = process.argv[3] || path.basename(path.dirname(path.resolve(src)));

function instrument(html) {
  const hooks = [
    ['t.player=l.state;', 't.player=l.state;window.__hd=t;window.__phys=l;'],
    ['d=new k5(t,e),', 'd=new k5(t,e),__hdIn=window.__input=d,'],
    ['f=new $5(t),', 'f=new $5(t),__hdAp=window.__auto=f,'],
  ];
  for (const [a, b] of hooks) {
    if (html.split(a).length !== 2) throw new Error('hook anchor not unique: ' + a);
    html = html.replace(a, b);
  }
  return html.replace('<script type="module" crossorigin>', '<script>var __hdIn;</script><script type="module" crossorigin>');
}

function inPage() {
  const phys = window.__phys, inp = window.__input, ctx = window.__hd;
  const real = phys.update.bind(phys);
  phys.update = () => {};                       // the render loop no longer moves the car
  const realInputUpdate = inp.update.bind(inp);
  inp.update = () => inp.input;                 // nor ramps input
  inp._readGamepad = () => ({ steer: 0, throttle: 0, brake: 0, handbrake: false, active: false, buttons: [] });
  inp._readTouch = () => ({ steer: 0, throttle: 0, brake: 0, handbrake: false });
  const DT = 1 / 60, D0 = 2600;
  const step = (keys) => {
    inp.keys.clear(); for (const k of keys) inp.keys.add(k);
    const i = realInputUpdate(DT);
    real(DT, { ...i, automated: false }, []);
    return phys.state;
  };
  const deg = (r) => +(r * 180 / Math.PI).toFixed(1);
  const r2 = (x) => +x.toFixed(2);

  const out = {};
  // straight-line acceleration from rest
  phys.reset(D0, undefined, 0); inp.input.steer = 0; inp._steer = 0; inp.input.throttle = 0;
  let t = 0, t60 = null, t100 = null;
  for (; t < 30; t += DT) {
    const s = step(['KeyW']);
    if (t60 === null && s.speed >= 60 / 3.6) t60 = r2(t);
    if (s.speed >= 100 / 3.6) { t100 = r2(t); break; }
  }
  out.accel = { '0-60_s': t60, '0-100_s': t100 };
  // throttle response: time for longitudinal accel to reach 2 m/s^2 from a 50 km/h coast
  phys.reset(D0, undefined, 50 / 3.6); inp._steer = 0; inp.input.throttle = 0;
  for (let k = 0; k < 30; k++) step([]);
  let tr = null; const v0 = phys.state.speed;
  for (t = 0; t < 3; t += DT) { const s = step(['KeyW']); if (s.speed - v0 >= 1) { tr = r2(t); break; } }
  out.throttle_plus1ms_s = tr;

  // step steer at fixed speeds: hold D for 1.5 s, release for 1.5 s
  for (const [kmh, gas] of [[40, 0], [70, 0], [100, 0], [130, 0], [70, 1]]) {
    phys.reset(D0, undefined, kmh / 3.6); inp._steer = 0; inp.input.steer = 0; inp.input.throttle = 0;
    for (let k = 0; k < 30; k++) step([]);
    const yaw0 = phys.body.yaw; const log = [];
    for (t = 0; t < 3; t += DT) {
      const s = step(t < 1.5 ? (gas ? ['KeyD', 'KeyW'] : ['KeyD']) : []);
      log.push({ t, yr: Math.abs(phys.body.yawRate), yaw: Math.abs(phys.body.yaw - yaw0), v: s.speed, lat: Math.abs(phys.chassis.accLat), st: phys.chassis.steer });
    }
    const hold = log.filter((x) => x.t < 1.5);
    const peak = Math.max(...hold.map((x) => x.yr));
    const at = (f) => { const x = hold.find((h) => h.yr >= f * peak); return x ? r2(x.t) : null; };
    const yawAt = (sec) => deg(log.find((x) => x.t >= sec).yaw);
    const rel = log.filter((x) => x.t >= 1.5);
    const back = rel.find((x) => x.yr < 0.1 * peak);
    out['steer' + kmh + (gas ? '_gas' : '')] = {
      peak_yawrate_dps: deg(peak), t50_s: at(0.5), t90_s: at(0.9),
      heading_0_5s: yawAt(0.5), heading_1s: yawAt(1.0), heading_1_5s: yawAt(1.49),
      peak_lat_g: r2(Math.max(...hold.map((x) => x.lat)) / 9.81),
      max_wheel_deg: deg(Math.max(...hold.map((x) => Math.abs(x.st)))),
      speed_loss_kmh: r2((log[0].v - hold[hold.length - 1].v) * 3.6),
      recentre_s: back ? r2(back.t - 1.5) : null,
    };
  }
  // tap: 0.15 s of D at 100 km/h (lane-change nudge)
  phys.reset(D0, undefined, 100 / 3.6); inp._steer = 0; inp.input.steer = 0;
  for (let k = 0; k < 30; k++) step([]);
  const y0 = phys.body.yaw; let maxYaw = 0;
  for (t = 0; t < 1.5; t += DT) { step(t < 0.15 ? ['KeyD'] : []); maxYaw = Math.max(maxYaw, Math.abs(phys.body.yaw - y0)); }
  out.tap100_heading_deg = deg(maxYaw);
  // slalom at 100 km/h: alternate full right/left every 0.6 s for 3.6 s, then let go for 2 s.
  // body sideslip = angle between heading and velocity; large values mean the car is sliding/spinning.
  const slip = () => { const b = phys.body, f = -Math.sin(b.yaw) * b.vx - Math.cos(b.yaw) * b.vz, r = Math.cos(b.yaw) * b.vx - Math.sin(b.yaw) * b.vz; return Math.abs(Math.atan2(r, Math.max(Math.abs(f), 1))); };
  for (const [name, kmh, keysFor] of [
    ['slalom100', 100, (t) => (t < 3.6 ? [Math.floor(t / 0.6) % 2 ? 'KeyA' : 'KeyD', 'KeyW'] : [])],
    ['handbrake60', 60, (t) => (t < 1.2 ? ['KeyD', ...(t > 0.3 && t < 0.9 ? ['Space'] : [])] : [])],
  ]) {
    phys.reset(D0, undefined, kmh / 3.6); inp._steer = 0; inp.input.steer = 0;
    for (let k = 0; k < 30; k++) step([]);
    let maxSlip = 0, endYr = 0;
    const y0 = phys.body.yaw;
    for (t = 0; t < 5.6; t += DT) { step(keysFor(t)); maxSlip = Math.max(maxSlip, slip()); if (t > 5.4) endYr = Math.max(endYr, Math.abs(phys.body.yawRate)); }
    out[name] = { max_sideslip_deg: deg(maxSlip), yawrate_after_release_dps: deg(endYr), net_heading_deg: deg(Math.abs(phys.body.yaw - y0)) };
  }
  // autopilot: 120 s of driving with no traffic; how far does it wander from its lane, and how smooth is it?
  {
    const ap = window.__auto;
    phys.reset(D0, undefined, 20); ap._fresh = true;
    let offroad = 0, steerRev = 0, lastSign = 0, d0 = phys.state.d, maxYr = 0, crashes = 0;
    ctx.events.on('collision', () => crashes++);
    for (t = 0; t < 120; t += DT) {
      const cmd = ap.compute(DT, phys.state, []);
      real(DT, cmd, []);
      if (phys.state.offroad > 0) offroad += DT;
      maxYr = Math.max(maxYr, Math.abs(phys.body.yawRate));
      const sg = Math.sign(Math.round(cmd.steer * 50));
      if (sg && lastSign && sg !== lastSign) steerRev++;
      if (sg) lastSign = sg;
    }
    out.autopilot120 = { km: r2((phys.state.d - d0) / 1000), steer_reversals_per_min: Math.round(steerRev / 2), collisions: crashes, offroad_s: r2(offroad), max_yawrate_dps: deg(maxYr) };
  }
  return out;
}

(async () => {
  const html = instrument(fs.readFileSync(src, 'utf8'));
  const server = http.createServer((req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(html); }).listen(0);
  const port = server.address().port;
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM || '/usr/bin/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
  page.on('pageerror', (e) => console.error('pageerror', e.message));
  await page.goto(`http://localhost:${port}/?q=low`);
  await page.waitForFunction(() => window.__phys && window.__input && /Ready|KM\/H/.test(document.body.innerText), null, { timeout: 240000, polling: 500 });
  const result = await page.evaluate(inPage);
  console.log(JSON.stringify({ label, ...result }));
  await browser.close(); server.close();
})().catch((e) => { console.error(e); process.exit(1); });
