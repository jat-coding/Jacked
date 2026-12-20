// Inventory of repeated components across every tab: groups computed styles per component type, counts distinct looks.
import { startServer, stopServer, launch, close, phone } from './harness.mjs';
import fs from 'fs';
const TABS = ['home', 'routines', 'exercises', 'metrics', 'leaderboard'];
const CAT = {
  button: 'button.btn,.btn,.lbtn,.pbtn,.sbtn,button.cta',
  chip: '.chip,.lbtn,.fchip,.mchip,.tag-chip',
  sectionHeading: '.sec-t,.sh,.stitle,.sec>h2,.sec>h3,.sec-h,.sect-t,h2,h3',
  input: 'input[type=text],input[type=number],input[type=search],input:not([type]),select,textarea',
  banner: '.banner,.notice,.note-box,.bn',
};
await startServer(); await launch();
const out = {};
try {
  const { page, ctx } = await phone({ width: 375, height: 667 });
  await page.evaluate(() => { const day = n => new Date(Date.now() - n * 864e5).toISOString(); const h = []; for (let i = 0; i < 30; i++) h.push({ id: 'w' + i, name: 'W', date: day(i * 2), totalVolume: 22000, sets: 20, duration: '55:00', exercises: [{ id: 'bench', name: 'Bench', sets: [{ w: 100 + i, r: 8, done: true }] }] }); localStorage.setItem('jk_hist', JSON.stringify(h)); });
  for (const tab of TABS) {
    await page.evaluate(id => { sp(id); scrollTo(0, 0); }, tab); await page.waitForTimeout(400);
    const r = await page.evaluate(cat => { const o = {}; for (const [k, sel] of Object.entries(cat)) o[k] = [...document.querySelectorAll(`.page.active :is(${sel})`)].filter(e => e.offsetParent).map(e => { const c = getComputedStyle(e); return { cls: (e.className || e.tagName).toString().split(' ')[0], r: c.borderTopLeftRadius, p: c.paddingTop + ' ' + c.paddingLeft, fs: c.fontSize, fw: c.fontWeight, b: c.borderTopWidth, ff: c.fontFamily.split(',')[0], h: Math.round(e.getBoundingClientRect().height) }; }); return o; }, CAT);
    out[tab] = r;
  }
  await ctx.close();
} finally { await close(); stopServer(); }
fs.writeFileSync('/tmp/cons/inv.json', JSON.stringify(out));
const agg = {};
for (const [tab, cats] of Object.entries(out)) for (const [k, arr] of Object.entries(cats)) for (const x of arr) { const sig = `${x.cls} r${x.r} p${x.p} fs${x.fs} fw${x.fw} b${x.b} h${x.h}`; ((agg[k] ||= {})[sig] ||= new Set()).add(tab); }
for (const [k, m] of Object.entries(agg)) { console.log('## ' + k); for (const [s, t] of Object.entries(m)) console.log('  ', s, '[' + [...t].join(',') + ']'); }
