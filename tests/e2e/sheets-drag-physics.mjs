// Mr. Roni 12/20 send-back video: "Start Workout sheet: dragging it jitters up and down, and when he drags it back up it
// clips then re-animates the drag". ONE sheet gesture for every curtain. Drives EVERY curtain (and the workout sheet)
// with real CDP touch events (slow drag, fast fling, drag up to full, full back to default, up-then-down in one
// gesture, tiny jitters, scroll-vs-drag), samples the sheet's top edge every animation frame, and FAILS on:
//  - a step where the sheet does not sit exactly the finger's travel from where it engaged (> 1.5 px off)
//  - any frame-to-frame jump larger than the finger's own step, or movement during sub-threshold jitter
//  - a release that is not monotonic toward its snap target, or that replays the entrance (re-animation)
//  - a sheet that is not on the shared component (.mo>.md + grabber, SheetPhysics used by curtains and workout)
// Run: PW=<playwright> node tests/e2e/sheets-drag-physics.mjs [outDir]
import { startServer, stopServer, launch, close, phone, check, results, wk, ex } from './harness.mjs';
import { readFile, mkdir } from 'fs/promises';
const OUT = process.argv[2] || '/tmp/sheets-drag'; await mkdir(OUT, { recursive: true });
const SIZES = (process.env.SIZES || '393x852,375x667').split(',').map(s => s.split('x').map(Number));
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const SEED = { workouts: [wk('2026-12-18', [ex('Lateral Raise (dumbbell)', [[35, 10], [35, 10], [35, 9]])]), wk('2026-12-19', [ex('Barbell Bench Press', [[135, 8], [135, 8]])])] };
const src = await readFile(new URL('../../jacked-pwa/index.html', import.meta.url), 'utf8');
check('shared: one SheetPhysics release rule exists', /const SheetPhysics=\{/.test(src));
check('shared: workout sheet uses SheetPhysics.decide', /SheetPhysics\.decide\(dy,0,0/.test(src));
check('shared: no second per-sheet swipe handler (old 12/16 swipe IIFE gone)', !/Swipe down to close every sheet with a drag handle \(flag 12\/16/.test(src));
check('shared: entrance is marked finished so it never replays', /\.sheet-settled\{animation:none!important\}/.test(src));
await startServer(); await launch();
const rows = [];
try {
  for (const [W, H] of SIZES) {
    const tag = String(W);
    const { page, ctx, errors } = await phone({ width: W, height: H, seed: SEED });
    const cdp = await ctx.newCDPSession(page);
    const T = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
    // per-frame recorder of one element's top edge
    await page.evaluate(() => { window.__rec = { on: false, f: [] }; const loop = () => { const r = window.__rec; if (r.on && r.el) r.f.push(r.el.offsetParent || getComputedStyle(r.el.parentElement).display !== 'none' ? r.el.getBoundingClientRect().top : null); requestAnimationFrame(loop); }; requestAnimationFrame(loop); });
    const recStart = (sel) => page.evaluate((sel) => { window.__rec.el = document.querySelector(sel); window.__rec.f = []; window.__rec.on = true; }, sel);
    const recStop = () => page.evaluate(() => { window.__rec.on = false; return window.__rec.f; });
    const topOf = (sel) => page.evaluate((sel) => { const e = document.querySelector(sel); return e ? e.getBoundingClientRect().top : null; }, sel);
    const isOpen = (id) => page.evaluate((id) => document.getElementById(id).classList.contains('open'), id);
    // a gesture: list of finger y's (after touchdown at ys[0]); returns per-step {fy, top}
    const gesture = async (sel, x, ys, dt = 16, release = true) => {
      const steps = []; await T('touchStart', x, ys[0]);
      for (let i = 1; i < ys.length; i++) { await T('touchMove', x, ys[i]); await sleep(dt); steps.push({ fy: ys[i], top: await topOf(sel) }); }
      if (release) await T('touchEnd'); return steps;
    };
    const ramp = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n);
    // follow check: once engaged, top - fy is constant (1:1) until clamped at full
    // engaged = from the first step where the sheet moved; before that the finger is inside the 5 px slop
    const follows = (steps, floor = -1e9, start = null) => { const t0 = start ?? steps[0].top; const eng = steps.findIndex(s => Math.abs(s.top - t0) > 0.5);
      let worst = 0, k = null; for (const s of steps.slice(Math.max(0, eng))) { if (s.top <= floor + 1) continue; if (k === null) { k = s.top - s.fy; continue; } worst = Math.max(worst, Math.abs(s.top - s.fy - k)); } return { worst: eng < 0 ? 99 : Math.round(worst * 10) / 10, eng }; };
    const maxJump = (f) => { f = f.filter(v => v !== null); let m = 0; for (let i = 1; i < f.length; i++) m = Math.max(m, Math.abs(f[i] - f[i - 1])); return Math.round(m * 10) / 10; };
    const monotonic = (f, dir) => { f = f.filter(v => v !== null); for (let i = 1; i < f.length; i++) if ((f[i] - f[i - 1]) * dir < -0.75) return false; return true; };
    const ids = await page.evaluate(() => [...document.querySelectorAll('.mo[id]:not(.pop):not(.ctr)')].map(m => m.id));
    check(`${tag}: curtains found`, ids.length >= 13, ids.join(','));
    for (const id of ids) {
      const sel = `#${id}>.md`;
      const shared = await page.evaluate((id) => { const m = document.getElementById(id); return !!(m.querySelector(':scope>.md') && m.querySelector(':scope>.md .drag-handle')); }, id);
      check(`${tag} ${id}: on the shared sheet (.mo>.md with grabber)`, shared);
      if (!shared) continue;
      const open = async () => { await page.evaluate((id) => { document.querySelectorAll('.mo.open').forEach(m => { m.classList.remove('open', 'sheet-out'); }); if (id === 'qsModal') openQS(); else om(id); }, id); await sleep(480); };
      const handle = async () => page.evaluate((sel) => { const b = document.querySelector(sel + ' .drag-handle').getBoundingClientRect(); return { x: Math.round(b.left + b.width / 2), y: Math.round(b.top + b.height / 2) }; }, sel);
      const row = { id, tag };
      // 1. slow drag down 200 px -> follows 1:1, release dismisses with a monotonic animated exit
      await open(); const def = await topOf(sel); let h = await handle();
      await recStart(sel);
      let st = await gesture(sel, h.x, ramp(h.y, h.y + 200, 25), 16, false);
      const midTop = await topOf(sel);
      if (tag === '393') { await page.screenshot({ path: `${OUT}/${id}-mid.png`, scale: 'css' }); }
      let f = follows(st); check(`${tag} ${id}: slow drag down follows the finger 1:1`, f.worst <= 1.5, `worst ${f.worst}px`);
      let fr = await recStop(); check(`${tag} ${id}: slow drag down no frame jump`, maxJump(fr) <= 9.5, `max ${maxJump(fr)}px/frame (finger step 8)`);
      check(`${tag} ${id}: slow drag down is monotonic`, monotonic(fr, +1), '');
      await recStart(sel); await T('touchEnd'); await sleep(450); fr = await recStop();
      check(`${tag} ${id}: drag release dismisses, exit animated and monotonic`, !(await isOpen(id)) && fr.length >= 4 && monotonic(fr.filter(v => v !== null), +1), `frames ${fr.length}`);
      row.mid = Math.round(midTop - def);
      // 2. fast fling 120 px in 4 moves -> dismiss
      await open(); h = await handle(); await gesture(sel, h.x, ramp(h.y, h.y + 120, 4), 8); await sleep(450);
      check(`${tag} ${id}: fast fling dismisses`, !(await isOpen(id)));
      // 3. short drag 50 px slow -> snaps back, monotonic, no entrance replay
      await open(); h = await handle(); await gesture(sel, h.x, ramp(h.y, h.y + 50, 12), 30, false); await sleep(120);
      await recStart(sel); await T('touchEnd'); await sleep(450); fr = await recStop();
      const back = await topOf(sel);
      check(`${tag} ${id}: short drag snaps back to default`, (await isOpen(id)) && Math.abs(back - def) <= 1, `top ${back} default ${def}`);
      check(`${tag} ${id}: snap back monotonic, no re-animation`, monotonic(fr, -1) && Math.max(...fr.filter(v => v !== null)) <= def + 51, `max ${Math.round(Math.max(...fr.filter(v => v !== null)))}`);
      // 4. tiny jitters around touchdown: sheet must not move at all
      h = await handle(); await recStart(sel);
      await gesture(sel, h.x, [h.y, h.y + 2, h.y - 2, h.y + 3, h.y - 1, h.y + 2, h.y - 3, h.y + 1, h.y], 16); await sleep(60);
      fr = await recStop(); check(`${tag} ${id}: tiny jitters do not move the sheet`, Math.max(...fr.filter(v => v !== null)) - Math.min(...fr.filter(v => v !== null)) <= 0.5, `range ${Math.round((Math.max(...fr.filter(v => v !== null)) - Math.min(...fr.filter(v => v !== null))) * 10) / 10}`);
      // 5. jitter after engaging: follows every wiggle exactly
      h = await handle(); st = await gesture(sel, h.x, [h.y, ...ramp(h.y, h.y + 30, 6).slice(1), h.y + 27, h.y + 33, h.y + 28, h.y + 34, h.y + 29], 20, false);
      f = follows(st); check(`${tag} ${id}: engaged wiggle follows each move`, f.worst <= 1.5, `worst ${f.worst}px`);
      await T('touchEnd'); await sleep(450);
      // 6. drag up -> full screen; follows the finger; release snaps to full
      h = await handle(); await recStart(sel);
      st = await gesture(sel, h.x, ramp(h.y, Math.max(40, h.y - 260), 26), 16, false);
      const fullTop = await page.evaluate(() => { const d = document.createElement('div'); d.style.cssText = 'position:fixed;height:var(--sat,0px)'; document.body.append(d); const v = d.offsetHeight; d.remove(); return v; });
      f = follows(st, fullTop); check(`${tag} ${id}: drag up follows the finger`, f.worst <= 1.5, `worst ${f.worst}px`);
      await T('touchEnd'); await sleep(420); fr = await recStop();
      check(`${tag} ${id}: drag up then snap: no backward frame`, monotonic(fr, -1), `max ${maxJump(fr)}px/frame`);
      const ft = await topOf(sel);
      check(`${tag} ${id}: drag up snaps to full screen`, ft <= fullTop + 1, `top ${ft}`);
      if (tag === '393') await page.screenshot({ path: `${OUT}/${id}-full.png`, scale: 'css' });
      // 7. from full: slow drag down past default by 30 -> follows, release -> default (not dismissed)
      h = await handle(); await recStart(sel);
      st = await gesture(sel, h.x, ramp(h.y, h.y + (def - ft) + 30, 30), 30, false); await sleep(200);
      f = follows(st); check(`${tag} ${id}: full -> down follows the finger`, f.worst <= 1.5, `worst ${f.worst}px`);
      fr = await recStop(); check(`${tag} ${id}: full -> down drag: monotonic, no frame jump`, monotonic(fr, +1) && maxJump(fr) <= (def - ft + 30) / 30 + 1.5, `max ${maxJump(fr)} finger step ${Math.round((def - ft + 30) / 30)}`);
      await recStart(sel); await T('touchEnd'); await sleep(450); fr = await recStop();
      const d2 = await topOf(sel);
      check(`${tag} ${id}: full -> down returns to default`, (await isOpen(id)) && Math.abs(d2 - def) <= 1, `top ${d2} default ${def}`);
      check(`${tag} ${id}: full -> down: monotonic, no re-animation`, monotonic(fr, -1) && Math.max(...fr.filter(v => v !== null)) <= def + 31, `max ${maxJump(fr)}`);
      if (tag === '393') await page.screenshot({ path: `${OUT}/${id}-default.png`, scale: 'css' });
      // 8. up then down in ONE gesture: follows the whole way, ends dismissed
      h = await handle(); await recStart(sel);
      st = await gesture(sel, h.x, [...ramp(h.y, h.y - 120, 15), ...ramp(h.y - 120, h.y + 200, 40).slice(1)], 16, false);
      f = follows(st, fullTop); check(`${tag} ${id}: up then down follows the finger`, f.worst <= 1.5, `worst ${f.worst}px`);
      fr = await recStop(); check(`${tag} ${id}: up then down no frame jump`, maxJump(fr) <= 9.5, `max ${maxJump(fr)}px/frame`);
      await T('touchEnd'); await sleep(450); check(`${tag} ${id}: up then down ends dismissed`, !(await isOpen(id)));
      // 9. backdrop tap and X: animated exit
      await open(); await recStart(sel); await page.mouse.click(5, 5); await sleep(80); const bt = await page.evaluate((id) => document.getElementById(id).classList.contains('sheet-out'), id); await sleep(400); fr = await recStop();
      check(`${tag} ${id}: backdrop tap animates out`, (bt || fr.length > 3) && !(await isOpen(id)), `frames ${fr.length}`);
      await open(); const hasX = await page.evaluate((sel) => !!document.querySelector(sel + ' .mh .cb'), sel);
      if (hasX) { await page.evaluate((sel) => document.querySelector(sel + ' .mh .cb').click(), sel); await sleep(80); const xo = await page.evaluate((id) => document.getElementById(id).classList.contains('sheet-out') || !document.getElementById(id).classList.contains('open'), id); await sleep(400);
        check(`${tag} ${id}: X closes (animated)`, xo && !(await isOpen(id))); }
      else await page.evaluate((id) => cm(id), id), await sleep(400);
      rows.push(row);
    }
    // scroll vs drag: a sheet whose content is scrolled down scrolls on a downward drag over content; the sheet stays put
    await page.evaluate(() => { document.querySelectorAll('.mo.open').forEach(m => m.classList.remove('open')); om('exInfoModal'); const md = document.querySelector('#exInfoModal>.md'); const d = document.createElement('div'); d.id = '__tall'; d.style.height = '2000px'; md.append(d); }); await sleep(480);
    const sc = await page.evaluate(() => { const md = document.querySelector('#exInfoModal>.md'); md.scrollTop = 300; const b = md.getBoundingClientRect(); return { st: md.scrollTop, x: b.left + b.width / 2, y: b.top + b.height / 2 }; });
    { const t0 = await topOf('#exInfoModal>.md'); await gesture('#exInfoModal>.md', sc.x, ramp(sc.y, sc.y + 120, 12)); await sleep(300);
      const after = await page.evaluate(() => document.querySelector('#exInfoModal>.md').scrollTop);
      check(`${tag} scrolled sheet: drag on content scrolls it, sheet does not move`, sc.st > 0 && Math.abs((await topOf('#exInfoModal>.md')) - t0) <= 1 && after < sc.st && await isOpen('exInfoModal'), `scroll ${sc.st} -> ${after}`); }
    await page.evaluate(() => { document.getElementById('__tall').remove(); cm('exInfoModal'); }); await sleep(400);
    // workout sheet (page lifted over Home): follows from the engage point, snaps back, dismisses
    await page.evaluate(() => { if (typeof go === 'function') go('home'); startEmpty(); }); await sleep(700);
    const g = await page.evaluate(() => { const b = document.querySelector('#page-active .aw-grab').getBoundingClientRect(); return { x: Math.round(b.left + b.width / 2 + 60), y: Math.round(b.top + 30) }; });
    let st = await gesture('#page-active', g.x, ramp(g.y, g.y + 100, 25), 16, false);
    const k0 = st.filter(s => s.top > 0.5); const wf = k0.length ? Math.max(...k0.map(s => Math.abs(s.top - (s.fy - k0[0].fy) - k0[0].top))) : 99;
    check(`${tag} workout sheet follows the finger 1:1 from engage (no start jump)`, k0.length > 18 && wf <= 1.5 && k0[0].top <= 6, `first ${k0[0] && k0[0].top} worst ${wf}`);
    if (tag === '393') await page.screenshot({ path: `${OUT}/workout-mid.png`, scale: 'css' });
    await T('touchEnd'); await sleep(400);
    check(`${tag} workout sheet short drag snaps back`, await page.evaluate(() => !document.getElementById('page-active').classList.contains('aw-lift') && document.getElementById('page-active').classList.contains('active')));
    await gesture('#page-active', g.x, ramp(g.y, g.y + 260, 25)); await sleep(500);
    check(`${tag} workout sheet long drag dismisses to Home`, await page.evaluate(() => !document.getElementById('page-active').classList.contains('active')));
    check(`${tag} no page errors`, errors.length === 0, errors.slice(0, 3).join(' | '));
    await ctx.close();
  }
} finally { await close(); stopServer(); }
const fail = results.filter(r => !r.ok);
console.log(`\nsheets checked: ${[...new Set(rows.map(r => r.id))].join(', ')} + workout sheet`);
console.log(fail.length ? `FAIL ${fail.length}/${results.length}` : `ALL PASS ${results.length}/${results.length}`);
process.exit(fail.length ? 1 : 0);
