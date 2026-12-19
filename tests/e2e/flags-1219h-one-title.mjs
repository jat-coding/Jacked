// Flag 12/19 f1797713186: "Make the title, My Routines, the button, instead of having an extra..." The Routines tab had two
// stacked titles (page title Routines with + New, then a MY ROUTINES heading inside the card). Now one title row:
// "My Routines" with the + New button beside it, and no heading inside the card.
// Run: PW=<playwright> node tests/e2e/flags-1219h-one-title.mjs [outDir]
import { startServer, stopServer, launch, close, phone, check, results } from './harness.mjs';
import fs from 'fs';
const OUT = process.argv[2] || '/tmp/flags-1219h'; fs.mkdirSync(OUT, { recursive: true });
await startServer(); await launch();
for (const width of [375, 393, 402, 420, 440]) {
  const { page, ctx, errors } = await phone({ width, height: 844, seed: {} });
  await page.waitForFunction(() => dbLoaded && byId('Barbell_Squat').muscle, null, { timeout: 30000 });
  await page.evaluate(() => { const pick = g => allDB.map(e => byId(e.id)).filter(e => muscleGroup(e.muscle) === g).slice(0, 3).map(e => e.id);
    localStorage.setItem('jk_routines', JSON.stringify(['chest','back'].map(g => ({ id: 'r' + g, name: g + ' day', desc: '', exercises: pick(g) }))));
    localStorage.setItem('jk_hideTrusted', 'true'); });
  await page.evaluate(() => { sp('routines'); renderRoutines(); }); await page.waitForTimeout(300);
  const r = await page.evaluate(() => { const pg = document.getElementById('page-routines'); const vis = el => !!el && el.offsetParent !== null;
    const ph = pg.querySelector('.ph'), pt = ph.querySelector('.pt'), bt = ph.querySelector('button'); const a = pt.getBoundingClientRect(), b = bt.getBoundingClientRect();
    const txt = [...pg.querySelectorAll('.blk-t,.pt')].filter(vis).map(e => e.textContent.trim()).filter(t => /routines/i.test(t));
    return { title: pt.textContent, btn: bt.textContent.trim(), sameRow: Math.abs((a.top + a.bottom) / 2 - (b.top + b.bottom) / 2) < 8 && b.right <= innerWidth,
      cardHead: vis(pg.querySelector('.mg-sec .blk-head')), routineTitles: txt, tiles: pg.querySelectorAll('#routinesList .mgt').length }; });
  check(`${width}: one title "My Routines" with + New on its row`, r.title === 'My Routines' && r.btn === '+ New' && r.sameRow, JSON.stringify(r));
  check(`${width}: no second routines heading`, !r.cardHead && r.routineTitles.length === 1, JSON.stringify(r.routineTitles));
  check(`${width}: groups still listed`, r.tiles >= 2, String(r.tiles));
  await page.evaluate(() => document.querySelector('#page-routines .ph button').click()); await page.waitForTimeout(250);
  const open = await page.evaluate(() => { const m = document.getElementById('crModal'); return !!m && m.classList.contains('open') && document.getElementById('crTitle').textContent === 'New Routine'; });
  check(`${width}: + New still opens the new routine editor`, open, String(open));
  await page.screenshot({ path: `${OUT}/new-${width}.png` });
  await page.evaluate(() => { document.querySelectorAll('.open').forEach(e => e.classList.remove('open')); sp('routines'); }); await page.waitForTimeout(150);
  await page.screenshot({ path: `${OUT}/rt-${width}.png` });
  check(`${width}: no page errors`, errors.length === 0, errors.join(' | '));
  await ctx.close();
}
await close(); stopServer();
const badR = results.filter(r => !r.ok);
console.log(badR.length ? 'FAILED ' + badR.length : 'ALL PASSED ' + results.length);
process.exit(badR.length ? 1 : 0);
