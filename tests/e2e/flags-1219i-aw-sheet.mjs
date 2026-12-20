// Mr. Roni 12/19: the active workout behaves as a sheet. It scrolls as content; a swipe down (from the header, or
// from the list once at its top) slides it away to the tabs with the workout still running; Return to workout brings it
// back. Also: the stats strip's big numbers sit on the same baseline as their labels.
// Tightened 12/19 after his screen recording: the first version passed 55/55 while the real drag tore the screen in two
// (header + strip slid down, the exercise cards stayed put). It only looked at end states and the header's transform.
// Now every drag is a real CDP touch with intermediate moves, and MID-DRAG every moving piece (header, stats strip,
// first card, a lower card, the list) must have moved by the SAME offset, with the previous tab showing above the sheet.
// Runs both ways he can open the app: home-screen app (standalone, #jkRoot scrolls) and a browser tab (jk-doc).
import { startServer, stopServer, launch, close, phone, check, wk, ex, results, STD_ID } from './harness.mjs';
const OUT = process.env.SHOTS || '/tmp';
const MODES = (process.env.AW_MODES || 'standalone,tab').split(',');
await startServer(); await launch();
try {
  const B = STD_ID['Barbell Bench Press'];
  const routines = [{ id: 'r1', name: 'Legs', exercises: [B, 'Incline_Dumbbell_Press', 'Barbell_Squat', 'Romanian_Deadlift', 'Wide-Grip_Lat_Pulldown'] }];
  for (const mode of MODES) for (const w of [375, 393, 402, 420, 440]) {
    const T = `${mode} ${w}`;
    const { page, ctx, errors } = await phone({ width: w, seed: { bw: 80, routines, hist: [wk('2026-12-10', [ex('Barbell Bench Press', [[185, 5]])])] } });
    if (mode === 'standalone') {
      await ctx.addInitScript(() => Object.defineProperty(navigator, 'standalone', { get: () => true, configurable: true }));
      await page.reload(); await page.waitForFunction(() => document.querySelector('nav') && document.querySelector('nav').style.display === 'flex');
    }
    const isDoc = await page.evaluate(() => document.documentElement.classList.contains('jk-doc'));
    check(`${T}: runs in the intended scroll mode`, isDoc === (mode === 'tab'), String(isDoc));
    const cdp = await ctx.newCDPSession(page);
    const H = await page.evaluate(() => innerHeight);
    const tStart = (x, y) => cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    const tMove = (x, y) => cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] });
    const tEnd = () => cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    // walk the finger from y0 to y1 in steps (ms apart), no release
    const walk = async (x, y0, y1, steps, ms) => { for (let i = 1; i <= steps; i++) { await tMove(x, y0 + (y1 - y0) * i / steps); await page.waitForTimeout(ms); } };
    const drag = async (x, y0, y1, steps = 12, ms = 20, settle = 450) => { await tStart(x, y0); await walk(x, y0, y1, steps, ms); await tEnd(); await page.waitForTimeout(settle); };
    const st = () => page.evaluate(() => { const p = document.getElementById('page-active'); return {
      onAw: p.classList.contains('active'), aw: !!aw, resume: document.getElementById('resumeBar').classList.contains('show'),
      home: document.getElementById('page-home').classList.contains('active'),
      scroll: Math.max(document.getElementById('jkRoot').scrollTop, scrollY),
      // leftovers: no sheet classes, inline transform/vars, or a page held visible underneath
      left: [...p.classList].filter(c => c.startsWith('aw-')).concat(p.getAttribute('style') && /transform|--aw/.test(p.getAttribute('style')) ? ['inline:' + p.getAttribute('style')] : [])
        .concat([...document.querySelectorAll('.page.aw-under')].map(e => 'under:' + e.id))
        .concat([...p.querySelectorAll('.ab,.wmini,.ws')].filter(e => e.style.transform).map(e => 'child:' + e.className)),
      nav: getComputedStyle(document.querySelector('body>nav')).display !== 'none' } });
    // every piece that must move together: header, strip, the list, its first card, a lower card
    const geo = () => page.evaluate(() => {
      const ws = document.getElementById('wSession'), cards = [...ws.children].filter(c => c.getBoundingClientRect().height > 40);
      const pick = { ab: document.querySelector('#page-active .ab'), wmini: document.getElementById('wMini'), ws, card1: cards[0], cardN: cards[Math.min(2, cards.length - 1)] };
      const o = {}; for (const [k, el] of Object.entries(pick)) o[k] = el ? el.getBoundingClientRect().top : null; return o; });
    const midCheck = async (label, base, finger, shot) => {
      const g = await geo();
      const d = Object.fromEntries(Object.keys(base).map(k => [k, +(g[k] - base[k]).toFixed(1)]));
      const vals = Object.values(d), spread = Math.max(...vals) - Math.min(...vals);
      check(`${T}: ${label}: header, strip, list and cards all moved by the same offset`, spread <= 1 && vals.every(v => v > 0), JSON.stringify(d));
      check(`${T}: ${label}: sheet follows the finger`, Math.abs(d.ab - finger) <= 3, `moved ${d.ab}, finger ${finger}`);
      const behind = await page.evaluate(y => { const e = document.elementFromPoint(innerWidth / 2, y); const p = document.getElementById('page-active');
        return { inSheet: !!(e && e.closest('#page-active')), tab: !!(e && (e.closest('.page') || e.closest('nav') || e === document.body || e === document.documentElement)),
          under: !!document.querySelector('.page.aw-under'), rad: getComputedStyle(p).borderTopLeftRadius, nav: getComputedStyle(document.querySelector('body>nav')).display !== 'none' }; }, Math.max(4, d.ab / 2));
      check(`${T}: ${label}: previous tab and tab bar show behind a round-cornered sheet`, !behind.inSheet && behind.under && behind.nav && parseFloat(behind.rad) >= 20, JSON.stringify(behind));
      if (shot) await page.screenshot({ path: `${OUT}/aws-${mode}-${w}-${shot}.png` });
      return d;
    };
    await page.waitForTimeout(500);
    await page.evaluate(() => startRW('r1')); await page.waitForTimeout(800);
    await page.evaluate(() => { const s = aw.exercises[0].sets[0]; s.weight = 102; s.reps = 12; s.done = true; renderWS(); }); await page.waitForTimeout(300);
    // baselines
    const bl = await page.evaluate(() => [...document.querySelectorAll('#wMini>span')].map(sp => {
      const b = sp.querySelector('b'); const tn = [...sp.childNodes].find(n => n.nodeType === 3 && n.textContent.trim());
      const mk = (after) => { const z = document.createElement('i'); z.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline'; after.after(z); const y = z.getBoundingClientRect().top; z.remove(); return y; };
      return { num: mk(b), lab: mk(tn) };
    }));
    check(`${T}: number and label share a baseline`, bl.length === 2 && bl.every(x => Math.abs(x.num - x.lab) <= 0.5), JSON.stringify(bl));
    const g = await page.evaluate(() => { const b = document.querySelector('.aw-grab').getBoundingClientRect(), a = document.querySelector('.ab').getBoundingClientRect(), t = document.getElementById('awName').getBoundingClientRect(); return { gc: (b.left + b.right) / 2, gb: b.bottom, gt: b.top, at: a.top, tt: t.top, vw: innerWidth }; });
    check(`${T}: grabber centred at the top of the header, above the title`, Math.abs(g.gc - g.vw / 2) <= 1 && g.gt >= g.at && g.gb <= g.tt + 2, JSON.stringify(g));
    // count any lift at all (a sheet that flickers out for a frame counts too)
    await page.evaluate(() => { window._lifts = 0; new MutationObserver(() => { if (document.getElementById('page-active').classList.contains('aw-lift')) window._lifts++; })
      .observe(document.getElementById('page-active'), { attributes: true, attributeFilter: ['class'] }); window._pd = 0; document.addEventListener('touchmove', e => { if (e.defaultPrevented) window._pd++; }); });
    const lifts = () => page.evaluate(() => { const n = window._lifts; window._lifts = 0; window._pd = 0; return n; });

    // 1. swipe up at the top = scroll the workout, never the sheet
    await drag(w / 2, 600, 250); let s = await st(); let n = await lifts();
    check(`${T}: swipe up scrolls the workout, no sheet`, s.onAw && n === 0 && s.left.length === 0, JSON.stringify({ ...s, n }));
    // 2. scrolling the list normally: a downward drag in a scrolled list scrolls it back, never lifts the sheet
    await page.evaluate(() => { scrollTo(0, 500); document.getElementById('jkRoot').scrollTop = 500; }); await page.waitForTimeout(200);
    await drag(w / 2, 300, 420); s = await st(); n = await lifts();
    check(`${T}: scrolling the list down does not move the sheet`, s.onAw && n === 0 && s.scroll > 0 && s.left.length === 0, JSON.stringify({ ...s, n }));
    // 3. short pull from the list at its top snaps back clean, same scroll, same layout
    await page.evaluate(() => { document.getElementById('jkRoot').scrollTop = 0; scrollTo(0, 0); }); await page.waitForTimeout(200);
    let base = await geo();
    await tStart(w / 2, 300); await walk(w / 2, 300, 370, 10, 30);
    await midCheck('short pull', base, 70, 'short-mid');
    await tEnd(); await page.waitForTimeout(450); s = await st(); let after = await geo();
    check(`${T}: short pull snaps back, open, nothing left over`, s.onAw && !s.home && s.left.length === 0 && !s.nav && Math.abs(after.card1 - base.card1) <= 0.5, JSON.stringify({ s, base, after }));
    await page.screenshot({ path: `${OUT}/aws-${mode}-${w}-snapback.png` });
    // 4. snap back from the header while the list is scrolled: the list comes back exactly where it was
    await page.evaluate(() => { document.getElementById('jkRoot').scrollTop = 420; scrollTo(0, 420); }); await page.waitForTimeout(250);
    base = await geo(); const sc0 = (await st()).scroll;
    await page.evaluate(() => { window._np = 0; window._mv = 0; window._tm = e => { window._mv++; if (!e.defaultPrevented) window._np++; }; document.addEventListener('touchmove', window._tm); });
    await tStart(w / 2, 40); await walk(w / 2, 40, 120, 8, 30);
    await midCheck('header pull on a scrolled list', base, 80, 'scrolled-mid');
    const np = await page.evaluate(() => { document.removeEventListener('touchmove', window._tm); return { np: window._np, mv: window._mv }; });
    check(`${T}: every move of the pull is claimed, so the browser never starts its own scroll`, np.mv >= 6 && np.np === 0, JSON.stringify(np));
    // and if the scroller moves anyway mid-drag (iOS momentum/rubber-band), the sheet still moves as one piece
    await tMove(w / 2, 121); await page.evaluate(() => { const r = document.getElementById('jkRoot'); r.scrollTop -= 60; scrollBy(0, -60); }); await page.waitForTimeout(60);
    await midCheck('pull while the page scroller moves underneath', base, 81, null);
    await tEnd(); await page.waitForTimeout(450); s = await st(); after = await geo();
    check(`${T}: header pull on a scrolled list snaps back to the same scroll`, s.onAw && s.scroll === sc0 && s.left.length === 0 && Math.abs(after.card1 - base.card1) <= 0.5, JSON.stringify({ s, sc0, base, after }));
    // 5. long drag from the header at the top, screenshots at 3 distances, then release off to the tabs
    await page.evaluate(() => { document.getElementById('jkRoot').scrollTop = 0; scrollTo(0, 0); }); await page.waitForTimeout(250);
    base = await geo();
    await tStart(w / 2, 40); let y = 40;
    for (const [k, to] of [['d1', 120], ['d2', 300], ['d3', 520]]) { await walk(w / 2, y, to, 8, 18); y = to; await midCheck(`header drag ${to - 40}px`, base, to - 40, `mid-${k}`); }
    await tEnd(); await page.waitForTimeout(120);
    await page.screenshot({ path: `${OUT}/aws-${mode}-${w}-release.png` });
    await page.waitForTimeout(400); s = await st();
    check(`${T}: long header drag lands on the tabs, workout running, Return bar, no leftovers`, !s.onAw && s.home && s.aw && s.resume && s.nav && s.scroll === 0 && s.left.length === 0, JSON.stringify(s));
    const homeTop = await page.evaluate(() => { const h = document.getElementById('page-home'); return { top: h.getBoundingClientRect().top, op: getComputedStyle(h).opacity, anim: getComputedStyle(h).animationName }; });
    check(`${T}: home lands at its own top, fully drawn`, Math.abs(homeTop.top) <= 1 && homeTop.op === '1', JSON.stringify(homeTop));
    await page.screenshot({ path: `${OUT}/aws-${mode}-${w}-landed.png` });
    await page.locator('#resumeBar').click(); await page.waitForTimeout(400); s = await st();
    check(`${T}: Return to workout brings it back clean`, s.onAw && s.left.length === 0, JSON.stringify(s));
    // 6. long drag from the list at its top
    await page.evaluate(() => { document.getElementById('jkRoot').scrollTop = 0; scrollTo(0, 0); }); await page.waitForTimeout(200);
    base = await geo(); await tStart(w / 2, 400); await walk(w / 2, 400, 560, 10, 18);
    await midCheck('list drag', base, 160, 'list-mid');
    await walk(w / 2, 560, 700, 5, 18); await tEnd(); await page.waitForTimeout(500); s = await st();
    check(`${T}: swipe down from the list at its top minimizes`, !s.onAw && s.aw && s.resume && s.left.length === 0, JSON.stringify(s));
    await page.locator('#resumeBar').click(); await page.waitForTimeout(400);
    // 7. fast flick: short distance, quick -> slides off
    await page.evaluate(() => { document.getElementById('jkRoot').scrollTop = 0; scrollTo(0, 0); }); await page.waitForTimeout(200);
    // same 120 px slowly = snaps back (so it is the speed, not the distance, that sends the flick away)
    await drag(w / 2, 300, 420, 12, 45, 500); s = await st();
    check(`${T}: slow 120 px pull snaps back`, s.onAw && s.left.length === 0, JSON.stringify(s));
    await drag(w / 2, 300, 420, 3, 0, 500); s = await st();
    check(`${T}: fast short flick slides it away`, !s.onAw && s.aw && s.resume && s.left.length === 0, JSON.stringify(s));
    await page.locator('#resumeBar').click(); await page.waitForTimeout(400);
    // 8. grabber tap (touch tap, then mouse click)
    const gb = await page.evaluate(() => { const r = document.querySelector('.aw-grab').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    await page.touchscreen.tap(gb.x, gb.y); await page.waitForTimeout(500); s = await st();
    check(`${T}: tapping the grabber minimizes`, !s.onAw && s.aw && s.resume && s.left.length === 0, JSON.stringify(s));
    await page.locator('#resumeBar').click(); await page.waitForTimeout(400);
    // 9. tap response: a set check still toggles on the touch-tap's own frame
    const tapMs = await (async () => {
      const p = page.evaluate(() => new Promise(res => { const b = document.querySelector('#wSession .sd:not(.done)'); let t0 = 0;
        document.addEventListener('touchstart', () => { t0 = performance.now(); }, { capture: true, once: true });
        const o = new MutationObserver(() => { o.disconnect(); res({ ms: performance.now() - t0 }); }); o.observe(document.getElementById('wSession'), { subtree: true, attributes: true, childList: true });
        setTimeout(() => res({ ms: -1 }), 2000); }));
      const r = await page.evaluate(() => { const r = document.querySelector('#wSession .sd:not(.done)').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
      await page.touchscreen.tap(r.x, r.y); return (await p).ms; })();
    console.log(`TAP ${T} ${tapMs.toFixed(1)} ms`);
    check(`${T}: set check responds to a tap at once (<100 ms touch to DOM)`, tapMs >= 0 && tapMs < 100, `${tapMs.toFixed(1)} ms`);
    s = await st(); check(`${T}: tapping a set never moves the sheet`, s.onAw && s.left.length === 0, JSON.stringify(s));
    // 10. the X still asks to cancel (not hijacked)
    await page.locator('.aw-x').click(); await page.waitForTimeout(400);
    const cx = await page.evaluate(() => !!document.querySelector('.mo.open'));
    check(`${T}: X still opens the cancel confirm`, cx);
    check(`${T}: no page errors`, errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
} finally { await close(); stopServer(); }
const bad = results.filter(r => !r.ok); for (const r of bad) console.log('FAIL', r.name, r.detail || '');
console.log(`${results.length - bad.length}/${results.length} passed`); process.exit(bad.length ? 1 : 0);
