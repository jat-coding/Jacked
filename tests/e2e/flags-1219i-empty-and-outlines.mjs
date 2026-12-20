// Flags 12/19:
//  f1797713649 "once he drills into a specific muscle group ... the Empty Workout button should not show again."
//    Empty Workout shows only on the first Start Workout sheet (the group grid); any drill-in hides it.
//  f1797713689 "Make Routines tile styling match the other tabs (no outlines)."
//    Routines tab card, group tiles and routine cards have no outline; Add group is solid since flag f1797756910 12/20.
// Run: PW=<playwright> node tests/e2e/flags-1219i-empty-and-outlines.mjs [outDir]
import { startServer, stopServer, launch, close, phone, check, results } from './harness.mjs';
import fs from 'fs';
const OUT = process.argv[2] || '/tmp/flags-1219i'; fs.mkdirSync(OUT, { recursive: true });
await startServer(); await launch();
for (const width of [375, 393, 402, 420, 440]) {
  const { page, ctx, errors } = await phone({ width, height: 844, seed: {} });
  await page.waitForFunction(() => dbLoaded && byId('Barbell_Squat').muscle, null, { timeout: 30000 });
  await page.evaluate(() => { const pick = g => allDB.map(e => byId(e.id)).filter(e => muscleGroup(e.muscle) === g).slice(0, 3).map(e => e.id);
    localStorage.setItem('jk_routines', JSON.stringify(['chest','shoulders','legs'].map(g => ({ id: 'r' + g, name: g + ' day', desc: '', exercises: pick(g) }))));
    localStorage.setItem('jk_hideTrusted', 'true'); });
  const vis = () => page.evaluate(() => ['qsEmpty', 'qsEmptySep'].map(id => { const e = document.getElementById(id); return !!e && e.offsetParent !== null; }));
  await page.evaluate(() => openQS()); await page.waitForTimeout(300);
  check(`${width}: first sheet shows Empty Workout`, (await vis()).every(Boolean));
  const gid = await page.evaluate(() => mgGroups().find(g => /shoulder/i.test(g.name))?.id || mgGroups()[0].id);
  await page.evaluate(id => mgOpen('qs', id), gid); await page.waitForTimeout(200);
  await page.screenshot({ path: `${OUT}/qs-group-${width}.png` });
  check(`${width}: inside a muscle group Empty Workout is gone`, (await vis()).every(v => !v));
  await page.locator('#qsModal button', { hasText: /^Edit$/ }).click(); await page.waitForTimeout(200);
  check(`${width}: Edit group still hides it`, (await vis()).every(v => !v));
  await page.locator('#qsModal button.mg-back').click(); await page.waitForTimeout(200);
  check(`${width}: back to the group still hides it`, (await vis()).every(v => !v));
  await page.locator('#qsModal button.mg-back').click(); await page.waitForTimeout(200);
  check(`${width}: back to Muscle groups shows it again`, (await vis()).every(Boolean));
  await page.evaluate(() => mgOpen('qs', 'all')); await page.waitForTimeout(150);
  check(`${width}: All routines hides it`, (await vis()).every(v => !v));
  await page.evaluate(() => { cm('qsModal'); openQS(); }); await page.waitForTimeout(300);
  check(`${width}: reopening the sheet shows it`, (await vis()).every(Boolean));
  await page.evaluate(() => { cm('qsModal'); sp('routines'); renderRoutines(); }); await page.waitForTimeout(300);
  const bw = el => { const s = getComputedStyle(el); return parseFloat(s.borderTopWidth) > 0 && s.borderTopColor !== 'rgba(0, 0, 0, 0)' && s.borderTopStyle !== 'none'; };
  const r = await page.evaluate((bws) => { const bw = eval(bws); const pg = document.getElementById('page-routines');
    return { card: bw(pg.querySelector('.mg-sec')), tiles: [...pg.querySelectorAll('.mgt:not(.add)')].map(bw), add: getComputedStyle(pg.querySelector('.mgt.add')).borderTopStyle,
      n: pg.querySelectorAll('.mgt:not(.add)').length }; }, bw.toString());
  await page.screenshot({ path: `${OUT}/rt-${width}.png` });
  check(`${width}: My Routines card has no outline`, !r.card, JSON.stringify(r));
  check(`${width}: group tiles have no outline`, r.n >= 3 && r.tiles.every(v => !v), JSON.stringify(r));
  check(`${width}: Add group is solid, no dashed edge (flag f1797756910 12/20)`, r.add !== 'dashed', r.add);
  await page.evaluate(id => mgOpen('rt', id), gid); await page.waitForTimeout(200);
  const c = await page.evaluate((bws) => { const bw = eval(bws); return [...document.querySelectorAll('#routinesList .rc.mgc')].map(bw); }, bw.toString());
  await page.screenshot({ path: `${OUT}/rt-group-${width}.png` });
  check(`${width}: routine cards inside a group have an outline (flag f1797722812 supersedes)`, c.length >= 1 && c.every(v => v), JSON.stringify(c));
  check(`${width}: no page errors`, errors.length === 0, errors.join(' | '));
  await ctx.close();
}
await close(); stopServer();
const bad = results.filter(r => !r.ok);
console.log(bad.length ? 'FAILED ' + bad.length : 'ALL PASSED ' + results.length);
process.exit(bad.length ? 1 : 0);
