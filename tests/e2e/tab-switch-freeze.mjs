// Tab switch / Finish freeze regression (critical, 12/20 audit finding 1).
// sp() closes every open popup in a loop. Since the curtain exit animation, a closing sheet keeps .open (plus
// .sheet-out) until its transition ends, and the popup finder kept re-matching it, so the loop spun forever: any tab
// switch with a sheet open froze the app, and so did Finish > OK. Every check here runs the call against a 5 s
// watchdog so a regression reports HUNG instead of stalling the whole run.mjs.
// Also checks: the exit animation still plays (sheet-out right after the switch, gone ~0.4 s later), reopen during the
// exit works, Escape / Android back / stacked sheets / native dropdowns, and the real Finish flow by touch reaches the
// Summary (and it stays up) with the workout saved.
// Standalone: node tests/e2e/tab-switch-freeze.mjs   In run.mjs: JK_ONLY=tabSwitchFreeze,finishFlowTouch
import { startServer, stopServer, launch, close, phone, check, results, wk, ex, LB } from './harness.mjs';

const TABS = ['routines', 'exercises', 'metrics', 'leaderboard', 'home'];
const OVERLAYS = ['achFull', 'badgeFull', 'recapFull', 'gymYears'];
const SEED = () => {
  const hist = [wk('2026-12-17', [ex('Barbell Bench Press', [[135, 8], [155, 6]])])]; hist[0].name = 'Push Day';
  return { hist, bw: 180 / LB, routines: [{ id: 'r1', name: 'Push Day', desc: '', exercises: ['Barbell_Bench_Press_-_Medium_Grip', 'Standing_Military_Press', 'Pushups'] }] };
};
const HUNG = Symbol('hung');
// page.evaluate raced against a watchdog: a spinning page never answers, so the race is the only way to see it.
const guarded = (page, fn, arg, ms = 5000) => Promise.race([page.evaluate(fn, arg).catch(e => 'ERR ' + e.message.split('\n')[0]), new Promise(r => setTimeout(() => r(HUNG), ms))]);

async function freshPage() {
  const p = await phone({ width: 393, height: 852, seed: SEED() });
  await p.page.waitForTimeout(300);
  return p;
}

