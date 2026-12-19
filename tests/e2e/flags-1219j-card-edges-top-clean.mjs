// Flags 12/19:
//  f1797722812 "Have outlines for all each routine, it's hard to distinguish where one routine ends and the next one begins, have an outline."
//    Every routine card (Routines tab group / All routines, Start Workout sheet) has a visible 1px edge; group tiles stay outline-free.
//  f1797722769 blurry band at the top of every screen: an opaque fixed strip sits on the top edge of every tab and sheet
//    (iOS 26 then draws a hard edge instead of the soft blur); it must not cover or shift anything.
// Run: PW=<playwright> node tests/e2e/flags-1219j-card-edges-top-clean.mjs [outDir]
import { startServer, stopServer, launch, close, phone, check, results } from './harness.mjs';
import fs from 'fs';
const OUT = process.argv[2] || '/tmp/flags-1219j'; fs.mkdirSync(OUT, { recursive: true });
await startServer(); await launch();
for (const width of [375, 393, 402, 420, 440]) {
  const { page, ctx, errors } = await phone({ width, height: 844, seed: {} });
  await page.waitForFunction(() => dbLoaded && byId('Barbell_Squat').muscle, null, { timeout: 30000 });
  await page.evaluate(() => { const ch = allDB.map(e => byId(e.id)).filter(e => muscleGroup(e.muscle) === 'chest');
    localStorage.setItem('jk_routines', JSON.stringify([1,2,3].map(n => ({ id: 'rc' + n, name: 'Chest ' + n, desc: 'Saved from Aug ' + n, exercises: ch.slice(n, n + 5).map(e => e.id) }))));
    localStorage.setItem('jk_hideTrusted', 'true'); sp('routines'); renderRoutines(); });
  await page.waitForTimeout(300);
  const edge = () => page.evaluate(() => { const e = document.getElementById('jkTopEdge'); if (!e) return null; const s = getComputedStyle(e), r = e.getBoundingClientRect();
    return { pos: s.position, top: r.top, w: r.width, h: r.height, bg: s.backgroundColor, pe: s.pointerEvents, z: +s.zIndex }; });
  const okEdge = e => e && e.pos === 'fixed' && e.top === 0 && e.w === innerW && e.h >= 1 && e.bg === 'rgb(0, 0, 0)' && e.pe === 'none';
  let innerW = await page.evaluate(() => innerWidth);
  for (const tab of ['routines', 'library', 'home', 'metrics', 'friends']) {
    await page.evaluate(t => sp(t), tab); await page.waitForTimeout(150);
    const e = await edge(); check(`${width}: ${tab} has the solid top edge strip`, okEdge(e), JSON.stringify(e));
  }
  await page.evaluate(() => sp('routines')); await page.waitForTimeout(150);
  const tilesOut = await page.evaluate(() => [...document.querySelectorAll('#page-routines .mgt:not(.add)')].map(el => getComputedStyle(el).borderTopColor));
  check(`${width}: group tiles still have no outline`, tilesOut.length >= 1 && tilesOut.every(c => c === 'rgba(0, 0, 0, 0)'), JSON.stringify(tilesOut));
  await page.evaluate(() => mgOpen('rt', 'chest')); await page.waitForTimeout(200);
  const cards = () => page.evaluate(sel => [...document.querySelectorAll(sel)].map(el => { const s = getComputedStyle(el); return { w: s.borderTopWidth, c: s.borderTopColor, l: s.borderLeftColor, b: s.borderBottomColor }; }), '#routinesList .rc.mgc');
  const cs = await cards();
  await page.screenshot({ path: `${OUT}/rt-chest-${width}.png` });
  check(`${width}: 3 chest routine cards each have a visible outline`, cs.length === 3 && cs.every(c => c.w === '1px' && c.c === 'rgb(74, 74, 88)' && c.l === c.c && c.b === c.c), JSON.stringify(cs));
  await page.evaluate(() => openQS()); await page.waitForTimeout(300);
  await page.evaluate(() => mgOpen('qs', 'chest')); await page.waitForTimeout(200);
  const qs = await page.evaluate(() => [...document.querySelectorAll('#qsModal .rc.mgc')].map(el => getComputedStyle(el).borderTopColor));
  await page.screenshot({ path: `${OUT}/qs-chest-${width}.png` });
  check(`${width}: Start Workout sheet cards match (outlined)`, qs.length === 3 && qs.every(c => c === 'rgb(74, 74, 88)'), JSON.stringify(qs));
  const e2 = await edge(); check(`${width}: sheet open, top strip still on top edge`, okEdge(e2) && e2.z >= 2147483000, JSON.stringify(e2));
  await page.evaluate(() => cm('qsModal')); await page.waitForTimeout(200);
  // Active workout header: the strip must not hide or move the X / title / Finish row.
  await page.evaluate(() => startRW('rc1')); await page.waitForTimeout(500);
  const ab = await page.evaluate(() => { const a = document.querySelector('.ab'); if (!a || a.offsetParent === null && getComputedStyle(a).display === 'none') return null; const r = a.getBoundingClientRect(); return { top: r.top, h: r.height }; });
  await page.screenshot({ path: `${OUT}/workout-${width}.png`, clip: { x: 0, y: 0, width, height: 160 } });
  check(`${width}: workout header still at the top, full height`, ab && ab.top === 0 && ab.h >= 50, JSON.stringify(ab));
  check(`${width}: no page errors`, errors.length === 0, errors.join(' | '));
  await ctx.close();
}
await close(); stopServer();
const bad = results.filter(r => !r.ok);
console.log(bad.length ? 'FAILED ' + bad.length : 'ALL PASSED ' + results.length);
process.exit(bad.length ? 1 : 0);
