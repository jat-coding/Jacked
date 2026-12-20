// Jacked PWA browser suite: regression checks for the core flows plus the
// 2026-09-24 changes (tap-to-clear set inputs, monthly Coward-Maxing,
// Consistency-Maxing, Jacked). Screenshots go to $SHOTS (default /tmp/jk16/shots).
import fs from 'fs';
import { startServer, stopServer, launch, close, phone, check, results, wk, ex, days, LB, URL, pngPixel } from './harness.mjs';
import { LIVE_SUITES } from './live.mjs';
import { SUGGESTED_SUITES } from './suggested-pr.mjs';
import { AUTH_FLOW_SUITES } from './auth-flow.mjs';
import { STANDALONE_GAP_SUITES } from './standalone-gap.mjs';
import { WEEKLY_REVIEW_SUITES } from './weekly-review-fixes.mjs';
import { HIGH_FINDINGS_SUITES } from './high-findings.mjs';
import { EXERCISE_PHOTO_SUITES } from './exercise-photos-mirror.mjs';
import { NAV_OVERLAP_SUITES } from './nav-overlap.mjs';
import { BW_DEFAULT_SUITES } from './bw-default.mjs';
import { PASSWORD_RESET_SUITES } from './password-reset.mjs';
import { ROUTINE_MERGE_SUITES } from './routine-merge.mjs';
import { METRICS_NONCORE_SUITES } from './metrics-noncore.mjs';
import { SUPERSET_PICK_SUITES } from './superset-pick.mjs';
import { TAB_FREEZE_SUITES } from './tab-switch-freeze.mjs';
const SHOTS = process.env.SHOTS || '/tmp/jk16/shots';
fs.mkdirSync(SHOTS, { recursive: true });
const badges = page => page.evaluate(() => computeBadges().map(b => ({ name: b.name, earned: b.earned, tier: b.tier || null, desc: b.desc, detail: b.detail })));
const badge = async (page, n) => (await badges(page)).find(b => b.name === n);
const fmtClockT = m => { const t = Math.round(m * 60); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
const SEP15 = new Date('2026-09-15T12:00:00-06:00');
// Sep 2026 monthly badges already done, so the all-gold seed can hold Jacked (it needs the Monthly-reset badges too).
const MB_SEP = { '2026-09': { group: 'biceps', target: 4, done: true, comeback: true } };

async function regression() {
  // Boot, every tab renders, no page errors.
  const { page, ctx, errors } = await phone({ seed: { hist: [wk('2026-09-10', [ex('Barbell Bench Press', [[185, 5]])])] }, now: SEP15 });
  for (const t of ['home', 'routines', 'exercises', 'metrics', 'leaderboard']) {
    await page.evaluate(t => sp(t), t);
    await page.waitForTimeout(150);
    check(`regression: ${t} tab renders`, await page.locator('#page-' + t).isVisible());
  }
  check('regression: Achievements card lists 14 badges', (await badges(page)).length === 14, String((await badges(page)).length));
  const lb = await page.evaluate(() => yourStats().badges);
  check('regression: leaderboard badge count = earned count', lb === (await badges(page)).filter(b => b.earned).length);
  const shared = await page.evaluate(() => myBadgeList().map(b => b.n));
  check('regression: synced badge list matches earned', shared.length === lb);
  check('regression: no page errors while browsing tabs', errors.length === 0, errors.join(' | '));
  await ctx.close();
}

async function workoutFlow() {
  // Start a routine, log a set by typing, finish, confirm history + PR.
  const cex = [{ id: 'cex1', name: 'Barbell Bench Press', muscle: 'chest', equip: 'barbell', tracking: 'weight_reps', category: 'strength', notes: '', images: [], _c: true }];
  const { page, ctx, errors } = await phone({ seed: { cex, routines: [{ id: 'r1', name: 'Push', desc: '', exercises: ['cex1'] }] } });
  await page.evaluate(() => startRW('r1'));
  const w = page.locator('#wSession input.si').nth(0), r = page.locator('#wSession input.si').nth(1);
  await w.tap(); await page.keyboard.type('135');
  await r.tap(); await page.keyboard.type('8');
  await page.locator('#wSession .sd').first().tap();
  const st = await page.evaluate(() => aw.exercises[0].sets[0]);
  check('workout: typed weight/reps stored', Math.round(st.weight * LB) === 135 && st.reps === 8 && st.done, JSON.stringify(st));
  await page.evaluate(() => { cm('restModal'); finishW(true); });
  await page.waitForTimeout(300);
  const h = await page.evaluate(() => gH());
  check('workout: finish saves to history', h.length === 1 && h[0].exercises[0].sets[0].reps === 8);
  const pr = await page.evaluate(() => gPR()['cex1']);
  check('workout: PR committed on finish', pr && pr.reps === 8, JSON.stringify(pr));
  check('workout: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}

async function tapToClear() {
  const cex = [{ id: 'cex1', name: 'Barbell Bench Press', muscle: 'chest', equip: 'barbell', tracking: 'weight_reps', category: 'strength', notes: '', images: [], _c: true },
               { id: 'cex2', name: 'Plank', muscle: 'core', equip: 'none', tracking: 'duration', category: 'strength', notes: '', images: [], _c: true }];
  const { page, ctx, errors } = await phone({ seed: { cex, routines: [{ id: 'r1', name: 'Push', desc: '', exercises: ['cex1', 'cex2'] }] } });
  await page.evaluate(() => startRW('r1'));
  const w = page.locator('#wSession input.si').nth(0), r = page.locator('#wSession input.si').nth(1);
  await w.tap(); await page.keyboard.type('100'); await r.tap(); await page.keyboard.type('10');
  await page.locator('#awName').tap();                       // blur
  const ph0 = await w.evaluate(el => el.placeholder);
  // 1) focus clears and shows the old value as placeholder
  await w.tap();
  const f = await w.evaluate(el => ({ v: el.value, ph: el.placeholder, im: el.getAttribute('inputmode') }));
  check('tap-to-clear: focus empties weight box', f.v === '', JSON.stringify(f));
  check('tap-to-clear: old weight shown as placeholder', f.ph === '100', JSON.stringify(f));
  check('tap-to-clear: numeric keypad kept (inputmode=decimal)', f.im === 'decimal');
  await page.screenshot({ path: `${SHOTS}/1-cleared-input.png` });
  // 2) blur with nothing typed restores, state untouched
  await page.locator('#awName').tap();
  const b = await w.evaluate(el => ({ v: el.value, ph: el.placeholder }));
  const s1 = await page.evaluate(() => aw.exercises[0].sets[0]);
  check('tap-to-clear: blur with nothing typed restores value', b.v === '100' && Math.round(s1.weight * LB) === 100, JSON.stringify(b));
  check('tap-to-clear: placeholder goes back to what it was before focus', b.ph === ph0, `${b.ph} vs ${ph0}`);
  // 3) typed then erased -> still restores old value in STATE (never saves 0)
  await r.tap(); await page.keyboard.type('7'); await page.keyboard.press('Backspace');
  await page.locator('#awName').tap();
  const s2 = await page.evaluate(() => aw.exercises[0].sets[0]);
  check('tap-to-clear: type-then-erase restores old reps (no accidental 0)', s2.reps === 10 && (await r.inputValue()) === '10', JSON.stringify(s2));
  // 4) typed value saves, starting from empty (no "10" prefix)
  await r.tap(); await page.keyboard.type('12'); await page.locator('#awName').tap();
  const s3 = await page.evaluate(() => aw.exercises[0].sets[0]);
  check('tap-to-clear: typed value saves from an empty field', s3.reps === 12 && (await r.inputValue()) === '12', JSON.stringify(s3));
  // 5) an empty set keeps its suggestion placeholder on focus
  await page.locator('#wSession button', { hasText: '+ Add Set' }).first().tap();
  const w2 = page.locator('#wSession input.si').nth(2);
  await w2.tap();
  check('tap-to-clear: empty new set still shows the suggestion placeholder', (await w2.evaluate(el => el.placeholder)) === '100');
  await page.locator('#awName').tap();
  check('tap-to-clear: empty field stays empty after blur', (await w2.inputValue()) === '');
  // 6) duration box (same column) behaves the same
  const d = page.locator('#wSession .card, #wSession > div').filter({ hasText: 'Plank' }).locator('input.si').first();
  await d.tap(); await page.keyboard.type('45'); await page.locator('#awName').tap();
  await d.tap();
  const dv = await d.evaluate(el => ({ v: el.value, ph: el.placeholder }));
  await page.locator('#awName').tap();
  check('tap-to-clear: duration box clears too and restores', dv.v === '' && dv.ph === '45' && (await d.inputValue()) === '45', JSON.stringify(dv));
  // 7) non-set inputs (plate calculator) are NOT cleared
  await page.evaluate(() => { const i = document.getElementById('bwInput'); i.value = '180'; });
  await page.evaluate(() => { const i = document.getElementById('bwInput'); i.dispatchEvent(new FocusEvent('focusin', { bubbles: true })); });
  check('tap-to-clear: body-weight field is left alone', (await page.evaluate(() => document.getElementById('bwInput').value)) === '180');
  // 8) history editor: finish, open edit, same behaviour + save
  await page.evaluate(() => { cm('restModal'); aw.exercises.forEach(e => e.sets.forEach(s => s.done = true)); finishW(true); });
  await page.waitForTimeout(300);
  const id = await page.evaluate(() => gH()[0].id);
  await page.evaluate(() => cm('fsModal'));
  await page.evaluate(id => openWE(id), id);
  const er = page.locator('#weContent input.si').nth(1);
  await er.tap();
  const ev = await er.evaluate(el => ({ v: el.value, ph: el.placeholder }));
  check('tap-to-clear: history editor clears + shows old reps', ev.v === '' && ev.ph === '12', JSON.stringify(ev));
  await page.locator('#weName').tap();
  check('tap-to-clear: history editor restores on blur', (await er.inputValue()) === '12');
  await er.tap(); await page.keyboard.type('9'); await page.locator('#weName').tap();
  await page.evaluate(() => saveWE());
  check('tap-to-clear: history editor typed value saves', (await page.evaluate(() => gH()[0].exercises[0].sets[0].reps)) === 9);
  check('tap-to-clear: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}

async function coward() {
  const run = async (label, dates, now, want) => {
    const { page, ctx } = await phone({ seed: { hist: dates.map(d => wk(d)) }, now });
    const b = await badge(page, 'Coward-Maxing');
    check(`coward: ${label}`, b.earned === want, `earned=${b.earned}`);
    await ctx.close();
  };
  const daily = (a, b) => days(a, (new Date(b) - new Date(a)) / 864e5 + 1);
  await run('7 days off inside the month (Sep 2-8) -> earned', ['2026-09-01', ...daily('2026-09-09', '2026-09-14')], SEP15, true);
  await run('6 days off inside the month -> not earned', ['2026-09-01', ...daily('2026-09-08', '2026-09-14')], SEP15, false);
  await run('layoff straddling Aug/Sep (only 2 days in Sep) -> not earned (quarter rule would have)', ['2026-08-25', ...daily('2026-09-03', '2026-09-14')], SEP15, false);
  await run('ongoing layoff: last workout Sep 7, today Sep 15 -> earned', ['2026-09-07'], SEP15, true);
  await run('ongoing layoff: last workout Sep 8, today Sep 15 -> not yet', ['2026-09-08'], SEP15, false);
  await run('month rollover clears it: Sep lapse, today Oct 3', ['2026-09-01', '2026-09-20', '2026-10-01', '2026-10-02'], new Date('2026-10-03T12:00:00-06:00'), false);
  await run('month rollover: 7 off in Oct counts', ['2026-09-30'], new Date('2026-10-09T12:00:00-06:00'), true);
  await run('brand-new account, one workout today -> not earned', ['2026-09-15'], SEP15, false);
  await run('first workout mid-month: days before it do not count', ['2026-09-12', '2026-09-13', '2026-09-14'], SEP15, false);
  // Cardio-Maxing kept its quarterly window
  const { page, ctx } = await phone({ seed: { hist: [wk('2026-07-05', [ex('Run', [[1, 6]], 'distance')])] }, now: SEP15 });
  check('coward: Cardio-Maxing still quarterly (July run counts in Sep)', (await badge(page, 'Cardio-Maxing')).tier === 'gold');
  await ctx.close();
}

async function consistency() {
  const run = async (label, hist, want) => {
    const { page, ctx } = await phone({ seed: { hist }, now: SEP15 });
    const b = await badge(page, 'Consistency-Maxing');
    check(`consistency: ${label}`, b.earned === want, `earned=${b.earned} ${b.desc}`);
    await ctx.close();
  };
  await run('7 consecutive days -> earned', days('2026-08-01', 7).map(d => wk(d)), true);
  await run('6 consecutive days -> not earned', days('2026-08-01', 6).map(d => wk(d)), false);
  await run('gap: 6 days, 1 off, 1 more -> not earned', [...days('2026-08-01', 6), '2026-08-08'].map(d => wk(d)), false);
  await run('two workouts same day do not count as two days (6 distinct days, 7 workouts)', [...days('2026-08-01', 6).map(d => wk(d)), wk('2026-08-06', [], { hour: 18 })], false);
  await run('two workouts on one day inside a 7-day run -> earned', [...days('2026-08-01', 7).map(d => wk(d)), wk('2026-08-03', [], { hour: 19 })], true);
  await run('late-night local workouts use local dates (23:00 Denver = next day UTC)', days('2026-08-01', 7).map(d => wk(d, [], { hour: 23 })), true);
  await run('3-month reset: streak back in June (over 3 months ago), nothing since -> not earned', [...days('2026-06-01', 7), '2026-09-14'].map(d => wk(d)), false);
  await run('3-month reset: streak in July (inside 3 months) -> earned', [...days('2026-07-01', 7), '2026-09-14'].map(d => wk(d)), true);
  // Not a duplicate of PR-Maxing: 7 days in a row with no PRs earns Consistency only
  const { page, ctx } = await phone({ seed: { hist: days('2026-08-01', 7).map(d => wk(d)) }, now: SEP15 });
  check('consistency: differs from PR-Maxing (no PRs -> PR-Maxing locked)', (await badge(page, 'PR-Maxing')).earned === false && (await badge(page, 'Consistency-Maxing')).earned === true);
  await ctx.close();
}

async function prMaxing() {
  const run = async (label, hist, want) => {
    const { page, ctx } = await phone({ seed: { hist }, now: SEP15 });
    const b = await badge(page, 'PR-Maxing');
    check(`pr-maxing: ${label}`, b.earned === want, `earned=${b.earned} ${b.desc}`);
    await ctx.close();
  };
  const prWk = (d, pr) => Object.assign(wk(d), { prCount: pr });

  await run('7 PRs across 6 days inside one rolling week (not 7 consecutive 1-PR days) -> earned',
    [prWk('2026-08-01', 2), prWk('2026-08-02', 1), prWk('2026-08-03', 1), prWk('2026-08-04', 1), prWk('2026-08-05', 1), prWk('2026-08-06', 1)], true);

  await run('6 PRs in a rolling week -> not earned',
    [prWk('2026-08-01', 1), prWk('2026-08-02', 1), prWk('2026-08-03', 1), prWk('2026-08-04', 1), prWk('2026-08-05', 1), prWk('2026-08-06', 1)], false);

  await run('7 PRs scattered oddly across a rolling week, split over two separate weeks -> not earned (each window alone is short)',
    [prWk('2026-08-01', 3), prWk('2026-08-09', 4)], false);

  {
    // A single workout with 2 PRs plus 5 more scattered across the window still totals correctly (7, not just "some" number).
    const hist = [prWk('2026-08-01', 2), prWk('2026-08-02', 1), prWk('2026-08-04', 1), prWk('2026-08-05', 1), prWk('2026-08-06', 1), prWk('2026-08-07', 1)];
    const { page, ctx } = await phone({ seed: { hist }, now: SEP15 });
    const b = await badge(page, 'PR-Maxing');
    check('pr-maxing: one 2-PR workout + 5 scattered 1-PR workouts in the window totals to 7 -> earned, desc shows 7',
      b.earned === true && /best: 7 PRs? in 7 days/.test(b.desc), JSON.stringify(b));
    await ctx.close();
  }

  {
    // PRs older than 3 months (before 2026-06-15, the cutoff for "now" = Sep 15) don't count toward the total.
    const hist = [prWk('2026-05-01', 2), prWk('2026-05-02', 1), prWk('2026-05-03', 1), prWk('2026-05-04', 1), prWk('2026-05-05', 1), prWk('2026-05-06', 1)];
    const { page, ctx } = await phone({ seed: { hist }, now: SEP15 });
    const b = await badge(page, 'PR-Maxing');
    check('pr-maxing: 7 PRs in a rolling week more than 3 months ago -> not earned, outside the 3-month window', b.earned === false, JSON.stringify(b));
    await ctx.close();
  }
}

function allGoldHistory({ pullReps = 35 } = {}) {
  const h = [];
  // 7 straight days, each with a PR -> PR-Maxing + Consistency-Maxing
  days('2026-09-01', 7).forEach(d => h.push(wk(d, [], { pr: true })));
  // Big lifts in one workout: bench 315x1, squat 470x5, deadlift 405x1 -> 1000lb club, bench gold, leg gold @180bw
  // (sourced Elite is 465 lb @ 180 lb body weight, 2026-10-06). pullReps=35 and 95 push-ups clear the
  // rebalanced (midpoint-Silver) Gold lines at this profile (180 lb, no sex/age -> pull-up 28, push-up 83)
  // with comfortable margin, 2026-10-21.
  h.push(wk('2026-09-08', [ex('Barbell Bench Press', [[315, 1]]), ex('Barbell Squat', [[470, 5]]), ex('Barbell Deadlift', [[405, 1]]),
    ex('Barbell Overhead Press', [[185, 5]]), ex('Pull-up', [[0, pullReps]], 'bodyweight_reps'), ex('Push-up', [[0, 95]], 'bodyweight_reps'),
    ex('Run', [[1, 6]], 'distance')]));
  // Variety: 100 distinct exercises
  const many = []; for (let i = 0; i < 100; i++) many.push(ex('Var ' + i, [[20, 5]], 'weight_reps', 'var' + i));
  h.push(wk('2026-09-09', many));
  // keep training daily so Coward-Maxing is NOT earned (proves it isn't required either way)
  days('2026-09-10', 5).forEach(d => h.push(wk(d)));
  return h;
}

async function jacked() {
  const seed = (o) => ({ hist: allGoldHistory(o), bw: 180 / LB, monthBadges: MB_SEP });
  {
    const { page, ctx } = await phone({ seed: seed(), now: SEP15 });
    const bs = await badges(page);
    const j = bs.find(b => b.name === 'Jacked');
    const missing = bs.filter(b => !b.earned && b.name !== 'Jacked' && b.name !== 'Coward-Maxing').map(b => b.name);
    check('jacked: unlocked with every badge earned + all tiers gold', j.earned, `missing=${missing} ${j.desc}`);
    check('jacked: Coward-Maxing not required (it is locked here)', bs.find(b => b.name === 'Coward-Maxing').earned === false);
    check('jacked: needs 10 (6 tiered + PR + Consistency + Challenge + Comeback), permanent ones not counted', /10 \/ 10 badges earned · 6 \/ 6 at Gold/.test(j.detail) && !/\d+ \/ \d+/.test(j.desc), j.detail + ' | ' + j.desc);
    check('jacked: all six tiered badges gold', bs.filter(b => b.tier).every(b => b.tier === 'gold') && bs.filter(b => b.tier).length === 6);
    // Tap-to-expand (Mr. Roni, 2026-10-21): tapping a reached tier shows the exact logged set that earned it, not
    // just the aggregate best on the row. Bench Gold here comes from the single 315x1 on 2026-09-08.
    await page.evaluate(() => badgeInfo('Bench-Maxing')); await page.waitForTimeout(150);
    const goldRow = page.locator('#badgeFullBody .bf-tier.on');
    check('tap-detail: the Gold row is tappable (reached tier)', await goldRow.evaluate(el => el.classList.contains('tap')));
    await goldRow.click(); await page.waitForTimeout(150);
    const xp = page.locator('#badgeFullBody #tierxp-bench-gold');
    check('tap-detail: expands in place on tap', await xp.isVisible());
    const xpTxt = await xp.innerText();
    check('tap-detail: shows the specific set -- date, exercise, actual weight/reps (not just the aggregate best)', /Sep 8, 2026/.test(xpTxt) && /Barbell Bench Press/i.test(xpTxt) && /315/.test(xpTxt) && /1 rep/.test(xpTxt), xpTxt);
    await goldRow.click(); await page.waitForTimeout(150);
    check('tap-detail: tapping again collapses it', !(await xp.isVisible()));
    await page.evaluate(() => sp('metrics'));
    await page.waitForTimeout(200);
    await page.locator('#page-metrics').getByText('Achievements').first().scrollIntoViewIfNeeded();
    await ctx.close();
  }
  {
    // Any tier counts now (Mr. Roni, 2026-10-21): Gold is no longer required for Jacked. 15 reps lands on
    // Bronze under the rebalanced (midpoint-Silver) ladder at this profile (13/21/28) -- still non-gold,
    // still non-null, which is the actual rule being demonstrated.
    const { page, ctx } = await phone({ seed: seed({ pullReps: 15 }), now: SEP15 });
    const bs = await badges(page);
    check('jacked: any-tier rule -- pull-ups only Bronze still earns it', bs.find(b => b.name === 'Pull-up-Maxing').tier === 'bronze' && bs.find(b => b.name === 'Jacked').earned === true, JSON.stringify(bs.find(b => b.name === 'Jacked')));
    await ctx.close();
  }
  {
    // A tier that's not earned at all (not even Bronze) still locks Jacked -- only Gold-specifically is no longer required.
    const noPull = allGoldHistory().map(w => ({ ...w, exercises: (w.exercises || []).filter(e => e.exId !== 'Pullups') }));
    const { page, ctx } = await phone({ seed: { hist: noPull, bw: 180 / LB, monthBadges: MB_SEP }, now: SEP15 });
    const bs = await badges(page);
    check('jacked: still locked when a required badge is not earned at any tier', bs.find(b => b.name === 'Pull-up-Maxing').tier === null && bs.find(b => b.name === 'Jacked').earned === false, JSON.stringify(bs.find(b => b.name === 'Jacked')));
    await ctx.close();
  }
  {
    // Permanent badges are not required: only the Monthly-reset and 3-month-reset badges gate Jacked (PR and Consistency are 3-month now).
    const h = [...days('2026-09-01', 7).map(d => wk(d, [], { pr: true })), wk('2026-09-12', [ex('Barbell Bench Press', [[315, 1]]), ex('Barbell Squat', [[470, 5]]), ex('Barbell Overhead Press', [[185, 5]]), ex('Pull-up', [[0, 20]], 'bodyweight_reps'), ex('Push-up', [[0, 80]], 'bodyweight_reps'), ex('Run', [[1, 6]], 'distance')])];
    const { page, ctx } = await phone({ seed: { hist: h, bw: 180 / LB, monthBadges: MB_SEP }, now: SEP15 });
    const bs = await badges(page);
    const perm = ['1000lb Club', 'Variety-Maxing'].map(n => bs.find(b => b.name === n).earned);
    check('jacked: earned with NO permanent badge (3-month + monthly only)', bs.find(b => b.name === 'Jacked').earned === true && perm.every(x => x === false), JSON.stringify({ perm, j: bs.find(b => b.name === 'Jacked') }));
    await page.evaluate(() => badgeInfo('Jacked'));
    const txt = await page.locator('#badgeFullBody').innerText();
    check('popup: Jacked how-to names the groups, not each badge', /Monthly reset/.test(txt) && /3-month reset/.test(txt) && /Permanent badges are not needed/.test(txt) && !/Bench, Shoulder/.test(txt), txt);
    await ctx.close();
    const m = await phone({ seed: { hist: h, bw: 180 / LB }, now: SEP15 });
    check('jacked: locked when the monthly badges are not earned', (await badge(m.page, 'Jacked')).earned === false);
    await m.ctx.close();
  }
  {
    // Coward-Maxing locks Jacked: every badge otherwise earned, then a 14-day layoff inside the month.
    const { page, ctx } = await phone({ seed: seed(), now: new Date('2026-09-29T12:00:00-06:00') });
    const bs = await badges(page);
    check('jacked: locked while Coward-Maxing is held', bs.find(b => b.name === 'Coward-Maxing').earned === true && bs.find(b => b.name === 'Jacked').earned === false, JSON.stringify(bs.filter(b => !b.earned).map(b => b.name)));
    await page.evaluate(() => badgeInfo('Jacked'));
    const txt = await page.locator('#badgeFullBody').innerText();
    check('popup: Jacked says Coward-Maxing locks it', /locked by Coward-Maxing/i.test(txt) && /cannot have Coward-Maxing/i.test(txt), txt);
    const coward = bs.find(b => b.name === 'Coward-Maxing');
    check('metrics row: Coward description has no "resets monthly"', !/resets monthly/i.test(coward.desc), coward.desc);
    await ctx.close();
  }
  {
    // Leaderboard crown: previous calendar month's top weight lifted, next to the name with a gilded row.
    const aug = wk('2026-08-12', [ex('Barbell Bench Press', [[185, 5]])]); aug.totalVolume = 10000;
    // mYm: numbers published this month by a v1.10.58+ build (monthOf ignores unstamped totals).
    const friends = [{ id: '@bob', code: '@bob', name: 'Bob', username: '@bob', pmVol: 50000, mYm: '2026-09' }, { id: '@amy', code: '@amy', name: 'Amy', username: '@amy', pmVol: 20000, mYm: '2026-09' }];
    const { page, ctx, errors } = await phone({ seed: { hist: [aug], friends }, now: SEP15 });
    await page.evaluate(() => { sp('leaderboard'); renderLB(); });
    await page.waitForTimeout(200);
    const crowned = await page.evaluate(() => [...crownCodes()]);
    check('crown: last month top lifter (Bob, 50000) wears it', crowned.length === 1 && crowned[0] === '@bob', JSON.stringify(crowned));
    const sub = await page.evaluate(() => [...crownCodes([yourStats(), { code: '@amy', pmVol: 20000, mYm: '2026-09' }])]);
    check('crown: a board crowns its own top lifter (Amy wins a board without Bob)', sub.length === 1 && sub[0] === '@amy', JSON.stringify(sub));
    const bobRow = page.locator('#page-leaderboard .fc, #page-leaderboard .lbi', { hasText: 'Bob' }).first();
    check('crown: winner shows the crown icon and NO gold glow (glow is for Jacked only)', (await bobRow.locator('svg').count()) >= 1 && (await page.locator('#page-leaderboard .gilded').count()) === 0, '');
    const ord = await bobRow.evaluate(r => { const n = [...r.querySelectorAll('div')].find(d => d.querySelector('svg') && /Bob/.test(d.textContent) && d.children.length >= 1 && d.firstElementChild.tagName === 'SPAN'); return n ? { crownFirst: !!n.firstElementChild.querySelector('svg'), txt: n.innerText.trim() } : null; });
    check('crown: sits before the name, not after', !!ord && ord.crownFirst && /^Bob/.test(ord.txt), JSON.stringify(ord));
    await page.screenshot({ path: SHOTS + '/crown.png' });
    check('crown: no page errors', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
  {
    // Nobody lifted last month -> nobody is crowned.
    const { page, ctx } = await phone({ seed: {}, now: SEP15 });
    check('crown: nobody crowned when nobody lifted last month', (await page.evaluate(() => crownCodes().size)) === 0);
    await ctx.close();
  }
  {
    // popup opens for both new badges without errors
    const { page, ctx, errors } = await phone({ seed: seed(), now: SEP15 });
    for (const n of ['Jacked', 'Consistency-Maxing', 'Coward-Maxing']) {
      await page.evaluate(n => badgeInfo(n), n);
      const txt = await page.locator('#badgeFullBody').innerText();
      check(`popup: ${n} opens with how-to copy`, /how to earn it/i.test(txt) && txt.length > 60);
      if (n === 'Coward-Maxing') check('popup: Coward copy says monthly, not 3 months', /monthly/i.test(txt) && !/3 months|quarter/i.test(txt), txt);
      await page.evaluate(() => closeBadgeFull());
    }
    check('popup: no page errors', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
}

async function monthly() {
  const seed = (o) => ({ hist: allGoldHistory(o), bw: 180 / LB, monthBadges: MB_SEP });
  {
    // Tiers follow the last 3 months: the same September lifts, viewed in December, have dropped; all-time best is kept.
    const { page, ctx } = await phone({ seed: seed(), now: new Date('2026-12-15T12:00:00-07:00') });
    const bs = await badges(page);
    check('rolling: Bench tier gone once the lift is older than 3 months', bs.find(b => b.name === 'Bench-Maxing').tier === null, JSON.stringify(bs.find(b => b.name === 'Bench-Maxing')));
    check('rolling: Jacked lost when tiers drop below Gold', bs.find(b => b.name === 'Jacked').earned === false);
    await page.evaluate(() => badgeInfo('Bench-Maxing'));
    const txt = await page.locator('#badgeFullBody').innerText();
    check('rolling: popup keeps the highest ever, grayed (315 lb, gold)', /highest ever/i.test(txt) && /315 lb/.test(txt) && /gold/i.test(txt), txt);
    await ctx.close();
  }
  {
    // ...and a lift still inside the window counts (Sep 8 seen from Nov 20).
    const { page, ctx } = await phone({ seed: seed(), now: new Date('2026-11-20T12:00:00-07:00') });
    check('rolling: lift 2.4 months old still counts', (await badge(page, 'Bench-Maxing')).tier === 'gold');
    await ctx.close();
  }
  {
    // Jacked is checked every month and each month it was held is kept.
    const { page, ctx } = await phone({ seed: seed(), now: SEP15 });
    await badges(page);
    const mb = await page.evaluate(() => S.g('monthBadges'));
    check('jacked: month it was held is recorded', Array.isArray(mb._jackedMonths) && mb._jackedMonths.includes('2026-09'), JSON.stringify(mb));
    await page.evaluate(() => badgeInfo('Jacked'));
    const txt = await page.locator('#badgeFullBody').innerText();
    check('jacked: popup shows months held', /held in 1 month/i.test(txt) && /September 2026/.test(txt), txt);
    await ctx.close();
  }
  {
    // Monthly recap card: top of Home, above the streak box, first 7 days of the month only.
    const { page, ctx, errors } = await phone({ seed: seed(), now: new Date('2026-10-03T12:00:00-06:00') });
    await page.evaluate(() => { renderHome(); });
    const vis = await page.evaluate(() => { const c = document.getElementById('recapCard'), s = document.getElementById('streakBanner'); return { shown: c.style.display !== 'none', txt: c.innerText, above: !!(c.compareDocumentPosition(s) & Node.DOCUMENT_POSITION_FOLLOWING) }; });
    check('recap: card shows in first week, names September', vis.shown && /September recap/i.test(vis.txt), JSON.stringify(vis));
    check('recap: card sits above the streak box', vis.above);
    await page.evaluate(() => document.getElementById('recapCard').click());
    await page.waitForTimeout(250);
    const full = await page.locator('#recapFullBody').innerText();
    check('recap: tap opens full recap with tiles, best lift and tiers', /September 2026/.test(full) && /sessions/i.test(full) && /best lift/i.test(full) && /bench/i.test(full), full);
    const dims = await page.evaluate(async () => { const c = await recapImage(_recap); return [c.width, c.height]; });
    check('recap: share image renders (1080 wide)', dims[0] === 1080 && dims[1] > 1000, String(dims));
    await page.evaluate(() => closeRecap());
    await page.evaluate(() => dismissRecap('2026-09'));
    check('recap: dismiss hides the card', await page.evaluate(() => document.getElementById('recapCard').style.display === 'none'));
    check('recap: no page errors', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
  {
    // Streak box only shows while a streak is live; at 0 days the calendar is the first thing on Home.
    const top = () => { const pg = document.getElementById('page-home'); const vis = [...pg.children].filter(e => e.offsetHeight > 0 && !e.classList.contains('ph')); return { streakShown: document.getElementById('streakBanner').offsetHeight > 0, first: vis[0] && (vis[0].className || vis[0].id) }; };
    const dead = await phone({ seed: { hist: [wk('2026-09-05'), wk('2026-09-06')] }, now: SEP15 });
    await dead.page.evaluate(() => renderHome());
    const d = await dead.page.evaluate(top);
    check('streak: hidden at 0 days even with a past best', !d.streakShown, JSON.stringify(d));
    check('streak: calendar is the top block on Home at 0 days', /cw/.test(d.first || ''), JSON.stringify(d));
    await dead.ctx.close();
    const live = await phone({ seed: { hist: [wk('2026-09-14'), wk('2026-09-15')] }, now: SEP15 });
    await live.page.evaluate(() => renderHome());
    const l = await live.page.evaluate(() => ({ ...(({ streakShown }) => ({ streakShown }))({ streakShown: document.getElementById('streakBanner').offsetHeight > 0 }), txt: document.getElementById('streakBanner').innerText }));
    check('streak: shows once a streak is live', l.streakShown && /2 days/.test(l.txt), JSON.stringify(l));
    await live.ctx.close();
  }
  {
    const { page, ctx } = await phone({ seed: seed(), now: new Date('2026-10-15T12:00:00-06:00') });
    await page.evaluate(() => renderHome());
    check('recap: card hidden after day 7', await page.evaluate(() => document.getElementById('recapCard').style.display === 'none'));
    const rows = await page.evaluate(() => cardRecaps().html);
    check('recap: Metrics > Monthly Recaps still lists September', /September 2026/.test(rows));
    await ctx.close();
  }
  {
    // Earned non-tiered badges show a teal "Earned" pill and a teal icon backdrop in the popup; Coward-Maxing (a penalty) does not.
    const { page, ctx } = await phone({ seed: seed(), now: SEP15 });
    await page.evaluate(() => { sp('metrics'); openAch(); }); await page.waitForTimeout(300);
    const pill = await page.evaluate(() => { const r = n => document.querySelector(`[onclick="badgeInfo('${n}')"] .badge`); const a = r('PR-Maxing'), b = r('Consistency-Maxing'); return { a: a && a.textContent + '|' + getComputedStyle(a).color, b: b && b.textContent }; });
    check('teal: earned non-tiered badge shows a teal Earned pill', /^Earned\|rgb\(32, 211, 194\)/.test(pill.a) && pill.b === 'Earned', JSON.stringify(pill));
    await page.evaluate(() => badgeInfo('PR-Maxing'));
    const pop = await page.evaluate(() => ({ st: document.querySelector('#badgeFullBody .bf-status').innerText, bg: getComputedStyle(document.querySelector('#badgeFullBody .bf-icon')).backgroundColor, ring: getComputedStyle(document.querySelector('#badgeFullBody .bf-status')).color }));
    check('teal: popup status says earned, icon backdrop and status teal', /earned/i.test(pop.st) && pop.bg === 'rgba(32, 211, 194, 0.2)' && pop.ring === 'rgb(32, 211, 194)', JSON.stringify(pop));
    await ctx.close();
  }
  {
    // Unlocked Jacked: own gold hero section at the very top of Achievements, not repeated in the list.
    const { page, ctx } = await phone({ seed: seed(), now: SEP15 });
    await page.evaluate(() => { sp('metrics'); openAch(); }); await page.waitForTimeout(300);
    const r = await page.evaluate(() => { const h = document.querySelector('#achFullBody .jh'); const rc = h.getBoundingClientRect(); return { has: true, cnt: document.querySelectorAll('#achFullBody [onclick="badgeInfo(\'Jacked\')"]').length, ht: rc.height, txt: h.innerText.trim(), icon: !!h.querySelector('svg') }; });
    check('hero: unlocked Jacked is a short crown + name box at the top, once, no description', r.cnt === 1 && r.ht < 70 && /^JACKED$/i.test(r.txt) && r.icon, JSON.stringify(r));
    const tx = await page.evaluate(() => { const m = document.querySelector('#page-metrics .pt').getBoundingClientRect(); const a = document.querySelector('#achFull .pt').getBoundingClientRect(); return { mx: m.left, ax: a.left, my: m.top, ay: a.top }; });
    check('title: Achievements is indented and level exactly like the Metrics title', Math.abs(tx.mx - tx.ax) < 0.5 && Math.abs(tx.my - tx.ay) < 0.5, JSON.stringify(tx));
    await page.screenshot({ path: `${SHOTS}/hero.png` });
    await ctx.close();
    const l = await phone({ seed: seed({ pullReps: 0 }), now: SEP15 });
    await l.page.evaluate(() => { sp('metrics'); openAch(); }); await l.page.waitForTimeout(300);
    check('hero: locked Jacked still has its own box at the top (greyed, no shimmer), once, not in the list', await l.page.evaluate(() => { const h = document.querySelector('#achFullBody .jh'); return !!h && h.classList.contains('lock') && document.querySelector('#achFullBody').firstElementChild === h && getComputedStyle(h, '::after').display === 'none' && getComputedStyle(h.querySelector('.jh-t')).animationName === 'none' && document.querySelectorAll('#achFullBody [onclick="badgeInfo(\'Jacked\')"]').length === 1; }));
    await l.ctx.close();
  }
  {
    // Bodyweight moves (push-ups) log your own body weight; they must not win "Best lift" (Mr. Roni, 2026-09-25).
    const hist = [wk('2026-09-10', [ex('Barbell Bench Press', [[185, 5]]), { ...ex('Pushups (bodyweight)', [[229, 50]]), equip: 'body only' }, ex('Pushups (bodyweight)', [[229, 60]], 'weight_reps', 'imported-push')])];
    const { page, ctx } = await phone({ seed: { hist, bw: 229 / LB }, now: new Date('2026-10-03T12:00:00-06:00') });
    const r = await page.evaluate(() => recapData(2026, 8).best);
    check('recap: bodyweight push-ups never count as the best lift', r && /bench/i.test(r.name), JSON.stringify(r));
    const sb = await page.evaluate(() => ['recapFull', 'badgeFull', 'achFull', 'qsModal'].map(id => { const e = document.getElementById(id); return getComputedStyle(e, '::-webkit-scrollbar').display + '/' + getComputedStyle(e).scrollbarWidth; }));
    check('popups: no visible scrollbar on recap, badge, achievements or sheets', sb.every(x => x === 'none/none'), JSON.stringify(sb));
    await ctx.close();
  }
  for (const [w, hgt] of [[390, 844], [375, 667], [360, 640]]) {
    // Monthly recap: one phone screen, no scrolling (Mr. Roni, 2026-09-24).
    const { page, ctx } = await phone({ width: w, height: hgt, seed: seed(), now: new Date('2026-10-03T12:00:00-06:00') });
    await page.evaluate(() => openRecapNow()); await page.waitForTimeout(300);
    const m = await page.evaluate(() => { const f = document.getElementById('recapFull'); const wrap = document.getElementById('recapFullBody'); return { sh: f.scrollHeight, ch: f.clientHeight, ow: f.scrollWidth - f.clientWidth, tiers: wrap.querySelectorAll('.rc-b').length }; });
    check(`recap fits one screen at ${w}x${hgt}`, m.sh <= m.ch && m.ow <= 0 && m.tiers === 6, JSON.stringify(m));
    await page.screenshot({ path: `${SHOTS}/recap-${w}.png` });
    await ctx.close();
  }
  {
    // Achievements grouped by reset type with small grey labels.
    const { page, ctx } = await phone({ seed: seed(), now: SEP15 });
    await page.evaluate(() => { sp('metrics'); openAch(); }); await page.waitForTimeout(300);
    const g = await page.evaluate(() => { const out = []; document.querySelectorAll('#achFullBody .bgrp, #achFullBody [onclick^="badgeInfo("]').forEach(el => out.push(el.classList.contains('bgrp') ? '#' + el.textContent : el.getAttribute('onclick').slice(11, -2))); return out; });
    const idx = n => g.indexOf(n), lab = ['#Monthly reset', '#3-month reset', '#Permanent'].map(idx);
    check('groups: three grey labels in order (Monthly, 3-month, Permanent)', lab[0] >= 0 && lab[0] < lab[1] && lab[1] < lab[2], JSON.stringify(g));
    check('groups: Challenge/Comeback under Monthly (Coward hidden), tiered + PR + Consistency under 3-month, 1000lb/Variety under Permanent',
      ['Challenge-Maxing', 'Comeback-Maxing'].every(n => idx(n) > lab[0] && idx(n) < lab[1]) && idx('Coward-Maxing') < 0 &&
      ['Bench-Maxing', 'Shoulder-Maxing', 'Leg-Maxing', 'Pull-up-Maxing', 'Push-up-Maxing', 'Cardio-Maxing', 'PR-Maxing', 'Consistency-Maxing'].every(n => idx(n) > lab[1] && idx(n) < lab[2]) &&
      ['1000lb Club', 'Variety-Maxing'].every(n => idx(n) > lab[2]), JSON.stringify(g));
    await ctx.close();
    const l = await phone({ seed: seed({ pullReps: 0 }), now: SEP15 });
    await l.page.evaluate(() => { sp('metrics'); openAch(); }); await l.page.waitForTimeout(300);
    const gl = await l.page.evaluate(() => [...document.querySelectorAll('#achFullBody .bgrp, #achFullBody [onclick^="badgeInfo("]')].map(el => el.classList.contains('bgrp') ? '#' + el.textContent : el.getAttribute('onclick').slice(11, -2)));
    const jt = await l.page.evaluate(() => { const j = computeBadges().find(b => b.name === 'Jacked'); badgeInfo('Jacked'); return [j.desc, document.getElementById('badgeFullBody').innerText]; });
    check('teaser: locked Jacked promises something special (list + popup)', /something special/i.test(jt[0]) && /reward/i.test(jt[1]) && /something special/i.test(jt[1]), JSON.stringify(jt));
    const ju = await phone({ seed: seed(), now: SEP15 });
    check('teaser: unlocked Jacked shows no reward teaser', await ju.page.evaluate(() => { badgeInfo('Jacked'); return !/something special/i.test(document.getElementById('badgeFullBody').innerText); }));
    await ju.ctx.close();
    check('groups: locked Jacked sits above every group, first on the page', gl[0] === 'Jacked' && gl.indexOf('#Monthly reset') === 1, JSON.stringify(gl));
    await l.ctx.close();
  }
  {
    // Shimmering tab titles while Jacked is held; plain when it is not.
    const { page, ctx } = await phone({ seed: seed(), now: SEP15 });
    await page.evaluate(() => { renderHome(); sp('metrics'); openAch(); });
    const on = await page.evaluate(() => { const t = document.querySelector('#page-metrics .pt'); const cs = getComputedStyle(t); return { attr: document.documentElement.hasAttribute('data-jacked'), anim: cs.animationName, clip: cs.webkitBackgroundClip || cs.backgroundClip, ht: getComputedStyle(document.querySelector('#achFullBody .jh-t')).animationName }; });
    check('gold titles: Jacked held -> tab titles shimmer in gold, box shimmers', on.attr && on.anim === 'ptSweep' && /text/.test(on.clip) && on.ht === 'jhTxt', JSON.stringify(on));
    const fr = await page.evaluate(() => { const g = getComputedStyle(document.body, '::before'); const sec = document.querySelector('#page-metrics .metric-card, #page-metrics .sec'); return [g.position, g.pointerEvents, getComputedStyle(document.body, '::after').position, sec && getComputedStyle(sec).outlineColor, sec && getComputedStyle(sec).outlineWidth, getComputedStyle(document.querySelector('.pt span')).textShadow]; });
    check('glow: soft edge glow (fixed, click-through), no screen border, gold outline on sections, dot has no teal glow', fr[0] === 'fixed' && fr[1] === 'none' && fr[2] !== 'fixed' && /255, 215, 0/.test(fr[3]) && parseFloat(fr[4]) > 0 && fr[5] === 'none', JSON.stringify(fr));
    const t = await phone({ seed: seed({ pullReps: 0 }), now: SEP15 });
    await t.page.evaluate(() => { renderHome(); sp('metrics'); });
    const off = await t.page.evaluate(() => ({ attr: document.documentElement.hasAttribute('data-jacked'), anim: getComputedStyle(document.querySelector('#page-metrics .pt')).animationName }));
    check('gold titles: no Jacked -> plain titles', !off.attr && off.anim === 'none', JSON.stringify(off));
    await page.waitForTimeout(450);   // let the .2s colour transition finish
    const nv = await page.evaluate(() => { const n = document.querySelector('nav'), ac = document.querySelector('nav .nb.active'); return [getComputedStyle(n).borderTopColor, getComputedStyle(ac).color, getComputedStyle(document.getElementById('navInd')).backgroundColor]; });
    check('nav: pill outline, selected tab and highlight are gold with Jacked', /255, 215, 0/.test(nv[0]) && nv[1] === 'rgb(255, 215, 0)' && /255, 215, 0/.test(nv[2]), JSON.stringify(nv));
    check('glow: nothing without Jacked', await t.page.evaluate(() => getComputedStyle(document.querySelector('nav .nb.active')).color !== 'rgb(255, 215, 0)' && getComputedStyle(document.body, '::before').position !== 'fixed' && getComputedStyle(document.querySelector('#page-metrics .sec, #page-metrics .metric-card')).outlineStyle === 'none'));
    await page.evaluate(() => { S.s('hist', gH().filter(w => !(w.exercises || []).some(e => /pull/i.test(e.name)))); renderHome(); });
    check('gold titles: losing Jacked removes it', await page.evaluate(() => !document.documentElement.hasAttribute('data-jacked') && getComputedStyle(document.querySelector('#page-metrics .pt')).animationName === 'none'));
    await ctx.close(); await t.ctx.close();
  }
  {
    // Coward-Maxing is hidden from Achievements until it is earned.
    const has = async (o, now) => { const { page, ctx } = await phone({ seed: o, now }); await page.evaluate(() => { sp('metrics'); openAch(); }); await page.waitForTimeout(250); const r = await page.evaluate(() => !!document.querySelector('#achFullBody [onclick="badgeInfo(\'Coward-Maxing\')"]')); await ctx.close(); return r; };
    check('coward: hidden from the list while not earned', (await has(seed(), SEP15)) === false);
    check('coward: shown once earned', (await has(seed(), new Date('2026-09-29T12:00:00-06:00'))) === true);
  }
  {
    // Comeback-Maxing anti-softlock: half the days of the month keeps it even when last month was better.
    const run = async (label, hist, want) => {
      const { page, ctx } = await phone({ seed: { hist }, now: new Date('2026-10-25T12:00:00-06:00') });
      check(`comeback: ${label}`, (await badge(page, 'Comeback-Maxing')).earned === want, (await badge(page, 'Comeback-Maxing')).desc);
      await ctx.close();
    };
    const sep = days('2026-09-01', 30).map(d => wk(d));   // trained every day last month, so nothing to beat
    await run('16 of 31 days in Oct after a perfect Sep -> kept', [...sep, ...days('2026-10-01', 16).map(d => wk(d))], true);
    await run('15 of 31 days in Oct after a perfect Sep -> not earned', [...sep, ...days('2026-10-01', 15).map(d => wk(d))], false);
  }
  {
    // Challenge-Maxing: glutes never picked, never the same group two months running.
    const { page, ctx } = await phone({ seed: seed(), now: new Date('2026-10-03T12:00:00-06:00') });
    const g1 = await page.evaluate(() => { computeBadges(); return S.g('monthBadges')['2026-10'].group; });
    check('challenge: group chosen, not glutes', !!g1 && g1 !== 'glutes', g1);
    await ctx.close();
  }
}

async function achievementsPage() {
  const seed = (o) => ({ hist: allGoldHistory(o), bw: 180 / LB, monthBadges: MB_SEP });
  {
    // Metrics card is a short summary; the full list lives on its own page (Mr. Roni, 2026-09-24).
    const { page, ctx } = await phone({ seed: seed({ pullReps: 15 }), now: SEP15 });
    await page.evaluate(() => sp('metrics')); await page.waitForTimeout(300);
    const m = await page.evaluate(() => ({ rows: document.querySelectorAll('#page-metrics .agrow').length, txt: document.querySelector('#page-metrics .agrow').innerText.replace(/\s+/g, ' ').trim(), list: document.querySelectorAll('#page-metrics .bgrp').length, btn: !!document.querySelector('#page-metrics [onclick="openAch()"].btn'), n: computeBadges().filter(b => b.name !== 'Coward-Maxing' && !(b.name === 'Coward-Maxing')).length }));
    check('achievements card: a single tappable "N / M" bar, no group rows, no button, no list', m.rows === 1 && /^badges earned \d+ \/ \d+/i.test(m.txt) && m.list === 0 && !m.btn, JSON.stringify(m));
    await page.evaluate(() => document.querySelector('#page-metrics .agrow').click()); await page.waitForTimeout(300);
    const o = await page.evaluate(() => ({ open: document.getElementById('achFull').classList.contains('open'), rows: document.querySelectorAll('#achFullBody [onclick^="badgeInfo("]').length }));
    check('achievements: tapping the bar opens the full-screen page with every badge', o.open && o.rows === 13, JSON.stringify(o));
    await page.evaluate(() => badgeInfo('Bench-Maxing')); await page.waitForTimeout(200);
    const z = await page.evaluate(() => { const b = document.getElementById('badgeFull'), a = document.getElementById('achFull'); return +getComputedStyle(b).zIndex > +getComputedStyle(a).zIndex && b.classList.contains('open'); });
    check('achievements: badge popup opens on top of the full page', z);
    await page.evaluate(() => { closeBadgeFull(); closeAch(); });
    check('achievements: closing hides the page', await page.evaluate(() => !document.getElementById('achFull').classList.contains('open')));
    await ctx.close();
  }
  {
    // "Take me to the workout" button in the badge popup.
    const { page, ctx } = await phone({ seed: seed(), now: SEP15 });
    await page.evaluate(() => sp('metrics')); await page.waitForTimeout(200);
    await page.evaluate(() => badgeInfo('Bench-Maxing')); await page.waitForTimeout(150);
    const lab = await page.evaluate(() => { const b = document.getElementById('badgeStartBtn'); return [b.style.display, b.textContent]; });
    check('badge button: bench popup shows a start-workout button', lab[0] !== 'none' && /bench/i.test(lab[1]), JSON.stringify(lab));
    await page.evaluate(() => badgeStart()); await page.waitForTimeout(400);
    const w = await page.evaluate(() => ({ aw: !!aw, ex: aw ? aw.exercises.map(e => e.name) : [], pop: document.getElementById('badgeFull').classList.contains('open') }));
    check('badge button: starts a workout with a barbell bench press, popup closed', w.aw && w.ex.some(n => /bench/i.test(n)) && !w.pop, JSON.stringify(w));
    await page.evaluate(() => badgeInfo('Variety-Maxing')); await page.waitForTimeout(150);
    const v = await page.evaluate(() => document.getElementById('badgeStartBtn').textContent);
    check('badge button: Variety opens the library', /library/i.test(v), v);
    const none = await page.evaluate(() => ['PR-Maxing', 'Consistency-Maxing', 'Coward-Maxing', 'Jacked', 'Comeback-Maxing'].map(n => { badgeInfo(n); return [n, document.getElementById('badgeStartBtn').style.display]; }));
    check('badge button: hidden on badges with no specific workout', none.every(x => x[1] === 'none'), JSON.stringify(none));
    const jr = await page.evaluate(() => { const d = document.createElement('div'); d.innerHTML = achRow(computeBadges().find(b => b.name === 'Jacked')); document.body.appendChild(d); const t = d.innerText; const n = d.querySelector('div[style*="font-size:var(--fs-24)"]'); d.remove(); return { t, big: !!n }; });
    check('Jacked row: just the word, larger, no message under it', /Jacked/.test(jr.t) && !/something special/i.test(jr.t) && jr.big, JSON.stringify(jr));
    const jk = await page.evaluate(() => { badgeInfo('Jacked'); return document.getElementById('badgeFullBody').innerText; });
    check('Jacked popup: generic wording, no lift/cardio list', /any tier counts on the tiered ones/.test(jk) && !/six lift/.test(jk), jk);
    await ctx.close();
  }
  {
    // Comeback popup: two clear sections instead of a wall of maths.
    const { page, ctx } = await phone({ seed: seed(), now: SEP15 });
    await page.evaluate(() => badgeInfo('Comeback-Maxing')); await page.waitForTimeout(150);
    const t = await page.locator('#badgeFullBody').innerText();
    check('comeback popup: Steady and Bounce back sections with this-month / last-month rows', /Steady/.test(t) && /Bounce back/.test(t) && /Sessions this month/.test(t) && /Sessions last month/.test(t) && /Days trained this month/.test(t), t);
    const pr = await page.evaluate(() => { badgeInfo('PR-Maxing'); return document.getElementById('badgeFullBody').innerText; });
    check('PR-Maxing popup: 3-month reset note + highest ever', /Resets every 3 months/.test(pr) && /Highest ever/i.test(pr) && /in 7 days/.test(pr), pr);
    await ctx.close();
  }
  {
    // Closed sections are added back from the Reorder popup, not the bottom of the page.
    const { page, ctx } = await phone({ seed: seed(), now: SEP15 });
    await page.evaluate(() => { sp('metrics'); toggleCard('lifetime'); }); await page.waitForTimeout(200);
    const n0 = await page.evaluate(() => ({ bar: !!document.getElementById('hiddenCardsBar'), cards: document.querySelectorAll('#metricsCards .metric-card').length }));
    await page.evaluate(() => openCardOrder()); await page.waitForTimeout(150);
    const chip = await page.evaluate(() => [...document.querySelectorAll('#cardHiddenList .chip')].map(e => e.textContent));
    check('reorder popup: a closed section is listed there, nothing at the bottom of the page', !n0.bar && chip.length === 1 && /Lifetime/i.test(chip[0]), JSON.stringify([n0, chip]));
    await page.locator('#cardHiddenList .chip').first().click(); await page.waitForTimeout(150);
    const n1 = await page.evaluate(() => ({ cards: document.querySelectorAll('#metricsCards .metric-card').length, left: document.querySelectorAll('#cardHiddenList .chip').length, listed: document.querySelectorAll('#cardOrderList [data-id]').length }));
    check('reorder popup: tapping it adds the section back and it joins the order list', n1.cards === n0.cards + 1 && n1.left === 0 && n1.listed === n1.cards, JSON.stringify(n1));
    await ctx.close();
  }
  {
    // Leaderboards title carries a small crown key at the far right.
    const { page, ctx } = await phone({ seed: seed(), now: SEP15 });
    await page.evaluate(() => { sp('leaderboard'); renderLB(); }); await page.waitForTimeout(250);
    const n = await page.evaluate(() => { const st = document.querySelector('#compareBoard .blk-head'), k = st.lastElementChild, a = st.getBoundingClientRect(), b = k.getBoundingClientRect(), t = st.firstElementChild.getBoundingClientRect(); return { txt: k.textContent.trim(), svg: !!k.querySelector('svg'), right: Math.abs(a.right - b.right) < 2, after: b.left > t.right, inside: b.right <= document.documentElement.clientWidth }; });
    check('leaderboards: crown + "Last month\'s winner" note at the far right of the title', /Last month's winner/.test(n.txt) && n.svg && n.right && n.after && n.inside, JSON.stringify(n));
    await page.evaluate(() => document.querySelector('#compareBoard .blk-head').lastElementChild.click()); await page.waitForTimeout(200);
    const pop = await page.evaluate(() => ({ open: document.getElementById('confirmModal').classList.contains('open'), t: document.getElementById('cfMsg').textContent, cancel: getComputedStyle(document.getElementById('cfCancel')).display }));
    check('leaderboards: tapping the crown key opens a description popup (last month\'s weight lifted)', pop.open && /last month/i.test(pop.t) && /weight lifted/i.test(pop.t) && pop.cancel === 'none', JSON.stringify(pop));
    await page.evaluate(() => _cfDone(null));
    const jm = await page.evaluate(() => [hasJacked({ badgeList: [{ n: 'Jacked', t: '', e: 'crown|#ffd700' }] }), hasJacked({ badgeList: [{ n: 'Bench-Maxing', t: 'gold', e: 'dumbbell|#ffd700' }] }), hasJacked({})]);
    check('leaderboards: hasJacked true only for a friend holding the badge', jm[0] === true && jm[1] === false && jm[2] === false, JSON.stringify(jm));
    await page.evaluate(() => { const f = [{ id: '@bob', code: '@bob', name: 'Bob', username: '@bob', pmVol: 0, badgeList: [{ n: 'Jacked', t: '', e: 'crown|#ffd700' }] }, { id: '@dan', code: '@dan', name: 'Dan', username: '@dan', pmVol: 0, badgeList: [] }]; window.friendSrc = () => f; renderLB(); });
    await page.waitForTimeout(150);
    const gl = await page.evaluate(() => ({ glow: [...document.querySelectorAll('#page-leaderboard .gilded')].map(e => e.innerText.slice(0, 20)), pill: /JACKED/.test(document.getElementById('page-leaderboard').innerText) }));
    check('leaderboards: Jacked friend gets the glow row, no JACKED pill', gl.glow.length === 1 && /Bob/.test(gl.glow[0]) && !gl.pill, JSON.stringify(gl));
    const tile = await page.evaluate(() => { openFriend('@bob'); const t1 = document.body.innerText; const gold = [...document.querySelectorAll('div')].some(d => d.children.length === 0 && d.textContent === 'Jacked' && getComputedStyle(d).color === 'rgb(255, 215, 0)'); openFriend('@dan'); return { bob: !/Certified/i.test(t1) && gold }; });
    check('friend page: Jacked friend shows a "Jacked" tile (not "Certified")', tile.bob === true, JSON.stringify(tile));
    await ctx.close();
  }
}

async function narrowAndShots() {
  const h = allGoldHistory({ pullReps: 0 });   // Consistency earned, Jacked locked (pull-ups unearned at any tier) -> both visible
  for (const width of [320, 390]) {
    const { page, ctx } = await phone({ width, height: width === 320 ? 640 : 844, seed: { hist: h, bw: 180 / LB }, now: SEP15 });
    await page.evaluate(() => sp('metrics'));
    await page.waitForTimeout(300);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check(`narrow ${width}px: no horizontal overflow`, over <= 0, 'overflow px=' + over);
    await page.evaluate(() => openAch()); await page.waitForTimeout(250);
    const rows = await page.evaluate(() => [...document.querySelectorAll('#achFullBody [onclick^="badgeInfo("]')].map(el => { const r = el.getBoundingClientRect(); return { r: r.right, w: el.scrollWidth - el.clientWidth }; }));
    check(`narrow ${width}px: every badge row fits the screen`, rows.length === 13 && rows.every(x => x.r <= width + 0.5 && x.w <= 0), JSON.stringify(rows.filter(x => x.r > width || x.w > 0)));
    if (width === 390) {
      await page.locator('#achFullBody [onclick="badgeInfo(\'Consistency-Maxing\')"]').evaluate(el => el.scrollIntoView({ block: 'center' }));
      await page.waitForTimeout(150);
      await page.screenshot({ path: `${SHOTS}/2-badges-new.png` });
      await page.evaluate(() => badgeInfo('Jacked')); await page.waitForTimeout(250);
      await page.screenshot({ path: `${SHOTS}/3-jacked-popup.png` });
    }
    await ctx.close();
  }
}

// Google Fonts are blocked in tests, so headings fall back to a wide system font. Stand in a
// condensed face (Ubuntu Sans 75% width, still wider than Barlow Condensed) so layout checks and
// screenshots are closer to the real app. Applied after boot so it can't affect app logic.
const condensed = page => page.addStyleTag({ content: ":root{--fh:'Ubuntu Sans',sans-serif} .sv,.sl,.ebn,h1,h2,h3,[style*='var(--fh)']{font-stretch:75%}" });
// Past-workout PRs: replayed from history (same rule as commitPRs), shown in the day sheet
// (one exercise per row, gold star) and the workout detail (PRs tile + starred PR set).
async function pastPRs() {
  const full = (w, sets, vol) => Object.assign(w, { sets, totalVolume: vol, duration: '31:00' });
  const build = () => {
    const w1 = full(wk('2026-09-01', [ex('Incline Chest Press (Machine)', [[140, 8], [140, 6]]), ex('Chest Fly (Machine)', [[145, 10]]), ex('Overhead Triceps Extension (Cable)', [[150, 10]]), ex('Lateral Raise (Dumbbell)', [[30, 12]]), ex('Triceps Pressdown', [[100, 12]])]), 6, 9000);
    const w2 = full(wk('2026-09-08', [ex('Incline Chest Press (Machine)', [[140, 8]]), ex('Squat', [[185, 5]]), ex('Run', [[1, 9]], 'distance')]), 3, 4000);
    const w3 = full(wk('2026-09-22', [
      ex('Incline Chest Press (Machine)', [[90, 15], [160, 7], [140, 8], [140, 6], [140, 6]]),
      ex('Overhead Triceps Extension (Cable)', [[140, 10], [140, 10], [140, 10], [140, 10]]),
      ex('Chest Fly (Machine)', [[145, 10], [145, 8], [145, 4], [145, 5]]),
      ex('Lateral Raise (Dumbbell)', [[25, 12], [25, 12]]),
      ex('Triceps Pressdown', [[90, 12], [90, 12]]),
      ex('Run', [[1, 8.5]], 'distance')]), 21, 10600);
    w3.name = 'Chest/Tris/Shoulders';
    const w4 = full(wk('2026-09-10', [ex('Incline Chest Press (Machine)', [[100, 5]])]), 1, 500);   // lighter than before: no PR
    Object.assign(w1, { prCount: 5 }); Object.assign(w2, { prCount: 2 }); Object.assign(w3, { prCount: 2 }); Object.assign(w4, { prCount: 0 });   // as commitPRs would have stored them
    return [w1, w2, w3, w4];
  };
  const [w1, w2, w3, w4] = build();
  const { page, ctx, errors } = await phone({ seed: { hist: [w3, w4, w1, w2], bw: 180 / LB }, now: SEP15 });   // deliberately unsorted
  await condensed(page);
  const rep = await page.evaluate(() => [...prReplay().entries()].map(([id, v]) => ({ id, n: v.n, names: v.list.map(p => p.name), si: v.list.map(p => p.si) })));
  const by = id => rep.find(r => r.id === id);
  check('prs: first workout: every exercise is a PR (5)', by(w1.id).n === 5, JSON.stringify(by(w1.id)));
  check('prs: equal e1RM is not a PR; new lift + first run are', by(w2.id).n === 2 && !by(w2.id).names.includes('Incline Chest Press (Machine)'), JSON.stringify(by(w2.id)));
  check('prs: replay sorts by date not array order; PR set index is the best set', by(w3.id).n === 2 && by(w3.id).names.join() === 'Incline Chest Press (Machine),Run' && by(w3.id).si[0] === 1, JSON.stringify(by(w3.id)));
  // Same rule as commitPRs: run commitPRs over the same workouts oldest -> newest and compare counts.
  const live = await page.evaluate(({ ws }) => { S.s('prs', {}); S.s('cardioPR', {}); return ws.map(w => commitPRs(w).length); }, { ws: [w1, w2, w3] });
  check('prs: replay counts match commitPRs run in date order', JSON.stringify(live) === JSON.stringify([by(w1.id).n, by(w2.id).n, by(w3.id).n]), JSON.stringify(live));
  await page.evaluate(() => { S.s('prs', {}); S.s('cardioPR', {}); });
  // Memoized: same Map until history changes.
  const memo = await page.evaluate(() => { const a = prReplay(), b = prReplay(); return a === b; });
  check('prs: replay memoized between renders', memo);
  const perf = await page.evaluate(() => {
    const h = []; for (let i = 0; i < 3000; i++) h.push({ id: 'p' + i, date: new Date(2020, 0, 1 + i).toISOString(), exercises: [{ exId: 'x' + (i % 30), name: 'X', tracking: 'weight_reps', sets: [{ weight: 50 + (i % 40), reps: 5, done: true }] }] });
    S.s('hist', h); const t0 = performance.now(); prReplay(); const cold = performance.now() - t0;
    const t1 = performance.now(); for (let i = 0; i < 100; i++) prsOf(h[i]); const warm = performance.now() - t1; return { cold, warm };
  });
  check('prs: 3000-workout replay is fast; 100 lookups near-free', perf.cold < 300 && perf.warm < 50, JSON.stringify(perf));
  await page.evaluate(h => S.s('hist', h), [w3, w4, w1, w2]);

  // Day sheet.
  await page.evaluate(() => sp('home'));
  await page.evaluate(() => openDay('2026-09-22')); await page.waitForTimeout(250);
  const day = await page.evaluate(() => {
    const c = document.getElementById('dayContent');
    const rows = [...c.querySelectorAll('.card-dark > div:nth-of-type(2) > div')];
    return { rows: rows.length, pills: c.querySelectorAll('.badge').length, hdr: c.querySelector('.card-dark').innerText.includes('★ 2 PRs'),
      gold: rows.map(r => r.firstElementChild.style.color === 'rgb(255, 215, 0)'), texts: rows.map(r => r.innerText.replace(/\s+/g, ' ')) };
  });
  check('day sheet: one row per exercise, no wrapped pills', day.rows === 6 && day.pills === 0, JSON.stringify(day));
  check('day sheet: PR exercises starred/gold, others not', JSON.stringify(day.gold) === '[true,false,false,false,false,true]' && day.texts[0].startsWith('★') && !day.texts[1].startsWith('★'), JSON.stringify(day.texts));
  check('day sheet: header shows gold "★ 2 PRs"; PR row shows the PR set', day.hdr && day.texts[0].includes('160lb × 7'), JSON.stringify(day.texts[0]));
  check('day sheet: non-PR row shows set count', day.texts[1].includes('4 sets'), day.texts[1]);
  const over = await page.evaluate(() => { const c = document.getElementById('dayContent'); return [...c.querySelectorAll('*')].filter(e => e.getBoundingClientRect().right > innerWidth + 0.5).length; });
  check('day sheet: nothing overflows the 390px screen', over === 0, String(over));
  await page.screenshot({ path: `${SHOTS}/pr-1-day-sheet.png` });
  await page.evaluate(() => { cm('dayModal'); openDay('2026-09-08'); }); await page.waitForTimeout(200);
  const day2 = await page.evaluate(() => document.getElementById('dayContent').innerText);
  check('day sheet: Sep 8 shows "★ 2 PRs"', day2.includes('★ 2 PRs'), day2.slice(0, 80));
  await page.evaluate(() => { cm('dayModal'); openDay('2026-09-10'); });
  const day4 = await page.evaluate(() => document.getElementById('dayContent').innerText);
  check('day sheet: workout without PRs has no star or PR header', !day4.includes('★') && !day4.includes('PR'), day4.slice(0, 80));
  await page.evaluate(id => { cm('dayModal'); openWD(id); }, w4.id);
  const wd4 = await page.evaluate(() => [...document.querySelectorAll('#wdContent .sc')].length + ':' + document.getElementById('wdContent').innerText.includes('★'));
  check('detail: workout without PRs keeps the 3-tile row, no star', wd4 === '3:false', wd4);

  // Workout detail.
  await page.evaluate(id => { cm('dayModal'); openWD(id); }, w3.id); await page.waitForTimeout(250);
  const wd = await page.evaluate(() => {
    const c = document.getElementById('wdContent');
    const tiles = [...c.querySelectorAll('.sc')].map(t => t.innerText.replace(/\s+/g, ' ').trim());
    const sets = [...c.querySelectorAll('.card-dark')].map(cd => [...cd.querySelectorAll('div[style*="justify-content:space-between"]')].map(r => r.innerText.replace(/\s+/g, ' ').trim()));
    return { tiles, stars: sets.flat().filter(t => t.includes('★')), sets: sets[0], over: [...c.querySelectorAll('.sc')].filter(t => t.scrollWidth > t.clientWidth + 1 || t.getBoundingClientRect().right > innerWidth - 8 || [...t.children].some(k => k.getBoundingClientRect().right > t.getBoundingClientRect().right + 0.5 || k.getBoundingClientRect().left < t.getBoundingClientRect().left - 0.5)).length };
  });
  check('detail: PRs tile next to Sets/Vol/Exercises', wd.tiles.length === 4 && wd.tiles[3].startsWith('2') && /PRs/i.test(wd.tiles[3]), JSON.stringify(wd.tiles));
  check('detail: only the PR sets carry a star', wd.stars.length === 2 && wd.stars[0].includes('Set 2') && wd.stars[0].includes('160lb × 7 reps'), JSON.stringify(wd.stars));
  check('detail: stat tiles do not clip their text', wd.over === 0, String(wd.over));
  await page.screenshot({ path: `${SHOTS}/pr-2-workout-detail.png` });
  await page.evaluate(id => { cm('wdModal'); openWD(id); }, w2.id);
  const wd2 = await page.evaluate(() => [...document.querySelectorAll('#wdContent .sc')].map(t => t.innerText.replace(/\s+/g, ' ').trim()));
  check('detail: PRs tile shows for any workout with PRs (2 in Sep 8)', wd2.length === 4 && wd2[3].startsWith('2'), JSON.stringify(wd2));

  // Delete a past workout -> later workouts recompute (from history, not stored flags).
  await page.evaluate(id => S.s('hist', gH().filter(w => w.id !== id)), w1.id);
  const after = await page.evaluate(() => [...prReplay().values()].map(v => v.n));
  check('prs: deleting Sep 1 recomputes later workouts', JSON.stringify(after) === '[3,0,6]', JSON.stringify(after));

  // Finish stores prSets; prCount-driven features unchanged.
  await page.evaluate(() => { S.s('hist', []); S.s('prs', {}); S.s('cardioPR', {}); });
  await page.evaluate(() => {
    aw = { id: 'wfin', name: 'Push', date: new Date().toISOString(), exercises: [{ exId: 'bench', name: 'Bench', tracking: 'weight_reps', sets: [{ weight: 60, reps: 5, done: true }, { weight: 80, reps: 5, done: true }] }] };
    awStart = Date.now() - 60000; cm('restModal'); finishW(true);
  });
  await page.waitForTimeout(300);
  const rec = await page.evaluate(() => { const h = gH()[0]; return { prCount: h.prCount, prSets: h.prSets, replay: prsOf(h) }; });
  check('finish: prSets stored beside prCount, agrees with replay', rec.prCount === 1 && rec.prSets.length === 1 && rec.prSets[0].si === 1 && rec.prSets[0].exId === 'bench' && rec.replay.n === 1 && rec.replay.list[0].si === 1, JSON.stringify(rec));
  check('prs: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();

  // Narrow phone: 4 stat tiles + day rows still fit.
  const n = await phone({ width: 320, height: 640, seed: { hist: [w3, w4, w1, w2], bw: 180 / LB }, now: SEP15 });
  await condensed(n.page);
  await n.page.evaluate(id => openWD(id), w3.id); await n.page.waitForTimeout(250);
  const nw = await n.page.evaluate(() => ({ doc: document.documentElement.scrollWidth - innerWidth, clip: [...document.querySelectorAll('#wdContent .sc')].filter(t => t.scrollWidth > t.clientWidth + 1 || t.getBoundingClientRect().right > innerWidth - 8 || [...t.children].some(k => k.getBoundingClientRect().right > t.getBoundingClientRect().right + 0.5 || k.getBoundingClientRect().left < t.getBoundingClientRect().left - 0.5)).length }));
  check('narrow 320px: detail with PRs tile has no overflow/clipping', nw.doc <= 0 && nw.clip === 0, JSON.stringify(nw));
  await n.page.screenshot({ path: `${SHOTS}/pr-3-detail-320.png` });
  await n.page.evaluate(() => { cm('wdModal'); openDay('2026-09-22'); }); await n.page.waitForTimeout(250);
  const nd = await n.page.evaluate(() => [...document.getElementById('dayContent').querySelectorAll('*')].filter(e => e.getBoundingClientRect().right > innerWidth + 0.5).length);
  check('narrow 320px: day sheet rows fit', nd === 0, String(nd));
  await n.page.screenshot({ path: `${SHOTS}/pr-4-day-320.png` });
  await n.ctx.close();
}

// Reconciling replay vs stored prCount: importer rule for imported ids, live rule otherwise, cardio
// counted, and a guard so nothing visible ever disagrees with the stored count.
async function prReconcile() {
  const W = (d, id, exs, prCount, extra = {}) => Object.assign(wk(d, exs), { id, prCount, sets: exs.length, totalVolume: 1000 }, extra);
  const undone = e => { e.sets.forEach(s => { s.done = false; }); return e; };
  const I1 = W('2026-08-01', 'w1785000000000_0', [ex('Bench', [[100, 10]])], 1);                    // imported: first ever -> PR
  const I2 = W('2026-08-08', 'w1785600000000_0', [undone(ex('Bench', [[110, 1]]))], 1);             // imported: heavier raw weight, NOT done, lower e1RM -> importer PR
  const L1 = W('2026-08-15', 'wlive1', [ex('Bench', [[112, 1]]), ex('Squat', [[100, 5]]), ex('Run', [[1, 9]], 'distance')], 3);   // live: bench 112>110 e1RM, squat first, first run
  const C1 = W('2026-08-20', 'wcardio1', [ex('Run', [[1, 8]], 'distance')], 1);                     // cardio PR (faster)
  const C2 = W('2026-08-22', 'wcardio2', [ex('Run', [[1, 9]], 'distance')], 0);                     // slower: none
  const M2 = W('2026-08-25', 'wmis2', [ex('Bench', [[200, 5]])], 2);                                // stored 2, replay 1 -> guard
  const M0 = W('2026-08-26', 'wmis0', [ex('Squat', [[300, 5]])], 0);                                // stored 0, replay 1 -> guard
  const PS = W('2026-08-27', 'wprsets', [ex('Deadlift', [[150, 3], [160, 3]])], 1, { prSets: [{ exId: 'deadlift', ei: 0, si: 0, weight: 150, reps: 3 }] });   // prSets trusted over replay (si 1)
  const NC = W('2026-08-28', 'wnocount', [ex('Overhead Press', [[50, 5]])], undefined); delete NC.prCount;   // no stored count -> replay shown
  const hist = [NC, PS, M0, M2, C2, C1, L1, I2, I1];                                                // unsorted
  const { page, ctx, errors } = await phone({ seed: { hist, bw: 180 / LB }, now: SEP15 });
  await condensed(page);
  const rep = await page.evaluate(() => Object.fromEntries([...prReplay().entries()].map(([id, v]) => [id, { n: v.n, si: v.list.map(p => p.si), names: v.list.map(p => p.name) }])));
  check('reconcile: imported rule: heaviest raw weight PR even when undone / lower e1RM', rep[I2.id].n === 1 && rep[I2.id].si[0] === 0, JSON.stringify(rep[I2.id]));
  check('reconcile: live rule after an imported record: e1RM beats {110,1}', rep[L1.id].n === 3 && rep[L1.id].names.join() === 'Bench,Squat,Run', JSON.stringify(rep[L1.id]));
  check('reconcile: cardio PRs counted (faster run yes, slower no)', rep[C1.id].n === 1 && rep[C2.id].n === 0, JSON.stringify([rep[C1.id], rep[C2.id]]));
  const audit = await page.evaluate(() => prAudit());
  check('audit: total counts only workouts with a stored prCount', audit.total === 8, JSON.stringify(audit));
  check('audit: match count and mismatch list ({id,date,stored,replay})', audit.match === 6 && audit.mismatches.length === 2
    && audit.mismatches.every(m => m.date && ((m.id === M2.id && m.stored === 2 && m.replay === 1) || (m.id === M0.id && m.stored === 0 && m.replay === 1))), JSON.stringify(audit));
  const so = await page.evaluate(() => Object.fromEntries(gH().map(w => { const p = prsOf(w); return [w.id, { n: p.n, stars: p.list.length, at: [...p.at] }]; })));
  check('guard: mismatch shows stored count (2) with no stars', so[M2.id].n === 2 && so[M2.id].stars === 0 && so[M2.id].at.length === 0, JSON.stringify(so[M2.id]));
  check('guard: stored 0 vs replay 1 shows nothing', so[M0.id].n === 0 && so[M0.id].stars === 0, JSON.stringify(so[M0.id]));
  check('guard: matching workouts keep replay stars', so[I2.id].n === 1 && so[I2.id].stars === 1 && so[L1.id].n === 3 && so[C1.id].n === 1 && so[C2.id].n === 0, JSON.stringify(so));
  check('guard: absent prCount -> replay shown', so[NC.id].n === 1 && so[NC.id].stars === 1, JSON.stringify(so[NC.id]));
  check('guard: prSets trusted over replay for stars', so[PS.id].n === 1 && so[PS.id].at.join() === '0:0', JSON.stringify(so[PS.id]));
  // prSets that do not resolve against the exercises -> stored count, no stars.
  const bad = await page.evaluate(() => { const w = { ...gH().find(x => x.id === 'wprsets'), prSets: [{ exId: 'nope', ei: 0, si: 0, weight: 1, reps: 1 }] }; const p = prsOf(w); return { n: p.n, stars: p.list.length }; });
  check('guard: unresolvable prSets -> stored count, no stars', bad.n === 1 && bad.stars === 0, JSON.stringify(bad));

  // Rendered: day sheet + detail.
  const day = async ds => { await page.evaluate(ds => { cm('dayModal'); openDay(ds); }, ds); await page.waitForTimeout(150); return page.evaluate(() => document.getElementById('dayContent').innerText); };
  const dM2 = await day('2026-08-25');
  check('day sheet: mismatch header shows stored "★ 2 PRs", no row stars', dM2.includes('★ 2 PRs') && dM2.split('★').length === 2, dM2.replace(/\s+/g, ' '));
  const dM0 = await day('2026-08-26');
  check('day sheet: stored 0 vs replay 1 shows no PR header or star', !dM0.includes('★') && !dM0.includes('PR'), dM0.replace(/\s+/g, ' '));
  const dI2 = await day('2026-08-08');
  check('day sheet: imported workout shows its 1 PR row', dI2.includes('★ 1 PR') && dI2.split('★').length === 3, dI2.replace(/\s+/g, ' '));
  const dC1 = await day('2026-08-20');
  check('day sheet: cardio PR shown with pace row', dC1.includes('★ 1 PR') && /mi/.test(dC1), dC1.replace(/\s+/g, ' '));
  const det = async id => { await page.evaluate(id => { cm('dayModal'); cm('wdModal'); openWD(id); }, id); await page.waitForTimeout(150);
    return page.evaluate(() => ({ tiles: [...document.querySelectorAll('#wdContent .sc')].map(t => t.innerText.replace(/\s+/g, ' ').trim()), stars: [...document.querySelectorAll('#wdContent .card-dark div[style*="justify-content:space-between"]')].filter(r => r.innerText.includes('★')).map(r => r.innerText.replace(/\s+/g, ' ').trim()) })); };
  const dtM2 = await det(M2.id);
  check('detail: mismatch shows PRs tile = stored 2, no starred sets', dtM2.tiles.length === 4 && dtM2.tiles[3].startsWith('2') && dtM2.stars.length === 0, JSON.stringify(dtM2));
  const dtM0 = await det(M0.id);
  check('detail: stored 0 vs replay 1 keeps 3 tiles, no stars', dtM0.tiles.length === 3 && dtM0.stars.length === 0, JSON.stringify(dtM0));
  const dtPS = await det(PS.id);
  check('detail: prSets star lands on the stored set (Set 1)', dtPS.stars.length === 1 && dtPS.stars[0].includes('Set 1'), JSON.stringify(dtPS));
  check('reconcile: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}

// Landscape "fake portrait lock" (2026-09-24). On a phone turned sideways the app frame (body) is counter-rotated so the UI
// stays upright relative to the phone body. angle 90 = phone turned counter-clockwise (its top on the screen's LEFT),
// 270 = clockwise (top on the RIGHT). Portrait, keyboard-shrunk portrait, tablet/desktop must be untouched.
const inVp = (b, w, h) => b.left >= -1 && b.top >= -1 && b.right <= w + 1 && b.bottom <= h + 1;
const R = (page, sel) => page.evaluate(sel => { const e = document.querySelector(sel), b = e.getBoundingClientRect(); return { left: b.left, top: b.top, right: b.right, bottom: b.bottom, w: b.width, h: b.height }; }, sel);
const st = page => page.evaluate(() => ({ rot: document.documentElement.getAttribute('data-rot'), tf: getComputedStyle(document.body).transform, guard: getComputedStyle(document.getElementById('rotateGuard')).display, pos: getComputedStyle(document.body).position, navDisp: getComputedStyle(document.querySelector('nav')).display }));
async function portraitLock() {
  for (const [W, H] of [[844, 390], [932, 430], [667, 375]]) for (const a of [90, 270]) {
    const tag = `lock ${W}x${H} @${a}`;
    const { page, ctx, errors } = await phone({ width: W, height: H, angle: a, seed: { hist: [wk('2026-09-10', [ex('Barbell Bench Press', [[185, 5]])])] }, now: SEP15 });
    const s = await st(page);
    check(`${tag}: data-rot=${a}, guard hidden, body counter-rotated`, s.rot === String(a) && s.guard === 'none' && s.pos === 'fixed' && s.tf === (a === 90 ? `matrix(0, -1, 1, 0, 0, ${H})` : `matrix(0, 1, -1, 0, ${W}, 0)`), JSON.stringify(s));
    const body = await R(page, 'body'), nav = await R(page, 'nav');
    check(`${tag}: body exactly fills the viewport`, Math.abs(body.left) < 1 && Math.abs(body.top) < 1 && Math.abs(body.w - W) < 1 && Math.abs(body.h - H) < 1, JSON.stringify(body));
    // Nav is the app's bottom: a tall narrow pill on the screen's right (90) / left (270), fully on screen.
    check(`${tag}: bottom nav on the ${a === 90 ? 'right' : 'left'} edge, upright-to-phone (tall, narrow), on screen`, nav.h > nav.w * 3 && inVp(nav, W, H) && (a === 90 ? nav.right > W - 30 : nav.left < 30), JSON.stringify(nav));
    const ph = await R(page, '#page-home .ph');
    check(`${tag}: page header (app top) sits on the ${a === 90 ? 'left' : 'right'} edge`, a === 90 ? ph.left < 2 : ph.right > W - 2, JSON.stringify(ph));
    check(`${tag}: home page fits the short axis (no clipping)`, (await R(page, '#page-home')).h <= H + 1 && (await page.evaluate(() => (document.documentElement.matches('.jk-doc:not([data-rot])') ? document.scrollingElement : document.getElementById('jkRoot')).scrollWidth <= (document.documentElement.matches('.jk-doc:not([data-rot])') ? document.scrollingElement : document.getElementById('jkRoot')).clientWidth + 1)));
    // Text really is rotated: the "JACKED." wordmark reads along the screen's long axis.
    const title = await page.evaluate(() => { const r = document.createRange(); r.selectNodeContents(document.querySelector('#page-home .pt')); const b = r.getBoundingClientRect(); return { w: b.width, h: b.height }; });
    check(`${tag}: title text runs vertically on screen (rotated)`, title.h > title.w, JSON.stringify(title));
    // Bottom sheet, toast: fixed layers rotate with the frame and stay on screen.
    await page.evaluate(() => om('cardOrderModal')); await page.waitForTimeout(150);
    const md = await R(page, '#cardOrderModal .md');
    check(`${tag}: bottom sheet hugs the ${a === 90 ? 'right' : 'left'} edge, on screen`, inVp(md, W, H) && (a === 90 ? md.right > W - 2 : md.left < 2) && md.w < W, JSON.stringify(md));
    await page.screenshot({ path: `${SHOTS}/lock-${W}x${H}-${a}-sheet.png` });
    await page.evaluate(() => cm('cardOrderModal'));
    await page.evaluate(() => toast('Saved', 'ok')); await page.waitForTimeout(150);
    const tb = await R(page, '#tc > *');
    check(`${tag}: toast rotates with the app, on screen, at the app top`, inVp(tb, W, H) && tb.h > tb.w && (a === 90 ? tb.left < 60 : tb.right > W - 60), JSON.stringify(tb));
    await page.screenshot({ path: `${SHOTS}/lock-${W}x${H}-${a}-home.png` });
    check(`${tag}: no page errors`, errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
  // Every tab and the live workout fit the frame width in the rotated frame (no sideways overflow), on the narrowest phone.
  { const cex = [{ id: 'cex1', name: 'Barbell Bench Press', muscle: 'chest', equip: 'barbell', tracking: 'weight_reps', category: 'strength', notes: '', images: [], _c: true }];
    const { page, ctx, errors } = await phone({ width: 667, height: 375, angle: 90, now: SEP15, seed: { cex, routines: [{ id: 'r1', name: 'Push', desc: '', exercises: ['cex1'] }], hist: [wk('2026-09-10', [ex('Barbell Bench Press', [[185, 5]])])] } });
    const overflow = () => page.evaluate(() => { const r = (document.documentElement.matches('.jk-doc:not([data-rot])') ? document.scrollingElement : document.getElementById('jkRoot')); return r.scrollWidth - r.clientWidth; });
    for (const t of ['home', 'routines', 'exercises', 'metrics', 'leaderboard']) {
      await page.evaluate(t => sp(t), t); await page.waitForTimeout(200);
      check(`lock @90 667x375: ${t} tab has no sideways overflow`, (await overflow()) <= 1, String(await overflow()));
      if (t === 'metrics') await page.screenshot({ path: `${SHOTS}/lock-667x375-90-metrics.png` });
    }
    await page.evaluate(() => startRW('r1')); await page.waitForTimeout(300);
    check('lock @90 667x375: live workout has no sideways overflow and the top bar sits at the app top', (await overflow()) <= 1 && (await R(page, '.ab')).left < 2, JSON.stringify(await R(page, '.ab')));
    await page.screenshot({ path: `${SHOTS}/lock-667x375-90-workout.png` });
    check('lock @90 667x375: no page errors browsing tabs + workout', errors.length === 0, errors.join(' | '));
    await ctx.close(); }
  // Native touch scroll follows the APP's vertical axis (the screen's horizontal axis) in the rotated frame.
  for (const a of [90, 270]) {
    const { page, ctx } = await phone({ width: 844, height: 390, angle: a, now: SEP15 });
    await page.evaluate(() => { const d = document.createElement('div'); d.style.height = '3000px'; d.id = 'spacer'; document.getElementById('page-home').appendChild(d); });
    const cdp = await ctx.newCDPSession(page);
    const tp = (t, x, y) => cdp.send('Input.dispatchTouchEvent', { type: t, touchPoints: t === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
    const swipe = async (x, y, dx, dy) => { await tp('touchStart', x, y); for (let i = 1; i <= 15; i++) { await tp('touchMove', x + dx * i / 15, y + dy * i / 15); await page.waitForTimeout(20); } await tp('touchEnd'); await page.waitForTimeout(700); };
    const top = () => page.evaluate(() => (document.documentElement.matches('.jk-doc:not([data-rot])') ? document.scrollingElement : document.getElementById('jkRoot')).scrollTop);
    // App down (content up) = finger toward the phone-top edge: left for 90, right for 270.
    await swipe(400, 200, a === 90 ? -220 : 220, 0);
    const t1 = await top();
    check(`lock @${a}: touch swipe along the screen's horizontal axis scrolls the app`, t1 > 50, String(t1));
    await swipe(400, 200, a === 90 ? 220 : -220, 0);
    const t2 = await top();
    check(`lock @${a}: swiping back scrolls up again`, t2 < t1 - 50, `${t2} < ${t1}`);
    await swipe(400, 200, a === 90 ? -220 : 220, 0);
    { const n = await R(page, 'nav'), h = await R(page, '#page-home .ph');
      check(`lock @${a}: sticky header + fixed nav stay put while scrolled`, inVp(n, 844, 390) && (a === 90 ? n.right > 814 && h.left < 2 : n.left < 30 && h.right > 842), JSON.stringify({ n, h })); }
    check(`lock @${a}: the window itself never scrolls`, await page.evaluate(() => scrollX === 0 && scrollY === 0));
    await ctx.close();
  }
  // Drag-to-reorder uses the app's vertical axis. Move the first card down past the second by dragging along screen-X.
  for (const a of [90, 270]) {
    const { page, ctx, errors } = await phone({ width: 844, height: 390, angle: a, now: SEP15 });
    await page.evaluate(() => openCardOrder()); await page.waitForTimeout(200);
    const ids0 = await page.evaluate(() => [...document.querySelectorAll('#cardOrderList [data-id]')].map(e => e.dataset.id));
    const h = await page.locator('#cardOrderList .cdrag').first().boundingBox();
    const rows = await page.evaluate(() => [...document.querySelectorAll('#cardOrderList [data-id]')].slice(0, 2).map(e => { const b = e.getBoundingClientRect(); return { l: b.left, r: b.right }; }));
    const step = Math.abs(rows[1].l - rows[0].l);   // one row, along screen-X
    const dir = a === 90 ? 1 : -1;                   // app-down = screen-right for 90, screen-left for 270
    const cx = h.x + h.width / 2, cy = h.y + h.height / 2;
    await page.mouse.move(cx, cy); await page.mouse.down();
    await page.mouse.move(cx + dir * step * 0.6, cy, { steps: 4 }); await page.mouse.move(cx + dir * step * 1.3, cy, { steps: 4 });
    await page.mouse.up(); await page.waitForTimeout(250);
    const ids1 = await page.evaluate(() => (gSet().cardOrder || []).slice());
    check(`lock @${a}: drag-to-reorder moves card ${ids0[0]} below ${ids0[1]} (app-axis mapping)`, ids1[0] === ids0[1] && ids1[1] === ids0[0], JSON.stringify({ ids0, ids1 }));
    check(`lock @${a}: reorder no page errors`, errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
  // Routine sections (2026-09-29): grouping, alphabetical default, section CRUD,
  // and the extended drag machinery -- section headers reorder, routines reorder
  // within their own section, cross-section drag is not attempted (not required).
  { const cex = [
      { id: 'cexChest', name: 'Bench Press', muscle: 'chest', equip: 'barbell', tracking: 'weight_reps', category: 'strength', notes: '', images: [], _c: true },
      { id: 'cexBack', name: 'Row', muscle: 'back', equip: 'barbell', tracking: 'weight_reps', category: 'strength', notes: '', images: [], _c: true },
    ];
    const routines = [
      { id: 'rA', name: 'Push Day', desc: '', exercises: ['cexChest'] },
      { id: 'rB', name: 'Bench Day', desc: '', exercises: ['cexChest'] },
      { id: 'rC', name: 'Pull Day', desc: '', exercises: ['cexBack'] },
      { id: 'rD', name: 'Row Day', desc: '', exercises: ['cexBack'] },
    ];
    const { page, ctx, errors } = await phone({ seed: { cex, routines } });
    // Force the migration synchronously instead of waiting on the app's own DB-load-gated
    // boot timer -- these are custom exercises, so classification doesn't depend on the DB.
    await page.evaluate(() => migrateRoutineSections());
    await page.evaluate(() => sp('routines')); await page.waitForTimeout(150);

    const secNames0 = await page.evaluate(() => [...document.querySelectorAll('#routinesList .rsec')].map(e => e.querySelector('.blk-t').textContent.trim()));
    check('sections: auto-suggest grouped routines into Chest and Back', JSON.stringify(secNames0) === JSON.stringify(['Chest', 'Back']), JSON.stringify(secNames0));
    const mainOrder0 = await page.evaluate(() => [...document.querySelectorAll('#routinesList .rc .rn')].map(e => e.textContent.trim()));
    check('sections: routines list alphabetical within each section by default', JSON.stringify(mainOrder0) === JSON.stringify(['Bench Day', 'Push Day', 'Pull Day', 'Row Day']), JSON.stringify(mainOrder0));
    fs.mkdirSync(SHOTS, { recursive: true });
    await page.screenshot({ path: `${SHOTS}/routine-sections.png`, fullPage: true });

    await page.evaluate(() => openRoutineOrder()); await page.waitForTimeout(150);
    const secNamesM0 = await page.evaluate(() => [...document.querySelectorAll('#routineOrderList > [data-id]')].map(e => e.querySelector('.rosec-name').textContent.trim()));
    check('routine reorder modal: sections listed Chest then Back (creation order)', JSON.stringify(secNamesM0) === JSON.stringify(['Chest', 'Back']), JSON.stringify(secNamesM0));
    const chestSecId = await page.evaluate(() => gRS()[0].id), backSecId = await page.evaluate(() => gRS()[1].id);
    const chestIds0 = await page.evaluate(id => [...document.querySelectorAll(`#secROList-${id} [data-id]`)].map(e => e.dataset.id), chestSecId);
    check('routine reorder modal: Chest routines alphabetical (Bench Day, Push Day)', JSON.stringify(chestIds0) === JSON.stringify(['rB', 'rA']), JSON.stringify(chestIds0));
    const backIds0 = await page.evaluate(id => [...document.querySelectorAll(`#secROList-${id} [data-id]`)].map(e => e.dataset.id), backSecId);
    check('routine reorder modal: Back routines alphabetical (Pull Day, Row Day)', JSON.stringify(backIds0) === JSON.stringify(['rC', 'rD']), JSON.stringify(backIds0));

    // Drag within the Chest section: swap Bench Day / Push Day.
    const h = await page.locator(`#secROList-${chestSecId} .cdrag`).first().boundingBox();
    const rows = await page.evaluate(id => [...document.querySelectorAll(`#secROList-${id} [data-id]`)].slice(0, 2).map(e => { const b = e.getBoundingClientRect(); return { t: b.top, b: b.bottom }; }), chestSecId);
    const step = rows[1].t - rows[0].t;
    const cx = h.x + h.width / 2, cy = h.y + h.height / 2;
    await page.mouse.move(cx, cy); await page.mouse.down();
    await page.mouse.move(cx, cy + step * 0.6, { steps: 4 }); await page.mouse.move(cx, cy + step * 1.3, { steps: 4 });
    await page.mouse.up(); await page.waitForTimeout(200);
    const chestIds1 = await page.evaluate(id => [...document.querySelectorAll(`#secROList-${id} [data-id]`)].map(e => e.dataset.id), chestSecId);
    check('routine reorder modal: drag moves Push Day above Bench Day within Chest', JSON.stringify(chestIds1) === JSON.stringify(['rA', 'rB']), JSON.stringify(chestIds1));
    const chestOrderSaved = await page.evaluate(id => gRS().find(s => s.id === id).order, chestSecId);
    check('routine reorder modal: manual within-section order persisted', JSON.stringify(chestOrderSaved) === JSON.stringify(['rA', 'rB']), JSON.stringify(chestOrderSaved));
    const backOrderUntouched = await page.evaluate(id => gRS().find(s => s.id === id).order, backSecId);
    check('routine reorder modal: dragging one section does not touch another', backOrderUntouched === null, JSON.stringify(backOrderUntouched));

    // Drag the Chest section header below Back.
    const h2 = await page.locator('#routineOrderList .sec-cdrag').first().boundingBox();
    const secBoxes = await page.evaluate(() => [...document.querySelectorAll('#routineOrderList > [data-id]')].map(e => { const b = e.getBoundingClientRect(); return { t: b.top, b: b.bottom }; }));
    const stepSec = secBoxes[1].t - secBoxes[0].t;
    const cx2 = h2.x + h2.width / 2, cy2 = h2.y + h2.height / 2;
    await page.mouse.move(cx2, cy2); await page.mouse.down();
    await page.mouse.move(cx2, cy2 + stepSec * 0.6, { steps: 4 }); await page.mouse.move(cx2, cy2 + stepSec * 1.3, { steps: 4 });
    await page.mouse.up(); await page.waitForTimeout(250);
    const secNamesM1 = await page.evaluate(() => [...document.querySelectorAll('#routineOrderList > [data-id]')].map(e => e.querySelector('.rosec-name').textContent.trim()));
    check('routine reorder modal: drag moves Back above Chest', JSON.stringify(secNamesM1) === JSON.stringify(['Back', 'Chest']), JSON.stringify(secNamesM1));
    const secOrderSaved = await page.evaluate(() => gRS().map(s => s.name));
    check('routine reorder modal: section order persisted to storage', JSON.stringify(secOrderSaved) === JSON.stringify(['Back', 'Chest']), JSON.stringify(secOrderSaved));

    await page.evaluate(() => cm('routineOrderModal'));
    // textContent, not innerText: .blk-t renders section names UPPERCASE via CSS, textContent doesn't.
    const secNamesMain = () => page.evaluate(() => [...document.querySelectorAll('#routinesList .rsec .blk-t')].map(e => e.textContent.trim()));
    const routineNamesMain = () => page.evaluate(() => [...document.querySelectorAll('#routinesList .rc .rn')].map(e => e.textContent.trim()));
    check('sections: My routines list reflects the new section order', JSON.stringify(await secNamesMain()) === JSON.stringify(['Back', 'Chest']), JSON.stringify(await secNamesMain()));
    const routineOrderNames = await routineNamesMain();
    check('sections: My routines list reflects the new in-section order', routineOrderNames.indexOf('Push Day') < routineOrderNames.indexOf('Bench Day'), JSON.stringify(routineOrderNames));

    // Inline rename + add section.
    await page.evaluate(id => renameSection(id, 'Push/Pull'), backSecId);
    const secNamesRenamed = await secNamesMain();
    check('sections: inline rename persists and re-renders', secNamesRenamed.includes('Push/Pull') && !secNamesRenamed.includes('Back'), JSON.stringify(secNamesRenamed));
    await page.evaluate(() => addSectionPrompt());
    await page.waitForTimeout(100);
    await page.fill('#cfInput', 'Cardio');
    await page.evaluate(() => document.getElementById('cfOk').click());
    await page.waitForTimeout(100);
    const cardioExists = await page.evaluate(() => gRS().some(s => s.name === 'Cardio'));
    check('sections: "+ Section" creates a new (empty) section', cardioExists);

    // "+ Section" lives inside the Reorder popup (moved out of the My routines header,
    // Mr. Roni 2026-09-30) -- creating one there must show up in the drag list live,
    // without closing/reopening the modal.
    await page.evaluate(() => openRoutineOrder()); await page.waitForTimeout(150);
    const secCountBefore = await page.evaluate(() => document.querySelectorAll('#routineOrderList > [data-id]').length);
    await page.evaluate(() => addSectionPrompt());
    await page.waitForTimeout(100);
    await page.fill('#cfInput', 'Mobility');
    await page.evaluate(() => document.getElementById('cfOk').click());
    await page.waitForTimeout(100);
    const modalStillOpen = await page.evaluate(() => document.getElementById('routineOrderModal').classList.contains('open'));
    check('routine reorder modal: stays open after adding a section from inside it', modalStillOpen);
    const secNamesAfterAdd = await page.evaluate(() => [...document.querySelectorAll('#routineOrderList > [data-id]')].map(e => e.querySelector('.rosec-name').textContent.trim()));
    check('routine reorder modal: "+ Section" adds the new section to the live drag list without reopening', secNamesAfterAdd.length === secCountBefore + 1 && secNamesAfterAdd.includes('Mobility'), JSON.stringify(secNamesAfterAdd));
    await page.evaluate(() => cm('routineOrderModal'));

    check('sections: no page errors', errors.length === 0, errors.join(' | '));
    await ctx.close(); }

  // Routine sections collapsible (2026-09-30): whole header row toggles, chevron rotates,
  // collapsed state hides the section's routine cards and persists across a reload; renaming
  // a section (contenteditable title, onblur) still works -- a click landing on the title
  // itself must not be swallowed as a collapse toggle.
  { const cex = [{ id: 'cexChestC', name: 'Bench Press', muscle: 'chest', equip: 'barbell', tracking: 'weight_reps', category: 'strength', notes: '', images: [], _c: true }];
    const routines = [{ id: 'rC1', name: 'Push Day', desc: '', exercises: ['cexChestC'] }];
    const { page, ctx, errors } = await phone({ seed: { cex, routines } });
    await page.evaluate(() => migrateRoutineSections());
    await page.evaluate(() => sp('routines')); await page.waitForTimeout(150);

    const secId = await page.evaluate(() => gRS()[0].id);
    const cardCount0 = await page.evaluate(() => document.querySelectorAll('#routinesList .rsec .rc').length);
    check('collapsible: section starts expanded with its routine card visible', cardCount0 === 1, cardCount0);
    const chevRot0 = await page.evaluate(() => getComputedStyle(document.querySelector('#routinesList .rsec .blk-chev')).transform);

    // Tap the header row itself (not the title) to collapse.
    await page.evaluate(() => document.querySelector('#routinesList .rsec .blk-head').click());
    await page.waitForTimeout(50);
    const collapsedNow = await page.evaluate(() => document.querySelector('#routinesList .rsec').classList.contains('collapsed'));
    const cardsHidden = await page.evaluate(() => document.querySelectorAll('#routinesList .rsec .rc').length);
    check('collapsible: tapping the header row collapses the section and hides its routine card', collapsedNow && cardsHidden === 0, JSON.stringify({ collapsedNow, cardsHidden }));
    const chevRot1 = await page.evaluate(() => getComputedStyle(document.querySelector('#routinesList .rsec .blk-chev')).transform);
    check('collapsible: chevron glyph rotates to show the collapsed state', chevRot1 !== chevRot0, JSON.stringify({ chevRot0, chevRot1 }));
    const storedCollapsed = await page.evaluate(() => S.g('collapsedSections'));
    check('collapsible: collapsed section id saved under collapsedSections', Array.isArray(storedCollapsed) && storedCollapsed.length === 1, JSON.stringify(storedCollapsed));

    // Reload the page (simulates a later visit) -- collapsed state must persist.
    await page.reload();
    await page.waitForFunction(() => document.querySelector('nav') && document.querySelector('nav').style.display === 'flex');
    await page.evaluate(() => sp('routines')); await page.waitForTimeout(150);
    const collapsedAfterReload = await page.evaluate(() => document.querySelector('#routinesList .rsec').classList.contains('collapsed'));
    const cardsAfterReload = await page.evaluate(() => document.querySelectorAll('#routinesList .rsec .rc').length);
    check('collapsible: collapsed state persists across a reload', collapsedAfterReload && cardsAfterReload === 0, JSON.stringify({ collapsedAfterReload, cardsAfterReload }));

    // Tap again to expand.
    await page.evaluate(() => document.querySelector('#routinesList .rsec .blk-head').click());
    await page.waitForTimeout(50);
    const expandedAgain = await page.evaluate(() => !document.querySelector('#routinesList .rsec').classList.contains('collapsed'));
    const cardsExpanded = await page.evaluate(() => document.querySelectorAll('#routinesList .rsec .rc').length);
    check('collapsible: tapping the header row again expands the section', expandedAgain && cardsExpanded === 1, JSON.stringify({ expandedAgain, cardsExpanded }));

    // Renaming the section must still work post-change.
    await page.evaluate(id => renameSection(id, 'Chest Renamed'), secId);
    const nameAfterRename = await page.evaluate(() => document.querySelector('#routinesList .rsec .blk-t').textContent.trim());
    const stillExpandedAfterRename = await page.evaluate(() => !document.querySelector('#routinesList .rsec').classList.contains('collapsed'));
    check('collapsible: renaming a section still works and does not toggle collapse', nameAfterRename === 'Chest Renamed' && stillExpandedAfterRename, JSON.stringify({ nameAfterRename, stillExpandedAfterRename }));

    // A click landing directly on the editable title (not the row background) must not
    // collapse the section -- it has to reach the contenteditable for focus/editing instead.
    await page.evaluate(() => document.querySelector('#routinesList .rsec .blk-t').click());
    await page.waitForTimeout(50);
    const stillExpandedAfterTitleClick = await page.evaluate(() => !document.querySelector('#routinesList .rsec').classList.contains('collapsed'));
    check('collapsible: clicking the editable title itself does not collapse the section', stillExpandedAfterTitleClick);

    check('collapsible: no page errors', errors.length === 0, errors.join(' | '));
    await ctx.close(); }

  // Routine sections: auto-suggest at save time, section-picker override, and the
  // one-time migration of legacy routines saved before sections existed.
  { const cexLegs = { id: 'cexLegs', name: 'Squat', muscle: 'legs', equip: 'barbell', tracking: 'weight_reps', category: 'strength', notes: '', images: [], _c: true };
    const { page, ctx, errors } = await phone({ seed: { cex: [cexLegs] } });
    await page.evaluate(() => { openCR(); document.getElementById('rName').value = 'Squat Day'; rExs.push('cexLegs'); });
    const defaultSel = await page.evaluate(() => document.getElementById('rSection').value);
    check('routine picker: new routine defaults to Auto-suggest', defaultSel === '', defaultSel);
    await page.evaluate(() => saveR());
    const savedLegs = await page.evaluate(() => gR().find(r => r.name === 'Squat Day'));
    const legsSecName = await page.evaluate(id => (gRS().find(s => s.id === id) || {}).name, savedLegs.sectionId);
    check('saveR(): auto-suggests the Legs section from the routine\'s exercises', legsSecName === 'Legs', legsSecName);

    const chestId = await page.evaluate(() => findOrCreateSection('Chest'));
    await page.evaluate(() => { openCR(); document.getElementById('rName').value = 'Odd One'; rExs.push('cexLegs'); });
    await page.evaluate(id => { document.getElementById('rSection').value = id; }, chestId);
    await page.evaluate(() => saveR());
    const savedOdd = await page.evaluate(() => gR().find(r => r.name === 'Odd One'));
    check('routine picker: explicit section choice overrides the auto-suggestion', savedOdd.sectionId === chestId, savedOdd.sectionId);

    // "+ New section..." from inside the edit-routine modal.
    await page.evaluate(() => { openCR(); document.getElementById('rName').value = 'New Sec Day'; });
    await page.evaluate(() => { document.getElementById('rSection').value = '__new__'; document.getElementById('rSection').dispatchEvent(new Event('change')); });
    await page.waitForTimeout(100);
    await page.fill('#cfInput', 'Cardio Blast');
    await page.evaluate(() => document.getElementById('cfOk').click());
    await page.waitForTimeout(100);
    const pickedNewTxt = await page.evaluate(() => document.getElementById('rSection').selectedOptions[0].textContent);
    check('routine picker: "+ New section" creates and selects it', pickedNewTxt === 'Cardio Blast', pickedNewTxt);
    await page.evaluate(() => saveR());
    const savedNew = await page.evaluate(() => gR().find(r => r.name === 'New Sec Day'));
    const newSecName = await page.evaluate(id => (gRS().find(s => s.id === id) || {}).name, savedNew.sectionId);
    check('routine picker: routine saved into the section created via the picker', newSecName === 'Cardio Blast', newSecName);

    // Editing an already-sectioned routine defaults the picker to its current section
    // (does not silently re-suggest and move it).
    await page.evaluate(() => editR(gR().find(r => r.name === 'Squat Day').id));
    const editSel = await page.evaluate(() => document.getElementById('rSection').value);
    check('routine picker: editing preselects the routine\'s current section', editSel === savedLegs.sectionId, editSel);
    await page.evaluate(() => saveR());
    const reSaved = await page.evaluate(() => gR().find(r => r.name === 'Squat Day'));
    check('saveR(): re-saving without touching the picker keeps the same section', reSaved.sectionId === savedLegs.sectionId);
    check('routine picker: no page errors', errors.length === 0, errors.join(' | '));
    await ctx.close(); }

  { // Migration: routines saved before this feature (no sectionId at all) get filed
    // into a sane section on first load, with no crash and no data loss.
    const routines = [{ id: 'legacy1', name: 'Legacy A', desc: '', exercises: [] }, { id: 'legacy2', name: 'Legacy B', desc: '', exercises: [] }];
    const { page, ctx, errors } = await phone({ seed: { routines } });
    for (let i = 0; i < 50; i++) { if (await page.evaluate(() => gR().every(r => r.sectionId))) break; await page.waitForTimeout(100); }
    const migrated = await page.evaluate(() => gR().map(r => ({ name: r.name, sectionId: r.sectionId })));
    check('migration: every legacy routine gets a sectionId', migrated.every(r => r.sectionId), JSON.stringify(migrated));
    const resolves = await page.evaluate(ids => { const s = gRS(); return ids.every(id => s.some(x => x.id === id)); }, migrated.map(r => r.sectionId));
    check('migration: assigned sectionIds resolve to real sections', resolves);
    const names = await page.evaluate(() => gR().map(r => r.name).sort());
    check('migration: no data loss -- both legacy routines still present', JSON.stringify(names) === JSON.stringify(['Legacy A', 'Legacy B']), JSON.stringify(names));
    await page.evaluate(() => sp('routines'));
    check('migration: routines tab renders with no crash', await page.locator('#page-routines').isVisible());
    check('migration: no page errors', errors.length === 0, errors.join(' | '));
    await ctx.close(); }

  { // Routines added via "Add to Routines" (Trusted Programs) must get a real
    // sectionId immediately, not fall into the orphan bucket until next reload.
    const { page, ctx, errors } = await phone({});
    await page.evaluate(() => addCurated(0));
    await page.waitForTimeout(150);
    const added = await page.evaluate(() => gR());
    check('addCurated(): adds at least one routine', added.length > 0, String(added.length));
    const bad = await page.evaluate(() => gR().filter(r => !r.sectionId || !gRS().some(s => s.id === r.sectionId)));
    check('addCurated(): every added routine gets a real sectionId immediately', bad.length === 0, JSON.stringify(bad));
    check('addCurated(): no page errors', errors.length === 0, errors.join(' | '));
    await ctx.close(); }
  // Typing works in the rotated frame and the field is not hidden (keyboard bug must not regress).
  // Uses afModal as a stand-in modal-with-input (login moved inline into onboarding
  // 2026-10-21 and #loginModal no longer exists; this test is about the rotated-keyboard-lock
  // bug in general, not login specifically).
  { const { page, ctx } = await phone({ width: 844, height: 390, angle: 90 });
    await page.evaluate(() => om('afModal')); await page.waitForTimeout(150);
    const inp = page.locator('#afModal input').first();
    await inp.tap(); await page.keyboard.type('abc');
    check('lock @90: focused input stays visible, keeps focus, accepts typing', (await inp.inputValue()) === 'abc' && (await inp.isVisible()) && (await page.evaluate(() => document.body.classList.contains('kb'))));
    check('lock @90: modal input is on screen', inVp(await R(page, '#afModal input'), 844, 390));
    await page.screenshot({ path: `${SHOTS}/lock-844x390-90-modal.png` });
    await ctx.close(); }
  // Unchanged: portrait, keyboard-shrunk portrait, tablet, desktop.
  { const { page, ctx } = await phone({ width: 390, height: 844, angle: 0 });
    const s = await st(page), nav = await R(page, 'nav');
    // body is position:fixed unconditionally now (2026-10-12, document never scrolls -- see
    // jacked-pwa/index.html), so s.pos no longer distinguishes the rotate-lock from plain
    // portrait; data-rot/transform/guard still do.
    check('portrait: no data-rot, no transform, guard hidden', s.rot === null && s.tf === 'none' && s.guard === 'none', JSON.stringify(s));
    check('portrait: nav is a wide pill at the bottom', nav.w > nav.h * 3 && nav.bottom > 800 && nav.bottom <= 844, JSON.stringify(nav));
    check('portrait (browser tab, jk-doc): the document scrolls, html/body/#jkRoot are not pinned', await page.evaluate(() => { const h = document.documentElement, c = getComputedStyle(document.getElementById('jkRoot')), b = getComputedStyle(document.body); return h.classList.contains('jk-doc') && c.position === 'static' && b.position === 'static' && document.scrollingElement.scrollHeight > innerHeight; }));
    await page.screenshot({ path: `${SHOTS}/lock-portrait-unchanged.png` }); await ctx.close(); }
  { // keyboard-shrunk portrait (~360x300 layout viewport reads as landscape); worst case: device reports angle 90 anyway.
    for (const a of [0, 90]) {
      const { page, ctx } = await phone({ width: 390, height: 300, angle: a });
      const s = await st(page);
      check(`keyboard-shrunk 390x300 (angle ${a}): app NOT rotated and NOT hidden`, s.tf === 'none' && s.guard === 'none' && s.navDisp === 'flex' && await page.evaluate(() => document.getElementById('page-home').offsetHeight > 0), JSON.stringify(s));
      await ctx.close(); } }
  { const { page, ctx } = await phone({ width: 1024, height: 768, angle: 90 });
    const s = await st(page);
    check('tablet landscape 1024x768 (portrait-natural, angle 90): untouched', s.tf === 'none' && s.guard === 'none', JSON.stringify(s));
    await ctx.close(); }
  { const { page, ctx } = await phone({ width: 1000, height: 500, angle: 0 });
    const s = await st(page);
    check('short desktop window (angle 0): old rotate prompt, app hidden, NOT rotated', s.tf === 'none' && s.guard === 'flex' && s.navDisp === 'none', JSON.stringify(s));
    await ctx.close(); }
  // Fallbacks: no orientation info -> rotate prompt; screen.orientation-only browsers still lock.
  { const { page, ctx } = await phone({ width: 844, height: 390, angle: 'none' });
    const s = await st(page);
    check('no orientation API at all: falls back to the rotate prompt', s.rot === null && s.tf === 'none' && s.guard === 'flex' && s.navDisp === 'none', JSON.stringify(s));
    await page.screenshot({ path: `${SHOTS}/lock-fallback-guard.png` }); await ctx.close(); }
  for (const a of [90, 270]) {
    const { page, ctx } = await phone({ width: 844, height: 390, angle: a, via: 'so' });
    const s = await st(page);
    check(`screen.orientation.angle-only (${a}): locks in the same direction`, s.rot === String(a) && s.tf === (a === 90 ? 'matrix(0, -1, 1, 0, 0, 390)' : 'matrix(0, 1, -1, 0, 844, 0)') && s.guard === 'none', JSON.stringify(s));
    await ctx.close(); }
  // Live rotation via real CDP emulation: portrait -> landscape both ways -> portrait.
  { const { page, ctx, errors } = await phone({ width: 390, height: 844 });
    const cdp = await ctx.newCDPSession(page);
    const rot = async (w, h, angle, type) => { await cdp.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true, screenOrientation: { angle, type } }); await page.waitForTimeout(250); return st(page); };
    const l90 = await rot(844, 390, 90, 'landscapePrimary'), l270 = await rot(844, 390, 270, 'landscapeSecondary'), p = await rot(390, 844, 0, 'portraitPrimary');
    check('live rotate: portrait -> 90 -> 270 -> portrait updates the lock each time', l90.rot === '90' && l90.tf.startsWith('matrix(0, -1') && l270.rot === '270' && l270.tf.startsWith('matrix(0, 1') && p.rot === null && p.tf === 'none', JSON.stringify([l90, l270, p]));
    check('live rotate: no page errors', errors.length === 0, errors.join(' | '));
    await ctx.close(); }
}

async function suggestions() {
  // "Suggested today" ranks by days since last trained: what he did yesterday must not appear,
  // and every button must match its row (no "Start Chest" under Arms).
  const m = (name, muscle, id) => ({ ...ex(name, [[100, 8]], 'weight_reps', id), muscle });
  const hist = [
    wk('2026-09-24', [m('Bench', 'chest', 'e-bench'), m('Curl', 'biceps', 'e-curl')]),
    wk('2026-09-22', [m('Core A', 'abdominals', 'e-core')]),
    wk('2026-09-21', [m('Row', 'lats', 'e-row')]),
    wk('2026-09-20', [m('Hip thrust', 'glutes', 'e-hip')]),
    wk('2026-09-18', [m('Press', 'shoulders', 'e-ohp')]),
    wk('2026-09-15', [m('Squat', 'quadriceps', 'e-squat'), m('Leg press', 'quadriceps', 'e-lp')]),
  ];
  const routines = [{ id: 'r1', name: 'Chest 2', desc: '', exercises: ['e-bench'] }, { id: 'r2', name: 'Push', desc: '', exercises: ['e-bench', 'e-ohp', 'e-curl'] }];
  const { page, ctx, errors } = await phone({ seed: { hist, routines }, now: new Date('2026-09-25T19:14:00-06:00') });
  await page.evaluate(() => { S.s('suggestDismiss', ''); renderSuggest(); });
  const rows = await page.evaluate(() => [...document.querySelectorAll('#suggestCard > div > div[style*="border-top"]')].map(r => r.innerText.replace(/\s+/g, ' ').trim()).filter(t => !/Trusted pick/i.test(t)));
  const txt = rows.join(' | ');
  check('suggestions: top 3 are the longest gaps (legs, shoulders, glutes)', /^Legs/.test(rows[0]) && /^Shoulders/.test(rows[1]) && /^Glutes/.test(rows[2]), txt);
  check('suggestions: chest/arms trained yesterday are not suggested', !/Chest|Arms/.test(txt.replace(/Chest 2/g, '')) , txt);
  check('suggestions: never a mismatched routine button (no routine covers legs)', !/Start (Chest|Push)/.test(txt), txt);
  await page.locator('#suggestCard button', { hasText: /^Start$/ }).first().click();
  const w = await page.evaluate(() => aw && { name: aw.name, ex: aw.exercises.map(e => e.exId) });
  check('suggestions: no-routine Start seeds the group\'s own most-done exercises', w && w.name === 'Legs' && w.ex.includes('e-squat') && w.ex.includes('e-lp'), JSON.stringify(w));
  check('suggestions: starting it saved no routine', (await page.evaluate(() => gR().length)) === 2);
  check('suggestions: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}

async function suggestTrained() {
  // "Suggested today" must know what a workout trained even when the stored muscle is the
  // primary only (squat = quads) or blank. Mr. Roni 2026-09-25: Glutes showed 134d while he
  // leg-pressed/squatted every week. Leg day logged 9/19 at 10:30pm Denver = 9/20 UTC.
  const lift = (id, name, muscle) => ({ ...ex(name, [[135, 8]], 'weight_reps', id), muscle });
  const at = (d, h, exs, extra = {}) => ({ ...wk(d, exs), date: new Date(`${d}T${h}:00-06:00`).toISOString(), ...extra });
  const cex = [{ id: 'cexAb', name: 'Torso Machine', muscle: 'abdominals', equip: 'machine', tracking: 'weight_reps', category: 'strength', notes: '', images: [], _c: true }];
  const hist = [
    at('2026-09-24', '18:00', [lift('Barbell_Bench_Press_-_Medium_Grip', 'Bench Press', 'chest'), lift('Barbell_Curl', 'Curl', 'biceps')]),
    at('2026-09-23', '18:00', [lift('Pullups', 'Pullups', 'lats'), lift('Side_Lateral_Raise', 'Lateral Raise', 'shoulders')]),
    at('2026-09-22', '18:00', [{ ...lift('cexAb', '', ''), name: '' }]),                  // blank stored muscle AND name
    at('2026-09-19', '22:30', [lift('Barbell_Full_Squat', 'Full Squat (barbell)', 'quadriceps'), lift('Romanian_Deadlift', 'Romanian Deadlift (barbell)', 'hamstrings')]),
    at('2026-05-14', '14:00', [lift('imp_hip_abduction_machine_', 'Hip Abduction (Machine)', 'glutes')]),
  ];
  const routines = [{ id: 'rLegs', name: 'Legs', desc: '', exercises: ['Barbell_Full_Squat'] }];
  const { page, ctx, errors } = await phone({ seed: { hist, cex, routines }, now: new Date('2026-09-25T23:38:00-06:00') });
  const rowsNow = async () => { await page.evaluate(() => { S.s('suggestDismiss', ''); renderSuggest(); });
    return page.evaluate(() => [...document.querySelectorAll('#suggestCard > div > div[style*="border-top"]')].map(r => r.innerText.replace(/\s+/g, ' ').trim()).filter(t => !/Trusted pick/i.test(t))); };
  // Without the exercise library (offline / still loading): names alone must carry squat + RDL.
  await page.evaluate(async () => { for (let i = 0; i < 100 && dbLoading; i++) await new Promise(r => setTimeout(r, 100)); window._db = allDB; allDB = []; });
  let rows = await rowsNow(), txt = rows.join(' | ');
  check('suggest-trained: squat + RDL day marks Legs trained (6d, not the UTC day)', rows.some(r => /^Legs · 6d since last/.test(r)), txt);
  check('suggest-trained: squat + RDL day marks Glutes trained too (6d, not 134d)', rows.some(r => /^Glutes · 6d since last/.test(r)), txt);
  check('suggest-trained: blank stored muscle still counts via the library (Core 3d)', rows.some(r => /^Core · 3d since last/.test(r)), txt);
  // With the exercise-db entry: secondary glutes on a lift whose NAME says nothing about glutes.
  await page.evaluate(() => { allDB = [...window._db.filter(e => e.id !== 'Zz_Hinge'), { id: 'Zz_Hinge', name: 'Zz Hinge', primaryMuscles: ['hamstrings'], secondaryMuscles: ['glutes', 'lower back'], equipment: 'barbell', images: [] },
    { id: 'Zz_Core', name: 'Zz Brace', primaryMuscles: ['abdominals'], secondaryMuscles: [], equipment: 'body only', images: [] }]; });
  const g = await page.evaluate(() => ({
    hinge: [...exGroups({ exId: 'Zz_Hinge', name: 'Zz Hinge', muscle: 'hamstrings' })].sort(),
    blankDb: [...exGroups({ exId: 'Zz_Core', name: '', muscle: '' })],
    chest: [...exGroups({ exId: 'Dips_-_Chest_Version', name: 'Dips', muscle: 'chest' })],
    calf: [...exGroups({ exId: 'x', name: 'Calf Press On The Leg Press Machine', muscle: 'calves' })].sort(),
    routine: [...exGroups({ exId: 'mystery', name: 'Thing', muscle: '' }, { routineId: 'rLegs', name: 'Quick Workout' })],
    cardio: [...exGroups({ exId: 'cexRun', name: 'Run', muscle: 'Cardio', tracking: 'distance' }, { routineId: 'rLegs' })],
  }));
  check('suggest-trained: exercise-db secondary glutes count', JSON.stringify(g.hinge) === '["glutes","legs"]', JSON.stringify(g.hinge));
  check('suggest-trained: blank stored muscle resolves from exercise-db primary', JSON.stringify(g.blankDb) === '["core"]', JSON.stringify(g.blankDb));
  check('suggest-trained: chest secondaries do not mark arms/shoulders', JSON.stringify(g.chest) === '["chest"]', JSON.stringify(g.chest));
  check('suggest-trained: calf press on the leg press is legs, not glutes', JSON.stringify(g.calf) === '["legs"]', JSON.stringify(g.calf));
  check('suggest-trained: unknown exercise falls back to its routine (Legs)', JSON.stringify(g.routine) === '["legs"]', JSON.stringify(g.routine));
  check('suggest-trained: cardio in a leg routine is not counted as legs', g.cardio.length === 0, JSON.stringify(g.cardio));
  // Calendar days, both sides local: a date-only key is that local day, 11:38pm is still "today".
  const k = await page.evaluate(() => ({ d: dayKey('2026-09-19'), iso: dayKey('2026-09-20T04:30:00.000Z'), today: dayKey(new Date()), n: calDays('2026-11-02', '2026-10-31') }));
  check('suggest-trained: day keys are local calendar days across the UTC boundary', k.d === '2026-09-19' && k.iso === '2026-09-19' && k.today === '2026-09-25', JSON.stringify(k));
  check('suggest-trained: day count ignores the DST change', k.n === 2, JSON.stringify(k));
  check('suggest-trained: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}

async function badgeLadders() {
  // Badge ladders scale with profile sex and age. Pull-up / Push-up / Cardio-Maxing are sourced per sex, age and (reps)
  // body weight since 2026-10-13 (sourcedRepCardio below); with no body weight they use Strength Level's all-weights row.
  const ladders = async prof => {
    const { page, ctx, errors } = await phone({ seed: { prof: { name: 'T', username: '@t', code: '@t', ...prof }, hist: [] }, now: new Date('2026-09-25T19:14:00-06:00') });
    const r = await page.evaluate(() => { const T = badgeT(); return { T, how: BADGE_HOW['Pull-up-Maxing'], det: BADGE_DETAIL['Bench-Maxing'] }; });
    await ctx.close(); return { ...r, errors };
  };
  const j = a => JSON.stringify(a);
  const m = await ladders({ sex: 'male', birthday: '1995-01-01' });
  const m26 = await ladders({ sex: 'male', birthday: '2000-01-01' });
  // ohpFrac/squatFrac are sourced lb ladders now (2026-10-06), not fractions of body weight; with no body weight
  // set they clamp to the lowest sourced bodyweight row (110 lb male / 90 lb female).
  const clk = a => a.map(x => fmtClockT(x)).join(' ');
  check('badge ladders: male 30 keeps the original lift ladders; pull/push/mile are the sourced no-body-weight rows; Silver is the Bronze/Gold midpoint on every ladder (Mr. Roni, 2026-10-21)', j(m.T.bench) === '[135,225,315]' && j(m.T.ohpFrac) === '[75,85,95]' && j(m.T.squatFrac) === '[155,215,275]' && j(m.T.pullup) === '[13,22,30]' && j(m.T.pushup) === '[39,63,87]' && clk(m.T.cardio) === '8:30 7:35 6:35', j(m.T));
  const none = await ladders({});
  check('badge ladders: no sex or birthday set = male ladders (prime age)', j(none.T) === j(m26.T), j(none.T) + ' vs ' + j(m26.T));
  const f = await ladders({ sex: 'female', birthday: '1995-01-01' });
  check('badge ladders: female 30 is lower on every hand-set strength ladder', f.T.ohpFrac.every((x, i) => x < m.T.ohpFrac[i]) && f.T.squatFrac.every((x, i) => x < m.T.squatFrac[i]) && f.T.pullup.every((x, i) => x < m.T.pullup[i]) && f.T.pushup.every((x, i) => x < m.T.pushup[i]), j(f.T));
  check('badge ladders: female 30 mile ladder is slower', f.T.cardio.every((x, i) => x > m.T.cardio[i]), j(f.T.cardio));
  check('badge ladders: female with no body weight gets the standard bench ladder', j(f.T.bench) === '[135,225,315]', j(f.T.bench));
  check('badge ladders: female ladders still ascend', f.T.pullup[0] < f.T.pullup[1] && f.T.pullup[1] < f.T.pullup[2], j(f.T));
  const old = await ladders({ sex: 'male', birthday: '1960-01-01' });
  check('badge ladders: male 65 is lower than male 30 (strength) and slower (mile)', old.T.bench.every((x, i) => x < m.T.bench[i]) && old.T.cardio.every((x, i) => x > m.T.cardio[i]), j(old.T));
  const teen = await ladders({ sex: 'male', birthday: '2010-01-01' });
  check('badge ladders: a 16-year-old is scaled down on the hand-set ladders', teen.T.pullup[2] < m.T.pullup[2], j(teen.T));
  check('badge ladders: bench has no youth factor (Foster skipped)', j(teen.T.bench) === j(m.T.bench), j(teen.T.bench));
  check('badge ladders: description text follows the ladder and names its source', /Bronze 6, Silver 13, Gold 19\./.test(f.how) && /Strength Level's Intermediate, Advanced and Elite pull-up standards for women aged 31 at any body weight/.test(f.how) && f.det.tiers[2][1] === f.T.bench[2] + ' lb', f.how + ' | ' + j(f.det));
  check('badge ladders: bench popup says it is the standard ladder when body weight is missing', /1 rep\..*Standard numbers: set your sex and body weight in Profile/.test(f.det.how), f.det.how);
  check('badge ladders: male description has no adjusted note', !/Adjusted/.test(m.how), m.how);
  check('badge ladders: no page errors', [m, m26, none, f, old, teen].every(x => x.errors.length === 0), '');
}

// Bench-Maxing from the IPF GOODLIFT formula (Mr. Roni approved "Option A", 2026-09-25): Bronze/Gold from the 30/70
// GOODLIFT points at the lifter's sex and body weight, McCulloch age factor from 41, flat 135 / 315 Bronze/Gold
// without sex or body weight. Silver is always the arithmetic midpoint of Bronze and Gold (Mr. Roni, 2026-10-21),
// and no tier is grandfathered from a retired standard -- the all-time best is always judged on the current ladder
// (the old GOODLIFT-switch grandfather clause was dropped the same day). Expected numbers are the research worked
// tables, with Silver recomputed as the midpoint.
async function benchGoodlift() {
  const OCT15 = new Date('2026-10-15T12:00:00-06:00');
  const run = async ({ prof = {}, lb = 0, hist = [], now = new Date('2026-09-25T19:14:00-06:00') }) => {
    const seed = { prof: { name: 'T', username: '@t', code: '@t', ...prof }, hist };
    if (lb) seed.bw = lb / LB;
    const { page, ctx, errors } = await phone({ seed, now });
    const r = await page.evaluate(() => { const b = computeBadges().find(x => x.name === 'Bench-Maxing'); return { T: badgeT().bench, det: BADGE_DETAIL['Bench-Maxing'], how: BADGE_HOW['Bench-Maxing'], tier: b.tier || null, desc: b.desc, all: b.all && b.all.tier, live: badgeTierForKey('bench', gH()).tier, ohp: badgeT().ohpFrac }; });
    return { ...r, page, ctx, errors };
  };
  const j = a => JSON.stringify(a), errs = [];
  const want = [['female', 114, null, [70, 115, 160]], ['female', 148, null, [80, 135, 190]], ['female', 198, null, [90, 150, 210]],
    ['male', 198, null, [135, 230, 320]], ['male', 198, '1981-01-01', [130, 220, 305]], ['male', 198, '1966-01-01', [100, 170, 240]],
    ['female', 148, '1981-01-01', [80, 130, 180]], ['male', 198, '1986-01-01', [135, 230, 320]]];
  for (const [sex, lb, birthday, T] of want) {
    const r = await run({ prof: birthday ? { sex, birthday } : { sex }, lb });
    check(`bench goodlift: ${sex} ${lb} lb${birthday ? ' born ' + birthday.slice(0, 4) : ''} = ${T.join('/')}`, j(r.T) === j(T), j(r.T));
    errs.push(...r.errors); await r.ctx.close();
  }
  const f = await run({ prof: { sex: 'female', birthday: '1981-01-01' }, lb: 148 });
  check('bench goodlift: popup says how it was worked out', /^Barbell flat bench press .*1 rep\..* Set for your sex and 148 lb body weight, eased for age 45\.$/.test(f.det.how) && !/GOODLIFT|points/i.test(f.det.how), f.det.how);
  check('bench goodlift: tap text says the same (no GOODLIFT points shown, 2026-09-30)', /Set for your sex and 148 lb body weight/.test(f.how) && !/GOODLIFT|points/i.test(f.how) && !/Adjusted for your profile/.test(f.how), f.how);
  const bfType = await f.page.evaluate(() => typeof BADGE_FEMALE);
  check('bench goodlift: BADGE_FEMALE and the whole hand-set legacy ladder are gone (no grandfather mechanism left, Mr. Roni 2026-10-21)', bfType === 'undefined', bfType);
  await f.page.evaluate(() => badgeInfo('Bench-Maxing')); await f.page.waitForTimeout(250);
  const txt = await f.page.evaluate(() => document.getElementById('badgeFullBody').innerText);
  check('bench goodlift: the popup on screen shows the line and the tiers', /Set for your sex and 148 lb body weight/.test(txt) && !/GOODLIFT|points/i.test(txt) && /180 lb/.test(txt) && /130 lb/.test(txt), txt.replace(/\s+/g, ' '));
  await f.page.screenshot({ path: SHOTS + '/bench-goodlift-popup.png' });
  errs.push(...f.errors); await f.ctx.close();
  // Fallback: sex or body weight missing.
  for (const [nm, o] of [['no body weight', { prof: { sex: 'male' } }], ['no sex', { lb: 250 }]]) {
    const r = await run(o);
    check(`bench goodlift: ${nm} falls back to 135/225/315`, j(r.T) === '[135,225,315]', j(r.T));
    check(`bench goodlift: ${nm} says so on the badge`, /^Standard 1-rep bench/.test(r.desc) && /Standard numbers/.test(r.det.how), r.desc + ' | ' + r.det.how);
    errs.push(...r.errors); await r.ctx.close();
  }
  const s = await run({ prof: { sex: 'male' }, lb: 198 });
  check('bench goodlift: with sex and body weight the badge line is not marked standard', /^1-rep bench/.test(s.desc), s.desc);
  errs.push(...s.errors); await s.ctx.close();
  // No grandfather clause any more (Mr. Roni, 2026-10-21: "there shouldn't be extra levels or steps to this" --
  // dropped the whole kept/legacy mechanism, bench included even though it wasn't named explicitly). A lift logged
  // before the GOODLIFT switch is judged on the current ladder exactly like one logged after -- the date it was
  // logged no longer matters at all.
  const bench = (d, lbs) => wk(d, [ex('Barbell Bench Press', [[lbs, 1]])]);
  const k = await run({ prof: { sex: 'male' }, lb: 250, hist: [bench('2026-09-20', 230)], now: OCT15 });
  check('bench goodlift: 250 lb man thresholds rise to 155/255/355', j(k.T) === '[155,255,355]', j(k.T));
  check('bench goodlift: 230 lb only clears the new Bronze (155), not the old Silver line (225) -- no grandfather', k.tier === 'bronze' && k.all === 'bronze' && k.live === 'bronze', j([k.tier, k.all, k.live]));
  check('bench goodlift: no terse "kept" footnote, no .bf-kept chip anywhere in the DOM', !/kept/i.test(k.desc), k.desc);
  await k.page.evaluate(() => badgeInfo('Bench-Maxing')); await k.page.waitForTimeout(150);
  const kChipCount = await k.page.locator('#badgeFullBody .bf-kept').count();
  check('bench goodlift: the "Old standard" chip no longer exists', kChipCount === 0, String(kChipCount));
  errs.push(...k.errors); await k.ctx.close();
  const n = await run({ prof: { sex: 'male' }, lb: 250, hist: [bench('2026-10-01', 230)], now: OCT15 });
  check('bench goodlift: a lift logged after the switch is judged identically (same tier, same date no longer matters)', n.tier === 'bronze' && n.live === 'bronze' && j(n.T) === j(k.T), j([n.tier, n.live, n.T]));
  errs.push(...n.errors); await n.ctx.close();
  const w = await run({ prof: { sex: 'female' }, lb: 198, hist: [bench('2026-09-24', 190)], now: OCT15 });
  check('bench goodlift: a 198 lb woman\'s 190 lb lift is Silver on the current ladder (90/150/210) -- no more x0.6 legacy Gold', w.tier === 'silver', j([w.T, w.tier]));
  errs.push(...w.errors); await w.ctx.close();
  const x = await run({ prof: { sex: 'male' }, lb: 250, hist: [bench('2026-09-20', 230)], now: new Date('2027-01-05T12:00:00-06:00') });
  check('bench goodlift: the 3-month rolling window still applies (unrelated to the removed grandfather clause) -- tier is null once it ages out, all-time best stays Bronze on the current ladder', x.tier === null && x.all === 'bronze', j([x.tier, x.all]));
  errs.push(...x.errors); await x.ctx.close();
  const l = await run({ prof: { sex: 'male' }, lb: 165, hist: [bench('2026-10-01', 215)], now: OCT15 });
  check('bench goodlift: a lighter man reaches Silver at a lower weight than 225', l.tier === 'silver', j([l.T, l.tier]));
  errs.push(...l.errors); await l.ctx.close();
  check('bench goodlift: no page errors', errs.length === 0, errs.join(' | '));
}

// Pull-up / Push-up / Cardio-Maxing on sourced standards (2026-10-12/13): Strength Level reps by sex x age x body
// weight, Running Level mile times x WMA/USATF 2025 age factors. No grandfather clause (Mr. Roni, 2026-10-21): a set
// logged before the sourced-ladder switch is judged on the current ladder exactly like one logged after, same as
// bench's dropped GOODLIFT-switch clause. Cardio's Bronze/Silver/Gold are additionally rescaled so prime-age men's
// Gold is no faster than 6:30/mile (Mr. Roni's floor, raised 2026-10-22 from 6:00), and every tiered ladder's
// Silver is the Bronze/Gold midpoint.
async function sourcedRepCardio() {
  const OCT20 = new Date('2026-10-20T12:00:00-06:00');
  const P = (sex, birthday) => ({ name: 'T', username: '@t', code: '@t', sex, birthday });
  const open = async (seed, now = OCT20) => phone({ seed: { hist: [], ...seed }, now });
  const probe = page => page.evaluate(() => { const T = badgeT(), o = {}; computeBadges().forEach(b => { o[b.name] = { tier: b.tier || null, desc: b.desc }; });
    return { T, o, live: { pullup: badgeTierForKey('pullup', gH()).tier, pushup: badgeTierForKey('pushup', gH()).tier, cardio: badgeTierForKey('cardio', gH()).tier },
      how: { pu: BADGE_DETAIL['Pull-up-Maxing'].how, ps: BADGE_HOW['Push-up-Maxing'], c: BADGE_DETAIL['Cardio-Maxing'].how } }; });
  const j = a => JSON.stringify(a), clk = a => a.map(fmtClockT).join(' ');
  const errs = [];
  const run = async (seed, now) => { const { page, ctx, errors } = await open(seed, now); const r = await probe(page); errs.push(...errors); await ctx.close(); return r; };

  // Ladders straight from the source tables (strengthlevel.com API rows, read 2026-10-12), Silver recomputed as the
  // Bronze/Gold midpoint (Mr. Roni, 2026-10-21).
  let r = await run({ prof: P('male', '2000-01-01'), bw: 180 / LB });
  check('sourced: male 26 at 180 lb = Strength Level pull-ups 13/21/28 (Silver unchanged, already the midpoint), push-ups 38/61/83', j(r.T.pullup) === '[13,21,28]' && j(r.T.pushup) === '[38,61,83]', j(r.T));
  check('sourced: male 26 mile = Running Level 6:38/5:46/5:08 rescaled so Gold lands on 6:30, Silver the midpoint -> 8:25/7:30/6:30', clk(r.T.cardio) === '8:25 7:30 6:30', clk(r.T.cardio));
  const m26 = r;
  r = await run({ prof: P('female', '2000-01-01'), bw: 140 / LB });
  check('sourced: female 26 at 140 lb = pull-ups 6/13/19, push-ups 18/32/46, mile 9:50/8:50/7:45', j(r.T.pullup) === '[6,13,19]' && j(r.T.pushup) === '[18,32,46]' && clk(r.T.cardio) === '9:50 8:50 7:45', j(r.T) + ' ' + clk(r.T.cardio));
  r = await run({ prof: P('male', '1966-01-01'), bw: 180 / LB });
  check('sourced: male 60 at 180 lb = pull-ups 3/9/14, push-ups 21/38/54, mile eased by WMA 0.7901 to 10:40/9:30/8:15', j(r.T.pullup) === '[3,9,14]' && j(r.T.pushup) === '[21,38,54]' && clk(r.T.cardio) === '10:40 9:30 8:15', j(r.T) + ' ' + clk(r.T.cardio));
  const light = await run({ prof: P('male', '2000-01-01'), bw: 140 / LB }), heavy = await run({ prof: P('male', '2000-01-01'), bw: 240 / LB });
  check('sourced: a heavier man gets lower rep targets (140 lb vs 240 lb)', light.T.pullup.every((x, i) => x > heavy.T.pullup[i]) && light.T.pushup.every((x, i) => x > heavy.T.pushup[i]), j(light.T.pullup) + j(heavy.T.pullup) + j(light.T.pushup) + j(heavy.T.pushup));
  check('sourced: body weight does not move the mile ladder', j(light.T.cardio) === j(heavy.T.cardio), j(light.T.cardio) + j(heavy.T.cardio));
  r = await run({ prof: P('female', '1966-01-01'), bw: 160 / LB });
  check('sourced: where the source says < 1 rep, the ladder still has three distinct tiers starting at 1, Silver the midpoint', j(r.T.pullup) === '[1,4,7]', j(r.T.pullup));

  // Tiers on a logged set, judged on the current ladder only -- the date logged no longer matters at all.
  const at = (d, exs) => [wk(d, exs)];
  r = await run({ prof: P('male', '2000-01-01'), bw: 180 / LB, hist: at('2026-10-15', [ex('Pull-up', [[0, 20]], 'bodyweight_reps'), ex('Push-up', [[0, 60]], 'bodyweight_reps'), ex('Run', [[1, 7]], 'distance')]) });
  check('sourced: 20 pull-ups = Bronze (old hand-set ladder of 10/15/20 is gone entirely)', r.o['Pull-up-Maxing'].tier === 'bronze' && r.live.pullup === 'bronze', j(r.o['Pull-up-Maxing']) + r.live.pullup);
  check('sourced: 60 push-ups = Bronze, not Silver -- the rescaled Silver line (61) sits one rep above it', r.o['Push-up-Maxing'].tier === 'bronze' && r.live.pushup === 'bronze', j(r.o['Push-up-Maxing']));
  check('sourced: a 7:00 mile now earns Silver (rescaled thresholds are 8:25/7:30/6:30, slower across the board than before the 6:30 floor)', r.o['Cardio-Maxing'].tier === 'silver' && r.live.cardio === 'silver', j(r.o['Cardio-Maxing']) + r.live.cardio);
  check('sourced: no "kept" field survives anywhere on the badge list', Object.values(r.o).every(b => !('kept' in b)), j(r.o));

  // Logging the exact same sets on an earlier date (what used to be "before the switch") changes nothing: there is
  // no cutoff date left in the code at all.
  const pre = at('2026-10-05', [ex('Pull-up', [[0, 20]], 'bodyweight_reps'), ex('Push-up', [[0, 60]], 'bodyweight_reps'), ex('Run', [[1, 7]], 'distance')]);
  const rr = await run({ prof: P('male', '2000-01-01'), bw: 180 / LB, hist: pre });
  check('sourced: the same sets logged on an earlier date get the identical tiers -- no grandfather, no special-cased date', j(rr.o) === j(r.o) && j(rr.live) === j(r.live), j(rr.o) + ' vs ' + j(r.o));
  const chipCount = await (async () => {
    const { page, ctx, errors } = await open({ prof: P('male', '2000-01-01'), bw: 180 / LB, hist: pre });
    await page.evaluate(() => badgeInfo('Pull-up-Maxing')); await page.waitForTimeout(150);
    const n = await page.locator('#badgeFullBody .bf-kept').count();
    errs.push(...errors); await ctx.close();
    return n;
  })();
  check('sourced: the "Old standard" chip never renders (the CSS class and the data behind it are both gone)', chipCount === 0, String(chipCount));
  r = await run({ prof: P('male', '2000-01-01'), bw: 180 / LB, hist: pre }, new Date('2027-01-10T12:00:00-06:00'));
  check('sourced: the 3-month rolling window still applies on its own (unrelated to the removed grandfather clause) -- tier is null once those sets age out', r.o['Pull-up-Maxing'].tier === null && r.o['Cardio-Maxing'].tier === null, j([r.o['Pull-up-Maxing'], r.o['Cardio-Maxing']]));

  // Popup copy names the real source, not a hand-set adjustment.
  check('sourced: pull-up popup cites Strength Level for this sex, age and body weight', /Strength Level's Intermediate, Advanced and Elite pull-up standards for men aged 26 at 180 lb body weight\./.test(m26.how.pu) && !/Adjusted for your profile/.test(m26.how.pu), m26.how.pu);
  check('sourced: push-up line cites Strength Level too', /Strength Level's .* push-up standards/.test(m26.how.ps), m26.how.ps);
  check('sourced: cardio popup cites Running Level + WMA/USATF and says body weight is not used', /Running Level's Intermediate, Advanced and Elite mile times for men, adjusted to age 26 with the official WMA\/USATF age-grading factors\. Body weight isn't used/.test(m26.how.c), m26.how.c);
  check('sourced: no page errors', errs.length === 0, errs.join(' | '));
}

// Single-button confirms ("Got it") sit centered at the bottom of the dialog (Mr. Roni, 2026-09-25).
async function confirmCentered() {
  for (const w of [390, 360]) {
    const { page, ctx } = await phone({ width: w, height: 780, seed: {}, now: SEP15 });
    await page.evaluate(() => crownInfo());
    await page.waitForTimeout(250);
    const m = await page.evaluate(() => {
      const d = document.querySelector('#confirmModal .md').getBoundingClientRect(), b = document.getElementById('cfOk').getBoundingClientRect();
      return { dc: d.left + d.width / 2, bc: b.left + b.width / 2, cancel: getComputedStyle(document.getElementById('cfCancel')).display, bottomGap: d.bottom - b.bottom };
    });
    check(`confirm: Got it is centered at ${w}px`, Math.abs(m.dc - m.bc) <= 1.5 && m.cancel === 'none', JSON.stringify(m));
    await ctx.close();
  }
}

// Cardio tier ladder reads like the others: lowest tier (slowest pace) left, best (fastest) right
// (Mr. Roni, 2026-09-25 7:46pm; v1.10.28 printed 6:30 / 8:00 / 9:00).
async function cardioOrder() {
  const { page, ctx, errors } = await phone({ width: 393, height: 852, seed: { hist: [wk('2026-09-05', [ex('Run', [[1, 7.5]], 'distance')])], bw: 80 }, now: SEP15 });
  const b = await badge(page, 'Cardio-Maxing');
  const paces = (b.desc.split('—')[1] || '').split(' · ')[0].replace(/<[^>]+>/g, '').split('/').map(x => x.trim());
  const sec = t => { const [m, s] = t.split(':').map(Number); return m * 60 + s; };
  check('cardio order: list line is slowest to fastest, left to right', paces.length === 3 && sec(paces[0]) > sec(paces[1]) && sec(paces[1]) > sec(paces[2]), b.desc);
  const bench = await badge(page, 'Bench-Maxing');
  const lifts = (bench.desc.split(':')[1] || '').replace(/<[^>]+>/g, '').split('/').map(x => Number(x.trim()));
  check('cardio order: bench line still lowest to highest, left to right', lifts[0] < lifts[1] && lifts[1] < lifts[2], bench.desc);
  await page.evaluate(() => badgeInfo('Cardio-Maxing'));
  await page.waitForTimeout(250);
  const tiers = await page.evaluate(() => [...document.querySelectorAll('#badgeFullBody .bf-tiers')][0].innerText.split('\n').map(x => x.trim()).filter(x => /Bronze|Silver|Gold/.test(x)));
  check('cardio order: popup tiers run Bronze, Silver, Gold', tiers.join(',') === 'Bronze,Silver,Gold', tiers.join(','));
  await page.screenshot({ path: SHOTS + '/cardio-order-393.png' });
  check('cardio order: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}

// Type and spacing rulebook (Mr. Roni, 2026-09-25; Home is the standard, artifacts/jacked-type-and-spacing-rules.md):
// one block-title style everywhere, 22px between any two blocks, cards 18px padding / 20px corners / 16px side margin,
// title 18px from the card top and 12px above its content. Fails if any page or popup has a second title style or card gap.
async function typeRulebook() {
  const H = []; for (let i = 1; i <= 14; i++) { const d = new Date(SEP15 - i * 86400000).toISOString().slice(0, 10); H.push(wk(d, [ex('Barbell Bench Press', [[60, 8], [60, 8]]), ex('Run', [[1, 8]], 'distance')])); }
  const measure = () => {
    const vis = e => { const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return r.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden'; };
    const root = document.querySelector('.mo.open .md') || document.querySelector('#achFull.open') || document.querySelector('.page.active');
    const legacy = document.querySelectorAll('.st,.sec-t,.mc-title,.mc-head,.sec-head').length;
    const titles = [...root.querySelectorAll('.blk-t')].filter(vis).map(t => {
      const c = getComputedStyle(t), tr = t.getBoundingClientRect();
      const row = t.parentElement.classList.contains('blk-head') ? t.parentElement : t;
      let n = row.nextElementSibling; while (n && !vis(n)) n = n.nextElementSibling;
      let nTop = null; if (n) { const kids = [n, ...n.querySelectorAll('*')].filter(vis); nTop = Math.min(...kids.map(k => k.getBoundingClientRect().top)); }
      const card = t.closest('.sec,.metric-card,.cw');
      return { txt: t.textContent.trim().slice(0, 20), style: [c.fontFamily.split(',')[0], c.fontSize, c.fontWeight, c.letterSpacing, c.textTransform, c.lineHeight].join(' '),
        toContent: nTop === null ? null : Math.round(nTop - row.getBoundingClientRect().bottom), fromCardTop: card && card.firstElementChild === row ? Math.round(tr.top - card.getBoundingClientRect().top) : null };
    });
    const blocks = []; const collect = el => { for (const c of el.children) { if (!vis(c)) continue; const cs = getComputedStyle(c); if (cs.position === 'sticky' || cs.position === 'fixed') continue; if (c.id === 'metricsCards' || c.id === 'compareBoard') { collect(c); continue; } blocks.push(c); } };
    if (root.classList.contains('page')) collect(root);
    const gaps = blocks.slice(1).map((b, i) => ({ a: blocks[i].id || blocks[i].className, b: b.id || b.className, gap: Math.round(b.getBoundingClientRect().top - blocks[i].getBoundingClientRect().bottom) }));
    const cards = [...root.querySelectorAll('.sec,.metric-card,.cw')].filter(vis).map(e => { const cs = getComputedStyle(e), r = e.getBoundingClientRect(); return [cs.padding, cs.borderTopLeftRadius, Math.round(r.left), Math.round(innerWidth - r.right)].join(' '); });
    const bottoms = [...root.querySelectorAll('.sec,.metric-card,.cw')].filter(vis).map(e => { const kids = [...e.children].filter(vis); return { id: e.id || e.className, space: kids.length ? Math.round(e.getBoundingClientRect().bottom - Math.max(...kids.map(k => k.getBoundingClientRect().bottom))) : 18 }; }).filter(x => x.space !== 18);
    // every titled card opens with the one title style (the calendar keeps its month switcher; the recap row is 10% smaller by his 9/24 call)
    const untitled = [...root.querySelectorAll('.sec,.metric-card,#suggestCard')].filter(vis).filter(e => e.id !== 'recapCard').filter(e => { const f = [...e.children].find(vis); return !f || !(f.classList.contains('blk-t') || f.classList.contains('blk-head')); }).map(e => e.id || e.className);
    return { legacy, titles, gaps, cards, bottoms, untitled };
  };
  const all = {};
  for (const pg of ['home', 'routines', 'exercises', 'metrics', 'leaderboard']) {
    const { page, ctx, errors } = await phone({ width: 393, height: 852, seed: { hist: H, bw: 80 }, now: SEP15 });
    await page.evaluate(p => sp(p), pg); await page.waitForTimeout(300);
    all[pg] = await page.evaluate(measure);
    if (pg === 'home' || pg === 'metrics') await page.screenshot({ path: `${SHOTS}/rulebook-${pg}-393.png`, fullPage: false });
    if (pg === 'metrics') { await page.evaluate(() => (document.documentElement.matches('.jk-doc:not([data-rot])') ? document.scrollingElement : document.getElementById('jkRoot')).scrollTo(0, 400)); await page.waitForTimeout(150); await page.screenshot({ path: `${SHOTS}/rulebook-metrics-scrolled-393.png` }); }
    if (pg === 'leaderboard') await page.screenshot({ path: `${SHOTS}/rulebook-friends-393.png` });
    check(`rulebook: ${pg} no page errors`, errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
  for (const [name, open] of [['profile', () => openProf()], ['exercise info', () => openExInfo(allEx()[0].id)], ['workout detail', () => openWD(gH()[gH().length - 1].id)], ['achievements', () => openAch()]]) {
    const { page, ctx, errors } = await phone({ width: 393, height: 852, seed: { hist: H, bw: 80 }, now: SEP15 });
    await page.evaluate(open); await page.waitForTimeout(350);
    all[name] = await page.evaluate(measure);
    await page.screenshot({ path: `${SHOTS}/rulebook-${name.replace(' ', '-')}-393.png` });
    check(`rulebook: ${name} popup no page errors`, errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
  const styles = new Set(), bad = [];
  for (const [pg, m] of Object.entries(all)) {
    check(`rulebook: ${pg} has no old title classes`, m.legacy === 0, String(m.legacy));
    m.titles.forEach(t => styles.add(t.style));
    const off = m.titles.filter(t => (t.toContent !== null && t.toContent !== 12) || (t.fromCardTop !== null && t.fromCardTop !== 18));
    check(`rulebook: ${pg} titles sit 18px into the card and 12px above content`, off.length === 0, JSON.stringify(off));
    // Gap between blocks per tab = the iPhone's own VStack spacing (iOS parity 12/19): Home blockGap 22 (HomeView.swift),
    // Routines 12 (RoutinesView.swift 23), Metrics 14 (MetricsView.swift 28), Friends 14 (FriendsView.swift 43).
    const want = { routines: 12, metrics: 14, leaderboard: 14 }[pg] ?? 22;
    const g = m.gaps.filter(x => x.gap !== want); if (g.length) bad.push([pg, g]);
    check(`rulebook: ${pg} every gap between blocks is ${want}px`, g.length === 0, JSON.stringify(g));
    check(`rulebook: ${pg} every card starts with the standard block title`, m.untitled.length === 0, JSON.stringify(m.untitled));
    // Trusted Programs keeps the iPhone's 14pt card padding (TrustedPrograms: .padding(14).card(), RoutinesView.swift 249).
    const bottoms = m.bottoms.filter(b => !(b.id === 'curatedWrap' && b.space === 14));
    check(`rulebook: ${pg} cards end 18px below their last item`, bottoms.length === 0, JSON.stringify(bottoms));
    check(`rulebook: ${pg} cards are 18px padding, 20px corners, 16px side margins`, m.cards.every(c => c === '18px 20px 16 16' || (pg === 'routines' && c === '14px 20px 16 16')), JSON.stringify([...new Set(m.cards)]));
  }
  check('rulebook: exactly one block-title style across every page and popup', styles.size === 1, JSON.stringify([...styles]));
  const need = ['home', 'routines', 'exercises', 'metrics', 'leaderboard', 'profile', 'exercise info'];
  check('rulebook: every page and titled popup was measured', need.every(k => all[k] && all[k].titles.length), Object.entries(all).map(([k, m]) => k + ':' + m.titles.length).join(' '));
  const css = await (await fetch(URL)).text();
  check('rulebook: stylesheet has no old title classes left', !/\.(st|sec-t|mc-title|mc-head|sec-head)\b[\s{,:]/.test(css.split('</style>')[0]), '');
}

// Haptics (Mr. Roni, 2026-09-25): one haptic() for the tab bar and page-changing buttons. Web = navigator.vibrate
// (Android; iPhone Safari ignores it), native shell = Capacitor Haptics. Programmatic page changes stay silent.
async function haptics() {
  const { page, ctx, errors } = await phone({ width: 393, height: 852, seed: { hist: [wk('2026-09-10', [ex('Barbell Bench Press', [[185, 5]])])] }, now: SEP15 });
  await page.evaluate(() => { window._vib = []; Object.defineProperty(navigator, 'vibrate', { configurable: true, value: p => { window._vib.push(p); return true; } }); });
  const vib = () => page.evaluate(() => { const v = window._vib; window._vib = []; return JSON.stringify(v); });
  // Playwright's evaluate() counts as a user gesture, so "no tap" is simulated through the activation flag haptic() reads.
  await page.evaluate(() => { const ua = navigator.userActivation; Object.defineProperty(navigator, 'userActivation', { configurable: true, value: { isActive: false, hasBeenActive: true } }); sp('metrics'); Object.defineProperty(navigator, 'userActivation', { configurable: true, value: ua }); });
  await page.waitForTimeout(100);
  check('haptics: a page change from code (no tap) does not buzz', await vib() === '[]');
  await page.evaluate(() => { Object.defineProperty(navigator, 'userActivation', { configurable: true, value: { isActive: false } }); haptic('success', false); delete navigator.userActivation; });
  check('haptics: the rest-timer buzz still fires without a tap', await vib() === '[[120,60,120]]');
  for (const t of ['routines', 'exercises', 'home', 'leaderboard', 'metrics']) {
    await page.locator('#nav-' + t).click(); await page.waitForTimeout(80);
    check(`haptics: tab bar ${t} tap buzzes once, light`, await vib() === '[10]');
  }
  await page.locator('#nav-metrics').click(); await page.waitForTimeout(80);
  check('haptics: tapping the tab you are already on does not buzz', await vib() === '[]');
  await page.locator('#metricsCards [onclick="openAch()"]').first().click(); await page.waitForTimeout(150);
  check('haptics: opening the full Achievements page buzzes', await vib() === '[10]');
  await page.evaluate(() => closeAch());
  await page.locator('#nav-home').click(); await page.waitForTimeout(80); await vib();
  await page.locator('#page-home button', { hasText: 'Start Workout' }).click(); await page.waitForTimeout(150); await vib();
  await page.locator('#qsModal button', { hasText: /Empty/ }).first().click(); await page.waitForTimeout(200);
  check('haptics: starting a workout (opens the workout page) buzzes', await vib() === '[10]', String(await page.evaluate(() => !!aw)));
  await page.evaluate(() => { const c = { id: 'cex1', name: 'Barbell Bench Press', muscle: 'chest', equip: 'barbell', tracking: 'weight_reps', category: 'strength', notes: '', images: [], _c: true }; S.s('cex', [c]); addExToWorkout ? addExToWorkout('cex1') : null; });
  await page.waitForTimeout(150); await vib();
  const sd = page.locator('#wSession .sd').first();
  if (await sd.count()) { await sd.click(); await page.waitForTimeout(80); check('haptics: ticking a set done buzzes medium', (await vib()).startsWith('[15')); }
  await page.evaluate(() => { window._imp = []; window.Capacitor = { Plugins: { Haptics: { impact: o => window._imp.push(o.style), notification: o => window._imp.push(o.type) } } }; });
  await page.locator('#nav-routines').click(); await page.waitForTimeout(80);
  const imp = await page.evaluate(() => JSON.stringify(window._imp));
  check('haptics: inside the native shell it uses Capacitor Haptics, not vibrate', imp === '["LIGHT"]' && await vib() === '[]', imp);
  const src = await (await fetch(URL)).text();
  check('haptics: navigator.vibrate is called in exactly one place (haptic())', (src.match(/navigator\.vibrate\(/g) || []).length === 1);
  check('haptics: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}

async function tricepsTier() {
  // Mr. Roni 2026-09-25 11:46pm: "I don't think my triceps need work at all". His real history: bench 225x12,
  // pushdowns 70x14, one-arm cable extensions 70x8; the old code averaged only the isolation moves (x1.98) and
  // showed Needs Work. Triceps now takes its strongest evidence, each lift on its own sourced ladder.
  const BW = 229 / LB, NOW = new Date('2026-09-26T00:10:00-06:00');
  const lift = (id, name, muscle, sets, extra = {}) => ({ ...ex(name, sets, 'weight_reps', id), muscle, ...extra });
  const bench = lift('Barbell_Bench_Press_-_Medium_Grip', 'Bench Press (barbell, med grip)', 'chest', [[225, 8]]);
  const pushdown = lift('Triceps_Pushdown', 'Triceps Pushdown (cable)', 'triceps', [[60, 12]]);
  const kickback = lift('Tricep_Dumbbell_Kickback', 'Tricep Dumbbell Kickback', 'triceps', [[10, 10]]);
  const crunch = lift('Ab_Crunch_Machine', 'Ab Crunch (machine)', 'core', [[210, 14]]);
  const kneeRaise = lift('Knee_Hip_Raise_On_Parallel_Bars', 'Knee/Hip Raise On Parallel Bars', 'core', [[10, 20]]);
  const pushups = lift('Pushups', 'Pushups (bodyweight)', 'chest', [[229, 50]]);
  const prof = { name: 'T', username: '@t', code: '@t', sex: 'male', birthday: '2000-07-10' };
  const { page, ctx, errors } = await phone({ seed: { hist: [wk('2026-09-20', [bench, pushdown])], bw: BW, prof }, now: NOW });
  await page.evaluate(async () => { for (let i = 0; i < 150 && (dbLoading || !dbLoaded); i++) await new Promise(r => setTimeout(r, 100)); });
  const run = hist => page.evaluate(h => { S.s('hist', h); const p = musclePerf(), t = triStrength(), c = creditStrength().triceps;   // presses credit triceps through exCredits since 2026-09-27
    return { tri: strengthLabel(p.score.triceps).l, triScore: p.score.triceps, core: p.score.core, coreL: strengthLabel(p.score.core).l, best: c && c.score >= t.score ? c.key : t.best && t.best.key }; }, hist);
  let r = await run([wk('2026-09-20', [bench, pushdown])]);
  check('triceps-tier: solid bench + moderate pushdowns is not Needs Work (Building)', r.tri === 'Building', JSON.stringify(r));
  check('triceps-tier: the bench is the evidence that carries it', r.best === 'Barbell_Bench_Press_-_Medium_Grip', JSON.stringify(r));
  const withWeak = await run([wk('2026-09-20', [bench, pushdown, kickback])]);
  check('triceps-tier: a light kickback cannot lower triceps below its best evidence', Math.abs(withWeak.triScore - r.triScore) < 1e-9, JSON.stringify([r, withWeak]));
  const onlyIso = await run([wk('2026-09-20', [pushdown])]), both = await run([wk('2026-09-20', [pushdown, kickback])]);
  check('triceps-tier: pushdowns alone are scored on the pushdown ladder, not averaged down', onlyIso.triScore > 0 && Math.abs(both.triScore - onlyIso.triScore) < 1e-9, JSON.stringify([onlyIso, both]));
  const c1 = await run([wk('2026-09-20', [crunch])]), c2 = await run([wk('2026-09-20', [crunch, kneeRaise])]);
  check('triceps-tier: core is not averaged down by a light knee raise (Strong)', c2.coreL === 'Strong' && Math.abs(c2.core - c1.core) < 1e-9, JSON.stringify([c1, c2]));
  const blank = await run([wk('2026-09-20', [{ ...pushdown, muscle: '' }])]);
  check('triceps-tier: a pushdown saved with a blank muscle still counts (via the library)', blank.triScore > 0 && blank.best === 'Triceps_Pushdown', JSON.stringify(blank));
  const cexBlank = await page.evaluate(() => { S.s('cex', [{ id: 'cexTri', name: 'Rope Thing', muscle: 'triceps', equip: 'cable', tracking: 'weight_reps', category: 'strength', notes: '', images: [], _c: true }]);
    return strGroup({ exId: 'cexTri', name: 'Rope Thing', muscle: '' }); });
  check('triceps-tier: a blank-muscle custom exercise resolves from its library entry', cexBlank === 'triceps', cexBlank);
  const pu = await run([wk('2026-09-20', [pushups])]);
  check('triceps-tier: plain push-ups at bodyweight are not counted as a 229 lb press', pu.triScore === 0, JSON.stringify(pu));
  const old = await run([wk('2026-05-01', [bench])]);
  check('triceps-tier: evidence older than 90 days drops off', old.triScore === 0, JSON.stringify(old));
  // The Muscle Map row shows the same tier as the score.
  await run([wk('2026-09-20', [bench, pushdown])]);
  const row = await page.evaluate(() => { const c = cardBody(), d = document.createElement('div'); d.innerHTML = c.html;
    return [...d.querySelectorAll('.mr-item')].map(e => e.innerText.replace(/\s+/g, ' ')).find(t => /Triceps/.test(t)) || ''; });
  check('triceps-tier: Muscle Map row reads Building', /Building/.test(row), row);
  check('triceps-tier: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}

async function lifetimeAvgMin() {
  // Mr. Roni 2026-09-26: Lifetime Stats showed "3485" Avg min/session. duration is "MM:SS"; it was read as HH:MM (seconds).
  const mk = (d, dur) => ({ ...wk(d, [ex('Barbell Bench Press', [[185, 5]])]), duration: dur });
  const { page, ctx, errors } = await phone({ seed: { hist: [mk('2026-09-10', '45:00'), mk('2026-09-11', '60:30'), mk('2026-09-12', '\u2014')] }, now: SEP15 });
  const avg = await page.evaluate(() => { const d = document.createElement('div'); d.innerHTML = cardLifetime().html; return [...d.querySelectorAll('.sc')].map(c => [c.querySelector('.sl').textContent, c.querySelector('.sv').textContent]).find(x => /min\/session/i.test(x[0]))[1]; });
  check('lifetime: avg min/session is minutes (45:00 + 60:30, unrecorded ignored = 53)', avg === '53', avg);
  check('lifetime: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}

// Wait for the real exercise-db to load inside a test page.
const dbReady = page => page.evaluate(async () => { loadDB(); for (let i = 0; i < 200 && (dbLoading || !dbLoaded); i++) await new Promise(r => setTimeout(r, 100)); return dbLoaded; });

async function crunchRegex() {
  // Mr. Roni 2026-09-27: "fix that crunch regex bug". The import muscle guesser tested /run/ as a substring, so every
  // crunch it had to guess ("Cable Crunch", "Reverse Crunch"...) was saved as Cardio; same class: /chin/ in "machine",
  // /lat/ in "Flat Bench", /ab/ in "Cable Day".
  const imp = (n, sets) => ({ exId: 'imp_' + n.toLowerCase().replace(/[^a-z0-9]+/g, '_'), name: n, muscle: 'cardio', tracking: 'weight_reps', sets: sets.map(([lb, r]) => ({ weight: lb / LB, reps: r, done: true })) });
  const { page, ctx, errors } = await phone({ seed: { prof: { name: 'T', username: '@t', code: '@t', sex: 'male' }, bw: 80,
    hist: [wk('2026-09-10', [imp('Cable Crunch', [[120, 10]])])] }, now: SEP15 });
  await dbReady(page);
  const g = await page.evaluate(() => Object.fromEntries(['Cable Crunch', 'Reverse Crunch', 'Weighted Crunches', 'Crunch (Machine)', 'Bicycle Crunch', 'Running', 'Treadmill Run', 'Cycling', 'Walking',
    'Walking Lunge', "Farmer's Walk", 'Air Bike', 'Preacher Curl (Machine)', 'Lateral Raise Machine', 'Tricep Kickback', 'Narrow Stance Squat', 'Rear Delt Fly (Machine)', 'Strap Row',
    'Leg Raise', 'Close Grip Bench Press', 'Pallof Press', 'Floor Press'].map(n => [n, guessMuscle(n)])));
  for (const n of ['Cable Crunch', 'Reverse Crunch', 'Weighted Crunches', 'Crunch (Machine)', 'Bicycle Crunch', 'Leg Raise', 'Pallof Press']) check(`crunch: "${n}" guessed as abs, not cardio`, g[n] === 'abdominals', g[n]);
  for (const n of ['Running', 'Treadmill Run', 'Cycling', 'Walking']) check(`crunch: "${n}" still guessed as cardio`, g[n] === 'cardio', g[n]);
  for (const [n, m] of [['Walking Lunge', 'quadriceps'], ['Preacher Curl (Machine)', 'biceps'], ['Lateral Raise Machine', 'shoulders'], ['Tricep Kickback', 'triceps'], ['Narrow Stance Squat', 'quadriceps'],
    ['Rear Delt Fly (Machine)', 'shoulders'], ['Strap Row', 'lats'], ['Close Grip Bench Press', 'triceps'], ['Floor Press', 'chest']]) check(`crunch: "${n}" guessed ${m}`, g[n] === m, g[n]);
  check("crunch: Farmer's Walk / Air Bike are not cardio", g["Farmer's Walk"] !== 'cardio' && g['Air Bike'] !== 'cardio', g["Farmer's Walk"] + ' ' + g['Air Bike']);
  const dbCardio = await page.evaluate(() => allDB.filter(e => e.name !== 'Wind Sprints' && (guessMuscle(e.name) === 'cardio' || guessMuscle(prettyDB(e.name, e.equipment)) === 'cardio')).map(e => e.name));   // exercise-db files a hanging ab move as "Wind Sprints"
  check('crunch: no exercise-db strength lift is guessed as cardio by name', dbCardio.length === 0, dbCardio.join(', '));
  // Both directions against the real dataset (876 entries, fetched raw so the excluded cardio category is included).
  const both = await page.evaluate(async () => { const raw = await (await fetch(DB_URL)).json();
    return { total: raw.length, crunch: raw.filter(e => /crunch/i.test(e.name)).filter(e => guessMuscle(e.name) === 'cardio').map(e => e.name), nCrunch: raw.filter(e => /crunch/i.test(e.name)).length,
      cardio: raw.filter(e => e.category === 'cardio').filter(e => guessMuscle(e.name) !== 'cardio').map(e => e.name), nCardio: raw.filter(e => e.category === 'cardio').length }; });
  check(`crunch: none of the dataset's ${both.nCrunch} crunches guessed cardio`, both.nCrunch >= 17 && both.crunch.length === 0, both.crunch.join(', '));
  check(`crunch: all ${both.nCardio} of the dataset's cardio exercises (Jogging, Treadmill, Stairmaster...) still guessed cardio`, both.nCardio > 10 && both.cardio.length === 0, both.cardio.join(', '));
  const crunchChip = await page.evaluate(() => allEx().filter(e => /crunch/i.test(e.name) && isCardioCat(e)).map(e => e.name));
  check('crunch: no crunch shows under the Cardio chip', crunchChip.length === 0, crunchChip.join(', '));
  const mg = await page.evaluate(() => Object.fromEntries(['Flat Bench', 'Cable Day', 'Tabata', 'Lateral Raise', 'Kickbacks', 'lats', 'middle back', 'lower back', 'abdominals', 'abductors', 'Leg Day', 'Back & Biceps', 'Abs', 'Pecs'].map(n => [n, muscleGroup(n)])));
  check('crunch: routine names "Flat Bench" / "Cable Day" / "Tabata" / "Kickbacks" are not Back/Core', !mg['Flat Bench'] && !mg['Cable Day'] && !mg['Tabata'] && !mg['Kickbacks'], JSON.stringify(mg));
  check('crunch: real muscle names still group right', mg.lats === 'back' && mg['middle back'] === 'back' && mg['lower back'] === 'back' && mg.abdominals === 'core' && mg.abductors === 'legs' && mg['Leg Day'] === 'legs' && mg['Back & Biceps'] === 'back' && mg.Abs === 'core' && mg.Pecs === 'chest', JSON.stringify(mg));
  // A crunch imported before the fix (saved as cardio) now counts as core.
  const old = await page.evaluate(() => { const e = gH()[0].exercises[0]; return { g: strGroup(e), sug: [...exGroups(e, gH()[0])], core: muscleStrengthRatio().core }; });
  check('crunch: old imported "Cable Crunch" saved as cardio now counts for Core strength', old.g === 'core' && old.core > 0, JSON.stringify(old));
  check('crunch: ...and for Suggested today', old.sug.includes('core'), old.sug.join('/'));
  check('crunch: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}

async function builtinMachines() {
  // Mr. Roni 2026-09-27: "add those and we'll do icon only" -- Lateral Raise, Hip Thrust, Assisted Pull-Up and Assisted Dip machines.
  const IDS = ['bi_lateral_raise_machine', 'bi_hip_thrust_machine', 'bi_assisted_pullup_machine', 'bi_assisted_dip_machine'];
  const lg = (exId, sets, extra = {}) => ({ exId, name: '', muscle: '', tracking: 'weight_reps', ...extra, sets: sets.map(([lb, r]) => ({ weight: lb / LB, reps: r, done: true })) });
  const named = (exId, sets, extra) => { const e = lg(exId, sets, extra); return e; };
  const hist = [wk('2026-09-12', [named('bi_lateral_raise_machine', [[100, 10]]), named('bi_hip_thrust_machine', [[300, 8]]),
    named('bi_assisted_pullup_machine', [[40, 8], [20, 8]], { assist: true }), named('bi_assisted_dip_machine', [[250, 10]], { assist: true })])];
  const { page, ctx, errors } = await phone({ seed: { prof: { name: 'T', username: '@t', code: '@t', sex: 'male' }, bw: 80, hist }, now: SEP15 });
  await dbReady(page);
  // give the logs their library names/muscles, the way the app saves them
  await page.evaluate(() => { const h = gH(); h[0].exercises.forEach(e => { const b = byId(e.exId); e.name = b.name; e.muscle = b.muscle; e.equip = b.equip; }); S.s('hist', h); });
  const lib = await page.evaluate(ids => ids.map(id => { const e = byId(id); return { id, name: e.name, muscle: e.muscle, assist: !!e.assist, img: imgUrl(e), thumb: thumbH(e), col: mc(e.muscle), instr: (e.instructions || []).length,
    inAll: allEx().filter(x => x.id === id).length, custom: isCustomEx(id) }; }), IDS);
  check('machines: all 4 are in the library exactly once', lib.every(e => e.inAll === 1), JSON.stringify(lib.map(e => e.inAll)));
  check('machines: names', lib.map(e => e.name).join('|') === 'Lateral Raise (machine)|Hip Thrust (machine)|Assisted Pull-Up (machine)|Assisted Dip (machine)', lib.map(e => e.name).join('|'));
  check('machines: muscles shoulders / glutes / lats / triceps', lib.map(e => e.muscle).join() === 'shoulders,glutes,lats,triceps', lib.map(e => e.muscle).join());
  check('machines: icon only (no photo), line icon in the muscle color', lib.every(e => e.img === null && /<svg/.test(e.thumb) && !/<img/.test(e.thumb) && e.thumb.includes(e.col)));
  check('machines: instructions present', lib.every(e => e.instr >= 3));
  check('machines: built-in, not custom (Delete hides them)', lib.every(e => !e.custom));
  check('machines: assisted ones carry assist, the others do not', lib.map(e => e.assist).join() === 'false,false,true,true');
  const search = await page.evaluate(() => Object.fromEntries(['lat raise', 'lateral raise machine', 'hip thrust machine', 'assisted pull up', 'assisted pullup', 'assisted dip'].map(q => [q, allEx().filter(e => exSearchMatch(q, e)).map(e => e.id)])));
  check('machines: search "lat raise" finds Lateral Raise (machine)', search['lat raise'].includes('bi_lateral_raise_machine'));
  check('machines: search finds each one', search['lateral raise machine'].includes('bi_lateral_raise_machine') && search['hip thrust machine'].includes('bi_hip_thrust_machine') && search['assisted pull up'].includes('bi_assisted_pullup_machine') && search['assisted pullup'].includes('bi_assisted_pullup_machine') && search['assisted dip'].includes('bi_assisted_dip_machine'), JSON.stringify(search));
  // Library chips (real DOM)
  for (const [chip, id] of [['shoulders', 'bi_lateral_raise_machine'], ['glutes', 'bi_hip_thrust_machine'], ['back', 'bi_assisted_pullup_machine'], ['triceps', 'bi_assisted_dip_machine']]) {
    const shown = await page.evaluate(([chip, id]) => { sp('exercises'); mFlt = chip; document.getElementById('exSearch').value = byId(id).name.split(' (')[0]; renderEx(); return document.getElementById('exList').innerHTML.includes(`openExInfo('${id}')`); }, [chip, id]);
    check(`machines: ${id} listed under the ${chip} chip`, shown);
  }
  const cardio = await page.evaluate(ids => ids.filter(id => isCardioCat(byId(id))), IDS);
  check('machines: none under Cardio', cardio.length === 0, cardio.join());
  // Mid-workout Add-Exercise picker renders them with the icon tile (no photo).
  await page.evaluate(() => { startEmpty(); openAEModal ? openAEModal('workout') : null; });
  await page.waitForTimeout(250);
  await page.fill('#aeSearch', 'machine');
  await page.waitForTimeout(250);
  const ae = await page.evaluate(ids => ids.map(id => { const row = [...document.querySelectorAll('#aeList > *')].find(r => r.outerHTML.includes(`'${id}'`)); return !row ? 'missing' : row.querySelector('svg') && !row.querySelector('img') ? 'icon' : 'photo'; }), IDS);
  check('machines: all 4 render in the Add-Exercise picker with the icon tile', ae.every(x => x === 'icon'), ae.join());
  await page.screenshot({ path: SHOTS + '/machines-picker.png' });
  await page.evaluate(() => { cm('aeModal'); aw = null; });
  const r = await page.evaluate(() => {
    const h = gH()[0], ex = h.exercises, bw = gBW();
    return { groups: ex.map(e => [...exGroups(e, h)].join('/')), str: ex.map(e => strGroup(e)), f: ex.map(e => +exStrengthFactor(e.exId, strGroup(e)).toFixed(2)),
      eff: ex[2].sets.map(s => +effWeight(ex[2], s).toFixed(2)), bw, ratio: muscleStrengthRatio(), tri: triStrength(), plain: ex.map(e => isPlainBW(e)),
      pr: prBest(ex[2]), keys: ex.map(e => exerciseBadgeKey(e)), big: computeBadges().find(b => b.name === 'Pull-up-Maxing') };
  });
  check('machines: Suggested today credits shoulders / glutes (not legs) / back / triceps', r.groups.join('|') === 'shoulders|glutes|back|triceps', r.groups.join('|'));
  check('machines: strength groups', r.str.join() === 'shoulders,glutes,back,triceps', r.str.join());
  check('machines: lateral raise scaled as a machine isolation lift (0.9 x 1.8), hip thrust as a machine (0.9), assisted as body weight (1)', r.f.join() === '1.62,0.9,1,1', r.f.join());
  check('machines: assisted pull-up load = body weight minus counterweight', Math.abs(r.eff[0] - (r.bw - 40 / LB)) < 0.01 && Math.abs(r.eff[1] - (r.bw - 20 / LB)) < 0.01, r.eff.join());
  check('machines: less assistance is the better (PR) set', r.pr && r.pr.si === 1, JSON.stringify(r.pr));
  check('machines: assisted dip with counterweight over body weight = 0 load, never negative', r.ratio.triceps >= 0 && !isNaN(r.ratio.back), JSON.stringify(r.ratio));
  check('machines: shoulders / glutes / back tiers fed', r.ratio.shoulders > 0 && r.ratio.glutes > 0 && r.ratio.back > 0, JSON.stringify(r.ratio));
  check('machines: assisted lifts are not "best lifts" (plain/assisted body weight rule)', r.plain.join() === 'false,false,true,true', r.plain.join());
  check('machines: assisted dip is not triceps tier evidence', !r.tri.best || r.tri.best.key !== 'bi_assisted_dip_machine', JSON.stringify(r.tri.best));
  check('machines: no machine feeds a Maxing ladder (assisted pull-ups are not pull-ups)', r.keys.every(k => k === null), r.keys.join());
  // 20 assisted reps must not earn Pull-up-Maxing; 17 real pull-ups do; 25 scapular pull-ups do not; -Assist toggle on a plain pull-up does not.
  // (17, not 12: at this profile's rebalanced ladder -- bw 80kg/~176lb, male, no age -> bronze/silver/gold 13/21/28 --
  // 12 reps no longer clears the new Bronze line of 13; 17 clears it with margin, 2026-10-21.)
  const pb = await page.evaluate(() => {
    const mk = (id, name, reps, extra = {}) => ({ exId: id, name, muscle: 'lats', tracking: 'weight_reps', ...extra, sets: [{ weight: 0, reps, done: true }] });
    const d = new Date('2026-09-14T12:00:00-06:00').toISOString();
    const test = exs => { S.s('hist', [{ id: 'wx', name: 'W', date: d, exercises: exs, duration: '30:00', sets: 1, totalVolume: 0 }]); const b = computeBadges().find(b => b.name === 'Pull-up-Maxing'); return b.tier || null; };
    return { assisted: test([mk('bi_assisted_pullup_machine', 'Assisted Pull-Up (machine)', 20, { assist: true })]), band: test([mk('Band_Assisted_Pull-Up', 'Band Assisted Pull-Up', 20)]),
      scap: test([mk('wu_lats', 'Scapular Pull-Up', 25)]), toggle: test([mk('Pullups', 'Pullups', 20, { bwMode: 'assist' })]), real: test([mk('Pullups', 'Pullups', 17)]),
      live: [exerciseBadgeKey(mk('Band_Assisted_Pull-Up', 'Band Assisted Pull-Up', 1)), exerciseBadgeKey(mk('Pullups', 'Pullups', 1)), exerciseBadgeKey(mk('Pushups', 'Push-Up', 1))].join() };
  });
  check('machines: 20 assisted-machine reps earn no Pull-up-Maxing', pb.assisted === null, pb.assisted);
  check('machines: 20 band-assisted reps earn no Pull-up-Maxing', pb.band === null, pb.band);
  check('machines: 25 scapular pull-ups earn no Pull-up-Maxing', pb.scap === null, pb.scap);
  check('machines: pull-ups logged with the -Assist toggle earn no Pull-up-Maxing', pb.toggle === null, pb.toggle);
  check('machines: 17 real pull-ups still earn bronze', pb.real === 'bronze', pb.real);
  check('machines: live badge chip keys', pb.live === ',pullup,pushup', pb.live);
  // Add to a live workout: assist carried, icon thumb in the card, no page errors.
  await page.evaluate(() => { S.s('hist', []); startEmpty(); addExToWorkout('bi_assisted_pullup_machine'); });
  await page.waitForTimeout(200);
  const live = await page.evaluate(() => ({ assist: aw.exercises[0].assist, cap: bwCapable(aw.exercises[0]), mode: bwMode(aw.exercises[0]) }));
  check('machines: added to a workout it is assisted (-Assist mode)', live.assist === true && live.cap && live.mode === 'assist', JSON.stringify(live));
  check('machines: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}

async function exerciseAudit() {
  // Mr. Roni 2026-09-27: audit how every exercise is categorized and follow it through the math. One check per bug class
  // the audit found, plus stress cases (blank muscle, custom, imported Hevy names, odd/unicode names, counterweight over
  // body weight, zero/negative weight, 0 and 100 reps).
  const set = (lb, r) => ({ weight: lb / LB, reps: r, done: true });
  const L = (exId, name, muscle, equip, sets, extra = {}) => ({ exId, name, muscle, equip, tracking: 'weight_reps', ...extra, sets });
  const cex = [
    { id: 'cexBack', name: 'Rack Chin Thing', muscle: 'Back', equip: 'machine', tracking: 'weight_reps', category: 'strength', images: [], _c: true },
    { id: 'cexLegs', name: 'Sled Push', muscle: 'Legs', equip: 'other', tracking: 'weight_reps', category: 'strength', images: [], _c: true },
    { id: 'cexFull', name: 'Burpee Thing', muscle: 'Full Body', equip: 'bodyweight', tracking: 'bodyweight_reps', category: 'strength', images: [], _c: true },
    { id: 'cexKb', name: 'KB Press', muscle: 'Shoulders', equip: 'kettlebell', tracking: 'weight_reps', category: 'strength', images: [], _c: true },
    { id: 'cexBand', name: 'Band Row', muscle: 'Back', equip: 'resistance_band', tracking: 'weight_reps', category: 'strength', images: [], _c: true },
    { id: 'cexBlank', name: '', muscle: '', equip: '', tracking: 'weight_reps', category: 'strength', images: [], _c: true },
    { id: 'cexOdd', name: '<b>Überkreuz</b> Curl ✨ "quoted"', muscle: 'Biceps', equip: 'dumbbell', tracking: 'weight_reps', category: 'strength', images: [], _c: true },
  ];
  const { page, ctx, errors } = await phone({ seed: { prof: { name: 'T', username: '@t', code: '@t', sex: 'male' }, bw: 80, cex }, now: SEP15 });
  await dbReady(page);
  // 1. Every library exercise is reachable from a filter chip (39 exercise-db lifts -- all "middle back" rows, neck, adductors, abductors -- were not).
  await page.evaluate(() => { sp('exercises'); buildMuscleChips('muscleChips', handleMFChip, null); });
  const chip = await page.evaluate(() => {
    const chips = [...document.querySelectorAll('#muscleChips .chip')].map(b => b.dataset.muscle);
    // 2026-10-02: chips are the body map's 10 groups; a custom "Full Body" lift has no group (search still finds it).
    return { chips, orphans: allEx().filter(e => e.muscle && e.muscle.toLowerCase() !== 'full body' && !chips.some(c => chipMatch(c, e))).map(e => e.name) };
  });
  check('audit: every library exercise with a muscle sits under a filter chip', chip.orphans.length === 0, chip.orphans.slice(0, 10).join(', '));
  check('audit: Middle Back / Neck / Adductors / Abductors lifts fold into Back / Shoulders / Legs', await page.evaluate(() => ['middle back', 'neck', 'adductors', 'abductors'].map(m => muscleGroup(m)).join()) === 'back,shoulders,legs,legs');
  check('audit: custom Back / Legs exercises get their chip', ['back', 'legs'].every(c => chip.chips.includes(c)), chip.chips.join());
  const row = await page.evaluate(() => { mFlt = 'back'; document.getElementById('exSearch').value = 'bent over row'; renderEx(); return document.getElementById('exList').innerHTML.includes("openExInfo('Bent_Over_Barbell_Row')"); });
  check('audit: Bent Over Row (barbell, middle back) listed under Back', row);
  const odd = await page.evaluate(() => { mFlt = 'biceps'; document.getElementById('exSearch').value = 'curl'; renderEx(); const h = document.getElementById('exList').innerHTML; return { esc: h.includes('&lt;b&gt;Überkreuz&lt;/b&gt;'), raw: h.includes('<b>Überkreuz</b>') }; });
  check('audit: odd/unicode custom name is listed and escaped', odd.esc && !odd.raw, JSON.stringify(odd));
  // 2. Strength math.
  const run = hist => page.evaluate(h => { S.s('hist', h); return muscleStrengthRatio(); }, hist);
  const d = '2026-09-12';
  let r = await run([wk(d, [L('Crunches', 'Crunches (bodyweight)', 'core', 'body only', [set(0, 15)])])]);
  check('audit: 15 bodyweight crunches do not score your body weight as a Core lift', r.core === 0, String(r.core));
  r = await run([wk(d, [L('Crunches', 'Crunches (bodyweight)', 'core', 'body only', [set(25, 10)], { bwMode: 'added' })])]);
  check('audit: weighted crunch (+25 lb) scores the 25 lb, not body weight + 25', Math.abs(r.core - 25 / LB * (1 + 10 / 30) / 80) < 0.001, String(r.core));
  r = await run([wk(d, [L('Glute_Kickback', 'Glute Kickback (bodyweight)', 'glutes', 'body only', [set(0, 20)])])]);
  check('audit: bodyweight glute kickbacks do not score a Glutes lift', r.glutes === 0, String(r.glutes));
  r = await run([wk(d, [L('Pullups', 'Pullups', 'lats', 'body only', [set(0, 10)])])]);
  check('audit: pull-ups still score body weight for Back', Math.abs(r.back - (1 + 10 / 30)) < 0.001, String(r.back));
  r = await run([wk(d, [L('Barbell_Bench_Press_-_Medium_Grip', 'Bench Press (barbell, med grip)', 'chest', 'barbell', [set(225, 0)])])]);
  check('audit: a set with 0 reps is not a lift (no strength, 225 x 0)', r.chest === 0, String(r.chest));
  r = await run([wk(d, [L('Barbell_Bench_Press_-_Medium_Grip', 'Bench Press (barbell, med grip)', 'chest', 'barbell', [set(95, 100)])])]);
  check('audit: 100 reps are capped at 10 for strength', Math.abs(r.chest - 95 / LB * (1 + 10 / 30) / 80) < 0.001, String(r.chest));
  r = await run([wk(d, [L('Barbell_Bench_Press_-_Medium_Grip', 'Bench Press (barbell, med grip)', 'chest', 'barbell', [set(-135, 5)])])]);
  check('audit: negative weight scores nothing', r.chest === 0, String(r.chest));
  const ew = await page.evaluate(() => { const bw = gBW(), a = { name: 'Assisted Pull-Up (machine)', tracking: 'weight_reps', assist: true, equip: 'machine' }, n = { name: 'Bench Press', tracking: 'weight_reps', equip: 'barbell' };
    return { over: effWeight(a, { weight: bw + 30 }), negA: effWeight(a, { weight: -20 }), bw, negN: effWeight(n, { weight: -20 }), zero: effWeight(n, { weight: 0 }) }; });
  check('audit: counterweight over body weight = 0 load', ew.over === 0, String(ew.over));
  check('audit: negative counterweight never adds load above body weight', Math.abs(ew.negA - ew.bw) < 1e-9, JSON.stringify(ew));
  check('audit: negative weight on a normal lift = 0 load', ew.negN === 0 && ew.zero === 0, JSON.stringify(ew));
  const pr = await page.evaluate(() => { S.s('prs', {}); return [commitPRs({ exercises: [{ exId: 'Barbell_Bench_Press_-_Medium_Grip', name: 'Bench Press', tracking: 'weight_reps', equip: 'barbell', sets: [{ weight: 100, reps: 0, done: true }] }] }).length,
    Object.keys(gPR()).length, e1rm(100, 0), e1rm(100, 1)]; });
  check('audit: 100 kg x 0 reps is not a PR and not a 1RM', pr[0] === 0 && pr[1] === 0 && pr[2] === 0 && pr[3] === 100, JSON.stringify(pr));
  const f = await page.evaluate(() => ({ kb: exStrengthFactor('cexKb', 'shoulders'), band: exStrengthFactor('cexBand', 'back'), incFly: exStrengthFactor('Incline_Dumbbell_Flyes', 'chest'), fly: exStrengthFactor('Dumbbell_Flyes', 'chest'),
    row: exStrengthFactor('Lying_Cambered_Barbell_Row', 'back'), ball: byId('Push-Ups_With_Feet_On_An_Exercise_Ball').equip, plyo: byId('Plyo_Kettlebell_Pushups').equip }));
  check('audit: custom kettlebell counts per hand (x2) like exercise-db kettlebells', f.kb === 2, String(f.kb));
  check('audit: custom resistance band uses the bands factor (1.5)', f.band === 1.5, String(f.band));
  check('audit: Incline Dumbbell Flyes scaled as isolation like flat Dumbbell Flyes', f.incFly === f.fly && f.fly > 3, JSON.stringify(f));
  check('audit: Lying Cambered Row scaled as a compound row', f.row === 1, String(f.row));
  check('audit: feet-on-ball / plyo kettlebell push-ups are bodyweight', f.ball === 'body only' && f.plyo === 'body only', JSON.stringify(f));
  // 3. Blank saved muscle still counts (usage chart, Challenge-Maxing).
  const u = await page.evaluate(() => { S.s('hist', [{ id: 'w1', name: 'Flat Bench', date: new Date('2026-09-12T12:00:00-06:00').toISOString(), exercises: [
      { exId: 'Barbell_Bench_Press_-_Medium_Grip', name: 'Bench Press (barbell, med grip)', muscle: '', tracking: 'weight_reps', sets: [{ weight: 60, reps: 5, done: true }] },
      { exId: 'imp_cable_crunch', name: 'Cable Crunch', muscle: 'cardio', tracking: 'weight_reps', sets: [{ weight: 40, reps: 10, done: true }] },
      { exId: 'cexBlank', name: '', muscle: '', tracking: 'weight_reps', sets: [{ weight: 10, reps: 10, done: true }] }] }]);
    return { use: muscleUsage(), groups: gH()[0].exercises.map(e => logGroup(e)), sug: gH()[0].exercises.map(e => [...exGroups(e, gH()[0])].join('/')) }; });
  check('audit: blank saved muscle falls back to the library (bench -> chest usage)', u.use.chest === 1 && u.groups[0] === 'chest', JSON.stringify(u));
  check('audit: old imported crunch saved as cardio counts as Core usage', u.use.core === 1 && u.groups[1] === 'core', JSON.stringify(u));
  check('audit: blank custom exercise groups to nothing, no crash; routine name "Flat Bench" is not Back', u.groups[2] === '' && u.sug[2] === '', JSON.stringify(u));
  // 4. Imported Hevy names resolve to the right exercise and muscle.
  const csv = ['title,start_time,end_time,exercise_title,set_type,weight_lbs,reps',
    ...['Leg Raise', 'Leg Press (Machine)', 'Bench Press (Dumbbell)', 'Bench Press (Barbell)', 'Hip Thrust (Machine)', 'Lateral Raise (Machine)', 'Assisted Pull Up', 'Assisted Dip', 'Pull Up', 'Push Up',
      'Deadlift (Barbell)', 'Overhead Press (Barbell)', 'Cable Crunch', 'Walking', 'Décliné Préss', 'Überkreuz Curl', 'Seated Cable Row - V Grip (Cable)', 'Triceps Rope Pushdown'].map(n => `"Push","2026-09-11 18:00","2026-09-11 19:00","${n}","normal",50,10`),
    '"Push","2026-09-11 18:00","2026-09-11 19:00","","normal",50,10'].join('\n');
  const imp = await page.evaluate(async csv => { S.s('hist', []); await importWorkoutCsv(csv); const w = gH()[0]; return Object.fromEntries(w.exercises.map(e => [e.name, { id: e.exId, lib: byId(e.exId).name, muscle: e.muscle, g: logGroup(e) }])); }, csv);
  const I = n => imp[n] || {};
  check('audit: import "Leg Raise" is a core leg raise, not a calf raise', I('Leg Raise').g === 'core', JSON.stringify(I('Leg Raise')));
  check('audit: import "Leg Press (Machine)" is the leg press, not the calf press', I('Leg Press (Machine)').id === 'Leg_Press', JSON.stringify(I('Leg Press (Machine)')));
  check('audit: import "Bench Press (Dumbbell)" is a dumbbell bench, not the barbell one', /dumbbell/i.test(I('Bench Press (Dumbbell)').lib || '') && I('Bench Press (Dumbbell)').id !== I('Bench Press (Barbell)').id, JSON.stringify([I('Bench Press (Dumbbell)'), I('Bench Press (Barbell)')]));
  check('audit: import "Bench Press (Barbell)" is the plain barbell bench', I('Bench Press (Barbell)').id === 'Barbell_Bench_Press_-_Medium_Grip', JSON.stringify(I('Bench Press (Barbell)')));
  check('audit: import machine names land on the new built-ins', I('Hip Thrust (Machine)').id === 'bi_hip_thrust_machine' && I('Lateral Raise (Machine)').id === 'bi_lateral_raise_machine' && I('Assisted Pull Up').id === 'bi_assisted_pullup_machine' && I('Assisted Dip').id === 'bi_assisted_dip_machine', JSON.stringify([I('Hip Thrust (Machine)'), I('Lateral Raise (Machine)'), I('Assisted Pull Up'), I('Assisted Dip')]));
  check('audit: import "Pull Up" is a pull-up, not the band-assisted one', I('Pull Up').id === 'Pullups', JSON.stringify(I('Pull Up')));
  check('audit: import "Push Up" is a plain push-up', /^push.?ups?$/i.test((I('Push Up').lib || '').replace(/\s*\(.*\)$/, '')), JSON.stringify(I('Push Up')));
  check('audit: import "Deadlift (Barbell)" is the barbell deadlift', I('Deadlift (Barbell)').id === 'Barbell_Deadlift', JSON.stringify(I('Deadlift (Barbell)')));
  check('audit: import "Overhead Press (Barbell)" is not a Smith machine press', !/smith|machine/i.test(I('Overhead Press (Barbell)').lib || '') && I('Overhead Press (Barbell)').g === 'shoulders', JSON.stringify(I('Overhead Press (Barbell)')));
  check('audit: import "Cable Crunch" is Core', I('Cable Crunch').g === 'core', JSON.stringify(I('Cable Crunch')));
  check('audit: import "Walking" is not a walking lunge', !/lunge/i.test(I('Walking').lib || '') && I('Walking').muscle === 'cardio', JSON.stringify(I('Walking')));
  check('audit: import "Décliné Préss" (accents) is not matched to Incline', !/incline/i.test(I('Décliné Préss').lib || ''), JSON.stringify(I('Décliné Préss')));
  check('audit: import "Überkreuz Curl" (unicode) guessed biceps', I('Überkreuz Curl').g === 'biceps', JSON.stringify(I('Überkreuz Curl')));
  check('audit: import blank exercise name is skipped', !('' in imp), Object.keys(imp).join('|'));
  check('audit: every imported lift lands in a real group', Object.entries(imp).filter(([n, v]) => n !== 'Walking' && !v.g).length === 0, JSON.stringify(Object.entries(imp).filter(([n, v]) => !v.g)));
  // 5. Starter programs still resolve every keyword.
  const cur = await page.evaluate(() => CURATED.flatMap(p => p.routines.flatMap(r => r.exercises.map(k => [k, resolveExercise(k), (byId(resolveExercise(k)) || {}).name]))));
  check('audit: every starter-program keyword resolves', cur.every(c => c[1]), JSON.stringify(cur.filter(c => !c[1])));
  const cm = Object.fromEntries(cur.map(c => [c[0], c[1]]));
  check('audit: starter "barbell squat" / "deadlift" / "pullup" / "leg press" / "leg raise" resolve to the plain lifts', cm['barbell squat'] === 'Barbell_Squat' && cm['deadlift'] === 'Barbell_Deadlift' && cm['pullup'] === 'Pullups' && cm['leg press'] === 'Leg_Press' && /leg_raise/i.test(cm['leg raise'] || '') && !/calf/i.test(cm['leg raise'] || ''), JSON.stringify(cm));
  check('audit: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}

async function multiMuscleCredit() {
  // Mr. Roni 2026-09-27: "Glutes say that they aren't worked out but squats ... incorporate glutes". A compound lift
  // now also credits the groups it works as a prime mover (exCredits), converted to that group's reference lift, and
  // a group scores the stronger of its direct and its credited evidence.
  const BW = 229 / LB, NOW = new Date('2026-09-27T20:30:00-06:00'), d = '2026-09-20';
  const lift = (id, name, muscle, sets, extra = {}) => ({ ...ex(name, sets, 'weight_reps', id), muscle, ...extra });
  const squat = lift('Barbell_Squat', 'Squat (barbell)', 'quadriceps', [[315, 5]]);
  const bench = lift('Barbell_Bench_Press_-_Medium_Grip', 'Bench Press (barbell, med grip)', 'chest', [[225, 8]]);
  const ohp = lift('Standing_Military_Press', 'Standing Military Press (barbell)', 'shoulders', [[135, 6]]);
  const row = lift('Bent_Over_Barbell_Row', 'Bent Over Row (barbell)', 'middle back', [[185, 8]]);
  const curl = lift('Barbell_Curl', 'Curl (barbell)', 'biceps', [[95, 10]]);
  const thrust = lift('Barbell_Hip_Thrust', 'Hip Thrust (barbell)', 'glutes', [[405, 8]]);
  const thrustLight = lift('Barbell_Hip_Thrust', 'Hip Thrust (barbell)', 'glutes', [[95, 8]]);
  const pushups = lift('Pushups', 'Pushups (bodyweight)', 'chest', [[0, 40]], { equip: 'body only' });
  const pullups = lift('Pullups', 'Pullups', 'lats', [[0, 10]], { equip: 'body only' });
  const pullupsNoEquip = lift('Pullups', 'Pullups', 'lats', [[0, 10]]);
  const bwSquat = { exId: 'wu_quads', name: 'Bodyweight Squat', muscle: 'quadriceps', tracking: 'reps_only', sets: [{ weight: 0, reps: 20, done: true }] };
  const prof = { name: 'T', username: '@t', code: '@t', sex: 'male', birthday: '2000-07-10' };
  const { page, ctx, errors } = await phone({ seed: { hist: [], bw: BW, prof }, now: NOW });
  await dbReady(page);
  const run = exs => page.evaluate(h => { S.s('hist', h); const p = musclePerf(), r = muscleStrengthRatio(), c = creditStrength(), sc = p.score;
    const L = g => strengthLabel(sc[g]).l, std = g => STRENGTH_STD[g].male;
    return { sc, L: Object.fromEntries(MGROUPS.map(g => [g, L(g)])), r, c, glutesLadder: std('glutes'), mode: p.mode }; }, [wk(d, exs)]);
  const near = (a, b) => Math.abs(a - b) < 1e-9;
  // 1. Squats only: Glutes gets the tier the hip-thrust ladder gives a squat converted at 309 / 289, capped at the squat's own Legs tier.
  let r = await run([squat]);
  const expG = await page.evaluate(ratio => Math.min(strengthScore('legs', ratio), strengthScore('glutes', ratio * 309 / 289)), r.r.legs);
  check('multi-credit: squats only -> Glutes has a real tier, not Untrained', r.L.glutes !== 'Untrained' && r.sc.glutes > 0, JSON.stringify(r.L));
  check('multi-credit: squats only -> Glutes score = squat on the hip-thrust ladder (x1.07), capped at the Legs tier', near(r.sc.glutes, expG), `${r.sc.glutes} vs ${expG}`);
  check('multi-credit: 315 x 5 squat at 229 lb -> Legs Building, Glutes Building', r.L.legs === 'Building' && r.L.glutes === 'Building', JSON.stringify(r.L));
  check('multi-credit: squats do not credit Back (lower back is a stabiliser)', r.sc.back === 0, String(r.sc.back));
  const map = await page.evaluate(() => { const c = cardBody(), el = document.createElement('div'); el.innerHTML = c.html;
    const row = [...el.querySelectorAll('.mr-item')].map(e => e.innerText.replace(/\s+/g, ' ')).find(t => /Glutes/.test(t)) || '';
    return { row, fill: heatColor(musclePerf().score.glutes), paths: c.html.includes(`fill="${heatColor(musclePerf().score.glutes)}"`) }; });
  check('multi-credit: Muscle Map row and body map agree on the Glutes tier', /Building/.test(map.row) && map.fill === '#3ddc97' && map.paths, JSON.stringify(map));
  const sug = await page.evaluate(() => [...exGroups(gH()[0].exercises[0], gH()[0])].sort().join());
  check('multi-credit: Suggested today reads the squat as Legs + Glutes too', sug === 'glutes,legs', sug);
  // 2. Bench only: triceps as before (0.97 on the close-grip ladder), shoulders credited but never above the bench's own Chest tier.
  r = await run([bench]);
  const expT = await page.evaluate(ratio => [strengthScore('triceps', ratio * 206 / 212), strengthScore('triceps', ratio * 0.97)], r.r.chest);
  check('multi-credit: bench only -> Triceps = bench x 206/212 on the close-grip ladder (old press credit, unrounded)', near(r.sc.triceps, expT[0]) && r.sc.triceps >= expT[1] && r.L.triceps === 'Building', `${r.sc.triceps} vs ${expT} ${r.L.triceps}`);
  check('multi-credit: bench only -> Shoulders credited, capped at the Chest tier', r.sc.shoulders > 0 && r.sc.shoulders <= r.sc.chest + 1e-12, JSON.stringify(r.sc));
  check('multi-credit: bench does not credit Back or Biceps', r.sc.back === 0 && r.sc.biceps === 0, JSON.stringify(r.sc));
  const sugB = await page.evaluate(() => [...exGroups(gH()[0].exercises[0], gH()[0])].join());
  check('multi-credit: Suggested today still does not count a chest day as Arms/Shoulders', sugB === 'chest', sugB);
  // Overhead press credits triceps at close-grip 206 / press 137 (was 0.97): never lower than the old number.
  r = await run([ohp]);
  const oldT = await page.evaluate(ratio => strengthScore('triceps', ratio * 0.97), r.r.shoulders);
  check('multi-credit: overhead press -> Triceps at least the old press credit', r.sc.triceps >= oldT - 1e-12 && r.sc.triceps > 0, `${r.sc.triceps} vs old ${oldT}`);
  // 3. Rows only: Biceps from the row converted to a barbell curl (99 / 192), capped at the row's Back tier.
  r = await run([row]);
  const expB = await page.evaluate(ratio => Math.min(strengthScore('back', ratio), strengthScore('biceps', ratio * 99 / 192)), r.r.back);
  check('multi-credit: rows only -> Biceps has a real tier', r.sc.biceps > 0 && r.L.biceps !== 'Untrained', JSON.stringify(r.L));
  check('multi-credit: rows only -> Biceps = row on the curl ladder (x0.52), capped at Back', near(r.sc.biceps, expB), `${r.sc.biceps} vs ${expB}`);
  // 4. Isolation credits nothing.
  r = await run([curl]);
  check('multi-credit: curls do not credit Chest or Back (or anything)', r.sc.chest === 0 && r.sc.back === 0 && MGROUPS_ok(r.sc, 'biceps'), JSON.stringify(r.sc));
  // 5. The audit's bodyweight rules still hold for credits.
  r = await run([pushups]);
  check('multi-credit: plain push-ups credit no Triceps / Shoulders (body weight is not the load)', r.sc.triceps === 0 && r.sc.shoulders === 0 && r.sc.chest === 0, JSON.stringify(r.sc));
  r = await run([bwSquat]);
  check('multi-credit: bodyweight squats credit no Glutes tier', r.sc.glutes === 0 && r.sc.legs === 0, JSON.stringify(r.sc));
  r = await run([pullups]);
  check('multi-credit: pull-ups (body weight is the load) credit Biceps', r.sc.biceps > 0 && r.sc.biceps <= r.sc.back + 1e-12, JSON.stringify(r.sc));
  r = await run([pullupsNoEquip]);
  check('multi-credit: an imported pull-up with no equipment saved scores Back from body weight and credits Biceps', r.sc.back > 0 && r.sc.biceps > 0, JSON.stringify(r.sc));
  // 6. Direct evidence stronger than the credit is never lowered, and a stronger credit lifts a weak direct score.
  const alone = await run([thrust]), both = await run([thrust, squat]);
  check('multi-credit: a strong hip thrust is not lowered by a squat credit', near(both.sc.glutes, alone.sc.glutes) && alone.sc.glutes > 0, `${both.sc.glutes} vs ${alone.sc.glutes}`);
  const weak = await run([thrustLight]), weakSq = await run([thrustLight, squat]);
  check('multi-credit: a light hip thrust does not drag the squat credit down (stronger wins, no average)', near(weakSq.sc.glutes, expG) && weakSq.sc.glutes > weak.sc.glutes, `${weakSq.sc.glutes} vs ${expG}, light ${weak.sc.glutes}`);
  // 7. Custom / imported names without exercise-db secondaries go by the name.
  const cr = await page.evaluate(() => { S.s('cex', [{ id: 'cexSq', name: 'Back Squat', muscle: 'quadriceps', equip: 'barbell', tracking: 'weight_reps', category: 'strength', notes: '', images: [], _c: true },
    { id: 'cexCurl', name: 'Spider Curl', muscle: 'biceps', equip: 'dumbbell', tracking: 'weight_reps', category: 'strength', notes: '', images: [], _c: true }]);
    const k = o => Object.entries(exCredits(o)).filter(([, c]) => c.f > 0).map(([g, c]) => g + ':' + c.f.toFixed(2)).join();
    return { sq: k({ exId: 'cexSq', name: 'Back Squat', muscle: 'quadriceps' }), curl: k({ exId: 'cexCurl', name: 'Spider Curl', muscle: 'biceps' }),
      imp: k({ exId: 'imp_row', name: 'Bent Over Row (Barbell)', muscle: 'middle back' }), tgu: k({ exId: 'Kettlebell_Turkish_Get-Up_Squat_style', name: 'Turkish Get-Up (Squat style)', muscle: 'shoulders' }) }; });
  check('multi-credit: custom "Back Squat" credits glutes at 1.07', cr.sq === 'glutes:1.07', cr.sq);
  check('multi-credit: custom curl credits nothing', cr.curl === '', cr.curl);
  check('multi-credit: imported "Bent Over Row" credits biceps', /^biceps:0\.52$/.test(cr.imp), cr.imp);
  check('multi-credit: a Turkish get-up is not scored as a loaded squat', !/glutes/.test(cr.tgu), cr.tgu);
  // 8. No body weight logged: the map ranks by sets, and a squat set counts half a set for glutes.
  await page.evaluate(() => S.s('bw', 0));
  r = await run([squat]);
  check('multi-credit: without body weight, squats still show Glutes (half a set each)', r.mode === 'volume' && r.sc.glutes === 0.5 && r.L.glutes !== 'Untrained', JSON.stringify(r.sc));
  check('multi-credit: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}
async function signOutCancel() {
  // Full-app QA sweep 2026-10-13 (area 7, settings): signOut() used to clear jk_friendsCache
  // as its very first line, before the confirm dialog even showed. Tapping Sign Out then
  // Cancel silently dropped the offline friends-list fallback (the only other place it's
  // written is after a real sync, so the next offline launch had an empty Leaderboard until
  // the next successful sync) -- a real data loss with no warning, from a cancelled action.
  const { page, ctx, errors } = await phone({ seed: { friendsCache: [{ code: '@friend1', name: 'Friend' }] } });
  const before = await page.evaluate(() => localStorage.getItem('jk_friendsCache'));
  const p = page.evaluate(() => signOut());
  await page.waitForFunction(() => document.getElementById('confirmModal').classList.contains('open'));
  await page.locator('#cfCancel').click();
  await p;
  const afterCancel = await page.evaluate(() => localStorage.getItem('jk_friendsCache'));
  check('sign out: cancelling the confirm keeps the friends cache intact', afterCancel === before, JSON.stringify({ before, afterCancel }));
  const p2 = page.evaluate(() => signOut());
  await page.waitForFunction(() => document.getElementById('confirmModal').classList.contains('open'));
  await page.evaluate(() => document.getElementById('cfOk').click());
  await p2;
  await page.waitForTimeout(100);
  const afterConfirm = await page.evaluate(() => localStorage.getItem('jk_friendsCache'));
  check('sign out: confirming still clears the friends cache (via the jk_* bulk wipe)', afterConfirm === null, String(afterConfirm));
  check('sign out: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}
async function profileTabs() {
  // 2026-09-29 his pick "folder A": the active tab and its fields are one card; Save inside, Data & Backup outside.
  const { page, ctx, errors } = await phone();
  await page.evaluate(() => openProf()); await page.waitForTimeout(300);
  const st = () => page.evaluate(() => { const w = document.getElementById('profTabs'), panel = w.querySelector('.ptabs-panel');
    const save = [...document.querySelectorAll('#profModal button')].find(b => /Save Profile/.test(b.textContent));
    const backup = [...document.querySelectorAll('#profModal .blk-t')].find(e => /Data & Backup/.test(e.textContent));
    return { tab: w.dataset.tab, pv: w.dataset.pv || null, main: getComputedStyle(document.getElementById('profTab-main')).display, body: getComputedStyle(document.getElementById('profTab-body')).display,
      saveIn: panel.contains(save), backupOut: !!backup && !w.contains(backup), fieldsIn: panel.contains(document.getElementById('profTab-main')) && panel.contains(document.getElementById('profTab-body')),
      activeOp: getComputedStyle(w.querySelector('.ptabs-tog button.active')).opacity, idleOp: getComputedStyle(w.querySelector('.ptabs-tog button:not(.active)')).opacity }; });
  let s = await st();
  check('profile tabs: opens on Profile, card attached to it', s.tab === 'main' && s.main === 'block' && s.body === 'none', JSON.stringify(s));
  check('profile tabs: both tabs\' fields live inside the card', s.fieldsIn);
  check('profile tabs: Save Profile is inside the card, Data & Backup is outside', s.saveIn && s.backupOut, JSON.stringify(s));
  check('profile tabs: inactive tab recedes (dimmer than the active one)', +s.idleOp < +s.activeOp, `${s.idleOp} vs ${s.activeOp}`);
  await page.locator('#profTabTog button[data-v=body]').click();
  s = await st();
  check('profile tabs: one tap switches to Body Metrics and the card follows', s.tab === 'body' && s.main === 'none' && s.body === 'block', JSON.stringify(s));
  const left = await page.evaluate(() => ({ html: document.documentElement.innerHTML.includes('jkui_ptv'), ls: localStorage.getItem('jkui_ptv') }));
  check('profile tabs: mockup switch (?ptv / jkui_ptv) and variant B/C are gone', !left.html && left.ls === null && s.pv === null, JSON.stringify(left));
  check('profile tabs: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}
async function badgeStandard() {
  // One standard exercise per badge (Mr. Roni, 2026-09-29), pinned to exact library ids; customs never count; Hevy imports count
  // when they map to the same exercise. Real exercise-db loaded.
  const { page, ctx, errors } = await phone({ seed: { bw: 180 / LB, prof: { name: 'T', username: '@t', code: '@t', sex: 'male', birthday: '1995-01-01' } }, now: SEP15 });
  await page.evaluate(async () => { loadDB(); for (let i = 0; i < 100 && !dbLoaded; i++) await new Promise(r => setTimeout(r, 100)); });
  const tiers = (exs, wid = 'wlive') => page.evaluate(([exs, wid]) => { S.s('hist', [{ id: wid, name: 'W', date: new Date('2026-09-12T12:00:00-06:00').toISOString(), exercises: exs, duration: '30:00', sets: 1, totalVolume: 0 }]);
    const o = {}; computeBadges().forEach(b => { o[b.name] = b.tier || (b.earned ? 'earned' : null); }); return o; }, [exs, wid]);
  const E = (exId, name, sets, tracking = 'weight_reps') => ({ exId, name, muscle: 'chest', tracking, sets: sets.map(([w, r]) => ({ weight: tracking === 'distance' ? w : w / LB, reps: r, done: true })) });
  let t;
  // Cardio-Maxing: running only.
  t = await tiers([E('cex1', 'Stationary Bike', [[6, 20]], 'distance')]);
  check('standard: a custom bike ride earns no Cardio-Maxing', t['Cardio-Maxing'] === null, JSON.stringify(t['Cardio-Maxing']));
  t = await tiers([E('cex2', 'Running', [[3, 18]], 'distance')]);
  check('standard: a run logged under a user-made "Running" exercise does not count', t['Cardio-Maxing'] === null, t['Cardio-Maxing']);
  t = await tiers([E('Walking_Treadmill', 'Walking, Treadmill', [[3, 18]], 'distance')]);
  check('standard: a treadmill walk does not count', t['Cardio-Maxing'] === null, t['Cardio-Maxing']);
  t = await tiers([E('bi_run_outdoor', 'Running (outdoor)', [[3, 21]], 'distance')]);
  check('standard: Running (outdoor) counts for Cardio-Maxing', !!t['Cardio-Maxing'], t['Cardio-Maxing']);
  t = await tiers([E('Running_Treadmill', 'Running (treadmill)', [[3, 21]], 'distance')]);
  check('standard: Running (treadmill) counts for Cardio-Maxing', !!t['Cardio-Maxing'], t['Cardio-Maxing']);
  // Pull-ups: strict only.
  t = await tiers([E('Chin-Up', 'Chin-Up', [[0, 25]], 'bodyweight_reps')]);
  check('standard: 25 chin-ups earn no Pull-up-Maxing', t['Pull-up-Maxing'] === null, t['Pull-up-Maxing']);
  t = await tiers([E('Pullups', 'Pullups', [[0, 33]], 'bodyweight_reps')]);
  check('standard: 33 strict pull-ups earn Gold', t['Pull-up-Maxing'] === 'gold', t['Pull-up-Maxing']);
  t = await tiers([E('cex3', 'Pull-up', [[0, 20]], 'bodyweight_reps')]);
  check('standard: a custom exercise named "Pull-up" earns nothing', t['Pull-up-Maxing'] === null, t['Pull-up-Maxing']);
  // Legs: barbell back squat only.
  t = await tiers([E('Front_Barbell_Squat', 'Front Squat (barbell)', [[400, 5]])]);
  check('standard: a front squat earns no Leg-Maxing', t['Leg-Maxing'] === null, t['Leg-Maxing']);
  t = await tiers([E('Smith_Machine_Squat', 'Smith Machine Squat', [[400, 5]])]);
  check('standard: a Smith machine squat earns no Leg-Maxing', t['Leg-Maxing'] === null, t['Leg-Maxing']);
  t = await tiers([E('Barbell_Squat', 'Squat (barbell)', [[465, 5]])]);
  check('standard: barbell back squat at the sourced Elite number (465 lb @ 180 lb body weight) earns Gold', t['Leg-Maxing'] === 'gold', t['Leg-Maxing']);
  // Bench / OHP / push-ups.
  t = await tiers([E('cex4', 'Barbell Bench Press', [[405, 1]])]);
  check('standard: a custom "Barbell Bench Press" earns no Bench-Maxing', t['Bench-Maxing'] === null, t['Bench-Maxing']);
  t = await tiers([E('Barbell_Incline_Bench_Press_-_Medium_Grip', 'Incline Bench Press (barbell)', [[405, 1]])]);
  check('standard: incline bench earns no Bench-Maxing', t['Bench-Maxing'] === null, t['Bench-Maxing']);
  t = await tiers([E('Barbell_Bench_Press_-_Medium_Grip', 'Bench Press (barbell)', [[405, 1]])]);
  check('standard: barbell flat bench earns Gold', t['Bench-Maxing'] === 'gold', t['Bench-Maxing']);
  t = await tiers([E('Seated_Barbell_Military_Press', 'Seated Military Press (barbell)', [[185, 5]]), E('Standing_Military_Press', 'Standing Military Press (barbell)', [[160, 5]])]);
  check('standard: seated press ignored, standing barbell press counts (160 lb at 180 lb body weight = Silver)', t['Shoulder-Maxing'] === 'silver', t['Shoulder-Maxing']);
  t = await tiers([E('Incline_Push-Up', 'Incline Push-Up', [[0, 90]], 'bodyweight_reps'), E('Pushups', 'Pushups', [[0, 45]], 'bodyweight_reps')]);
  check('standard: incline push-ups ignored, standard push-ups count (45 = Bronze)', t['Push-up-Maxing'] === 'bronze', t['Push-up-Maxing']);
  // 1000lb Club: the three standard barbell lifts only.
  const big = b => [E(b, 'bench', [[400, 1]]), E('Barbell_Squat', 'Squat (barbell)', [[400, 1]]), E('Barbell_Deadlift', 'Deadlift (barbell)', [[400, 1]])];
  t = await tiers(big('Smith_Machine_Incline_Bench_Press'));
  check('standard: Smith machine incline bench does not count toward the 1000lb Club', t['1000lb Club'] === null, t['1000lb Club']);
  t = await tiers(big('One_Arm_Dumbbell_Bench_Press'));
  check('standard: one-arm dumbbell bench does not count toward the 1000lb Club', t['1000lb Club'] === null, t['1000lb Club']);
  t = await tiers([...big('Barbell_Bench_Press_-_Medium_Grip').slice(0, 2), E('Sumo_Deadlift', 'Sumo Deadlift', [[400, 1]])]);
  check('standard: sumo deadlift does not count toward the 1000lb Club', t['1000lb Club'] === null, t['1000lb Club']);
  t = await tiers(big('Barbell_Bench_Press_-_Medium_Grip'));
  check('standard: barbell bench + back squat + deadlift = 1200 lb earns the 1000lb Club', t['1000lb Club'] === 'earned', t['1000lb Club']);
  // An old import filed under a custom id is judged by its real name; a live workout's custom never is.
  t = await tiers([E('cex9', 'Bench Press (Barbell)', [[405, 1]])], 'w1789000000000_0');
  check('standard: an imported "Bench Press (Barbell)" counts even if it was filed under a custom', t['Bench-Maxing'] === 'gold', t['Bench-Maxing']);
  t = await tiers([E('Pullups', 'Pull Up (Assisted)', [[0, 25]], 'bodyweight_reps'), E('Pullups', 'Pull Up (Band)', [[0, 25]], 'bodyweight_reps')], 'w1789000000000_0');
  check('standard: imported assisted / band pull-ups do not count even when filed under Pullups', t['Pull-up-Maxing'] === null, t['Pull-up-Maxing']);
  // Live chip in the workout logger.
  const live = await page.evaluate(() => [exerciseBadgeKey({ exId: 'cex4', name: 'Barbell Bench Press' }), exerciseBadgeKey({ exId: 'Barbell_Bench_Press_-_Medium_Grip', name: 'Bench Press (barbell)' }),
    exerciseBadgeKey({ exId: 'Chin-Up', name: 'Chin-Up' }), exerciseBadgeKey({ exId: 'bi_run_outdoor', name: 'Running (outdoor)', tracking: 'distance' }), exerciseBadgeKey({ exId: 'cex1', name: 'Running', tracking: 'distance' })].join());
  check('standard: live badge chip only on the standard exercises', live === ',bench,,cardio,', live);
  // Popup button starts that exact exercise; the text names it.
  const plan = await page.evaluate(() => Object.fromEntries(['Bench-Maxing', 'Shoulder-Maxing', 'Leg-Maxing', 'Pull-up-Maxing', 'Push-up-Maxing', 'Cardio-Maxing', '1000lb Club'].map(n => [n, badgePlan({ name: n }).ids.join('+')])));
  check('standard: start-workout buttons start the exact standard exercises', JSON.stringify(plan) === JSON.stringify({ 'Bench-Maxing': 'Barbell_Bench_Press_-_Medium_Grip', 'Shoulder-Maxing': 'Standing_Military_Press', 'Leg-Maxing': 'Barbell_Squat',
    'Pull-up-Maxing': 'Pullups', 'Push-up-Maxing': 'Pushups', 'Cardio-Maxing': 'bi_run_outdoor', '1000lb Club': 'Barbell_Bench_Press_-_Medium_Grip+Barbell_Squat+Barbell_Deadlift' }), JSON.stringify(plan));
  const how = await page.evaluate(() => ['Bench-Maxing', 'Shoulder-Maxing', 'Leg-Maxing', 'Pull-up-Maxing', 'Push-up-Maxing', 'Cardio-Maxing', '1000lb Club'].map(n => BADGE_DETAIL[n].how + ' || ' + BADGE_HOW[n]));
  const want = [/barbell flat bench/i, /standing barbell overhead press/i, /barbell back squat/i, /strict pull-ups/i, /standard push-ups/i, /Running \(outdoor\), Running \(treadmill\) or Cycling/, /barbell flat bench press \+ barbell back squat \+ conventional barbell deadlift/i];
  check('standard: every badge\'s how-to text names its exercise (list and popup)', how.every((h, i) => h.split(' || ').every(x => want[i].test(x))), how.filter((h, i) => !h.split(' || ').every(x => want[i].test(x))).join(' ## '));
  const run = await page.evaluate(() => { const e = byId('bi_run_outdoor'), t = byId('Running_Treadmill'); return [e.name, e.tracking, isCardioCat(e), isCustomEx(e.id), t.name, t.tracking, !!imgUrl(t)]; });
  check('standard: the two runs are built into the library, distance-tracked, under Cardio, with the treadmill photo', JSON.stringify(run) === JSON.stringify(['Running (outdoor)', 'distance', true, false, 'Running (treadmill)', 'distance', true]), JSON.stringify(run));
  await page.evaluate(async () => { const b = computeBadges().find(x => x.name === 'Cardio-Maxing'); _badgeOpen = b; S.s('hist', []); await badgeStart(); });
  await page.waitForTimeout(300);
  const aw1 = await page.evaluate(() => aw && aw.exercises.map(e => e.exId + ':' + e.tracking).join());
  check('standard: Cardio-Maxing button opens a workout with Running (outdoor), distance-tracked', aw1 === 'bi_run_outdoor:distance', aw1);
  check('standard: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
  // Hevy CSV import: the standard lifts count, the look-alikes don't.
  const imp = async rows => { const { page, ctx, errors } = await phone({ seed: { bw: 180 / LB, prof: { name: 'T', username: '@t', code: '@t', sex: 'male', birthday: '1995-01-01' } }, now: SEP15 });
    const csv = ['title,start_time,end_time,exercise_title,set_index,set_type,weight_lbs,reps,distance_km,duration_seconds', ...rows.map(r => `"Push","12 Sep 2026, 10:00","12 Sep 2026, 11:00",${r}`)].join('\n');
    await page.evaluate(async csv => { await importWorkoutCsv(csv); }, csv);
    const o = await page.evaluate(() => { const o = {}; computeBadges().forEach(b => { o[b.name] = b.tier || (b.earned ? 'earned' : null); }); o._ex = gH().flatMap(w => w.exercises.map(e => e.exId + ':' + e.tracking)); return o; });
    await ctx.close(); return { o, errors }; };
  let r = await imp(['"Bench Press (Barbell)",0,normal,405,1,,', '"Squat (Barbell)",0,normal,470,5,,', '"Deadlift (Barbell)",0,normal,405,1,,', '"Overhead Press (Barbell)",0,normal,185,5,,', '"Pull Up",0,normal,0,33,,', '"Push Up",0,normal,0,92,,', '"Running",0,normal,,,5,1200']);
  check('standard: Hevy "Bench Press (Barbell)" counts for Bench-Maxing', r.o['Bench-Maxing'] === 'gold', JSON.stringify(r.o));
  check('standard: Hevy "Squat (Barbell)" counts for Leg-Maxing', r.o['Leg-Maxing'] === 'gold', r.o['Leg-Maxing']);
  check('standard: Hevy "Overhead Press (Barbell)" counts for Shoulder-Maxing', r.o['Shoulder-Maxing'] === 'gold', r.o['Shoulder-Maxing']);
  check('standard: Hevy "Pull Up" and "Push Up" count', r.o['Pull-up-Maxing'] === 'gold' && r.o['Push-up-Maxing'] === 'gold', `${r.o['Pull-up-Maxing']} ${r.o['Push-up-Maxing']}`);
  check('standard: Hevy bench + squat + deadlift make the 1000lb Club', r.o['1000lb Club'] === 'earned', r.o['1000lb Club']);
  check('standard: a Hevy "Running" with distance and time imports as a run and counts for Cardio-Maxing', r.o._ex.includes('bi_run_outdoor:distance') && !!r.o['Cardio-Maxing'], JSON.stringify(r.o._ex) + ' ' + r.o['Cardio-Maxing']);
  check('standard: Hevy import has no page errors', r.errors.length === 0, r.errors.join(' | '));
  r = await imp(['"Incline Bench Press (Smith Machine)",0,normal,405,1,,', '"Front Squat",0,normal,405,5,,', '"Sumo Deadlift",0,normal,405,1,,', '"Chin Up",0,normal,0,25,,', '"Pull Up (Assisted)",0,normal,0,25,,', '"Pull Up (Band)",0,normal,0,25,,', '"Knee Push Up",0,normal,0,90,,', '"Cycling",0,normal,,,30,1800']);
  check('standard: Hevy Smith incline bench, front squat, sumo, chin-ups, assisted/band pull-ups, knee push-ups and cycling earn nothing',
    ['Bench-Maxing', 'Leg-Maxing', '1000lb Club', 'Pull-up-Maxing', 'Push-up-Maxing', 'Cardio-Maxing'].every(n => r.o[n] === null), JSON.stringify(r.o));
}
async function benchSubstitutes() {
  // Bench-Maxing accepts a flat dumbbell bench too (Mr. Roni, 2026-09-30); since 2026-10-02 it's credited x1.15 (was
  // / 0.83), Smith machine bench x0.85. Entered weight is both dumbbells added together (Mr. Roni, 2026-10-05 --
  // the earlier "per hand" convention double-counted when he actually logged totals).
  // Each lift sits on the tier it reached; the badge takes the highest and names the lift. No GOODLIFT points in the popup.
  const { page, ctx, errors } = await phone({ seed: { bw: 180 / LB, prof: { name: 'T', username: '@t', code: '@t', sex: 'male', birthday: '1995-01-01' } }, now: SEP15 });
  await page.evaluate(async () => { loadDB(); for (let i = 0; i < 100 && !dbLoaded; i++) await new Promise(r => setTimeout(r, 100)); });
  const E = (exId, name, lb, reps = 1) => ({ exId, name, muscle: 'chest', tracking: 'weight_reps', sets: [{ weight: lb / LB, reps, done: true }] });
  const run = (exs, wid = 'wlive') => page.evaluate(([exs, wid]) => { S.s('hist', [{ id: wid, name: 'W', date: new Date('2026-09-12T12:00:00-06:00').toISOString(), exercises: exs, duration: '30:00', sets: 1, totalVolume: 0 }]);
    const b = computeBadges().find(x => x.name === 'Bench-Maxing'); return { tier: b.tier || null, desc: b.desc, curV: b.curV, all: b.all && b.all.v, lifts: (b.lifts || []).map(l => [l.label, Math.round(l.v), l.tier || null]), T: badgeT().bench }; }, [exs, wid]);
  let r = await run([E('Barbell_Bench_Press_-_Medium_Grip', 'Bench Press (barbell)', 185), E('Dumbbell_Bench_Press', 'Bench Press (dumbbell)', 200)]);
  const tierOf = (v, T) => v >= T[2] ? 'gold' : v >= T[1] ? 'silver' : v >= T[0] ? 'bronze' : null;
  check('bench subs: 200 lb dumbbells (total) credit 230 lb (200 x 1.15)', JSON.stringify(r.lifts[1]) === JSON.stringify(['Dumbbell bench', 230, tierOf(230, r.T)]), JSON.stringify(r.lifts));
  check('bench subs: barbell 185 sits on its own tier', JSON.stringify(r.lifts[0]) === JSON.stringify(['Barbell bench', 185, tierOf(185, r.T)]), JSON.stringify(r.lifts) + ' ' + r.T);
  check('bench subs: the badge takes the higher tier (the dumbbell one)', r.tier === tierOf(230, r.T) && (r.tier !== tierOf(185, r.T)), `${r.tier} ladder ${r.T}`);
  check('bench subs: list row names the lift that reached it', /Dumbbell bench 230/.test(r.desc) && r.curV === '230 lb (Dumbbell bench)' && r.all === '230 lb (Dumbbell bench)', `${r.desc} | ${r.curV} | ${r.all}`);
  r = await run([E('Barbell_Bench_Press_-_Medium_Grip', 'Bench Press (barbell)', 300), E('Dumbbell_Bench_Press', 'Bench Press (dumbbell)', 100)]);
  check('bench subs: a stronger barbell bench wins, and the row shows no substitute label', r.tier === tierOf(300, r.T) && r.curV === '300 lb' && !/Dumbbell/.test(r.desc), `${r.tier} ${r.curV} ${r.desc}`);
  r = await run([E('Smith_Machine_Bench_Press', 'Smith Machine Bench Press', 400)]);
  check('bench subs: Smith machine bench counts at -15% (400 -> 340)', JSON.stringify(r.lifts) === JSON.stringify([['Smith machine bench', 340, tierOf(340, r.T)]]), JSON.stringify(r.lifts));
  r = await run([E('Dumbbell_Bench_Press_with_Neutral_Grip', 'Neutral grip', 120), E('Hammer_Grip_Incline_DB_Bench_Press', 'Incline Dumbbell Press', 120), E('Decline_Dumbbell_Bench_Press', 'Decline Dumbbell Bench Press', 120), E('cex7', 'Dumbbell Bench Press', 120)]);
  check('bench subs: neutral-grip, incline, decline and custom "Dumbbell Bench Press" do not count', r.tier === null && !r.lifts.length, JSON.stringify(r.lifts));
  r = await run([E('cex8', 'Bench Press (Dumbbell)', 200)], 'w1789000000000_0');
  check('bench subs: a Hevy-imported "Bench Press (Dumbbell)" counts as the dumbbell substitute', JSON.stringify(r.lifts) === JSON.stringify([['Dumbbell bench', 230, tierOf(230, r.T)]]), JSON.stringify(r.lifts));
  const club = await page.evaluate(() => { S.s('hist', [{ id: 'wl', name: 'W', date: new Date('2026-09-12T12:00:00-06:00').toISOString(), exercises: [['Dumbbell_Bench_Press', 200], ['Barbell_Squat', 400], ['Barbell_Deadlift', 400]].map(([id, lb]) => ({ exId: id, name: id, tracking: 'weight_reps', sets: [{ weight: lb / 2.20462, reps: 1, done: true }] })), duration: '30:00', sets: 1, totalVolume: 0 }]);
    return computeBadges().find(b => b.name === '1000lb Club').earned; });
  check('bench subs: dumbbells count toward the 1000lb Club, credited (200 x 1.15 + 800)', club === true);
  check('bench subs: live chip on the dumbbell bench is Bench-Maxing', await page.evaluate(() => exerciseBadgeKey({ exId: 'Dumbbell_Bench_Press', name: 'Bench Press (dumbbell)' })) === 'bench');
  // Popup: each lift on its tier, value + exercise; no GOODLIFT points; thresholds kept.
  await run([E('Barbell_Bench_Press_-_Medium_Grip', 'Bench Press (barbell)', 120), E('Dumbbell_Bench_Press', 'Bench Press (dumbbell)', 200)]);
  await page.evaluate(() => { sp('metrics'); badgeInfo('Bench-Maxing'); }); await page.waitForTimeout(300);
  const pop = await page.evaluate(() => { const el = document.getElementById('badgeFullBody'); const rows = [...el.querySelectorAll('.bf-tier')].map(r => r.textContent.replace(/\s+/g, ' ').trim()); return { txt: el.textContent, rows }; });
  const T = r.T, dbT = tierOf(230, T);
  const dbRow = pop.rows.find(x => x.toLowerCase().startsWith(dbT)), belowRow = pop.rows.find(x => x.startsWith('Below Bronze'));
  check('bench popup: the dumbbell lift sits in its tier row with just exercise + value, no "from X" aside', !!dbRow && /Dumbbell bench\s*230 lb/.test(dbRow) && !/from/i.test(dbRow), JSON.stringify(pop.rows));
  check('bench popup: a barbell lift under Bronze shows as Below Bronze', !!belowRow && /Barbell bench\s*120 lb/.test(belowRow), JSON.stringify(pop.rows));
  check('bench popup: no tier row anywhere has a "from X" aside', pop.rows.every(x => !/\bfrom\b/i.test(x)), JSON.stringify(pop.rows));
  check('bench popup: the +15% / -15% credit is explained in the how-to-earn-it text, not the tier row', /\+15%/.test(pop.txt) && /-15%/.test(pop.txt) && /115 lb/.test(pop.txt) && !/0\.83|Saeterbakken/.test(pop.txt), pop.txt.slice(0, 900));
  check('bench popup: shows a per-exercise section for the dumbbell substitute', /No barbell bench\? Dumbbell counts too/.test(pop.txt), pop.txt.slice(0, 600));
  check('bench popup: the tier thresholds are still there', T.every(x => pop.txt.includes(x + ' lb')), T.join());
  check('bench popup: no GOODLIFT points shown', !/GOODLIFT|points/i.test(pop.txt), pop.txt.slice(0, 300));
  await page.screenshot({ path: `${SHOTS}/bench-subs-popup.png` });
  check('bench subs: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}
async function maxingStandards() {
  // Mr. Roni, locked 2026-09-29, amended 2026-10-02 4:29-4:32pm, dumbbell convention reversed 2026-10-05: one standard
  // lift per Maxing badge / 1000lb Club leg. Bench, overhead press and the 1000lb bench leg also take dumbbells (both
  // added together, +15%) and Smith machine (-15%); the credit only feeds the badge, never the set, its PR or the
  // strength ranking. Real exercise-db loaded throughout.
  const { page, ctx, errors } = await phone({ seed: { bw: 180 / LB, prof: { name: 'T', username: '@t', code: '@t', sex: 'male', birthday: '1995-01-01' } }, now: SEP15 });
  await page.evaluate(async () => { loadDB(); for (let i = 0; i < 100 && !dbLoaded; i++) await new Promise(r => setTimeout(r, 100)); });
  const E = (exId, name, sets, tracking = 'weight_reps') => ({ exId, name, muscle: 'chest', tracking, sets: sets.map(([w, r]) => ({ weight: tracking === 'distance' ? w : w / LB, reps: r, done: true })) });
  const B = (exs, wid = 'wlive') => page.evaluate(([exs, wid]) => { S.s('hist', [{ id: wid, name: 'W', date: new Date('2026-09-12T12:00:00-06:00').toISOString(), exercises: exs, duration: '30:00', sets: 1, totalVolume: 0 }]);
    const o = {}; computeBadges().forEach(b => { o[b.name] = { tier: b.tier || (b.earned ? 'earned' : null), curV: b.curV, desc: b.desc, lifts: (b.lifts || []).map(l => [l.label, Math.round(l.v)]), secs: (b.sections || []).map(x => x.rows.map(r => r.join(': ')).join()) }; });
    o._T = { bench: badgeT().bench, ohp: badgeT().ohpFrac }; return o; }, [exs, wid]);   // ohpFrac is a sourced lb ladder now (2026-10-06), not a fraction -- no bodyweight multiply
  const tierOf = (v, T) => v >= T[2] ? 'gold' : v >= T[1] ? 'silver' : v >= T[0] ? 'bronze' : null;
  const TIER_RANK_T = { bronze: 1, silver: 2, gold: 3 };
  // Every pinned id is a real library entry.
  const ids = ['Barbell_Bench_Press_-_Medium_Grip', 'Dumbbell_Bench_Press', 'Smith_Machine_Bench_Press', 'Standing_Military_Press', 'Standing_Dumbbell_Press', 'Smith_Machine_Overhead_Shoulder_Press', 'Barbell_Squat', 'Barbell_Deadlift', 'Pullups', 'Pushups', 'Running_Treadmill', 'Jogging_Treadmill', 'Bicycling', 'Bicycling_Stationary'];
  const miss = await page.evaluate(async ids => { const raw = await (await fetch(DB_URL)).json(); return ids.filter(id => !raw.some(e => e.id === id)); }, ids);
  check('maxing: every pinned standard id exists in the real exercise-db dataset (876 entries)', miss.length === 0, miss.join());

  // Cardio-Maxing: running only; bike, rower, elliptical, stair machines and trail walking earn nothing, even though they are cardio.
  let r = await B([E('Recumbent_Bike', 'Recumbent Bike', [[6, 18]], 'distance')]);
  check('maxing: a recumbent bike ride does not feed Cardio-Maxing', r['Cardio-Maxing'].tier === null, JSON.stringify(r['Cardio-Maxing']));
  // Bikes count at 3 bike miles = 1 run mile (Mr. Roni, 2026-12-11): 9 bike mi in 21:00 scores the same as a 3 mi run in 21:00.
  r = await B([E('bi_run_outdoor', 'Running (outdoor)', [[3, 21]], 'distance')]);
  const runT = r['Cardio-Maxing'].tier;
  for (const id of ['Bicycling', 'Bicycling_Stationary']) {
    r = await B([E(id, id, [[9, 21]], 'distance')]);
    check(`maxing: ${id} 9 mi in 21:00 earns the same tier as a 3 mi run in 21:00`, !!runT && r['Cardio-Maxing'].tier === runT, `${runT} vs ${r['Cardio-Maxing'].tier}`);
  }
  r = await B([E('Bicycling', 'Bicycling', [[3, 21]], 'distance')]);
  check('maxing: 3 bike mi in 21:00 (1 run mile) is a lower tier than a 3 mi run in 21:00', (TIER_RANK_T[r['Cardio-Maxing'].tier] || 0) < (TIER_RANK_T[runT] || 0), `${r['Cardio-Maxing'].tier} vs ${runT}`);
  r = await B([E('Rowing_Stationary', 'Rowing, Stationary', [[3, 15]], 'distance'), E('Elliptical_Trainer', 'Elliptical Trainer', [[3, 15]], 'distance'), E('Stairmaster', 'Stairmaster', [[3, 15]], 'distance'), E('Trail_Running_Walking', 'Trail Running/Walking', [[3, 18]], 'distance')]);
  check('maxing: rower, elliptical, Stairmaster and trail running/walking earn no Cardio-Maxing', r['Cardio-Maxing'].tier === null, JSON.stringify(r['Cardio-Maxing']));
  r = await B([E('Running_Treadmill', 'Running, Treadmill', [[3, 21]], 'distance')]);
  const tread = r['Cardio-Maxing'].tier;
  r = await B([E('bi_run_outdoor', 'Running (outdoor)', [[3, 21]], 'distance')]);
  check('maxing: outdoor and treadmill runs at the same pace earn the same Cardio-Maxing tier', !!tread && r['Cardio-Maxing'].tier === tread, `${tread} vs ${r['Cardio-Maxing'].tier}`);
  r = await B([E('Jogging_Treadmill', 'Jogging, Treadmill', [[3, 21]], 'distance')]);
  check('maxing: Jogging, Treadmill (the second treadmill id) earns the same tier too', r['Cardio-Maxing'].tier === tread, JSON.stringify(r['Cardio-Maxing']));

  // Pull-up-Maxing: strict palms-away pull-ups only.
  r = await B([E('Chin-Up', 'Chin-Up', [[0, 25]], 'bodyweight_reps'), E('Band_Assisted_Pull-Up', 'Band Assisted Pull-Up', [[0, 25]], 'bodyweight_reps'), E('Scapular_Pull-Up', 'Scapular Pull-Up', [[0, 25]], 'bodyweight_reps'), E('Mixed_Grip_Chin', 'Mixed Grip Chin', [[0, 25]], 'bodyweight_reps')]);
  check('maxing: chin-ups, band-assisted, scapular and mixed-grip chins no longer feed Pull-up-Maxing', r['Pull-up-Maxing'].tier === null, JSON.stringify(r['Pull-up-Maxing']));
  r = await B([E('V-Bar_Pullup', 'V-Bar Pullup', [[0, 25]], 'bodyweight_reps'), E('Pullups', 'Pullups', [[0, 25]], 'bodyweight_reps')]);
  check('maxing: V-bar pull-ups ignored, 25 strict pull-ups = Silver', r['Pull-up-Maxing'].tier === 'silver', JSON.stringify(r['Pull-up-Maxing']));
  // Push-ups, squat, deadlift: no variants.
  r = await B([E('Push-Up_Wide', 'Push-Up Wide', [[0, 90]], 'bodyweight_reps'), E('Decline_Push-Up', 'Decline Push-Up', [[0, 90]], 'bodyweight_reps'), E('Pushups', 'Pushups', [[0, 45]], 'bodyweight_reps')]);
  check('maxing: wide and decline push-ups ignored, 45 standard push-ups = Bronze', r['Push-up-Maxing'].tier === 'bronze', JSON.stringify(r['Push-up-Maxing']));
  r = await B([E('Barbell_Squat_To_A_Bench', 'Barbell Squat To A Bench', [[400, 5]]), E('Front_Barbell_Squat', 'Front Barbell Squat', [[400, 5]])]);
  check('maxing: squat-to-a-bench and front squat earn no Leg-Maxing', r['Leg-Maxing'].tier === null, JSON.stringify(r['Leg-Maxing']));

  // Bench-Maxing: barbell 100%, dumbbell (both added) +15%, Smith -15%. 180 lb man's ladder from the app.
  r = await B([E('Dumbbell_Bench_Press', 'Dumbbell Bench Press', [[100, 1]])]);
  check('maxing: two 50 lb dumbbells (100 total logged) credit 115 lb toward Bench-Maxing', JSON.stringify(r['Bench-Maxing'].lifts) === JSON.stringify([['Dumbbell bench', 115]]), JSON.stringify(r['Bench-Maxing'].lifts));
  r = await B([E('Smith_Machine_Bench_Press', 'Smith Machine Bench Press', [[100, 1]])]);
  check('maxing: 100 lb on the Smith machine bench credits 85 lb', JSON.stringify(r['Bench-Maxing'].lifts) === JSON.stringify([['Smith machine bench', 85]]), JSON.stringify(r['Bench-Maxing'].lifts));
  r = await B([E('Barbell_Bench_Press_-_Medium_Grip', 'Barbell Bench Press - Medium Grip', [[100, 1]]), E('Bench_Press_-_Powerlifting', 'Bench Press - Powerlifting', [[110, 1]])]);
  check('maxing: barbell flat bench (both library ids) credits exactly what was lifted', JSON.stringify(r['Bench-Maxing'].lifts) === JSON.stringify([['Barbell bench', 110]]), JSON.stringify(r['Bench-Maxing'].lifts));
  const T = r._T.bench, sm = Math.ceil(T[0] / 0.85) - 1;   // a Smith lift that would be Bronze at face value but not after -15%
  r = await B([E('Smith_Machine_Bench_Press', 'Smith Machine Bench Press', [[T[0], 1]])]);
  check(`maxing: a Smith bench exactly at the Bronze line (${T[0]} lb) falls below it once credited -15%`, r['Bench-Maxing'].tier === null, JSON.stringify(r['Bench-Maxing']));
  const db = Math.ceil(T[1] / 1.15);   // total of both dumbbells, enough for Silver only with the +15%
  r = await B([E('Dumbbell_Bench_Press', 'Dumbbell Bench Press', [[db, 1]])]);
  check(`maxing: ${db} lb dumbbells (total) reach Silver (${T[1]}) only because of the +15%`, r['Bench-Maxing'].tier === tierOf(db * 1.15, T) && tierOf(db, T) !== r['Bench-Maxing'].tier, `${JSON.stringify(r['Bench-Maxing'])} ladder ${T}`);
  r = await B([E('One_Arm_Dumbbell_Bench_Press', 'One Arm Dumbbell Bench Press', [[200, 1]]), E('Dumbbell_Bench_Press_with_Neutral_Grip', 'Dumbbell Bench Press with Neutral Grip', [[200, 1]]), E('Smith_Machine_Close-Grip_Bench_Press', 'Smith Machine Close-Grip Bench Press', [[500, 1]]), E('Smith_Machine_Incline_Bench_Press', 'Smith Machine Incline Bench Press', [[500, 1]]), E('Close-Grip_Barbell_Bench_Press', 'Close-Grip Barbell Bench Press', [[500, 1]]), E('Machine_Bench_Press', 'Machine Bench Press', [[500, 1]])]);
  check('maxing: one-arm / neutral-grip dumbbell, close-grip / incline Smith, close-grip barbell and the chest-press machine earn no Bench-Maxing', r['Bench-Maxing'].tier === null && !r['Bench-Maxing'].lifts.length, JSON.stringify(r['Bench-Maxing']));

  // Shoulder-Maxing: standing barbell 100%, standing dumbbell (both added) +15%, Smith -15%. 1 rep, vs the sourced lb ladder at 180 lb body weight (2026-10-06).
  const O = r._T.ohp;
  r = await B([E('Standing_Dumbbell_Press', 'Standing Dumbbell Press', [[100, 5]])]);
  check('maxing: standing dumbbell press (100 total) credits 115 lb toward Shoulder-Maxing', JSON.stringify(r['Shoulder-Maxing'].lifts) === JSON.stringify([['Dumbbell overhead press', 115]]) && r['Shoulder-Maxing'].tier === tierOf(115, O), JSON.stringify(r['Shoulder-Maxing']) + ' ' + O);
  // Mr. Roni, 2026-10-02 5:33pm: 'Barbell Shoulder Press' and the library's only Smith overhead press are both SEATED in
  // their library instructions, so neither counts at all, not even at -15% -- however heavy.
  const desc = await page.evaluate(async () => { const raw = await (await fetch(DB_URL)).json(); return ['Barbell_Shoulder_Press', 'Smith_Machine_Overhead_Shoulder_Press', 'Standing_Military_Press', 'Standing_Dumbbell_Press'].map(id => /^\s*(sit|to begin, place a flat bench)/i.test((raw.find(e => e.id === id) || {}).instructions?.[0] || '') ? 'seated' : 'standing').join(); });
  check('maxing: real library: Barbell Shoulder Press and the Smith overhead press are seated; Standing Military / Standing Dumbbell Press are not', desc === 'seated,seated,standing,standing', desc);
  r = await B([E('Barbell_Shoulder_Press', 'Barbell Shoulder Press', [[300, 5]]), E('Smith_Machine_Overhead_Shoulder_Press', 'Smith Machine Overhead Shoulder Press', [[300, 5]])]);
  check('maxing: seated "Barbell Shoulder Press" and the Smith overhead press (300 x5 each) earn no Shoulder-Maxing and list no lift', r['Shoulder-Maxing'].tier === null && !r['Shoulder-Maxing'].lifts.length && !r['Shoulder-Maxing'].curV, JSON.stringify(r['Shoulder-Maxing']));
  r = await B([E('Barbell_Shoulder_Press', 'Barbell Shoulder Press', [[300, 5]]), E('Smith_Machine_Overhead_Shoulder_Press', 'Smith Machine Overhead Shoulder Press', [[300, 5]]), E('Barbell_Squat', 'Barbell Squat', [[400, 1]]), E('Barbell_Deadlift', 'Barbell Deadlift', [[400, 1]])]);
  check('maxing: neither seated press fills the 1000lb Club bench leg', r['1000lb Club'].tier === null, JSON.stringify(r['1000lb Club']));
  r = await B([E('Barbell_Shoulder_Press', 'Barbell Shoulder Press', [[300, 5]]), E('Standing_Military_Press', 'Standing Military Press', [[95, 5]])]);
  check('maxing: alongside a seated 300, the standing barbell 95 x5 is the only lift Shoulder-Maxing sees', JSON.stringify(r['Shoulder-Maxing'].lifts) === JSON.stringify([['Barbell overhead press', 95]]) && r['Shoulder-Maxing'].tier === tierOf(95, O), JSON.stringify(r['Shoulder-Maxing']));
  const liveSeat = await page.evaluate(() => { S.s('hist', []); return [exerciseBadgeKey({ exId: 'Barbell_Shoulder_Press', name: 'Barbell Shoulder Press' }), exerciseBadgeKey({ exId: 'Smith_Machine_Overhead_Shoulder_Press', name: 'Smith Machine Overhead Shoulder Press' }),
    badgeTierForKey('ohp', [{ exercises: [{ exId: 'Barbell_Shoulder_Press', name: 'Barbell Shoulder Press', tracking: 'weight_reps', sets: [{ weight: 300 / 2.20462, reps: 5, done: true }] }, { exId: 'Smith_Machine_Overhead_Shoulder_Press', name: 'Smith Machine Overhead Shoulder Press', tracking: 'weight_reps', sets: [{ weight: 300 / 2.20462, reps: 5, done: true }] }] }]).tier || null]; });
  check('maxing: live logger: no Shoulder-Maxing chip or tier for either seated press', JSON.stringify(liveSeat) === '[null,null,null]', JSON.stringify(liveSeat));
  r = await B([E('Standing_Military_Press', 'Standing Military Press', [[95, 5]]), E('Standing_Dumbbell_Press', 'Standing Dumbbell Press', [[80, 5]])]);
  check('maxing: barbell 95 credits 95 (no bonus) and the 80 lb dumbbells (total) credit 92; badge names the better lift', JSON.stringify(r['Shoulder-Maxing'].lifts) === JSON.stringify([['Barbell overhead press', 95], ['Dumbbell overhead press', 92]]) && r['Shoulder-Maxing'].curV === '95 lb', JSON.stringify(r['Shoulder-Maxing']));
  r = await B([E('Standing_Dumbbell_Press', 'Standing Dumbbell Press', [[120, 5]])]);
  check('maxing: list row and popup value name the dumbbell lift that set the tier', r['Shoulder-Maxing'].curV === '138 lb (Dumbbell overhead press)' && /Dumbbell overhead press 138/.test(r['Shoulder-Maxing'].desc), JSON.stringify(r['Shoulder-Maxing']));
  r = await B([E('Dumbbell_Shoulder_Press', 'Dumbbell Shoulder Press', [[100, 5]]), E('Seated_Barbell_Military_Press', 'Seated Barbell Military Press', [[200, 5]]), E('Push_Press', 'Push Press', [[200, 5]]), E('Standing_Alternating_Dumbbell_Press', 'Standing Alternating Dumbbell Press', [[100, 5]]), E('Standing_Palms-In_Dumbbell_Press', 'Standing Palms-In Dumbbell Press', [[100, 5]]), E('Arnold_Dumbbell_Press', 'Arnold Dumbbell Press', [[100, 5]]), E('Machine_Shoulder_Military_Press', 'Machine Shoulder (Military) Press', [[300, 5]]), E('Standing_Barbell_Press_Behind_Neck', 'Standing Barbell Press Behind Neck', [[200, 5]])]);
  check('maxing: seated dumbbell / seated barbell, push press, alternating, palms-in, Arnold, machine and behind-the-neck presses earn no Shoulder-Maxing', r['Shoulder-Maxing'].tier === null && !r['Shoulder-Maxing'].lifts.length, JSON.stringify(r['Shoulder-Maxing']));
  r = await B([E('Standing_Military_Press', 'Standing Military Press', [[300, 1]])]);
  check('maxing: Shoulder-Maxing now needs only 1 rep, like bench (2026-10-06)', r['Shoulder-Maxing'].tier === 'gold', JSON.stringify(r['Shoulder-Maxing']));

  // 1000lb Club: bench leg takes barbell / dumbbell +15% / Smith -15%; squat and deadlift no variants.
  const club = b => [b, E('Barbell_Squat', 'Barbell Squat', [[400, 1]]), E('Barbell_Deadlift', 'Barbell Deadlift', [[400, 1]])];
  r = await B(club(E('Dumbbell_Bench_Press', 'Dumbbell Bench Press', [[174, 1]])));
  check('maxing: 1000lb Club with 174 lb dumbbells (total): 200 lb credited + 800 = earned', r['1000lb Club'].tier === 'earned' && /200 lb \(Dumbbell bench, credited\)/.test(r['1000lb Club'].secs[0]), JSON.stringify(r['1000lb Club']));
  r = await B(club(E('Dumbbell_Bench_Press', 'Dumbbell Bench Press', [[172, 1]])));
  check('maxing: 1000lb Club with 172 lb dumbbells (total): 198 credited, total 998, not earned', r['1000lb Club'].tier === null, JSON.stringify(r['1000lb Club']));
  r = await B(club(E('Smith_Machine_Bench_Press', 'Smith Machine Bench Press', [[200, 1]])));
  check('maxing: 1000lb Club with a 200 lb Smith bench: 170 credited, total 970, not earned', r['1000lb Club'].tier === null && /970 lb/.test(r['1000lb Club'].desc), JSON.stringify(r['1000lb Club']));
  r = await B(club(E('Smith_Machine_Bench_Press', 'Smith Machine Bench Press', [[236, 1]])));
  check('maxing: 1000lb Club with a 236 lb Smith bench: 201 credited, earned', r['1000lb Club'].tier === 'earned', JSON.stringify(r['1000lb Club']));
  r = await B(club(E('Barbell_Bench_Press_-_Medium_Grip', 'Barbell Bench Press - Medium Grip', [[200, 1]])));
  check('maxing: 1000lb Club with a 200 lb barbell bench: exactly 1000, earned, no credit label', r['1000lb Club'].tier === 'earned' && !/credited/.test(r['1000lb Club'].secs[0]), JSON.stringify(r['1000lb Club']));
  r = await B([E('Barbell_Bench_Press_-_Medium_Grip', 'b', [[300, 1]]), E('Smith_Machine_Squat', 'Smith Machine Squat', [[400, 1]]), E('Romanian_Deadlift', 'Romanian Deadlift', [[400, 1]]), E('Trap_Bar_Deadlift', 'Trap Bar Deadlift', [[400, 1]])]);
  check('maxing: Smith squat, Romanian and trap-bar deadlift never fill the 1000lb Club legs', r['1000lb Club'].tier === null, JSON.stringify(r['1000lb Club']));

  // Hevy imports: matched on exercise identity + variant only, no provenance flag. Tricky real Hevy names.
  const imp = 'w1789000000000_0';
  r = await B([E('cex1', 'Bench Press (Smith Machine)', [[100, 1]]), E('cex2', 'Bench Press (Dumbbell)', [[100, 1]])], imp);
  check('maxing: Hevy "Bench Press (Smith Machine)" credits 85, "Bench Press (Dumbbell)" 115', JSON.stringify(r['Bench-Maxing'].lifts) === JSON.stringify([['Dumbbell bench', 115], ['Smith machine bench', 85]]), JSON.stringify(r['Bench-Maxing'].lifts));
  r = await B([E('Standing_Military_Press', 'Overhead Press (Dumbbell)', [[100, 5]]), E('cex3', 'Overhead Press (Smith Machine)', [[300, 5]]), E('cex15', 'Shoulder Press (Smith Machine)', [[300, 5]])], imp);
  check('maxing: Hevy "Overhead Press (Dumbbell)" credits as dumbbells (115), not as the barbell press; Hevy Smith overhead presses credit nothing', JSON.stringify(r['Shoulder-Maxing'].lifts) === JSON.stringify([['Dumbbell overhead press', 115]]), JSON.stringify(r['Shoulder-Maxing'].lifts));
  r = await B([E('Dumbbell_Bench_Press', 'Single Arm Dumbbell Bench Press', [[120, 1]]), E('cex4', 'Incline Bench Press (Smith Machine)', [[400, 1]]), E('cex5', 'Close Grip Bench Press (Smith Machine)', [[400, 1]]), E('cex6', 'Bench Press - Close Grip (Barbell)', [[400, 1]])], imp);
  check('maxing: Hevy single-arm dumbbell, Smith incline / close-grip and barbell close-grip bench earn no Bench-Maxing', r['Bench-Maxing'].tier === null && !r['Bench-Maxing'].lifts.length, JSON.stringify(r['Bench-Maxing']));
  r = await B([E('cex7', 'Seated Overhead Press (Dumbbell)', [[100, 5]]), E('cex8', 'Seated Overhead Press (Barbell)', [[200, 5]]), E('cex9', 'Shoulder Press (Dumbbell)', [[100, 5]]), E('cex10', 'Push Press', [[200, 5]]), E('cex11', 'Arnold Press (Dumbbell)', [[100, 5]])], imp);
  check('maxing: Hevy seated presses, "Shoulder Press (Dumbbell)", push press and Arnold press earn no Shoulder-Maxing', r['Shoulder-Maxing'].tier === null && !r['Shoulder-Maxing'].lifts.length, JSON.stringify(r['Shoulder-Maxing']));
  r = await B([E('cex12', 'Squat (Smith Machine)', [[400, 5]]), E('cex13', 'Chin Up', [[0, 25]], 'bodyweight_reps'), E('cex14', 'Cycling', [[30, 60]], 'distance')], imp);
  check('maxing: Hevy Smith squat, chin-ups and cycling earn nothing', r['Leg-Maxing'].tier === null && r['Pull-up-Maxing'].tier === null && r['Cardio-Maxing'].tier === null, JSON.stringify([r['Leg-Maxing'], r['Pull-up-Maxing'], r['Cardio-Maxing']]));

  // Live logger chip: fires on all six bench / overhead-press ids, not on look-alikes.
  const chip = await page.evaluate(() => ['Barbell_Bench_Press_-_Medium_Grip', 'Dumbbell_Bench_Press', 'Smith_Machine_Bench_Press', 'Standing_Military_Press', 'Standing_Dumbbell_Press', 'Smith_Machine_Overhead_Shoulder_Press', 'Smith_Machine_Incline_Bench_Press', 'Dumbbell_Shoulder_Press'].map(id => exerciseBadgeKey({ exId: id, name: id }) || '-').join());
  check('maxing: live chip on barbell / dumbbell / Smith bench and standing barbell / dumbbell overhead press only', chip === 'bench,bench,bench,ohp,ohp,-,-,-', chip);
  const live = await page.evaluate(() => { S.s('hist', []); const v = badgeTierForKey('ohp', [{ exercises: [{ exId: 'Standing_Dumbbell_Press', name: 'Standing Dumbbell Press', tracking: 'weight_reps', sets: [{ weight: 120 / 2.20462, reps: 5, done: true }] }] }]); return [Math.round(v.value), v.by]; });
  check('maxing: live Shoulder-Maxing chip uses the credited 138 lb for 120 lb dumbbells (total)', JSON.stringify(live) === JSON.stringify([138, 'Dumbbell overhead press']), JSON.stringify(live));

  // The credit never touches the set, its PR or the strength ranking.
  const keep = await page.evaluate(() => {
    const w = { id: 'wk', name: 'W', date: new Date('2026-09-12T12:00:00-06:00').toISOString(), duration: '30:00', sets: 2, totalVolume: 0,
      exercises: [{ exId: 'Dumbbell_Bench_Press', name: 'Dumbbell Bench Press', tracking: 'weight_reps', sets: [{ weight: 50 / 2.20462, reps: 1, done: true }] },
        { exId: 'Smith_Machine_Overhead_Shoulder_Press', name: 'Smith Machine Overhead Shoulder Press', tracking: 'weight_reps', sets: [{ weight: 100 / 2.20462, reps: 5, done: true }] }] };
    S.s('prs', {}); S.s('hist', [w]); commitPRs(w); computeBadges();
    const h = gH()[0], p = gPR();
    return { set1: Math.round(h.exercises[0].sets[0].weight * 2.20462), set2: Math.round(h.exercises[1].sets[0].weight * 2.20462),
      pr1: Math.round((p.Dumbbell_Bench_Press || {}).weight * 2.20462), pr2: Math.round((p.Smith_Machine_Overhead_Shoulder_Press || {}).weight * 2.20462),
      f1: exStrengthFactor('Dumbbell_Bench_Press', 'chest'), f2: exStrengthFactor('Smith_Machine_Bench_Press', 'chest') };
  });
  check('maxing: credit never changes the stored set weight (50 dumbbell, 100 Smith)', keep.set1 === 50 && keep.set2 === 100, JSON.stringify(keep));
  check('maxing: credit never changes the exercise\'s own PR (50, 100)', keep.pr1 === 50 && keep.pr2 === 100, JSON.stringify(keep));
  check('maxing: strength ranking factors unchanged (dumbbell x2 per hand, machine x0.9)', keep.f1 === 2 && keep.f2 === 0.9, JSON.stringify(keep));

  // Plank: scored by hold time, never by rep count, and never feeds a rep badge.
  const plank = await page.evaluate(() => { S.s('holdPR', {}); S.s('prs', {});
    const mk = (tracking, sets) => ({ exercises: [{ exId: 'Plank', name: 'Plank', tracking, sets }] });
    commitPRs(mk('duration', [{ weight: 45, reps: 0, done: true }]));
    const a = commitPRs(mk('duration', [{ weight: 30, reps: 99, done: true }])).length;   // shorter hold, huge stray reps: no PR
    const b = commitPRs(mk('duration', [{ weight: 90, reps: 0, done: true }])).length;
    return { a, b, sec: (gHoldPR().Plank || {}).sec, track: byId('Plank').tracking, chip: exerciseBadgeKey({ exId: 'Plank', name: 'Plank', tracking: 'duration' }) }; });
  check('maxing: plank is timed and its PR is the longest hold (90 s), stray reps ignored', plank.track === 'duration' && plank.a === 0 && plank.b === 1 && plank.sec === 90, JSON.stringify(plank));
  check('maxing: a plank never feeds a rep-counted badge', plank.chip === null, JSON.stringify(plank));

  // Popup text explains the credit.
  await page.evaluate(() => { S.s('hist', []); sp('metrics'); badgeInfo('Shoulder-Maxing'); }); await page.waitForTimeout(250);
  const pop = await page.evaluate(() => document.getElementById('badgeFullBody').textContent);
  check('maxing: Shoulder-Maxing popup explains dumbbell +15% (115 lb example), names both seated presses as not counting, offers no Smith credit', /\+15%/.test(pop) && !/-15%/.test(pop) && /115 lb/.test(pop) && /Barbell Shoulder Press and Smith Machine Overhead Shoulder Press are seated/.test(pop) && !/Smith machine counts/i.test(pop), pop.slice(0, 700));
  const how = await page.evaluate(() => [BADGE_HOW['1000lb Club'], BADGE_DETAIL['1000lb Club'].how, BADGE_HOW['Bench-Maxing']].join(' || '));
  check('maxing: 1000lb Club and Bench-Maxing text name the dumbbell +15% / Smith -15% bench', (how.match(/\+15%/g) || []).length === 3 && (how.match(/-15%/g) || []).length === 3, how);
  check('maxing: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}
async function badgePopupSections() {
  // Cardio-Maxing and 1000lb Club also split their "how to earn it" into per-exercise sections (Mr. Roni, 2026-09-30):
  // Cardio gets one section per run type (alternatives, no conversion needed); 1000lb Club gets one section per lift
  // plus the combined total (the three SUM together, they are not alternatives like the others).
  const hist = [
    wk('2026-09-05', [ex('Run', [[3, 21]], 'distance')]),
    wk('2026-09-06', [ex('Treadmill Run', [[3, 24]], 'distance', 'Running_Treadmill')]),
  ];
  const { page, ctx, errors } = await phone({ seed: { hist, bw: 180 / LB }, now: SEP15 });
  await page.evaluate(() => badgeInfo('Cardio-Maxing')); await page.waitForTimeout(200);
  const cardioPop = await page.evaluate(() => { const el = document.getElementById('badgeFullBody'); return { txt: el.textContent, rows: [...el.querySelectorAll('.bf-tier')].map(r => r.textContent.replace(/\s+/g, ' ').trim()) }; });
  check('cardio popup: has its own section for outdoor running', /Running \(outdoor\)/.test(cardioPop.txt), cardioPop.txt.slice(0, 500));
  check('cardio popup: has its own section for treadmill running', /Running \(treadmill\)/.test(cardioPop.txt), cardioPop.txt.slice(0, 500));
  check('cardio popup: outdoor run sits in a tier row with exercise + pace only', cardioPop.rows.some(x => /Running \(outdoor\)/.test(x) && /\d:\d\d\/mi/.test(x)), JSON.stringify(cardioPop.rows));
  check('cardio popup: treadmill run sits in its own tier row', cardioPop.rows.some(x => /Running \(treadmill\)/.test(x) && /\d:\d\d\/mi/.test(x)), JSON.stringify(cardioPop.rows));
  check('cardio popup: no tier row has a "from X" aside', cardioPop.rows.every(x => !/\bfrom\b/i.test(x)), JSON.stringify(cardioPop.rows));
  await page.evaluate(() => closeBadgeFull());
  check('badge popup sections: cardio no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();

  // 1000lb Club: a qualifying single-session Big-3 -- popup shows each lift's own contribution, then the total.
  const club = [wk('2026-09-10', [ex('Barbell Bench Press', [[315, 1]]), ex('Barbell Squat', [[405, 1]]), ex('Barbell Deadlift', [[455, 1]])])];
  const c = await phone({ seed: { hist: club, bw: 180 / LB }, now: SEP15 });
  await c.page.evaluate(() => badgeInfo('1000lb Club')); await c.page.waitForTimeout(200);
  const clubPop = await c.page.evaluate(() => { const el = document.getElementById('badgeFullBody'); return { txt: el.textContent, rows: [...el.querySelectorAll('.bf-tier')].map(r => r.textContent.replace(/\s+/g, ' ').trim()) }; });
  check('1000lb club popup: shows a Bench section with its own contribution', /Bench/.test(clubPop.txt) && clubPop.rows.some(x => /315 lb/.test(x)), JSON.stringify(clubPop.rows));
  check('1000lb club popup: shows a Squat section with its own contribution', /Squat/.test(clubPop.txt) && clubPop.rows.some(x => /405 lb/.test(x)), JSON.stringify(clubPop.rows));
  check('1000lb club popup: shows a Deadlift section with its own contribution', /Deadlift/.test(clubPop.txt) && clubPop.rows.some(x => /455 lb/.test(x)), JSON.stringify(clubPop.rows));
  check('1000lb club popup: shows the combined total against 1000, marked met', clubPop.rows.some(x => /1175 lb \/ 1000/.test(x)), JSON.stringify(clubPop.rows));
  check('1000lb club popup: no section row has a "from X" aside', clubPop.rows.every(x => !/\bfrom\b/i.test(x)), JSON.stringify(clubPop.rows));
  check('badge popup sections: 1000lb club no page errors', c.errors.length === 0, c.errors.join(' | '));
  await c.ctx.close();
}
async function timedHolds() {
  // Planks and the other static holds are timed, not counted (Mr. Roni, 2026-09-29 7:42pm). Old rep-logged planks stay readable.
  const oldPlank = { ...wk('2026-09-01', [{ exId: 'Plank', name: 'Plank', muscle: 'abdominals', tracking: 'weight_reps', sets: [{ weight: 0, reps: 30, done: true }] }]), id: 'wold' };
  const { page, ctx, errors } = await phone({ seed: { hist: [oldPlank], prs: { Plank: { weight: 0, reps: 30, date: oldPlank.date } } }, now: SEP15 });
  await page.evaluate(async () => { loadDB(); for (let i = 0; i < 100 && !dbLoaded; i++) await new Promise(r => setTimeout(r, 100)); });
  const HOLDS = ['Plank', 'Side_Bridge', 'Isometric_Neck_Exercise_-_Front_And_Back', 'Isometric_Neck_Exercise_-_Sides', 'Plate_Pinch', 'Crucifix', 'Downward_Facing_Balance'];
  const tr = await page.evaluate(ids => ids.map(id => byId(id).tracking + '|' + (allEx().find(e => e.id === id) || {}).tracking), [...HOLDS, 'Pushups', 'wu_core']);
  check('holds: every static hold in the library is duration-tracked (byId and the library list)', tr.slice(0, HOLDS.length).every(t => t === 'duration|duration'), tr.join());
  check('holds: a normal lift stays weight + reps; the warm-up plank was already timed', tr[HOLDS.length] === 'weight_reps|weight_reps' && tr[HOLDS.length + 1] === 'duration|duration', tr.slice(-2).join());
  // Logging: a new plank is a seconds box, not reps, and the old rep plank doesn't seed it.
  await page.evaluate(() => { startEmpty(); addExToWorkout('Plank'); });
  await page.waitForTimeout(200);
  const setup = await page.evaluate(() => ({ tr: aw.exercises[0].tracking, set: aw.exercises[0].sets[0], inputs: document.querySelectorAll('#wSession input.si').length, head: document.getElementById('wSession').textContent }));
  check('holds: adding a plank to a workout logs time (one Secs box, no reps box)', setup.tr === 'duration' && setup.inputs === 1 && /Secs/.test(setup.head), JSON.stringify({ tr: setup.tr, inputs: setup.inputs }));
  check('holds: the old rep-logged plank does not seed its reps as seconds', !(setup.set.pw > 0) && !(setup.set.pr > 0), JSON.stringify(setup.set));
  const box = page.locator('#wSession input.si').nth(0);
  await box.tap(); await page.keyboard.type('75');
  await page.locator('#wSession .sd').first().tap();
  const st = await page.evaluate(() => aw.exercises[0].sets[0]);
  check('holds: typed 75 is stored as 75 seconds', st.weight === 75 && !(st.reps > 0) && st.done, JSON.stringify(st));
  await page.evaluate(() => { cm('restModal'); finishW(true); }); await page.waitForTimeout(300);
  let r = await page.evaluate(() => { const w = gH().find(x => x.id !== 'wold'); return { tr: w.exercises[0].tracking, sec: w.exercises[0].sets[0].weight, prCount: w.prCount, hold: gHoldPR().Plank, oldPR: gPR().Plank, pr: prsOf(w).list.map(prSetText) }; });
  check('holds: history saves the plank as a timed set', r.tr === 'duration' && r.sec === 75, JSON.stringify(r));
  check('holds: first timed plank is a hold PR (1:15), old rep PR left alone', r.hold && r.hold.sec === 75 && r.prCount === 1 && r.pr.join() === '1:15 hold' && r.oldPR && r.oldPR.reps === 30, JSON.stringify(r));
  // A shorter hold is not a PR, a longer one is (commit rule and history replay agree).
  r = await page.evaluate(() => { const mk = sec => ({ exId: 'Plank', name: 'Plank', tracking: 'duration', sets: [{ weight: sec, reps: 0, done: true }] });
    const a = commitPRs({ exercises: [mk(60)] }).length, b = commitPRs({ exercises: [mk(95)] }).map(p => p.label).join();
    return { a, b, hold: gHoldPR().Plank.sec }; });
  check('holds: 60s after 75s is not a PR; 95s is (1:35 hold)', r.a === 0 && r.b === '1:35 hold' && r.hold === 95, JSON.stringify(r));
  // Old rep plank still reads as reps in history; the new one as time.
  await page.evaluate(() => openWD('wold')); await page.waitForTimeout(150);
  const oldTxt = await page.evaluate(() => document.getElementById('wdContent').textContent);
  await page.evaluate(() => { cm('wdModal'); openWD(gH().find(x => x.id !== 'wold').id); }); await page.waitForTimeout(150);
  const newTxt = await page.evaluate(() => document.getElementById('wdContent').textContent);
  check('holds: an old rep-logged plank still reads as reps in history', /× 30 reps/.test(oldTxt), oldTxt.replace(/\s+/g, ' ').slice(0, 200));
  check('holds: the new plank reads as seconds in history', /75s/.test(newTxt), newTxt.replace(/\s+/g, ' ').slice(0, 200));
  const lib = await page.evaluate(() => { sp('exercises'); document.getElementById('exSearch').value = 'plank'; renderEx(); const row = [...document.querySelectorAll('#exList .eli')].find(e => e.getAttribute('onclick').includes("'Plank'")); return row ? row.textContent.replace(/\s+/g, ' ') : ''; });
  check('holds: library row says Duration and shows the hold PR', /Duration/.test(lib) && /1:35\s*hold PR/.test(lib), lib);
  const info = await page.evaluate(() => { openExInfo('Plank'); return document.getElementById('exInfoContent').textContent.replace(/\s+/g, ' '); });
  check('holds: exercise chart shows longest holds only', /Recent longest hold/.test(info) && /1:15/.test(info), info.slice(0, 200));
  check('holds: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
  // Hevy import: a plank with duration_seconds imports as a timed set with a hold PR.
  const p2 = await phone({ now: SEP15 });
  const csv = ['title,start_time,end_time,exercise_title,set_index,set_type,weight_lbs,reps,distance_km,duration_seconds',
    '"Core","12 Sep 2026, 10:00","12 Sep 2026, 10:30","Plank",0,normal,,,,90', '"Core","12 Sep 2026, 10:00","12 Sep 2026, 10:30","Plank",1,normal,,,,120'].join('\n');
  r = await p2.page.evaluate(async csv => { await importWorkoutCsv(csv); const w = gH()[0]; return { ex: w.exercises.map(e => e.exId + ':' + e.tracking + ':' + e.sets.map(s => s.weight).join('/')).join(), hold: gHoldPR().Plank, prCount: w.prCount, replay: prReplay().get(w.id).n, vol: w.totalVolume }; }, csv);
  check('holds: Hevy plank imports as timed sets (90s, 120s) with a 2:00 hold PR, no fake volume', r.ex === 'Plank:duration:90/120' && r.hold && r.hold.sec === 120 && r.prCount === 1 && r.replay === 1 && r.vol === 0, JSON.stringify(r));
  const sp2 = await p2.page.evaluate(async () => { loadDB(); for (let i = 0; i < 100 && !dbLoaded; i++) await new Promise(r => setTimeout(r, 100)); return [resolveExercise('Side Plank'), resolveExercise('Plank')].join(); });
  check('holds: Hevy "Side Plank" maps to the Side Bridge hold, "Plank" to Plank', sp2 === 'Side_Bridge,Plank', sp2);
  check('holds: import has no page errors', p2.errors.length === 0, p2.errors.join(' | '));
  await p2.ctx.close();
}
async function avatarLightbox() {
  // Friend avatar enlarge (Mr. Roni, 2026-09-30): tapping a friend's PHOTO in the profile popup
  // (fpAv only) opens it enlarged; initials-only avatars have nothing to enlarge and aren't clickable.
  const { page, ctx, errors } = await phone({ now: SEP15 });
  await page.evaluate(() => {
    window.friendSrc = () => [
      { code: '@bob', id: '@bob', name: 'Bob', username: '@bob', avatarUrl: 'x?v=1', days: [], recent: [], wd: [] },
      { code: '@dan', id: '@dan', name: 'Dan', username: '@dan', avatarUrl: '', days: [], recent: [], wd: [] },
    ];
  });
  const expectedUrl = await page.evaluate(() => cleanAvatar('x?v=1', '@bob'));
  check('avatar lightbox: test photo cleans to a real url', !!expectedUrl, expectedUrl);

  await page.evaluate(() => openFriend('@bob'));
  await page.waitForTimeout(150);
  const closedBefore = await page.evaluate(() => document.getElementById('avLightbox').classList.contains('open'));
  check('avatar lightbox: closed before any tap', !closedBefore);
  const cursor = await page.evaluate(() => getComputedStyle(document.querySelector('#fpAv .av')).cursor);
  check('avatar lightbox: a friend with a photo gets a pointer cursor on their avatar', cursor === 'pointer', cursor);
  await page.locator('#fpAv .av').tap();
  const opened = await page.evaluate(() => ({ open: document.getElementById('avLightbox').classList.contains('open'), src: document.getElementById('avLightboxImg').src }));
  check('avatar lightbox: tapping a friend\'s photo opens it enlarged', opened.open, JSON.stringify(opened));
  check('avatar lightbox: shows the same photo', opened.src === expectedUrl, `${opened.src} vs ${expectedUrl}`);

  // Backdrop tap closes it (tapping the image itself must not).
  await page.evaluate(() => document.getElementById('avLightboxImg').dispatchEvent(new MouseEvent('click', { bubbles: true })));
  const stillOpenAfterImgTap = await page.evaluate(() => document.getElementById('avLightbox').classList.contains('open'));
  check('avatar lightbox: tapping the photo itself does not close it', stillOpenAfterImgTap);
  await page.evaluate(() => document.getElementById('avLightbox').click());
  const closedByBackdrop = await page.evaluate(() => document.getElementById('avLightbox').classList.contains('open'));
  check('avatar lightbox: tapping the backdrop closes it', !closedByBackdrop);

  // X button closes it too.
  await page.locator('#fpAv .av').tap();
  await page.locator('#avLightbox .cb').tap();
  const closedByX = await page.evaluate(() => document.getElementById('avLightbox').classList.contains('open'));
  check('avatar lightbox: tapping the X closes it', !closedByX);

  // Initials-only avatar (Dan): no photo, not clickable, tapping it does nothing.
  await page.evaluate(() => { cm('fpModal'); openFriend('@dan'); });
  await page.waitForTimeout(150);
  const danBefore = await page.evaluate(() => { const el = document.querySelector('#fpAv .av'); return { hasImg: /url\(/.test(getComputedStyle(el).backgroundImage), cursor: getComputedStyle(el).cursor }; });
  check('avatar lightbox: initials-only avatar has no photo and no pointer cursor', !danBefore.hasImg && danBefore.cursor !== 'pointer', JSON.stringify(danBefore));
  await page.locator('#fpAv .av').tap();
  const danAfter = await page.evaluate(() => document.getElementById('avLightbox').classList.contains('open'));
  check('avatar lightbox: tapping an initials-only avatar opens nothing', !danAfter, String(danAfter));

  check('avatar lightbox: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}
async function exercisePhoto() {
  // Custom exercises only (Mr. Roni, 2026-09-30 — tasks/2026-09-29-exercise-image.md):
  // an image field on Edit Exercise, native picker to change/remove it, resized/
  // compressed client-side, stored local-to-device (never jk_*, never synced or
  // exported), shown everywhere the exercise appears — library list, add-exercise
  // picker, exercise info, in-workout — and falling back to the icon-placeholder
  // (never a broken image or a blank tile) when there's no photo.
  const cex = [{ id: 'cex1', name: 'Barbell Bench Press', muscle: 'chest', equip: 'barbell', tracking: 'weight_reps', category: 'strength', notes: '', images: [], _c: true }];
  const { page, ctx, errors } = await phone({ seed: { cex } });

  // No photo yet: the library row shows the icon-placeholder, not a broken/blank tile.
  await page.evaluate(() => { sp('exercises'); document.getElementById('exSearch').value = 'Barbell Bench Press'; renderEx(); });
  let row = await page.evaluate(() => document.querySelector('#exList .eli').innerHTML);
  check('ex photo: no photo yet shows the icon-placeholder in the library (no img)', /class="etp"/.test(row) && !/<img/.test(row), row.slice(0, 150));

  // Attach a photo through the real Edit Exercise UI — a file input stands in for the native picker.
  await page.evaluate(() => openEditEx('cex1'));
  check('ex photo: photo control shown when editing a custom exercise', await page.locator('#cePhotoRow').isVisible());
  await page.locator('#cePhotoFile').setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: pngPixel(255, 0, 0) });
  await page.waitForFunction(() => !!_cePhotoData);
  await page.locator('#ceSaveBtn').tap();
  await page.waitForTimeout(150);
  const stored1 = await page.evaluate(() => getExPhoto('cex1'));
  check('ex photo: saved photo is a resized/compressed local JPEG data URL', /^data:image\/jpeg;base64,/.test(stored1), String(stored1).slice(0, 40));

  // Shows in all four places the exercise appears.
  await page.evaluate(() => { document.getElementById('exSearch').value = 'Barbell Bench Press'; renderEx(); });
  row = await page.evaluate(() => document.querySelector('#exList .eli').innerHTML);
  check('ex photo: shows in the library list', row.includes(`src="${stored1}"`));

  await page.evaluate(() => openAEModal('workout'));
  const aeRowHtml = await page.evaluate(() => document.getElementById('esr-cex1').innerHTML);
  check('ex photo: shows in the add-exercise picker', aeRowHtml.includes(`src="${stored1}"`));
  await page.evaluate(() => cm('aeModal'));

  await page.evaluate(() => openExInfo('cex1'));
  let infoHtml = await page.evaluate(() => document.getElementById('exInfoContent').innerHTML);
  check('ex photo: shows on the exercise info screen', infoHtml.includes(`src="${stored1}"`));
  await page.evaluate(() => cm('exInfoModal'));

  await page.evaluate(() => { startEmpty(); addExToWorkout('cex1'); });
  const wsHtml = await page.evaluate(() => document.getElementById('wSession').innerHTML);
  check('ex photo: shows in-workout', wsHtml.includes(`src="${stored1}"`));
  const cachedUrl = await page.evaluate(() => aw.exercises[0].imgUrl);
  check('ex photo: in-workout state caches the local photo url', cachedUrl === stored1);
  await page.evaluate(() => { cm('restModal'); finishW(true); });
  await page.waitForTimeout(300);

  // Replace: picking a new photo overwrites the first.
  await page.evaluate(() => openEditEx('cex1'));
  await page.locator('#cePhotoFile').setInputFiles({ name: 'photo2.png', mimeType: 'image/png', buffer: pngPixel(0, 0, 255) });
  await page.waitForFunction(() => !!_cePhotoData);
  await page.locator('#ceSaveBtn').tap();
  await page.waitForTimeout(150);
  const stored2 = await page.evaluate(() => getExPhoto('cex1'));
  check('ex photo: replacing the photo stores a different image', /^data:image\/jpeg;base64,/.test(stored2) && stored2 !== stored1);

  // Remove: falls back cleanly to the icon-placeholder everywhere, no broken/blank image.
  await page.evaluate(() => openEditEx('cex1'));
  check('ex photo: Remove button shown once a photo exists', await page.locator('#cePhotoRmBtn').isVisible());
  await page.locator('#cePhotoRmBtn').tap();
  await page.locator('#ceSaveBtn').tap();
  await page.waitForTimeout(150);
  check('ex photo: removing clears local storage for this exercise', await page.evaluate(() => getExPhoto('cex1')) === null);
  await page.evaluate(() => { document.getElementById('exSearch').value = 'Barbell Bench Press'; renderEx(); });
  row = await page.evaluate(() => document.querySelector('#exList .eli').innerHTML);
  check('ex photo: library row falls back to the icon-placeholder after removal (no broken/blank tile)', /class="etp"/.test(row) && !/<img/.test(row), row.slice(0, 150));
  await page.evaluate(() => openExInfo('cex1'));
  infoHtml = await page.evaluate(() => document.getElementById('exInfoContent').innerHTML);
  check('ex photo: exercise info falls back to the icon-placeholder after removal', !infoHtml.includes('<img') && /<svg/.test(infoHtml), infoHtml.slice(0, 150));
  await page.evaluate(() => cm('exInfoModal'));

  // Scope: built-in/warm-up exercises never get the photo control (custom exercises only).
  await page.evaluate(() => openEditEx('wu_core'));
  check('ex photo: photo control hidden when editing a built-in exercise', !(await page.locator('#cePhotoRow').isVisible()));
  await page.evaluate(() => cm('ceModal'));

  // Local-device-only: never under jk_*, so collectBackup() (cloud sync + JSON export/import) never sees it.
  const localOnly = await page.evaluate(() => {
    setExPhoto('cex1', 'data:image/jpeg;base64,AAAA');
    const backup = JSON.stringify(collectBackup());
    const jkVals = Object.keys(localStorage).filter(k => k.startsWith('jk_')).map(k => localStorage.getItem(k)).join('');
    return { stored: getExPhoto('cex1') === 'data:image/jpeg;base64,AAAA', inBackup: backup.includes('AAAA'), inJkKeys: jkVals.includes('AAAA') };
  });
  check('ex photo: local photo store round-trips', localOnly.stored);
  check('ex photo: never appears in collectBackup() (no cloud sync, no JSON export)', !localOnly.inBackup);
  check('ex photo: never held under any jk_* key', !localOnly.inJkKeys);

  // Orphan cleanup: deleting the custom exercise deletes its photo too.
  await page.evaluate(() => openExInfo('cex1'));
  await page.evaluate(() => deleteEx('cex1'));
  await page.evaluate(() => document.getElementById('cfOk').click());
  await page.waitForTimeout(150);
  check('ex photo: deleting the exercise removes its orphaned local photo', await page.evaluate(() => getExPhoto('cex1')) === null);

  check('ex photo: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}

async function backExtLoad() {
  // Mr. Roni 2026-10-01: Dad's Top PR read "Hyperextensions (Back Extensions) 325lb x 12". Real cause (his cloud
  // backup): 75 lb machine sets logged in the app on 9/22, 9/26, 9/29 with "+ Added" after the lift was tagged
  // bodyweight on 9/8, so his ~250 lb body weight was added on top. Not the Hevy import (his Hevy rows say
  // "Back Extension (Machine)", max 70 lb). Seeded exactly as his saved workouts are shaped.
  const set = (lb, r) => ({ weight: lb / LB, reps: r, done: true });
  const dadEx = lb => ({ exId: 'Hyperextensions_Back_Extensions', name: 'Hyperextensions (Back Extensions)', muscle: 'lower back', equip: 'body only', tracking: 'weight_reps', bwMode: 'added', sets: [set(lb, 12), set(lb, 12), set(lb, 12)] });
  const hist = [wk('2026-09-22', [dadEx(70)]), wk('2026-09-26', [dadEx(75)]), wk('2026-09-29', [dadEx(75)])];
  const { page, ctx, errors } = await phone({ seed: { hist, bw: 250 / LB }, now: new Date('2026-10-01T12:00:00-06:00') });
  const r = await page.evaluate(() => { const h = gH(); const e = h[1].exercises[0];
    return { eff: effWeight(e, e.sets[0]) * 2.20462, cap: bwCapable(e), best: prBest(e).weight * 2.20462,
      replay: [...prReplay().values()].flatMap(x => x.list).map(p => Math.round(p.weight * 2.20462)) }; });
  check('back ext: a 75 lb set on a saved "body only / + Added" workout counts as 75 lb, not 75 + body weight', Math.round(r.eff) === 75, JSON.stringify(r));
  check('back ext: no Body/+Added/-Assist switch for back extensions', !r.cap, String(r.cap));
  check('back ext: PR replay over his history = 70 then 75 lb', r.replay.join() === '70,75', r.replay.join());
  // Live: log 75 x 12 the way he does, finish, the stored PR and Top PR card say 75 lb.
  await page.evaluate(async () => { S.s('prs', {}); loadDB(); for (let i = 0; i < 100 && !dbLoaded; i++) await new Promise(r => setTimeout(r, 100)); });
  const lib = await page.evaluate(() => { const e = byId('Hyperextensions_Back_Extensions'); return { equip: e.equip, bw: isBodyweightEx(e) }; });
  check('back ext: library entry is no longer tagged bodyweight', !lib.bw, JSON.stringify(lib));
  await page.evaluate(() => { startEmpty && startEmpty(); });
  await page.evaluate(() => { aw.exercises.push({ exId: 'Hyperextensions_Back_Extensions', name: 'Hyperextensions (Back Extensions)', muscle: 'lower back', equip: 'body only', tracking: 'weight_reps', sets: [{ weight: 75 / 2.20462, reps: 12, done: true }] }); renderWS(); finishW(true); });
  await page.waitForTimeout(300);
  const pr = await page.evaluate(() => Math.round(gPR()['Hyperextensions_Back_Extensions'].weight * 2.20462));
  check('back ext: finishing 75 x 12 stores a 75 lb PR', pr === 75, String(pr));
  const card = await page.evaluate(() => { const d = document.createElement('div'); d.innerHTML = cardLifetime().html; return d.textContent; });
  check('back ext: Top PR card shows 75lb x 12, never 325', /75lb × 12/.test(card) && !/325/.test(card), card.slice(-80));
  check('back ext: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();

  // Hevy import with the exact names from Dad's and Mr. Roni's exports: weights land as logged, never + body weight.
  const p2 = await phone({ seed: { bw: 250 / LB }, now: new Date('2026-10-01T12:00:00-06:00') });
  const csv = ['title,start_time,end_time,exercise_title,set_type,weight_lbs,reps',
    '"Legs and Back","7 Aug 2026, 13:00","7 Aug 2026, 14:00","Back Extension (Machine)",normal,70,12',
    '"Legs and Back","7 Aug 2026, 13:00","7 Aug 2026, 14:00","Back Extension (Machine)",normal,70,12',
    '"Pull","27 Mar 2025, 21:07","27 Mar 2025, 22:00","Back Extension (Weighted Hyperextension)",normal,25,12',
    '"Pull","27 Mar 2025, 21:07","27 Mar 2025, 22:00","Back Extension (Hyperextension)",normal,0,15'].join('\n');
  const imp = await p2.page.evaluate(async csv => { await importWorkoutCsv(csv);
    return gH().flatMap(w => w.exercises.map(e => ({ n: e.name, id: e.exId, lb: Math.round(Math.max(...e.sets.map(s => s.weight)) * 2.20462), eff: Math.round(Math.max(...e.sets.map(s => effWeight(e, s))) * 2.20462) }))); }, csv);
  const by = n => imp.find(x => x.n === n) || {};
  check('back ext import: "Back Extension (Machine)" 70 lb stays 70 lb', by('Back Extension (Machine)').lb === 70 && by('Back Extension (Machine)').eff === 70, JSON.stringify(imp));
  check('back ext import: "Back Extension (Weighted Hyperextension)" 25 lb stays 25 lb', by('Back Extension (Weighted Hyperextension)').eff === 25, JSON.stringify(imp));
  check('back ext import: no imported back extension is worth body weight', imp.every(x => x.eff < 100), JSON.stringify(imp));
  const prs = await p2.page.evaluate(() => Object.values(gPR()).map(p => Math.round(p.weight * 2.20462)));
  check('back ext import: no imported PR over 70 lb', prs.every(x => x <= 70), prs.join());
  await p2.ctx.close();
}

async function backExtRepair() {
  // Mr. Roni approved 2026-10-01: one-shot in-app repair of numbers STORED while back extensions added body weight
  // (before v1.10.55). Fixture = the 7 workouts from Dad's cloud backup (read-only, 2026-10-01 17:24Z) that decide
  // the result: the 3 saved "body only / + Added" ones, whole, and the earlier ones holding his prior records for
  // every lift in them. Compact: [exId, name, equip, bwMode, [[kg, reps, done]]].
  const W = (id, date, tv, pc, exs) => ({ id, name: 'Legs and Back', date, duration: '60:00', sets: 27, totalVolume: tv, prCount: pc,
    exercises: exs.map(([exId, name, equip, bwMode, sets]) => ({ exId, name, equip, tracking: 'weight_reps', ...(bwMode ? { bwMode } : {}),
      sets: sets.map(([weight, reps, d]) => ({ weight, reps, done: !!d })) })) });
  const LE = 'Leg_Extensions', LC = 'Seated_Leg_Curl', HX = 'Hyperextensions_Back_Extensions', LP = 'Leg_Press', CP = 'Calf_Press_On_The_Leg_Press_Machine',
    PO = 'Bent-Arm_Barbell_Pullover', HR = 'Leverage_High_Row', IR = 'Leverage_Iso_Row', LAT = 'Wide-Grip_Lat_Pulldown';
  const x3 = (w, r = [12, 12, 12]) => r.map(n => [w, n, 1]);
  const HXN = 'Hyperextensions (Back Extensions)';
  const dadHist = () => [
    W('w1781037016028', '2026-06-09T20:30:16.028Z', 21101, 2, [[LE, 'Leg Extensions', 'machine', 0, x3(36.287433)], [LC, 'Seated Leg Curl', 'machine', 0, x3(36.287433)],
      [HX, HXN, 'other', 0, x3(27.215575)], [PO, 'Bent-Arm Barbell Pullover', 'barbell', 0, x3(40.82)], [HR, 'Leverage High Row', 'machine', 0, x3(72.574866, [12, 10, 10])],
      [IR, 'Leverage Iso Row', 'machine', 0, x3(72.574866)]]),
    W('w1789155429897', '2026-09-11T19:37:09.897Z', 17799, 2, [[LE, 'Leg Extensions (machine)', 'machine', 0, x3(40.823362)], [LC, 'Seated Leg Curl (machine)', 'machine', 0, x3(40.823362)],
      [HX, HXN, 'other', 0, x3(27.215575)], [LP, 'Leg Press (machine)', 'machine', 0, x3(102.058405)], [PO, 'Bent-Arm Pullover (barbell)', 'barbell', 0, x3(54.431149)],
      [HR, 'Leverage High Row (machine)', 'machine', 0, [...x3(40.823362), [40.823362, 10, 0]]], [IR, 'Leverage Iso Row (machine)', 'machine', 0, x3(40.823362)],
      [LAT, 'Wide-Grip Lat Pulldown (cable)', 'cable', 0, x3(45.359291)]]),
    W('w1789414520547', '2026-09-14T19:35:20.547Z', 19922, 3, [[LE, 'Leg Extensions (machine)', 'machine', 0, x3(45.359291)], [LC, 'Seated Leg Curl (machine)', 'machine', 0, x3(45.359291)],
      [HX, HXN, 'other', 0, x3(31.751504)], [LP, 'Leg Press (machine)', 'machine', 0, x3(102.058405)], [PO, 'Bent-Arm Pullover (barbell)', 'barbell', 0, x3(63.503007, [12, 12, 9])],
      [HR, 'Leverage High Row (machine)', 'machine', 0, x3(63.503007)], [IR, 'Leverage Iso Row (machine)', 'machine', 0, x3(63.503007)]]),
    W('w1789668164285', '2026-09-17T18:02:44.285Z', 18842, 0, [[LE, 'Leg Extensions (machine)', 'machine', 0, x3(45.359291)], [LC, 'Seated Leg Curl (machine)', 'machine', 0, x3(45.359291)],
      [HX, HXN, 'other', 0, x3(31.751504)], [LP, 'Leg Press (machine)', 'machine', 0, x3(102.058405)], [CP, 'Calf Press On The Leg Press (machine)', 'machine', 0, x3(102.058405)],
      [PO, 'Bent-Arm Pullover (barbell)', 'barbell', 0, x3(63.503007, [12, 12, 7])], [HR, 'Leverage High Row (machine)', 'machine', 0, x3(72.574866, [8, 8, 8])],
      [IR, 'Leverage Iso Row (machine)', 'machine', 0, x3(72.574866, [8, 8, 8])], [LAT, 'Wide-Grip Lat Pulldown (cable)', 'cable', 0, x3(45.359291)]]),
    W('w1790104898582', '2026-09-22T19:21:38.582Z', 25805, 3, [[LE, 'Leg Extensions (machine)', 'machine', 0, x3(45.359291)], [LC, 'Seated Leg Curl (machine)', 'machine', 0, x3(45.359291)],
      [HX, HXN, 'body only', 'added', x3(31.751504)], [LP, 'Leg Press (machine)', 'machine', 0, x3(124.73805, [12, 12, 10])], [CP, 'Calf Press On The Leg Press (machine)', 'machine', 0, x3(124.73805)],
      [PO, 'Bent-Arm Pullover (barbell)', 'barbell', 0, x3(63.503007, [12, 12, 10])], [HR, 'Leverage High Row (machine)', 'machine', 0, x3(72.574866, [12, 12, 10])],
      [IR, 'Leverage Iso Row (machine)', 'machine', 0, x3(72.574866, [12, 12, 8])], [LAT, 'Wide-Grip Lat Pulldown (cable)', 'cable', 0, x3(45.359291)]]),
    W('w1790448706480', '2026-09-26T18:51:46.480Z', 25106, 3, [[LE, 'Leg Extensions (machine)', 'machine', 0, x3(47.627255)], [LC, 'Seated Leg Curl (machine)', 'machine', 0, x3(47.627255)],
      [HX, HXN, 'body only', 'added', x3(34.019468)], [LP, 'Leg Press (machine)', 'machine', 0, x3(124.73805, [12, 12, 10])], [CP, 'Calf Press On The Leg Press (machine)', 'machine', 0, x3(124.73805)],
      [PO, 'Bent-Arm Pullover (barbell)', 'barbell', 0, x3(49.89522)], [HR, 'Leverage High Row (machine)', 'machine', 0, x3(72.574866, [12, 10, 8])],
      [IR, 'Leverage Iso Row (machine)', 'machine', 0, x3(72.574866, [10, 10, 8])], [LAT, 'Wide-Grip Lat Pulldown (cable)', 'cable', 0, x3(45.359291)]]),
    W('w1790714236686', '2026-09-29T20:37:16.686Z', 26186, 1, [[LE, 'Leg Extensions (machine)', 'machine', 0, x3(47.627255)], [LC, 'Seated Leg Curl (machine)', 'machine', 0, x3(47.627255)],
      [HX, HXN, 'body only', 'added', x3(34.019468)], [LP, 'Leg Press (machine)', 'machine', 0, x3(124.73805, [12, 12, 10])], [CP, 'Calf Press On The Leg Press (machine)', 'machine', 0, x3(124.73805)],
      [PO, 'Bent-Arm Pullover (barbell)', 'barbell', 0, x3(49.89522)], [HR, 'Leverage High Row (machine)', 'machine', 0, x3(72.574866)],
      [IR, 'Leverage Iso Row (machine)', 'machine', 0, x3(72.574866)], [LAT, 'Wide-Grip Lat Pulldown (cable)', 'cable', 0, [[49.89522, 12, 1], [49.89522, 12, 1], [49.89522, 10, 1]]]]),
  ];
  const dadPrs = () => ({ [HX]: { date: '2026-09-26T21:55:54.517Z', reps: 12, weight: 147.41769556658292 },
    [LP]: { date: '2026-09-22T20:24:25.816Z', reps: 12, weight: 124.73805009480093 }, [CP]: { date: '2026-09-22T20:24:25.816Z', reps: 12, weight: 124.73805009480093 },
    Hack_Squat: { date: '2026-06-06T21:56:55.132Z', reps: 12, weight: 92.98654643430615 }, Calf_Press: { date: '2026-05-15T18:16:00.000Z', reps: 12, weight: 102.06 },
    [IR]: { date: '2026-06-09T21:42:33.565Z', reps: 12, weight: 72.57486550970236 }, Dip_Machine: { date: '2026-09-22T17:52:48.968Z', reps: 12, weight: 72.57486550970236 },
    [LE]: { date: '2026-09-26T21:55:54.517Z', reps: 12, weight: 47.62725549074217 }, [LC]: { date: '2026-09-26T21:55:54.517Z', reps: 12, weight: 47.62725549074217 },
    [LAT]: { date: '2026-09-29T21:41:32.313Z', reps: 12, weight: 49.895220037920375 }, [PO]: { date: '2026-09-14T20:30:12.201Z', reps: 12, weight: 63.50300732098956 } });
  const bwlog = [{ d: '2026-06-06', kg: 112.9446344494743 }, { d: '2026-08-03', kg: 112.9446344494743 }, { d: '2026-09-19', kg: 113.39822735890993 }, { d: '2026-10-01', kg: 111.58385572116738 }];
  const dadSeed = () => ({ hist: dadHist(), prs: dadPrs(), bw: 111.58385572116738, bwlog });
  const NOW = new Date('2026-10-01T18:00:00-06:00');
  const lb = kg => Math.round(kg * LB);
  const BAD = ['w1790104898582', 'w1790448706480', 'w1790714236686'];
  const state = page => page.evaluate(([HX, BAD]) => { const h = gH(), by = id => h.find(w => w.id === id);
    return { pr: gPR()[HX], tv: BAD.map(id => by(id).totalVolume), pc: BAD.map(id => by(id).prCount),
      ent: BAD.map(id => by(id).exercises.find(e => e.exId === HX)).map(e => ({ equip: e.equip, bwMode: e.bwMode, sets: e.sets })),
      cut: S.g('prRepair'), flag: localStorage.getItem(BACKEXT_REPAIR_FLAG), hist: localStorage.getItem('jk_hist'), prs: localStorage.getItem('jk_prs') }; }, [HX, BAD]);

  // 1. Dad's device opens the new build: the repair runs once, by itself, before anything syncs.
  const logs = [];
  const A = await phone({ seed: dadSeed(), now: NOW });
  const a = await state(A.page);
  check('repair (Dad): back-extension record is 75 lb x 12', lb(a.pr.weight) === 75 && a.pr.reps === 12, JSON.stringify(a.pr));
  check('repair (Dad): record keeps its 9/26 date and is stamped repaired', a.pr.date === '2026-09-26T21:55:54.517Z' && !!a.pr.repaired, JSON.stringify(a.pr));
  const drop = a.tv.map((t, i) => [25805, 25106, 26186][i] - t);
  check('repair (Dad): 9/22, 9/26, 9/29 totals each drop 9,000 lb (to 21,723 / 21,024 / 22,104 kg)', a.tv.join() === '21723,21024,22104' && drop.every(d => Math.abs(d * LB - 9000) <= 3), `${a.tv.join()} drop ${drop.map(d => Math.round(d * LB)).join()}`);
  check('repair (Dad): 9/22 PR count 3 -> 2; 9/26 stays 3; 9/29 stays 1', a.pc.join() === '2,3,1', a.pc.join());
  check('repair (Dad): entries tidied to equip "other", no bwMode', a.ent.every(e => e.equip === 'other' && e.bwMode === undefined), JSON.stringify(a.ent.map(e => [e.equip, e.bwMode])));
  const fx = dadHist().filter(w => BAD.includes(w.id)).map(w => JSON.stringify(w.exercises.find(e => e.exId === HX).sets));
  check('repair (Dad): typed weights/reps untouched', a.ent.every((e, i) => JSON.stringify(e.sets) === fx[i]), '');
  const other = await A.page.evaluate(([HX]) => gH().map(w => ({ ...w, exercises: w.exercises.filter(e => e.exId !== HX) })).map(w => JSON.stringify(w.exercises)), [HX]);
  const fxOther = dadHist().map(w => JSON.stringify(w.exercises.filter(e => e.exId !== HX)));
  check('repair (Dad): every other exercise is byte-identical', other.join('|') === fxOther.join('|'), '');
  const prOthers = await A.page.evaluate(HX => { const p = { ...gPR() }; delete p[HX]; return JSON.stringify(p); }, HX);
  const fxPrs = dadPrs(); delete fxPrs[HX];
  check('repair (Dad): every other PR record is unchanged', prOthers === JSON.stringify(fxPrs), '');
  const card = await A.page.evaluate(() => { const d = document.createElement('div'); d.innerHTML = cardLifetime().html; return d.textContent; });
  check('repair (Dad): Top PR becomes Leg Press / Calf Press on the leg press 275lb x 12', /(Leg Press|Calf Press)/i.test(card) && /275lb × 12/.test(card) && !/325|Hyperext/.test(card), card.slice(-90));
  // v1.10.57 raw-weight Top PR: Leg Press and Calf Press on the leg press tie at 275 x 12 on 9/22; the earlier set
  // (Leg Press comes first in that workout) takes it.
  const topD = await A.page.evaluate(() => topPRSet());
  check('Top PR (Dad, raw heaviest): Leg Press 275 lb x 12', topD && topD.exId === 'Leg_Press' && lb(topD.weight) === 275 && topD.reps === 12 && /Leg Press[^×]*275lb × 12/.test(card), JSON.stringify(topD) + ' ' + card.slice(-60));
  check('repair (Dad): repair marker recorded for the cloud merge', a.cut && a.cut[HX] && a.flag, JSON.stringify([a.cut, a.flag]));
  check('repair (Dad): replay agrees with the stored PR counts for the repaired workouts', await A.page.evaluate(BAD => { const m = prAudit().mismatches.map(x => x.id); return BAD.every(id => !m.includes(id)); }, BAD), '');
  check('repair (Dad): the repair queued a cloud sync', await A.page.evaluate(() => typeof isDirty === 'function' ? isDirty() : true), '');

  // 2. Idempotent / one-shot: a relaunch does nothing; running it by hand does nothing; dropping the flag and
  //    running again leaves the data byte-identical.
  A.page.on('console', m => logs.push(m.text()));
  await A.page.reload(); await A.page.waitForTimeout(300);
  const a2 = await state(A.page);
  check('repair: second launch changes nothing (flag holds)', a2.hist === a.hist && a2.prs === a.prs && a2.flag === a.flag, '');
  check('repair: second launch logs no repair', !logs.some(t => /\[repair\].*fixed/.test(t)), logs.join(' | '));
  const again = await A.page.evaluate(() => { const r1 = repairBackExtBW(); localStorage.removeItem(BACKEXT_REPAIR_FLAG); const r2 = repairBackExtBW();
    return { r1, n2: r2 && r2.workouts.length, hist: localStorage.getItem('jk_hist'), prs: localStorage.getItem('jk_prs') }; });
  check('repair: idempotent (flag blocks; without the flag it finds nothing left to fix)', again.r1 === null && again.n2 === 0 && again.hist === a.hist && again.prs === a.prs, JSON.stringify({ r1: again.r1, n2: again.n2 }));

  // 3. Cloud merge: the existing cloud copy (325, old totals) and a stale device can't bring 325 back.
  const cloudOld = { jk_hist: dadHist(), jk_prs: dadPrs(), jk_bw: 111.58385572116738, jk_bwlog: bwlog };
  const m = await A.page.evaluate(([cloud, HX, BAD]) => { const out = mergeBackup(cloud, collectBackup());
    return { pr: out.jk_prs[HX], tv: BAD.map(id => out.jk_hist.find(w => w.id === id).totalVolume), cut: out.jk_prRepair }; }, [cloudOld, HX, BAD]);
  check('merge: Dad\'s current cloud copy (325) + repaired device -> 75 lb is what gets written', lb(m.pr.weight) === 75 && m.tv.join() === '21723,21024,22104' && m.cut && m.cut[HX], JSON.stringify(m));
  // A stale device / watch with "best record wins" writes 325 back over the repaired cloud copy (marker kept, as
  // its {...cloud,...local} keeps keys it doesn't know). The repaired phone's next pull and push both drop it.
  const stale = await A.page.evaluate(([cloud, HX]) => { const fixed = mergeBackup(cloud, collectBackup());
    const staleWrite = { ...fixed, jk_prs: { ...fixed.jk_prs, [HX]: cloud.jk_prs[HX] }, jk_hist: cloud.jk_hist };
    const push = mergeBackup(staleWrite, collectBackup());
    // pull: same merge, written into this device's storage (cloudPullMerge's write step)
    const pulled = mergeBackup(staleWrite, collectBackup()); Object.keys(pulled).forEach(k => localStorage.setItem(k, JSON.stringify(pulled[k])));
    return { push: push.jk_prs[HX], local: gPR()[HX], staleIn: staleWrite.jk_prs[HX], swap: mergeBackup(collectBackup(), staleWrite).jk_prs[HX] }; }, [cloudOld, HX]);
  check('merge: a stale device writing 325 back can\'t resurrect it on push', lb(stale.push.weight) === 75 && lb(stale.staleIn.weight) === 325, JSON.stringify(stale));
  check('merge: ...nor on pull into the repaired phone', lb(stale.local.weight) === 75, JSON.stringify(stale.local));
  check('merge: ...nor with the sides swapped (stale copy as local)', lb(stale.swap.weight) === 75, JSON.stringify(stale.swap));
  // A REAL new record after the repair (80 x 12 tonight) still wins over the repaired 75, everywhere.
  const newer = await A.page.evaluate(([cloud, HX]) => { const p = gPR(); const rec = { weight: 80 / 2.20462, reps: 12, date: new Date(Date.now() + 1000).toISOString() };
    const staleWrite = { ...cloud, jk_prRepair: S.g('prRepair') };
    return { a: mergeBackup(staleWrite, { ...collectBackup(), jk_prs: { ...p, [HX]: rec } }).jk_prs[HX], b: mergeBackup({ ...staleWrite, jk_prs: { ...cloud.jk_prs, [HX]: rec } }, collectBackup()).jk_prs[HX] }; }, [cloudOld, HX]);
  check('merge: a genuine heavier PR logged after the repair still wins (either side)', lb(newer.a.weight) === 80 && lb(newer.b.weight) === 80, JSON.stringify(newer));
  check('repair (Dad): no page errors', A.errors.length === 0, A.errors.join(' | '));
  await A.ctx.close();

  // 4. A second device logging in AFTER the cloud got a stale 325 + old workouts back: the login restore clears the
  //    device flag, so its reload repairs that data, and the marker keeps the stale record out.
  const C = await phone({ seed: {}, now: NOW });
  await C.page.evaluate(([cloud, HX]) => { const cut = { [HX]: '2026-10-01T20:00:00.000Z' };
    applyBundle({ ...cloud, jk_prRepair: cut, jk_prof: { name: 'Dad', username: '@dad', code: '@dad' }, jk_settings: { wUnit: 'lb' } }, { wipe: true }); localStorage.setItem('jk_appVersion', APP_VERSION); }, [cloudOld, HX]);
  await C.page.reload(); await C.page.waitForTimeout(300);
  const c = await state(C.page);
  check('login restore: stale cloud data is repaired on the new device too', lb(c.pr.weight) === 75 && c.tv.join() === '21723,21024,22104' && c.pc.join() === '2,3,1', JSON.stringify({ pr: c.pr, tv: c.tv, pc: c.pc }));
  check('login restore: earliest repair time kept', c.cut[HX] === '2026-10-01T20:00:00.000Z', JSON.stringify(c.cut));
  // Restored with ALREADY-TIDIED workouts but a stale 325 record (a watch's best-wins write): enforced at launch.
  await C.page.evaluate(([cloud, HX]) => { const h = gH(), p = { ...gPR(), [HX]: cloud.jk_prs[HX] };
    applyBundle({ jk_hist: h, jk_prs: p, jk_prRepair: S.g('prRepair'), jk_prof: gProf(), jk_settings: { wUnit: 'lb' }, jk_bwlog: S.g('bwlog'), jk_bw: gBW() }, { wipe: true }); localStorage.setItem('jk_appVersion', APP_VERSION); }, [cloudOld, HX]);
  await C.page.reload(); await C.page.waitForTimeout(300);
  const c2 = await state(C.page);
  check('login restore: a stale 325 record over tidied workouts is replaced at launch', lb(c2.pr.weight) === 75 && !!c2.pr.repaired, JSON.stringify(c2.pr));
  check('login restore: no page errors', C.errors.length === 0, C.errors.join(' | '));
  await C.ctx.close();

  // 5. Unaffected users are untouched, byte for byte: Mr. Roni's Hevy "Back Extension (Weighted Hyperextension)"
  //    25 lb (unmatched), a back extension already logged right, and his 9/25 Dips "+ Added 230" (not approved here).
  const rHist = [
    { id: 'w1774645620000_3', name: 'Pull', date: '2025-03-28T03:07:00.000Z', duration: '53:00', sets: 3, totalVolume: 340, prCount: 1,
      exercises: [{ exId: 'imp_back_extension_weighted_hyperextension_', name: 'Back Extension (Weighted Hyperextension)', equip: 'other', tracking: 'weight_reps', sets: [{ weight: 11.34, reps: 12, done: true }] }] },
    wk('2026-09-20', [{ exId: HX, name: HXN, equip: 'other', tracking: 'weight_reps', sets: [{ weight: 25 / LB, reps: 12, done: true }] }], { pr: 1 }),
    wk('2026-09-25', [{ exId: 'Dips_-_Triceps_Version', name: 'Dips - Triceps Version', equip: 'body only', tracking: 'weight_reps', bwMode: 'added', sets: [{ weight: 230 / LB, reps: 12, done: true }] }], { pr: 1 }),
    wk('2026-09-27', [{ exId: HX, name: HXN, equip: 'body only', tracking: 'weight_reps', sets: [{ weight: 0, reps: 15, done: true }] }]),
  ];
  const rPrs = { Dips_: { weight: 208.2, reps: 12, date: '2026-09-25T18:00:00.000Z' }, [HX]: { weight: 25 / LB, reps: 12, date: '2026-09-20T18:00:00.000Z' } };
  const R = await phone({ seed: { hist: rHist, prs: rPrs, bw: 229 / LB }, now: NOW });
  const r = await R.page.evaluate(() => ({ hist: localStorage.getItem('jk_hist'), prs: localStorage.getItem('jk_prs'), cut: localStorage.getItem('jk_prRepair'), flag: localStorage.getItem(BACKEXT_REPAIR_FLAG) }));
  check('repair: unaffected user (Mr. Roni-shaped) history byte-identical', r.hist === JSON.stringify(rHist), '');
  check('repair: unaffected user PRs byte-identical, no repair marker, flag set', r.prs === JSON.stringify(rPrs) && r.cut === null && !!r.flag, JSON.stringify(r.cut));
  check('repair: unaffected user no page errors', R.errors.length === 0, R.errors.join(' | '));
  await R.ctx.close();
}

// ── 2026-10-02 data repairs (v1.10.59) ────────────────────────────────────────────────────────────────────────
// Fixtures: compact copies of real rows from the @dad and @jat cloud backups (read-only, 2026-10-01 17:24Z / 18:23Z),
// only the exercises that decide the result. [id, date, totalVolume, prCount, [[exId, name, equip, muscle, tracking,
// (bwMode,) [[kg, reps, done]]]]].
const DAD_W = [["w1778272980000_12", "2026-05-08T20:43:00.000Z", 7566, 6, [["Calf_Press_On_The_Leg_Press_Machine", "Leg Press (Machine)", "machine", "calves", "weight_reps", [[40.82, 12, 1], [40.82, 12, 1], [40.82, 12, 1]]], ["imp_rear_kick_machine_", "Rear Kick (Machine)", "", "lats", "weight_reps", [[20.41, 12, 1], [20.41, 12, 1], [20.41, 12, 1], [20.41, 12, 1], [20.41, 12, 1], [20.41, 12, 1]]]]], ["w1778868960000_8", "2026-05-15T18:16:00.000Z", 12411, 3, [["Calf_Press_On_The_Leg_Press_Machine", "Leg Press (Machine)", "machine", "calves", "weight_reps", [[102.06, 12, 1], [102.06, 12, 1], [102.06, 12, 1]]], ["imp_rear_kick_machine_", "Rear Kick (Machine)", "", "lats", "weight_reps", [[24.95, 12, 1], [24.95, 12, 1], [24.95, 12, 1], [24.95, 12, 1], [24.95, 12, 1], [24.95, 12, 1]]]]], ["w1779999720000_1", "2026-05-28T20:22:00.000Z", 10326, 4, [["Barbell_Bench_Press_-_Medium_Grip", "Bench Press (Smith Machine)", "barbell", "chest", "weight_reps", [[83.91, 3, 1], [70.31, 5, 1], [70.31, 5, 1]]], ["Dumbbell_Alternate_Bicep_Curl", "Bicep Curl (Machine)", "dumbbell", "biceps", "weight_reps", [[40.82, 12, 1], [40.82, 12, 1], [40.82, 12, 1]]], ["Dips_-_Chest_Version", "Chest Dip (Assisted)", "other", "chest", "weight_reps", [[54.43, 12, 1], [54.43, 10, 1], [54.43, 10, 1]]]]], ["w1780434180000_25", "2026-06-02T21:03:00.000Z", 10269, 2, [["Dumbbell_Alternate_Bicep_Curl", "Bicep Curl (Machine)", "dumbbell", "biceps", "weight_reps", [[40.82, 12, 1], [40.82, 12, 1]]], ["imp_chest_dip_assisted_", "Chest Dip (Assisted)", "", "chest", "weight_reps", [[54.43, 12, 1], [54.43, 12, 1], [54.43, 10, 1]]]]], ["w1780434222168", "2026-06-02T21:03:42.168Z", 10813, 7, [["Machine_Bicep_Curl", "Machine Bicep Curl", "machine", "biceps", "weight_reps", [[40.823362, 12, 1], [40.823362, 12, 1], [40.823362, 12, 1]]]]], ["w1780517880000_24", "2026-06-03T20:18:00.000Z", 17418, 3, [["cex1780461701088", "Rear Kick (Machine)", "machine", "Glutes", "weight_reps", [[36.29, 12, 1], [36.29, 12, 1], [36.29, 12, 1], [36.29, 12, 1], [36.29, 12, 1], [36.29, 12, 1]]]]], ["w1782757380000_13", "2026-06-29T18:23:00.000Z", 11376, 2, [["Dumbbell_Alternate_Bicep_Curl", "Bicep Curl (Machine)", "dumbbell", "biceps", "weight_reps", [[40.82, 12, 1], [40.82, 12, 1], [45.36, 10, 1]]], ["imp_chest_dip_assisted_", "Chest Dip (Assisted)", "", "chest", "weight_reps", [[40.82, 12, 1], [40.82, 10, 1], [40.82, 8, 1]]], ["Barbell_Bench_Press_-_Medium_Grip", "Bench Press (Dumbbell)", "barbell", "chest", "weight_reps", [[6.8, 50, 1], [6.8, 50, 1]]]]], ["w1786561794613", "2026-08-12T19:09:54.613Z", 7729, 1, [["Leg_Press", "Leg Press (machine)", "machine", "quadriceps", "weight_reps", [[45.359291, 12, 1], [63.503007, 12, 1], [77.110795, 12, 1]]], ["Calf_Press_On_The_Leg_Press_Machine", "Calf Press On The Leg Press (machine)", "machine", "calves", "weight_reps", [[45.359291, 12, 1], [63.503007, 12, 1], [77.110795, 12, 1]]]]], ["w1787662573674", "2026-08-25T12:56:13.674Z", 7641, 0, [["Barbell_Bench_Press_-_Medium_Grip", "Bench Press (barbell, med grip)", "barbell", "chest", "weight_reps", [[61.235043, 12, 1], [61.235043, 8, 1], [61.235043, 7, 1]]], ["Dumbbell_Alternate_Bicep_Curl", "Alternate Bicep Curl (dumbbell)", "dumbbell", "biceps", "weight_reps", [[27.215575, 12, 1], [27.215575, 12, 1], [27.215575, 12, 1]]], ["Dumbbell_Bench_Press", "Bench Press (dumbbell)", "dumbbell", "chest", "weight_reps", [[9.071858, 50, 1], [9.071858, 50, 1]]]]], ["w1790104898582", "2026-09-22T19:21:38.582Z", 25805, 3, [["Leg_Press", "Leg Press (machine)", "machine", "quadriceps", "weight_reps", [[124.73805, 12, 1], [124.73805, 12, 1], [124.73805, 10, 1]]], ["Calf_Press_On_The_Leg_Press_Machine", "Calf Press On The Leg Press (machine)", "machine", "calves", "weight_reps", [[124.73805, 12, 1], [124.73805, 12, 1], [124.73805, 12, 1]]]]]] ;
const DAD_CEX = [{"_c": true, "id": "cex1780461701088", "name": "Rear Kick", "equip": "machine", "notes": "", "assist": false, "images": [], "muscle": "Glutes", "category": "strength", "tracking": "weight_reps"}] ;
const DAD_BW = 111.58385572116738 ;
const JAT_W = [["w1781997821819", "2026-06-20T23:23:41.819Z", 4526, 4, [["Dumbbell_Incline_Shoulder_Raise", "Incline Shoulder Raise (dumbbell)", "dumbbell", "shoulders", "weight_reps", [[31.751504, 16, 1], [36.287433, 12, 1], [36.287433, 12, 1], [36.287433, 10, 1]]], ["Cable_Crossover", "Crossover (cable)", "cable", "chest", "weight_reps", [[14.74177, 12, 1], [14.74177, 10, 1], [14.74177, 10, 1], [14.74177, 10, 1]]], ["Triceps_Pushdown", "Triceps Pushdown (cable)", "cable", "triceps", "weight_reps", [[29.483539, 12, 1], [31.751504, 10, 1], [31.751504, 8, 1], [31.751504, 8, 1]]], ["Dips_-_Chest_Version", "Dips (chest version)", "other", "chest", "weight_reps", [[0.453593, 12, 1], [0.453593, 8, 1], [0.453593, 7, 1], [0.453593, 6, 1]]], ["EZ-Bar_Skullcrusher", "EZ-Bar Skullcrusher (ez-bar)", "e-z curl bar", "triceps", "weight_reps", [[22.679645, 12, 1], [31.751504, 8, 1], [31.751504, 8, 1], [31.751504, 6, 1]]]]], ["w1788816921576", "2026-09-07T21:35:21.577Z", 12197, 0, [["Pushups", "Pushups (bodyweight)", "body only", "chest", "weight_reps", [[103.872776, 53, 1], [103.872776, 20, 1], [103.872776, 15, 1], [103.872776, 10, 1], [103.872776, 2, 1]]], ["Incline_Dumbbell_Press", "Incline Press (dumbbell)", "dumbbell", "chest", "weight_reps", [[29.483539, 5, 1], [29.483539, 6, 1], [24.94761, 9, 1], [24.94761, 7, 1]]], ["Single-Arm_Cable_Crossover", "Single-Arm Crossover (cable)", "cable", "chest", "weight_reps", [[12.247009, 12, 1], [14.968566, 12, 1], [14.968566, 10, 1], [14.968566, 7, 1]]], ["Cable_One_Arm_Tricep_Extension", "One Arm Tricep Extension (cable)", "cable", "triceps", "weight_reps", [[27.215575, 8, 1], [27.215575, 7, 1], [27.215575, 6, 1], [27.215575, 4, 1]]], ["Dips_-_Chest_Version", "Dips (chest version)", "other", "chest", "weight_reps", [[0.453593, 5, 1], [0.453593, 5, 1], [0.453593, 3, 1]]]]], ["w1790301227388", "2026-09-25T01:53:47.388Z", 12269, 3, [["Barbell_Bench_Press_-_Medium_Grip", "Bench Press (barbell, med grip)", "barbell", "chest", "weight_reps", [[61.235043, 10, 1], [102.058405, 12, 1], [111.130263, 5, 1], [102.058405, 6, 1]]], ["Triceps_Pushdown", "Triceps Pushdown (cable)", "cable", "triceps", "weight_reps", [[31.751504, 14, 1], [31.751504, 12, 1], [31.751504, 12, 1], [31.751504, 10, 1]]], ["Cable_Crossover", "Crossover (cable)", "cable", "chest", "weight_reps", [[14.74177, 20, 1], [14.74177, 15, 1], [14.74177, 12, 1], [14.74177, 12, 1]]], ["Dips_-_Chest_Version", "Dips (chest version)", "body only", "chest", "weight_reps", "added", [[104.326369, 12, 1], [104.326369, 7, 1], [104.326369, 8, 1], [104.326369, 6, 1]]]]]] ;
const JAT_PRS = {"Cable_Crossover": {"date": "2026-09-25T02:36:27.077Z", "reps": 20, "weight": 14.741769556658292}, "Triceps_Pushdown": {"date": "2026-09-25T02:36:27.077Z", "reps": 14, "weight": 31.75150366049478}, "Dips_-_Chest_Version": {"date": "2026-09-25T02:36:27.077Z", "reps": 12, "weight": 208.19914543095865}, "Barbell_Bench_Press_-_Medium_Grip": {"date": "2024-06-20T02:04:00.000Z", "reps": 2, "weight": 138.35}} ;
const JAT_BW = 105.23355498906842 ; const JAT_BWLOG = [{"d": "2026-06-19", "kg": 103.8727762607615}, {"d": "2026-09-24", "kg": 103.8727762607615}, {"d": "2026-09-29", "kg": 105.23355498906842}] ;
const fx = ([id, date, tv, pc, exs]) => ({ id, name: 'W', date, duration: '60:00', sets: exs.reduce((a, e) => a + e[e.length - 1].length, 0), totalVolume: tv, prCount: pc,
  exercises: exs.map(a => { const [exId, name, equip, muscle, tracking, ...rest] = a; const sets = rest.pop(), bwMode = rest[0];
    return { exId, name, equip, muscle, tracking, ...(bwMode ? { bwMode } : {}), sets: sets.map(([weight, reps, d]) => ({ weight, reps, done: !!d })) }; }) });
const prof = code => ({ name: code.slice(1), username: code, code });

async function dipRepair() {
  // Mr. Roni approved 2026-10-02: his 9/24-evening chest dips were saved "+ Added 230" (his body weight) on all four
  // sets -> 459 lb x 12 record. The one-shot sets that added weight to 0 on HIS account only.
  const WID = 'w1790301227388', DIP = 'Dips_-_Chest_Version', lb = kg => Math.round(kg * LB);
  const hist = JAT_W.map(fx), seed = { hist, prs: JAT_PRS, bw: JAT_BW, bwlog: JAT_BWLOG, prof: prof('@jat') };
  const P = await phone({ seed });
  const st = page => page.evaluate(([WID, DIP]) => { const w = gH().find(w => w.id === WID);
    return { w, pr: gPR()[DIP], cut: S.g('prRepair'), flag: localStorage.getItem(DIP_REPAIR_FLAG), hist: localStorage.getItem('jk_hist'), prs: localStorage.getItem('jk_prs'), bw: gBW() }; }, [WID, DIP]);
  const a = await st(P.page), dip = a.w.exercises[3], orig = hist.find(w => w.id === WID);
  check('dip: all four "+ Added 230" sets now 0 added, reps kept', dip.sets.every(s => s.weight === 0) && dip.sets.map(s => s.reps).join() === '12,7,8,6', JSON.stringify(dip.sets));
  check('dip: entry keeps body only / + Added (only the number changed)', dip.equip === 'body only' && dip.bwMode === 'added' && dip.exId === DIP);
  check('dip: other exercises in that workout untouched', JSON.stringify(a.w.exercises.slice(0, 3)) === JSON.stringify(orig.exercises.slice(0, 3)));
  check('dip: totalVolume loses 230 lb x 33 reps (27,048 -> 19,458 lb)', a.w.totalVolume === Math.round(orig.totalVolume - 104.326369 * 33) && lb(a.w.totalVolume) === 19458, `${lb(orig.totalVolume)} -> ${lb(a.w.totalVolume)}`);
  check('dip: prCount unchanged (the dip was a PR before and still is)', a.w.prCount === 3, String(a.w.prCount));
  check('dip: 459 x 12 record replaced by body weight x 12, stamped repaired', lb(a.pr.weight) === lb(a.bw) && a.pr.reps === 12 && !!a.pr.repaired && !!a.cut[DIP], JSON.stringify(a.pr));
  check('dip: other PR records untouched', ['Barbell_Bench_Press_-_Medium_Grip', 'Triceps_Pushdown', 'Cable_Crossover'].every(k => JSON.stringify(JSON.parse(a.prs)[k]) === JSON.stringify(JAT_PRS[k])));
  check('dip: older dip workouts untouched', JSON.stringify(JSON.parse(a.hist).filter(w => w.id !== WID)) === JSON.stringify(hist.filter(w => w.id !== WID)));
  // Once: the reload does nothing; even with the flag gone a second run finds nothing to fix.
  await P.page.reload(); await P.page.waitForTimeout(300);
  const b = await st(P.page);
  check('dip: second launch changes nothing', b.hist === a.hist && b.prs === a.prs);
  await P.page.evaluate(() => localStorage.removeItem(DIP_REPAIR_FLAG)); await P.page.reload(); await P.page.waitForTimeout(300);
  const c = await st(P.page);
  check('dip: re-run without the flag is a no-op (idempotent)', c.hist === a.hist && c.prs === a.prs && !!c.flag);
  // Merge: the cloud's stale copy (230 lb sets, 459 record) can't come back.
  const m = await P.page.evaluate(([cloud, WID, DIP]) => { const out = mergeBackup(cloud, collectBackup()); return { w: out.jk_hist.find(w => w.id === WID), pr: out.jk_prs[DIP] }; },
    [{ jk_hist: hist, jk_prs: JAT_PRS }, WID, DIP]);
  check('dip: merge with the old cloud copy keeps the fixed sets and record', m.w.exercises[3].sets.every(s => s.weight === 0) && lb(m.pr.weight) === lb(a.bw), JSON.stringify(m.pr));
  // Login restore of the old cloud copy: the flag is cleared and the next launch fixes it again.
  await P.page.evaluate(([cloud]) => { applyBundle(cloud, { wipe: true }); localStorage.setItem('jk_appVersion', APP_VERSION); },
    [{ jk_hist: hist, jk_prs: JAT_PRS, jk_prof: prof('@jat'), jk_settings: { wUnit: 'lb' }, jk_bw: JAT_BW, jk_bwlog: JAT_BWLOG }]);
  await P.page.reload(); await P.page.waitForTimeout(300);
  const d = await st(P.page);
  check('dip: login restore of the old copy is fixed again on the next launch', d.w.exercises[3].sets.every(s => s.weight === 0) && lb(d.pr.weight) === lb(d.bw) && d.w.totalVolume === a.w.totalVolume);
  check('dip: no page errors', P.errors.length === 0, P.errors.join(' | '));
  await P.ctx.close();
  // Not his account: same workout id and data, byte for byte untouched, no flag.
  for (const code of ['@dad', '@tester']) {
    const O = await phone({ seed: { ...seed, prof: prof(code) } });
    const o = await st(O.page);
    check(`dip: account ${code} untouched (only @jat is fixed)`, o.hist === JSON.stringify(hist) && o.prs === JSON.stringify(JAT_PRS) && !o.flag && o.cut === null);
    await O.ctx.close();
  }
}

async function hevyRelabel() {
  // Mr. Roni approved 2026-10-02 for Dad: re-run the current matcher on the stored Hevy name of every imported entry
  // and move it to that exercise; weights untouched, PRs recomputed. Enabled for @dad only (allow-list).
  const lb = kg => Math.round(kg * LB);
  const hist = DAD_W.map(fx);
  const seed = { hist, prs: {}, cex: DAD_CEX, bw: DAD_BW, prof: prof('@dad') };
  // prCount/jk_prs as the app had them: the replay of this fixture (a fresh @tester page, which never relabels).
  const T = await phone({ seed: { ...seed, prof: prof('@tester') } });
  await T.page.waitForFunction(() => dbLoaded);
  const base = await T.page.evaluate(() => { const rp = prReplay(), prs = {};
    const h = gH().map(w => ({ ...w, prCount: (rp.get(w.id) || NO_PRS).n }));
    rp.forEach(r => r.list.forEach(p => { prs[p.exId] = { weight: p.weight, reps: p.reps, date: '2026-09-30T12:00:00.000Z' }; }));
    return { h, prs, tester: { hist: localStorage.getItem('jk_hist'), flag: localStorage.getItem(RELABEL_FLAG) } }; });
  check('relabel: other account (@tester) untouched, not flagged', base.tester.hist === JSON.stringify(hist) && !base.tester.flag);
  await T.ctx.close();
  seed.hist = base.h; seed.prs = base.prs;
  const oldRp = new Map();   // per workout: PRs on the moved exercises under the OLD labels
  const D = await phone({ seed });
  await D.page.waitForFunction(() => localStorage.getItem(RELABEL_FLAG), null, { timeout: 10000 });
  const st = page => page.evaluate(() => ({ h: gH(), prs: gPR(), cut: S.g('prRepair'), flag: localStorage.getItem(RELABEL_FLAG), raw: localStorage.getItem('jk_hist'), rawPrs: localStorage.getItem('jk_prs'),
    rp: [...prReplay()].map(([id, r]) => [id, r.n]) }));
  const a = await st(D.page);
  const ent = (h, wid, name) => h.find(w => w.id === wid).exercises.find(e => e.name === name);
  const want = [['w1778272980000_12', 'Leg Press (Machine)', 'Leg_Press'], ['w1778868960000_8', 'Leg Press (Machine)', 'Leg_Press'],
    ['w1779999720000_1', 'Bench Press (Smith Machine)', 'Machine_Bench_Press'], ['w1779999720000_1', 'Bicep Curl (Machine)', 'Machine_Bicep_Curl'],
    ['w1782757380000_13', 'Bench Press (Dumbbell)', 'Dumbbell_Bench_Press'], ['w1782757380000_13', 'Bicep Curl (Machine)', 'Machine_Bicep_Curl'],
    ['w1778272980000_12', 'Rear Kick (Machine)', 'cex1780461701088']];
  want.forEach(([wid, name, to]) => { const e = ent(a.h, wid, name);
    check(`relabel: ${name} (${wid.slice(-5)}) -> ${to}`, e.exId === to && e.muscle && e.equip !== undefined, JSON.stringify({ exId: e.exId, muscle: e.muscle, equip: e.equip })); });
  check('relabel: Leg Press now reads quadriceps / machine', ent(a.h, 'w1778868960000_8', 'Leg Press (Machine)').muscle === 'quadriceps' && ent(a.h, 'w1778868960000_8', 'Leg Press (Machine)').equip === 'machine');
  check('relabel: assisted Hevy dips NOT moved onto body-weight Dips (assist weight would read as load)',
    ent(a.h, 'w1780434180000_25', 'Chest Dip (Assisted)').exId === 'imp_chest_dip_assisted_' && ent(a.h, 'w1779999720000_1', 'Chest Dip (Assisted)').exId === 'Dips_-_Chest_Version');
  check('relabel: app-logged workouts untouched', ['w1780434222168', 'w1786561794613', 'w1787662573674', 'w1790104898582'].every(id =>
    JSON.stringify(a.h.find(w => w.id === id).exercises) === JSON.stringify(base.h.find(w => w.id === id).exercises)));
  check('relabel: Hevy name, sets, weights, reps, totalVolume unchanged everywhere', a.h.every((w, i) => w.totalVolume === base.h[i].totalVolume &&
    w.exercises.every((e, ei) => e.name === base.h[i].exercises[ei].name && JSON.stringify(e.sets) === JSON.stringify(base.h[i].exercises[ei].sets))));
  check('relabel: entry already under his own Rear Kick left alone', ent(a.h, 'w1780517880000_24', 'Rear Kick (Machine)').exId === 'cex1780461701088');
  check('relabel: every workout prCount matches the replay of the relabelled history', a.h.every(w => w.prCount === (a.rp.find(([id]) => id === w.id) || [0, 0])[1]),
    JSON.stringify(a.h.map(w => [w.id.slice(-5), w.prCount, (a.rp.find(([id]) => id === w.id) || [])[1]])));
  check('relabel: some prCounts really moved', a.h.some((w, i) => w.prCount !== base.h[i].prCount));
  const P = a.prs, r = k => P[k] && `${lb(P[k].weight)}x${P[k].reps}`;
  check('relabel: barbell bench record drops to his real barbell 135 (Smith 185 x 3 moved out)', lb(P['Barbell_Bench_Press_-_Medium_Grip'].weight) === 135, r('Barbell_Bench_Press_-_Medium_Grip'));
  check('relabel: Smith 185 x 3 now the machine bench record', r('Machine_Bench_Press') === '185x3', r('Machine_Bench_Press'));
  check('relabel: machine curl record now 100 x 10 (was filed as dumbbell curl; his app-logged best 90 x 12)', r('Machine_Bicep_Curl') === '100x10', r('Machine_Bicep_Curl'));
  check('relabel: dumbbell curl record now his real dumbbell sets only', lb(P['Dumbbell_Alternate_Bicep_Curl'].weight) === 60, r('Dumbbell_Alternate_Bicep_Curl'));
  check('relabel: Leg Press record 275 x 12, calf press keeps its own 275 x 12 sets', r('Leg_Press') === '275x12' && r('Calf_Press_On_The_Leg_Press_Machine') === '275x12');
  check('relabel: emptied old id loses its record (imp Rear Kick)', !P.imp_rear_kick_machine_);
  check('relabel: rebuilt records stamped repaired and marked for merge', ['Leg_Press', 'Machine_Bench_Press', 'Barbell_Bench_Press_-_Medium_Grip'].every(k => P[k].repaired && a.cut[k]));
  check('relabel: records of untouched lifts unchanged (dips)', JSON.stringify(P['Dips_-_Chest_Version']) === JSON.stringify(base.prs['Dips_-_Chest_Version']) && !a.cut['Dips_-_Chest_Version']);
  // Idempotent: second launch, and a re-run with the flag cleared, change nothing.
  await D.page.reload(); await D.page.waitForTimeout(600);
  const b = await st(D.page);
  check('relabel: second launch changes nothing', b.raw === a.raw && b.rawPrs === a.rawPrs);
  const re = await D.page.evaluate(() => { localStorage.removeItem(RELABEL_FLAG); const before = localStorage.getItem('jk_hist'); const l = relabelHevyImports(); return { same: before === localStorage.getItem('jk_hist'), moves: l && l.moves }; });
  check('relabel: re-run finds nothing to move (idempotent)', re.same && re.moves === 0, JSON.stringify(re));
  // Merge can't undo it: the old cloud copy (old labels, Smith 185 under barbell bench) against this device.
  const cloudOld = { jk_hist: base.h, jk_prs: base.prs, jk_cex: DAD_CEX };
  const m = await D.page.evaluate(([cloud]) => { const out = mergeBackup(cloud, collectBackup());
    return { lp: out.jk_hist.find(w => w.id === 'w1778868960000_8').exercises[0].exId, bench: out.jk_prs['Barbell_Bench_Press_-_Medium_Grip'], cut: out.jk_prRepair }; }, [cloudOld]);
  check('relabel: merge with the old cloud copy keeps the new labels and the 135 bench record', m.lp === 'Leg_Press' && lb(m.bench.weight) === 135 && !!m.cut.Leg_Press, JSON.stringify(m.bench));
  // A stale device's backup on top of the relabelled cloud: its old 185 record loses to the repair marker.
  const m2 = await D.page.evaluate(([old]) => { const out = mergeBackup(collectBackup(), old); return out.jk_prs['Barbell_Bench_Press_-_Medium_Grip']; }, [cloudOld]);
  check('relabel: a stale device cannot push the old 185 bench record back', lb(m2.weight) === 135, JSON.stringify(m2));
  // Login restore of the old copy: flag cleared, relabelled again on the next launch.
  await D.page.evaluate(([cloud, bw]) => { applyBundle({ ...cloud, jk_prof: { name: 'dad', username: '@dad', code: '@dad' }, jk_settings: { wUnit: 'lb' }, jk_bw: bw }, { wipe: true });
    localStorage.setItem('jk_appVersion', APP_VERSION); }, [cloudOld, DAD_BW]);
  check('relabel: login restore clears the device flag', !(await D.page.evaluate(() => localStorage.getItem(RELABEL_FLAG))));
  await D.page.reload(); await D.page.waitForFunction(() => localStorage.getItem(RELABEL_FLAG), null, { timeout: 10000 });
  const c = await st(D.page);
  check('relabel: restored old copy is relabelled again', ent(c.h, 'w1778868960000_8', 'Leg Press (Machine)').exId === 'Leg_Press' && c.prs.Leg_Press.repaired && lb(c.prs['Barbell_Bench_Press_-_Medium_Grip'].weight) === 135);
  check('relabel: no page errors', D.errors.length === 0, D.errors.join(' | '));
  await D.ctx.close();
  // An account NOT on the allow-list (e.g. a friend who imported the same way): nothing moves, dry run still sees it.
  const N = await phone({ seed: { ...seed, prof: prof('@newfriend') } });
  await N.page.waitForFunction(() => dbLoaded); await N.page.waitForTimeout(600);
  const n = await N.page.evaluate(() => ({ raw: localStorage.getItem('jk_hist'), prs: localStorage.getItem('jk_prs'), flag: localStorage.getItem(RELABEL_FLAG), plan: hevyRelabelPlan() }));
  check('relabel: an unlisted account -> history and records untouched, no flag', n.raw === JSON.stringify(base.h) && n.prs === JSON.stringify(base.prs) && !n.flag);
  check('relabel: dry run on an unlisted account still lists the moves (9) and the skipped assisted dips (2)', n.plan.moves.length === 9 && n.plan.skips.length === 2 && n.plan.skips.every(s => s.why === 'bodyweight'),
    JSON.stringify({ m: n.plan.moves.length, s: n.plan.skips.map(s => s.why) }));
  check('relabel: unlisted account, no page errors', N.errors.length === 0, N.errors.join(' | '));
  await N.ctx.close();
  // @jat extended to the allow-list (Mr. Roni, 2026-10-02: his own curl/leg-press mismatches confirmed) -- same
  // fixture content, his own profile: it now relabels exactly like @dad's run above (shared mechanism, only the
  // allow-list gate differs per account), not just a dry run.
  const J = await phone({ seed: { ...seed, prof: prof('@jat') } });
  await J.page.waitForFunction(() => localStorage.getItem(RELABEL_FLAG), null, { timeout: 10000 });
  const j = await st(J.page);
  check('relabel: @jat now on the allow-list -> Leg Press moved off Calf Press', ent(j.h, 'w1778868960000_8', 'Leg Press (Machine)').exId === 'Leg_Press');
  check('relabel: @jat Bicep Curl (Machine) moved off the dumbbell curl id', ent(j.h, 'w1782757380000_13', 'Bicep Curl (Machine)').exId === 'Machine_Bicep_Curl');
  check('relabel: @jat prCounts match the replay of his relabelled history', j.h.every(w => w.prCount === (j.rp.find(([id]) => id === w.id) || [0, 0])[1]));
  check('relabel: @jat records stamped repaired and marked for merge', !!j.cut['Leg_Press'] && !!(j.prs['Leg_Press'] && j.prs['Leg_Press'].repaired), JSON.stringify(j.prs['Leg_Press']));
  check('relabel: @jat no page errors', J.errors.length === 0, J.errors.join(' | '));
  await J.ctx.close();
}

async function popupScrollLock() {
  // Mr. Roni 2026-10-01: "when on the recap page you are able to scroll the background page. That shouldn't be
  // allowed on any popup screen". Every popup pins the page; wheel and touch over it can't move the page; closing
  // puts you back where you were; nested popups keep the lock until the last one closes; long popups still scroll.
  const hist = days('2026-08-01', 40).map(d => wk(d, [ex('Barbell Bench Press', [[185, 5]])]));
  const { page, ctx, errors } = await phone({ seed: { hist, bw: 180 / LB }, now: SEP15 });
  await page.evaluate(() => sp('metrics')); await page.waitForTimeout(300);
  const Y = 600;
  const pageTop = () => page.evaluate(() => document.querySelector('.page.active').getBoundingClientRect().top);
  // The scroller is #jkRoot in the home-screen app and the rotated frame (2026-10-12), and the
  // document itself in a browser tab (jk-doc, 2026-10-22) -- which is what this test page is.
  const jScrollTo = y => page.evaluate(y => (document.documentElement.matches('.jk-doc:not([data-rot])') ? document.scrollingElement : document.getElementById('jkRoot')).scrollTo(0, y), y);
  const jScrollY = () => page.evaluate(() => (document.documentElement.matches('.jk-doc:not([data-rot])') ? document.scrollingElement : document.getElementById('jkRoot')).scrollTop);
  const OPEN = {
    recap: () => openRecap(2026, 7), badge: () => badgeInfo(computeBadges()[0].name), achievements: () => openAch(),
    profile: () => om('profModal'), friendProfile: () => om('fpModal'), workoutDetail: () => om('wdModal'), lightbox: () => om('avLightbox'),
    confirm: () => { showConfirm('Delete it?'); }, exInfo: () => om('exInfoModal'), cardOrder: () => om('cardOrderModal'),
  };
  const CLOSE = { recap: 'closeRecap()', badge: 'closeBadgeFull()', achievements: 'closeAch()', profile: "cm('profModal')", friendProfile: "cm('fpModal')",
    workoutDetail: "cm('wdModal')", lightbox: "cm('avLightbox')", confirm: "document.getElementById('cfCancel')?document.getElementById('cfCancel').click():cm('confirmModal')", exInfo: "cm('exInfoModal')", cardOrder: "cm('cardOrderModal')" };
  for (const [name, open] of Object.entries(OPEN)) {
    await jScrollTo(Y); await page.waitForTimeout(50);
    const y0 = await jScrollY(), t0 = await pageTop();
    await page.evaluate(`(${open.toString()})()`); await page.waitForTimeout(150);
    const yOpen = await jScrollY();
    await page.mouse.move(195, 420); await page.mouse.wheel(0, 900); await page.waitForTimeout(150);
    const c = await ctx.newCDPSession(page);
    await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 195, y: 600 }] });
    for (let k = 1; k <= 8; k++) await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 195, y: 600 - k * 50 }] });
    await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await c.detach();
    await page.waitForTimeout(250);
    const yAfter = await jScrollY(), t1 = await pageTop();
    check(`scroll lock: ${name}: wheel + swipe over the popup leave the scroll position unchanged`, yAfter === yOpen, `${yOpen} -> ${yAfter}`);
    check(`scroll lock: ${name}: the page behind doesn't move`, Math.abs(t1 - t0) < 1, `${t0} -> ${t1}`);
    await page.evaluate(CLOSE[name]); await page.waitForTimeout(150);
    const yClosed = await jScrollY();
    check(`scroll lock: ${name}: closing puts the page back where it was`, yClosed === y0 && y0 > 0, `${y0} -> ${yClosed}`);
  }
  // Nested: a confirm over the profile popup; closing the confirm keeps the lock until the profile closes too.
  await jScrollTo(Y);
  await page.evaluate(() => { om('profModal'); showConfirm('Sure?'); }); await page.waitForTimeout(100);
  await page.evaluate(() => { const b = document.getElementById('cfCancel'); b ? b.click() : cm('confirmModal'); }); await page.waitForTimeout(100);
  const mid = await page.evaluate(() => ({ locked: document.documentElement.classList.contains('popup-lock'), open: !!document.querySelector('#profModal.open') }));
  check('scroll lock: nested: closing the confirm keeps the page pinned while the profile is open', mid.locked && mid.open, JSON.stringify(mid));
  await page.evaluate(() => cm('profModal')); await page.waitForTimeout(100);
  const end = { locked: await page.evaluate(() => document.documentElement.classList.contains('popup-lock')), y: await jScrollY() };
  check('scroll lock: nested: closing the last popup releases it and restores the spot', !end.locked && end.y === Y, JSON.stringify(end));
  // Backdrop tap closes and releases too.
  await page.evaluate(() => om('profModal')); await page.waitForTimeout(100);
  await page.mouse.click(195, 30); await page.waitForTimeout(150);
  const bd = { open: await page.evaluate(() => !!document.querySelector('.mo.open')), locked: await page.evaluate(() => document.documentElement.classList.contains('popup-lock')), y: await jScrollY() };
  check('scroll lock: backdrop tap closes and unpins', !bd.open && !bd.locked && bd.y === Y, JSON.stringify(bd));
  // A long popup still scrolls its own content.
  await page.evaluate(() => openAch()); await page.waitForTimeout(150);
  const s0 = await page.evaluate(() => document.getElementById('achFull').scrollTop);
  await page.mouse.move(195, 500); await page.mouse.wheel(0, 600); await page.waitForTimeout(250);
  const s1 = await page.evaluate(() => ({ st: document.getElementById('achFull').scrollTop, max: document.getElementById('achFull').scrollHeight - document.getElementById('achFull').clientHeight }));
  check('scroll lock: Achievements page still scrolls its own list', s1.max > 0 && s1.st > s0, JSON.stringify({ s0, ...s1 }));
  await page.evaluate(() => closeAch());
  check('scroll lock: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}
async function navPinned() {
  // Mr. Roni 2026-10-02 (photo, Friends tab): "The bottom tab bar is moving while I scroll." The v1.10.55 popup lock
  // made body position:fixed at -scrollY and scrollTo(Y) on close; on iOS the fixed nav kept its scroll-0 spot in the
  // document and rode up the screen with the list. The nav's bottom must stay at the viewport bottom through scrolling,
  // around every popup, and through the landscape lock and back; the page itself must never be moved by a popup.
  const fr = n => ({ id: '@f' + n, code: '@f' + n, name: 'Friend ' + n, username: '@f' + n, totalVolume: 100000, workouts: 50, prs: 5, streak: 1, consistency: 10, badges: 1, days: [], wd: [], recent: [] });
  const friends = Array.from({ length: 14 }, (_, i) => fr(i));
  const hist = days('2026-08-01', 40).map(d => wk(d, [ex('Barbell Bench Press', [[185, 5]])]));
  const { page, ctx, errors } = await phone({ seed: { hist, friends, closeBuddies: friends.slice(0, 4).map(f => f.code), bw: 180 / LB }, now: SEP15 });
  await page.evaluate(() => { window.__wo = 0; Object.defineProperty(window, 'orientation', { get: () => window.__wo, configurable: true }); });
  await page.evaluate(() => sp('leaderboard')); await page.waitForTimeout(400);
  // #jkRoot is the real scroll container now (2026-10-12); window never scrolls.
  const nav = () => page.evaluate(() => { const b = document.querySelector('nav').getBoundingClientRect(), nb = parseFloat(getComputedStyle(document.querySelector('nav')).bottom);
    return { bottom: b.bottom, want: innerHeight - nb, w: b.width, h: b.height, y: (document.documentElement.matches('.jk-doc:not([data-rot])') ? document.scrollingElement : document.getElementById('jkRoot')).scrollTop, pos: document.body.style.position, top: document.body.style.top }; });
  const pinned = n => Math.abs(n.bottom - n.want) < 1 && n.h < 90 && n.w > 300;
  const swipe = async (dy, x = 195, y0 = 620) => { const c = await ctx.newCDPSession(page);
    await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: y0 }] });
    for (let k = 1; k <= 10; k++) await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y0 - k * dy / 10 }] });
    await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await c.detach(); await page.waitForTimeout(250); };
  let n = await nav();
  check('nav pinned: Friends tab is long enough to scroll, nav starts at the viewport bottom', pinned(n) && (await page.evaluate(() => { const r = (document.documentElement.matches('.jk-doc:not([data-rot])') ? document.scrollingElement : document.getElementById('jkRoot')); return r.scrollHeight - r.clientHeight; })) > 600, JSON.stringify(n));
  await swipe(350); n = await nav();
  check('nav pinned: touch-scrolling Friends moves the page, nav stays at the bottom', n.y > 100 && pinned(n), JSON.stringify(n));
  await page.mouse.move(195, 400); await page.mouse.wheel(0, 300); await page.waitForTimeout(200); n = await nav();
  check('nav pinned: wheel-scrolling keeps the nav at the bottom', pinned(n), JSON.stringify(n));
  // Every popup type: all .mo sheets plus the full-screen pages.
  const moIds = await page.evaluate(() => [...document.querySelectorAll('.mo')].map(m => m.id).filter(Boolean));
  const OPEN = [...moIds.map(id => [id, `om('${id}')`, `cm('${id}')`]),
    ['achievements', 'openAch()', 'closeAch()'], ['recap', 'openRecap(2026,7)', 'closeRecap()'], ['badge', 'badgeInfo(computeBadges()[0].name)', 'closeBadgeFull()']];
  const bad = [];
  // A loaded machine (other headless browsers running) can still be laying out after the fixed waits: wait until
  // scrollY holds still for 5 frames before reading it, so the check measures the lock, not render lag.
  const settle = () => page.evaluate(() => new Promise(res => { let last = -1, same = 0, n = 0; const f = () => { const y = (document.documentElement.matches('.jk-doc:not([data-rot])') ? document.scrollingElement : document.getElementById('jkRoot')).scrollTop; same = y === last ? same + 1 : 0; last = y; if (same >= 5 || ++n > 120) res(); else requestAnimationFrame(f); }; requestAnimationFrame(f); }));
  for (const [name, open, close] of OPEN) {
    await page.evaluate(() => { sp('leaderboard'); (document.documentElement.matches('.jk-doc:not([data-rot])') ? document.scrollingElement : document.getElementById('jkRoot')).scrollTo(0, 500); }); await page.waitForTimeout(60); await settle();
    const y0 = await page.evaluate(() => (document.documentElement.matches('.jk-doc:not([data-rot])') ? document.scrollingElement : document.getElementById('jkRoot')).scrollTop);
    await page.evaluate(open); await page.waitForTimeout(120); await settle();
    const o = await nav();
    await swipe(300, 195, 700); await page.mouse.move(195, 420); await page.mouse.wheel(0, 500); await page.waitForTimeout(120);
    const o2 = await nav();
    await page.evaluate(close); await page.waitForTimeout(120);
    const c1 = await nav();
    await swipe(250); const c2 = await nav();
    await swipe(-400); const c3 = await nav();
    const ok = o.pos === '' && o.y === y0 && o2.y === y0 && c1.y === y0 && pinned(c1) && pinned(c2) && pinned(c3) && c2.y !== c1.y;
    if (!ok) bad.push({ name, y0, o: [o.pos, o.top, o.y], o2: o2.y, c1: [c1.y, c1.bottom], c2: [c2.y, c2.bottom], c3: [c3.y, c3.bottom] });
  }
  check(`nav pinned: ${OPEN.length} popups -- opening never moves the page or makes body fixed, a drag over it can't scroll the page, and after closing the nav stays at the bottom while scrolling`, bad.length === 0 && OPEN.length > 20, JSON.stringify(bad).slice(0, 900));
  await page.evaluate(() => openAch()); await page.waitForTimeout(120); await swipe(400, 195, 700);
  const achT = await page.evaluate(() => document.getElementById('achFull').scrollTop); await page.evaluate(() => closeAch()); await page.waitForTimeout(80);
  check('nav pinned: a long popup (Achievements) still touch-scrolls its own content', achT > 50, String(achT));
  check('nav pinned: lock released after the last popup', !(await page.evaluate(() => document.documentElement.classList.contains('popup-lock'))));
  // A popup that switches tabs: the new tab starts at its top, nav at the bottom.
  await page.evaluate(() => { (document.documentElement.matches('.jk-doc:not([data-rot])') ? document.scrollingElement : document.getElementById('jkRoot')).scrollTo(0, 500); om('profModal'); }); await page.waitForTimeout(80);
  await page.evaluate(() => { sp('metrics'); cm('profModal'); }); await page.waitForTimeout(150); n = await nav();
  check('nav pinned: a popup that switched tabs lands on the new tab at its top, nav pinned', n.y === 0 && pinned(n), JSON.stringify(n));
  // Portrait-lock rotate path: turn to landscape (fake lock), use popups there, turn back, and around a rotation mid-popup.
  const rotate = async (a) => { const [w, h] = a ? [844, 390] : [390, 844]; await page.setViewportSize({ width: w, height: h });
    await page.evaluate(a => { window.__wo = a === 270 ? -90 : a; dispatchEvent(new Event('orientationchange')); dispatchEvent(new Event('resize')); }, a); await page.waitForTimeout(250); };
  await page.evaluate(() => { sp('leaderboard'); (document.documentElement.matches('.jk-doc:not([data-rot])') ? document.scrollingElement : document.getElementById('jkRoot')).scrollTo(0, 400); }); await page.waitForTimeout(80);
  await rotate(90);
  const land = await page.evaluate(() => ({ rot: document.documentElement.getAttribute('data-rot'), tf: getComputedStyle(document.body).transform }));
  await page.evaluate(() => om('fpModal')); await page.waitForTimeout(100); await page.evaluate(() => cm('fpModal'));
  await page.evaluate(() => openAch()); await page.waitForTimeout(100); await page.evaluate(() => closeAch());
  await rotate(0); n = await nav();
  check('nav pinned: landscape lock engaged, popups used there, back to portrait: nav at the bottom', land.rot === '90' && land.tf !== 'none' && pinned(n), JSON.stringify({ land, n }));
  await swipe(300); n = await nav();
  check('nav pinned: after the rotate path, scrolling keeps the nav at the bottom', pinned(n), JSON.stringify(n));
  await page.evaluate(() => { (document.documentElement.matches('.jk-doc:not([data-rot])') ? document.scrollingElement : document.getElementById('jkRoot')).scrollTo(0, 300); om('fpModal'); }); await page.waitForTimeout(80);
  await rotate(270); const midRot = await page.evaluate(() => ({ top: document.body.style.top, w: document.body.style.width })); await page.evaluate(() => cm('fpModal')); await page.waitForTimeout(80);
  await rotate(0); await swipe(200); n = await nav();
  check('nav pinned: popup open across a rotation (portrait -> landscape -> close -> portrait): no inline body offset, nav pinned while scrolling', midRot.top === '' && midRot.w === '' && pinned(n), JSON.stringify({ midRot, n }));
  await page.evaluate(() => { (document.documentElement.matches('.jk-doc:not([data-rot])') ? document.scrollingElement : document.getElementById('jkRoot')).scrollTo(0, 300); }); await rotate(90); await page.evaluate(() => om('fpModal')); await page.waitForTimeout(80);
  await rotate(0); await page.evaluate(() => cm('fpModal')); await page.waitForTimeout(80); await swipe(200); n = await nav();
  check('nav pinned: popup opened in landscape, closed in portrait: nav pinned while scrolling', pinned(n) && !(await page.evaluate(() => (document.documentElement.matches('.jk-doc:not([data-rot])') ? document.scrollingElement : document.getElementById('jkRoot')).style.overflow)), JSON.stringify(n));
  check('nav pinned: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}
async function importUnits() {
  // Mr. Roni 2026-10-02: importer must never store a pound value as kg. His Hevy rows (stored history, @jat backup:
  // 2025-05-08 "Seated Palms Up Wrist Curl" 55 x 12, 55 x 15, 45 x 12 -> 24.95 / 24.95 / 20.41 kg, i.e. correct).
  // A bare "weight" header used to be read as kg: 55 lb -> 55 kg -> shown as 121 lb.
  const WC = 'Seated_Dumbbell_Palms-Up_Wrist_Curl';
  const rows = ['"Arms","8 May 2025, 03:52","8 May 2025, 04:40","Seated Palms Up Wrist Curl",0,"normal",55,12', '"Arms","8 May 2025, 03:52","8 May 2025, 04:40","Seated Palms Up Wrist Curl",1,"normal",55,15',
    '"Arms","8 May 2025, 03:52","8 May 2025, 04:40","Seated Palms Up Wrist Curl",2,"normal",45,12'];
  const head = w => `title,start_time,end_time,exercise_title,set_index,set_type,${w},reps`;
  const { page, ctx, errors } = await phone({ now: SEP15 });
  await dbReady(page);
  const run = async (csv, answer) => page.evaluate(async ([csv, answer]) => {
    S.s('hist', []); S.s('prs', {});
    const p = importWorkoutCsv(csv); let asked = null;
    for (let i = 0; i < 40; i++) { await new Promise(r => setTimeout(r, 50)); if (document.getElementById('confirmModal').classList.contains('open')) { asked = document.getElementById('cfMsg').textContent; break; } }
    if (asked) { if (answer === 'lb') document.getElementById('cfOk').click(); else if (answer === 'kg') document.getElementById('cfCancel').click(); else document.getElementById('confirmModal').click(); }
    await p;
    const w = gH()[0], e = w && w.exercises[0];
    return { asked, n: gH().length, exId: e && e.exId, kg: e && e.sets.map(s => s.weight), shown: e && e.sets.map(s => dW(s.weight)), pr: gPR()[e && e.exId], vol: w && w.totalVolume };
  }, [csv, answer]);
  const lbOK = r => r.n === 1 && r.exId === WC && r.kg.join() === '24.95,24.95,20.41' && r.shown.join() === '55,55,45' && Math.abs(r.pr.weight - 24.95) < 0.01;
  let r = await run([head('weight_lbs'), ...rows].join('\n'));
  check('import units: Hevy weight_lbs 55/55/45 -> 24.95/24.95/20.41 kg, shown 55/55/45 lb, PR 55 lb, no question', lbOK(r) && !r.asked, JSON.stringify(r));
  r = await run([head('weight_kg'), ...rows.map(x => x.replace(',55,', ',24.95,').replace(',45,', ',20.41,'))].join('\n'));
  check('import units: Hevy weight_kg 24.95/20.41 stored as is (55/45 lb), no question', lbOK(r) && !r.asked, JSON.stringify(r));
  r = await run([head('weight'), ...rows].join('\n'), 'lb');
  check('import units: bare "weight" column asks pounds or kilograms (never assumes kg)', !!r.asked && /pounds or kilograms/.test(r.asked), JSON.stringify(r));
  check('import units: bare "weight", answered Pounds -> 55 lb stays 55 lb (24.95 kg), not 121 lb', lbOK(r), JSON.stringify(r));
  r = await run([head('weight'), ...rows].join('\n'), 'kg');
  check('import units: bare "weight", answered Kilograms -> stored as kg (55 kg)', r.n === 1 && r.kg.join() === '55,55,45', JSON.stringify(r));
  r = await run([head('weight'), ...rows].join('\n'), 'dismiss');
  check('import units: question dismissed -> nothing imported', r.n === 0, JSON.stringify(r));
  r = await run([head('weight') + ',weight_unit', ...rows.map(x => x + ',lbs')].join('\n'));
  check('import units: "Weight Unit" column lbs -> converted, no question', lbOK(r) && !r.asked, JSON.stringify(r));
  r = await run(['Title,Start Time,End Time,Exercise Title,Set Index,Set Type,Weight (lbs),Reps', ...rows].join('\n'));
  check('import units: "Weight (lbs)" header -> converted, no question', lbOK(r) && !r.asked, JSON.stringify(r));
  check('import units: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}
async function importMalformed() {
  // Full-app QA sweep 2026-10-13 (area 6, import/export): a CSV is untrusted input, unlike
  // the UI's number input which can't produce a negative. A negative weight/reps/distance/
  // duration value used to flow straight into history unclamped, corrupting totalVolume
  // (shown on Home/Metrics/leaderboard) and the PR table.
  const { page, ctx, errors } = await phone({ now: SEP15 });
  await dbReady(page);
  const run = csv => page.evaluate(async csv => {
    S.s('hist', []); S.s('prs', {});
    await importWorkoutCsv(csv);
    const w = gH()[0], e = w && w.exercises[0];
    return { n: gH().length, sets: e && e.sets, vol: w && w.totalVolume, pr: gPR()[e && e.exId] };
  }, csv);
  let r = await run('title,start_time,exercise_title,weight_lbs,reps\nBad Import,2026-05-01 10:00:00,Barbell Bench Press,-135,8\n');
  check('import CSV: a negative weight row never produces a negative set weight', r.sets[0].weight === 0, JSON.stringify(r));
  check('import CSV: a negative weight row never produces negative totalVolume', r.vol === 0, JSON.stringify(r));
  check('import CSV: a negative weight never sets a negative PR', !r.pr || r.pr.weight === 0, JSON.stringify(r));
  r = await run('title,start_time,exercise_title,weight_lbs,reps\nBad Import,2026-05-01 10:00:00,Barbell Bench Press,135,-8\n');
  check('import CSV: a negative reps value never produces negative reps', r.sets[0].reps === 0, JSON.stringify(r));
  r = await run('title,start_time,exercise_title,distance_km,duration_seconds\nBad Run,2026-05-01 10:00:00,Running,-5,-300\n');
  check('import CSV: a negative distance/duration run never produces negative sets', r.sets[0].weight >= 0 && r.sets[0].reps >= 0, JSON.stringify(r));
  check('import CSV: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}
async function resetPR() {
  // Mr. Roni 2026-10-02 (3:26pm ask, 3:33pm answers): "Reset PR" on the exercise itself, confirm first; clears the
  // stored PR so the next logged set is the new PR whatever the weight; history untouched; syncs; merge can't bring
  // the old PR back. Fixture = his Wrist Curl: imported 55 lb x 15 (24.95 kg, 2025-05-20), app-logged 40 lb in July.
  const WC = 'Seated_Dumbbell_Palms-Up_Wrist_Curl', OLD = { weight: 24.95, reps: 15, date: '2025-05-20T03:07:00.000Z' };
  const wc = (sets) => ({ exId: WC, name: 'Seated Palms Up Wrist Curl', muscle: 'forearms', equip: 'dumbbell', tracking: 'weight_reps', sets });
  const hist = [{ id: 'w1747710420000_103', name: 'Arms', date: OLD.date, duration: '—', sets: 3, totalVolume: 1098, prCount: 1, exercises: [wc([{ weight: 24.95, reps: 20, done: true }, { weight: 24.95, reps: 15, done: true }])] },
    { ...wk('2026-07-15', [wc([{ weight: 18.14, reps: 18, done: true }])]), prCount: 0 },
    wk('2026-09-10', [ex('Barbell Bench Press', [[185, 5]]), { exId: 'Plank', name: 'Plank', muscle: 'abdominals', tracking: 'duration', sets: [{ weight: 90, reps: 0, done: true }] }])];
  const prs = { [WC]: OLD, 'Barbell_Bench_Press_-_Medium_Grip': { weight: 185 / LB, reps: 5, date: '2026-09-10T18:00:00Z' } };
  const { page, ctx, errors } = await phone({ seed: { hist, prs, holdPR: { Plank: { sec: 90, date: '2026-09-10T18:00:00Z' } }, bw: 229 / LB }, now: SEP15 });
  await dbReady(page);
  const snap = () => page.evaluate(() => ({ hist: localStorage.getItem('jk_hist'), badges: JSON.stringify(computeBadges().map(b => [b.name, b.earned, b.tier || null])), top: JSON.stringify(topPRSet()), prs: gPR(), reset: S.g('prReset') }));
  const before = await snap();
  await page.evaluate(id => openExInfo(id), WC); await page.waitForTimeout(150);
  const btn = await page.evaluate(() => { const b = document.getElementById('resetPRBtn'); return b && b.textContent; });
  check('reset PR: exercise info shows "Reset PR (55lb × 15)"', btn === 'Reset PR (55lb × 15)', String(btn));
  await page.click('#resetPRBtn'); await page.waitForTimeout(150);
  const cf = await page.evaluate(() => ({ open: document.getElementById('confirmModal').classList.contains('open'), msg: document.getElementById('cfMsg').textContent, ok: document.getElementById('cfOk').textContent }));
  check('reset PR: asks first (confirm with the exercise and its PR)', cf.open && /Wrist Curl/.test(cf.msg) && /55lb × 15/.test(cf.msg) && /reset PR/i.test(cf.ok), JSON.stringify(cf));
  await page.click('#cfCancel'); await page.waitForTimeout(100);
  check('reset PR: Cancel keeps the PR', (await page.evaluate(id => gPR()[id], WC)).weight === 24.95 && !(await page.evaluate(() => S.g('prReset'))));
  await page.click('#resetPRBtn'); await page.waitForTimeout(120); await page.evaluate(() => document.getElementById('cfOk').click()); await page.waitForTimeout(200);
  const after = await snap();
  check('reset PR: stored PR cleared, reset time recorded', !after.prs[WC] && after.reset && after.reset[WC], JSON.stringify(after.reset));
  check('reset PR: other exercises\' PRs untouched', JSON.stringify(after.prs['Barbell_Bench_Press_-_Medium_Grip']) === JSON.stringify(before.prs['Barbell_Bench_Press_-_Medium_Grip']));
  check('reset PR: history (sets, totals, prCount) byte-identical', after.hist === before.hist);
  check('reset PR: badges/tiers and Top PR card (computed from history) unchanged', after.badges === before.badges && after.top === before.top, after.top);
  check('reset PR: button gone after the reset (nothing stored)', !(await page.evaluate(() => document.getElementById('resetPRBtn'))));
  check('reset PR: marks the change for cloud sync (dirty)', await page.evaluate(() => isDirty()));
  // Next logged set becomes the PR, even a light one (20 lb x 5, far under 55 x 15 and the July 40 x 18).
  const got = await page.evaluate(([WC, LB]) => commitPRs({ exercises: [{ exId: WC, name: 'Wrist Curl', tracking: 'weight_reps', sets: [{ weight: 20 / LB, reps: 5, done: true }] }] }), [WC, LB]);
  const now = await page.evaluate(id => gPR()[id], WC);
  check('reset PR: next logged set (20 lb x 5) is the new PR', got.length === 1 && Math.round(now.weight * LB) === 20 && now.reps === 5, JSON.stringify(now));
  // Merge: the cloud (or another device) still has the old 55 x 15; it must not come back.
  const m = await page.evaluate(([WC, OLD]) => {
    const local = { jk_prs: gPR(), jk_prReset: S.g('prReset'), jk_hist: gH() };
    const cloud = { jk_prs: { ...gPR(), [WC]: OLD }, jk_hist: gH() };
    const a = mergeBackup(cloud, local), b = mergeBackup(local, cloud);    // either side can be "cloud"
    const otherDevice = mergeBackup({ jk_prReset: S.g('prReset'), jk_prs: {} }, { jk_prs: { [WC]: OLD } });   // stale device merging the cloud
    return { a: a.jk_prs[WC], b: b.jk_prs[WC], o: otherDevice.jk_prs[WC] || null, keep: !!(a.jk_prReset && a.jk_prReset[WC]) };
  }, [WC, OLD]);
  check('reset PR: merge keeps the new 20 x 5 over the cloud\'s old 55 x 15, both directions, and keeps the marker', m.a && m.b && m.a.reps === 5 && m.b.reps === 5 && m.keep, JSON.stringify(m));
  check('reset PR: a device without the reset that merges the cloud drops its old 55 x 15', m.o === null, JSON.stringify(m.o));
  check('reset PR: newer reset wins in the marker merge', await page.evaluate(() => mergePRReset({ x: '2026-10-01T00:00:00Z' }, { x: '2026-10-02T00:00:00Z' }).x === '2026-10-02T00:00:00Z' && mergePRReset({ x: '2026-10-02T00:00:00Z' }, { x: '2026-10-01T00:00:00Z' }).x === '2026-10-02T00:00:00Z'));
  // A restore that writes the old record back (login / file import of an old backup) is cleaned at next launch.
  await page.evaluate(([WC, OLD]) => { const p = gPR(); p[WC] = OLD; S.s('prs', p); }, [WC, OLD]);
  await page.reload(); await page.waitForFunction(() => document.querySelector('nav').style.display === 'flex');
  const rl = await page.evaluate(id => gPR()[id] || null, WC);
  check('reset PR: an old record written back by a restore is dropped at launch; the new one would stay', rl === null, JSON.stringify(rl));
  // Timed hold: resets its hold record.
  await page.evaluate(() => openExInfo('Plank')); await page.waitForTimeout(120);
  const hb = await page.evaluate(() => (document.getElementById('resetPRBtn') || {}).textContent);
  await page.click('#resetPRBtn'); await page.waitForTimeout(120); await page.evaluate(() => document.getElementById('cfOk').click()); await page.waitForTimeout(150);
  check('reset PR: timed hold (Plank 1:30) resets its hold record', hb === 'Reset PR (1:30)' && !(await page.evaluate(() => gHoldPR().Plank)), String(hb));
  check('reset PR: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}
async function topPRRaw() {
  // Mr. Roni 2026-10-01 (4:26-6:22pm): Lifetime Stats "Top PR" = heaviest RAW weight lifted, reps only break a tie;
  // plain bodyweight moves never count; derived from history so stored records with body weight in them can't win.
  const BW = 229 / LB;
  const bwEx = (exId, name, lbs, reps, extra = {}) => ({ exId, name, muscle: 'chest', equip: 'body only', tracking: 'weight_reps', ...extra, sets: [{ weight: lbs / LB, reps, done: true }] });
  const lift = (exId, name, sets, extra = {}) => ({ exId, name, muscle: 'legs', equip: 'barbell', tracking: 'weight_reps', ...extra, sets: sets.map(([l, r, d = true]) => ({ weight: l / LB, reps: r, done: d })) });
  const cardTxt = page => page.evaluate(() => { const d = document.createElement('div'); d.innerHTML = cardLifetime().html; return d.textContent.replace(/\s+/g, ' '); });
  const hist = [
    wk('2026-07-20', [bwEx('Pushups', 'Pushups (bodyweight)', 229, 62), bwEx('Pullups', 'Pullups (bodyweight)', 229, 20), bwEx('Plank', 'Plank (bodyweight)', 229, 1)]),
    wk('2026-09-10', [lift('Barbell_Bench_Press_-_Medium_Grip', 'Bench Press', [[185, 5], [135, 20]]), lift('Barbell_Squat', 'Squat', [[225, 3]])]),
    // "+ Added 230" dips: counts 230 (the plates), never 229 + 230 = 459.
    wk('2026-09-25', [bwEx('Dips_-_Chest_Version', 'Dips (chest version)', 230, 12, { bwMode: 'added' }), bwEx('Pullups', 'Assisted Pull-up', 80, 10, { bwMode: 'assist' })]),
    // An unchecked 400 lb set never counts.
    wk('2026-09-28', [lift('Barbell_Deadlift', 'Deadlift', [[400, 5, false], [225, 8]])]),
  ];
  // Stored records as the old card read them: push-ups with body weight, dips with body weight folded in.
  const prs = { Pushups: { weight: BW, reps: 62, date: '2026-07-20T18:00:00Z' }, 'Dips_-_Chest_Version': { weight: 459 / LB, reps: 12, date: '2026-09-25T18:00:00Z' },
    Barbell_Squat: { weight: 225 / LB, reps: 3, date: '2026-09-10T18:00:00Z' } };
  const { page, ctx, errors } = await phone({ seed: { hist, prs, bw: BW }, now: SEP15 });
  let top = await page.evaluate(() => topPRSet()), card = await cardTxt(page);
  check('Top PR: push-ups 229 x 62 never wins (plain bodyweight)', !/Push/i.test(card) && top.exId !== 'Pushups', card);
  check('Top PR: stored 459 lb dip record (body weight folded in) not shown', !/459/.test(card), card);
  check('Top PR: "+ Added" dips count the 230 lb of plates, and win over lighter barbell lifts', top.exId === 'Dips_-_Chest_Version' && Math.round(top.weight * LB) === 230 && top.reps === 12, JSON.stringify(top));
  check('Top PR: card shows that set as weight x reps', /Top PR.*Dips.*230lb × 12 reps/.test(card), card);
  check('Top PR: unchecked 400 lb deadlift set ignored', !/400/.test(card), card);
  // Heaviest weighted lift wins over more reps or more weight x reps.
  await page.evaluate(([LB]) => { const h = gH(); h.push({ id: 'wx1', name: 'W', date: '2026-09-29T18:00:00Z', duration: '30:00', sets: 2, totalVolume: 0, prCount: 0,
    exercises: [{ exId: 'Barbell_Squat', name: 'Squat', equip: 'barbell', tracking: 'weight_reps', sets: [{ weight: 315 / LB, reps: 1, done: true }, { weight: 275 / LB, reps: 10, done: true }] }] });
    S.s('hist', h); }, [LB]);
  top = await page.evaluate(() => topPRSet()); card = await cardTxt(page);
  check('Top PR: heaviest weighted lift wins (squat 315 x 1 beats 275 x 10 and dips 230 x 12)', top.exId === 'Barbell_Squat' && Math.round(top.weight * LB) === 315 && top.reps === 1 && /315lb × 1 reps/.test(card), card);
  // Reps only break ties: 315 x 4 on another lift beats 315 x 1.
  await page.evaluate(([LB]) => { const h = gH(); h.push({ id: 'wx2', name: 'W', date: '2026-09-30T18:00:00Z', duration: '30:00', sets: 1, totalVolume: 0, prCount: 0,
    exercises: [{ exId: 'Leg_Press', name: 'Leg Press', equip: 'machine', tracking: 'weight_reps', sets: [{ weight: 315 / LB, reps: 4, done: true }] }] });
    S.s('hist', h); }, [LB]);
  top = await page.evaluate(() => topPRSet());
  check('Top PR: reps break a tie at the same weight (315 x 4 beats 315 x 1)', top.exId === 'Leg_Press' && top.reps === 4, JSON.stringify(top));
  // Same weight and reps: the earlier set keeps it (the newer one doesn't steal it).
  await page.evaluate(([LB]) => { const h = gH(); h.push({ id: 'wx3', name: 'W', date: '2026-09-30T20:00:00Z', duration: '30:00', sets: 1, totalVolume: 0, prCount: 0,
    exercises: [{ exId: 'Hack_Squat', name: 'Hack Squat', equip: 'machine', tracking: 'weight_reps', sets: [{ weight: 315 / LB, reps: 4, done: true }] }] });
    S.s('hist', h); }, [LB]);
  top = await page.evaluate(() => topPRSet());
  check('Top PR: exact tie keeps the earlier set', top.exId === 'Leg_Press', JSON.stringify(top));
  // An imported workout (no reliable done flag) counts; cardio and timed holds never do.
  await page.evaluate(([LB]) => { const h = gH(); h.push({ id: 'w1775529720000_22', name: 'Hevy', date: '2026-04-07T18:00:00Z', duration: '—', sets: 3, totalVolume: 0, prCount: 0,
    exercises: [{ exId: 'Calf_Press_On_The_Leg_Press_Machine', name: 'Leg Press (Machine)', equip: 'machine', tracking: 'weight_reps', sets: [{ weight: 500 / LB, reps: 12 }] },
      { exId: 'bi_run_outdoor', name: 'Run', tracking: 'distance', sets: [{ weight: 900, reps: 30, done: true }] },
      { exId: 'Plank', name: 'Plank', tracking: 'duration', sets: [{ weight: 900, reps: 1, done: true }] }] });
    S.s('hist', h); }, [LB]);
  top = await page.evaluate(() => topPRSet()); card = await cardTxt(page);
  check('Top PR: imported 500 x 12 counts; cardio distance and hold seconds never do', top.exId === 'Calf_Press_On_The_Leg_Press_Machine' && Math.round(top.weight * LB) === 500 && /500lb × 12 reps/.test(card), card);
  // kg display follows the unit setting.
  await page.evaluate(() => { const s = S.g('settings'); S.s('settings', { ...(s || {}), wUnit: 'kg' }); });
  card = await cardTxt(page);
  check('Top PR: shown in kg when the unit is kg (500 lb = 226.8 kg)', /226\.8kg × 12 reps|227kg × 12 reps/.test(card), card);
  // No weighted lift at all: no Top PR row (bodyweight-only user).
  const B = await phone({ seed: { hist: [hist[0]], prs: { Pushups: prs.Pushups }, bw: BW }, now: SEP15 });
  const cardB = await cardTxt(B.page);
  check('Top PR: bodyweight-only history shows no Top PR (not push-ups)', !/Top PR/.test(cardB), cardB);
  await B.ctx.close();
  check('Top PR: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}
async function monthReset() {
  // Mr. Roni 2026-10-01 (photo: "Past Month" still showed Dad 413.1K lb on Oct 1): "For the leaderboards first day of
  // the month should show the metrics reset for the leaderboards." Calendar month in local time (America/Denver
  // here), every chip, "This Month"; crown = last calendar month's winner; friends measured on the same month.
  const KG = lb => lb / LB, near = (kg, lb) => Math.abs(kg * LB - lb) < 3;
  const W = (iso, lbs, pr = 0, id) => ({ id: id || 'w' + iso, name: 'W', date: new Date(iso).toISOString(), exercises: [ex('Barbell Squat', [[100, 1]])], duration: '30:00', sets: 1, totalVolume: KG(lbs), prCount: pr });
  const hist = [W('2026-09-15T12:00:00-06:00', 40000, 2), W('2026-09-30T23:30:00-06:00', 5000, 1), W('2026-10-01T00:30:00-06:00', 3000, 1)];
  // Sep 30 23:59 MDT: Sep 30's late workout is this month; Oct's isn't here yet (it's in the future).
  {
    const { page, ctx } = await phone({ seed: { hist: hist.slice(0, 2) }, now: new Date('2026-09-30T23:59:00-06:00') });
    const m = await page.evaluate(() => monthStats());
    check('month boundary: Sep 30 23:59 MDT -> September counts both Sep workouts', m.ym === '2026-09' && near(m.v, 45000) && m.w === 2 && m.p === 3, JSON.stringify(m));
    await ctx.close();
  }
  // Oct 1 00:05 MDT, nothing logged yet in October (the 23:30 Sep 30 workout is 05:30Z Oct 1 -- still September locally).
  const bobOld = { id: '@bob', code: '@bob', name: 'Bob', username: '@bob', totalVolume: KG(900000), workouts: 200, prs: 50, streak: 4, consistency: 60, badges: 9,
    // Old build: rolling-30-day numbers, no month stamp. Last published Sep 29 (so its pv is August).
    mVol: KG(413100), mWorkouts: 12, mPRs: 21, pmVol: KG(99999), days: ['2026-09-26', '2026-09-27', '2026-09-29'],
    wd: [{ name: 'Legs', date: '2026-09-29T20:00:00Z', vol: KG(30000), sets: 20 }, { name: 'Back', date: '2026-09-27T20:00:00Z', vol: KG(25000), sets: 20 },
      { name: 'Push', date: '2026-09-26T20:00:00Z', vol: KG(20000), sets: 20 }], recent: [] };
  const amyNew = { id: '@amy', code: '@amy', name: 'Amy', username: '@amy', totalVolume: KG(500000), workouts: 100, prs: 30, streak: 2, consistency: 40, badges: 5,
    // New build, last published in September: her stamped month total is her final September.
    mYm: '2026-09', mVol: KG(60000), mWorkouts: 9, mPRs: 4, pmVol: KG(10000), mStreak: 3, mCons: 30, mBadges: 2, days: ['2026-09-28'], wd: [], recent: [] };
  const seedOct = { hist: hist.slice(0, 2), friends: [bobOld, amyNew], closeBuddies: ['@bob', '@amy'] };
  {
    const { page, ctx, errors } = await phone({ seed: seedOct, now: new Date('2026-10-01T00:05:00-06:00') });
    const mine = await page.evaluate(() => monthStats());
    check('month boundary: Oct 1 00:05 MDT -> this month is empty (0 weight, 0 sessions, 0 PRs, 0 streak, 0%)', mine.ym === '2026-10' && mine.v === 0 && mine.w === 0 && mine.p === 0 && mine.st === 0 && mine.c === 0, JSON.stringify(mine));
    check('month boundary: Sep 30 23:30 MDT workout counts toward September (crown total 45,000 lb)', near(mine.pv, 45000), String(mine.pv * LB));
    const vals = await page.evaluate(() => CMP.map(c => [c.k, [yourStats(), ...friendSrc()].map(p => c.mon(p))]));
    check('Oct 1: every This Month chip is 0 for everyone (you, an old-build friend, a September-stamped friend)', vals.every(([, v]) => v.every(x => x === 0)), JSON.stringify(vals));
    // Crown = September's winner. Bob (old build, published in September) is measured from his shared September workouts
    // (75,000 lb), never his stale August pv (99,999). Amy's final September = 60,000. You: 45,000.
    const crowned = await page.evaluate(() => [...crownCodes()]);
    check('crown on Oct 1 = September winner (Bob 75,000 lb from his shared Sept workouts)', crowned.join() === '@bob', JSON.stringify(crowned) + ' ' + JSON.stringify(await page.evaluate(() => friendSrc().map(p => [p.code, Math.round(monthOf(p).pv * 2.20462)]))));
    await page.evaluate(() => { sp('leaderboard'); cmpRange = 'month'; renderLB(); });
    await page.waitForTimeout(150);
    const ui = await page.evaluate(() => ({ tog: [...document.querySelectorAll('#compareBoard .unit-tog button')].map(b => b.textContent.trim()),
      rows: [...document.querySelectorAll('#compareBoard .lbi')].map(r => r.textContent.replace(/\s+/g, ' ').trim()), medals: document.querySelectorAll('#compareBoard .lbr.gold,#compareBoard .lbr.silver,#compareBoard .lbr.bronze').length,
      txt: document.getElementById('compareBoard').textContent }));
    check('toggle reads "This Month" / "All Time"', ui.tog.join('|') === 'This Month|All Time', ui.tog.join('|'));
    check('Oct 1 board: everyone at 0, no medals, you first then by name, fresh-board note', ui.rows.length === 3 && /You/.test(ui.rows[0]) && /Amy/.test(ui.rows[1]) && /Bob/.test(ui.rows[2])
      && ui.rows.every(r => /\b0 lb/.test(r)) && ui.medals === 0 && /New month/.test(ui.txt) && !/413/.test(ui.txt), JSON.stringify(ui.rows));
    for (const k of ['prs', 'workouts', 'streak', 'consistency', 'badges']) {
      await page.evaluate(k => cmpSw(k), k); await page.waitForTimeout(50);
      const t = await page.evaluate(() => ({ rows: [...document.querySelectorAll('#compareBoard .lbi')].map(r => r.textContent.replace(/\s+/g, ' ').trim()), how: (document.getElementById('cmpHow') || {}).textContent || '' }));
      check(`Oct 1 board (${k}): everyone shows 0 and the chip says how it's counted`, t.rows.every(r => /(^|\s)0(d|%)?\s*$/.test(r) || /\s0\s*$/.test(r.replace(/[^\w\s%]/g, ' ').trim() + ' ') || / 0( |d|%|$)/.test(r)) && t.how.length > 5, JSON.stringify(t));
    }
    await page.evaluate(() => { cmpSw('volume'); cmpRangeSet('all'); });
    const allT = await page.evaluate(() => ({ rows: [...document.querySelectorAll('#compareBoard .lbi')].map(r => r.textContent.replace(/\s+/g, ' ').trim()), how: !!document.getElementById('cmpHow') }));
    check('All Time unchanged (Bob 900K lb first)', /Bob/.test(allT.rows[0]) && /900/.test(allT.rows[0]) && !allT.how, JSON.stringify(allT));
    check('month reset: no page errors', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
  // Oct 5 MDT: values match what each person did since the 1st.
  {
    const oct = [...hist, W('2026-10-02T09:00:00-06:00', 2000, 0), W('2026-10-03T09:00:00-06:00', 4000, 2), W('2026-10-05T07:00:00-06:00', 1000, 0)];
    // Bob still on the old build, but he trained in October and published: his rolling 30 days must not show; his
    // October workouts from his shared list are counted. His pv was computed in October -> it is September's.
    const bob = { ...bobOld, mVol: KG(420000), pmVol: KG(75000), days: [...bobOld.days, '2026-10-01', '2026-10-02'],
      wd: [{ name: 'Legs', date: '2026-10-02T16:00:00Z', vol: KG(8000), sets: 20 }, { name: 'Arms', date: '2026-10-01T16:00:00Z', vol: KG(7000), sets: 20 }, ...bobOld.wd] };
    const amy = { ...amyNew, mYm: '2026-10', mVol: KG(12345), mWorkouts: 3, mPRs: 2, mStreak: 2, mCons: 40, mBadges: 1, pmVol: KG(60000) };
    const { page, ctx, errors } = await phone({ seed: { hist: oct, friends: [bob, amy], closeBuddies: ['@bob', '@amy'] }, now: new Date('2026-10-05T18:00:00-06:00') });
    const r = await page.evaluate(() => { const ppl = [yourStats(), ...friendSrc()]; return Object.fromEntries(ppl.map(p => [p.code, monthOf(p)])); });
    const me = r['@tester'], b = r['@bob'], a = r['@amy'];
    check('Oct 5 (you): weight = Oct 1+2+3+5 workouts (10,000 lb), 4 sessions, 3 PRs', near(me.v, 10000) && me.w === 4 && me.p === 3, JSON.stringify(me));
    check('Oct 5 (you): longest run Oct 1-3 = 3 days; consistency 4 of 5 days = 80%', me.st === 3 && me.c === 80, JSON.stringify(me));
    const pub = await page.evaluate(() => myActivity().m);
    check('Oct 5 (you): what you publish to friends is stamped 2026-10 and equals your board numbers', pub.ym === '2026-10' && pub.v === me.v && pub.w === me.w && pub.p === me.p && pub.st === me.st && pub.c === me.c, JSON.stringify(pub));
    check('Oct 5 (old-build friend): October from his shared workouts (15,000 lb, 2 sessions), never his rolling 420K; PRs/badges 0', near(b.v, 15000) && b.w === 2 && b.p === 0 && b.b === 0, JSON.stringify(b));
    check('Oct 5 (old-build friend): streak 2 (Oct 1-2), consistency 2/5 = 40%', b.st === 2 && b.c === 40, JSON.stringify(b));
    check('Oct 5 (old-build friend): crown total = his October-computed pv (75,000 lb)', near(b.pv, 75000), JSON.stringify(b));
    check('Oct 5 (new-build friend, stamped October): her published numbers', near(a.v, 12345) && a.w === 3 && a.p === 2 && a.st === 2 && a.c === 40 && a.b === 1, JSON.stringify(a));
    // Cloud mapping keeps the stamp (refreshFriends -> cleanPerson round trip).
    const cp = await page.evaluate(() => cleanPerson({ code: '@zed', mYm: '2026-10', mStreak: 3, mCons: 50, mBadges: 1 }));
    check('friend cache keeps the month stamp and the new month numbers', cp.mYm === '2026-10' && cp.mStreak === 3 && cp.mCons === 50 && cp.mBadges === 1, JSON.stringify(cp));
    await page.evaluate(() => { sp('leaderboard'); cmpRange = 'month'; cmpSw('volume'); });
    const rows = await page.evaluate(() => [...document.querySelectorAll('#compareBoard .lbi')].map(r => r.textContent.replace(/\s+/g, ' ').trim()));
    check('Oct 5 board (weight): Bob 15K, Amy 12.3K, you 10K in that order', /Bob/.test(rows[0]) && /Amy/.test(rows[1]) && /You/.test(rows[2]), JSON.stringify(rows));
    check('Oct 5: crown is still September\'s winner (Bob 75,000 lb vs Amy 60,000 vs you 45,000)', (await page.evaluate(() => [...crownCodes()])).join() === '@bob', '');
    check('month values: no page errors', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
}
async function categoryChips() {
  // Mr. Roni 2026-10-02: picker chips cut to the body map's 10; sub-muscles fold into their parent for the chip row
  // and filter only; the selected chip moves to the front and is obviously selected.
  const TEN = 'Chest,Back,Shoulders,Biceps,Triceps,Legs,Glutes,Core,Cardio,Warm-up';
  const FOLD = { lats: 'back', traps: 'back', 'lower back': 'back', 'middle back': 'back', forearms: 'biceps',
    quadriceps: 'legs', hamstrings: 'legs', calves: 'legs', adductors: 'legs', abductors: 'legs' };
  const { page, ctx, errors } = await phone({ seed: { prof: { name: 'T', username: '@t', code: '@t', sex: 'male' }, bw: 80 }, now: SEP15 });
  await dbReady(page);
  await page.evaluate(() => { sp('exercises'); mFlt = null; buildMuscleChips('muscleChips', handleMFChip, null); });
  const labels = sel => page.evaluate(sel => [...document.querySelectorAll(sel + ' .chip')].map(b => b.textContent.trim()).join(), sel);
  check('chips: Library shows exactly the 10 body-map chips', (await labels('#muscleChips')) === TEN, await labels('#muscleChips'));
  // Real taps in the Add-Exercise picker: Glutes sits mid-row, off-screen to the right on a phone.
  await page.evaluate(() => { startEmpty(); openAEModal('workout'); });
  await page.waitForTimeout(250);
  check('chips: Add-Exercise picker shows exactly the 10 chips', (await labels('#aeChips')) === TEN, await labels('#aeChips'));
  await page.evaluate(() => { document.getElementById('aeChips').scrollLeft = 400; });
  await page.locator('#aeChips .chip[data-muscle="glutes"]').click();
  await page.waitForTimeout(150);
  const st = await page.evaluate(() => { const row = document.getElementById('aeChips'), f = row.firstElementChild, r = f.getBoundingClientRect(), rr = row.getBoundingClientRect();
    return { first: f.dataset.muscle, on: f.classList.contains('on') && f.classList.contains('sel'), pressed: f.getAttribute('aria-pressed'), check: !!f.querySelector('svg'),
      visible: r.left >= rr.left - 1 && r.right <= rr.right + 1 && r.left >= 0 && r.right <= innerWidth, scroll: row.scrollLeft, others: [...row.querySelectorAll('.chip.on')].length,
      ring: getComputedStyle(f).boxShadow !== 'none', order: [...row.querySelectorAll('.chip')].map(b => b.textContent.trim()).join() }; });
  check('chips: tapped Glutes chip jumps to the front of the row', st.first === 'glutes' && st.order === 'Glutes,Chest,Back,Shoulders,Biceps,Triceps,Legs,Core,Cardio,Warm-up', st.order);
  check('chips: selected chip is marked (filled + check mark + ring, aria-pressed) and is the only one on', st.on && st.pressed === 'true' && st.check && st.ring && st.others === 1, JSON.stringify(st));
  check('chips: selected chip is fully visible without scrolling the row (row scrolled back to start)', st.visible && st.scroll === 0, JSON.stringify(st));
  await page.locator('#aeChips .chip[data-muscle="glutes"]').click();
  await page.waitForTimeout(150);
  check('chips: tapping the selected chip again clears it and restores the normal order', (await labels('#aeChips')) === TEN && await page.evaluate(() => aeFlt === null && !document.querySelector('#aeChips .chip.on')));
  await page.evaluate(() => cm('aeModal'));
  // Library: same behaviour on a real tap.
  await page.evaluate(() => { aw = null; sp('exercises'); });
  await page.locator('#muscleChips .chip[data-muscle="core"]').click();
  await page.waitForTimeout(150);
  check('chips: Library selected chip (Core) goes first and is marked', await page.evaluate(() => { const f = document.querySelector('#muscleChips .chip'); return mFlt === 'core' && f.dataset.muscle === 'core' && f.classList.contains('sel'); }));
  await page.locator('#muscleChips .chip[data-muscle="core"]').click();
  // Every folded sub-muscle: a real free-exercise-db lift tagged with it is listed under its parent chip (Library and picker),
  // and the parent's list is a superset of every one of its sub-muscle lifts.
  const fold = await page.evaluate(FOLD => Object.entries(FOLD).map(([sub, parent]) => {
    const lifts = allEx().filter(e => e._d && (e.muscle || '').toLowerCase() === sub);
    const ex = lifts[0];
    if (!ex) return { sub, parent, n: 0 };
    sp('exercises'); mFlt = parent; document.getElementById('exSearch').value = ex.name; renderEx();
    const lib = document.getElementById('exList').innerHTML.includes(`openExInfo('${ex.id}')`);
    _aeTarget = 'routine'; _aeSelected = new Set(); aeFlt = parent; document.getElementById('aeSearch').value = ex.name; renderAEList();
    const ae = !!document.getElementById('esr-' + ex.id);
    const all = lifts.every(e => chipMatch(parent, e)) && lifts.every(e => !['chest', 'back', 'shoulders', 'biceps', 'triceps', 'legs', 'glutes', 'core'].filter(c => c !== parent).some(c => chipMatch(c, e)));
    return { sub, parent, n: lifts.length, name: ex.name, lib, ae, all, muscle: byId(ex.id).muscle };
  }), FOLD);
  for (const f of fold) {
    check(`chips: ${f.sub} lifts (${f.n}) show under ${f.parent} chip, nowhere else -- e.g. "${f.name}"`, f.n > 0 && f.lib && f.ae && f.all, JSON.stringify(f));
    check(`chips: ${f.sub} lift keeps its own muscle tag (${f.muscle})`, f.muscle === f.sub, JSON.stringify(f));
  }
  await page.evaluate(() => { document.getElementById('exSearch').value = ''; document.getElementById('aeSearch').value = ''; mFlt = null; aeFlt = null; });
  // Switching a Lats lift opens the picker pre-filtered to Back, with Back first.
  const sw = await page.evaluate(() => { rExs = ['Wide-Grip_Lat_Pulldown']; openAEModal('routineReplace', 0); const f = document.querySelector('#aeChips .chip');
    const r = { flt: aeFlt, first: f.dataset.muscle, sel: f.classList.contains('sel'), listed: !!document.getElementById('esr-Pullups') }; cm('aeModal'); rExs = []; return r; });
  check('chips: Switch on a Lats lift opens filtered to Back, Back chip first', sw.flt === 'back' && sw.first === 'back' && sw.sel && sw.listed, JSON.stringify(sw));
  // Everything outside the chip row still shows the specific tag.
  const disp = await page.evaluate(() => {
    const ids = ['Wide-Grip_Lat_Pulldown', 'Barbell_Squat', 'Palms-Down_Wrist_Curl_Over_A_Bench', 'Barbell_Shrug'];
    const info = ids.map(id => { openExInfo(id); const t = document.getElementById('exInfoContent').textContent; cm('exInfoModal'); return t; });
    sp('exercises'); document.getElementById('exSearch').value = 'wide-grip lat pulldown'; renderEx(); const lib = document.getElementById('exList').textContent;
    _aeTarget = 'routine'; _aeSelected = new Set(); aeFlt = 'back'; document.getElementById('aeSearch').value = 'wide-grip lat pulldown'; renderAEList();
    const ae = document.getElementById('esr-Wide-Grip_Lat_Pulldown')?.textContent || '';
    document.getElementById('exSearch').value = ''; document.getElementById('aeSearch').value = ''; aeFlt = null;
    return { muscles: ids.map(id => byId(id).muscle), info, lib, ae, groups: ids.map(id => muscleGroup(byId(id).muscle)) };
  });
  check('chips: exercise data keeps specific muscles (lats / quadriceps / forearms / traps)', disp.muscles.join() === 'lats,quadriceps,forearms,traps', disp.muscles.join());
  check('chips: exercise info screen still shows Lats / Quadriceps / Forearms / Traps', ['Lats', 'Quadriceps', 'Forearms', 'Traps'].every((m, i) => disp.info[i].includes(m)), disp.info.map(t => t.slice(0, 80)).join(' | '));
  check('chips: Library row and picker row still say Lats, not Back', /Lats/.test(disp.lib) && /Lats/.test(disp.ae), disp.ae.slice(0, 120));
  check('chips: body-map/ranking grouping unchanged (back / legs / biceps / back)', disp.groups.join() === 'back,legs,biceps,back', disp.groups.join());
  // PRs and badges: a logged Lats lift commits a PR under its own id and keeps "lats" in history; strength credit still Back.
  const pr = await page.evaluate(() => { S.s('prs', {}); const ex = byId('Wide-Grip_Lat_Pulldown');
    const w = { exercises: [{ exId: ex.id, name: ex.name, muscle: ex.muscle, equip: ex.equip, tracking: 'weight_reps', sets: [{ weight: 60, reps: 8, done: true }] }] };
    const n = commitPRs(w).length; const h = [{ id: 'w1', name: 'Pull', date: new Date().toISOString(), duration: '30:00', sets: 1, totalVolume: 480, exercises: w.exercises }]; S.s('hist', h);
    return { n, pr: !!gPR()['Wide-Grip_Lat_Pulldown'], histMuscle: gH()[0].exercises[0].muscle, back: muscleStrengthRatio().back, badges: computeBadges().length }; });
  check('chips: PR on a Lats lift commits under its own exercise, history keeps "lats"', pr.n === 1 && pr.pr && pr.histMuscle === 'lats', JSON.stringify(pr));
  check('chips: Lats lift still credits Back strength; badge list intact (14)', pr.back > 0 && pr.badges === 14, JSON.stringify(pr));
  await page.screenshot({ path: SHOTS + '/category-chips.png' });
  check('chips: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}
// Switch Exercise in a routine workout -> one prompt on finish to write the switches back to the routine (2026-10-02).
async function routineSwapPrompt() {
  const mk = (id, name, muscle) => ({ id, name, muscle, equip: 'barbell', tracking: 'weight_reps', category: 'strength', notes: '', images: [], _c: true });
  const cex = [mk('cA', 'Alpha Press', 'chest'), mk('cB', 'Bravo Row', 'back'), mk('cC', 'Charlie Squat', 'legs'), mk('cD', 'Delta Press', 'chest'),
               mk('cE', 'Echo Row', 'back'), mk('cF', 'Foxtrot Curl', 'biceps'), mk('cG', 'Golf Curl', 'biceps')];
  const { page, ctx, errors } = await phone({ seed: { cex, routines: [{ id: 'r1', name: 'Push', desc: 'keep me', exercises: ['cA', 'cB', 'cC'] }] } });
  // File it into a real section first (the boot-time sections migration would otherwise do it mid-test).
  const R1 = await page.evaluate(() => { migrateRoutineSections(); return gR()[0]; });
  await page.evaluate(() => { window._cf = []; const o = showConfirm; window.showConfirm = (m, opt) => { _cf.push(m); return o(m, opt); }; });
  const routine = () => page.evaluate(() => JSON.stringify(gR().find(r => r.id === 'r1')));
  const reset = () => page.evaluate(R1 => { S.s('routines', [R1]); S.s('hist', []); _cf.length = 0; cm('fsModal'); }, R1);
  const sw = (ei, id) => page.evaluate(([ei, id]) => { switchEx(ei); toggleAEItem(id); }, [ei, id]);
  const logSet = () => page.evaluate(() => { const s = aw.exercises[0].sets[0]; s.weight = 50; s.reps = 5; s.done = true; saveAW(); });
  // Manual finish: OK the "Finish and save" confirm, then answer the one routine-update prompt if it shows.
  const finish = async answer => {
    await page.evaluate(() => { finishW(); });
    await page.waitForTimeout(100); await page.evaluate(() => document.getElementById('cfOk').click()); await page.waitForTimeout(250);
    if (answer && await page.evaluate(() => document.getElementById('confirmModal').classList.contains('open'))) {
      await page.click(answer === 'yes' ? '#cfOk' : '#cfCancel'); await page.waitForTimeout(250);
    }
    return page.evaluate(() => [..._cf]);
  };
  const summaryBtn = () => page.evaluate(() => /Update "/.test(document.getElementById('fsContent').textContent));
  const isSwap = m => / → /.test(m || ''), isAny = m => /^You (added|removed|switched|changed the order)/.test(m || '');

  // 1) A switch B -> D plus an add, a reorder and a remove in one session: exactly ONE combined
  //    prompt covers every change (not one prompt per kind of change -- 2026-10-12 bug).
  await reset();
  await page.evaluate(() => startRW('r1')); await logSet();
  await sw(1, 'cD');
  const saved = await page.evaluate(() => S.g('activeWorkout').aw.swaps);
  check('swap prompt: switch is remembered on the saved live workout (survives reload)', JSON.stringify(saved) === '{"cB":"cD"}', JSON.stringify(saved));
  await page.evaluate(() => { addExToWorkout('cF'); moveEx(0, 1); });
  await page.evaluate(() => { rmEx(aw.exercises.findIndex(e => e.exId === 'cC')); });
  let msgs = await finish('no');
  check('combined prompt: a switch + add + reorder + remove together produce exactly ONE routine prompt', msgs.length === 2 && isSwap(msgs[1]) && /Bravo Row → Delta Press/.test(msgs[1]) && /added Foxtrot Curl/.test(msgs[1]) && /removed Charlie Squat/.test(msgs[1]) && /"Push"/.test(msgs[1]), JSON.stringify(msgs));
  check('combined prompt: declining leaves the routine completely untouched (no partial swap applied)', (await routine()) === JSON.stringify(R1));
  const h = await page.evaluate(() => gH());
  check('combined prompt: workout still saved even when the routine prompt is declined', h.length === 1 && !('swaps' in h[0]) && h[0].exercises.some(e => e.exId === 'cD'), JSON.stringify(Object.keys(h[0] || {})));
  check('combined prompt: finish summary "Update routine" button is back when the routine still differs', await summaryBtn());
  await page.screenshot({ path: SHOTS + '/routine-swap-summary.png' });

  // 1b) Same session, accept the one prompt: switch, add, reorder and remove all land together.
  await reset();
  await page.evaluate(() => startRW('r1')); await logSet(); await sw(1, 'cD');
  await page.evaluate(() => { addExToWorkout('cF'); moveEx(0, 1); rmEx(aw.exercises.findIndex(e => e.exId === 'cC')); });
  msgs = await finish('yes');
  check('combined prompt: accepting the one prompt writes the switch, add, reorder and remove together (D, A, F)', msgs.length === 2 && JSON.parse(await routine()).exercises.join() === 'cD,cA,cF', await routine());
  check('combined prompt: nothing left to offer on the summary after accepting', !(await summaryBtn()));

  // 1c) An "ineffective" second switch (its target already sits elsewhere in the routine,
  //     unswapped) reads as a plain removal, but still inside the SAME one prompt as the
  //     effective switch -- this exact mix used to produce two separate prompts (2026-10-12 bug).
  await reset();
  await page.evaluate(() => startRW('r1')); await logSet();
  await sw(1, 'cD');                   // effective: B -> D
  await page.evaluate(() => rmEx(0));  // plain removal of A (not a swap)
  await sw(1, 'cA');                   // C's slot (now index 1) -> A: A is already in the routine
                                        // and unswapped, so this one is NOT effective -- reads as "removed C"
  msgs = await finish('no');
  check('combined prompt: an effective switch + an "ineffective" one give exactly ONE prompt, not two', msgs.length === 2, JSON.stringify(msgs));
  check('combined prompt: that one prompt names the real switch and the fallback removal together', /Bravo Row → Delta Press/.test(msgs[1]) && /removed Charlie Squat/.test(msgs[1]), msgs[1]);
  check('combined prompt: decline leaves the routine untouched even though one swap had already matched', (await routine()) === JSON.stringify(R1));
  await reset();
  await page.evaluate(() => startRW('r1')); await logSet();
  await sw(1, 'cD'); await page.evaluate(() => rmEx(0)); await sw(1, 'cA');
  msgs = await finish('yes');
  check('combined prompt: accepting writes exactly the session\'s final list (D, A)', JSON.parse(await routine()).exercises.join() === 'cD,cA', await routine());

  // 2) Decline a switch-only session: routine byte-identical, no further prompt.
  await reset();
  const before2 = await routine();
  await page.evaluate(() => startRW('r1')); await logSet(); await sw(0, 'cD');
  await page.evaluate(() => { finishW(); }); await page.waitForTimeout(100); await page.evaluate(() => document.getElementById('cfOk').click()); await page.waitForTimeout(250);
  const pop = await page.evaluate(() => ({ t: document.getElementById('cfMsg').textContent, ok: document.getElementById('cfOk').textContent, no: document.getElementById('cfCancel').textContent }));
  check('swap prompt: buttons read "Update routine" / "Keep original"', pop.ok === 'Update routine' && pop.no === 'Keep original', JSON.stringify(pop));
  await page.screenshot({ path: SHOTS + '/routine-swap-prompt.png' });
  await page.click('#cfCancel'); await page.waitForTimeout(250);
  check('swap prompt: declining a switch-only session asks nothing more', (await page.evaluate(() => _cf.length)) === 2 && !(await page.evaluate(() => document.getElementById('confirmModal').classList.contains('open'))), JSON.stringify(await page.evaluate(() => _cf)));
  check('swap prompt: decline leaves the routine byte-identical', (await routine()) === before2);
  check('swap prompt: decline still saves the workout', (await page.evaluate(() => gH().length)) === 1);
  check('swap prompt: summary "Update routine" button shows again after declining (no longer hidden)', await summaryBtn());

  // 3) Freestyle: a switch never prompts.
  await reset();
  await page.evaluate(() => { startEmpty(); addExToWorkout('cA'); addExToWorkout('cB'); });
  await sw(0, 'cD'); await logSet();
  msgs = await finish('yes');
  check('swap prompt: freestyle workout with a switch shows no prompt', msgs.length === 1 && /Finish/.test(msgs[0]), JSON.stringify(msgs));
  check('swap prompt: freestyle finish still saves, routine untouched', (await page.evaluate(() => gH().length)) === 1 && (await routine()) === JSON.stringify(R1));

  // 4) No switch: reorder / add / remove each bring back the any-change prompt (v1.8.27), and only that one.
  for (const [label, fn, want, re] of [['reorder', () => moveEx(0, 1), 'cB,cA,cC', /changed the order/], ['add', () => addExToWorkout('cF'), 'cA,cB,cC,cF', /added Foxtrot Curl/],
                             ['remove', () => rmEx(2), 'cA,cB', /removed Charlie Squat/],
                             ['reorder+add+remove', () => { moveEx(0, 1); addExToWorkout('cF'); rmEx(2); }, 'cB,cA,cF', /added Foxtrot Curl; removed Charlie Squat/]]) {
    await reset();
    await page.evaluate(() => startRW('r1')); await logSet();
    await page.evaluate(fn);
    msgs = await finish('no');
    check(`any-change prompt: ${label} without a switch shows the any-change prompt (and no switch prompt)`, msgs.length === 2 && isAny(msgs[1]) && re.test(msgs[1]) && !isSwap(msgs[1]), JSON.stringify(msgs));
    check(`any-change prompt: ${label}, "Keep original" leaves the routine untouched`, (await routine()) === JSON.stringify(R1));
    await reset();
    await page.evaluate(() => startRW('r1')); await logSet();
    await page.evaluate(fn);
    await finish('yes');
    check(`any-change prompt: ${label}, "Update routine" writes it back (${want})`, JSON.parse(await routine()).exercises.join() === want, await routine());
  }
  await reset();
  await page.evaluate(() => startRW('r1')); await logSet();
  msgs = await finish('yes');
  check('any-change prompt: set logging alone never prompts', msgs.length === 1, JSON.stringify(msgs));

  // 5) Several switches (including a chain B -> F -> G) -> exactly one prompt covering all; accept writes all in place.
  await reset();
  await page.evaluate(() => startRW('r1')); await logSet();
  await sw(0, 'cD'); await sw(2, 'cE'); await sw(1, 'cF'); await sw(1, 'cG');
  msgs = await finish('yes');
  check('swap prompt: multiple switches give a single prompt', msgs.length === 2, JSON.stringify(msgs));
  check('swap prompt: the one prompt lists every switch (chain shown as start -> end)', /Alpha Press → Delta Press/.test(msgs[1]) && /Bravo Row → Golf Curl/.test(msgs[1]) && /Charlie Squat → Echo Row/.test(msgs[1]) && !/Foxtrot/.test(msgs[1]), msgs[1]);
  check('swap prompt: accept applies every switch in its slot (D, G, E)', JSON.parse(await routine()).exercises.join() === 'cD,cG,cE', await routine());

  // 6) Edge cases: switching back cancels; switched-in then removed is a removal; switching an added exercise is an add.
  await reset();
  await page.evaluate(() => startRW('r1')); await logSet(); await sw(0, 'cD'); await sw(0, 'cA');
  msgs = await finish('yes');
  check('swap prompt: switch then switch back -> no prompt, routine untouched', msgs.length === 1 && (await routine()) === JSON.stringify(R1), JSON.stringify(msgs));
  for (const [label, fn, re] of [['switched-in exercise later removed', async () => { await sw(0, 'cD'); await page.evaluate(() => rmEx(0)); }, /^You removed Alpha Press\./],
                             ['switching an exercise added mid-workout', async () => { await page.evaluate(() => addExToWorkout('cF')); await sw(3, 'cG'); }, /^You added Golf Curl\./]]) {
    await reset();
    await page.evaluate(() => startRW('r1')); await logSet();
    await fn();
    msgs = await finish('no');
    check(`swap prompt: ${label} -> no switch prompt, just the any-change one; keep = routine untouched`, msgs.length === 2 && re.test(msgs[1]) && (await routine()) === JSON.stringify(R1), JSON.stringify(msgs));
  }
  await reset();
  await page.evaluate(() => startRW('r1')); await logSet(); await sw(0, 'cD'); await page.evaluate(() => addExToWorkout('cF'));
  await page.evaluate(() => finishW(true)); await page.waitForTimeout(250);
  check('swap prompt: auto-finish (nobody there) never prompts, routine untouched', (await page.evaluate(() => _cf.length)) === 0 && (await routine()) === JSON.stringify(R1) && (await page.evaluate(() => gH().length)) === 1);
  check('swap prompt: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}
async function bodyWeightMerge() {
  // Mr. Roni 2026-10-02 11:28pm: "Yes allow the body weight to be imported" (watch-client/BODY_WEIGHT_IMPORT_PROPOSAL.md).
  // The companion writes Health Connect weights into the cloud jk_bwlog/jk_bw; the phone's merge must keep them.
  const { page, ctx, errors } = await phone({ seed: { bw: 100, bwlog: [{ d: '2026-09-01', kg: 101 }, { d: '2026-09-10', kg: 100 }] }, now: SEP15 });
  await dbReady(page);
  const r = await page.evaluate(() => {
    const local = collectBackup();
    const imported = { ...local, jk_bwlog: [{ d: '2026-09-01', kg: 101 }, { d: '2026-09-10', kg: 100 }, { d: '2026-09-14', kg: 98.4 }], jk_bw: 98.4 };
    const push = mergeBackup(imported, local);                         // phone backs up over the import
    const clash = mergeBackup({ jk_bwlog: [{ d: '2026-09-10', kg: 97 }], jk_bw: 97 }, local);   // same date: phone wins
    const older = mergeBackup({ jk_bwlog: [{ d: '2026-08-01', kg: 105 }], jk_bw: 105 }, local);  // older import never becomes current
    const junk = mergeBackup({ jk_bwlog: [{ d: 'bad', kg: 5 }, { d: '2026-09-20', kg: 0 }, null] }, local);
    const none = mergeBackup({ jk_bw: 90 }, { jk_bw: 88 });            // no log anywhere: local-wins baseline
    return { push: [push.jk_bwlog.map(e => e.d + ':' + e.kg).join(','), push.jk_bw], clash: [clash.jk_bwlog.find(e => e.d === '2026-09-10').kg, clash.jk_bw],
      older: [older.jk_bwlog.length, older.jk_bw, older.jk_bwlog[0].d], junk: [junk.jk_bwlog.length, junk.jk_bw], none: [none.jk_bw, 'jk_bwlog' in none] };
  });
  check('bw merge: phone backup keeps the imported 09-14 entry and jk_bw follows it', r.push[0] === '2026-09-01:101,2026-09-10:100,2026-09-14:98.4' && r.push[1] === 98.4, JSON.stringify(r.push));
  check('bw merge: same date on both sides, the phone entry wins', r.clash[0] === 100 && r.clash[1] === 100, JSON.stringify(r.clash));
  check('bw merge: an older import is added to the log but never becomes the current weight', r.older[0] === 3 && r.older[1] === 100 && r.older[2] === '2026-08-01', JSON.stringify(r.older));
  check('bw merge: malformed cloud entries are dropped', r.junk[0] === 2 && r.junk[1] === 100, JSON.stringify(r.junk));
  check('bw merge: with no log on either side jk_bw keeps local-wins', r.none[0] === 88 && r.none[1] === false, JSON.stringify(r.none));
  // Pull path: cloudPullMerge-style write-back lands the import on this device and the app reads it.
  const pulled = await page.evaluate(() => {
    const m = mergeBackup({ ...collectBackup(), jk_bwlog: [...gBWlog(), { d: '2026-09-14', kg: 98.4 }], jk_bw: 98.4 }, collectBackup());
    Object.keys(m).forEach(k => localStorage.setItem(k, JSON.stringify(m[k])));
    return [gBW(), gBWlog().length];
  });
  check('bw merge: after a pull the phone reads the imported weight as current', pulled[0] === 98.4 && pulled[1] === 3, JSON.stringify(pulled));
  check('bw merge: no console errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}
async function androidBack() {
  // In-app Feedback #9 (@dad, 2026-10-09): Android hardware/gesture back on a non-home
  // tab should return Home instead of exiting the app. sp() pushes a history entry per
  // non-home switch; a popstate listener forces Home if the tab active when it fires isn't.
  const { page, ctx, errors } = await phone({});
  const activeTab = () => page.evaluate(() => ['home', 'routines', 'exercises', 'metrics', 'leaderboard'].find(id => document.getElementById('page-' + id).classList.contains('active')));
  await page.evaluate(() => sp('leaderboard'));
  await page.waitForTimeout(100);
  check('android back: switching to a non-home tab pushes a history entry', (await page.evaluate(() => history.state)).jkTab === 'leaderboard');
  const beforeUrl = page.url();
  await page.evaluate(() => history.back());
  await page.waitForTimeout(150);
  check('android back: back from a non-home tab lands on Home', await activeTab() === 'home', await activeTab());
  check('android back: no real navigation away from index.html', page.url() === beforeUrl && page.url().includes('index.html'), page.url());
  // Home itself never pushes an entry, so re-landing on Home from a tab switch or straight
  // navigation can't trap back in a loop; the stack only grows 1:1 with real tab visits.
  const len0 = await page.evaluate(() => history.length);
  for (let i = 0; i < 5; i++) {
    await page.evaluate(() => sp('routines'));
    await page.waitForTimeout(50);
    await page.evaluate(() => history.back());
    await page.waitForTimeout(100);
  }
  const len1 = await page.evaluate(() => history.length);
  check('android back: repeated tab -> back -> home cycles do not grow history unbounded', len1 - len0 <= 1, `${len0} -> ${len1}`);
  check('android back: ends back on Home after the repeated cycles', await activeTab() === 'home', await activeTab());
  const len2 = await page.evaluate(() => history.length);
  await page.evaluate(() => sp('home'));
  await page.waitForTimeout(80);
  check('android back: Home does not push its own history entry', await page.evaluate(() => history.length) === len2);
  // Full-app QA sweep 2026-10-13: a full-screen overlay (achFull etc.) sits above nav and has its
  // own close button. Before the guard, back on a non-home tab with the overlay open silently
  // activated Home behind it (nav indicator moved, renderHome() ran) while the still-visible
  // overlay never changed -- the tab you were looking at was gone from under you with no visible
  // sign, and a second back (history entry already consumed) had nothing left to undo.
  await page.evaluate(() => sp('metrics'));
  await page.waitForTimeout(80);
  await page.evaluate(() => openAch());
  await page.waitForTimeout(80);
  await page.evaluate(() => history.back());
  await page.waitForTimeout(150);
  // Adversarial pass 4 (2026-10-14): back no longer leaves the overlay open (that swallowed the press, and the next one
  // closed the app). It closes the overlay, the way its backdrop/X does, and still never switches the tab under it.
  check('android back: with a full-screen overlay open, back closes it and does not switch tabs underneath it',
    await activeTab() === 'metrics' && await page.evaluate(() => !document.getElementById('achFull').classList.contains('open')));
  await page.evaluate(() => closeAch());
  check('android back: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}
// ── Cardio/hold PR badge after Edit Workout (2026-10-08, tasks/2026-10-08-pr-badge-cardio-hold-repair.md) ─────────
// Reported: a run edited to 7:24/mi kept its "7:00" PR badge in the day popup. saveWE now rebuilds cardio/hold PRs
// (prSets, prCount, jk_cardioPR/jk_holdPR) for the cardio/hold exercises an edit touched; weight lifts are untouched.
const RUN = 'bi_run_outdoor';
const chPS = (exId, ei, weight, reps) => ({ exId, ei, si: 0, weight, reps });
const plank = sec => ({ exId: 'Plank', name: 'Plank', muscle: 'abdominals', tracking: 'duration', sets: [{ weight: sec, reps: 0, done: true }] });
function chSeed() {
  const W0 = { ...wk('2026-09-05', [ex('Run', [[1, 7.1]], 'distance')]), id: 'wrun0', prCount: 1, prSets: [chPS(RUN, 0, 1, 7.1)] };
  const W1 = { ...wk('2026-09-10', [ex('Barbell Bench Press', [[185, 5]]), ex('Run', [[1, 7]], 'distance')]), id: 'wrun1', prCount: 2 };
  W1.prSets = [chPS('Barbell_Bench_Press_-_Medium_Grip', 0, W1.exercises[0].sets[0].weight, 5), chPS(RUN, 1, 1, 7)];
  const P0 = { ...wk('2026-09-06', [plank(50)]), id: 'wpl0', prCount: 1, prSets: [chPS('Plank', 0, 50, 0)] };
  const P1 = { ...wk('2026-09-11', [plank(60)]), id: 'wpl1', prCount: 1, prSets: [chPS('Plank', 0, 60, 0)] };
  const prs = { 'Barbell_Bench_Press_-_Medium_Grip': { weight: W1.exercises[0].sets[0].weight, reps: 5, date: W1.date } };
  const cardioPR = { [RUN]: { dist: 1, time: 7, date: W1.date, maxDist: 1, maxDate: W0.date } };
  const holdPR = { Plank: { sec: 60, date: P1.date } };
  return { hist: [W0, P0, W1, P1], prs, cardioPR, holdPR };
}
const chState = page => page.evaluate(() => ({ hist: gH(), prs: localStorage.getItem('jk_prs'), cardio: gCardioPR(), hold: gHoldPR(),
  cut: localStorage.getItem('jk_prRepair'), flag: localStorage.getItem(CH_REPAIR_FLAG) }));
const dayText = (page, ds) => page.evaluate(ds => { openDay(ds); const t = document.getElementById('dayContent').textContent; cm('dayModal'); return t; }, ds);
// Edit Workout through the real modal: open, type into the box, tap Save Changes.
async function weEdit(page, wid, sel, value) {
  await page.evaluate(wid => openWE(wid), wid); await page.waitForTimeout(100);
  await page.locator(`#weContent input[oninput^="${sel}"]`).fill(value);
  await page.locator('#weModal button[onclick="saveWE()"]').click(); await page.waitForTimeout(150);
}
async function cardioHoldEdit() {
  // (a) the exact report: the run is still the PR after the edit -> badge shows the edited pace.
  {
    const solo = { ...wk('2026-09-10', [ex('Run', [[1, 7]], 'distance')]), id: 'wsolo', prCount: 1, prSets: [chPS(RUN, 0, 1, 7)] };
    const { page, ctx, errors } = await phone({ seed: { hist: [solo], cardioPR: { [RUN]: { dist: 1, time: 7, date: solo.date, maxDist: 1, maxDate: solo.date } } }, now: SEP15 });
    const t0 = await dayText(page, '2026-09-10');
    check('cardio edit: seeded day popup shows the 7:00/mi PR', t0.includes('7:00/mi'), t0);
    await weEdit(page, 'wsolo', "weUpd(0,0,'reps'", '7.24');
    const t1 = await dayText(page, '2026-09-10'), st = await chState(page), w = st.hist[0];
    check('cardio edit: run edited to 7:24 -> day popup shows 7:24/mi, not 7:00', t1.includes('1 mi · 7:24/mi') && !t1.includes('7:00'), t1);
    check('cardio edit: prSets/prCount follow the edit (still 1 PR, 7.4 min)', w.prCount === 1 && w.prSets.length === 1 && Math.abs(w.prSets[0].reps - 7.4) < 1e-9, JSON.stringify(w.prSets));
    check('cardio edit: jk_cardioPR record now 1 mi in 7.4 min, stamped repaired', Math.abs(st.cardio[RUN].time - 7.4) < 1e-9 && st.cardio[RUN].dist === 1 && !!st.cardio[RUN].repaired, JSON.stringify(st.cardio[RUN]));
    check('cardio edit (solo): no page errors', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
  // Slower than an older run -> no longer a PR: star gone, record falls back to the older run; faster again -> back.
  const seed = chSeed();
  const { page, ctx, errors } = await phone({ seed, now: SEP15 });
  const s0 = await chState(page);
  check('cardio edit: consistent seed is left alone by the one-shot repair (flag set, nothing changed)', JSON.stringify(s0.hist) === JSON.stringify(seed.hist) && JSON.parse(s0.flag).exIds === 0 && s0.cut === null, s0.flag);
  await weEdit(page, 'wrun1', "weUpd(1,0,'reps'", '7.24');
  let t = await dayText(page, '2026-09-10'), st = await chState(page), w = st.hist.find(x => x.id === 'wrun1');
  check('cardio edit: run edited 7:00 -> 7:24 (slower than the 7:06 on 9/5) -> no run star, no 7:00 in the popup', !t.includes('7:00') && !t.includes('/mi') && t.includes('★ 1 PR'), t);
  check('cardio edit: prCount 2 -> 1, prSets keeps the bench entry only', w.prCount === 1 && w.prSets.length === 1 && w.prSets[0].exId === 'Barbell_Bench_Press_-_Medium_Grip', JSON.stringify(w.prSets));
  check('cardio edit: record falls back to the 9/5 run (7.1 min)', st.cardio[RUN].time === 7.1 && !!st.cardio[RUN].repaired, JSON.stringify(st.cardio[RUN]));
  check('cardio edit: bench record untouched', st.prs === JSON.stringify(seed.prs));
  await weEdit(page, 'wrun1', "weUpd(1,0,'reps'", '6.50');
  t = await dayText(page, '2026-09-10'); st = await chState(page); w = st.hist.find(x => x.id === 'wrun1');
  check('cardio edit: edited faster (6:50) -> PR again, popup shows 6:50/mi', t.includes('1 mi · 6:50/mi') && w.prCount === 2 && w.prSets.length === 2, t);
  check('cardio edit: record follows (6:50)', Math.abs(st.cardio[RUN].time - (6 + 50 / 60)) < 1e-9, JSON.stringify(st.cardio[RUN]));
  check('cardio edit: older 9/5 run entry unchanged', JSON.stringify(st.hist.find(x => x.id === 'wrun0')) === JSON.stringify(seed.hist[0]));
  // Timed hold: 60s edited to 45s (shorter than the 50s on 9/6) -> no star, record back to 50s; then 70s -> PR 1:10.
  await weEdit(page, 'wpl1', "weUpd(0,0,'weight'", '45');
  t = await dayText(page, '2026-09-11'); st = await chState(page); w = st.hist.find(x => x.id === 'wpl1');
  check('hold edit: plank 60s -> 45s -> no PR star, no "1:00 hold" in the popup', !t.includes('hold') && !t.includes('★') && w.prCount === 0 && w.prSets.length === 0, t);
  check('hold edit: jk_holdPR back to the 50s hold, stamped repaired', st.hold.Plank.sec === 50 && !!st.hold.Plank.repaired, JSON.stringify(st.hold.Plank));
  await weEdit(page, 'wpl1', "weUpd(0,0,'weight'", '70');
  t = await dayText(page, '2026-09-11'); st = await chState(page);
  check('hold edit: 70s -> PR again, popup shows 1:10 hold, record 70s', t.includes('1:10 hold') && st.hold.Plank.sec === 70, t);
  // Sync: the old cloud copy (7:00 / 60s records) can't come back over the repaired ones; a later real PR still wins.
  const m = await page.evaluate(([RUN]) => {
    const local = collectBackup();
    const stale = mergeBackup({ jk_cardioPR: { [RUN]: { dist: 1, time: 6, date: '2026-09-10T18:00:00.000Z', maxDist: 3, maxDate: '2026-09-01T18:00:00.000Z' } }, jk_holdPR: { Plank: { sec: 999, date: '2026-09-11T18:00:00.000Z' } } }, local);
    const later = new Date(Date.now() + 864e5).toISOString();
    const fresh = mergeBackup({ jk_cardioPR: { [RUN]: { dist: 1, time: 6, date: later } }, jk_holdPR: { Plank: { sec: 120, date: later } } }, local);
    return { stale: [stale.jk_cardioPR[RUN].time, stale.jk_holdPR.Plank.sec], fresh: [fresh.jk_cardioPR[RUN].time, fresh.jk_holdPR.Plank.sec] };
  }, [RUN]);
  check('cardio/hold merge: a stale cloud record (faster/longer, older than the repair) loses to the repaired one', Math.abs(m.stale[0] - (6 + 50 / 60)) < 1e-9 && m.stale[1] === 70, JSON.stringify(m.stale));
  check('cardio/hold merge: a record set after the repair still wins the normal way', m.fresh[0] === 6 && m.fresh[1] === 120, JSON.stringify(m.fresh));
  check('cardio/hold edit: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}
async function weightEditUnchanged() {
  // (c) weekly review #11 (2026-10-26): a weight-lift edit now repairs its own PR too, same
  // as cardio/hold has done since 2026-10-08 -- chTouched used to only ever look at
  // cardio/hold exIds, so fixing bench 185 -> 190 here used to leave the stale 185 lb PR
  // standing forever. A save that doesn't touch any exercise's own sets/tracking/position
  // (a rename) still fires nothing, same as before.
  const seed = chSeed();
  const { page, ctx, errors } = await phone({ seed, now: SEP15 });
  await page.evaluate(() => { window._chCalls = []; const orig = commitHistRepair; window.commitHistRepair = (h, ids, at) => { _chCalls.push([...ids]); return orig(h, ids, at); }; });
  await weEdit(page, 'wrun1', "weUpd(0,0,'weight'", '190');
  const a = await chState(page), w = a.hist.find(x => x.id === 'wrun1'), w0 = seed.hist.find(x => x.id === 'wrun1');
  check('weight edit: bench 185 -> 190 saved to history', Math.round(w.exercises[0].sets[0].weight * LB) === 190, String(w.exercises[0].sets[0].weight * LB));
  check('weekly review #11: a weight-lift edit now fires a repair call for that exercise', JSON.stringify(await page.evaluate(() => _chCalls)) === JSON.stringify([['Barbell_Bench_Press_-_Medium_Grip']]), JSON.stringify(await page.evaluate(() => _chCalls)));
  const bench = JSON.parse(a.prs)['Barbell_Bench_Press_-_Medium_Grip'];
  check('weekly review #11: the bench PR record itself is re-derived to 190 lb, stamped repaired (no longer stuck at 185)', Math.round(bench.weight * LB) === 190 && !!bench.repaired, JSON.stringify(bench));
  check('weight edit: the workout\'s own prSets entry for bench follows the correction too', Math.round(w.prSets.find(p => p.exId.includes('Bench')).weight * LB) === 190, JSON.stringify(w.prSets));
  check('weight edit: prCount unchanged here (bench was, and still is, the only PR either way)', w.prCount === w0.prCount, `${w.prCount} vs ${w0.prCount}`);
  check('weight edit: totalVolume recomputed as before (190 x 5)', Math.round(w.totalVolume * LB) === 950, String(w.totalVolume));
  // A save that changes nothing about the exercises (name only) still fires no repair; touching the run calls it for the run only.
  await page.evaluate(() => { window._chCalls = []; openWE('wrun1'); document.getElementById('weName').value = 'Renamed'; saveWE(); });
  check('weight edit: rename-only save fires no repair', (await page.evaluate(() => _chCalls.length)) === 0);
  await weEdit(page, 'wrun1', "weUpd(1,0,'reps'", '7.05');
  const calls = await page.evaluate(() => _chCalls);
  check('mixed workout: editing the run repairs the run only (bench not passed in, since bench itself didn\'t change this time)', calls.length === 1 && calls[0].join() === RUN, JSON.stringify(calls));
  check('weight edit: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}
async function cardioHoldBackfill() {
  // (b) History as the old Edit Workout left it: sets edited, badges/records not. W1's run 7:00 -> 7:24 (prSets/record say 7:00),
  // P1's plank 60s -> 45s (prSets/record say 60s). The one-shot fixes both on launch, once, and nothing else.
  const seed = chSeed();
  seed.hist[2].exercises[1].sets[0].reps = 7.4;
  seed.hist[3].exercises[0].sets[0].weight = 45;
  const okRow = { ...wk('2026-09-12', [ex('Rowing', [[2, 9]], 'distance', 'row_erg')]), id: 'wrow', prCount: 1, prSets: [chPS('row_erg', 0, 2, 9)] };
  seed.hist.push(okRow); seed.cardioPR.row_erg = { dist: 2, time: 9, date: okRow.date, maxDist: 2, maxDate: okRow.date };
  const { page, ctx, errors } = await phone({ seed, now: SEP15 });
  const a = await chState(page), w1 = a.hist.find(x => x.id === 'wrun1'), p1 = a.hist.find(x => x.id === 'wpl1');
  const t = await dayText(page, '2026-09-10'), tp = await dayText(page, '2026-09-11');
  check('backfill: stale 7:00 run badge gone from the day popup (7:24 is slower than the 7:06 on 9/5)', !t.includes('7:00') && !t.includes('/mi') && t.includes('★ 1 PR'), t);
  check('backfill: W1 prCount 2 -> 1, bench prSets entry kept', w1.prCount === 1 && w1.prSets.length === 1 && w1.prSets[0].exId === 'Barbell_Bench_Press_-_Medium_Grip', JSON.stringify(w1.prSets));
  check('backfill: run record 7:00 -> the 9/5 7.1 min run, stamped repaired', a.cardio[RUN].time === 7.1 && !!a.cardio[RUN].repaired, JSON.stringify(a.cardio[RUN]));
  check('backfill: stale 1:00 plank badge gone, record back to 50s', !tp.includes('hold') && p1.prCount === 0 && a.hold.Plank.sec === 50 && !!a.hold.Plank.repaired, tp + JSON.stringify(a.hold));
  check('backfill: healthy cardio exercise (rower) and its workout untouched', JSON.stringify(a.cardio.row_erg) === JSON.stringify(seed.cardioPR.row_erg) && JSON.stringify(a.hist.find(x => x.id === 'wrow')) === JSON.stringify(okRow));
  check('backfill: weight records untouched', a.prs === JSON.stringify(seed.prs));
  check('backfill: flag set, records the 2 exercises it fixed', JSON.parse(a.flag).exIds === 2, a.flag);
  // Once: a second launch changes nothing; with the flag cleared it finds nothing left to fix and says so.
  await page.reload(); await page.waitForTimeout(300);
  const b = await chState(page);
  check('backfill: second launch changes nothing', JSON.stringify(b.hist) === JSON.stringify(a.hist) && JSON.stringify(b.cardio) === JSON.stringify(a.cardio) && JSON.stringify(b.hold) === JSON.stringify(a.hold));
  const logs = []; page.on('console', m => { if (m.text().includes('[repair] cardio/hold')) logs.push(m.text()); });
  await page.evaluate(() => localStorage.removeItem(CH_REPAIR_FLAG)); await page.reload(); await page.waitForTimeout(300);
  const c = await chState(page);
  check('backfill: re-run without the flag is a no-op (idempotent) and logs "nothing to fix"', JSON.stringify(c.hist) === JSON.stringify(a.hist) && !!c.flag && logs.some(l => l.includes('nothing to fix')), logs.join(' | '));
  // Restore the stale copy (login restore clears the flag): the next launch fixes it again and logs it.
  await page.evaluate(seed => { applyBundle({ jk_hist: seed.hist, jk_prs: seed.prs, jk_cardioPR: seed.cardioPR, jk_holdPR: seed.holdPR, jk_prof: { name: 'Tester', username: '@tester', code: '@tester' }, jk_settings: { wUnit: 'lb' } }, { wipe: true });
    localStorage.setItem('jk_appVersion', APP_VERSION); }, seed);
  check('backfill: applyBundle clears the one-shot flag', (await page.evaluate(() => localStorage.getItem(CH_REPAIR_FLAG))) === null);
  await page.reload(); await page.waitForTimeout(300);
  const d = await chState(page);
  check('backfill: restored stale copy is fixed again on the next launch, logged via [repair]', d.hist.find(x => x.id === 'wrun1').prCount === 1 && d.cardio[RUN].time === 7.1 && d.hold.Plank.sec === 50 && logs.some(l => l.includes('stale after edits')), logs.join(' | '));
  check('backfill: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}
// Adversarial pass 2 (2026-10-13): each suite is one real bug found by attacking local main, fixed, guarded here.
const cex = [1, 2, 3].map(i => ({ id: 'cex' + i, name: 'Ex ' + i, muscle: 'chest', equip: 'barbell', tracking: 'weight_reps', category: 'strength', notes: '', images: [], _c: true }));
const routines = [{ id: 'r1', name: 'Push', desc: '', exercises: ['cex1', 'cex2', 'cex3'] }, { id: 'r2', name: 'Pull', desc: '', exercises: ['cex2'] }];
const fill = page => page.evaluate(() => { let c = 'x'.repeat(1 << 20), i = 0; while (c.length > 16) { try { localStorage.setItem('fill' + i, c); i++; } catch (e) { c = c.slice(c.length / 2); } } });
const unfill = page => page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('fill')).forEach(k => localStorage.removeItem(k)));
const toasts = page => page.evaluate(() => [...document.querySelectorAll('.toast')].map(t => t.textContent).join(' | '));
async function adv2StartOverOpen() {
  // 1. Start Workout -> a routine from Home while a workout is open overwrote it silently (logged sets gone).
  const { page, ctx, errors } = await phone({ seed: { cex, routines } });
  await page.evaluate(() => { startRW('r1'); aw.exercises[0].sets[0] = { weight: 100, reps: 5, done: true }; saveAW(); sp('home'); });
  const id0 = await page.evaluate(() => aw.id);
  await page.locator('#page-home button:has-text("Start Workout")').first().tap();
  await page.locator('#qsRoutines .rc').first().tap();
  await page.waitForTimeout(200);
  const q = await page.evaluate(() => ({ open: document.getElementById('confirmModal').classList.contains('open'), msg: document.getElementById('cfMsg').textContent, id: aw.id, set: aw.exercises[0].sets[0] }));
  check('adv2 start-over-open: starting another workout asks first, naming the logged sets', q.open && /in progress \(1 set logged\)/.test(q.msg), q.msg);
  check('adv2 start-over-open: nothing replaced while asking', q.id === id0 && q.set.done && q.set.reps === 5, JSON.stringify(q));
  await page.locator('#cfCancel').tap(); await page.waitForTimeout(150);
  const k = await page.evaluate(() => ({ id: aw.id, sets: aw.exercises[0].sets[0].reps, saved: JSON.parse(localStorage.getItem('jk_activeWorkout')).aw.id }));
  check('adv2 start-over-open: "Keep it" keeps the open workout, in memory and on disk', k.id === id0 && k.sets === 5 && k.saved === id0, JSON.stringify(k));
  // Same guard on every other Start: empty, calendar day, suggestion group.
  for (const [nm, fn] of [['empty', 'startEmpty()'], ['calendar day', "startEmptyOn('2026-10-01')"], ['suggestion', "startGroupWorkout('chest')"]]) {
    await page.evaluate(fn => eval(fn), fn); await page.waitForTimeout(80);
    const o = await page.evaluate(() => ({ open: document.getElementById('confirmModal').classList.contains('open'), id: aw.id }));
    check(`adv2 start-over-open: ${nm} start asks too and replaces nothing`, o.open && o.id === id0, JSON.stringify(o));
    await page.evaluate(() => _cfDone(false)); await page.waitForTimeout(50);
  }
  // "Discard & start" does what it says: the old one is gone, the new one runs.
  await page.evaluate(() => startRW('r2')); await page.waitForTimeout(80);
  await page.evaluate(() => document.getElementById('cfOk').click()); await page.waitForTimeout(200);
  const d = await page.evaluate(() => ({ name: aw.name, id: aw.id, page: document.querySelector('.page.active').id, hist: gH().length }));
  check('adv2 start-over-open: "Discard & start" starts the new workout, nothing saved to history', d.name === 'Pull' && d.id !== id0 && d.page === 'page-active' && d.hist === 0, JSON.stringify(d));
  // No workout open: Start runs at once, no question.
  await page.evaluate(() => { clearAW(); aw = null; startRW('r1'); });
  check('adv2 start-over-open: with no workout open, Start starts at once', await page.evaluate(() => aw && aw.name === 'Push' && !document.getElementById('confirmModal').classList.contains('open')));
  check('adv2 start-over-open: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}
async function adv2StorageFull() {
  // 2. Finish on a full phone: "Workout complete" was shown while the workout was in neither history nor the saved session.
  const { page, ctx, errors } = await phone({ seed: { cex, routines, hist: [wk('2026-09-10', [ex('Ex 1', [[100, 5]], 'weight_reps', 'cex1')])], prs: { cex1: { weight: 100 / LB, reps: 5, date: '2026-09-10T18:00:00.000Z' } } } });
  await page.evaluate(() => { startRW('r1'); aw.exercises[0].sets[0] = { weight: 200 / 2.20462, reps: 5, done: true }; saveAW(); });
  const prs0 = await page.evaluate(() => localStorage.getItem('jk_prs'));
  await fill(page);
  await page.evaluate(() => finishW(true)); await page.waitForTimeout(200);
  const f = await page.evaluate(() => ({ aw: !!aw, hist: gH().length, saved: !!localStorage.getItem('jk_activeWorkout'), summary: document.getElementById('fsModal').classList.contains('open'), page: document.querySelector('.page.active').id, prs: localStorage.getItem('jk_prs') }));
  check('adv2 storage full: Finish that cannot store the workout keeps it open (memory + saved session), no summary', f.aw && f.hist === 1 && f.saved && !f.summary, JSON.stringify(f));
  check('adv2 storage full: says plainly it was NOT saved', /NOT saved/.test(await toasts(page)), await toasts(page));
  check('adv2 storage full: PR records left as they were before the failed Finish', f.prs === prs0, f.prs);
  await unfill(page);
  await page.evaluate(() => finishW(true)); await page.waitForTimeout(200);
  const g = await page.evaluate(() => ({ aw: !!aw, hist: gH().length, top: gH()[1] && gH()[1].sets, pr: Math.round(gPR().cex1.weight * 2.20462), prc: gH()[1] && gH()[1].prCount }));
  check('adv2 storage full: once space is freed, Finish again saves it once, with its PR', !g.aw && g.hist === 2 && g.top === 1 && g.pr === 200 && g.prc === 1, JSON.stringify(g));
  // Auto-finish hitting a full phone doesn't also claim "auto-finished".
  await page.evaluate(() => { startRW('r2'); aw.exercises[0].sets[0] = { weight: 50, reps: 5, done: true }; saveAW(); });
  await page.evaluate(() => document.querySelectorAll('.toast').forEach(t => t.remove()));
  await fill(page);
  await page.evaluate(() => { awTouch = Date.now() - 31 * 60000; autoFinishStale(true); }); await page.waitForTimeout(200);
  const t = await toasts(page);
  check('adv2 storage full: auto-finish that cannot save keeps the workout and does not toast "auto-finished"', await page.evaluate(() => !!aw) && !/auto-finished/.test(t) && /NOT saved/.test(t), t);
  await unfill(page);
  // CSV import on a full phone said "Imported" and moved the PR records without the workouts.
  await page.evaluate(() => { clearAW(); aw = null; });
  const before = await page.evaluate(() => ({ h: localStorage.getItem('jk_hist'), p: localStorage.getItem('jk_prs') }));
  await fill(page);
  await page.evaluate(() => importWorkoutCsv('title,start_time,exercise_title,weight_lbs,reps\nBig,2026-08-01 10:00,Ex 1,400,5\n'));
  await page.waitForTimeout(300);
  const c = await page.evaluate(() => ({ h: localStorage.getItem('jk_hist'), p: localStorage.getItem('jk_prs') }));
  check('adv2 storage full: CSV import that cannot store history changes nothing and says so', c.h === before.h && c.p === before.p && /Import failed/.test(await toasts(page)), await toasts(page));
  await unfill(page);
  check('adv2 storage full: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}
async function adv2ReorderAtEnd() {
  // 3. Workout ended (watch / auto-finish / discard) with Reorder Exercises open: the list stayed over Home and a drag threw.
  for (const how of ['ended on the watch', 'auto-finished']) {
    const { page, ctx, errors } = await phone({ seed: { cex, routines } });
    await page.evaluate(() => { startRW('r1'); aw.exercises[0].sets[0] = { weight: 100, reps: 5, done: true }; saveAW(); openReorder(); });
    await page.waitForTimeout(150);
    const g = await page.locator('#reorderList .cdrag').nth(0).boundingBox();
    await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2); await page.mouse.down(); await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2 + 40, { steps: 4 });
    if (how === 'ended on the watch') await page.evaluate(() => liveCloseRemote(null, 'discarded', 'wear-1'));
    else await page.evaluate(() => { awTouch = Date.now() - 31 * 60000; autoFinishStale(true); });
    await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2 + 90, { steps: 4 }); await page.mouse.up();
    await page.waitForTimeout(200);
    check(`adv2 reorder open at workout end (${how}): list closes, finishing the drag throws nothing`, !(await page.evaluate(() => document.getElementById('reorderModal').classList.contains('open'))) && errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
  const { page, ctx, errors } = await phone({ seed: { cex, routines } });
  await page.evaluate(() => { startRW('r1'); openAEModal('workout'); });
  await page.waitForTimeout(150);
  await page.evaluate(() => liveCloseRemote(null, 'discarded', 'wear-1'));
  check('adv2 add-exercise picker open at workout end: closes with it', !(await page.evaluate(() => document.getElementById('aeModal').classList.contains('open'))) && errors.length === 0, errors.join(' | '));
  await ctx.close();
}
async function adv2CorruptHist() {
  // 4. A null workout / exercise / set in jk_hist (an imported file or cloud copy is written verbatim) threw on every boot.
  const good = wk('2026-09-10', [ex('Barbell Bench Press', [[185, 5]])]);
  const hist = [good, null, { ...wk('2026-09-11'), exercises: [null, { exId: 'Barbell_Squat', name: 'Barbell Squat', tracking: 'weight_reps', sets: [null, { weight: 100, reps: 5, done: true }] }] }];
  const { page, ctx, errors } = await phone({ seed: { hist }, now: SEP15 });
  for (const t of ['home', 'routines', 'exercises', 'metrics', 'leaderboard']) { await page.evaluate(t => sp(t), t); await page.waitForTimeout(100); }
  await page.evaluate(() => { openAch(); closeAch(); });
  const h = await page.evaluate(() => gH());
  check('adv2 corrupt history: every tab renders with null entries at all three levels, no errors', errors.length === 0, errors.join(' | ').slice(0, 300));
  check('adv2 corrupt history: real data around the nulls is kept', h.length === 2 && h[1].exercises.length === 1 && h[1].exercises[0].sets.length === 1 && h[1].exercises[0].sets[0].reps === 5, JSON.stringify(h).slice(0, 200));
  check('adv2 corrupt history: a healthy history is returned untouched (same object path, no copy)', await page.evaluate(() => { const a = [{ id: 'x', exercises: [{ sets: [{}] }] }]; return histClean(a) === a; }));
  // The import path that let it in: a backup file with a null workout.
  await page.evaluate(() => { applyBundle({ jk_hist: [null, { id: 'wi', name: 'I', date: '2026-09-12T18:00:00Z', exercises: [] }] }); });
  await page.reload(); await page.waitForTimeout(300);
  check('adv2 corrupt history: after importing a file with a null workout the app still boots clean', errors.length === 0 && await page.evaluate(() => gH().length === 1), errors.join(' | ').slice(0, 300));
  await ctx.close();
}
async function adv2SignOutMidWorkout() {
  // 5. Sign out mid-workout wiped the open workout (in no backup) under a "your workouts are backed up" message.
  const { page, ctx, errors } = await phone({ seed: { cex, routines } });
  await page.evaluate(() => { startRW('r1'); aw.exercises[0].sets[0] = { weight: 100, reps: 5, done: true }; saveAW(); sp('home'); signOut(); });
  await page.waitForTimeout(600);
  const s = await page.evaluate(() => ({ aw: !!aw, saved: !!localStorage.getItem('jk_activeWorkout'), prof: !!localStorage.getItem('jk_prof'), confirm: document.getElementById('confirmModal').classList.contains('open') }));
  check('adv2 sign out mid-workout: refused with a reason, workout and data untouched', s.aw && s.saved && s.prof && !s.confirm && /Finish or cancel your workout first/.test(await toasts(page)), JSON.stringify(s));
  check('adv2 sign out mid-workout: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}
async function adv2SignOutHung() {
  // 6. Sign out with a pending change on a hung connection: the pre-sign-out sync never answered and Sign out did nothing, ever.
  const { page, ctx, errors } = await phone({ seed: { lastCloudBackup: '2026-10-13' } });
  await page.evaluate(() => {
    const q = new Proxy({}, { get: (t, k) => k === 'then' ? (() => new Promise(() => {})) : (() => q) });
    SUPA = { from: () => q, rpc: () => q, auth: { signOut: () => Promise.resolve({}), getSession: () => Promise.resolve({ data: { session: null } }) }, channel() { const c = { on() { return c; }, subscribe() { return c; }, unsubscribe() {} }; return c; }, removeChannel() {} };
    _authUid = 'uid-test'; markDirty();
  });
  await page.clock.install();
  await page.evaluate(() => { signOut(); });
  await page.clock.runFor(10500); await page.waitForTimeout(100);
  const m = await page.evaluate(() => document.getElementById('confirmModal').classList.contains('open') && document.getElementById('cfMsg').textContent);
  check('adv2 sign out, hung network: the confirm still comes, warning the change has not reached the cloud', !!m && /NOT reached the cloud/.test(m), String(m));
  await page.evaluate(() => _cfDone(false));
  check('adv2 sign out, hung network: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}
async function adv2TabSpam() {
  // 7. Tab-tab-tab then back: one back went Home, and the next ones did nothing (one stale entry per tab visited).
  const { page, ctx, errors } = await phone({});
  const len0 = await page.evaluate(() => history.length);
  for (const t of ['routines', 'exercises', 'metrics', 'leaderboard']) { await page.locator('#nav-' + t).tap(); await page.waitForTimeout(60); }
  check('adv2 tab spam: four tab taps leave ONE history entry, not four', (await page.evaluate(() => history.length)) - len0 === 1, `${len0} -> ${await page.evaluate(() => history.length)}`);
  await page.evaluate(() => history.back()); await page.waitForTimeout(150);
  const st = await page.evaluate(() => ({ tab: document.querySelector('.page.active').id, state: history.state }));
  check('adv2 tab spam: back lands on Home with no tab entry left above it', st.tab === 'page-home' && st.state === null, JSON.stringify(st));
  await page.locator('#nav-metrics').tap(); await page.waitForTimeout(60);
  await page.evaluate(() => history.back()); await page.waitForTimeout(150);
  check('adv2 tab spam: a tab after that still gets back-to-Home', await page.evaluate(() => document.querySelector('.page.active').id === 'page-home'));
  check('adv2 tab spam: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}
// ---- Adversarial pass 3 (2026-10-13): multi-tab, platform update, friends, units, dates ----
const ADV3_CEX = [{ id: 'cex1', name: 'Bench', muscle: 'chest', equip: 'barbell', tracking: 'weight_reps', category: 'strength', notes: '', images: [], _c: true }];
const ADV3_R = [{ id: 'r1', name: 'Push', desc: '', exercises: ['cex1'] }];
async function adv3Tab(ctx) {
  const p = await ctx.newPage(), errors = [];
  p.on('pageerror', e => errors.push(String(e))); p.on('dialog', d => d.dismiss());
  await p.goto(URL);
  await p.waitForFunction(() => document.querySelector('nav') && document.querySelector('nav').style.display === 'flex');
  return { p, errors };
}
async function adv3TwoTabs() {
  // 1. Two tabs of the app on one device each kept their own copy of the open workout: every set logged
  // overwrote the other's saved copy, and when one finished, the other's extra sets were dropped as a duplicate.
  const { page: A, ctx, errors } = await phone({ seed: { cex: ADV3_CEX, routines: ADV3_R } });
  const tick = () => A.waitForTimeout(400);
  const prompt = pg => pg.waitForFunction(() => document.getElementById('confirmModal').classList.contains('open'));
  const log = (pg, reps) => pg.evaluate(reps => { aw.exercises[0].sets.push({ weight: 100 / 2.20462, reps, done: true }); saveAW(); }, reps);
  const reps = pg => pg.evaluate(() => aw ? aw.exercises[0].sets.filter(s => s.done).map(s => s.reps).join(',') : null);
  await A.evaluate(() => { startRW('r1'); aw.exercises[0].sets[0] = { ...aw.exercises[0].sets[0], weight: 100 / 2.20462, reps: 5, done: true }; saveAW(); });
  const { p: B, errors: errB } = await adv3Tab(ctx);
  await prompt(B); await B.evaluate(() => _cfDone(true)); await tick();   // "Resume your unfinished workout?" -> yes
  await log(B, 6); await tick();
  check('adv3 two tabs: a set logged in one tab shows up in the other', (await reps(A)) === '5,6', await reps(A));
  const spyW = pg => pg.evaluate(() => { window._aww = 0; const o = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k === 'jk_activeWorkout') _aww++; return o.call(this, k, v); }; });
  await spyW(A); await spyW(B); await A.evaluate(() => sap()); await B.evaluate(() => { aw.notes = 'n'; saveAW(); }); await A.waitForTimeout(600);
  const pp = [await A.evaluate(() => _aww), await B.evaluate(() => _aww)];
  check('adv3 two tabs: taking in the other tab\'s write never writes it back (no ping-pong between tabs)', pp[0] === 0 && pp[1] === 1, JSON.stringify(pp));
  await log(A, 7); await tick();
  const s1 = await B.evaluate(() => [aw.exercises[0].sets.filter(s => s.done).map(s => s.reps).join(','), S.g('activeWorkout').aw.exercises[0].sets.filter(s => s.done).map(s => s.reps).join(',')]);
  check("adv3 two tabs: logging in the other tab keeps both tabs' sets, in memory and saved", s1[0] === '5,6,7' && s1[1] === '5,6,7', JSON.stringify(s1));
  // A unit switched in one tab: the other still showed lb boxes but read what was typed in them as kg.
  check('adv3 two tabs: set box shows lb before the unit switch', (await A.locator('#wSession input.si').first().inputValue()) === '100');
  await B.evaluate(() => S.s('settings', { ...gSet(), wUnit: 'kg' })); await tick();
  check('adv3 two tabs: a unit switch in the other tab re-renders the open workout in kg', (await A.locator('#wSession input.si').first().inputValue()) === '45.4', await A.locator('#wSession input.si').first().inputValue());
  await B.evaluate(() => S.s('settings', { ...gSet(), wUnit: 'lb' })); await tick();
  await A.evaluate(() => finishW(true)); await tick();
  const b2 = await B.evaluate(() => ({ aw: !!aw, page: document.querySelector('.page.active').id, h: gH().map(w => w.exercises[0].sets.filter(s => s.done).map(s => s.reps).join(',')) }));
  check('adv3 two tabs: Finish in one tab saves every set from both tabs, once', b2.h.length === 1 && b2.h[0] === '5,6,7', JSON.stringify(b2));
  check('adv3 two tabs: ...and closes the workout in the other tab, saying so', !b2.aw && b2.page === 'page-home' && /finished in another window/.test(await toasts(B)), JSON.stringify(b2));
  await B.evaluate(() => { saveAW(); skipRest(); }); await tick();
  check('adv3 two tabs: the closed tab cannot bring the finished workout back', await A.evaluate(() => !S.g('activeWorkout') && gH().length === 1));
  // A workout started in one tab appears in the other (Return-to-workout bar), and Cancel in either ends it in both.
  await A.evaluate(() => { startRW('r1'); aw.exercises[0].sets[0] = { ...aw.exercises[0].sets[0], weight: 50, reps: 3, done: true }; saveAW(); }); await tick();
  const b3 = await B.evaluate(() => ({ same: !!aw && aw.id === S.g('activeWorkout').aw.id, bar: document.getElementById('resumeBar').classList.contains('show') }));
  check('adv3 two tabs: a workout started in one tab is open in the other, with the Return-to-workout bar', b3.same && b3.bar, JSON.stringify(b3));
  await B.evaluate(() => { cancelW(); }); await B.waitForTimeout(100); await B.evaluate(() => _cfDone(true)); await tick();
  const a3 = await A.evaluate(() => ({ aw: !!aw, page: document.querySelector('.page.active').id, saved: !!S.g('activeWorkout'), h: gH().length }));
  check('adv3 two tabs: Cancel in one tab ends the workout in the other too, nothing saved', !a3.aw && a3.page === 'page-home' && !a3.saved && a3.h === 1 && /cancelled in another window/.test(await toasts(A)), JSON.stringify(a3));
  // Declining "Resume?" in a newly opened tab must not kill the workout still open in the first one.
  await A.evaluate(() => { startRW('r1'); aw.exercises[0].sets[0] = { ...aw.exercises[0].sets[0], weight: 50, reps: 4, done: true }; saveAW(); }); await tick();
  const { p: C, errors: errC } = await adv3Tab(ctx);
  await prompt(C); await C.evaluate(() => _cfDone(false)); await tick();
  await log(A, 8); await tick();
  const a4 = await A.evaluate(() => ({ aw: !!aw && aw.exercises[0].sets.filter(s => s.done).map(s => s.reps).join(','), saved: !!S.g('activeWorkout') }));
  check('adv3 two tabs: declining Resume in a new tab leaves the workout open where it is being used', a4.aw === '4,8' && a4.saved, JSON.stringify(a4));
  const all = [...errors, ...errB, ...errC];
  check('adv3 two tabs: no page errors in any tab', all.length === 0, all.join(' | '));
  await ctx.close();
}
async function adv3SwUpdate() {
  // 2. A deployed update reloaded the app as soon as it arrived unless a workout was open -- over Edit Workout too.
  const h = [wk('2026-10-10', [ex('Barbell Bench Press', [[185, 5]])])];
  const { page, ctx, errors } = await phone({ seed: { hist: h } });
  const upd = () => page.evaluate(() => navigator.serviceWorker.dispatchEvent(new Event('controllerchange')));
  await page.evaluate(id => { window._mark = 1; openWE(id); document.getElementById('weName').value = 'Typed, not saved'; }, h[0].id);
  await upd(); await page.waitForTimeout(800);
  check('adv3 app update: never reloads over an open editor (Edit Workout keeps what was typed)', await page.evaluate(() => window._mark === 1 && document.getElementById('weName').value === 'Typed, not saved'));
  await page.evaluate(() => { cm('weModal'); sp('exercises'); document.getElementById('exSearch').focus(); });
  await upd(); await page.waitForTimeout(800);
  check('adv3 app update: nor while typing in a box', await page.evaluate(() => window._mark === 1));
  await page.evaluate(() => document.getElementById('exSearch').blur());
  await Promise.all([page.waitForEvent('load'), upd()]);
  check('adv3 app update: applies once nothing is open', await page.evaluate(() => window._mark === undefined));
  check('adv3 app update: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}
async function adv3FakeFriends(page) {
  await page.evaluate(() => {
    window.__fk = { rows: [{ id: 1, from_code: '@pal', to_code: '@tester', status: 'accepted' }], delFail: false, selDelays: [], sel: 0 };
    const q = table => { const b = { _op: 'select',
      select() { return b; }, or() { return b; }, eq() { return b; }, in() { return b; },
      delete() { b._op = 'delete'; return b; }, update() { b._op = 'update'; return b; },
      then(res) {
        const fk = window.__fk;
        if (b._op === 'delete') { if (fk.delFail) return res({ data: null, error: { message: 'Failed to fetch' } }); fk.rows = []; return res({ data: null, error: null }); }
        if (table === 'friend_requests') { const snap = JSON.parse(JSON.stringify(fk.rows)); return setTimeout(() => res({ data: snap, error: null }), fk.selDelays[fk.sel++] || 0); }
        res({ data: [], error: null });
      } }; return b; };
    SUPA = { from: q, rpc: async (fn, a) => ({ data: (a.p_codes || []).map(c => ({ code: c, name: c.slice(1), username: c })), error: null }),
      channel() { const c = { on() { return c; }, subscribe() { return c; }, unsubscribe() {} }; return c; }, removeChannel() {} };
    _authUid = 'uid-test'; syncMe = async () => {};
  });
}
async function adv3FriendRemove() {
  // 3. Remove Friend with no connection said "Removed" (supabase-js returns the error, it doesn't throw);
  // and a friends refresh that started before a Remove and answered after it put the friend back.
  const { page, ctx, errors } = await phone({ seed: { closeBuddies: ['@pal'] } });
  await adv3FakeFriends(page);
  await page.evaluate(() => refreshFriends());
  const codes = () => page.evaluate(() => friendSrc().map(f => f.code).join(','));
  check('adv3 friends: fake friend list loads', (await codes()) === '@pal', await codes());
  await page.evaluate(() => { __fk.delFail = true; return rmFr('@pal'); });
  const t = await toasts(page);
  check('adv3 friends: a Remove that never reached the server says so, not "Removed"', /Could not remove/.test(t) && !/Removed/.test(t), t);
  check('adv3 friends: ...and keeps the friend and their close-buddy star', (await codes()) === '@pal' && await page.evaluate(() => gCB().includes('@pal')));
  await page.evaluate(() => { __fk.delFail = false; __fk.sel = 0; __fk.selDelays = [400, 0]; refreshFriends(); });   // slow refresh in flight
  await page.evaluate(() => rmFr('@pal'));
  await page.waitForTimeout(700);
  check('adv3 friends: a refresh that started before the Remove cannot put the friend back', (await codes()) === '' && await page.evaluate(() => !JSON.parse(localStorage.getItem('jk_friendsCache') || '[]').length), await codes());
  check('adv3 friends: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}
async function friendLastFiveAndExNotes() {
  // Mr. Roni, 2026-09-23: friends' workouts show only the last five (no history browsing); wd stays 30 days for the month compare.
  // Mr. Roni, 2026-11-24: an exercise's saved Notes show in the exercise info popup next to How to perform.
  const day = n => new Date(Date.now() - n * 86400000).toISOString();
  const wd = [0, 1, 2, 3, 4, 5, 6].map(n => ({ name: 'W' + n, date: day(n), vol: 100, sets: 1, ex: [{ id: 'cex1', n: 'Bench', t: 'weight_reps', sets: [{ w: 50, r: 5 }] }] }));
  const friends = [{ id: '@pal', code: '@pal', name: 'Pal', username: '@pal', pending: false, wd, days: wd.map(w => w.date.slice(0, 10)) }];
  const cex = [{ id: 'cexN1', name: 'Noted Lift', muscle: 'chest', equip: 'other', tracking: 'weight_reps', category: 'strength', notes: 'Pause 1s at the chest', assist: false, durUnit: 'sec', images: [], _c: true }];
  const { page, ctx, errors } = await phone({ seed: { cex, friends } });
  await page.evaluate(() => openFriend('@pal')); await page.waitForTimeout(100);
  const rows = await page.evaluate(() => [...document.querySelectorAll('#fpContent .wli')].map(e => e.textContent.trim().slice(0, 3)));
  check('friends last five: profile lists exactly 5 workouts, newest first', rows.length === 5 && rows[0].startsWith('W0') && rows[4].startsWith('W4'), JSON.stringify(rows));
  check('friends last five: list title says last 5', await page.evaluate(() => /Last 5 workouts/.test(document.getElementById('fpContent').textContent)));
  await page.evaluate(() => openFriendWorkout('@pal', 5)); await page.waitForTimeout(100);
  check('friends last five: the 6th workout cannot be opened by index', await page.evaluate(() => !/W5/.test(document.getElementById('fpContent').innerHTML.split('blk-t')[0] || '') && !document.querySelector('#fpContent button[onclick^="copyFriendWorkout"]')));
  await page.evaluate(d => openFriendDay('@pal', dayKey(d)), wd[6].date); await page.waitForTimeout(100);
  check('friends last five: tapping an older calendar day explains the limit', /Only the last 5 workouts/.test(await toasts(page)));
  check('friends last five: month stats still use the full 30-day list', await page.evaluate(() => (personByCode('@pal').wd || []).length === 7));
  await page.evaluate(() => { cm('fpModal'); openExInfo('cexN1'); }); await page.waitForTimeout(150);
  const n = await page.evaluate(() => { const e = document.getElementById('exInfoNotes'); return e && e.textContent; });
  check('exercise info: saved Notes show in the popup', n === 'Pause 1s at the chest', String(n));
  check('exercise info: no "No instructions" line when Notes exist', await page.evaluate(() => !/No instructions available/.test(document.getElementById('exInfoModal')?.textContent || document.body.textContent)));
  await page.evaluate(() => { cm('exInfoModal'); openExInfo('Barbell_Bench_Press_-_Medium_Grip'); }); await page.waitForTimeout(150);
  check('exercise info: no Notes block on an exercise without notes', await page.evaluate(() => !document.getElementById('exInfoNotes')));
  check('friends last five / ex notes: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}
async function adv3CopyFriendWorkout() {
  // 4. "Copy to my workout" became "Save to my routines" (Mr. Roni, 2026-11-08): copying a
  // friend's workout no longer starts (or replaces) a live workout at all -- it only prompts
  // for a routine name and saves the exercises as a new routine, exactly like Save As New
  // Routine elsewhere in the app.
  const friends = [{ id: '@pal', code: '@pal', name: 'Pal', username: '@pal', pending: false, wd: [{ name: 'Pal Push', date: new Date().toISOString(), vol: 100, sets: 1, ex: [{ id: 'cex1', n: 'Bench', t: 'weight_reps', sets: [{ w: 50, r: 5 }] }] }] }];
  const { page, ctx, errors } = await phone({ seed: { cex: ADV3_CEX, friends, routines: ADV3_R } });
  await page.evaluate(() => openFriendWorkout('@pal', 0)); await page.waitForTimeout(50);
  await page.evaluate(() => copyFriendWorkout('@pal', 0)); await page.waitForTimeout(100);
  const cf = await page.evaluate(() => ({ open: document.getElementById('confirmModal').classList.contains('open'), msg: document.getElementById('cfMsg').textContent }));
  check('adv3 copy friend workout: asks to name a routine (no live-workout-replace confirm)', cf.open && cf.msg === 'Name this routine:', JSON.stringify(cf));
  await page.fill('#cfInput', 'Copied Push'); await page.evaluate(() => document.getElementById('cfOk').click()); await page.waitForTimeout(150);
  const t = await toasts(page);
  check('adv3 copy friend workout: toasts plain success when every exercise already resolved', t.includes('Saved as routine ✓') && !/added to your library/.test(t), t);
  const r = await page.evaluate(() => ({ aw: aw, fpOpen: document.getElementById('fpModal').classList.contains('open'), routines: gR() }));
  check('adv3 copy friend workout: no live workout gets started', r.aw == null, JSON.stringify(r.aw));
  check('adv3 copy friend workout: closes the friend-workout modal', r.fpOpen === false);
  const newRoutine = r.routines.find(x => x.name === 'Copied Push');
  check('adv3 copy friend workout: a new routine appears in Routines with the resolved exercise', !!newRoutine && JSON.stringify(newRoutine.exercises) === JSON.stringify(['cex1']), JSON.stringify(r.routines));
  check('adv3 copy friend workout: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}
async function adv3CopyFriendWorkoutRecreatesMissing() {
  // Mr. Roni, 2026-11-08: a friend's exercise the viewer doesn't have used to be silently
  // dropped ("skipped"). It must now be recreated as a custom exercise from the limited
  // shared payload (name + tracking only), and a repeated unresolved exercise within the
  // same copy must only create ONE custom exercise, not a near-dupe per occurrence.
  const friends = [{ id: '@pal', code: '@pal', name: 'Pal', username: '@pal', pending: false, wd: [{ name: 'Pal Pull', date: new Date().toISOString(), vol: 100, sets: 3, ex: [
    { id: 'cex1', n: 'Bench', t: 'weight_reps', sets: [{ w: 50, r: 5 }] },
    { id: '', n: 'Pal Special Curl', t: 'duration', sets: [{ sec: 30 }] },
    { id: '', n: 'Pal Special Curl', t: 'duration', sets: [{ sec: 40 }] },
  ] }] }];
  const { page, ctx, errors } = await phone({ seed: { cex: ADV3_CEX, friends, routines: ADV3_R } });
  await page.evaluate(() => copyFriendWorkout('@pal', 0)); await page.waitForTimeout(100);
  await page.fill('#cfInput', 'Copied Pull'); await page.evaluate(() => document.getElementById('cfOk').click()); await page.waitForTimeout(150);
  const t = await toasts(page);
  check('adv3 copy friend workout recreates missing: toasts the recreated-exercise count', /Saved as routine ✓ · 1 exercise added to your library/.test(t), t);
  const r = await page.evaluate(() => ({ cex: gCEx(), routines: gR() }));
  const matches = r.cex.filter(c => c.name === 'Pal Special Curl');
  check('adv3 copy friend workout recreates missing: creates exactly ONE custom exercise for the repeated unresolved name', matches.length === 1, JSON.stringify(r.cex));
  check('adv3 copy friend workout recreates missing: the recreated exercise matches the shared name + tracking', matches[0] && matches[0].tracking === 'duration', JSON.stringify(matches));
  check("adv3 copy friend workout recreates missing: the recreated exercise's id looks like a real custom exercise id", matches[0] && matches[0].id.startsWith('cex') && matches[0]._c === true, JSON.stringify(matches));
  const newRoutine = r.routines.find(x => x.name === 'Copied Pull');
  check('adv3 copy friend workout recreates missing: the new routine references both the resolved AND recreated exercise, deduped', !!newRoutine && JSON.stringify(newRoutine.exercises.slice().sort()) === JSON.stringify(['cex1', matches[0].id].sort()), JSON.stringify(newRoutine && newRoutine.exercises));
  check('adv3 copy friend workout recreates missing: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}
async function adv3UnitSwitchBW() {
  // 5. Switching lb -> kg in Profile and saving read the body-weight box (still in lb) as kg: 180 lb became
  // 180 kg. Any Save also logged a weigh-in for today even when the box wasn't touched.
  const kg = 180 / LB;
  const { page, ctx, errors } = await phone({ seed: { bw: kg, bwlog: [{ d: '2026-10-01', kg }] } });
  await page.evaluate(() => { openProf(); segPick(document.querySelector('#setUnitTog [data-v="kg"]')); });
  await page.evaluate(() => saveProf()); await page.waitForTimeout(300);
  const r = await page.evaluate(() => ({ bw: gBW(), u: wUnit(), log: gBWlog().length }));
  check('adv3 unit switch: lb -> kg keeps the same body weight (180 lb stays 81.6 kg)', Math.abs(r.bw - kg) < 0.01 && r.u === 'kg', JSON.stringify(r));
  check('adv3 unit switch: a Save that did not touch the box logs no weigh-in', r.log === 1, JSON.stringify(r));
  await page.evaluate(() => { openProf(); document.getElementById('bwInput').value = '80'; }); await page.evaluate(() => saveProf()); await page.waitForTimeout(300);
  const r2 = await page.evaluate(() => ({ bw: gBW(), log: gBWlog().length }));
  check('adv3 unit switch: a changed box is still saved, in the unit shown', r2.bw === 80 && r2.log === 2, JSON.stringify(r2));
  check('adv3 unit switch: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}
async function adv3BackdatedOrder() {
  // 6. A workout logged for a past calendar day was appended after newer ones, so Home listed it as the
  // latest and the next session pre-filled its old numbers. Editing a workout's date had the same effect.
  const hist = [wk('2026-10-10', [ex('Barbell Bench Press', [[185, 5]])])];
  const { page, ctx, errors } = await phone({ seed: { hist }, now: new Date('2026-10-13T12:00:00-06:00') });
  await page.evaluate(() => { startEmptyOn('2026-09-01'); const e = byId('Barbell_Bench_Press_-_Medium_Grip');
    aw.exercises.push({ exId: e.id, name: e.name, muscle: e.muscle, tracking: 'weight_reps', sets: [{ weight: 95 / 2.20462, reps: 5, done: true }] }); saveAW(); finishW(true); });
  await page.waitForTimeout(300);
  const r = await page.evaluate(() => ({ order: gH().map(w => dayKey(w.date)).join(','), seed: seedSets('Barbell_Bench_Press_-_Medium_Grip').map(s => Math.round(s.pw * 2.20462)).join(','), top: document.querySelector('#recentW .wli, #recentW > div') && document.querySelector('#recentW').textContent.replace(/\s+/g, ' ').slice(0, 40) }));
  check('adv3 backdated: a past-day workout goes into history in date order', r.order === '2026-09-01,2026-10-10', JSON.stringify(r));
  check('adv3 backdated: the next session still pre-fills the latest numbers (185, not 95)', r.seed === '185', JSON.stringify(r));
  check('adv3 backdated: Home lists the real latest workout first', /Oct 10/.test(r.top), JSON.stringify(r));
  const id = await page.evaluate(() => gH()[1].id);
  await page.evaluate(id => { openWE(id); document.getElementById('weDate').value = '2026-08-01'; saveWE(); }, id);
  const r2 = await page.evaluate(() => ({ order: gH().map(w => dayKey(w.date)).join(','), seed: seedSets('Barbell_Bench_Press_-_Medium_Grip').map(s => Math.round(s.pw * 2.20462)).join(',') }));
  check('adv3 backdated: moving a workout to an earlier date moves it in history too', r2.order === '2026-08-01,2026-09-01' && r2.seed === '95', JSON.stringify(r2));
  check('adv3 backdated: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}
async function adv3ImportDates() {
  // 7. CSV import: a date it could not read became NOW (29/09/2024 or 29.09.2024 imported as today), a
  // day-first file read 01/10 as January 10, and a bare 2024-09-29 landed on the day before (UTC midnight).
  const { page, ctx, errors } = await phone({ now: SEP15 });
  await dbReady(page);
  const run = csv => page.evaluate(async csv => { S.s('hist', []); S.s('prs', {}); await importWorkoutCsv(csv); return gH().map(w => w.name + '@' + dayKey(w.date)).join(','); }, csv);
  const H = 'title,start_time,exercise_title,weight_lbs,reps\n';
  let r = await run(H + 'A,29/09/2024 18:04,Barbell Bench Press,135,5\nB,01/10/2024 07:00,Barbell Bench Press,135,5\n');
  check('adv3 import dates: a day-first file reads 29/09 and 01/10 as Sep 29 and Oct 1', r === 'A@2024-09-29,B@2024-10-01', r);
  r = await run(H + 'A,29.09.2024 18:04,Barbell Bench Press,135,5\n');
  check('adv3 import dates: dotted day-first dates are read', r === 'A@2024-09-29', r);
  r = await run(H + 'A,2024-09-29,Barbell Bench Press,135,5\n');
  check('adv3 import dates: a bare YYYY-MM-DD is that local day', r === 'A@2024-09-29', r);
  r = await run(H + 'A,someday,Barbell Bench Press,135,5\nB,2024-09-29 10:00:00,Barbell Bench Press,135,5\n');
  const t = await toasts(page);
  check('adv3 import dates: an unreadable date is skipped and reported, never imported as today', r === 'B@2024-09-29' && /1 skipped \(date not readable\)/.test(t), r + ' / ' + t);
  r = await run(H + 'A,9/29/2024 6:04 PM,Barbell Bench Press,135,5\nB,1 Oct 2024, 07:00,Barbell Bench Press,135,5\n');
  check('adv3 import dates: US and Hevy-style dates still read as before', r === 'A@2024-09-29,B@2024-10-01', r);
  check('adv3 import dates: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}
// ---- Adversarial pass 4 (2026-10-14): cross-feature consistency + what passes 1-3 didn't reach ----
const state = page => page.evaluate(() => history.state);
const isOpen = (page, id) => page.evaluate(id => document.getElementById(id).classList.contains('open'), id);
const tabNow = page => page.evaluate(() => (document.querySelector('.page.active') || {}).id);
async function adv4BadgeUnits() {
  // 1. Badge ladders and bests were the only weights shown in lb to a kg user (Bench-Maxing "(lb): 135 / 225 / 315").
  const hist = [wk('2026-09-10', [ex('Barbell Bench Press', [[225, 1]]), ex('Barbell Squat', [[315, 1]]), ex('Barbell Deadlift', [[405, 1]])])];
  const { page, ctx, errors } = await phone({ seed: { hist, bw: 80, settings: { wUnit: 'kg' }, prof: { name: 'T', username: '@t', code: '@t', sex: 'male' } }, now: SEP15 });
  const r2 = await page.evaluate(() => { const b = computeBadges(), f = n => b.find(x => x.name === n);
    return { bench: f('Bench-Maxing').desc, leg: f('Leg-Maxing').desc, club: f('1000lb Club').desc, tiers: BADGE_DETAIL['Bench-Maxing'].tiers.map(t => t[1]).join(','), lifts: (f('Bench-Maxing').lifts || []).map(l => l.disp).join(',') }; });
  const noLb = s => !/\blb\b/.test(s.replace(/1000lb/g, ''));
  check('adv4 badge units: a kg user sees the bench ladder in kg', /\(kg\)/.test(r2.bench) && noLb(r2.bench), r2.bench);
  check('adv4 badge units: ...and the squat ladder', /\(kg\)/.test(r2.leg) && noLb(r2.leg), r2.leg);
  check('adv4 badge units: ...and his best lift (225 lb shows as 102 kg)', r2.lifts === '102 kg', r2.lifts);
  check('adv4 badge units: ...and the badge page tiers', /kg/.test(r2.tiers) && noLb(r2.tiers), r2.tiers);
  check('adv4 badge units: 1000lb Club progress in kg against 454 kg', /\d+ kg \/ 454 kg/.test(r2.club), r2.club);
  await page.evaluate(() => S.s('settings', { ...gSet(), wUnit: 'lb' }));
  const r3 = await page.evaluate(() => { const b = computeBadges(), f = n => b.find(x => x.name === n); return { bench: f('Bench-Maxing').desc, lifts: (f('Bench-Maxing').lifts || []).map(l => l.disp).join(','), club: f('1000lb Club').desc }; });
  check('adv4 badge units: an lb user still sees lb, same numbers as before', /\(lb\)/.test(r3.bench) && r3.lifts === '225 lb' && /945 lb \/ 1000 lb/.test(r3.club), JSON.stringify(r3));
  check('adv4 badge units: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}
async function adv4PlateUnit() {
  // 2. The plate calculator kept a 45 lb bar as "45" after a switch to kg, so 60 kg read "45 kg bar + 7.5 a side".
  const { page, ctx, errors } = await phone({});
  await page.evaluate(() => { openPlate(); document.getElementById('pcTarget').value = '135'; calcPlates(); cm('pcModal'); S.s('settings', { ...gSet(), wUnit: 'kg' }); openPlate(); });
  const r = await page.evaluate(() => ({ bar: document.getElementById('pcBar').value, tgt: document.getElementById('pcTarget').value, lbl: document.getElementById('pcBarLbl').textContent }));
  check('adv4 plate calc: after lb -> kg the bar is 20 kg, not "45"', r.bar === '20' && /kg/.test(r.lbl), JSON.stringify(r));
  check('adv4 plate calc: ...and the old lb target is cleared', r.tgt === '', JSON.stringify(r));
  await page.evaluate(() => { cm('pcModal'); document.getElementById('pcBar').value = '15'; openPlate(); });
  check('adv4 plate calc: a bar he set himself in the same unit is kept', (await page.evaluate(() => document.getElementById('pcBar').value)) === '15');
  check('adv4 plate calc: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}
async function adv4StreakDST() {
  // 3. The day streak stepped back 24 h from "now": the hour after the spring DST change skipped a day, the hour
  // before the fall one counted a day twice.
  let { page, ctx, errors } = await phone({ seed: { hist: [wk('2027-03-13', []), wk('2027-03-14', [])] }, now: new Date('2027-03-15T00:30:00-06:00') });
  let s = await page.evaluate(() => calcStreak(gH()));
  check('adv4 streak: 00:30 the day after spring-forward, trained the 2 days before -> 2', s === 2, String(s));
  check('adv4 streak (spring): no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
  ({ page, ctx, errors } = await phone({ seed: { hist: [wk('2027-11-06', []), wk('2027-11-07', [])] }, now: new Date('2027-11-07T23:30:00-07:00') }));
  s = await page.evaluate(() => calcStreak(gH()));
  check('adv4 streak: 23:30 on fall-back day, trained that day and the day before -> 2, not 3', s === 2, String(s));
  check('adv4 streak (fall): no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}
async function adv4Consistency() {
  // 4. All Time "Consistency" counted workouts in the last 30 days: two a day for 20 days read 133%. This month's
  // Consistency counts training days. Both count days now.
  const hist = days('2026-08-27', 20).flatMap(d => [wk(d, [], { hour: 8 }), wk(d, [], { hour: 18 })]);
  const { page, ctx, errors } = await phone({ seed: { hist }, now: SEP15 });
  const c = await page.evaluate(() => yourStats().consistency);
  check('adv4 consistency: 20 training days (2 workouts each) in the last 30 = 67%, not 133%', c === 67, String(c));
  check('adv4 consistency: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}
async function adv4ImportRuns() {
  // 5. CSV import put runs through the weight PR rule: a "lb x reps" record for Running, no pace record, so the next
  // run logged in the app was a PR even when slower than every imported run.
  const { page, ctx, errors } = await phone({ now: SEP15 });
  await dbReady(page);
  const r = await page.evaluate(async () => {
    S.s('hist', []); S.s('prs', {}); S.s('cardioPR', {});
    await importWorkoutCsv('title,start_time,exercise_title,distance_km,duration_seconds\nA,2026-09-01 07:00:00,Running,5,1500\nB,2026-09-05 07:00:00,Running,5,1350\n');
    const h = gH(), id = h[0].exercises[0].exId, tr = h[0].exercises[0].tracking;
    sp('exercises'); document.getElementById('exSearch').value = byId(id).name; renderEx();
    const row = [...document.querySelectorAll('#exList .eli')].find(e => e.getAttribute('onclick').includes(`'${id}'`));
    return { id, tr, prs: gPR()[id] || null, c: gCardioPR()[id] || null, counts: h.map(w => w.prCount).join(','), row: row ? row.textContent.replace(/\s+/g, ' ') : '' };
  });
  check('adv4 import runs: the runs come in as distance', r.tr === 'distance', JSON.stringify(r));
  check('adv4 import runs: no weight record for a run', r.prs === null, JSON.stringify(r.prs));
  check('adv4 import runs: the pace record is the faster run (5 km in 22:30)', r.c && Math.abs(r.c.time - 22.5) < 1e-6, JSON.stringify(r.c));
  check('adv4 import runs: each import counted as a PR by the pace rule (1,1), same as the replay', r.counts === '1,1', r.counts);
  check('adv4 import runs: Exercise Library shows the pace PR, no "lb"', /pace PR/.test(r.row) && !/\blb\b/.test(r.row), r.row);
  const live = await page.evaluate(id => { const ex = { exId: id, name: 'Running', tracking: 'distance', sets: [{ weight: 5 / 1.609344, reps: 25, done: true }] }; return commitPRs({ exercises: [ex] }).length; }, r.id);
  check('adv4 import runs: a slower run logged afterwards is not a PR', live === 0, String(live));
  check('adv4 import runs: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}
async function adv4DeleteRun() {
  // 6. Delete Workout kept the pace/hold record of the workout it deleted; removing the same run in Edit Workout rebuilds it.
  const W0 = { ...wk('2026-09-05', [ex('Run', [[1, 7.5]], 'distance')]), id: 'wr0', prCount: 1, prSets: [{ exId: 'bi_run_outdoor', ei: 0, si: 0, weight: 1, reps: 7.5 }] };
  const W1 = { ...wk('2026-09-10', [ex('Run', [[1, 7]], 'distance')]), id: 'wr1', prCount: 1, prSets: [{ exId: 'bi_run_outdoor', ei: 0, si: 0, weight: 1, reps: 7 }] };
  const P0 = { ...wk('2026-09-06', [{ exId: 'Plank', name: 'Plank', muscle: 'abdominals', tracking: 'duration', sets: [{ weight: 50, reps: 0, done: true }] }]), id: 'wp0', prCount: 1, prSets: [{ exId: 'Plank', ei: 0, si: 0, weight: 50, reps: 0 }] };
  const P1 = { ...wk('2026-09-11', [{ exId: 'Plank', name: 'Plank', muscle: 'abdominals', tracking: 'duration', sets: [{ weight: 90, reps: 0, done: true }] }]), id: 'wp1', prCount: 1, prSets: [{ exId: 'Plank', ei: 0, si: 0, weight: 90, reps: 0 }] };
  const seed = { hist: [W0, P0, W1, P1], cardioPR: { bi_run_outdoor: { dist: 1, time: 7, date: W1.date, maxDist: 1, maxDate: W0.date } }, holdPR: { Plank: { sec: 90, date: P1.date } } };
  const { page, ctx, errors } = await phone({ seed, now: SEP15 });
  const del = async id => { await page.evaluate(id => { openWD(id); document.getElementById('wdMore').click(); document.getElementById('actMenu-del').click(); }, id); await page.waitForTimeout(100); await page.evaluate(() => _cfDone(true)); await page.waitForTimeout(200); };
  await del('wr1'); await del('wp1');
  const r = await page.evaluate(() => ({ c: gCardioPR().bi_run_outdoor, h: gHoldPR().Plank, ids: gH().map(w => w.id).join(','), del: S.g('deleted') }));
  check('adv4 delete workout: the run record falls back to the run that is left (7:30)', r.c && r.c.time === 7.5, JSON.stringify(r.c));
  check('adv4 delete workout: the hold record falls back to the 50 s hold', r.h && r.h.sec === 50, JSON.stringify(r.h));
  check('adv4 delete workout: both are gone from history and tombstoned', r.ids === 'wr0,wp0' && r.del.includes('wr1') && r.del.includes('wp1'), JSON.stringify(r));
  check('adv4 delete workout: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}
async function adv4MergeOrder() {
  // 7. A workout only the cloud had (other phone, watch) was appended after this device's newer ones by mergeBackup,
  // so it became the "latest" (pre-filled numbers, Home, streak arrows) -- the pass-3 ordering bug, through sync.
  const mon = { ...wk('2026-10-05', [ex('Barbell Bench Press', [[95, 5]])]), id: 'wmon' }, tue = { ...wk('2026-10-06', [ex('Barbell Bench Press', [[185, 5]])]), id: 'wtue' };
  const old = { ...wk('2026-10-01', []), id: 'wold' };
  const { page, ctx, errors } = await phone({ seed: { hist: [old, tue] }, now: new Date('2026-10-07T12:00:00-06:00') });
  const r = await page.evaluate(([mon, old, tue]) => { const out = mergeBackup({ jk_hist: [mon, tue] }, { jk_hist: [old, tue] });
    S.s('hist', out.jk_hist); return { order: out.jk_hist.map(w => w.id).join(','), seed: seedSets('Barbell_Bench_Press_-_Medium_Grip').map(s => Math.round(s.pw * 2.20462)).join(',') }; }, [mon, old, tue]);
  check("adv4 merge order: the other phone's Monday goes before this phone's Tuesday", r.order === 'wold,wmon,wtue', r.order);
  check('adv4 merge order: the next session pre-fills Tuesday\'s 185, not Monday\'s 95', r.seed === '185', r.seed);
  check('adv4 merge order: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}
async function adv4SignOutOtherTab() {
  // 8. Sign out in one tab wiped the account and reloaded that tab; another open tab kept running on it, and what it
  // saved went back under no account (and joined whoever signed in next).
  const { page: A, ctx, errors } = await phone({ seed: { hist: [wk('2026-10-01', [])] } });
  const { p: B, errors: errB } = await adv3Tab(ctx);
  await B.evaluate(() => { window._stillHere = 1; });
  await A.evaluate(() => { signOut(); }); await A.waitForTimeout(150); await A.evaluate(() => _cfDone(true));
  await A.waitForTimeout(1500);
  const r = await B.evaluate(() => ({ here: window._stillHere === 1, prof: localStorage.getItem('jk_prof') })).catch(e => ({ err: String(e) }));
  check('adv4 sign out in another tab: this tab reloads too (not left running on the removed account)', r.here === false && r.prof === null, JSON.stringify(r));
  check('adv4 sign out in another tab: no page errors', errors.length === 0 && errB.length === 0, [...errors, ...errB].join(' | '));
  await ctx.close();
}
async function adv4SessionLost() {
  // 9. A session that ended without Sign out (token expired/revoked) only cleared _authUid: syncing stopped silently
  // until the next launch showed the password screen. It is shown now, like at launch. Our own Sign out isn't.
  const { page, ctx, errors } = await phone({});
  await page.evaluate(() => {
    const q = { then: (ok) => ok({ data: { status: 'claimed', email: 'x@y.z' }, error: null }) };
    window.supabase = { createClient: () => ({ auth: { onAuthStateChange: cb => { window._authCb = cb; }, getSession: () => Promise.resolve({ data: { session: null } }), signOut: () => Promise.resolve({}) },
      rpc: () => q, from: () => ({ select: () => q }), channel() { const c = { on() { return c; }, subscribe() { return c; }, unsubscribe() {} }; return c; }, removeChannel() {}, functions: { invoke: () => q } }) };
    supaInit(); _authCb('SIGNED_IN', { user: { id: 'u1' } });
  });
  await page.evaluate(() => _authCb('SIGNED_OUT', null)); await page.waitForTimeout(300);
  const r = await page.evaluate(() => ({ open: document.getElementById('authGate').classList.contains('open'), t: document.getElementById('agTitle').textContent, uid: _authUid }));
  check('adv4 session lost: the password screen comes up at once, like at launch', r.open && /Enter your password/.test(r.t) && r.uid === null, JSON.stringify(r));
  await page.evaluate(() => { cm('authGate'); _gate = null; _authCb('SIGNED_IN', { user: { id: 'u1' } }); _signingOut = true; _authCb('SIGNED_OUT', null); }); await page.waitForTimeout(300);
  check('adv4 session lost: our own Sign out does not raise it', !(await isOpen(page, 'authGate')));
  check('adv4 session lost: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}
async function adv4Back() {
  // 10. Android back was consistent only between tabs. With a popup open it switched the tab under the popup (or closed
  // the app on Home); with a full-screen overlay it was swallowed and the next press closed the app; on the workout page
  // it did nothing or closed the app; after tapping Home it did nothing once. Escape closed 3 of the ~25 popups.
  const { page, ctx, errors } = await phone({ seed: { cex: ADV3_CEX, routines: ADV3_R, hist: [wk('2026-09-10', [ex('Barbell Bench Press', [[185, 5]])])] }, now: SEP15 });
  await dbReady(page);
  const back = async () => { await page.evaluate(() => history.back()); await page.waitForTimeout(200); };
  await page.locator('#nav-exercises').tap(); await page.waitForTimeout(100);
  await page.evaluate(() => openExInfo('Barbell_Bench_Press_-_Medium_Grip')); await page.waitForTimeout(100);
  await back();
  check('adv4 back: with Exercise info open on a tab, back closes it and stays on the tab', !(await isOpen(page, 'exInfoModal')) && (await tabNow(page)) === 'page-exercises', await tabNow(page));
  await back();
  check('adv4 back: ...and the next back goes Home', (await tabNow(page)) === 'page-home');
  const len0 = await page.evaluate(() => history.length);
  await page.evaluate(() => openProf()); await page.waitForTimeout(100);
  check('adv4 back: a popup on Home gets a history entry (back would otherwise close the app)', (await state(page) || {}).jkPop === 1, JSON.stringify(await state(page)));
  await back();
  check('adv4 back: back on Home closes Profile, app still here', !(await isOpen(page, 'profModal')) && (await tabNow(page)) === 'page-home' && (await state(page)) === null, JSON.stringify(await state(page)));
  await page.evaluate(() => openProf()); await page.waitForTimeout(100); await page.evaluate(() => cm('profModal')); await page.waitForTimeout(250);
  check('adv4 back: a popup closed by its own button leaves no dead back press behind', (await state(page)) === null, JSON.stringify(await state(page)));
  await page.locator('#nav-routines').tap(); await page.waitForTimeout(100); await page.locator('#nav-home').tap(); await page.waitForTimeout(250);
  check('adv4 back: tapping Home consumes the tab entry (no dead back press after it)', (await state(page)) === null, JSON.stringify(await state(page)));
  await page.locator('#nav-metrics').tap(); await page.waitForTimeout(100); await page.evaluate(() => openAch()); await page.waitForTimeout(100);
  await back();
  check('adv4 back: Achievements over Metrics: back closes it, Metrics stays', !(await isOpen(page, 'achFull')) && (await tabNow(page)) === 'page-metrics');
  await back();
  check('adv4 back: ...then Home', (await tabNow(page)) === 'page-home');
  await page.evaluate(() => startRW('r1')); await page.waitForTimeout(150);
  await back();
  check('adv4 back: on the workout page, back goes Home and the workout keeps running', (await tabNow(page)) === 'page-home' && await page.evaluate(() => !!aw && document.getElementById('resumeBar').classList.contains('show')));
  await page.evaluate(() => { openProf(); showConfirm('x?'); }); await page.waitForTimeout(100);
  await page.keyboard.press('Escape'); await page.waitForTimeout(100);
  check('adv4 escape: closes only the popup on top (the confirm, as Cancel)', !(await isOpen(page, 'confirmModal')) && await isOpen(page, 'profModal'));
  await page.keyboard.press('Escape'); await page.waitForTimeout(250);
  check('adv4 escape: ...then the one under it, leaving no history entry', !(await isOpen(page, 'profModal')) && (await state(page)) === null, JSON.stringify(await state(page)));
  check('adv4 back: history does not grow over all that', (await page.evaluate(() => history.length)) - len0 <= 3, `${len0} -> ${await page.evaluate(() => history.length)}`);
  check('adv4 back: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}
async function adv4RemoveExercise() {
  // 11. The workout screen's trash button dropped an exercise and its logged sets at one tap; Edit Workout asks first.
  // And a negative number typed in a set box was stored as is (the CSV import clamps it to 0).
  const cex = [...ADV3_CEX, { id: 'cex2', name: 'Fly', muscle: 'chest', equip: 'cable', tracking: 'weight_reps', category: 'strength', notes: '', images: [], _c: true }];
  const { page, ctx, errors } = await phone({ seed: { cex, routines: [{ id: 'r1', name: 'Push', desc: '', exercises: ['cex1', 'cex2'] }] } });
  await page.evaluate(() => { startRW('r1'); aw.exercises[0].sets[0] = { ...aw.exercises[0].sets[0], weight: 100 / 2.20462, reps: 5, done: true }; renderWS(); });
  const trash = i => page.locator('#wSession button[aria-label="Remove"]').nth(i);
  await trash(0).tap(); await page.waitForTimeout(100);
  const msg = await page.evaluate(() => document.getElementById('confirmModal').classList.contains('open') && document.getElementById('cfMsg').textContent);
  check('adv4 remove exercise: removing one with logged sets asks first, naming them', /Remove Bench and its 1 logged set/.test(msg || ''), String(msg));
  await page.evaluate(() => _cfDone(false)); await page.waitForTimeout(100);
  check('adv4 remove exercise: Cancel keeps it and its set', await page.evaluate(() => aw.exercises.map(e => e.name).join() === 'Bench,Fly' && aw.exercises[0].sets[0].done));
  await trash(0).tap(); await page.waitForTimeout(100); await page.evaluate(() => _cfDone(true)); await page.waitForTimeout(100);
  check('adv4 remove exercise: Remove takes it out', await page.evaluate(() => aw.exercises.map(e => e.name).join() === 'Fly'));
  await trash(0).tap(); await page.waitForTimeout(100);
  check('adv4 remove exercise: one with nothing logged goes at once, no question', await page.evaluate(() => !document.getElementById('confirmModal').classList.contains('open') && aw.exercises.length === 0));
  await page.evaluate(() => { addExToWorkout('cex1'); uSet(0, 0, 'weight', '-135', true); uSet(0, 0, 'reps', '-5'); });
  const st = await page.evaluate(() => aw.exercises[0].sets[0]);
  check('adv4 negative input: a "-135" typed on the workout screen is stored as 0, like the CSV import', st.weight === 0 && st.reps === 0, JSON.stringify(st));
  check('adv4 remove exercise: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
  const h = [{ ...wk('2026-09-10', [ex('Barbell Bench Press', [[185, 5]])]), id: 'wneg' }];
  const p2 = await phone({ seed: { hist: h }, now: SEP15 });
  await p2.page.evaluate(() => { openWE('wneg'); weUpd(0, 0, 'weight', '-185', true); saveWE(); });
  const w = await p2.page.evaluate(() => gH()[0]);
  check('adv4 negative input: ...and in Edit Workout', w.exercises[0].sets[0].weight === 0 && w.totalVolume === 0, JSON.stringify(w.exercises[0].sets[0]) + ' vol ' + w.totalVolume);
  check('adv4 negative input (edit): no page errors', p2.errors.length === 0, p2.errors.join(' | '));
  await p2.ctx.close();
}
async function adv4BigHistory() {
  // 12. byId() parsed the whole custom-exercise list from storage for every exercise of every workout: 1500 workouts
  // with 500 custom exercises took Home ~6 s on a desktop CPU (20 custom: 0.7 s). Parsed once per stored version now.
  const names = ['Barbell Bench Press', 'Barbell Squat', 'Barbell Deadlift', 'Barbell Overhead Press', 'Pull-up', 'Push-up'];
  const hist = Array.from({ length: 1200 }, (_, i) => ({ ...wk(new Date(+new Date('2023-01-01T12:00:00') + i * 864e5).toISOString().slice(0, 10), names.map(n => ex(n, [[100 + (i % 50), 5], [110, 5]]))), id: 'wb' + i }));
  const cex = Array.from({ length: 200 }, (_, i) => ({ id: 'cx' + i, name: 'Custom ' + i, muscle: 'chest', equip: 'machine', tracking: 'weight_reps', category: 'strength', notes: '', images: [], _c: true }));
  const { page, ctx, errors } = await phone({ seed: { hist, cex, bw: 80 }, now: new Date('2026-10-14T12:00:00-06:00') });
  const r = await page.evaluate(() => { const raw = localStorage.getItem('jk_cex'), P = JSON.parse; let n = 0;
    JSON.parse = function (x, ...a) { if (x === raw) n++; return P.call(this, x, ...a); };
    const a = performance.now(); renderHome(); renderMetricsPage(); const ms = Math.round(performance.now() - a); JSON.parse = P; return { n, ms }; });
  check('adv4 big history: Home + Metrics parse the custom-exercise list at most a couple of times, not per exercise', r.n <= 3, JSON.stringify(r));
  check('adv4 big history: Home + Metrics over 1200 workouts / 200 custom exercises render in under 2 s (desktop CPU)', r.ms < 2000, JSON.stringify(r));
  await page.evaluate(() => { const c = gCEx(); c[0].name = 'Renamed Custom'; S.s('cex', c); });
  check('adv4 big history: an edited custom exercise is seen at once (no stale copy)', await page.evaluate(() => byId('cx0').name === 'Renamed Custom'));
  check('adv4 big history: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}
async function adv4ModalFocus() {
  // 13. Tab walked out of an open sheet into the page behind it, and only the four full-screen pages said they were dialogs.
  const { page, ctx, errors } = await phone({});
  await page.evaluate(() => openProf()); await page.waitForTimeout(150);
  let out = 0; for (let i = 0; i < 40; i++) { await page.keyboard.press(i % 7 === 6 ? 'Shift+Tab' : 'Tab'); if (await page.evaluate(() => !document.getElementById('profModal').contains(document.activeElement))) out++; }
  check('adv4 modal focus: 40 Tab/Shift+Tab presses with Profile open never leave it', out === 0, `${out} outside`);
  check('adv4 modal focus: every sheet is announced as a modal dialog', await page.evaluate(() => [...document.querySelectorAll('.mo')].every(m => m.getAttribute('role') === 'dialog' && m.getAttribute('aria-modal') === 'true')));
  check('adv4 modal focus: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}
async function doubleVolume() {
  // Mr. Roni 2026-10-14: 26 alternating / single-arm dumbbell lifts (one dumbbell worked per rep) count their logged
  // weight double toward workout volume (totalVolume, the leaderboard's Weight) and nowhere else. Native sets only,
  // going forward only. PRs, e1rm, session max, strength standards and badges must read exactly as before.
  const IDS = ['Alternate_Hammer_Curl', 'Alternate_Incline_Dumbbell_Curl', 'Alternating_Deltoid_Raise', 'Dumbbell_Alternate_Bicep_Curl',
    'See-Saw_Press_Alternating_Side_Press', 'Standing_Alternating_Dumbbell_Press', 'Dumbbell_Lying_One-Arm_Rear_Lateral_Raise',
    'Dumbbell_One-Arm_Shoulder_Press', 'Dumbbell_One-Arm_Triceps_Extension', 'Dumbbell_One-Arm_Upright_Row', 'Lying_One-Arm_Lateral_Raise',
    'One-Arm_Dumbbell_Row', 'One-Arm_Flat_Bench_Dumbbell_Flye', 'One-Arm_Incline_Lateral_Raise', 'One-Arm_Side_Laterals',
    'One_Arm_Dumbbell_Bench_Press', 'One_Arm_Dumbbell_Preacher_Curl', 'One_Arm_Pronated_Dumbbell_Triceps_Extension',
    'One_Arm_Supinated_Dumbbell_Triceps_Extension', 'Seated_Bent-Over_One-Arm_Dumbbell_Triceps_Extension',
    'Seated_One-Arm_Dumbbell_Palms-Down_Wrist_Curl', 'Seated_One-Arm_Dumbbell_Palms-Up_Wrist_Curl',
    'Standing_Bent-Over_One-Arm_Dumbbell_Triceps_Extension', 'Standing_One-Arm_Dumbbell_Curl_Over_Incline_Bench',
    'Standing_One-Arm_Dumbbell_Triceps_Extension', 'Standing_Palm-In_One-Arm_Dumbbell_Press'];
  // Source: the doubling lives in volWeight only, volWeight is used only where a workout's volume is summed, and effWeight
  // (what PRs, e1rm, session max, strength and badges read) is untouched.
  const src = fs.readFileSync(new globalThis.URL('../../jacked-pwa/index.html', import.meta.url), 'utf8').split('\n');
  const setRefs = src.filter(l => /DOUBLE_VOL_IDS\b/.test(l)), useLines = src.filter(l => /volWeight\(/.test(l) && !/^function volWeight/.test(l));
  // Since Single / Both (2026-10-16) the 26 are only the fallback for a set saved without its own s.single, read in setSingle.
  check('double volume: DOUBLE_VOL_IDS is read only by setSingle (the pre-Single/Both fallback)', setRefs.length === 2 && setRefs.some(l => /^function setSingle/.test(l)), setRefs.join(' | '));
  check('double volume: volWeight is used at exactly the 5 workout-volume sums, nowhere else', useLines.length === 5 && useLines.every(l => /const (vol|volAll)=/.test(l)), useLines.join(' | '));
  const eff = src.slice(src.findIndex(l => l.startsWith('function effWeight(')), src.findIndex(l => l.startsWith('function setBWMode(')));
  check('double volume: effWeight() itself unchanged (no doubling inside it)', eff.length === 10 && !/DOUBLE|volWeight|\* ?2/.test(eff.join('\n')), eff.join('\n'));

  const W = 50 / LB, now = new Date('2026-10-14T12:00:00-06:00');
  // Saved native history: every one of the 26 twice (two sessions, so the session-max progress walk has something to read),
  // plus a two-hand dumbbell bench. Stored totalVolume 777 on each: an old figure this change must never rewrite.
  const day = i => new Date(+new Date('2026-09-20T12:00:00-06:00') + i * 864e5).toISOString().slice(0, 10);
  const hist = [];
  IDS.forEach((id, i) => { hist.push({ ...wk(day(i % 20), [ex(id, [[50, 10], [40, 8]], 'weight_reps', id)]), id: 'wn' + i + 'a', totalVolume: 777 });
    hist.push({ ...wk(day(i % 20 + 1), [ex(id, [[55, 8], [45, 12]], 'weight_reps', id)], { hour: 18 }), id: 'wn' + i + 'b', totalVolume: 777 }); });
  hist.push({ ...wk('2026-10-01', [ex('Dumbbell Bench Press', [[50, 10]], 'weight_reps', 'Dumbbell_Bench_Press')]), id: 'wnbench', totalVolume: 777 });
  hist.sort((a, b) => new Date(b.date) - new Date(a.date));
  const { page, ctx, errors } = await phone({ seed: { hist, bw: 180 / LB, prof: { name: 'T', username: '@t', code: '@t', sex: 'male', birthday: '1990-01-01' } }, now });
  check('double volume: the real free-exercise-db loaded', await dbReady(page));
  const inDb = await page.evaluate(ids => ({ size: DOUBLE_VOL_IDS.size, n: allDB.length, missing: ids.filter(id => !allDB.some(x => x.id === id && !x._c)), extra: [...DOUBLE_VOL_IDS].filter(id => !ids.includes(id)) }), IDS);
  check('double volume: all 26 pinned ids exist exactly in the real free-exercise-db', inDb.size === 26 && !inDb.missing.length && !inDb.extra.length, JSON.stringify(inDb));

  // Give the seeded sets their real library muscle (the strength scorer groups by it), totals left as stored.
  await page.evaluate(() => { const h = gH(); h.forEach(w => w.exercises.forEach(e => { const m = byId(e.exId); if (m && m.muscle) { e.muscle = m.muscle; e.equip = m.equip; } })); S.s('hist', h); });
  // Stored history is not recomputed by loading the app, rendering Home/Metrics/leaderboard, or a reload.
  await page.evaluate(() => { renderHome(); renderMetricsPage(); computeBadges(); });
  await page.reload(); await page.waitForFunction(() => document.querySelector('nav') && document.querySelector('nav').style.display === 'flex'); await dbReady(page);
  await page.evaluate(() => { renderHome(); renderMetricsPage(); });
  const tv = await page.evaluate(() => gH().map(w => w.totalVolume));
  check('double volume: every stored totalVolume is still 777 after load + reload + Home/Metrics (no retroactive recompute)', tv.length === 53 && tv.every(v => v === 777), JSON.stringify(tv));

  // volWeight: x2 for the 26 in a native workout; x1 for a two-hand dumbbell, a custom, or anything in an imported workout.
  const vw = await page.evaluate(ids => {
    const s = { weight: 50 / 2.20462, reps: 10, done: true }, nat = { id: 'w' + Date.now() }, imp = { id: 'w1700000000000_3' };
    const x = id => ({ exId: id, name: id, tracking: 'weight_reps' });
    return { nat: ids.filter(id => volWeight(x(id), s, nat) !== 2 * effWeight(x(id), s)), imp: ids.filter(id => volWeight(x(id), s, imp) !== effWeight(x(id), s)),
      bench: volWeight(x('Dumbbell_Bench_Press'), s, nat) === effWeight(x('Dumbbell_Bench_Press'), s),
      custom: volWeight({ exId: 'cex9', name: 'One-Arm Dumbbell Row', tracking: 'weight_reps' }, s, nat) === effWeight(x('cex9'), s),
      eff: ids.every(id => effWeight(x(id), s) === s.weight) };
  }, IDS);
  check('double volume: all 26 count x2 in a native workout', vw.nat.length === 0, vw.nat.join());
  check('double volume: Dumbbell_Bench_Press (two hands) and a custom named like one of the 26 count x1', vw.bench && vw.custom, JSON.stringify(vw));
  check('double volume: none of the 26 is doubled inside an imported (Hevy) workout', vw.imp.length === 0, vw.imp.join());
  check('double volume: effWeight still returns the logged weight for all 26', vw.eff, JSON.stringify(vw));

  // PRs, e1rm, session max (progress walk), strength standards and badges: the real numbers, and identical with the
  // doubling switched off (DOUBLE_VOL_IDS emptied = the build without this change).
  const snap = () => page.evaluate(ids => {
    const r2 = v => Math.round(v * 1000) / 1000, h = gH();
    const best = {}; h.forEach(w => (w.exercises || []).forEach(e => { if (ids.includes(e.exId)) { const b = prBest(e); (best[e.exId] = best[e.exId] || []).push([r2(b.weight * 2.20462), b.reps, r2(e1rm(b.weight, b.reps) * 2.20462)]); } }));
    const replay = [...prReplay().entries()].map(([k, v]) => [k, v.n, v.list.map(p => [p.exId, r2(p.weight * 2.20462), p.reps])]);
    const badges = computeBadges().map(b => [b.name, b.tier || null, b.all && b.all.tier || null]);
    return JSON.stringify({ best, replay, prog: ids.map(id => evaluateProgress(id)), credit: creditStrength(), ratio: muscleStrengthRatio(), tri: triStrength(),
      badgeIds: ids.map(id => { const e = { exId: id, name: id }; return [badgeStdId(e, h[0]), Object.keys(BADGE_STD).filter(k => isStdEx(e, k, h[0]))]; }), badges });
  }, IDS);
  const on = await snap();
  await page.evaluate(() => { window._dv = [...DOUBLE_VOL_IDS]; DOUBLE_VOL_IDS.clear(); });
  const off = await snap();
  await page.evaluate(() => { window._dv.forEach(id => DOUBLE_VOL_IDS.add(id)); });
  check('double volume: PRs, e1rm, session max, strength standards and badges for the 26 are byte-identical with and without the doubling', on === off, on.length + ' vs ' + off.length);
  const o = JSON.parse(on);
  check('double volume: the PR for each of the 26 is the logged 55 x 8 / 50 x 10 best (e1rm 66.667 lb), not doubled',
    IDS.every(id => JSON.stringify(o.best[id]) === '[[50,10,66.667],[55,8,69.667]]' || JSON.stringify(o.best[id]) === '[[55,8,69.667],[50,10,66.667]]'), JSON.stringify(o.best[IDS[0]]));
  check('double volume: none of the 26 counts toward any badge (as before)', o.badgeIds.every(([, keys]) => keys.length === 0), JSON.stringify(o.badgeIds.filter(([, k]) => k.length)));
  const tri = o.tri.best;
  check('double volume: the 26 really are scored by the strength standards (so the identity above means something)', tri && IDS.includes(tri.key) && Object.values(o.ratio).some(v => v > 0), JSON.stringify({ tri, ratio: o.ratio }));
  check('double volume: triceps strength ratio is the logged 55 x 8 (e1rm 69.667 lb / 180 lb body weight), not doubled', tri && Math.abs(tri.ratio - 69.667 / 180) < 0.01, JSON.stringify(tri));

  // Finish a real native workout: one of the 26 at 50 x 10 plus a two-hand dumbbell bench at 50 x 10.
  await page.evaluate(() => { startEmpty();
    const st = () => [{ weight: 50 / 2.20462, reps: 10, done: true }];
    aw.exercises.push({ exId: 'One-Arm_Dumbbell_Row', name: 'One-Arm Dumbbell Row', muscle: 'middle back', equip: 'dumbbell', tracking: 'weight_reps', sets: st() });
    aw.exercises.push({ exId: 'Dumbbell_Bench_Press', name: 'Dumbbell Bench Press', muscle: 'chest', equip: 'dumbbell', tracking: 'weight_reps', sets: st() });
    renderWS(); });
  const mini = await page.evaluate(() => document.getElementById('wMini').textContent);
  check('double volume: the live "lifted" figure counts the one-arm row double (1,500 lb)', /^1(\.5K|,?500) lb lifted/.test(mini), mini);
  await page.evaluate(() => { cm('restModal'); finishW(true); }); await page.waitForTimeout(300);
  const fin = await page.evaluate(() => { const w = gH().find(x => x.exercises.some(e => e.exId === 'One-Arm_Dumbbell_Row') && x.exercises.length === 2);
    return { tv: w && w.totalVolume, want: Math.round(2 * 50 / 2.20462 * 10 + 50 / 2.20462 * 10), row: gPR()['One-Arm_Dumbbell_Row'] }; });
  check('double volume: finished native workout stores 2 x 50 x 10 (row) + 1 x 50 x 10 (bench) = 1,500 lb', fin.tv === fin.want, JSON.stringify(fin));
  check('double volume: ...and the row PR it commits is the logged 50 x 10, never 100', fin.row && Math.round(fin.row.weight * LB) === 50 && fin.row.reps === 10, JSON.stringify(fin.row));
  const old = await page.evaluate(() => gH().filter(w => /^wn/.test(w.id)).every(w => w.totalVolume === 777));
  check('double volume: finishing a new workout leaves every older stored totalVolume at 777', old);
  check('double volume: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();

  // Hevy import: "One Arm Dumbbell Row" lands on One-Arm_Dumbbell_Row and is counted x1, on import and after an edit.
  const p2 = await phone({ now });
  await dbReady(p2.page);
  const csv = ['title,start_time,end_time,exercise_title,set_type,weight_lbs,reps',
    '"Pull","7 Aug 2026, 13:00","7 Aug 2026, 14:00","One Arm Dumbbell Row",normal,50,10',
    '"Pull","7 Aug 2026, 13:00","7 Aug 2026, 14:00","One Arm Dumbbell Row",normal,50,10'].join('\n');
  const imp = await p2.page.evaluate(async csv => { await importWorkoutCsv(csv); const w = gH()[0];
    const r = { id: w.id, exId: w.exercises[0].exId, tv: w.totalVolume, want: Math.round(2 * 10 * Math.round(50 / 2.20462 * 100) / 100) };
    openWE(w.id); saveWE(); r.tvEdit = gH()[0].totalVolume; return r; }, csv);
  check('double volume: Hevy import of a one-arm row resolves to the pinned id', /^w\d+_\d+$/.test(imp.id) && imp.exId === 'One-Arm_Dumbbell_Row', JSON.stringify(imp));
  check('double volume: imported (Hevy) one-arm row is NOT doubled (2 x 50 x 10 = 1,000 lb)', imp.tv === imp.want, JSON.stringify(imp));
  check('double volume: ...and still not doubled after Edit Workout recomputes it', imp.tvEdit === imp.want, JSON.stringify(imp));
  check('double volume (import): no page errors', p2.errors.length === 0, p2.errors.join(' | '));
  await p2.ctx.close();

  // Edit Workout on a native workout is the app's own explicit recompute: it uses the new rule.
  const p3 = await phone({ seed: { hist: [{ ...wk('2026-10-10', [ex('One-Arm Dumbbell Row', [[50, 10]], 'weight_reps', 'One-Arm_Dumbbell_Row')]), id: 'wedit', totalVolume: 227 }] }, now });
  const ed = await p3.page.evaluate(() => { const before = gH()[0].totalVolume; openWE('wedit'); saveWE(); return { before, after: gH()[0].totalVolume, want: Math.round(2 * 50 / 2.20462 * 10) }; });
  check('double volume: a stored native workout keeps its old total until he edits it; Edit Workout then counts it x2', ed.before === 227 && ed.after === ed.want, JSON.stringify(ed));
  check('double volume (edit): no page errors', p3.errors.length === 0, p3.errors.join(' | '));
  await p3.ctx.close();
}
// Pass-4 finding 2 (Mr. Roni, 2026-10-14: "make badges match PRs"): a set typed but never ticked done earns no badge,
// tier or 1000lb Club credit, exactly as it earns no PR. Each check has a ticked twin so a pass can't be vacuous.
async function singleBoth() {
  // Mr. Roni 2026-10-16 (tasks/2026-10-16-single-both-weight-button.md): a Single / Both pair on every set of the 105
  // dumbbell lifts in jacked-single-both-list.pdf. Single doubles that set's weight toward workout volume only; Both is
  // as entered. Single pre-selected for the 32 with no real two-dumbbell version, Both for the other 73. Replaces the
  // automatic 10-14 doubling, which stays only as the fallback for sets saved before this (no s.single).
  const ALWAYS = [
    'Alternate_Hammer_Curl', 'Alternate_Incline_Dumbbell_Curl', 'Alternating_Deltoid_Raise', 'Concentration_Curls',
    'Dumbbell_Alternate_Bicep_Curl', 'Dumbbell_Lying_One-Arm_Rear_Lateral_Raise', 'Dumbbell_Lying_Pronation',
    'Dumbbell_Lying_Supination', 'Dumbbell_One-Arm_Shoulder_Press', 'Dumbbell_One-Arm_Triceps_Extension',
    'Dumbbell_One-Arm_Upright_Row', 'Dumbbell_Side_Bend', 'External_Rotation', 'Lying_One-Arm_Lateral_Raise',
    'One_Arm_Dumbbell_Bench_Press', 'One_Arm_Dumbbell_Preacher_Curl', 'One_Arm_Pronated_Dumbbell_Triceps_Extension',
    'One_Arm_Supinated_Dumbbell_Triceps_Extension', 'One-Arm_Dumbbell_Row', 'One-Arm_Flat_Bench_Dumbbell_Flye',
    'One-Arm_Incline_Lateral_Raise', 'One-Arm_Side_Laterals', 'Seated_Bent-Over_One-Arm_Dumbbell_Triceps_Extension',
    'Seated_One-Arm_Dumbbell_Palms-Down_Wrist_Curl', 'Seated_One-Arm_Dumbbell_Palms-Up_Wrist_Curl',
    'See-Saw_Press_Alternating_Side_Press', 'Standing_Alternating_Dumbbell_Press',
    'Standing_Bent-Over_One-Arm_Dumbbell_Triceps_Extension', 'Standing_Concentration_Curl',
    'Standing_One-Arm_Dumbbell_Curl_Over_Incline_Bench', 'Standing_One-Arm_Dumbbell_Triceps_Extension',
    'Standing_Palm-In_One-Arm_Dumbbell_Press'];
  const TOGGLE = [
    'Arnold_Dumbbell_Press', 'Around_The_Worlds', 'Bent_Over_Dumbbell_Rear_Delt_Raise_With_Head_On_Bench',
    'Bent_Over_Two-Dumbbell_Row', 'Bent_Over_Two-Dumbbell_Row_With_Palms_In', 'Bent-Arm_Dumbbell_Pullover',
    'Close-Grip_Dumbbell_Press', 'Cross_Body_Hammer_Curl', 'Cuban_Press', 'Decline_Dumbbell_Bench_Press',
    'Decline_Dumbbell_Flyes', 'Decline_Dumbbell_Triceps_Extension', 'Dumbbell_Bench_Press',
    'Dumbbell_Bench_Press_with_Neutral_Grip', 'Dumbbell_Bicep_Curl', 'Dumbbell_Floor_Press', 'Dumbbell_Flyes',
    'Dumbbell_Incline_Row', 'Dumbbell_Incline_Shoulder_Raise', 'Dumbbell_Lying_Rear_Lateral_Raise',
    'Dumbbell_Prone_Incline_Curl', 'Dumbbell_Raise', 'Dumbbell_Scaption', 'Dumbbell_Shoulder_Press', 'Dumbbell_Shrug',
    'Dumbbell_Tricep_Extension_-Pronated_Grip', 'Flexor_Incline_Dumbbell_Curls', 'Front_Dumbbell_Raise',
    'Front_Incline_Dumbbell_Raise', 'Front_Two-Dumbbell_Raise', 'Hammer_Curls', 'Hammer_Grip_Incline_DB_Bench_Press',
    'Incline_Dumbbell_Bench_With_Palms_Facing_In', 'Incline_Dumbbell_Curl', 'Incline_Dumbbell_Flyes',
    'Incline_Dumbbell_Flyes_-_With_A_Twist', 'Incline_Dumbbell_Press', 'Incline_Hammer_Curls',
    'Incline_Inner_Biceps_Curl', 'Lying_Dumbbell_Tricep_Extension', 'Lying_Rear_Delt_Raise',
    'Lying_Supine_Dumbbell_Curl', 'Middle_Back_Shrug', 'Palms-Down_Dumbbell_Wrist_Curl_Over_A_Bench',
    'Palms-Up_Dumbbell_Wrist_Curl_Over_A_Bench', 'Power_Partials', 'Preacher_Hammer_Dumbbell_Curl', 'Reverse_Flyes',
    'Reverse_Flyes_With_External_Rotation', 'Seated_Bent-Over_Rear_Delt_Raise',
    'Seated_Bent-Over_Two-Arm_Dumbbell_Triceps_Extension', 'Seated_Dumbbell_Curl', 'Seated_Dumbbell_Inner_Biceps_Curl',
    'Seated_Dumbbell_Palms-Down_Wrist_Curl', 'Seated_Dumbbell_Palms-Up_Wrist_Curl', 'Seated_Dumbbell_Press',
    'Seated_Side_Lateral_Raise', 'Seated_Triceps_Press', 'Side_Lateral_Raise', 'Side_Laterals_to_Front_Raise',
    'Standing_Bent-Over_Two-Arm_Dumbbell_Triceps_Extension', 'Standing_Dumbbell_Press', 'Standing_Dumbbell_Reverse_Curl',
    'Standing_Dumbbell_Straight-Arm_Front_Delt_Raise_Above_Head', 'Standing_Dumbbell_Triceps_Extension',
    'Standing_Dumbbell_Upright_Row', 'Standing_Inner-Biceps_Curl', 'Standing_Palms-In_Dumbbell_Press',
    'Straight-Arm_Dumbbell_Pullover', 'Tricep_Dumbbell_Kickback', 'Two-Arm_Dumbbell_Preacher_Curl', 'Zottman_Curl',
    'Zottman_Preacher_Curl'];
  const ALL = [...ALWAYS, ...TOGGLE];
  const src = fs.readFileSync(new globalThis.URL('../../jacked-pwa/index.html', import.meta.url), 'utf8').split('\n');
  const uses = re => src.filter(l => re.test(l));
  check('single/both: setSingle is read only by volWeight', uses(/setSingle\(/).filter(l => !/^function setSingle/.test(l)).every(l => /^function volWeight/.test(l)) && uses(/setSingle\(/).length === 2, uses(/setSingle\(/).join(' | '));
  check('single/both: stampSingle runs only in renderWS and buildFinishRec', uses(/stampSingle\(/).filter(l => !/^function stampSingle/.test(l)).length === 2, uses(/stampSingle\(/).join(' | '));
  const eff = src.slice(src.findIndex(l => l.startsWith('function effWeight(')), src.findIndex(l => l.startsWith('function setBWMode(')));
  check('single/both: effWeight() has no Single / Both logic in it', !/single|SINGLE|volWeight|\* ?2/.test(eff.join('\n')), eff.join('\n'));

  const now = new Date('2026-10-16T12:00:00-06:00');
  // Old native history (no s.single on any set): a one-arm row (in the 10-14 list), a concentration curl (new to the
  // always-single group) and hammer curls (toggle group). Stored totals 777 must never be rewritten.
  const hist = [
    { ...wk('2026-10-01', [ex('One-Arm Dumbbell Row', [[50, 10]], 'weight_reps', 'One-Arm_Dumbbell_Row')]), id: 'wsb1', totalVolume: 777 },
    { ...wk('2026-10-02', [ex('Concentration Curls', [[30, 10]], 'weight_reps', 'Concentration_Curls')]), id: 'wsb2', totalVolume: 777 },
    { ...wk('2026-10-03', [ex('Hammer Curls', [[30, 10]], 'weight_reps', 'Hammer_Curls')]), id: 'wsb3', totalVolume: 777 },
  ];
  const { page, ctx, errors } = await phone({ seed: { hist, bw: 180 / LB, prof: { name: 'T', username: '@t', code: '@t', sex: 'male', birthday: '1990-01-01' } }, now });
  check('single/both: the real free-exercise-db loaded', await dbReady(page));
  const ids = await page.evaluate(({ ALWAYS, ALL }) => {
    const db = new Map(allDB.filter(x => !x._c).map(x => [x.id, x]));
    return { n: allDB.length, def: SINGLE_DEFAULT_IDS.size, all: SINGLE_BOTH_IDS.size,
      defExact: ALWAYS.every(id => SINGLE_DEFAULT_IDS.has(id)) && [...SINGLE_DEFAULT_IDS].every(id => ALWAYS.includes(id)),
      allExact: ALL.every(id => SINGLE_BOTH_IDS.has(id)) && [...SINGLE_BOTH_IDS].every(id => ALL.includes(id)),
      missing: ALL.filter(id => !db.has(id)), notDb: ALL.filter(id => db.has(id) && !/dumbbell/i.test(db.get(id).equip || db.get(id).equipment || '')),
      notWR: ALL.filter(id => db.has(id) && (db.get(id).tracking || 'weight_reps') !== 'weight_reps'),
      old26: [...DOUBLE_VOL_IDS].every(id => SINGLE_DEFAULT_IDS.has(id)) && DOUBLE_VOL_IDS.size === 26 };
  }, { ALWAYS, ALL });
  check('single/both: exactly the 105 ids from the PDF (32 always-single + 73 toggle), no more, no less', ids.def === 32 && ids.all === 105 && ids.defExact && ids.allExact, JSON.stringify(ids));
  check('single/both: all 105 exist in the app\'s loaded free-exercise-db library as dumbbell, weight x reps lifts', !ids.missing.length && !ids.notDb.length && !ids.notWR.length, JSON.stringify(ids));
  check('single/both: the 10-14 list (26) is inside the always-single 32', ids.old26);

  // Every one of the 105 added to a workout the real way gets exactly one tappable pair on its exercise
  // card (Mr. Roni 2026-10-21: he wants the control once per exercise, not once per set row); default per group.
  await page.evaluate(ALL => { startEmpty(); ALL.forEach(id => addExToWorkout(id)); addExToWorkout('Barbell_Bench_Press_-_Medium_Grip'); addExToWorkout('Tate_Press'); }, ALL);
  const ui = await page.evaluate(ALL => {
    const out = { bad: [], wrongDefault: [], others: [] };
    aw.exercises.forEach((e, i) => {
      const card = document.getElementById('eb' + i), ctl = card.querySelector('.sb-ex');
      if (!ALL.includes(e.exId)) { if (ctl) out.others.push(e.exId); return; }
      const pair = ctl ? [...ctl.querySelectorAll('button')].map(b => b.textContent.trim() + (b.classList.contains('on') ? '*' : '')).join('/') : '';
      if (!ctl || !/^Single\*?\/Both\*?$/.test(pair)) out.bad.push(e.exId + ':' + pair);
      const want = SINGLE_DEFAULT_IDS.has(e.exId) ? 'Single*/Both' : 'Single/Both*';
      if (pair !== want || e.sets.some(s => s.single !== SINGLE_DEFAULT_IDS.has(e.exId))) out.wrongDefault.push(e.exId + ':' + pair);
    });
    out.n = aw.exercises.length; return out;
  }, ALL);
  check('single/both: all 105 show exactly one Single / Both control per exercise card (both groups, none control-less)', ui.n === 107 && !ui.bad.length, JSON.stringify(ui.bad.slice(0, 5)));
  check('single/both: new exercises default to Single for the 32 and Both for the 73 (control and stored s.single agree)', !ui.wrongDefault.length, JSON.stringify(ui.wrongDefault.slice(0, 5)));
  check('single/both: a barbell lift and a dumbbell lift outside the list (Tate_Press) get no control', !ui.others.length, ui.others.join());
  await page.evaluate(() => { clearAW(); aw = null; _liveShadow = null; });

  // A real workout: hammer curls (toggle) 2 sets 20 x 10, concentration curls (always-single) 15 x 10, one-arm row
  // 50 x 10 left on its default, barbell bench 100 x 5.
  await page.evaluate(() => { startEmpty(); ['Hammer_Curls', 'Concentration_Curls', 'One-Arm_Dumbbell_Row', 'Barbell_Bench_Press_-_Medium_Grip'].forEach(id => addExToWorkout(id)); addSet(0); });
  const typeSet = async (ei, si, w, r) => {
    const card = page.locator('#eb' + ei), row = card.locator('.sr').nth(si);
    await row.locator('input.si').nth(0).fill(String(w)); await row.locator('input.si').nth(1).fill(String(r));
    await row.locator('button.sd').tap();
  };
  await typeSet(0, 0, 20, 10); await typeSet(0, 1, 20, 10); await typeSet(1, 0, 15, 10); await typeSet(2, 0, 50, 10); await typeSet(3, 0, 100, 5);
  await page.evaluate(() => cm('restModal'));
  const before = await page.evaluate(() => document.getElementById('wMini').textContent);
  // Tap the exercise-level control: hammer curls (both sets) -> Single; concentration curls -> Both.
  await page.locator('#eb0 .sb-ex button', { hasText: 'Single' }).tap();
  await page.locator('#eb1 .sb-ex button', { hasText: 'Both' }).tap();
  const st = await page.evaluate(() => ({ flags: aw.exercises.map(e => e.sets.map(s => s.single)), saved: S.g('activeWorkout').aw.exercises.map(e => e.sets.map(s => s.single)),
    on: [...document.querySelectorAll('#wSession .eb')].map(c => { const s = c.querySelector('.sb-ex'); return s ? [...s.querySelectorAll('.on')].map(b => b.textContent).join('') : ''; }),
    mini: document.getElementById('wMini').textContent }));
  check('single/both: tapping the exercise control flips every set on that exercise (both hammer sets Single; concentration Both; others untouched)',
    JSON.stringify(st.flags) === JSON.stringify([[true, true], [false], [true], [null]]) && st.on.join() === 'Single,Both,Single,', JSON.stringify(st));
  check('single/both: the choice is saved with the open workout (saveAW)', JSON.stringify(st.saved) === JSON.stringify(st.flags), JSON.stringify(st.saved));
  // lifted: before taps = 20*10 + 20*10 + 2*15*10 + 2*50*10 + 100*5 = 2,200; after (both hammer sets now Single) =
  // 2*200 + 2*200 + 150 + 1000 + 500 = 2,450.
  const wantMini = await page.evaluate(() => fmtW(2450 / 2.20462) + ' ' + uL() + ' lifted');
  check('single/both: the live "lifted" figure follows the taps (2,200 lb -> 2,450 lb)', /^2(\.2K|,?200) lb lifted/.test(before) && st.mini.startsWith(wantMini), before + ' -> ' + st.mini + ' (want ' + wantMini + ')');
  await page.reload(); await page.waitForFunction(() => document.querySelector('nav') && document.querySelector('nav').style.display === 'flex'); await dbReady(page);
  const kept = await page.evaluate(() => { const a = S.g('activeWorkout'); return a && a.aw.exercises.map(e => e.sets.map(s => s.single)); });
  check('single/both: the choices survive a reload', JSON.stringify(kept) === JSON.stringify(st.flags), JSON.stringify(kept));
  await page.evaluate(() => _cfDone(true)); await page.waitForTimeout(200);   // "Resume your unfinished workout?" -> yes
  check('single/both: the reopened workout draws the saved choices', JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('#wSession .eb')].map(c => { const s = c.querySelector('.sb-ex'); return s ? [...s.querySelectorAll('.on')].map(b => b.textContent).join('') : ''; }))) === '["Single","Both","Single",""]');
  await page.screenshot({ path: `${SHOTS}/single-both-row.png` });
  const fit = await page.evaluate(() => { const r = document.querySelector('#wSession .sb-ex'); return r ? { ow: r.scrollWidth - r.clientWidth, right: Math.max(...[...r.children].map(c => c.getBoundingClientRect().right)), vw: innerWidth } : null; });
  check('single/both: the exercise-level control fits a 390px screen (no overflow)', !!fit && fit.ow <= 0 && fit.right <= fit.vw, JSON.stringify(fit));

  await page.evaluate(() => { cm('restModal'); finishW(true); }); await page.waitForTimeout(300);
  const fin = await page.evaluate(() => { const w = gH().find(x => x.exercises.some(e => e.exId === 'Hammer_Curls') && x.exercises.length === 4);
    const k = 1 / 2.20462;
    return { tv: w && w.totalVolume, want: Math.round(2 * 20 * k * 10 + 2 * 20 * k * 10 + 15 * k * 10 + 2 * 50 * k * 10 + 100 * k * 5),
      flags: w && w.exercises.map(e => e.sets.map(s => s.single)), pr: ['Hammer_Curls', 'Concentration_Curls', 'One-Arm_Dumbbell_Row'].map(id => gPR()[id] && Math.round(gPR()[id].weight * 2.20462)) }; });
  check('single/both: finished workout stores 2x20x10 + 2x20x10 (Single) + 15x10 (Both) + 2x50x10 + 100x5 = 2,450 lb', fin.tv === fin.want, JSON.stringify(fin));
  check('single/both: the finished history entry keeps each set\'s choice', JSON.stringify(fin.flags) === '[[true,true],[false],[true],[null]]', JSON.stringify(fin.flags));
  check('single/both: PRs are the logged weights (20 / 15 / 50 lb), never doubled', JSON.stringify(fin.pr) === '[20,15,50]', JSON.stringify(fin.pr));
  const olds = await page.evaluate(() => gH().filter(w => /^wsb/.test(w.id)).map(w => w.totalVolume));
  check('single/both: older stored totals untouched (777 x 3)', olds.length === 3 && olds.every(v => v === 777), JSON.stringify(olds));

  // The exercise-level control bulk-applies: a NEW set added after tapping Single inherits Single (not the
  // old per-exercise default), and tapping Both again brings a previously-mixed exercise back into agreement.
  // (seedSets would otherwise carry over however many sets Hammer Curls was logged with above, so the layout
  // is pinned explicitly here to exactly 2 sets.)
  await page.evaluate(() => cm('fsModal'));   // close the finish-summary modal left open by finishW above
  await page.evaluate(() => { startEmpty(); addExToWorkout('Hammer_Curls');
    aw.exercises[0].sets = [{ weight: 20, reps: 10, done: false }, { weight: 20, reps: 10, done: false }];
    renderWS();
    setSingleArm(0, 0, true); });   // simulate mixed history: set 0 Single, set 1 Both (no exercise-level choice made yet)
  const mixed = await page.evaluate(() => ({ flags: aw.exercises[0].sets.map(s => s.single), ui: exSingleUI(aw.exercises[0]) }));
  check('single/both: with mixed sets and no exercise-level choice yet, the control shows the most recently logged set\'s value',
    JSON.stringify(mixed.flags) === '[true,false]' && mixed.ui === false, JSON.stringify(mixed));
  await page.locator('#eb0 .sb-ex button', { hasText: 'Single' }).tap();
  const afterTap = await page.evaluate(() => aw.exercises[0].sets.map(s => s.single));
  check('single/both: tapping Single resolves the mixed sets -- both now agree', JSON.stringify(afterTap) === '[true,true]', JSON.stringify(afterTap));
  await page.evaluate(() => addSet(0));
  const inherited = await page.evaluate(() => aw.exercises[0].sets.map(s => s.single));
  check('single/both: a set added after that inherits the exercise\'s own choice (Single), not Hammer Curls\' usual Both default',
    JSON.stringify(inherited) === '[true,true,true]', JSON.stringify(inherited));
  await page.evaluate(() => { clearAW(); aw = null; _liveShadow = null; });

  // volWeight rules: own flag wins; no flag = the 10-14 list; imported never; customs never; PR math reads effWeight.
  const vw = await page.evaluate(() => {
    const k = 50 / 2.20462, nat = { id: 'w' + Date.now() }, imp = { id: 'w1700000000000_3' };
    const x = id => ({ exId: id, name: id, tracking: 'weight_reps' }), s = o => ({ weight: k, reps: 10, done: true, ...o });
    const r = (id, o, w = nat) => Math.round(volWeight(x(id), s(o), w) / k * 100) / 100;
    return { rowOld: r('One-Arm_Dumbbell_Row', {}), concOld: r('Concentration_Curls', {}), hamOld: r('Hammer_Curls', {}),
      rowBoth: r('One-Arm_Dumbbell_Row', { single: false }), hamSingle: r('Hammer_Curls', { single: true }),
      impSingle: r('Hammer_Curls', { single: true }, imp), custom: r('cex9', { single: true }), bench: r('Barbell_Bench_Press_-_Medium_Grip', { single: true }),
      eff: Math.round(effWeight(x('Hammer_Curls'), s({ single: true })) / k * 100) / 100 };
  });
  check('single/both: a set saved before this build (no flag) keeps the 10-14 rule: one-arm row x2, concentration / hammer curls x1',
    vw.rowOld === 2 && vw.concOld === 1 && vw.hamOld === 1, JSON.stringify(vw));
  check('single/both: its own flag wins (row on Both x1, hammer on Single x2)', vw.rowBoth === 1 && vw.hamSingle === 2, JSON.stringify(vw));
  check('single/both: Single never doubles in an imported (Hevy) workout, a custom, or a lift outside the list', vw.impSingle === 1 && vw.custom === 1 && vw.bench === 1, JSON.stringify(vw));
  check('single/both: effWeight (PRs, e1rm, badges, standards) ignores the flag', vw.eff === 1, JSON.stringify(vw));

  // A set that arrives with no flag (the watch adds one, or an old open workout) gets its default on the next draw.
  // The seeded first set is NOT flagless, though: Concentration Curls was last logged Both (the
  // exercise-level tap above), so seedSets (Mr. Roni, 2026-11-04) carries that real choice over --
  // only the freshly-pushed, truly flagless second set falls back to the hardcoded default.
  await page.evaluate(() => { startEmpty(); addExToWorkout('Concentration_Curls'); aw.exercises[0].sets.push({ weight: 0, reps: 0, done: false }); renderWS(); });
  const drawnFlags = await page.evaluate(() => aw.exercises[0].sets.map(s => s.single));
  check('single/both: a set added without a flag is stamped with the default when drawn, but a seeded set keeps last time\'s real choice', JSON.stringify(drawnFlags) === '[false,true]', JSON.stringify(drawnFlags));
  // Adversarial: the screen still shows an old layout (another device removed the first exercise; the redraw is held back
  // mid-typing) and he taps Both on what is drawn as exercise 1. It must land on that exercise, not the one now at index 1.
  // (hammer curls seed 2 sets from the workout finished above -- logged Single there, so seedSets now carries
  // that real choice over instead of Hammer Curls' hardcoded Both default, same 2026-11-04 fix as above)
  const stale = await page.evaluate(() => { addExToWorkout('Hammer_Curls'); addExToWorkout('One-Arm_Dumbbell_Row');   // drawn: 0 conc, 1 hammer, 2 row
    aw.exercises.splice(0, 1);                                                                                      // now: 0 hammer, 1 row (not redrawn)
    setSingleArm(2, 0, false); setSingleArm(1, 0, false); setSingleArm(9, 0, true);                               // drawn row -> Both, again on the redraw, then a bogus index
    return aw.exercises.map(e => e.exId + ':' + e.sets.map(s => s.single).join()); });
  check('single/both: a tap on a stale layout lands on the drawn exercise; a repeat tap or an out-of-range index is harmless', stale.join('|') === 'Hammer_Curls:true,true|One-Arm_Dumbbell_Row:false', stale.join('|'));
  const gone = await page.evaluate(() => { _wsDrawn = [{ lid: 'gone', sids: ['x'] }]; setSingleArm(0, 0, true); return aw.exercises.map(e => e.sets.map(s => s.single).join()).join('|'); });
  check('single/both: a tap on an exercise that no longer exists changes nothing', gone === 'true,true|false', gone);
  check('single/both: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}
async function badgesDoneOnly() {
  const un = e => { e.sets.forEach(s => { s.done = false; }); return e; };
  const D = '2026-09-10', prof = { name: 'T', username: '@t', code: '@t', sex: 'male' };
  const hist = [
    wk(D, [ex('Barbell Bench Press', [[135, 1]]), un(ex('Barbell Bench Press', [[315, 1]])),
      un(ex('Barbell Overhead Press', [[185, 1]])), un(ex('Barbell Squat', [[405, 1]])),
      un(ex('Pull-up', [[0, 25]])), un(ex('Push-up', [[0, 90]])), un(ex('Run', [[1, 6]], 'distance')),
      un(ex('Zercher Squat', [[100, 5]]))]),
    // 1000lb Club: ticked 225 + 225 + 405 = 855; an unticked 600 deadlift set in the same exercise would make it 1050.
    wk('2026-09-11', [ex('Barbell Bench Press', [[225, 1]]), ex('Barbell Squat', [[225, 1]]),
      { ...ex('Barbell Deadlift', [[405, 1]]), sets: [...ex('Barbell Deadlift', [[405, 1]]).sets, ...un(ex('Barbell Deadlift', [[600, 1]])).sets] }]),
  ];
  const { page, ctx, errors } = await phone({ seed: { hist, bw: 80, prof }, now: SEP15 });
  const r = await page.evaluate(LB => {
    const h = gH(), w0 = h.find(w => dayKey(w.date) === '2026-09-10'), exs = w0.exercises;
    const tick = e => ({ ...e, sets: e.sets.map(s => ({ ...s, done: true })) });
    const lbOf = v => Math.round(v);
    const b = computeBadges(), f = n => b.find(x => x.name === n);
    const pseudo = e => [{ date: w0.date, exercises: [e] }];
    return {
      bench: lbOf(benchTierOf([w0]).value), benchTick: lbOf(benchTierOf(pseudo(tick(exs[1]))).value),
      benchPR: prBest(exs[1]), benchPRTick: !!prBest(tick(exs[1])),
      ohp: ohpTierOf(pseudo(exs[2])).value, ohpTick: lbOf(ohpTierOf(pseudo(tick(exs[2]))).value),
      squat: badgeTierForKey('squat', pseudo(exs[3])).value, squatTick: lbOf(badgeTierForKey('squat', pseudo(tick(exs[3]))).value),
      legTier: f('Leg-Maxing').tier, legWant: tierOfLive(225, badgeT().squatFrac), legWrong: tierOfLive(405, badgeT().squatFrac),
      pull: repTierOf('pullup', pseudo(exs[4])).value, pullTick: repTierOf('pullup', pseudo(tick(exs[4]))).value,
      push: repTierOf('pushup', pseudo(exs[5])).value, pushTick: repTierOf('pushup', pseudo(tick(exs[5]))).value,
      pullEarned: f('Pull-up-Maxing').earned, pushEarned: f('Push-up-Maxing').earned,
      cardio: cardioBreakdown(pseudo(exs[6])).value, cardioTick: cardioBreakdown(pseudo(tick(exs[6]))).value,
      cardioKey: badgeTierForKey('cardio', pseudo(exs[6])).tier, cardioKeyTick: badgeTierForKey('cardio', pseudo(tick(exs[6]))).tier,
      cardioEarned: f('Cardio-Maxing').earned, runPR: prBest(exs[6]),
      club: f('1000lb Club').earned, clubDesc: f('1000lb Club').desc,
      benchDesc: f('Bench-Maxing').desc, benchLifts: (f('Bench-Maxing').lifts || []).map(l => l.disp).join(','),
      varietyDesc: f('Variety-Maxing') ? f('Variety-Maxing').desc : (b.find(x => /Variety/.test(x.name)) || {}).desc,
      // Live workout card: the tier chip only appears once the set is ticked.
      liveUn: badgeTierForKey('bench', [...h, { exercises: [exs[1]] }]).value, liveTick: lbOf(badgeTierForKey('bench', [...h, { exercises: [tick(exs[1])] }]).value),
      synced: myBadgeList().map(x => x.n),
    };
  }, LB);
  check('badges done-only: unticked 315 bench does not raise Bench-Maxing (best stays the ticked 135)', r.bench === 135, String(r.bench));
  check('badges done-only: ...the same set ticked does count (315)', r.benchTick === 315, String(r.benchTick));
  check('badges done-only: parity: that unticked set is no PR either, the ticked one is', r.benchPR === null && r.benchPRTick, JSON.stringify([r.benchPR, r.benchPRTick]));
  check('badges done-only: Bench-Maxing card shows the best ticked bench (225), not the unticked 315', r.benchLifts === '225 lb', r.benchLifts);
  check('badges done-only: unticked OHP earns no Shoulder-Maxing credit; ticked does', r.ohp === 0 && r.ohpTick === 185, JSON.stringify([r.ohp, r.ohpTick]));
  check('badges done-only: unticked squat earns no Leg-Maxing credit; ticked does', r.squat === 0 && r.squatTick === 405, JSON.stringify([r.squat, r.squatTick]));
  check('badges done-only: Leg-Maxing tier is the ticked 225 squat\'s, not the unticked 405\'s', r.legTier === r.legWant && r.legWant !== r.legWrong, JSON.stringify([r.legTier, r.legWant, r.legWrong]));
  check('badges done-only: pull-ups / push-ups: unticked reps count 0; ticked count', r.pull === 0 && r.pullTick === 25 && r.push === 0 && r.pushTick === 90, JSON.stringify([r.pull, r.pullTick, r.push, r.pushTick]));
  check('badges done-only: unticked run earns no Cardio-Maxing pace; ticked does', r.cardio === Infinity && r.cardioTick === 6 && r.runPR === null, JSON.stringify([r.cardio, r.cardioTick, r.runPR]));
  check('badges done-only: live cardio tier (badgeTierForKey) the same', r.cardioKey === null && !!r.cardioKeyTick, JSON.stringify([r.cardioKey, r.cardioKeyTick]));
  check('badges done-only: Pull-up / Push-up / Cardio-Maxing not earned from unticked sets', !r.pullEarned && !r.pushEarned && !r.cardioEarned, JSON.stringify([r.pullEarned, r.pushEarned, r.cardioEarned]));
  check('badges done-only: 1000lb Club ignores an unticked 600 deadlift (855, not earned)', !r.club && /855 lb \/ 1000 lb/.test(r.clubDesc), r.clubDesc);
  check('badges done-only: live workout tier chip ignores an unticked set, counts it once ticked', Math.round(r.liveUn) === 225 && r.liveTick === 315, JSON.stringify([r.liveUn, r.liveTick]));
  check('badges done-only: Variety-Maxing counts only exercises with a ticked set (3, not 8)', /^3 \/ 100/.test(r.varietyDesc || ''), r.varietyDesc);
  check('badges done-only: synced badge list has no badge from unticked sets', !r.synced.some(n => /Pull-up|Push-up|Cardio|1000lb/.test(n)), r.synced.join());
  check('badges done-only: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}
// Gym years (tasks/2026-10-16-gym-years-heatmap.md): tapping Home's month label opens a full-screen grid of every trained
// day, one block per year with history; a friend's profile opens the same grid from their synced days.
function gyDates(start, end, skip = () => false) {   // Mon/Wed/Fri between two dates, minus skip(ds)
  const out = []; const d = new Date(start + 'T12:00:00Z'), e = new Date(end + 'T12:00:00Z');
  for (; d <= e; d.setUTCDate(d.getUTCDate() + 1)) { const ds = d.toISOString().slice(0, 10); if ([1, 3, 5].includes(d.getUTCDay()) && !skip(ds)) out.push(ds); }
  return out;
}
async function gymYears() {
  const NOW = new Date('2026-10-16T12:00:00-06:00');
  const mine = gyDates('2023-03-06', '2026-10-14', ds => ds.startsWith('2024-08'));   // a whole month off in 2024
  const pal = gyDates('2021-01-04', '2026-10-14');   // ~900 days: past the old 400-day receive cap
  const friends = [{ id: '@pal', code: '@pal', name: 'Pal Jones', username: '@pal', pending: false, workouts: pal.length, days: pal }];
  const { page, ctx, errors } = await phone({ seed: { hist: mine.map(d => wk(d, [ex('Barbell Bench Press', [[135, 5]])])), friends }, now: NOW });
  const isOpen = () => page.evaluate(() => document.getElementById('gymYears').classList.contains('open'));
  const grid = () => page.evaluate(() => {
    const b = document.getElementById('gymYearsBody'), f = document.getElementById('gymYears');
    const sq = [...b.querySelectorAll('.gy-d[data-d]')];
    const lit = sq.filter(e => e.classList.contains('on'));
    const ys = [...b.querySelectorAll('.gy-year')].map(y => ({ y: +y.dataset.y, n: y.querySelectorAll('.gy-d[data-d]').length, grids: y.querySelectorAll('.gy-grid').length }));
    const one = lit[0], off = sq.find(e => !e.classList.contains('on') && !e.classList.contains('fut'));
    const acc = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim();
    const probe = document.createElement('i'); probe.style.background = acc; document.body.appendChild(probe); const accRgb = getComputedStyle(probe).backgroundColor; probe.remove();
    const sizes = new Set(sq.map(e => Math.round(e.getBoundingClientRect().width * 2) / 2));
    return { ys, lit: lit.map(e => e.dataset.d), who: b.querySelector('.bf-status').textContent, stat: (b.querySelector('.bf-stat') || {}).textContent || '',
      litBg: one && getComputedStyle(one).backgroundColor, accRgb, offBg: off && getComputedStyle(off).backgroundColor,
      ow: f.scrollWidth - f.clientWidth, maxRight: Math.max(...sq.map(e => e.getBoundingClientRect().right)), vw: innerWidth,
      minW: Math.min(...sq.map(e => e.getBoundingClientRect().width)), sizes: [...sizes] };
  });
  const home = () => page.evaluate(() => document.getElementById('page-home').classList.contains('active'));

  // 1. Tap the Home month label.
  await page.locator('#calLabel').tap();
  await page.waitForTimeout(250);
  check('gym years: tapping the Home month/year label opens the full-screen overlay', await isOpen());
  check('gym years: overlay is a registered popup (top of POPUP_SEL) and locks page scroll', await page.evaluate(() => topPopup() && topPopup().id === 'gymYears' && document.documentElement.classList.contains('popup-lock')));
  const g = await grid();
  check('gym years: one block per year with history, newest first (2026..2023, no fixed 2-year range)', g.ys.map(y => y.y).join() === '2026,2025,2024,2023', JSON.stringify(g.ys.map(y => y.y)));
  check('gym years: each year is one flat grid (no month breakout) with one square per calendar day (365/366)', g.ys.every(y => y.grids === 1 && y.n === ((y.y % 4 === 0) ? 366 : 365)), JSON.stringify(g.ys));
  check('gym years: exactly the trained days are lit (binary, from history)', g.lit.length === mine.length && [...g.lit].sort().join() === [...mine].sort().join(), `${g.lit.length} lit vs ${mine.length}`);
  check('gym years: the month off (Aug 2024) is all unlit', !g.lit.some(d => d.startsWith('2024-08')));
  check('gym years: lit squares use the accent colour, unlit ones do not', g.litBg === g.accRgb && g.offBg !== g.accRgb, `${g.litBg} / ${g.accRgb} / ${g.offBg}`);
  check('gym years: no horizontal overflow at 390px', g.ow <= 0 && g.maxRight <= g.vw, JSON.stringify({ ow: g.ow, r: g.maxRight, vw: g.vw }));
  check('gym years: every square is the same size (within half a pixel) and at least 8px', Math.max(...g.sizes) - Math.min(...g.sizes) <= 0.5 && g.minW >= 8, JSON.stringify({ sizes: g.sizes, min: g.minW }));
  check('gym years: header says it is yours and counts the days', g.who === 'You' && new RegExp(`^${mine.length} days trained since March 2023$`).test(g.stat.trim()), `${g.who} | ${g.stat}`);
  await page.screenshot({ path: `${SHOTS}/gym-years-own.png` });
  await page.evaluate(() => { document.getElementById('gymYears').scrollTop = 1e6; });
  await page.waitForTimeout(100);
  await page.screenshot({ path: `${SHOTS}/gym-years-own-bottom.png` });

  // 4. Close: X, browser/Android back, Escape. Home stays the tab underneath.
  await page.locator('#gymYears .bf-x').tap();
  await page.waitForTimeout(200);
  check('gym years: X closes it', !(await isOpen()) && await home());
  await page.evaluate(() => openGymYears());
  await page.waitForTimeout(200);
  await page.evaluate(() => history.back());
  await page.waitForTimeout(250);
  check('gym years: back (popstate) closes it and stays on Home', !(await isOpen()) && await home());
  await page.evaluate(() => openGymYears());
  await page.waitForTimeout(150);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  check('gym years: Escape closes it', !(await isOpen()));
  check('gym years: Home mini-calendar unchanged (still the current month, 7-col grid)', await page.evaluate(() => document.getElementById('calLabel').textContent === 'October 2026' && document.querySelectorAll('#calGrid .cd').length >= 31));

  // 3. Friend's profile: entry point, their full days (not the old first-400 cut), their name.
  await page.evaluate(() => openFriend('@pal'));
  await page.waitForTimeout(250);
  const btn = page.locator('#fpContent button', { hasText: 'Gym years' });
  check('gym years (friend): profile has a Gym years button', await btn.count() === 1);
  await btn.tap();
  await page.waitForTimeout(250);
  const fg = await grid();
  check('gym years (friend): opens over the profile, labelled with their name', await isOpen() && fg.who === 'Pal Jones' && await page.evaluate(() => document.getElementById('fpModal').classList.contains('open')), fg.who);
  check('gym years (friend): one block per year of their history, newest first (2026..2021)', fg.ys.map(y => y.y).join() === '2026,2025,2024,2023,2022,2021', JSON.stringify(fg.ys.map(y => y.y)));
  check('gym years (friend): every one of their ~900 days is lit, recent ones included (old 400 cap kept only the oldest)', fg.lit.length === pal.length && fg.lit.includes('2026-10-14'), `${fg.lit.length} lit vs ${pal.length}`);
  check('gym years (friend): no horizontal overflow at 390px', fg.ow <= 0 && fg.maxRight <= fg.vw);
  await page.screenshot({ path: `${SHOTS}/gym-years-friend.png` });
  await page.evaluate(() => history.back());
  await page.waitForTimeout(250);
  check('gym years (friend): back closes the grid and returns to their still-open profile', !(await isOpen()) && await page.evaluate(() => document.getElementById('fpModal').classList.contains('open')));
  await page.evaluate(() => history.back());
  await page.waitForTimeout(250);
  check('gym years (friend): a second back closes the profile too', await page.evaluate(() => !document.getElementById('fpModal').classList.contains('open')));

  // Empty account: still opens, says so, no crash.
  const e = await phone({ now: NOW });
  await e.page.locator('#calLabel').tap();
  await e.page.waitForTimeout(200);
  check('gym years: an account with no history gets an empty note, not a blank or a crash', await e.page.evaluate(() => document.getElementById('gymYears').classList.contains('open') && /No training days yet/.test(document.getElementById('gymYearsBody').textContent)));
  check('gym years (empty): no page errors', e.errors.length === 0, e.errors.join(' | '));
  await e.ctx.close();
  check('gym years: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}
// Routines card 3-dot menu (2026-10-16, tasks/2026-10-16-hide-destructive-actions.md): no pencil/X on the card, one
// 3-dot button opens an Edit/Delete sheet that closes on backdrop tap, Escape, back and after either pick; Edit and
// Delete run the same editR/delR as before, Delete still behind its confirm.
async function routineMenu() {
  const cex = [{ id: 'cexRM', name: 'Barbell Bench Press', muscle: 'chest', equip: 'barbell', tracking: 'weight_reps', category: 'strength', notes: '', images: [], _c: true }];
  const routines = [{ id: 'rm1', name: 'Push Day With A Really Long Routine Name For Width', desc: 'Chest', exercises: ['cexRM'] },
                    { id: 'rm2', name: 'Pull Day', desc: '', exercises: ['cexRM'] }];
  const { page, ctx, errors } = await phone({ seed: { cex, routines } });
  const consoleErrs = []; page.on('console', m => { if (m.type() === 'error') consoleErrs.push(m.text()); });
  await page.evaluate(() => migrateRoutineSections());
  await page.evaluate(() => sp('routines')); await page.waitForTimeout(150);
  const isOpen = id => page.evaluate(id => document.getElementById(id).classList.contains('open'), id);
  const card = id => page.locator(`#routinesList .rc[data-id="${id}"]`);

  // Nothing destructive on the card itself: no pencil, no X, no button that calls editR/delR directly.
  const bare = await page.evaluate(() => [...document.querySelectorAll('#routinesList .rc button')].filter(b => /editR|delR/.test(b.getAttribute('onclick') || '') || b.textContent.trim() === '✕').length);
  check('routine menu: card has no direct Edit/Delete buttons', bare === 0, String(bare));
  check('routine menu: exactly one 3-dot button per card', await page.locator('#routinesList .rc .rc-more').count() === 2);

  // Tap-size at 390px, nothing overflowing.
  const geo = await page.evaluate(() => { const b = document.querySelector('#routinesList .rc[data-id="rm1"] .rc-more').getBoundingClientRect(), sec = document.querySelector('#routinesList').closest('.sec'), c = sec.getBoundingClientRect();
    return { w: b.width, h: b.height, br: b.right, cr: c.right, ow: document.documentElement.scrollWidth - innerWidth }; });
  check('routine menu: 3-dot tap target is at least 44x44 at 390px', geo.w >= 44 && geo.h >= 44, JSON.stringify(geo));
  check('routine menu: 3-dot button stays inside the My routines panel and the page has no horizontal overflow', geo.br <= geo.cr && geo.ow <= 0, JSON.stringify(geo));
  await page.screenshot({ path: `${SHOTS}/routine-menu-card.png` });

  // Opens on tap, titled with the routine; closes on backdrop, Escape, back.
  await card('rm2').locator('.rc-more').tap(); await page.waitForTimeout(150);
  check('routine menu: tapping 3-dot opens the menu with that routine\'s name', await isOpen('rMenuModal') && await page.locator('#rMenuName').textContent() === 'Pull Day');
  const rows = await page.evaluate(() => [...document.querySelectorAll('#rMenuModal .rmenu-row')].map(b => ({ t: b.textContent.trim(), h: b.getBoundingClientRect().height })));
  check('routine menu: menu has Edit and Delete rows, each at least 44px tall', rows.length === 2 && /Edit/.test(rows[0].t) && /Delete/.test(rows[1].t) && rows.every(r => r.h >= 44), JSON.stringify(rows));
  await page.screenshot({ path: `${SHOTS}/routine-menu-open.png` });
  await page.touchscreen.tap(195, 60); await page.waitForTimeout(150);
  check('routine menu: tap outside closes it', !(await isOpen('rMenuModal')));
  await card('rm2').locator('.rc-more').tap(); await page.waitForTimeout(150);
  await page.keyboard.press('Escape'); await page.waitForTimeout(150);
  check('routine menu: Escape closes it', !(await isOpen('rMenuModal')));
  await card('rm2').locator('.rc-more').tap(); await page.waitForTimeout(150);
  await page.evaluate(() => history.back()); await page.waitForTimeout(250);
  check('routine menu: back closes it and stays on Routines', !(await isOpen('rMenuModal')) && await page.locator('#page-routines').isVisible());

  // Edit: same editR path -> the Edit Routine sheet for that routine, menu gone.
  await card('rm2').locator('.rc-more').tap(); await page.waitForTimeout(150);
  await page.locator('#rMenuEdit').tap(); await page.waitForTimeout(250);
  const ed = await page.evaluate(() => ({ cr: document.getElementById('crModal').classList.contains('open'), t: document.getElementById('crTitle').textContent, n: document.getElementById('rName').value, eRid }));
  check('routine menu: Edit closes the menu and opens Edit Routine for that routine (editR)', !(await isOpen('rMenuModal')) && ed.cr && ed.t === 'Edit Routine' && ed.n === 'Pull Day' && ed.eRid === 'rm2', JSON.stringify(ed));
  await page.evaluate(() => history.back()); await page.waitForTimeout(250);
  check('routine menu: back after Edit closes the Edit Routine sheet (history entry handed over cleanly)', !(await isOpen('crModal')) && await page.locator('#page-routines').isVisible());

  // Delete: same delR path, its confirm unchanged; Cancel keeps the routine, OK deletes it.
  await card('rm2').locator('.rc-more').tap(); await page.waitForTimeout(150);
  await page.locator('#rMenuDel').tap(); await page.waitForTimeout(250);
  check('routine menu: Delete closes the menu and shows the existing "Delete this routine?" confirm', !(await isOpen('rMenuModal')) && await isOpen('confirmModal') && await page.locator('#cfMsg').textContent() === 'Delete this routine?');
  await page.locator('#cfCancel').tap(); await page.waitForTimeout(200);
  check('routine menu: cancelling the confirm deletes nothing', await page.evaluate(() => gR().length) === 2 && await card('rm2').count() === 1);
  await card('rm2').locator('.rc-more').tap(); await page.waitForTimeout(150);
  await page.locator('#rMenuDel').tap(); await page.waitForTimeout(250);
  await page.evaluate(() => document.getElementById('cfOk').click()); await page.waitForTimeout(250);
  check('routine menu: confirming deletes exactly that routine', JSON.stringify(await page.evaluate(() => gR().map(r => r.id))) === '["rm1"]' && await card('rm2').count() === 0);
  check('routine menu: no popup left open after the delete', await page.evaluate(() => !document.querySelector(POPUP_SEL)));

  // Reorder (drag list) still opens from My routines.
  await page.locator('#page-routines button', { hasText: 'Reorder' }).tap(); await page.waitForTimeout(200);
  check('routine menu: Reorder still opens the drag-reorder sheet', await isOpen('routineOrderModal') && await page.locator('#routineOrderList [data-id]').count() > 0);
  await page.evaluate(() => cm('routineOrderModal'));
  check('routine menu: no page errors', errors.length === 0, errors.join(' | '));
  check('routine menu: no console errors during the menu flows', consoleErrs.length === 0, consoleErrs.join(' | '));
  await ctx.close();
}
// Destructive actions round 2 (2026-10-16, tasks/2026-10-16-destructive-actions-round2.md): friends rows lose their X
// (removal only from the profile, now behind a confirm); Delete Workout, Delete/Hide Exercise and the profile photo's
// Delete sit behind the same 3-dot .mo sheet as the Routines menu, each existing confirm kept.
async function destructiveRound2() {
  const cex = [{ id: 'cexD2', name: 'My Cable Fly', muscle: 'chest', equip: 'cable', tracking: 'weight_reps', category: 'strength', notes: '', images: [], _c: true }];
  const W = { ...wk('2026-09-10', [ex('Barbell Bench Press', [[185, 5]])]), id: 'wd2a', name: 'Push A' };
  const W2 = { ...wk('2026-09-12', [ex('Barbell Bench Press', [[195, 3]])]), id: 'wd2b', name: 'Push B' };
  const { page, ctx, errors } = await phone({ seed: { cex, hist: [W, W2], routines: [], prof: { name: 'Tester', username: '@tester', code: '@tester', avatarUrl: 'x?v=1' } }, now: SEP15 });
  const consoleErrs = []; page.on('console', m => { if (m.type() === 'error') consoleErrs.push(m.text() + ' @ ' + (m.location().url || '')); });
  const isOpen = id => page.evaluate(id => document.getElementById(id).classList.contains('open'), id);
  const top = () => page.evaluate(() => (topPopup() || {}).id || '');
  const rows = () => page.evaluate(() => [...document.querySelectorAll('#actMenu .rmenu-row')].map(b => ({ t: b.textContent.trim(), h: b.getBoundingClientRect().height, del: b.classList.contains('del') })));
  const cfMsg = () => page.locator('#cfMsg').textContent();

  // #1/#2 Friends: no X on any row, the row still opens the profile, Remove Friend asks first.
  await adv3FakeFriends(page);
  await page.evaluate(() => refreshFriends()); await page.waitForTimeout(100);
  await page.evaluate(() => sp('leaderboard')); await page.waitForTimeout(150);
  const fr = await page.evaluate(() => [...document.querySelectorAll('#lbFriends .fc, #lbBuddies .fc')].map(r => ({ x: [...r.querySelectorAll('button')].filter(b => b.textContent.trim() === '✕' || /rmFr/.test(b.getAttribute('onclick') || '')).length, open: r.getAttribute('onclick') })));
  check('round2 friends: the friend row renders', fr.length === 1, JSON.stringify(fr));
  check('round2 friends: no remove X (or any rmFr button) on the row', fr.every(r => r.x === 0), JSON.stringify(fr));
  check('round2 friends: the row still opens that friend\'s profile', fr[0] && fr[0].open === "openFriend('@pal')", JSON.stringify(fr));
  await page.screenshot({ path: `${SHOTS}/round2-friends-row.png` });
  await page.locator('#lbFriends .fc').first().tap(); await page.waitForTimeout(200);
  check('round2 friends: tapping the row opens the profile popup', await isOpen('fpModal'));
  await page.locator('#fpRemove').tap(); await page.waitForTimeout(200);
  check('round2 friends: Remove Friend shows "Remove this friend?" first', await isOpen('confirmModal') && await cfMsg() === 'Remove this friend?');
  await page.locator('#cfCancel').tap(); await page.waitForTimeout(200);
  const codes = () => page.evaluate(() => friendSrc().map(f => f.code).join(','));
  check('round2 friends: Cancel keeps the friend (no server delete) and the profile stays open', (await codes()) === '@pal' && await page.evaluate(() => __fk.rows.length) === 1 && await isOpen('fpModal'));
  await page.locator('#fpRemove').tap(); await page.waitForTimeout(200);
  await page.evaluate(() => document.getElementById('cfOk').click()); await page.waitForTimeout(400);
  check('round2 friends: OK removes the friend and closes the profile', (await codes()) === '' && await page.evaluate(() => __fk.rows.length) === 0 && !(await isOpen('fpModal')));
  check('round2 friends: no popup left open after removing', await page.evaluate(() => !document.querySelector(POPUP_SEL)));

  // #3 Workout detail: no Delete button in the popup body; Edit/Save as Routine stay; 3-dot lists all three.
  await page.evaluate(() => { sp('home'); openWD('wd2a'); }); await page.waitForTimeout(200);
  const wdBtns = await page.evaluate(() => [...document.querySelectorAll('#wdModal button')].filter(b => b.offsetParent).map(b => b.textContent.trim()));
  check('round2 workout: no visible Delete Workout button in the popup', !wdBtns.some(t => /Delete/.test(t)), JSON.stringify(wdBtns));
  check('round2 workout: Edit Workout and Save as Routine still shown', wdBtns.includes('Edit Workout') && wdBtns.includes('Save as Routine'), JSON.stringify(wdBtns));
  const wg = await page.evaluate(() => { const b = document.getElementById('wdMore').getBoundingClientRect(); return { w: b.width, h: b.height, r: b.right, vw: innerWidth, ow: document.documentElement.scrollWidth - innerWidth }; });
  check('round2 workout: 3-dot is at least 44x44 and on screen at 390px', wg.w >= 44 && wg.h >= 44 && wg.r <= wg.vw && wg.ow <= 0, JSON.stringify(wg));
  await page.screenshot({ path: `${SHOTS}/round2-workout-popup.png` });
  await page.locator('#wdMore').tap(); await page.waitForTimeout(200);
  const wr = await rows();
  check('round2 workout: menu opens on top of the workout popup', await top() === 'actMenu' && await isOpen('wdModal'));
  check('round2 workout: rows Edit Workout / Save as Routine / Delete Workout (only Delete red), each >=44px', wr.map(r => r.t).join('|') === 'Edit Workout|Save as Routine|Delete Workout' && wr.map(r => r.del).join() === 'false,false,true' && wr.every(r => r.h >= 44), JSON.stringify(wr));
  await page.screenshot({ path: `${SHOTS}/round2-workout-menu.png` });
  await page.touchscreen.tap(195, 40); await page.waitForTimeout(200);
  check('round2 workout: tap outside closes only the menu', !(await isOpen('actMenu')) && await isOpen('wdModal'));
  await page.locator('#wdMore').tap(); await page.waitForTimeout(150);
  await page.keyboard.press('Escape'); await page.waitForTimeout(150);
  check('round2 workout: Escape closes only the menu', !(await isOpen('actMenu')) && await isOpen('wdModal'));
  await page.locator('#wdMore').tap(); await page.waitForTimeout(150);
  await page.evaluate(() => history.back()); await page.waitForTimeout(250);
  check('round2 workout: back closes only the menu', !(await isOpen('actMenu')) && await isOpen('wdModal'));
  await page.locator('#wdMore').tap(); await page.waitForTimeout(150);
  await page.locator('#actMenu-edit').tap(); await page.waitForTimeout(250);
  check('round2 workout: Edit Workout row opens Edit Workout for it', !(await isOpen('actMenu')) && await isOpen('weModal') && await page.evaluate(() => weId) === 'wd2a');
  await page.evaluate(() => { cm('weModal'); if (!document.getElementById('wdModal').classList.contains('open')) openWD('wd2a'); }); await page.waitForTimeout(150);
  await page.locator('#wdMore').tap(); await page.waitForTimeout(150);
  await page.locator('#actMenu-del').tap(); await page.waitForTimeout(250);
  check('round2 workout: Delete row shows the existing "Delete this workout?" confirm', !(await isOpen('actMenu')) && await isOpen('confirmModal') && await cfMsg() === 'Delete this workout?');
  await page.locator('#cfCancel').tap(); await page.waitForTimeout(200);
  check('round2 workout: Cancel deletes nothing and keeps the popup', await page.evaluate(() => gH().length) === 2 && await isOpen('wdModal'));
  await page.locator('#wdMore').tap(); await page.waitForTimeout(150);
  await page.locator('#actMenu-del').tap(); await page.waitForTimeout(250);
  await page.evaluate(() => document.getElementById('cfOk').click()); await page.waitForTimeout(300);
  check('round2 workout: OK deletes exactly that workout (tombstoned), nothing left open', JSON.stringify(await page.evaluate(() => gH().map(w => w.id))) === '["wd2b"]' && await page.evaluate(() => S.g('deleted').includes('wd2a')) && await page.evaluate(() => !document.querySelector(POPUP_SEL)));
  await page.evaluate(() => openWD('wd2b')); await page.waitForTimeout(150);
  await page.locator('#wdMore').tap(); await page.waitForTimeout(150);
  await page.locator('#actMenu-saver').tap(); await page.waitForTimeout(250);
  check('round2 workout: Save as Routine row runs the same save', !(await isOpen('actMenu')) && (await isOpen('confirmModal') || await page.evaluate(() => gR().length) === 1));
  await page.evaluate(() => { while (closeTopPopup()); }); await page.waitForTimeout(150);

  // #4 Exercise info: Delete / Hide behind the 3-dot, confirm kept.
  await page.evaluate(() => { sp('exercises'); openExInfo('cexD2'); }); await page.waitForTimeout(200);
  const exBtns = await page.evaluate(() => [...document.querySelectorAll('#exInfoModal button')].map(b => b.textContent.trim()));
  check('round2 exercise: no Delete Exercise / Hide from Library button in the popup', !exBtns.some(t => /Delete Exercise|Hide from Library/.test(t)), JSON.stringify(exBtns));
  check('round2 exercise: Favorite and Edit still shown', exBtns.some(t => /Favorite/.test(t)) && exBtns.includes('Edit'), JSON.stringify(exBtns));
  const eg = await page.evaluate(() => { const b = document.getElementById('exInfoMore').getBoundingClientRect(); return { w: b.width, h: b.height, r: b.right, vw: innerWidth }; });
  check('round2 exercise: 3-dot is at least 44x44 and on screen', eg.w >= 44 && eg.h >= 44 && eg.r <= eg.vw, JSON.stringify(eg));
  await page.locator('#exInfoMore').tap(); await page.waitForTimeout(200);
  const er = await rows();
  check('round2 exercise: custom exercise menu is Edit / Delete Exercise', er.map(r => r.t).join('|') === 'Edit|Delete Exercise' && er[1].del && er.every(r => r.h >= 44), JSON.stringify(er));
  await page.screenshot({ path: `${SHOTS}/round2-exercise-menu.png` });
  await page.locator('#actMenu-edit').tap(); await page.waitForTimeout(250);
  check('round2 exercise: Edit row opens the edit form for it', !(await isOpen('actMenu')) && await isOpen('ceModal'));
  await page.evaluate(() => { cm('ceModal'); openExInfo('cexD2'); }); await page.waitForTimeout(150);
  await page.locator('#exInfoMore').tap(); await page.waitForTimeout(150);
  await page.locator('#actMenu-del').tap(); await page.waitForTimeout(250);
  check('round2 exercise: Delete row shows the existing delete confirm', await isOpen('confirmModal') && /^Delete this custom exercise\?/.test(await cfMsg()));
  await page.locator('#cfCancel').tap(); await page.waitForTimeout(200);
  check('round2 exercise: Cancel keeps it', await page.evaluate(() => gCEx().length) === 1);
  await page.locator('#exInfoMore').tap(); await page.waitForTimeout(150);
  await page.locator('#actMenu-del').tap(); await page.waitForTimeout(250);
  await page.evaluate(() => document.getElementById('cfOk').click()); await page.waitForTimeout(250);
  check('round2 exercise: OK deletes it and closes the popup', await page.evaluate(() => gCEx().length) === 0 && await page.evaluate(() => !document.querySelector(POPUP_SEL)));
  await page.evaluate(() => openExInfo('Barbell_Squat')); await page.waitForTimeout(150);
  await page.locator('#exInfoMore').tap(); await page.waitForTimeout(150);
  check('round2 exercise: built-in exercise menu is Edit / Hide from Library', (await rows()).map(r => r.t).join('|') === 'Edit|Hide from Library');
  await page.locator('#actMenu-del').tap(); await page.waitForTimeout(250);
  check('round2 exercise: Hide shows the existing hide confirm', /^Hide this exercise/.test(await cfMsg()));
  await page.evaluate(() => document.getElementById('cfOk').click()); await page.waitForTimeout(250);
  check('round2 exercise: OK hides the built-in exercise', await page.evaluate(() => gHidden().includes('Barbell_Squat')));

  // #9 Profile photo: "Edit Photo" (no bare Remove) -> Edit (picker) / Delete (no extra confirm).
  await page.evaluate(() => { sp('home'); openProf(); }); await page.waitForTimeout(200);
  const pv = () => page.evaluate(() => [...document.querySelectorAll('#profModal button')].filter(b => b.offsetParent).map(b => b.textContent.trim()));
  const pb = await pv();
  check('round2 photo: with a photo there is an Edit Photo button and no Remove / Change Photo', pb.includes('Edit Photo') && !pb.includes('Remove') && !pb.includes('Change Photo'), JSON.stringify(pb));
  await page.screenshot({ path: `${SHOTS}/round2-photo-button.png` });
  await page.locator('#avEditBtn').tap(); await page.waitForTimeout(200);
  const ar = await rows();
  check('round2 photo: Edit Photo opens Edit / Delete on top of the profile', await top() === 'actMenu' && ar.map(r => r.t).join('|') === 'Edit|Delete' && ar[1].del && ar.every(r => r.h >= 44), JSON.stringify(ar));
  await page.screenshot({ path: `${SHOTS}/round2-photo-menu.png` });
  const chooser = page.waitForEvent('filechooser', { timeout: 2000 }).then(() => true, () => false);
  await page.locator('#actMenu-edit').tap();
  check('round2 photo: Edit opens the existing photo picker (#avFile)', await chooser && !(await isOpen('actMenu')) && await isOpen('profModal'));
  await page.locator('#avEditBtn').tap(); await page.waitForTimeout(150);
  await page.locator('#actMenu-del').tap(); await page.waitForTimeout(300);
  check('round2 photo: Delete removes the photo with no extra confirm', await page.evaluate(() => gProf().avatarUrl) === '' && !(await isOpen('confirmModal')) && !(await isOpen('actMenu')) && await isOpen('profModal'));
  const pa = await pv();
  check('round2 photo: with no photo, Change Photo is back and Edit Photo is hidden', pa.includes('Change Photo') && !pa.includes('Edit Photo'), JSON.stringify(pa));
  await page.evaluate(() => cm('profModal'));

  check('round2: no page errors', errors.length === 0, errors.join(' | '));
  // The harness aborts every supabase request, so the seeded avatar's image load fails by design (same as before this change).
  const realErrs = consoleErrs.filter(e => !/ERR_FAILED @ https:\/\/[^/]*supabase\.co\//.test(e));
  check('round2: no console errors during the flows (harness-blocked supabase loads excluded)', realErrs.length === 0, realErrs.join(' | '));
  await ctx.close();
}
async function calLiveToday() {
  // Task card 2026-10-19 (calendar-worked-live-exercise): the standing rule is "Home calendar highlights a day once its
  // first exercise is done" (2026-10-06, topic 620). A workout still in progress today (aw, not yet in hist) must light
  // today's cell the moment a set is marked done; past/future days keep reading history only.
  const OCT19 = new Date('2026-10-19T12:00:00-06:00');
  const cex = [{ id: 'cex1', name: 'Barbell Bench Press', muscle: 'chest', equip: 'barbell', tracking: 'weight_reps', category: 'strength', notes: '', images: [], _c: true }];
  const { page, ctx, errors } = await phone({ seed: { cex, routines: [{ id: 'r1', name: 'Push', desc: '', exercises: ['cex1'] }],
    hist: [wk('2026-10-15', [ex('Barbell Bench Press', [[135, 8]])])] }, now: OCT19 });
  const cls = ds => page.evaluate(ds => { const el = [...document.querySelectorAll('#calGrid .cd')].find(c => (c.getAttribute('onclick') || '').includes(`'${ds}'`)); return el ? el.className : null; }, ds);
  await page.evaluate(() => sp('home'));
  check('cal live: today starts unlit with nothing logged', await cls('2026-10-19') === 'cd today', await cls('2026-10-19'));
  await page.evaluate(() => startRW('r1'));
  await page.waitForTimeout(150);
  await page.evaluate(() => sp('home'));   // workout started, no set done yet
  check('cal live: a started workout with no set done does not light today', await cls('2026-10-19') === 'cd today', await cls('2026-10-19'));
  await page.evaluate(() => sap());
  await page.waitForTimeout(150);
  const w = page.locator('#wSession input.si').nth(0), r = page.locator('#wSession input.si').nth(1);
  await w.tap(); await page.keyboard.type('135'); await r.tap(); await page.keyboard.type('8');
  await page.locator('#wSession .sd').first().tap();
  await page.evaluate(() => cm('restModal'));
  check('cal live: set is done in aw, not finished (hist still has only the 10-15 workout)', await page.evaluate(() => aw && aw.exercises[0].sets[0].done && gH().length === 1));
  await page.evaluate(() => sp('home'));   // back to Home mid-workout, resume bar showing
  await page.waitForTimeout(150);
  check('cal live: today lights (cd worked today) once the first set is done, without Finish', await cls('2026-10-19') === 'cd worked today', await cls('2026-10-19'));
  check('cal live: resume bar is up (really mid-workout on Home)', await page.evaluate(() => document.getElementById('resumeBar').classList.contains('show')));
  await page.screenshot({ path: `${SHOTS}/cal-live-today-midworkout.png` });
  check('cal live: past finished day is worked, not today', await cls('2026-10-15') === 'cd worked', await cls('2026-10-15'));
  check('cal live: past empty day is missed', await cls('2026-10-14') === 'cd missed', await cls('2026-10-14'));
  check('cal live: future day is future', await cls('2026-10-20') === 'cd future', await cls('2026-10-20'));
  // Un-checking the only done set takes today back to unlit (display follows aw, nothing sticky).
  await page.evaluate(() => { togSet(0, 0); sp('home'); });
  check('cal live: un-checking the only done set unlights today again', await cls('2026-10-19') === 'cd today', await cls('2026-10-19'));
  await page.evaluate(() => { togSet(0, 0); cm('restModal'); });
  // Finish: hist picks up today, aw is gone; still one plain "cd worked today" cell.
  await page.evaluate(() => finishW(true));
  await page.waitForTimeout(400);
  await page.evaluate(() => sp('home'));
  check('cal live: after Finish aw is cleared and today is in history', await page.evaluate(() => !aw && gH().some(x => dayKey(x.date) === '2026-10-19')));
  check('cal live: after Finish today still reads cd worked today (no double class)', await cls('2026-10-19') === 'cd worked today', await cls('2026-10-19'));
  check('cal live: exactly one cell for today', await page.evaluate(() => [...document.querySelectorAll('#calGrid .cd')].filter(c => (c.getAttribute('onclick') || '').includes("'2026-10-19'")).length) === 1);
  check('cal live: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();

  // A workout started last night at 11:50pm and still running at 12:10am (touched just now, so not auto-finished) belongs
  // to yesterday: it must not light today, and its own past day stays history-only per the card until it is finished.
  const NIGHT = new Date('2026-10-19T00:10:00-06:00');
  const old = { id: 'wold', routineId: null, name: 'Late', date: new Date('2026-10-18T23:50:00-06:00').toISOString(),
    exercises: [{ exId: 'cex1', name: 'Barbell Bench Press', muscle: 'chest', tracking: 'weight_reps', sets: [{ weight: 60, reps: 8, done: true }] }] };
  const p2 = await phone({ seed: { cex, activeWorkout: { aw: old, awStart: +new Date(old.date), awTouch: +NIGHT } }, now: NIGHT });
  // renderHome() directly, not sp('home') -- a non-stale aw leaves maybeResumeAW()'s "Resume?"
  // confirm open and deliberately unanswered here; sp() now closes any open popup on a tab
  // switch (the nav-tab-closes-popup fix), which would answer it as Cancel and discard aw.
  await p2.page.evaluate(() => renderHome());
  const c2 = ds => p2.page.evaluate(ds => { const el = [...document.querySelectorAll('#calGrid .cd')].find(c => (c.getAttribute('onclick') || '').includes(`'${ds}'`)); return el ? el.className : null; }, ds);
  check('cal live: past-midnight aw from 10-18 is still live (not auto-finished)', await p2.page.evaluate(() => !!aw && aw.id === 'wold' && gH().length === 0));
  check('cal live: a still-running aw from 10-18 does not light today', await c2('2026-10-19') === 'cd today', await c2('2026-10-19'));
  check('cal live: a still-running aw from 10-18 leaves 10-18 history-only (missed)', await c2('2026-10-18') === 'cd missed', await c2('2026-10-18'));
  check('cal live: past-midnight page has no page errors', p2.errors.length === 0, p2.errors.join(' | '));
  await p2.ctx.close();

  // 2026-10-06 regression: finished workout today, no aw -> worked + today.
  const p3 = await phone({ seed: { hist: [wk('2026-10-19', [ex('Barbell Bench Press', [[135, 8]])], { hour: 9 })] }, now: OCT19 });
  await p3.page.evaluate(() => sp('home'));
  const t3 = await p3.page.evaluate(() => [...document.querySelectorAll('#calGrid .cd')].find(c => (c.getAttribute('onclick') || '').includes("'2026-10-19'")).className);
  check('cal live: finished-today with no aw still reads cd worked today (2026-10-06 fix)', t3 === 'cd worked today' && await p3.page.evaluate(() => !aw), t3);
  await p3.ctx.close();
}
async function pickerAddBar() {
  // Grant Berry, 2026-11-11: in the exercise picker the "Add Selected" bar was hidden behind the bottom nav
  // (only the X showed), so checked exercises looked discarded. The bar must end ABOVE the nav's box, be
  // the element actually hit at its centre, and X with checked-but-unadded exercises must never drop them silently.
  const rect = (page, sel) => page.evaluate(sel => { const r = document.querySelector(sel).getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right }; }, sel);
  for (const [name, width, height] of [['iPhone SE', 375, 667], ['iPhone 16', 393, 852], ['iPhone 16 Pro Max', 440, 956]]) {
    const { page, ctx, errors } = await phone({ width, height, seed: { routines: [{ id: 'r1', name: 'Push', desc: '', exercises: ['Barbell_Squat'] }] } });
    for (const mode of ['new routine', 'edit routine']) {
      await page.evaluate(m => { sp('routines'); if (m === 'new routine') openCR(); else editR('r1'); openAEModal('routine'); }, mode);
      await page.waitForTimeout(500);
      await page.evaluate(() => { const r = [...document.querySelectorAll('#aeList [id^=esr-]')].find(e => !e.classList.contains('selected')); r.click(); });
      await page.waitForTimeout(200);
      const bar = await rect(page, '#msBar'), btn = await rect(page, '#msBar button'), nav = await rect(page, 'nav');
      const tag = `picker bar [${name}, ${mode}]`;
      check(`${tag}: Add Selected is visible and inside the viewport`, bar.bottom <= height && btn.top >= 0 && btn.bottom - btn.top > 20, JSON.stringify({ bar, btn }));
      check(`${tag}: bar sits above the nav (no bounding-box overlap)`, bar.bottom <= nav.top + 0.5, JSON.stringify({ bar, nav }));
      check(`${tag}: the button is what a tap at its centre hits`, await page.evaluate(() => { const b = document.querySelector('#msBar button').getBoundingClientRect(); return !!document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2).closest('#msBar button'); }));
      check(`${tag}: last list row is not hidden under the bar`, await page.evaluate(() => { const l = document.getElementById('aeList'); l.scrollTop = l.scrollHeight; const rows = l.querySelectorAll('[id^=esr-]'); return rows[rows.length - 1].getBoundingClientRect().bottom <= document.getElementById('msBar').getBoundingClientRect().top + 1; }));
      if (name === 'iPhone 16' && mode === 'new routine') await page.screenshot({ path: `${SHOTS}/picker-add-bar.png` });
      // X with an unadded checked exercise: asks, never silently discards.
      await page.locator('#aeModal .cb').tap();
      await page.waitForTimeout(150);
      check(`${tag}: X with checked exercises asks first (picker stays, confirm up)`, await page.evaluate(() => document.getElementById('aeModal').classList.contains('open') && document.getElementById('confirmModal').classList.contains('open')));
      await page.locator('#cfCancel').tap();   // Discard
      await page.waitForTimeout(150);
      check(`${tag}: Discard closes the picker without adding`, await page.evaluate(m => !document.getElementById('aeModal').classList.contains('open') && rExs.length === (m === 'new routine' ? 0 : 1), mode));
      // Keep the selection: reopen, check one, X, tap the primary button => it is added.
      await page.evaluate(() => openAEModal('routine'));
      await page.waitForTimeout(400);
      await page.evaluate(() => { [...document.querySelectorAll('#aeList [id^=esr-]')].find(e => !e.classList.contains('selected')).click(); });
      const before = await page.evaluate(() => rExs.length);
      await page.locator('#aeModal .cb').tap(); await page.waitForTimeout(150);
      await page.evaluate(() => document.getElementById('cfOk').click()); await page.waitForTimeout(200);
      check(`${tag}: X then "Add" confirm adds the checked exercise`, await page.evaluate(b => !document.getElementById('aeModal').classList.contains('open') && rExs.length === b + 1, before));
      await page.evaluate(() => { cm('crModal'); });
    }
    // X with nothing new checked closes straight away (no nag). Flag 12/16: the X is hidden then and swipe-down
    // runs the same close button, so call it directly.
    await page.evaluate(() => { openCR(); openAEModal('routine'); });
    await page.waitForTimeout(300);
    await page.evaluate(() => document.querySelector('#aeModal .cb').click()); await page.waitForTimeout(150);
    check(`picker bar [${name}]: X with nothing checked closes with no prompt`, await page.evaluate(() => !document.getElementById('aeModal').classList.contains('open') && !document.getElementById('confirmModal').classList.contains('open')));
    // Live workout add / switch: single-tap pick, no bar needed, tapping a row adds + closes.
    await page.evaluate(() => { startEmpty(); openAEModal('workout'); });
    await page.waitForTimeout(400);
    check(`picker bar [${name}]: live-workout picker has no confirm bar (tap adds directly)`, await page.evaluate(() => document.getElementById('msBar').style.display === 'none'));
    await page.evaluate(() => document.querySelector('#aeList [id^=esr-]').click());
    await page.waitForTimeout(200);
    check(`picker bar [${name}]: live-workout tap adds the exercise and closes`, await page.evaluate(() => aw.exercises.length === 1 && !document.getElementById('aeModal').classList.contains('open')));
    check(`picker bar [${name}]: no page errors`, errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
}
const MGROUPS_ok = (sc, only) => Object.entries(sc).every(([g, v]) => g === only || v === 0);

await startServer();
await launch();
try {
  for (const s of [regression, workoutFlow, tapToClear, coward, consistency, prMaxing, jacked, monthly, achievementsPage, narrowAndShots, pastPRs, prReconcile, portraitLock, suggestions, suggestTrained, badgeLadders, sourcedRepCardio, benchGoodlift, confirmCentered, cardioOrder, typeRulebook, haptics, tricepsTier, lifetimeAvgMin, crunchRegex, builtinMachines, exerciseAudit, multiMuscleCredit, profileTabs, signOutCancel, badgeStandard, benchSubstitutes, maxingStandards, badgePopupSections, timedHolds, avatarLightbox, exercisePhoto, backExtLoad, backExtRepair, popupScrollLock, navPinned, importUnits, importMalformed, resetPR, topPRRaw, monthReset, dipRepair, hevyRelabel, categoryChips, routineSwapPrompt, bodyWeightMerge, androidBack, cardioHoldEdit, weightEditUnchanged, cardioHoldBackfill, adv2StartOverOpen, adv2StorageFull, adv2ReorderAtEnd, adv2CorruptHist, adv2SignOutMidWorkout, adv2SignOutHung, adv2TabSpam, adv3TwoTabs, adv3SwUpdate, adv3FriendRemove, adv3CopyFriendWorkout, adv3CopyFriendWorkoutRecreatesMissing, friendLastFiveAndExNotes, adv3UnitSwitchBW, adv3BackdatedOrder, adv3ImportDates, adv4BadgeUnits, adv4PlateUnit, adv4StreakDST, adv4Consistency, adv4ImportRuns, adv4DeleteRun, adv4MergeOrder, adv4SignOutOtherTab, adv4SessionLost, adv4Back, adv4RemoveExercise, adv4BigHistory, adv4ModalFocus, doubleVolume, singleBoth, badgesDoneOnly, gymYears, routineMenu, destructiveRound2, calLiveToday, pickerAddBar, ...AUTH_FLOW_SUITES, ...PASSWORD_RESET_SUITES, ...STANDALONE_GAP_SUITES, ...SUGGESTED_SUITES, ...LIVE_SUITES, ...WEEKLY_REVIEW_SUITES, ...HIGH_FINDINGS_SUITES, ...EXERCISE_PHOTO_SUITES, ...NAV_OVERLAP_SUITES, ...BW_DEFAULT_SUITES, ...ROUTINE_MERGE_SUITES, ...METRICS_NONCORE_SUITES, ...SUPERSET_PICK_SUITES, ...TAB_FREEZE_SUITES].filter(s => !process.env.JK_ONLY || process.env.JK_ONLY.split(',').includes(s.name))) {   // JK_ONLY=suiteA,suiteB runs a subset
    try { await s(); } catch (e) { check(`${s.name}: suite crashed`, false, e.stack.split('\n').slice(0, 3).join(' ')); }
  }
} finally { await close(); stopServer(); }
const pass = results.filter(r => r.ok).length;
console.log(`\n${pass}/${results.length} passed`);
process.exit(pass === results.length ? 0 : 1);
