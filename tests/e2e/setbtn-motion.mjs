// Add Set / - Set motion (Mr. Roni, 2026-12-02: the two buttons animate differently, iOS differs from the PWA).
// Samples, on every animation frame, the y of the Add Set and the minus Set button while a set is added and removed,
// in the live workout card and in the Edit Workout sheet. Pass criteria: the two buttons' y offsets match on every
// frame, the motion runs over the shared SET_MOTION duration (not a one-frame snap), and the minus button is always present.
// Run: PW=<node_modules/playwright> node tests/e2e/setbtn-motion.mjs [slow-factor] > frames.json-ish on stdout
import { startServer, stopServer, launch, close, phone, check, wk, ex } from './harness.mjs';
const SLOW = Number(process.argv[2] || 1);

async function sample(page, where, act) {
  return page.evaluate(async ([where, act, slow]) => {
    const q = where === 'live' ? '#eb0 button[onclick^="addSet"], #eb0 button[onclick^="removeSet"]' : '#weContent button[onclick^="weAddSet"], #weContent button[onclick^="weRemoveSet"]';
    const frames = []; let on = true; const t0 = performance.now();
    const pos = () => { const b = [...document.querySelectorAll(q)]; return b.length < 2 ? null : [b[0].getBoundingClientRect().top, b[1].getBoundingClientRect().top, b[0].getBoundingClientRect().height, b[1].getBoundingClientRect().height]; };
    const loop = () => { if (!on) return; const p = pos(); frames.push([performance.now() - t0, p]); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
    await new Promise(r => setTimeout(r, 100));
    const tClick = performance.now() - t0;
    (act === 'add' ? (where === 'live' ? () => addSet(0) : () => weAddSet(0)) : (where === 'live' ? () => removeSet(0) : () => weRemoveSet(0)))();
    await new Promise(r => setTimeout(r, 450 * slow));
    on = false; return { tClick, frames };
  }, [where, act, SLOW]);
}
function summarize(name, s) {
  const f = s.frames.filter(([t]) => t >= s.tClick - 20);
  const valid = f.filter(([, p]) => p);
  const maxDy = Math.max(...valid.map(([, p]) => Math.abs(p[0] - p[1])));
  const maxDh = Math.max(...valid.map(([, p]) => Math.abs(p[2] - p[3])));
  const ys = valid.map(([, p]) => p[0]); const moving = valid.filter((_, i) => i && Math.abs(ys[i] - ys[i - 1]) > 0.01);
  const dur = moving.length ? moving[moving.length - 1][0] - moving[0][0] : 0;
  const total = Math.abs(ys[ys.length - 1] - ys[0]);
  console.log(`${name}: frames=${valid.length} missingButton=${f.length - valid.length} maxDy=${maxDy.toFixed(3)}px maxDheight=${maxDh.toFixed(2)}px movingFrames=${moving.length} motion=${dur.toFixed(0)}ms travel=${total.toFixed(1)}px`);
  return { maxDy, maxDh, movingFrames: moving.length, dur, missing: f.length - valid.length };
}

await startServer(); await launch();
const out = {};
try {
  const { page, ctx, errors } = await phone({ seed: { hist: [wk('2026-09-10', [ex('Barbell Bench Press', [[185, 5], [185, 5], [185, 5]])])] } });
  await page.waitForFunction(() => dbLoaded, null, { timeout: 30000 });
  await page.evaluate(() => { startEmpty(); addExToWorkout('Barbell_Bench_Press_-_Medium_Grip'); aw.exercises[0].sets = [{ weight: 135, reps: 8, done: true }, { weight: 135, reps: 8, done: true }, { weight: 0, reps: 0, done: false }]; renderWS(); });
  await page.waitForTimeout(500);
  for (const act of ['add', 'remove', 'add', 'remove']) out['live-' + act] = summarize('live ' + act, await sample(page, 'live', act));
  // down to one set: the minus button must still be laid out (dimmed), not appear/disappear
  await page.evaluate(() => { aw.exercises[0].sets = aw.exercises[0].sets.slice(0, 2); renderWS(); });
  await page.waitForTimeout(400);
  out['live-2to1'] = summarize('live 2->1', await sample(page, 'live', 'remove'));
  out['live-1to2'] = summarize('live 1->2', await sample(page, 'live', 'add'));
  // Edit Workout sheet
  await page.evaluate(() => { aw = null; openWE(gH()[0].id); });
  await page.waitForTimeout(500);
  for (const act of ['add', 'remove', 'add', 'remove']) out['edit-' + act] = summarize('edit ' + act, await sample(page, 'edit', act));
  
  check('no page errors', errors.length === 0, errors.join('|'));
  await ctx.close();
} finally { await close(); stopServer(); }
console.log('RESULT ' + JSON.stringify(out));
