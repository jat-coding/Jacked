// Mr. Roni flag f1797729760 part 1 (12/19): "When swiping the active workout down, treat the background exactly like the
// exercise information sheet: the background screen is darkly shaded while the sheet is up and fades back to unshaded as
// the sheet is swiped away, fully unshaded when it is gone (shade follows the drag)."
// Real CDP touch drags at 5 widths, both ways he opens the app. Mid-drag: the shade sits OVER the tab underneath and the
// tab bar (topmost thing in the gap), its darkness drops with every finger step, matches the info sheet's formula
// (.82 alpha, 8px blur at full), the sheet still moves as one piece. Release: shade reaches zero and is removed.
import { startServer, stopServer, launch, close, phone, check, wk, ex, results, STD_ID } from './harness.mjs';
const OUT = process.env.SHOTS || '/tmp';
const MODES = (process.env.AW_MODES || 'standalone,tab').split(',');
await startServer(); await launch();
try {
  const B = STD_ID['Barbell Bench Press'];
  const routines = [{ id: 'r1', name: 'Legs', exercises: [B, 'Incline_Dumbbell_Press', 'Barbell_Squat'] }];
  for (const mode of MODES) for (const w of [375, 393, 402, 420, 440]) {
    const T = `${mode} ${w}`;
    const { page, ctx, errors } = await phone({ width: w, seed: { bw: 80, routines, hist: [wk('2026-12-10', [ex('Barbell Bench Press', [[185, 5]])])] } });
    if (mode === 'standalone') {
      await ctx.addInitScript(() => Object.defineProperty(navigator, 'standalone', { get: () => true, configurable: true }));
      await page.reload(); await page.waitForFunction(() => document.querySelector('nav') && document.querySelector('nav').style.display === 'flex');
    }
    const cdp = await ctx.newCDPSession(page);
    const H = await page.evaluate(() => innerHeight);
    const tStart = (x, y) => cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    const tMove = (x, y) => cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] });
    const tEnd = () => cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(400);
    await page.evaluate(() => startRW('r1')); await page.waitForTimeout(800);
    const shade = (gapY) => page.evaluate(y => {
      const sh = document.getElementById('awShade'); if (!sh) return null;
      const cs = getComputedStyle(sh), a = +((cs.backgroundColor.match(/rgba?\(([^)]+)\)/) || [, '0,0,0,0'])[1].split(',')[3] ?? 1) * +cs.opacity;   // effective darkness
      sh.style.pointerEvents = 'auto'; const top = document.elementFromPoint(innerWidth / 2, y); const nav = document.querySelector('body>nav').getBoundingClientRect();
      const topNav = document.elementFromPoint(innerWidth / 2, nav.top + nav.height / 2); sh.style.pointerEvents = 'none';
      const ab = document.querySelector('#page-active .ab').getBoundingClientRect().top, ws = document.getElementById('wSession').getBoundingClientRect().top;
      return { a, blur: cs.backdropFilter || cs.webkitBackdropFilter, overTab: top === sh, overNav: topNav === sh || !!(topNav && topNav.closest('#page-active')), ab, ws };
    }, gapY);
    // A. long header drag: shade sampled at every step
    await tStart(w / 2, 40); let prev = 1, ok = true, steps = [], piece = true, ws0 = null;
    for (let i = 1; i <= 14; i++) {
      const y = 40 + i * 40; await tMove(w / 2, y); await page.waitForTimeout(16);
      const s = await shade(Math.max(4, (y - 40) / 2)); const dy = y - 40, want = .82 * (1 - dy / H);
      if (!s) { ok = false; steps.push('none'); break; }
      if (ws0 === null) ws0 = s.ws - s.ab;
      if (Math.abs((s.ws - s.ab) - ws0) > 1) piece = false;
      steps.push(`${dy}:${s.a.toFixed(3)}`);
      if (!(s.a < prev) || Math.abs(s.a - want) > .01 || !s.overTab) ok = false;
      if (i === 3) check(`${T}: mid-drag the shade covers the tab underneath and the tab bar, blurred`, s.overTab && s.overNav && /blur/.test(s.blur), JSON.stringify(s));
      if (i === 3 || i === 9) await page.screenshot({ path: `${OUT}/awshade-${mode}-${w}-d${dy}.png` });
      prev = s.a;
    }
    check(`${T}: shade drops with every finger step, same formula as the info sheet`, ok, steps.join(' '));
    check(`${T}: header and list stay together while shaded (no tearing)`, piece, String(ws0));
    await tEnd(); await page.waitForTimeout(150);
    const mid = await shade(10);
    check(`${T}: while sliding off the shade fades toward zero`, !mid || mid.a < .3, JSON.stringify(mid));
    await page.waitForTimeout(400);
    let gone = await page.evaluate(() => ({ sh: !!document.getElementById('awShade'), onAw: document.getElementById('page-active').classList.contains('active'), home: document.getElementById('page-home').classList.contains('active') }));
    check(`${T}: sheet gone = no shade at all, tab fully clear`, !gone.sh && !gone.onAw && gone.home, JSON.stringify(gone));
    await page.screenshot({ path: `${OUT}/awshade-${mode}-${w}-gone.png` });
    // B. short pull snaps back: shade returns to full, then leaves with the lift
    await page.locator('#resumeBar').click(); await page.waitForTimeout(400);
    await tStart(w / 2, 40); for (let i = 1; i <= 6; i++) { await tMove(w / 2, 40 + i * 10); await page.waitForTimeout(20); }
    const sp = await shade(20); await tEnd(); await page.waitForTimeout(100);
    const back = await shade(5); await page.waitForTimeout(350);
    gone = await page.evaluate(() => ({ sh: !!document.getElementById('awShade'), onAw: document.getElementById('page-active').classList.contains('active') }));
    check(`${T}: short pull: shade lighter mid-pull, back to dark on snap, removed once settled`, sp && sp.a < .82 && sp.a > .7 && (!back || back.a >= sp.a) && !gone.sh && gone.onAw, JSON.stringify({ sp, back, gone }));
    // C. grabber tap: fades out too, nothing left
    const gb = await page.evaluate(() => { const r = document.querySelector('.aw-grab').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    await page.touchscreen.tap(gb.x, gb.y); await page.waitForTimeout(500);
    gone = await page.evaluate(() => ({ sh: !!document.getElementById('awShade'), onAw: document.getElementById('page-active').classList.contains('active') }));
    check(`${T}: grabber tap leaves no shade`, !gone.sh && !gone.onAw, JSON.stringify(gone));
    check(`${T}: no page errors`, errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
} finally { await close(); stopServer(); }
const bad = results.filter(r => !r.ok); for (const r of bad) console.log('FAIL', r.name, r.detail || '');
console.log(`${results.length - bad.length}/${results.length} passed`); process.exit(bad.length ? 1 : 0);
