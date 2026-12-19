// Mr. Roni 12/19, plate calculator option B: small borderless stats strip pinned on the header's bottom line while
// scrolling; LB LIFTED + SETS DONE centred; icon-only plates button (no PLATES label) opens the calculator for the
// lift in progress; no big stats card; no calculator on the Suggested pill.
import { startServer, stopServer, launch, close, phone, check, wk, ex, results, STD_ID } from './harness.mjs';
const OUT = process.env.SHOTS || '/tmp';
await startServer(); await launch();
try {
  const B = STD_ID['Barbell Bench Press'];
  const routines = [{ id: 'r1', name: 'Quick Workout', exercises: [B, 'Incline_Dumbbell_Press', 'Barbell_Squat', 'Romanian_Deadlift', 'Wide-Grip_Lat_Pulldown'] }];
  for (const w of [375, 393, 402, 420, 440]) {
    const { page, ctx, errors } = await phone({ width: w, seed: { bw: 80, routines, hist: [wk('2026-12-10', [ex('Barbell Bench Press', [[185, 5]])])] } });
    await page.waitForTimeout(500);
    await page.evaluate(() => startRW('r1')); await page.waitForTimeout(800);
    const geo = () => page.evaluate(() => {
      const r = (s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom, h: b.height, c: (b.left + b.right) / 2 }; };
      const m = document.getElementById('wMini'), sp = [...m.querySelectorAll(':scope>span')].map(e => e.getBoundingClientRect());
      const cs = getComputedStyle(m);
      return { vw: innerWidth, ab: r('.ab'), mini: r('#wMini'), pc: r('#wMini .wm-pc'), first: r('#wSession .eb'), shown: m.classList.contains('show'),
        txt: m.textContent.trim(), pcTxt: (m.querySelector('.wm-pc') || {}).textContent || '', bl: cs.borderLeftWidth, rad: cs.borderTopLeftRadius,
        statsC: sp.length === 2 ? (sp[0].left + sp[1].right) / 2 : -1, bigCard: document.querySelectorAll('#wSession .wstats').length,
        prpc: document.querySelectorAll('#wSession .eb-prpc, #wSession .eb [onclick*="openPlate"]').length };
    });
    const g = await geo();
    check(`${w}: strip shown at top`, g.shown && Math.abs(g.mini.t - g.ab.b) <= 1.5, JSON.stringify([g.mini, g.ab.b]));
    check(`${w}: strip is small (<=28px)`, g.mini.h <= 28, String(g.mini.h));
    check(`${w}: borderless, no radius`, g.bl === '0px' && g.rad === '0px', g.bl + ' ' + g.rad);
    check(`${w}: LB LIFTED + SETS DONE centred`, /lifted/i.test(g.txt) && /sets done/i.test(g.txt) && Math.abs(g.statsC - g.vw / 2) <= 3, `${g.statsC} vs ${g.vw / 2}`);
    check(`${w}: plates button icon only, inside strip right`, g.pc && g.pcTxt.trim() === '' && g.pc.r <= g.vw && g.pc.l > g.vw * 0.75 && g.pc.t >= g.mini.t - 1 && g.pc.b <= g.mini.b + 1, JSON.stringify(g.pc));
    check(`${w}: no PLATES label`, !/plates/i.test(g.txt), g.txt);
    check(`${w}: no big stats card`, g.bigCard === 0);
    check(`${w}: no calculator on Suggested/PR line`, g.prpc === 0);
    check(`${w}: first card below the strip`, g.first && g.first.t >= g.mini.b, `${g.first && g.first.t} vs ${g.mini.b}`);
    await page.screenshot({ path: `${OUT}/strip-top-${w}.png` });
    await page.evaluate(() => { document.getElementById('jkRoot').scrollTop = 900; }); await page.waitForTimeout(400);
    const g2 = await geo();
    check(`${w}: strip still pinned after scroll`, g2.shown && Math.abs(g2.mini.t - g.mini.t) <= 1, `${g2.mini.t}`);
    await page.screenshot({ path: `${OUT}/strip-scrolled-${w}.png` });
    await page.locator('#wMini .wm-pc').click(); await page.waitForTimeout(400);
    const pc = await page.evaluate(() => ({ open: !!document.querySelector('#pcModal.open'), forT: document.getElementById('pcFor').textContent, side: pcSide.slice() }));
    check(`${w}: icon opens calculator for the lift in progress`, pc.open && /Bench Press.* · set 1 · 185 lb/.test(pc.forT) && pc.side.join() === "45,25", JSON.stringify(pc));
    await page.screenshot({ path: `${OUT}/strip-calc-${w}.png` });
    await page.evaluate(() => cm('pcModal')); await page.waitForTimeout(200);
    check(`${w}: no page errors`, errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
} finally { await close(); stopServer(); }
const bad = results.filter(r => !r.ok); for (const r of bad) console.log('FAIL', r.name, r.detail || '');
console.log(`${results.length - bad.length}/${results.length} passed`); process.exit(bad.length ? 1 : 0);
