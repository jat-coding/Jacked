// Mr. Roni, voice memo 12/19: the 90 min / total-duration auto-finish is gone. ONE rule: 30 minutes after the last
// input (a weight or reps typed, or a set checked) the workout auto-completes and its clock stops at that last input.
// Real taps and typing on the set rows; the wall clock is moved with Playwright's clock and the app's own 1 s timer
// (updWT) does the check, exactly as on the phone.
//   1. 29 min idle after the last input = still open.
//   2. 31 min idle = finished, saved, and its end time / duration is the last input, not the trigger.
//   3. Things that are not input (rest timer +15, rename, reorder save) never restart the idle clock.
//   4. A 3 hour workout with a set every 10 min = never auto-finished, and still open at 3h05.
// Run: PW=<playwright> node tests/e2e/idle-autofinish-30.mjs
import { startServer, stopServer, launch, close, phone, check, results } from './harness.mjs';

const T0 = new Date('2026-12-19T17:00:00-07:00').getTime();
const MIN = 60000;
const cex = [{ id: 'cex1', name: 'Bench Idle', muscle: 'chest', equip: 'Barbell', tracking: 'weight_reps' }];

async function start(page) {
  await page.evaluate(() => {
    startEmpty();
    aw.exercises.push({ exId: 'cex1', name: 'Bench Idle', muscle: 'chest', equip: 'Barbell', tracking: 'weight_reps', sets: [] });
    for (let i = 0; i < 20; i++) aw.exercises[0].sets.push({ weight: 0, reps: 0, done: false });
    renderWS(); saveAW();
  });
  await page.waitForTimeout(200);
}
const at = (page, ms) => page.clock.setFixedTime(new Date(ms));
const tick = page => page.waitForTimeout(1300);   // updWT runs every second
async function typeAndCheck(page, si, w, r) {
  const row = page.locator('#wSession .sr').nth(si);
  const ins = row.locator('input.si');
  await ins.nth(0).fill(String(w));
  await ins.nth(1).fill(String(r));
  await row.locator('button.sd').tap();
  await page.waitForTimeout(80);
}
const state = page => page.evaluate(() => ({ open: !!aw, hist: gH().length, last: gH()[0] || null, touch: awTouch, start: awStart }));

await startServer(); await launch();
try {
  // ---- 1 + 2 + 3: 29 min idle stays open, 31 min finishes at the last input ----
  {
    const { page, ctx, errors } = await phone({ seed: { cex }, now: new Date(T0) });
    await start(page);
    const rows = await page.locator('#wSession .sr').count();
    check('idle30: workout open with set rows to type into', rows >= 3, `rows=${rows}`);
    await at(page, T0 + 2 * MIN); await typeAndCheck(page, 0, 135, 8);
    await at(page, T0 + 5 * MIN); await typeAndCheck(page, 1, 135, 8);
    const LAST = T0 + 5 * MIN;
    let s = await state(page);
    check('idle30: last input recorded at the set check', s.touch === LAST, `touch=${s.touch - T0} start=${s.start - T0}`);
    // Not input: rest timer +15, rename, reorder save. None of these may move the last input.
    await at(page, T0 + 20 * MIN);
    await page.evaluate(() => { adjRest(15); aw.name = 'Renamed'; saveAW(); renderWS(); saveAW(); });
    await tick(page);
    s = await state(page);
    check('idle30: rest timer / rename / save are not input (last input unchanged)', s.touch === LAST, `touch=${(s.touch - T0) / MIN} min`);
    // The old rule finished at 90 min total. Only the idle clock counts now.
    await at(page, LAST + 29 * MIN); await tick(page);
    s = await state(page);
    check('idle30: 29 min after the last input the workout is still open', s.open && s.hist === 0, JSON.stringify({ open: s.open, hist: s.hist }));
    await at(page, LAST + 31 * MIN); await tick(page);
    s = await state(page);
    const last = s.last || {};
    check('idle30: 31 min after the last input it is auto-finished and saved', !s.open && s.hist === 1, JSON.stringify({ open: s.open, hist: s.hist }));
    check('idle30: its end time is the last input, not the trigger', last.endedAt === LAST, `endedAt=${last.endedAt ? (last.endedAt - T0) / MIN : 'none'} min after start`);
    check('idle30: duration = start to last input (05:00)', last.duration === '05:00', String(last.duration));
    check('idle30: both checked sets saved', last.sets === 2, String(last.sets));
    check('idle30: no page errors', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
  // ---- 1b: idle measured from the start when nothing was entered ----
  {
    const { page, ctx, errors } = await phone({ seed: { cex }, now: new Date(T0) });
    await start(page);
    await at(page, T0 + 29 * MIN); await tick(page);
    const a = await state(page);
    await at(page, T0 + 31 * MIN); await tick(page);
    const b = await state(page);
    check('idle30: no input at all, 29 min = open, 31 min = closed (empty one discarded, nothing saved)', a.open && !b.open && b.hist === 0, JSON.stringify({ a: a.open, b: b.open, hist: b.hist }));
    check('idle30 empty: no page errors', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
  // ---- 1c: a typed number alone (no check) is input, and resets the clock ----
  {
    const { page, ctx, errors } = await phone({ seed: { cex }, now: new Date(T0) });
    await start(page);
    await at(page, T0 + 25 * MIN);
    await page.locator('#wSession .sr').nth(0).locator('input.si').nth(0).fill('95');
    await page.waitForTimeout(500);
    await at(page, T0 + 25 * MIN + 29 * MIN); await tick(page);
    const a = await state(page);
    check('idle30: typing a weight (no check) restarts the idle clock: open 29 min later', a.open && a.touch === T0 + 25 * MIN, `open=${a.open} touch=${(a.touch - T0) / MIN}`);
    await at(page, T0 + 25 * MIN + 31 * MIN); await tick(page);
    const b = await state(page);
    check('idle30: ...and 31 min later finished (typed set locked in), end at the typing', !b.open && b.hist === 1 && b.last.endedAt === T0 + 25 * MIN, JSON.stringify({ open: b.open, hist: b.hist, end: b.last && (b.last.endedAt - T0) / MIN }));
    check('idle30 typed: no page errors', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
  // ---- 4: a 3 hour workout with steady inputs never auto-finishes ----
  {
    const { page, ctx, errors } = await phone({ seed: { cex }, now: new Date(T0) });
    await start(page);
    let closedAt = null;
    for (let m = 10, si = 0; m <= 180; m += 10, si++) {
      await at(page, T0 + m * MIN - MIN); await tick(page);   // 9 min after the previous input: the timer looks
      if (!(await state(page)).open) { closedAt = m - 1; break; }
      await at(page, T0 + m * MIN); await typeAndCheck(page, si % 20, 100 + si, 5);
    }
    await at(page, T0 + 185 * MIN); await tick(page);
    const s = await state(page);
    check('idle30: 3 hour workout with a set every 10 min is never auto-finished (open at 3h05)', closedAt === null && s.open && s.hist === 0, JSON.stringify({ closedAt, open: s.open, hist: s.hist }));
    check('idle30: the workout timer reads 3 hours', await page.evaluate(() => document.getElementById('awTimer').textContent) === '185:00', await page.evaluate(() => document.getElementById('awTimer').textContent));
    check('idle30 3h: no page errors', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
} finally { await close(); stopServer(); }
const fails = results.filter(r => !r.ok); console.log(fails.length ? `FAIL ${fails.length} of ${results.length}` : `ALL PASS (${results.length})`); process.exit(fails.length ? 1 : 0);
