// Mr. Roni flags 12/18: plate calculator sits in the LB LIFTED / SETS DONE card (not on the PR line);
// active workout header matches the iPhone app: X left, name centred with the small timer under it, Finish right.
import { startServer, stopServer, launch, close, phone, check, wk, ex, results, STD_ID } from './harness.mjs';
const OUT = process.env.SHOTS || '/tmp';
await startServer(); await launch();
try {
  const B = STD_ID['Barbell Bench Press'];
  const routines = [{ id: 'r1', name: 'Quick Workout', exercises: [B, 'Incline_Dumbbell_Press'] }];
  for (const w of [375, 393, 402, 420, 440]) {
    const { page, ctx, errors } = await phone({ width: w, seed: { bw: 80, routines, hist: [wk('2026-12-10', [ex('Barbell Bench Press', [[185, 5]])])] } });
    await page.waitForTimeout(500);
    await page.evaluate(() => startRW('r1')); await page.waitForTimeout(800);
    const g = await page.evaluate(() => {
      const r = (s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom, c: (b.left + b.right) / 2 }; };
      return { vw: innerWidth, x: r('#page-active .aw-x'), nm: r('#awName'), tm: r('#awTimer'), fin: r('#finBtn'), pc: r('#wSession .wstats .wstats-pc'),
        nmFs: getComputedStyle(document.getElementById('awName')).fontSize, tmFs: getComputedStyle(document.getElementById('awTimer')).fontSize,
        prpc: document.querySelectorAll('#wSession .eb-prpc').length, cancelTxt: [...document.querySelectorAll('#page-active .ab button')].map(b => b.textContent.trim()).join('|') };
    });
    check(`${w}: X on the left`, g.x && g.x.l < 30, JSON.stringify(g.x));
    check(`${w}: Finish on the right`, g.fin && g.vw - g.fin.r < 30, JSON.stringify(g.fin));
    check(`${w}: name centred`, Math.abs(g.nm.c - g.vw / 2) <= 2, `${g.nm.c} vs ${g.vw / 2}`);
    check(`${w}: timer centred under name`, Math.abs(g.tm.c - g.vw / 2) <= 2 && g.tm.t >= g.nm.b - 2, `${g.tm.c}`);
    check(`${w}: name 24px, timer 16px`, g.nmFs === '24px' && g.tmFs === '16px', g.nmFs + ' ' + g.tmFs);
    check(`${w}: calculator inside stats card`, !!g.pc);
    check(`${w}: PR line no longer a calculator button`, g.prpc === 0);
    await page.locator('#wSession .wstats .wstats-pc').click(); await page.waitForTimeout(400);
    check(`${w}: card calculator opens plate calculator`, await page.locator('#pcModal.open').count() === 1);
    await page.evaluate(() => cm('pcModal')); await page.waitForTimeout(300);
    await page.screenshot({ path: `${OUT}/pwa-aw-${w}.png` });
    check(`${w}: no page errors`, errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
} finally { await close(); stopServer(); }
const bad = results.filter(r => !r.ok); console.log(`${results.length - bad.length}/${results.length} passed`); process.exit(bad.length ? 1 : 0);
