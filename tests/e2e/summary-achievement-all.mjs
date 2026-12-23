// Finish summary shows EVERY achievement kind a workout unlocks (Mr. Roni 12/23 follow-up to the 1000 lb flag).
//   PW=<playwright path> JK_PORT=8794 SHOTS=<dir> node tests/e2e/summary-achievement-all.mjs
import { startServer, stopServer, launch, close, phone, check, results, wk, ex, days } from './harness.mjs';
const SHOTS = process.env.SHOTS || '';
await startServer(); await launch();
let rc = 0;
try {
  // Six days in a row (Dec 6-11) and 99 different exercises logged, so one more day / one new exercise crosses the line.
  const many = Array.from({ length: 98 }, (_, i) => ex('Made Up Lift ' + i, [[50, 5]], 'weight_reps', 'made_up_' + i));
  const hist = [wk('2026-10-01', many), ...days('2026-12-06', 6).map(d => wk(d, [ex('Barbell Bench Press', [[95, 5]])]))];
  const seed = { bw: 80, prof: { name: 'Tester', username: '@tester', code: '@tester', sex: 'male', dob: '1995-01-01', age: '31' }, hist };
  for (const width of [375, 390, 430]) {
    const { page, ctx, errors } = await phone({ width, height: 844, seed, now: new Date('2026-12-12T18:00:00Z') });
    const out = await page.evaluate(() => {
      const L = 2.20462, set = (lb, reps) => ({ weight: lb / L, reps, done: true });
      const e = (exId, name, sets) => ({ exId, name, muscle: 'chest', tracking: 'weight_reps', sets });
      const before = gH().slice(), mbBefore = JSON.stringify(S.g('monthBadges') || null), jkBefore = document.documentElement.hasAttribute('data-jacked');
      // His Big 3 day, done on day 7 of the streak, with a brand-new exercise (100th) and 7 PRs.
      const b3 = { id: 'big3', name: 'Big 3', date: new Date().toISOString(), prCount: 7, exercises: [
        e('Barbell_Bench_Press_-_Medium_Grip', 'Bench Press (barbell, med grip)', [set(315, 3)]), e('Barbell_Full_Squat', 'Full Squat (barbell)', [set(365, 2)]),
        e('Barbell_Deadlift', 'Deadlift (barbell)', [set(375, 1)])] };
      const after = histInsert(gH().slice(), b3);
      const u = summaryUnlocks(before, after);
      const again = { ...b3, id: 'big3b', date: new Date(Date.now() + 3600e3).toISOString() };
      const u2 = summaryUnlocks(after, histInsert(after.slice(), again));
      const mbAfter = JSON.stringify(S.g('monthBadges') || null);
      return { keys: u.map(x => x.key), again: u2.map(x => x.key), mbAfter, mbBefore, jacked: document.documentElement.hasAttribute('data-jacked'), jkBefore };
    });
    const k = out.keys;
    check(`${width}: Big 3 day pops the 1000lb Club`, k.includes('club'), JSON.stringify(k));
    check(`${width}: pops Consistency-Maxing (7th day in a row)`, k.includes('consistency'), JSON.stringify(k));
    check(`${width}: pops Variety-Maxing (100th exercise)`, k.includes('variety'), JSON.stringify(k));
    check(`${width}: pops PR-Maxing (7 PRs in a week)`, k.includes('pr'), JSON.stringify(k));
    check(`${width}: tier unlocks still there (Bench-Maxing)`, k.includes('bench'), JSON.stringify(k));
    check(`${width}: 1000lb Club stays first`, k[0] === 'club', JSON.stringify(k));
    check(`${width}: a repeat workout pops none of the one-time badges again`, !out.again.some(x => ['club', 'variety', 'consistency', 'pr'].includes(x)), JSON.stringify(out.again));
    check(`${width}: the compare writes nothing (month record, gold theme)`, out.mbAfter === out.mbBefore && out.jacked === out.jkBefore, out.mbBefore + ' -> ' + out.mbAfter);
    // Card: every kind renders with its own icon and a plain detail line, no overflow.
    const all = [{ key: 'jacked', tier: null, d: 'All required badges earned' }, { key: 'club', tier: 'gold', value: 1055 }, { key: 'bench', tier: 'gold', value: 315 },
      { key: 'variety', tier: null, d: '100 different exercises logged' }, { key: 'pr', tier: null, d: '7 PRs in one week' }, { key: 'consistency', tier: null, d: '7 days in a row' },
      { key: 'challenge', tier: null, d: 'Legs trained this month', color: '#20d3c2' }, { key: 'comeback', tier: null, d: 'Monthly · 16 days trained' }];
    await page.evaluate(u => showFinishSummary({ started: 'Started 6:42 PM', name: 'Big 3', dur: '52:14', ts: 6, vol: 4000, prList: [], sugList: [], rid: null, rname: '', ids: ['a'], progressNotes: [], unlocks: u }), all);
    await page.waitForTimeout(400);
    await page.click('#fsAch .fa-h'); await page.waitForTimeout(450);
    const card = await page.evaluate(() => { const c = document.getElementById('fsAch'); return { t: c.textContent, rows: c.querySelectorAll('.fa-r').length, svgs: c.querySelectorAll('.fa-ic svg').length,
      ov: [...c.querySelectorAll('.fa-r,.fa-tx')].some(x => x.getBoundingClientRect().right > innerWidth + 1), top: Math.round(c.getBoundingClientRect().top), titleTop: Math.round([...document.querySelectorAll('#fsContent div')].find(d => d.textContent === 'Big 3').getBoundingClientRect().top) }; });
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/all-kinds-${width}.png`, fullPage: true });
    check(`${width}: card leads with Jacked, '8 achievements unlocked' opens to every kind`, /Jacked/.test(card.t) && /8 achievements unlocked/i.test(card.t) && !/see all achievements/i.test(card.t) && card.rows === 7 &&
      ['1000lb Club', 'Bench-Maxing', 'Variety-Maxing', 'PR-Maxing', 'Consistency-Maxing', 'Challenge-Maxing', 'Comeback-Maxing'].every(n => card.t.includes(n)), JSON.stringify(card));
    check(`${width}: every row has an icon, nothing off screen`, card.svgs === 8 && !card.ov, JSON.stringify(card));
    check(`${width}: card sits at the top, above the workout title`, card.top < card.titleTop, JSON.stringify(card));
    check(`${width}: no page errors`, errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
} catch (e) { console.log('FAIL harness error ' + e.stack); rc = 1; }
finally { await close(); stopServer(); }
const failed = results.filter(r => !r.ok).length;
console.log(`${results.length - failed} passed, ${failed} failed`);
process.exit(rc || (failed ? 1 : 0));