export async function tabSwitchFreeze() {
  let P = await freshPage();
  const ids = await P.page.evaluate(() => [...document.querySelectorAll('.mo')].map(m => m.id).filter(Boolean));
  check('freeze: found the app sheets/popups to test', ids.length >= 20, ids.join(','));
  let i = 0;
  for (const id of ids) {
    const tab = TABS[i++ % TABS.length];
    await P.page.evaluate(id => { om(id); }, id);
    await P.page.waitForTimeout(450);   // entrance done, like a real open
    const r = await guarded(P.page, ([id, tab]) => {
      const el = document.getElementById(id), t = performance.now(); sp(tab);
      const ms = performance.now() - t;
      return { ms, tabOk: document.getElementById('page-' + tab).classList.contains('active'), leaving: el.classList.contains('sheet-out'), open: el.classList.contains('open'), pop: el.classList.contains('pop') || !el.querySelector(':scope>.md') };
    }, [id, tab]);
    if (r === HUNG || typeof r === 'string') {
      check(`freeze: ${id} open, tab switch to ${tab} returns`, false, r === HUNG ? 'HUNG > 5 s' : r);
      await P.ctx.close(); P = await freshPage(); continue;
    }
    check(`freeze: ${id} open, tab switch to ${tab} returns (<200 ms) and lands on the tab`, r.ms < 200 && r.tabOk, JSON.stringify(r));
    // exit animation intact: a sheet/dialog is still leaving right after the switch (pop menus and the photo lightbox,
    // which has no panel, close at once)
    if (!r.pop) check(`freeze: ${id} still plays its exit animation after the switch`, r.leaving && r.open, JSON.stringify(r));
    await P.page.waitForTimeout(500);
    const gone = await P.page.evaluate(id => { const el = document.getElementById(id); return !el.classList.contains('open') && !el.classList.contains('sheet-out'); }, id);
    check(`freeze: ${id} fully closed after its exit`, gone);
  }
  // full-screen overlays
  for (const id of OVERLAYS) {
    await P.page.evaluate(id => document.getElementById(id).classList.add('open'), id);
    const r = await guarded(P.page, id => { sp('metrics'); return !document.getElementById(id).classList.contains('open'); }, id);
    check(`freeze: overlay ${id} open, tab switch returns and closes it`, r === true, String(r === HUNG ? 'HUNG > 5 s' : r));
    if (r === HUNG) { await P.ctx.close(); P = await freshPage(); }
  }
  // stacked: New Routine > Add Exercise > confirm dialog, then switch
  await P.page.evaluate(() => { sp('routines'); om('crModal'); om('aeModal'); om('confirmModal'); });
  await P.page.waitForTimeout(450);
  let r = await guarded(P.page, () => { sp('home'); return document.getElementById('page-home').classList.contains('active'); });
  check('freeze: three stacked popups, tab switch returns', r === true, String(r === HUNG ? 'HUNG > 5 s' : r));
  if (r === HUNG) { await P.ctx.close(); P = await freshPage(); }
  await P.page.waitForTimeout(500);
  check('freeze: all three stacked popups closed after the exit', await P.page.evaluate(() => !document.querySelector('.mo.open')));
  // close already started (X / swipe), then a tab switch lands mid-exit
  await P.page.evaluate(() => om('qsModal')); await P.page.waitForTimeout(450);
  r = await guarded(P.page, () => { cm('qsModal'); sp('exercises'); return document.getElementById('page-exercises').classList.contains('active'); });
  check('freeze: tab switch while a sheet is mid-exit returns', r === true, String(r === HUNG ? 'HUNG > 5 s' : r));
  if (r === HUNG) { await P.ctx.close(); P = await freshPage(); }
  // reopen during the exit still works (token cancel)
  await P.page.waitForTimeout(500);
  await P.page.evaluate(() => om('crModal')); await P.page.waitForTimeout(450);
  await P.page.evaluate(() => { sp('home'); om('crModal'); }); await P.page.waitForTimeout(500);
  check('freeze: reopening a sheet during its exit leaves it open', await P.page.evaluate(() => { const e = document.getElementById('crModal'); return e.classList.contains('open') && !e.classList.contains('sheet-out'); }));
  await P.page.evaluate(() => sp('home')); await P.page.waitForTimeout(500);
  // Escape and Android back with a sheet open
  await P.page.evaluate(() => om('cardOrderModal')); await P.page.waitForTimeout(450);
  await P.page.keyboard.press('Escape');
  r = await guarded(P.page, () => { sp('metrics'); return true; });
  check('freeze: Escape then tab switch returns', r === true, String(r === HUNG ? 'HUNG > 5 s' : r));
  if (r === HUNG) { await P.ctx.close(); P = await freshPage(); }
  await P.page.waitForTimeout(500);
  await P.page.evaluate(() => om('exInfoModal')); await P.page.waitForTimeout(450);
  await P.page.evaluate(() => history.back()); await P.page.waitForTimeout(150);
  r = await guarded(P.page, () => { sp('leaderboard'); return true; });
  check('freeze: Android back then tab switch returns', r === true, String(r === HUNG ? 'HUNG > 5 s' : r));
  if (r === HUNG) { await P.ctx.close(); P = await freshPage(); }
  // native dropdown (select) focused inside a sheet, then the tab switch
  await P.page.evaluate(() => { sp('routines'); openCR(); }); await P.page.waitForTimeout(500);
  const sel = P.page.locator('#crModal select:visible').first();
  if (await sel.count()) { await sel.tap({ timeout: 2000 }).catch(() => {}); await sel.focus(); }
  r = await guarded(P.page, () => { sp('home'); return document.getElementById('page-home').classList.contains('active'); });
  check('freeze: dropdown focused in New Routine, tab switch returns', r === true, String(r === HUNG ? 'HUNG > 5 s' : r));
  // 3-dot pop menu opened by a real tap, then a real nav tap
  await P.page.waitForTimeout(500);
  check('freeze: no page errors', P.errors.length === 0, P.errors.join(' | '));
  await P.ctx.close();
}

