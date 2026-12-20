// Automated consistency audit: every tab + every .mo sheet/modal at 5 iPhone widths.
// Extracts computed styles per component type, groups by type, flags values that deviate from the dominant value.
// Usage: PW=<playwright> node tests/e2e/consistency-audit.mjs [outDir] [--shots]
import { startServer, stopServer, launch, close, phone } from './harness.mjs';
import fs from 'fs';
const OUT = process.argv[2] || '/tmp/cons-audit'; fs.mkdirSync(OUT, { recursive: true });
const SHOTS = process.argv.includes('--shots');
const SIZES = [[375, 667], [393, 852], [402, 874], [430, 932], [440, 956]];
const TABS = ['home', 'routines', 'exercises', 'metrics', 'leaderboard'];
// component type -> selector, and the props that must be uniform within a type
const TYPES = {
  sheet: { sel: '.mo:not(.ctr):not(.pop) .md', props: ['bg', 'rtl', 'rbl', 'pl', 'pr'] },
  dialog: { sel: '.mo.ctr:not(#avLightbox) .md', props: ['bg', 'r', 'pl', 'pr'] },
  popMenu: { sel: '.mo.pop .md', props: ['bg', 'rtl', 'pl'] },
  sheetTitle: { sel: '.mo .mt', props: ['fs', 'fw', 'color'] },
  closeBtn: { sel: '.mo:not(#avLightbox) .cb', props: ['w', 'h', 'r', 'bg'] },
  buttonLg: { sel: '.btn:not(.sgst):not(.ic)', fs: '16px', props: ['r', 'fw'] },
  buttonMd: { sel: '.btn:not(.sgst):not(.ic)', fs: '13px', props: ['r', 'fw'] },
  buttonSm: { sel: '.btn:not(.sgst):not(.ic)', fs: '11px', props: ['r', 'fw'] },
  chip: { sel: '.chip,.fchip,.mchip,.tag-chip', props: ['r', 'fs', 'fw', 'pt', 'pl', 'h'] },
  inputSearch: { sel: '.sw:not(.sx) input', props: ['r', 'fs', 'fw', 'pt', 'pl', 'b', 'bg'] },
  input: { sel: 'input:not(.sw input):not(.sxi):not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file]),select,textarea', props: ['r', 'fs', 'fw', 'pt', 'pl', 'b', 'bg'] },
  sectionHeading: { sel: '.blk-t', props: ['fs', 'fw', 'color', 'ls'] },
  card: { sel: '.card', props: ['bg', 'r', 'b', 'sh', 'pl'] },
  tile: { sel: '.tile', props: ['bg', 'r', 'b', 'sh', 'pl'] },
  subHeading: { sel: '.sub-t', props: ['fs', 'fw', 'color', 'ls'] },
  banner: { sel: '.banner,.notice,.note-box,.bn,.install-banner', props: ['r', 'fs', 'pl', 'pt', 'bg'] },
  empty: { sel: '.es', props: ['fs', 'fw', 'color', 'ta'] },
  icon: { sel: 'svg[stroke-width][fill=none]', props: ['sw', 'cap'] },
};
const extract = ({ TYPES, scope }) => {
  const o = {};
  for (const [t, { sel, fs }] of Object.entries(TYPES)) {
    o[t] = [...document.querySelectorAll(scope)].flatMap(root => [...root.querySelectorAll(sel)]).filter(e => e.getClientRects().length && e.getBoundingClientRect().width > 0 && (!fs || getComputedStyle(e).fontSize === fs)).map(e => {
      if (e.closest('.ph .sx')) return null; const c = getComputedStyle(e), r = e.getBoundingClientRect();
      return { cls: (typeof e.className === 'string' ? e.className : e.getAttribute('class') || e.tagName).split(' ')[0] || e.tagName, id: e.closest('[id]')?.id || '',
        bg: c.backgroundColor, rtl: Math.round(parseFloat(c.borderTopLeftRadius))+'px', rbl: Math.round(parseFloat(c.borderBottomLeftRadius))+'px', r: Math.round(parseFloat(c.borderTopLeftRadius))+'px', pl: c.paddingLeft, pr: c.paddingRight, pt: c.paddingTop,
        fs: c.fontSize, fw: c.fontWeight, color: c.color, ls: c.letterSpacing, ta: c.textAlign, b: c.borderTopWidth + ' ' + c.borderTopColor, sh: c.boxShadow === 'none' ? 'none' : c.boxShadow.slice(0, 40),
        w: e.offsetWidth || Math.round(r.width), h: e.offsetHeight || Math.round(r.height), sw: e.getAttribute?.('stroke-width') || '', cap: e.getAttribute?.('stroke-linecap') || '' };
    }).filter(Boolean);
  }
  return o;
};
const rows = []; // {state, size, type, ...}
await startServer(); await launch();
try {
  for (const [w, h] of SIZES) {
    const { page, ctx } = await phone({ width: w, height: h });
    await page.evaluate(() => { const day = n => new Date(Date.now() - n * 864e5).toISOString(); const hs = []; for (let i = 0; i < 30; i++) hs.push({ id: 'w' + i, name: 'W', date: day(i * 2), totalVolume: 22000, sets: 20, duration: '55:00', exercises: [{ id: 'bench', name: 'Bench', sets: [{ w: 100 + i, r: 8, done: true }] }] }); localStorage.setItem('jk_hist', JSON.stringify(hs)); });
    const grab = async (state, scope) => { const r = await page.evaluate(extract, { TYPES, scope }); for (const [t, arr] of Object.entries(r)) for (const x of arr) rows.push({ state, size: w, type: t, ...x }); };
    for (const tab of TABS) {
      await page.evaluate(id => { sp(id); scrollTo(0, 0); }, tab); await page.waitForTimeout(350);
      await grab('tab:' + tab, '.page.active');
      if (SHOTS) await page.screenshot({ path: `${OUT}/${w}-tab-${tab}.png` });
    }
    const ids = await page.evaluate(() => [...document.querySelectorAll('.mo[id]')].map(e => e.id));
    for (const id of ids) {
      await page.evaluate(i => { document.querySelectorAll('.mo.open').forEach(e => e.classList.remove('open')); const e = document.getElementById(i); e.classList.add('open'); }, id); await page.waitForTimeout(150);
      await grab('sheet:' + id, '#' + id);
      if (SHOTS) await page.screenshot({ path: `${OUT}/${w}-sheet-${id}.png` });
      await page.evaluate(i => document.getElementById(i).classList.remove('open'), id);
    }
    await ctx.close();
  }
} finally { await close(); stopServer(); }
fs.writeFileSync(`${OUT}/rows.json`, JSON.stringify(rows));
// Group per type: the signature is the tuple of the type's props. Dominant = most frequent (ties: first seen).
const report = {}; let total = 0;
for (const [t, { props }] of Object.entries(TYPES)) {
  const tr = rows.filter(r => r.type === t); const cnt = {};
  for (const r of tr) { const s = props.map(p => r[p]).join(' | '); (cnt[s] ||= { n: 0, ex: new Set() }).n++; cnt[s].ex.add(r.cls + '@' + r.state); }
  const sorted = Object.entries(cnt).sort((a, b) => b[1].n - a[1].n); const dom = sorted[0]?.[0];
  const dev = sorted.slice(1);
  const devN = dev.reduce((a, [, v]) => a + v.n, 0); total += devN;
  report[t] = { instances: tr.length, looks: sorted.length, standard: dom, props, deviations: devN, detail: dev.map(([s, v]) => ({ look: s, n: v.n, where: [...v.ex].slice(0, 6) })) };
}
fs.writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 1));
console.log('type'.padEnd(16), 'inst'.padStart(6), 'looks'.padStart(6), 'dev'.padStart(6));
for (const [t, r] of Object.entries(report)) console.log(t.padEnd(16), String(r.instances).padStart(6), String(r.looks).padStart(6), String(r.deviations).padStart(6), ' std=' + r.standard);
console.log('TOTAL deviations', total);
