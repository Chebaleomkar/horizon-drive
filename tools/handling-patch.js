#!/usr/bin/env node
// Rewrites the car-handling constants inside the minified bundle.
//
// The game ships as one minified index.html with no published source, so tuning is done by
// exact-string replacement on the bundle. Each knob below names one anchor in the bundle,
// its original value, and the value we ship. Every anchor must occur exactly once, so a
// changed bundle fails loudly instead of being half-patched.
//
// usage: node tools/handling-patch.js <in.html> <out.html> [overrides.json | 'stock']
//   overrides.json: { "knob": value, ... } applied on top of TUNED
//   'stock'       : write the original values (useful as an A/B baseline)

const fs = require('fs');

// [name, anchor template, stock value, tuned value, what it does]
const KNOBS = [
  // keyboard: how fast the virtual steering wheel moves (units of full lock per second)
  ['keySteerIn', 'u=l===0?{keyCentre}:this._steer*l<0?{keyReverse}:{keySteerIn}-{keySteerFade}*W(8,45,c)', 3, 5.5,
    'rate the steer input ramps toward full lock at low speed'],
  ['keySteerFade', null, 1.35, 1.5, 'how much of that rate is removed by 45 m/s'],
  ['keyCentre', null, 4.6, 7.5, 'rate the input returns to centre when keys are released'],
  ['keyReverse', null, 6.5, 10, 'rate when flicking from left to right'],
  ['keyCurve', 'Math.abs(this._steer)**{keyCurve}', 1.25, 1.1,
    'exponent on the ramped input; >1 makes the first part of a press softer'],

  // steering angle limit vs speed: min(.6, wheelbase*k/v^2 + floor), k fading by fade above 30 m/s
  ['lockK', 'r={lockK}-{lockFade}*H((n-30)/35,0,1);return Math.min(.6,t*r/(n*n)+{lockFloor})', 9.6, 11.5,
    'steering authority at speed (lateral accel budget, m/s^2)'],
  ['lockFade', null, 2.4, 2.4, 'authority removed between 30 and 65 m/s'],
  ['lockFloor', null, 0.0145, 0.022, 'minimum wheel angle at very high speed (rad)'],
  ['wheelRate', 'this.steer=Cx(this.steer,s,{wheelRate}*e)', 'qx', 3.2,
    'front wheel slew rate (rad/s); stock is qx = 1.9'],

  // chassis
  ['driveFront', 'downforce:.3,driveFront:{driveFront},', 0.36, 0.22,
    'share of drive torque sent to the front axle; front tyres that pull have less grip left to steer'],
  ['yawInertia', 'mass:1620,yawInertia:{yawInertia},', 2850, 2350, 'lower = car rotates sooner'],
  ['gripFront', 'gripFront:{gripFront},gripRear:{gripRear},', 0.98, 1.1, 'front tyre grip multiplier'],
  ['gripRear', null, 1.04, 1.16, 'rear tyre grip multiplier'],
  ['understeer', 'var Fx={understeer},', 0.0013, 0.0008,
    'understeer gradient in the stability controller target yaw rate'],
  ['escCap', 'let e={escCap}*Math.max(r.gripFront,.3)*Dx/u', 0.92, 1.05,
    'stability controller yaw-rate cap, as a fraction of grip-limited yaw rate'],
  ['hsDamp', 'M-=f*Ox.yawInertia*{hsDamp}*W(40,70,u)*this.stability', 0.9, 0.5,
    'extra yaw damping above 40 m/s'],

  // throttle
  ['pedalUp', 'n.throttle=Cx(n.throttle,m,t*(m>n.throttle?{pedalUp}:{pedalDown}))', 4, 7, 'throttle press rate'],
  ['pedalDown', null, 8, 10, 'throttle release rate'],
  ['spoolUp', 'this.spool=Sx(this.spool,o,o>this.spool?{spoolUp}:16,e)', 9, 14, 'engine response to throttle'],
];

// numbers as the minifier writes them: .5 not 0.5
const num = (v) => String(v).replace(/^(-?)0\./, '$1.');

function render(values) {
  const out = [];
  for (const [name, tpl] of KNOBS) {
    if (!tpl) continue;
    const fill = (pick) => tpl.replace(/\{(\w+)\}/g, (_, k) => num(pick(k)));
    out.push([name, fill((k) => KNOBS.find((x) => x[0] === k)[2]), fill((k) => values[k])]);
  }
  return out;
}

function patch(html, values) {
  for (const [name, from, to] of render(values)) {
    const n = html.split(from).length - 1;
    if (n !== 1) throw new Error(`anchor for ${name} found ${n} times: ${from}`);
    html = html.replace(from, () => to);
  }
  return html;
}

if (require.main === module) {
  const [inp, out, arg] = process.argv.slice(2);
  if (!inp || !out) { console.error('usage: handling-patch.js <in.html> <out.html> [overrides.json|stock]'); process.exit(2); }
  const values = Object.fromEntries(KNOBS.map(([n, , stock, tuned]) => [n, arg === 'stock' ? stock : tuned]));
  if (arg && arg !== 'stock') Object.assign(values, JSON.parse(fs.readFileSync(arg, 'utf8')));
  fs.writeFileSync(out, patch(fs.readFileSync(inp, 'utf8'), values));
  console.log(Object.entries(values).map(([k, v]) => `${k}=${v}`).join(' '));
}

module.exports = { KNOBS, patch };
