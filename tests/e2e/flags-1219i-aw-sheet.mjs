// Mr. Roni 12/19: the active workout behaves as a sheet. It scrolls as content; a swipe down (from the header, or
// from the list once at its top) slides it away to the tabs with the workout still running; Return to workout brings it
// back. Also: the stats strip's big numbers sit on the same baseline as their labels.
import { startServer, stopServer, launch, close, phone, check, wk, ex, results, STD_ID } from './harness.mjs';
const OUT = process.env.SHOTS || '/tmp';
await startServer(); await launch();
try {
  const B = STD_ID['Barbell Bench Press'];
  const routines = [{ id: 'r1', name: 'Legs', exercises: [B, 'Incline_Dumbbell_Press', 'Barbell_Squat', 'Romanian_Deadlift', 'Wide-Grip_Lat_Pulldown'] }];
  for (const w of [375, 393, 402, 420, 440]) {
    const { page, ctx, errors } = await phone({ width: w, seed: { bw: 80, routines, hist: [wk('2026-12-10', [ex('Barbell Bench Press', [[185, 5]])])] } });
    const cdp = await ctx.newCDPSession(page);
    const drag = async (x, y0, y1, steps = 12, ms = 20) => {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: y0 }] });
      for (let i = 1; i <= steps; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y0 + (y1 - y0) * i / steps }] }); await page.waitForTimeout(ms); }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await page.waitForTimeout(450);
    };
    const st = () => page.evaluate(() => ({ onAw: document.getElementById('page-active').classList.contains('active'), aw: !!aw,
      resume: document.getElementById('resumeBar').classList.contains('show'), home: document.getElementById('page-home').classList.contains('active'),
      scroll: Math.max(document.getElementById('jkRoot').scrollTop, scrollY), tf: getComputedStyle(document.querySelector('#page-active .ab')).transform }));
    await page.waitForTimeout(500);
    await page.evaluate(() => startRW('r1')); await page.waitForTimeout(800);
    // a finished set so the strip reads like his picture
    await page.evaluate(() => { const s = aw.exercises[0].sets[0]; s.weight = 102; s.reps = 12; s.done = true; renderWS(); }); await page.waitForTimeout(300);
    // baselines
    const bl = await page.evaluate(() => [...document.querySelectorAll('#wMini>span')].map(sp => {
      const b = sp.querySelector('b'), r = document.createRange(); const tn = [...sp.childNodes].find(n => n.nodeType === 3 && n.textContent.trim());
      // baseline probe: zero-height inline-block after each piece sits on that piece's baseline
      const mk = (after) => { const z = document.createElement('i'); z.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline'; after.after(z); const y = z.getBoundingClientRect().top; z.remove(); return y; };
      return { num: mk(b), lab: mk(tn) };
    }));
    check(`${w}: number and label share a baseline`, bl.length === 2 && bl.every(x => Math.abs(x.num - x.lab) <= 0.5), JSON.stringify(bl));
    await page.screenshot({ path: `${OUT}/aws-strip-${w}.png`, clip: { x: 0, y: 0, width: w, height: 140 } });
    const g = await page.evaluate(() => { const b = document.querySelector('.aw-grab').getBoundingClientRect(), a = document.querySelector('.ab').getBoundingClientRect(), t = document.getElementById('awName').getBoundingClientRect(); return { gc: (b.left + b.right) / 2, gb: b.bottom, gt: b.top, at: a.top, tt: t.top, vw: innerWidth }; });
    check(`${w}: grabber centred at the top of the header, above the title`, Math.abs(g.gc - g.vw / 2) <= 1 && g.gt >= g.at && g.gb <= g.tt + 2, JSON.stringify(g));
    await page.screenshot({ path: `${OUT}/aws-top-${w}.png` });
    // scrolling up = content (no dismiss)
    // scrolling up = content: the sheet code never blocks an upward drag (the browser scrolls it), and the page stays open
    await page.evaluate(() => { window._pd = 0; document.addEventListener('touchmove', e => { if (e.defaultPrevented) window._pd++; }); });
    await drag(w / 2, 600, 250); let s = await st();
    const pd = await page.evaluate(() => window._pd);
    check(`${w}: swipe up is left to scroll the workout, stays open`, s.onAw && s.tf === 'none' && pd === 0, JSON.stringify({ ...s, pd }));
    // a scrolled list: a downward drag scrolls back up, never dismisses
    await page.evaluate(() => { scrollTo(0, 500); document.getElementById('jkRoot').scrollTop = 500; }); await page.waitForTimeout(200);
    await drag(w / 2, 300, 420); s = await st();
    check(`${w}: swipe down in a scrolled list does not dismiss`, s.onAw && s.tf === 'none' && s.scroll > 0, JSON.stringify(s));
    await page.screenshot({ path: `${OUT}/aws-scrolled-${w}.png` });
    // small pull from top snaps back
    await page.evaluate(() => { document.getElementById('jkRoot').scrollTop = 0; scrollTo(0, 0); }); await page.waitForTimeout(200);
    await drag(w / 2, 300, 360, 10, 40); s = await st();
    check(`${w}: short pull snaps back, stays open`, s.onAw && s.tf === 'none', JSON.stringify(s));
    // mid-drag look
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: w / 2, y: 60 }] });
    for (let i = 1; i <= 8; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: w / 2, y: 60 + i * 30 }] }); await page.waitForTimeout(16); }
    await page.screenshot({ path: `${OUT}/aws-mid-${w}.png` });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await page.waitForTimeout(500);
    s = await st();
    check(`${w}: swipe down from the header minimizes to the tabs, workout keeps running`, !s.onAw && s.home && s.aw && s.resume, JSON.stringify(s));
    await page.screenshot({ path: `${OUT}/aws-min-${w}.png` });
    await page.locator('#resumeBar').click(); await page.waitForTimeout(400); s = await st();
    check(`${w}: Return to workout brings it back`, s.onAw && s.tf === 'none', JSON.stringify(s));
    // swipe down from the list at its top also minimizes
    await page.evaluate(() => { document.getElementById('jkRoot').scrollTop = 0; scrollTo(0, 0); }); await page.waitForTimeout(200);
    await drag(w / 2, 400, 700); s = await st();
    check(`${w}: swipe down from the list at its top minimizes`, !s.onAw && s.aw && s.resume, JSON.stringify(s));
    await page.locator('#resumeBar').click(); await page.waitForTimeout(400);
    // grabber tap (desktop/mouse way)
    await page.locator('.aw-grab').click(); await page.waitForTimeout(450); s = await st();
    check(`${w}: tapping the grabber minimizes`, !s.onAw && s.aw && s.resume, JSON.stringify(s));
    await page.locator('#resumeBar').click(); await page.waitForTimeout(400);
    // the X still asks to cancel (not hijacked)
    await page.locator('.aw-x').click(); await page.waitForTimeout(400);
    const cx = await page.evaluate(() => !!document.querySelector('.mo.open'));
    check(`${w}: X still opens the cancel confirm`, cx);
    check(`${w}: no page errors`, errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
} finally { await close(); stopServer(); }
const bad = results.filter(r => !r.ok); for (const r of bad) console.log('FAIL', r.name, r.detail || '');
console.log(`${results.length - bad.length}/${results.length} passed`); process.exit(bad.length ? 1 : 0);
