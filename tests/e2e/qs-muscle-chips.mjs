// Start Workout muscle-group chips (Mr. Roni flag 12/7, Demo A 12/8): chips above the routine list filter it,
// best match first, and a chosen group offers a quick workout of his most-logged lifts for it.
// Run: PW=<node_modules/playwright> node tests/e2e/qs-muscle-chips.mjs
import { startServer, stopServer, launch, close, phone, check, results } from './harness.mjs';
import fs from 'fs';
const SHOTS = process.env.SHOTS || '/tmp/qsmc/shots'; fs.mkdirSync(SHOTS, { recursive: true });
const BENCH = 'Barbell_Bench_Press_-_Medium_Grip', SQUAT = 'Barbell_Squat', PULL = 'Pullups';
await startServer(); await launch();
const { page, ctx, errors } = await phone({ seed: {} });
await page.waitForFunction(() => dbLoaded && byId('Barbell_Squat').muscle && byId('Pullups').muscle, null, { timeout: 30000 });
// Pick real library ids by group so the test does not hard-code names that may drift.
const ids = await page.evaluate(() => {
  const by = g => allDB.map(e => byId(e.id)).filter(e => muscleGroup(e.muscle) === g && !/stretch/i.test(e.name)).slice(0, 3).map(e => e.id);
  return { chest: by('chest'), shoulders: by('shoulders'), biceps: by('biceps'), triceps: by('triceps'), back: by('back') };
});
const routines = [
  { id: 'rPush', name: 'Push Day', desc: '', exercises: [BENCH, ids.chest[0], ids.shoulders[0], ids.shoulders[1], ids.triceps[0]] },
  { id: 'rPull', name: 'Pull Day', desc: '', exercises: [PULL, ids.back[0], ids.back[1], ids.biceps[0]] },
  { id: 'rLeg', name: 'Leg Day', desc: '', exercises: [SQUAT] },
  { id: 'rChest', name: 'Chest Only', desc: '', exercises: [BENCH, ids.chest[0], ids.chest[1]] },
];
const day = n => new Date(Date.now() - n * 864e5).toISOString();
const set = { w: 100, r: 8, done: true };
const hist = [
  { id: 'h1', date: day(3), name: 'Chest', exercises: [{ exId: BENCH, name: 'Bench', sets: [set] }, { exId: ids.chest[1], name: 'x', sets: [set] }] },
  { id: 'h2', date: day(2), name: 'Chest', exercises: [{ exId: BENCH, name: 'Bench', sets: [set] }] },
  { id: 'h3', date: day(1), name: 'Arms', exercises: [{ exId: ids.biceps[0], name: 'Curl', sets: [set] }] },
];
await page.evaluate(({ routines, hist }) => { localStorage.setItem('jk_routines', JSON.stringify(routines)); localStorage.setItem('jk_hist', JSON.stringify(hist)); }, { routines, hist });
await page.evaluate(() => openQS());
await page.waitForTimeout(400);
const chips = async () => page.$$eval('#qsChips .chip', b => b.map(x => x.textContent.trim()));
const list = async () => page.$$eval('#qsRoutines .rc .rn', b => b.map(x => x.textContent.trim()));
const c0 = await chips();
console.log('chips', JSON.stringify(c0), 'list', JSON.stringify(await list()));
check('qs: chip row shows All + groups with counts', c0[0] === 'All4' && c0.includes('Chest2') && c0.includes('Back1') && c0.includes('Legs1'), JSON.stringify(c0));
check('qs: no Core or Glutes chip (squat files under Legs only)', !c0.some(c => c.startsWith('Core') || c.startsWith('Glutes')), JSON.stringify(c0));
check('qs: All shows every routine, newest first', JSON.stringify(await list()) === JSON.stringify(['Chest Only', 'Leg Day', 'Pull Day', 'Push Day']));
await page.screenshot({ path: SHOTS + '/qs-1-all.png' });
await page.locator('#qsChips .chip', { hasText: 'Chest' }).click();
const l1 = await list();
check('qs: Chest filters, quick workout first, best match next', l1[0] === 'Quick Chest Workout' && l1[1] === 'Chest Only' && l1[2] === 'Push Day' && l1.length === 3, JSON.stringify(l1));
check('qs: selected chip is on', await page.locator('#qsChips .chip.on').innerText() === 'Chest2');
await page.screenshot({ path: SHOTS + '/qs-2-chest.png' });
await page.locator('#qsChips .chip', { hasText: 'Legs' }).click();
const l2 = await list();
check('qs: Legs with no logged legs -> routine only, no quick row', JSON.stringify(l2) === JSON.stringify(['Leg Day']), JSON.stringify(l2));
await page.locator('#qsChips .chip.on').click();
console.log('after toggle', JSON.stringify(await chips()), JSON.stringify(await list()));
check('qs: tapping the active chip again returns to All', (await list()).length === 4 && (await page.locator('#qsChips .chip.on').innerText()) === 'All4');
// Arms: Push has 1 triceps of 5, Pull 1 biceps of 4 -> neither files under Arms; the logged curl still offers a quick workout.
const armsChip = (await chips()).find(c => c.startsWith('Arms'));
check('qs: Arms chip present via logged curl, 0 routines', armsChip === 'Arms0', String(armsChip));
await page.locator('#qsChips .chip', { hasText: 'Arms' }).click();
const l3 = await page.locator('#qsRoutines').innerText();
check('qs: Arms shows quick workout + empty note', l3.includes('Quick Arms Workout') && l3.includes('No arms routines yet'), l3.replace(/\n/g, ' | '));
await page.screenshot({ path: SHOTS + '/qs-3-arms.png' });
// Start the quick chest workout: modal closes, active workout seeded with his chest lifts, most-logged first.
await page.locator('#qsChips .chip', { hasText: 'Chest' }).click();
await page.locator('#qsRoutines .rc', { hasText: 'Quick Chest Workout' }).click();
await page.waitForTimeout(500);
const aw0 = await page.evaluate(() => aw && { name: aw.name, ids: aw.exercises.map(e => e.exId) });
check('qs: quick workout starts with bench first', aw0 && aw0.name === 'Chest' && aw0.ids[0] === 'Barbell_Bench_Press_-_Medium_Grip' && aw0.ids.length === 2, JSON.stringify(aw0));
check('qs: modal closed after start', !(await page.evaluate(() => document.getElementById('qsModal').classList.contains('open'))));
await page.screenshot({ path: SHOTS + '/qs-4-started.png' });
// Re-opening resets to All. Discard the active one first via the app's own state.
await page.evaluate(() => { aw = null; awStart = null; });
await page.evaluate(() => openQS()); await page.waitForTimeout(200);
check('qs: reopen resets to All', (await list()).length === 4);
// Starting a routine from a filtered list still works.
await page.locator('#qsChips .chip', { hasText: 'Back' }).click();
await page.locator('#qsRoutines .rc', { hasText: 'Pull Day' }).click();
await page.waitForTimeout(500);
check('qs: routine starts from filtered list', await page.evaluate(() => aw && aw.routineId === 'rPull'));
// No routines and no history: chips hidden, old empty text.
await page.evaluate(() => { aw = null; awStart = null; localStorage.setItem('jk_routines', '[]'); localStorage.setItem('jk_hist', '[]'); openQS(); });
await page.waitForTimeout(200);
check('qs: brand-new user sees no chip row', !(await page.locator('#qsChips').isVisible()) && (await page.locator('#qsRoutines').innerText()).includes('No routines yet'));
check('qs: no page errors', errors.length === 0, errors.join(' | '));
await ctx.close(); await close(); stopServer();
const bad = results.filter(r => !r.ok);
console.log(bad.length ? 'FAILED ' + bad.length : 'ALL PASSED ' + results.length);
process.exit(bad.length ? 1 : 0);
