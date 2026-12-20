// Flag f1797756910 12/20: the Add group tile on My Routines is a solid tile like Chest/Shoulders/Biceps/Legs
// (same fill, padding, corner, no dashed edge, same height), on the Routines page and in the Start Workout sheet.
// Run: PW=<playwright> node tests/e2e/flags-1220-addgroup-solid.mjs [outDir]
import { startServer, stopServer, launch, close, phone, check, results } from './harness.mjs';
const OUT = process.argv[2] || '/tmp';
const SIZES = [['375', 375, 667], ['393', 393, 852], ['402', 402, 874], ['420', 420, 912], ['440', 440, 956]];
await startServer(); await launch();
try {
  for (const [tag, w, h] of SIZES) {
    const X = (id, name, muscle) => ({ id, name, muscle, equip: 'Barbell', tracking: 'weight_reps' });
    const cex = [X('t_bench', 'Bench Press', 'chest'), X('t_squat', 'Squat', 'quadriceps'), X('t_ohp', 'Overhead Press', 'shoulders'), X('t_curl', 'Barbell Curl', 'biceps')];
    const { page, ctx, errors } = await phone({ width: w, height: h, seed: { cex } });
    await page.evaluate(() => {
      const R = (id, name, ex) => ({ id, name, desc: '', exercises: ex, updatedAt: 1 });
      localStorage.setItem('jk_routines', JSON.stringify([R('r1', 'Chest', ['t_bench']), R('r2', 'Shoulders', ['t_ohp']), R('r3', 'Biceps', ['t_curl']), R('r4', 'Legs', ['t_squat'])]));
      localStorage.removeItem('jk_mgroups'); localStorage.setItem('jk_hideTrusted', 'true');
      sp('routines'); renderRoutines();
    });
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${OUT}/addgroup-${tag}.png` });
    for (const [where, sel] of [['page', '#routinesList'], ['sheet', '#qsRoutines']]) {
      if (where === 'sheet') { await page.evaluate(() => openQS()); await page.waitForTimeout(400); if (tag === '440') await page.screenshot({ path: `${OUT}/addgroup-sheet-${tag}.png` }); }
      const r = await page.evaluate((sel) => {
        const L = document.querySelector(sel); const st = e => { const c = getComputedStyle(e), b = e.getBoundingClientRect();
          return { bg: c.backgroundColor, bs: c.borderTopStyle, bw: c.borderTopWidth, rad: c.borderTopLeftRadius, pad: c.paddingTop + ' ' + c.paddingLeft, h: Math.round(b.height), w: Math.round(b.width) }; };
        const add = L.querySelector('.mgt.add'), ref = L.querySelector('.mgt:not(.add):not(.all)');
        return { add: add && st(add), ref: ref && st(ref) };
      }, sel);
      const a = r.add, f = r.ref;
      check(`${tag} ${where}: Add group same fill as group tile`, a && f && a.bg === f.bg && a.bg !== 'rgba(0, 0, 0, 0)', JSON.stringify(r));
      check(`${tag} ${where}: Add group has no dashed edge`, a && a.bs !== 'dashed' && (a.bw === '0px' || a.bs === 'none'), a && a.bs + ' ' + a.bw);
      check(`${tag} ${where}: Add group same corner, padding, width, height`, a && a.rad === f.rad && a.pad === f.pad && a.w === f.w && Math.abs(a.h - f.h) <= 1, JSON.stringify(r));
    }
    check(`${tag}: no page errors`, errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
} finally { await close(); stopServer(); }
const bad = results.filter(r => !r.ok).length; console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0);
