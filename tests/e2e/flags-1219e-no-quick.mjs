// Flag 12/19 (Routines / Start Workout, every muscle group): "Remove these quick workouts for each muscle group, they
// shouldn't have pre-set quick workouts." With logged lifts in every group, no group shows a Quick <group> Workout card.
// Run: PW=<playwright> node tests/e2e/flags-1219e-no-quick.mjs [outDir]
import { startServer, stopServer, launch, close, phone, check, results } from './harness.mjs';
import fs from 'fs';
const OUT = process.argv[2] || '/tmp/flags-1219e'; fs.mkdirSync(OUT, { recursive: true });
await startServer(); await launch();
for (const width of [375, 393, 402, 420, 440]) {
  const { page, ctx, errors } = await phone({ width, height: 844, seed: {} });
  await page.waitForFunction(() => dbLoaded && byId('Barbell_Squat').muscle, null, { timeout: 30000 });
  const by = await page.evaluate(() => { const o = {}; ['chest','back','shoulders','biceps','triceps','legs','glutes','core'].forEach(g => {
    o[g] = allDB.map(e => byId(e.id)).filter(e => muscleGroup(e.muscle) === g && !/stretch/i.test(e.name)).slice(0, 5).map(e => e.id); }); return o; });
  const day = n => new Date(Date.now() - n * 864e5).toISOString();
  const set = { w: 100, r: 8, done: true };
  const groups = Object.keys(by).filter(g => by[g].length);
  const routines = groups.map(g => ({ id: 'r' + g, name: g + ' routine', desc: '', exercises: by[g].slice(0, 4) }));
  const hist = groups.flatMap((g, k) => by[g].map((id, i) => ({ id: 'h' + g + i, date: day(k * 6 + i + 1), name: g, exercises: [{ exId: id, name: 'x', sets: [set] }] })));
  await page.evaluate(({ routines, hist }) => { localStorage.setItem('jk_routines', JSON.stringify(routines)); localStorage.setItem('jk_hist', JSON.stringify(hist)); }, { routines, hist });
  await page.evaluate(() => openQS()); await page.waitForTimeout(300);
  const ids = await page.evaluate(() => [...document.querySelectorAll('#qsModal .mgt')].map(b => (b.getAttribute('onclick') || '').match(/mgOpen\('qs','([^']+)'\)/)).filter(Boolean).map(m => m[1]).filter(x => x !== 'all' && x !== 'pick'));
  check(`${width}: group tiles present`, ids.length >= 5, JSON.stringify(ids));
  for (const id of ids) {
    await page.evaluate(id => mgOpen('qs', id), id); await page.waitForTimeout(150);
    const r = await page.evaluate(() => { const md = document.querySelector('#qsModal .md'); return { quick: /Quick .* Workout|most-logged/.test(md.innerText), mgq: md.querySelectorAll('.mgq').length, n: md.querySelectorAll('.rc .rn').length }; });
    check(`${width}: ${id} has no Quick workout card`, !r.quick && r.mgq === 0 && r.n >= 1, JSON.stringify(r));
    if (id === 'legs') await page.screenshot({ path: `${OUT}/legs-${width}.png` });
    await page.evaluate(() => mgOpen('qs', null)); await page.waitForTimeout(100);
  }
  check(`${width}: no page errors`, errors.length === 0, errors.join(' | '));
  await ctx.close();
}
await close(); stopServer();
const bad = results.filter(r => !r.ok);
console.log(bad.length ? 'FAILED ' + bad.length : 'ALL PASSED ' + results.length);
process.exit(bad.length ? 1 : 0);
