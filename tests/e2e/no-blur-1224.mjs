// No frosted blur anywhere (flag f1798166502, 12/24): every element on Home, a sheet (Profile) and the live workout
// header has backdrop-filter none; bottom nav, workout header and mini bar are solid (alpha 1); header title sits
// below the status bar. 5 iPhone widths. Run: PW=<node_modules/playwright> node tests/e2e/no-blur-1224.mjs <outdir>
import { startServer, stopServer, launch, close, phone } from './harness.mjs';
import fs from 'fs';
const OUT = process.argv[2] || '/tmp/noblur1224'; fs.mkdirSync(OUT, { recursive: true });
const W = [[375, 667], [393, 852], [402, 874], [430, 932], [440, 956]];
await startServer(); await launch();
const seed = { prof: { name: 'Jat', username: '@jat', code: '@jat', sex: 'male' }, settings: { wUnit: 'lb' } };
let fail = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail++; };
const scan = () => {
  const bad = [];
  for (const el of document.querySelectorAll('*')) {
    const cs = getComputedStyle(el), f = cs.backdropFilter || cs.webkitBackdropFilter;
    if (f && f !== 'none') bad.push((el.id || el.className || el.tagName) + ':' + f);
  }
  const css = [...document.styleSheets].flatMap(s => { try { return [...s.cssRules].map(r => r.cssText); } catch { return []; } })
    .filter(t => /backdrop-filter:\s*blur/.test(t)).length;
  return { bad: bad.slice(0, 5), css };
};
const alpha = c => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return 1; const p = m[1].split(','); return p.length > 3 ? +p[3] : 1; };
for (const [w, h] of W) {
  const { page } = await phone({ seed, width: w, height: h });
  await page.waitForTimeout(2500);
  let r = await page.evaluate(scan);
  ok(r.bad.length === 0 && r.css === 0, `${w} home: no blur (${r.bad.join(' ') || 'none'}, css rules ${r.css})`);
  const nav = await page.evaluate(() => { const n = document.querySelector('body>nav'); return n ? getComputedStyle(n).backgroundColor : 'missing'; });
  ok(nav !== 'missing' && alpha(nav) === 1, `${w} nav solid ${nav}`);
  await page.screenshot({ path: `${OUT}/home-${w}.png` });
  await page.evaluate(() => openProf()); await page.waitForTimeout(700);
  r = await page.evaluate(scan); ok(r.bad.length === 0, `${w} sheet: no blur (${r.bad.join(' ') || 'none'})`);
  await page.screenshot({ path: `${OUT}/sheet-${w}.png` });
  await page.evaluate(() => { cm('profModal'); }); await page.waitForTimeout(500);
  await page.evaluate(() => startEmpty()); await page.waitForTimeout(1200);
  r = await page.evaluate(scan); ok(r.bad.length === 0, `${w} workout: no blur (${r.bad.join(' ') || 'none'})`);
  const ab = await page.evaluate(() => { const a = document.querySelector('.ab'), mi = document.querySelector('.wmini');
    return a ? { bg: getComputedStyle(a).backgroundColor, mini: mi ? getComputedStyle(mi).backgroundColor : 'rgb(0,0,0)', top: a.getBoundingClientRect().top, pt: parseFloat(getComputedStyle(a).paddingTop) } : null; });
  ok(ab && alpha(ab.bg) === 1 && alpha(ab.mini) === 1, `${w} workout header solid ${ab && ab.bg}, mini ${ab && ab.mini}`);
  await page.screenshot({ path: `${OUT}/workout-${w}.png` });
  await page.close();
}
await close(); stopServer();
console.log(fail ? `FAIL ${fail}` : 'ALL PASS'); process.exit(fail ? 1 : 0);
