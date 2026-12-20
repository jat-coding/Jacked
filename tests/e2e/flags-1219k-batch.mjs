// Flag batch 12/19 (k): category chips highlight only; Switch Exercise label opaque over scrolling rows; Reorder is a
// centred window with no swipe; no Suggested/Est. 1RM on workout cards; Profile + photo viewer lose X; Profile tabs pill.
import { startServer, stopServer, launch, close, phone, check, wk, ex, results, STD_ID } from './harness.mjs';
const OUT = process.env.SHOTS || '/tmp';
await startServer(); await launch();
try {
  const B = STD_ID['Barbell Bench Press'];
  const routines = [{ id: 'r1', name: 'Legs', exercises: [B, 'Barbell_Squat', 'Romanian_Deadlift'] }];
  const seed = { bw: 80, routines, prof: { name: 'Jat', username: '@jat', code: '@jat' }, settings: { wUnit: 'lb' },
    hist: [wk('2026-12-10', [ex('Barbell Bench Press', [[185, 20], [185, 20]])])] };
  const { page, ctx, errors } = await phone({ width: 393, seed });
  await page.waitForTimeout(500);
  await page.evaluate(() => startRW('r1')); await page.waitForTimeout(800);
  const pr = await page.evaluate(() => [...document.querySelectorAll('.eb-pr')].map(e => e.textContent));
  check('cards show PR only, no Suggested / Est. 1RM', pr.length > 0 && pr.every(t => !/Suggested|1RM/.test(t)), JSON.stringify(pr));
  const up = await page.evaluate(() => document.querySelector('.progress-chip.up')?.textContent || '');
  check('Go up chip shows after a workout with every top set past Max', /Go up to \d/.test(up), up);
  await page.screenshot({ path: `${OUT}/aw-cards.png` });
  // Switch exercise picker with a chip
  await page.evaluate(() => openAEModal('workoutReplace', 1)); await page.waitForTimeout(700);
  await page.evaluate(() => { const b = document.querySelector('#aeChips .chip[data-muscle]'); if (!b.classList.contains('on')) b.click(); }); await page.waitForTimeout(400);
  const chip = await page.evaluate(() => { const c = document.querySelector('#aeChips .chip.on'); return c ? { svg: c.querySelectorAll('svg').length, txt: c.textContent.trim(), shadow: getComputedStyle(c).boxShadow } : null; });
  check('selected chip: no tick, no X, highlight only', chip && chip.svg === 0 && chip.shadow === 'none', JSON.stringify(chip));
  await page.evaluate(() => { const l = document.getElementById('aeList'); l.scrollTop = 200; }); await page.waitForTimeout(300);
  const g = await page.evaluate(() => { const l = document.getElementById('aeList').getBoundingClientRect(), h = [...document.querySelectorAll('#aeList .ae-grp')].map(x => { const r = x.getBoundingClientRect(), cs = getComputedStyle(x); return { top: r.top, z: cs.zIndex, bg: cs.backgroundColor, tf: cs.transform }; }); return { lt: l.top, h }; });
  check('pinned group label sits on top, opaque', g.h.length === 0 || g.h.every(x => x.z === '20' && x.tf !== 'none' && !/rgba\(.*,\s*0\)/.test(x.bg)), JSON.stringify(g));
  await page.screenshot({ path: `${OUT}/switch-exercise.png` });
  await page.evaluate(() => closeAE()); await page.waitForTimeout(400);
  // Reorder window
  await page.evaluate(() => openReorder()); await page.waitForTimeout(500);
  const ro = await page.evaluate(() => { const m = document.getElementById('reorderModal'); return { ctr: m.classList.contains('ctr'), handle: !!m.querySelector('.drag-handle'), x: !!m.querySelector('.cb'), done: [...m.querySelectorAll('button')].some(b => b.textContent.trim() === 'Done') }; });
  check('Reorder is a centred window: no handle, no X, has Done', ro.ctr && !ro.handle && !ro.x && ro.done, JSON.stringify(ro));
  await page.screenshot({ path: `${OUT}/reorder-window.png` });
  await page.evaluate(() => cm('reorderModal'));
  // Profile
  await page.evaluate(() => openProf()); await page.waitForTimeout(500);
  const pf = await page.evaluate(() => { const m = document.getElementById('profModal'), cb = m.querySelector('.mh .cb'), t = document.querySelector('#profTabTog button.active'), cs = getComputedStyle(t);
    return { handle: !!m.querySelector('.drag-handle'), xShown: cb ? getComputedStyle(cb).display !== 'none' : false, tabBg: cs.backgroundColor, tabRadius: cs.borderTopLeftRadius, unitBg: getComputedStyle(document.querySelector('#setUnitTog button.active')).backgroundColor }; });
  check('Profile: swipe-down handle, X hidden', pf.handle && !pf.xShown, JSON.stringify(pf));
  check('Profile tabs: same pill as the lb/in toggle', pf.tabBg === pf.unitBg && pf.tabRadius === '6px', JSON.stringify(pf));
  await page.screenshot({ path: `${OUT}/profile-tabs.png` });
  await page.evaluate(() => cm('profModal'));
  // Photo viewer
  const lb = await page.evaluate(() => { const m = document.getElementById('avLightbox'); om('avLightbox'); const x = !!m.querySelector('.cb'); m.querySelector('img').click(); return { x, closed: !m.classList.contains('open') }; });
  check('photo viewer: no X, tap closes', !lb.x && lb.closed, JSON.stringify(lb));
  check('no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
} finally { await close(); stopServer(); }
const fails = results.filter?.(r => !r.ok)?.length || 0; process.exit(fails ? 1 : 0);
