// Draws the touch steering wheel as an SVG traced from the car's own cockpit wheel (`Ub` in the
// bundle): a flat-bottomed leather rim with thicker thumb grips, a cognac top stripe, side spokes with
// aluminium inlays and button panels, shift paddles behind, twin aluminium lower bars and a shield hub.
// Coordinates below are the bundle's, in metres, viewed from the driver's seat.

const S = 250; // metres → SVG units; the rim (r = 0.168 m) becomes r = 42
const R = 0.168;
const FLAT = -0.168 * 0.8; // the rim is pulled flat below this height
const f = (v) => +(v * S).toFixed(2);
const pt = (x, y) => `${f(x)},${f(-y)}`; // SVG y grows downward

// rim centreline at angle a (0 = top, clockwise), same squash as the bundle
function rim(a) {
  const x = R * Math.sin(a);
  let y = R * Math.cos(a);
  if (y < FLAT + 0.022) y = FLAT + 0.022 * Math.exp((y - FLAT - 0.022) / 0.022);
  return [x, y];
}
const rimPath = (a0, a1, n) => {
  const p = [];
  for (let i = 0; i <= n; i++) p.push(pt(...rim(a0 + ((a1 - a0) * i) / n)));
  return `M${p.join('L')}`;
};
const poly = (pts, mirror = 1) => pts.map(([x, y]) => pt(x * mirror, y)).join(' ');

const C = {
  leather: '#1b1a19', leatherHi: '#3a3735', cognac: '#8a4b25', alu: '#a8adb2', aluDark: '#4b4f55',
  gloss: '#08090a', icon: '#c8d4dc', chrome: '#d6dbe0', edge: '#ffffff40',
};

const full = rimPath(0, Math.PI * 2, 144) + 'Z';
const rimW = f(0.0172 * 2);
const gripW = f(0.0222 * 2);
const parts = [];

// paddles sit behind the rim
for (const m of [-1, 1]) {
  parts.push(`<polygon points="${poly([[0.092, -0.008], [0.132, -0.002], [0.13, 0.052], [0.11, 0.048], [0.1, 0.018]], m)}" fill="${C.aluDark}" stroke="${C.edge}" stroke-width=".5" stroke-linejoin="round"/>`);
}

// lower bars, from the hub down to the flat bottom
for (const m of [-1, 1]) {
  parts.push(`<path d="M${pt(0.02 * m, -0.044)}Q${pt(0.028 * m, -0.09)} ${pt(0.04 * m, -0.134)}" fill="none" stroke="${C.alu}" stroke-width="${f(0.0075 * 2)}" stroke-linecap="round"/>`);
}

// rim: thin light edge like the other touch pads, leather, grips, top highlight, cognac stripe
parts.push(`<path d="${full}" fill="none" stroke="${C.edge}" stroke-width="${rimW + 1.4}"/>`);
parts.push(`<path d="${full}" fill="none" stroke="${C.leather}" stroke-width="${rimW}"/>`);
for (const a of [1.65, Math.PI * 2 - 1.65]) {
  parts.push(`<path d="${rimPath(a - 0.42, a + 0.42, 24)}" fill="none" stroke="${C.leather}" stroke-width="${gripW}" stroke-linecap="round"/>`);
}
parts.push(`<path d="${rimPath(-1.2, 1.2, 48)}" fill="none" stroke="${C.leatherHi}" stroke-width="1.1" stroke-linecap="round" transform="translate(0 -1.6)"/>`);
parts.push(`<path d="${rimPath(-0.05, 0.05, 6)}" fill="none" stroke="${C.cognac}" stroke-width="${rimW + 0.6}"/>`);

// spokes with aluminium inlay, button panel, three buttons and a rotary knob
for (const m of [-1, 1]) {
  parts.push(`<polygon points="${poly([[0.045, 0.026], [0.1, 0.014], [0.162, 0.016], [0.166, -0.018], [0.12, -0.03], [0.045, -0.044]], m)}" fill="${C.leather}" stroke="${C.edge}" stroke-width=".5" stroke-linejoin="round"/>`);
  parts.push(`<polygon points="${poly([[0.05, -0.022], [0.1, -0.016], [0.157, -0.012], [0.157, -0.019], [0.11, -0.028], [0.05, -0.038]], m)}" fill="${C.alu}"/>`);
  parts.push(`<rect x="${f(m * 0.092 - 0.028)}" y="${f(0.001 - 0.015)}" width="${f(0.056)}" height="${f(0.03)}" rx="1" fill="${C.gloss}"/>`);
  for (let i = 0; i < 3; i++) {
    const x = m * (0.075 + i * 0.017);
    parts.push(`<rect x="${f(x - 0.006)}" y="${f(-0.004 - 0.00525)}" width="${f(0.012)}" height="${f(0.0105)}" rx=".6" fill="${C.aluDark}"/>`);
    parts.push(`<rect x="${f(x - 0.0025)}" y="${f(-0.004 - 0.0008)}" width="${f(0.005)}" height="${f(0.0016)}" fill="${C.icon}"/>`);
  }
  parts.push(`<circle cx="${f(m * 0.095)}" cy="${f(0.011)}" r="${f(0.0065)}" fill="${C.alu}"/>`);
}

// shield hub with chrome badge
parts.push(`<polygon points="${poly([[-0.064, 0.036], [0, 0.044], [0.064, 0.036], [0.056, -0.022], [0.034, -0.05], [-0.034, -0.05], [-0.056, -0.022]])}" fill="${C.leather}" stroke="${C.edge}" stroke-width=".6" stroke-linejoin="round"/>`);
parts.push(`<circle cx="0" cy="${f(0.004)}" r="${f(0.0125)}" fill="none" stroke="${C.chrome}" stroke-width="${f(0.0018 * 2)}"/>`);
parts.push(`<rect x="${f(-0.0155)}" y="${f(0.004 - 0.0011)}" width="${f(0.031)}" height="${f(0.0022)}" fill="${C.chrome}"/>`);

const WHEEL_SVG = `<svg viewBox="-50 -50 100 100" aria-hidden="true">${parts.join('')}</svg>`;

if (WHEEL_SVG.includes('`') || WHEEL_SVG.includes('${')) throw new Error('wheel svg would break the template literal');

module.exports = { WHEEL_SVG };
