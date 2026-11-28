#!/usr/bin/env node
// Builds index.html from the upstream bundle plus our patches.
//
// Upstream ships only a minified index.html, so every change is an anchored string patch
// (tools/patches/*.js). Patches target upstream text, so always build from upstream:
//
//   node tools/build.js                      # upstream/main → index.html
//   node tools/build.js --handling my.json   # override handling knobs, e.g. {"yawInertia": 2200}
//   node tools/build.js --handling stock     # upstream handling, keep the other patches
//   node tools/build.js --from up.html --out /tmp/x.html

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const handling = require('./patches/handling');
const steeringWheel = require('./patches/steering-wheel');

const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const root = path.resolve(__dirname, '..');

const upstream = opt('--from')
  ? fs.readFileSync(opt('--from'), 'utf8')
  : execFileSync('git', ['show', 'upstream/main:index.html'], { cwd: root, encoding: 'utf8', maxBuffer: 64 << 20 });

const h = opt('--handling');
const knobs = h === 'stock' ? handling.defaults('stock') : { ...handling.defaults(), ...(h ? JSON.parse(fs.readFileSync(h, 'utf8')) : {}) };

let html = upstream;
html = handling.apply(html, knobs);
html = steeringWheel.apply(html);

const out = opt('--out') || path.join(root, 'index.html');
fs.writeFileSync(out, html);
console.log(`wrote ${path.relative(process.cwd(), out)}`);
