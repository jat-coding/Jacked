// Project review 2026-12-06: live repro + fix check for the 9 behaviour findings among the 11 high ones
// (research/project-review-jacked-pwa-weekly-20261206/report.md #1-#9). #10 (BUILD) and #11
// (SUPABASE_SETUP.sql) are covered below / in supabase/tests/setup_sql_test.mjs.
import { phone, check } from './harness.mjs';

const wait = ms => new Promise(r => setTimeout(r, ms));

async function hf1ObIdsUnique() {
  const { page, ctx, errors } = await phone({});
  const r = await page.evaluate(() => {
    const step = document.getElementById('obCode').closest('.ob-step');
    return { dup: document.querySelectorAll('[id="ob2"]').length, resolves: document.getElementById(step.id) === step };
  });
  check('review #1: the "You\'re all set" step has its own id (obNext1 reaches it, not the reset form)', r.dup === 1 && r.resolves, JSON.stringify(r));
  check('hf1: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}

async function hf2RenameSurvivesEdit() {
  const { page, ctx } = await phone({});
  const r = await page.evaluate(async () => {
    const id = WARMUPS[0].id;
    S.s('exRename', { [id]: 'My Renamed Lift' });
    openEditEx(id);
    document.getElementById('ceNotes').value = 'only notes changed';
    saveCE();
    return { rn: gRenameEx()[id], name: byId(id).name };
  });
  check('review #2: editing only the notes keeps the user\'s rename', r.rn === 'My Renamed Lift' && r.name === 'My Renamed Lift', JSON.stringify(r));
  await ctx.close();
}

async function hf3EquipUntouched() {
  const { page, ctx } = await phone({});
  const r = await page.evaluate(async () => {
    const id = 'hf_ez_curl';
    allDB.push({ id, name: 'EZ-Bar Curl', equipment: 'e-z curl bar', primaryMuscles: ['biceps'], images: [], instructions: [], category: 'strength', force: 'pull', level: 'beginner', mechanic: 'isolation', secondaryMuscles: [] });
    const before = byId(id).equip;
    openEditEx(id);
    document.getElementById('ceNotes').value = 'note';
    saveCE();
    const after = byId(id).equip;
    // and a deliberate change still applies
    openEditEx(id); document.getElementById('ceEquip').value = 'dumbbell'; saveCE();
    return { before, after, changed: byId(id).equip };
  });
  check('review #3: a notes-only save leaves equipment the dropdown cannot show untouched', r.before === 'e-z curl bar' && r.after === 'e-z curl bar', JSON.stringify(r));
  check('review #3: choosing equipment on purpose still saves it', r.changed === 'dumbbell', JSON.stringify(r));
  await ctx.close();
}

async function hf4CuratedKeepsRunningWorkout() {
  const { page, ctx } = await phone({});
  const r = await page.evaluate(async () => {
    dbLoaded = false; dbLoading = true; loadDB = () => {};
    const p = startCuratedRoutine(0, 0);
    aw = { id: 'wMine', routineId: null, name: 'Mine', date: new Date().toISOString(), exercises: [{ exId: 'x', name: 'X', sets: [{ done: true, weight: 100, reps: 5 }] }] };
    dbLoaded = true; dbLoading = false;
    await p;
    return aw && aw.id;
  });
  check('review #4: a workout started during the curated DB wait is not overwritten', r === 'wMine', String(r));
  await ctx.close();
}

async function hf5OtherSessionSkipsSavedOne() {
  const { page, ctx } = await phone({});
  const r = await page.evaluate(async () => {
    S.s('hist', [{ id: 'wOld', date: new Date().toISOString(), name: 'Old', exercises: [], sets: 0 }]);
    aw = { id: 'wNew', exercises: [], name: 'New', date: new Date().toISOString() };
    let asked = 0; showConfirm = async () => { asked++; return true; };
    liveFlushFinishQ = async () => {};
    const out = await liveOtherSession({ session_id: 'wOld', doc: {}, status: 'active', updated_by: 'watch' });
    return { out, asked, id: aw.id };
  });
  check('review #5: no "Add to it" offer for a session this phone already saved; new workout stays separate', r.out === 'solo' && r.asked === 0 && r.id === 'wNew', JSON.stringify(r));
  await ctx.close();
}

async function hf6EditedWorkoutWinsMerge() {
  const { page, ctx } = await phone({});
  const r = await page.evaluate(() => {
    const d = new Date().toISOString();
    const stale = { id: 'w1', date: d, name: 'W', exercises: [], marker: 'stale' };
    const edited = { ...stale, marker: 'edited', eat: Date.now() };
    const toB = mergeBackup({ jk_hist: [edited] }, { jk_hist: [stale] }).jk_hist.find(w => w.id === 'w1');   // stale device sees cloud edit
    const toA = mergeBackup({ jk_hist: [stale] }, { jk_hist: [edited] }).jk_hist.find(w => w.id === 'w1');   // editing device keeps its edit
    return { b: toB.marker, a: toA.marker };
  });
  check('review #6: a newer edit of a finished workout beats the stale copy in both directions', r.b === 'edited' && r.a === 'edited', JSON.stringify(r));
  await ctx.close();
}

async function hf7hf8ImportReplacesAndMarksDirty() {
  const { page, ctx } = await phone({});
  const r = await page.evaluate(async () => {
    localStorage.setItem('jk_prof', JSON.stringify({ name: 'Me', code: '@me', username: '@me' }));
    localStorage.setItem('jk_routines', JSON.stringify([{ id: 'r1', name: 'A', exercises: [] }]));
    localStorage.removeItem('jacked_syncDirty');
    showConfirm = async () => true;
    const file = JSON.stringify({ _app: 'jacked', data: { jk_hist: [{ id: 'wImp', date: new Date().toISOString(), name: 'Imp', exercises: [], sets: 0 }] } });
    importJsonBackup(file);
    await wait2(50);
    return { routines: localStorage.getItem('jk_routines'), prof: localStorage.getItem('jk_prof'), hist: localStorage.getItem('jk_hist'), dirty: localStorage.getItem('jacked_syncDirty') };
    function wait2(ms) { return new Promise(r => setTimeout(r, ms)); }
  });
  check('review #7: import REPLACES - a key the file lacks does not survive', r.routines === null, JSON.stringify(r));
  check('review #7: import keeps this device\'s own profile/identity', !!r.prof && r.prof.includes('@me'), JSON.stringify(r));
  check('review #7: the imported data landed', !!r.hist && r.hist.includes('wImp'), JSON.stringify(r));
  check('review #8: imported data is marked unsynced (so it pushes, and sign-out will not call it backed up)', r.dirty === '1', JSON.stringify(r));
  await ctx.close();
}

async function hf9RenameRefusedOffline() {
  const { page, ctx } = await phone({});
  const r = await page.evaluate(async () => {
    localStorage.setItem('jk_prof', JSON.stringify({ name: 'Me', code: '@oldname', username: '@oldname' }));
    supaOnline = () => false;
    document.getElementById('profName').value = 'Me';
    document.getElementById('profUser').value = '@newname';
    await saveProf();
    return JSON.parse(localStorage.getItem('jk_prof'));
  });
  check('review #9: renaming while the server client is unavailable is refused (device keeps matching the server)', r.code === '@oldname' && r.username === '@oldname', JSON.stringify(r));
  await ctx.close();
}

async function hf10BuildBumped() {
  const { page, ctx } = await phone({});
  const b = await page.evaluate(() => BUILD);
  check('review #10: BUILD is no longer the 2026-10-26 value', b !== 'v1.11.0', b);
  await ctx.close();
}

export const HIGH_FINDINGS_SUITES = [hf1ObIdsUnique, hf2RenameSurvivesEdit, hf3EquipUntouched, hf4CuratedKeepsRunningWorkout, hf5OtherSessionSkipsSavedOne, hf6EditedWorkoutWinsMerge, hf7hf8ImportReplacesAndMarksDirty, hf9RenameRefusedOffline, hf10BuildBumped];