// Home > Start Workout > routine > type weight and reps > check > Finish > OK, all real taps.
export async function finishFlowTouch() {
  const { page, ctx, errors } = await freshPage();
  await page.locator('#nav-home').tap(); await page.waitForTimeout(300);
  await page.getByText('Start Workout', { exact: true }).first().tap(); await page.waitForTimeout(700);
  check('finish flow: Start Workout sheet opened by tap', await page.evaluate(() => document.getElementById('qsModal').classList.contains('open')));
  // the routine's start control inside the sheet
  // the sheet opens on group tiles: All routines, then the routine card
  await page.locator(`#qsRoutines [onclick="mgOpen('qs','all')"]`).tap(); await page.waitForTimeout(500);
  await page.locator('#qsRoutines [data-id="r1"]').first().tap(); await page.waitForTimeout(900);
  const onActive = await page.evaluate(() => !!aw && document.getElementById('page-active').classList.contains('active'));
  if (!onActive) { await page.evaluate(() => { if (!aw) startRW('r1'); }); await page.waitForTimeout(800); }
  check('finish flow: routine started from the sheet by tap', onActive, onActive ? '' : 'fell back to startRW()');
  const inputs = page.locator('#page-active input.si');
  await inputs.nth(0).tap(); await inputs.nth(0).fill('185');
  await inputs.nth(1).tap(); await inputs.nth(1).fill('5');
  await page.locator('#page-active [onclick^="togSet(0,0)"]').first().tap(); await page.waitForTimeout(500);
  check('finish flow: set checked by tap (185 x 5 done)', await page.evaluate(() => { const s = aw.exercises[0].sets[0]; return s.done && s.reps === 5 && Math.abs(s.weight * 2.20462 - 185) < 1; }), await page.evaluate(() => JSON.stringify(aw.exercises[0].sets[0])));
  await page.locator('#finBtn').tap(); await page.waitForTimeout(500);
  check('finish flow: Finish asks to confirm', await page.evaluate(() => document.getElementById('confirmModal').classList.contains('open')));
  await page.locator('#cfOk').tap();
  const r = await guarded(page, () => new Promise(res => { const t0 = performance.now(); const tick = () => {
    const fs = document.getElementById('fsModal');
    if (fs.classList.contains('open') && !fs.classList.contains('sheet-out')) return res({ ms: performance.now() - t0, home: document.getElementById('page-home').classList.contains('active') });
    if (performance.now() - t0 > 3000) return res({ timeout: true }); requestAnimationFrame(tick); }; tick(); }));
  check('finish flow: OK does not freeze', r !== HUNG, 'HUNG > 5 s');
  if (r === HUNG) { await ctx.close(); return; }
  check('finish flow: Summary shows on top of Home', !r.timeout && r.home, JSON.stringify(r));
  await page.waitForTimeout(1200);
  check('finish flow: Summary stays up (not closed by the tab switch)', await page.evaluate(() => { const fs = document.getElementById('fsModal'); return fs.classList.contains('open') && !fs.classList.contains('sheet-out'); }));
  const saved = await page.evaluate(() => { const h = gH(); const w = h.find(x => x.name === 'Push Day' && x.exercises.some(e => e.sets.some(s => s.done && s.reps === 5))); return { n: h.length, aw: !!aw, set: w && w.exercises[0].sets[0] }; });
  check('finish flow: workout saved to history (2 workouts, 185 x 5 stored, no live workout left)', saved.n === 2 && !saved.aw && saved.set && saved.set.reps === 5 && Math.abs(saved.set.weight * 2.20462 - 185) < 1, JSON.stringify(saved));
  // close the summary with its own control, then a tab switch works
  await page.evaluate(() => cm('fsModal')); await page.waitForTimeout(500);
  const t = await guarded(page, () => { sp('metrics'); return true; });
  check('finish flow: tab switch after the summary returns', t === true);
  check('finish flow: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}

export const TAB_FREEZE_SUITES = [tabSwitchFreeze, finishFlowTouch];

if (import.meta.url === `file://${process.argv[1]}`) {
  await startServer(); await launch();
  try { for (const s of TAB_FREEZE_SUITES) { try { await s(); } catch (e) { check(`${s.name}: suite crashed`, false, e.stack.split('\n').slice(0, 3).join(' ')); } } }
  finally { await close(); stopServer(); }
  const pass = results.filter(r => r.ok).length;
  console.log(`\n${pass}/${results.length} passed`);
  process.exit(pass === results.length ? 0 : 1);
}
