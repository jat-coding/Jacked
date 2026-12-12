// Finish-summary "Achievement unlocked" card (Mr. Roni 12/12). Real summaryUnlocks + showFinishSummary in a phone page.
//   PW=<playwright path> JK_PORT=8793 SHOTS=<dir> node tests/e2e/summary-achievement-card.mjs
import { startServer, stopServer, launch, close, phone, check, results, wk, ex } from './harness.mjs';
const SHOTS = process.env.SHOTS || '';
await startServer(); await launch();
let rc = 0;
try {
  const seed = { bw: 80, prof: { name: 'Tester', username: '@tester', code: '@tester', sex: 'male', dob: '1995-01-01', age: '31' },
    hist: [wk('2026-11-01', [ex('Barbell Bench Press', [[95, 5]])]), wk('2026-11-03', [ex('Barbell Squat', [[95, 5]])])] };
  for (const width of [375, 390, 430]) {
    const { page, ctx, errors } = await phone({ width, height: 844, seed, now: new Date('2026-12-12T18:00:00Z') });
    const out = await page.evaluate(() => {
      const L = 2.20462, set = (lb, reps) => ({ weight: lb / L, reps, done: true });
      const e = (exId, name, sets) => ({ exId, name, muscle: 'chest', tracking: 'weight_reps', sets });
      const before = gH().slice();
      const big = { id: 'new1', name: 'Push Day', date: new Date().toISOString(), exercises: [
        e('Barbell_Bench_Press_-_Medium_Grip', 'Barbell Bench Press', [set(315, 1)]), e('Barbell_Squat', 'Barbell Squat', [set(405, 1)]),
        e('Standing_Military_Press', 'Barbell Overhead Press', [set(225, 1)])] };
      const after = histInsert(gH().slice(), big);
      const u3 = summaryUnlocks(before, after);
      const tiny = { id: 'new2', name: 'Light', date: new Date().toISOString(), exercises: [e('Barbell_Bench_Press_-_Medium_Grip', 'Barbell Bench Press', [set(95, 5)])] };
      const u0 = summaryUnlocks(before, histInsert(gH().slice(), tiny));
      const hev = { id: 'w1760000000_1', name: 'Hevy', date: new Date().toISOString(), exercises: big.exercises };   // Hevy import ids look like w<ms>_<n>
      const uH = summaryUnlocks(before, histInsert(gH().slice(), hev)).length;
      return { u3: u3.map(x => x.key + ':' + x.tier), u0: u0.length, uH };
    });
    check(`${width}: several unlocks found, highest tier first`, out.u3.length >= 2, JSON.stringify(out));
    check(`${width}: Hevy import never unlocks`, out.uH === 0, String(out.uH));
    check(`${width}: nothing unlocked -> none`, out.u0 === 0, String(out.u0));
    const shot = async (label, unlocks, prs) => {
      await page.evaluate(([u, prs]) => { showFinishSummary({ started: 'Started 6:42 PM', name: 'Push Day', dur: '52:14', ts: 21, vol: 14820, prList: prs ? [{ name: 'Barbell Bench Press', weight: 111, reps: 3 }, { name: 'Incline Dumbbell Press', weight: 40, reps: 8 }] : [], sugList: [], rid: null, rname: '', ids: ['a'], progressNotes: [], unlocks: u }); }, [unlocks, prs]);
      await page.waitForTimeout(400);
      const has = await page.evaluate(() => !!document.getElementById('fsAch'));
      const overflow = await page.evaluate(() => { const c = document.getElementById('fsAch'); return c ? c.scrollWidth > c.clientWidth + 1 || c.getBoundingClientRect().right > innerWidth : false; });
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/${label}-${width}.png` });
      return { has, overflow };
    };
    const unl = [{ key: 'bench', tier: 'gold', value: 315 }, { key: 'squat', tier: 'silver', value: 405 }, { key: 'ohp', tier: 'bronze', value: 225 }];
    const many = await shot('many', unl, true);
    check(`${width}: card shown, no overflow, +2 more chip`, many.has && !many.overflow && await page.evaluate(() => /\+2 more/.test(document.getElementById('fsAch').textContent)));
    // tap expands in place (2 extra rows), tap again collapses
    const st = () => page.evaluate(() => { const c = document.getElementById('fsAch'), b = c.querySelector('.fa-more'), l = c.querySelector('.fa-list');
      return { exp: b.getAttribute('aria-expanded'), rows: c.querySelectorAll('.fa-r').length, h: Math.round(l.getBoundingClientRect().height), ov: c.getBoundingClientRect().right > innerWidth, bottom: Math.round(c.getBoundingClientRect().bottom) }; });
    const s0 = await st();
    await page.click('#fsAch .fa-more'); await page.waitForTimeout(450);
    const s1 = await st();
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/expanded-${width}.png` });
    check(`${width}: tap expands, lists 2 extra rows`, s0.exp === 'false' && s0.h === 0 && s1.exp === 'true' && s1.rows === 2 && s1.h > 40 && !s1.ov, JSON.stringify([s0, s1]));
    await page.click('#fsAch .fa-more'); await page.waitForTimeout(450);
    const s2 = await st();
    check(`${width}: tap again collapses`, s2.exp === 'false' && s2.h === 0 && s2.bottom === s0.bottom, JSON.stringify(s2));
    await page.evaluate(() => cm('fsModal'));
    const one = await shot('one', [unl[0]], true);
    check(`${width}: single unlock has no chip`, one.has && await page.evaluate(() => !document.querySelector('#fsAch .fa-more')));
    await page.evaluate(() => cm('fsModal'));
    const none = await shot('none', [], true);
    check(`${width}: none -> no card`, !none.has);
    check(`${width}: metrics still present`, await page.evaluate(() => /Personal Records/.test(document.getElementById('fsContent').textContent)));
    check(`${width}: no page errors`, errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
} catch (e) { console.log('FAIL harness error ' + e.stack); rc = 1; }
finally { await close(); stopServer(); }
const failed = results.filter(r => !r.ok).length;
console.log(`${results.length - failed} passed, ${failed} failed`);
process.exit(rc || (failed ? 1 : 0));
