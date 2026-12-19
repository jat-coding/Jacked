// Flag f1797717929 (12/19): Chest 2 routine chips showed raw ids (cex1792882781190, cex1797474180500) for custom
// exercises missing from the library. Routines tab must show the logged name instead.
// Run: PW=<playwright> node tests/e2e/flags-1219i-missing-cex-name.mjs [outDir]
import { startServer, stopServer, launch, close, phone, check, results } from './harness.mjs';
import fs from 'fs';
const OUT = process.argv[2] || '/tmp/flags-1219i'; fs.mkdirSync(OUT, { recursive: true });
await startServer(); await launch();
for (const width of [375, 393, 402, 420, 440]) {
  const { page, ctx, errors } = await phone({ width, height: 844, seed: {} });
  await page.waitForFunction(() => dbLoaded && byId('Barbell_Squat').muscle, null, { timeout: 30000 });
  await page.evaluate(() => {
    localStorage.setItem('jk_cex', '[]');
    localStorage.setItem('jk_hist', JSON.stringify([{ id: 'w1', name: 'Chest', date: '2026-12-17T15:00:00Z', exercises: [
      { exId: 'cex1792882781190', name: 'Chest Fly (machine)', sets: [{ w: 100, r: 10, done: true }] },
      { exId: 'cex1797474180500', name: 'Hammer Press', sets: [{ w: 90, r: 8, done: true }] }] }]));
    localStorage.setItem('jk_routines', JSON.stringify([{ id: 'rc2', name: 'Chest 2', desc: 'Saved from Aug 20, 2026',
      exercises: ['cex1792882781190', 'Incline_Dumbbell_Press', 'cex1797474180500'] }]));
  });
  await page.evaluate(() => { sp('routines'); renderRoutines(); }); await page.waitForTimeout(300);
  // open whichever group/routine view lists the chips; read all visible text of the routines page
  await page.evaluate(() => { const el = [...document.querySelectorAll('#page-routines *')].find(x => x.children.length === 0 && /Chest 2|chest/i.test(x.textContent || '') && x.closest('.mgt')); if (el) el.closest('.mgt').click(); });
  await page.waitForTimeout(400);
  const txt = await page.evaluate(() => document.body.innerText);
  check(`${width}: no raw cex id shown`, !/cex\d{6,}/.test(txt));
  check(`${width}: Chest 2 shows both names`, txt.includes('Chest Fly (machine)') && txt.includes('Hammer Press'), txt.slice(0, 300));
  await page.screenshot({ path: `${OUT}/chest2-${width}.png`, fullPage: false });
  check(`${width}: no page errors`, !errors.length, errors.join(' | '));
  await ctx.close();
}
await close(); stopServer();
const badR = results.filter(r => !r.ok);
console.log(badR.length ? 'FAILED ' + badR.length : 'ALL PASSED ' + results.length);
process.exit(badR.length ? 1 : 0);
