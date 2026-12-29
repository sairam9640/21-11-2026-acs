/**
 * Light and dark look. The pages are written with ordinary colour names (bg-white, text-slate-600, bg-rose-50).
 * Every shade that has to change in the dark look is a CSS variable here, separately for surfaces, letters and lines:
 * a pale surface becomes a deep one and dark letters become light ones, while strong colours stay as they are.
 */
const colors = require('tailwindcss/colors');
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const mix = (a, b, part) => a.map((v, i) => Math.round(v + (b[i] - v) * part));
const STEPS = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];
const CARD = rgb('#0d1f2b');

const slate = {
  50: '#f4f7fb', 100: '#e9eef6', 200: '#dde5f0', 300: '#c1ccdc', 400: '#8d9bb0', 500: '#53627c',
  600: '#43526a', 700: '#2f3c52', 800: '#1b2842', 900: '#0b1733', 950: '#071026',
};
const slateDark = {
  bg: { 50: '#122735', 100: '#173140', 200: '#20404f', 300: '#2e5263', 700: '#27505f', 800: '#1c3d4f', 900: '#15303f', 950: '#050d14' },
  tx: { 400: '#8aa2af', 500: '#9bb1bd', 600: '#afc3cd', 700: '#c6d6de', 800: '#dbe7ec', 900: '#eaf4f8', 950: '#f4fafc' },
  bd: { 50: '#152a37', 100: '#19313f', 200: '#1f3a4a', 300: '#31536a' },
};
const FAMILIES = ['red', 'orange', 'amber', 'yellow', 'lime', 'green', 'emerald', 'teal', 'cyan', 'sky', 'blue', 'indigo', 'violet', 'purple', 'fuchsia', 'pink', 'rose'];

/** The dark shades of one colour family, from its middle and light shades */
const darkOf = (c) => ({
  bg: { 50: mix(CARD, c[500], 0.13), 100: mix(CARD, c[500], 0.2), 200: mix(CARD, c[500], 0.32), 300: mix(CARD, c[500], 0.45) },
  tx: { 500: mix(c[400], c[500], 0.25), 600: c[400], 700: c[300], 800: c[200], 900: c[100], 950: c[50] },
  bd: { 50: mix(CARD, c[500], 0.24), 100: mix(CARD, c[500], 0.28), 200: mix(CARD, c[500], 0.38), 300: mix(CARD, c[500], 0.52) },
});

const light = {};
const dark = {};
const scale = { bg: {}, tx: {}, bd: {} };
const add = (name, base, night) => {
  for (const kind of ['bg', 'tx', 'bd']) {
    scale[kind][name] = {};
    for (const n of STEPS) {
      const changed = night[kind][n];
      if (!changed) { scale[kind][name][n] = `rgb(${base[n].join(' ')} / <alpha-value>)`; continue; }
      const key = `--${kind}-${name}-${n}`;
      light[key] = base[n].join(' ');
      dark[key] = (typeof changed === 'string' ? rgb(changed) : changed).join(' ');
      scale[kind][name][n] = `rgb(var(${key}) / <alpha-value>)`;
    }
  }
};
const asRgb = (c) => Object.fromEntries(STEPS.map((n) => [n, rgb(c[n])]));
add('slate', asRgb(slate), slateDark);
for (const f of FAMILIES) { const base = asRgb(colors[f]); add(f, base, darkOf(base)); }

// Letters that were too pale to read on white; the same shade is also used on dark panels, so grey stays in the middle
light['--tx-slate-400'] = rgb('#6b7a92').join(' ');
for (const f of ['amber', 'yellow', 'orange', 'emerald', 'green']) light[`--tx-${f}-600`] = rgb(colors[f][700]).join(' ');

// The operator's own colour: BrandContext writes these while the page runs
for (const [kind, steps] of [['bg', [50, 100, 200, 300]], ['tx', [500, 600, 700, 800, 900, 950]], ['bd', [50, 100, 200, 300]]]) {
  scale[kind].brand = Object.fromEntries(STEPS.map((n) => [n, `rgb(var(--${steps.includes(n) ? `${kind}-` : ''}brand-${n}) / <alpha-value>)`]));
  for (const n of steps) light[`--${kind}-brand-${n}`] = `var(--brand-${n})`;
}
const brand = { 50: '#e9fbf9', 100: '#c9f5f0', 200: '#97ebe3', 300: '#5fe0d5', 400: '#19d3c5', 500: '#12a99e', 600: '#0f8076', 700: '#0c6a62', 800: '#0a544e', 900: '#083f3b', 950: '#052a27' };
const night = darkOf(asRgb(brand));
for (const n of STEPS) dark[`--brand-${n}`] = rgb(brand[n]).join(' ');
for (const kind of ['bg', 'tx', 'bd']) for (const [n, v] of Object.entries(night[kind])) dark[`--${kind}-brand-${n}`] = v.join(' ');

const surface = 'rgb(var(--surface-card) / <alpha-value>)';
const page = 'rgb(var(--surface-page) / <alpha-value>)';
Object.assign(light, { '--surface-rail': '11 23 51', '--surface-card': '255 255 255', '--surface-page': '244 247 251' });
Object.assign(dark, { '--surface-rail': '5 13 20', '--surface-card': CARD.join(' '), '--surface-page': '7 19 28' });

module.exports = { slate, light, dark, scale: { bg: { ...scale.bg, white: surface, page, rail: 'rgb(var(--surface-rail) / <alpha-value>)' }, tx: scale.tx, bd: scale.bd } };
