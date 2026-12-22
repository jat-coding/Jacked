// Mr. Roni flags 12/21 (f1797913491 + his pick f1797915642): every curtain window (active workout, Add Exercise,
// Reorder, Version History, Start Workout ...) uses ONE grey fill, #1e1f26, not the old near-black #0a0a0b.
// Flags f1797914173 + f1797914184: Edit group opened by holding a group in the Start Workout sheet has no Back link
// and no START WORKOUT title (drag down closes it). The Routines tab (not a sheet) keeps its Back.
// Run: PW=<playwright> node tests/e2e/flags-1221c-grey-sheets-edit-group.mjs [outDir]
import { startServer, stopServer, launch, close, phone, check, wk, ex, results, STD_ID } from './harness.mjs';
const OUT = process.argv[2] || '/tmp';
const GREY = 'rgb(30, 31, 38)';
await startServer(); await launch();
try {
  const B = STD_ID['Barbell Bench Press'];
  const X = (id, name, muscle) => ({ id, name, muscle, equip: 'Barbell', tracking: 'weight_reps' });
  const cex = [X('t_bench', 'Bench Press', 'chest'), X('t_incl', 'Incline Press', 'chest')];
  const { page, errors } = await phone({ width: 393, height: 852, seed: { cex, bw: 80, routines: [{ id: 'r1', name: 'Legs', exercises: [B, 'Barbell_Squat'] }], hist: [wk('2026-12-10', [ex('Barbell Bench Press', [[185, 5]])])] } });
  // 1. every sheet panel resolves to the one grey
  const sheets = await page.evaluate(() => [...document.querySelectorAll('.mo:not(.pop) .md')].map(e => [e.closest('.mo').id, getComputedStyle(e).backgroundColor]));
  const off = sheets.filter(([, c]) => c !== 'rgb(30, 31, 38)');
  check(`all ${sheets.length} sheet panels are #1e1f26`, sheets.length > 5 && off.length === 0, JSON.stringify(off));
  check('--sheet-bg is #1e1f26', (await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--sheet-bg').trim())) === '#1e1f26');
  const probe = await page.evaluate(() => { const out = []; for (const [cls, host] of [['ae-grp', '#aeModal .md'], ['ptabs-panel', '#profModal .md']]) { const d = document.createElement('div'); d.className = cls; const w = document.createElement('div'); w.className = 'ptabs'; w.appendChild(d); document.querySelector(host).appendChild(w); out.push([cls, getComputedStyle(d).backgroundColor]); w.remove(); } return out; });
  check('in-sheet strips (Add Exercise group headers, Profile tab panel) use the same grey', probe.every(([, c]) => c === 'rgb(30, 31, 38)'), JSON.stringify(probe));
  // 2. active workout: header + the space between the cards are the grey
  await page.evaluate(() => startRW('r1')); await page.waitForTimeout(900);
  const aw = await page.evaluate(() => ({ hd: getComputedStyle(document.querySelector('#page-active .ab.aw-hd')).backgroundColor,
    mini: getComputedStyle(document.querySelector('#page-active .wmini')).backgroundColor, body: getComputedStyle(document.body).backgroundColor }));
  check('active workout header is #1e1f26', aw.hd === GREY, aw.hd);
  check('active workout mini strip is #1e1f26', aw.mini === GREY, aw.mini);
  check('behind the workout cards is #1e1f26', aw.body === GREY, aw.body);
  await page.screenshot({ path: `${OUT}/grey-active-workout.png` });
  // the pixel at the left edge between header and cards (where his picture showed near-black)
  const px = await page.evaluate(async () => { const r = document.querySelector('#page-active .ab.aw-hd').getBoundingClientRect(); return [6, Math.round(r.bottom + 8)]; });
  // 3. sheets opened for real: Add Exercise, Start Workout
  for (const [name, open, id] of [['add-exercise', () => openAEModal('add'), 'aeModal'], ['start-workout', () => { cm('qsModal'); openQS(); }, 'qsModal']]) {
    await page.evaluate(open).catch(() => {}); await page.waitForTimeout(500);
    await page.screenshot({ path: `${OUT}/grey-${name}.png` }); await page.evaluate((id) => cm(id), id);
  }
  // 4. Edit group from a hold in Start Workout: no Back, no START WORKOUT title
  await page.evaluate(() => { localStorage.setItem('jk_routines', JSON.stringify([{ id: 'r9', name: 'Chest', desc: '', exercises: ['t_bench'], updatedAt: 1 }])); localStorage.removeItem('jk_mgroups'); cm('qsModal'); openQS(); });
  await page.waitForTimeout(400);
  const tile = '#qsRoutines .mgt:has(.gn:text-is("Chest"))';
  await page.click(tile, { delay: 650 }); await page.waitForTimeout(400);
  const ed = await page.evaluate(() => ({ edit: MGS.qs.edit, back: document.querySelectorAll('#qsRoutines .mg-back').length,
    title: getComputedStyle(document.querySelector('#qsModal .mh')).display, hd: document.querySelector('#qsRoutines .mg-ed-hd .blk-t')?.textContent }));
  check('qs: hold opens Edit group', ed.edit === 'chest' && ed.hd === 'Edit group', JSON.stringify(ed));
  check('qs: Edit group has no Back button', ed.back === 0, String(ed.back));
  check('qs: START WORKOUT title hidden over Edit group', ed.title === 'none', ed.title);
  await page.screenshot({ path: `${OUT}/edit-group-no-back.png` });
  // Save returns to the normal sheet with the title back
  await page.evaluate(() => mgEditSave('qs')); await page.waitForTimeout(300);
  await page.evaluate(() => mgOpen('qs', null)); await page.waitForTimeout(200);
  check('qs: title back after leaving the editor', (await page.evaluate(() => getComputedStyle(document.querySelector('#qsModal .mh')).display)) !== 'none');
  // New group (from Add group) keeps Back: it returns to the Add group list
  await page.evaluate(() => mgEditOpen('qs', 'new')); await page.waitForTimeout(200);
  const nw = await page.evaluate(() => ({ back: document.querySelectorAll('#qsRoutines .mg-back').length, title: getComputedStyle(document.querySelector('#qsModal .mh')).display }));
  check('qs: New group keeps its Back and title', nw.back === 1 && nw.title !== 'none', JSON.stringify(nw));
  await page.evaluate(() => { cm('qsModal'); Object.assign(MGS.rt, { sel: null, edit: null, add: false }); sp('routines'); renderRoutines(); }); await page.waitForTimeout(300);
  await page.evaluate(() => mgEditOpen('rt', 'chest')); await page.waitForTimeout(200);
  check('rt: Routines tab editor (not a sheet) keeps Back', (await page.evaluate(() => document.querySelectorAll('#routinesList .mg-back').length)) === 1);
  check('no page errors', errors.length === 0, errors.join(' | '));
} finally { await close(); stopServer(); }
const bad = results.filter(r => !r.ok); console.log(`${results.length - bad.length}/${results.length} passed`); process.exit(bad.length ? 1 : 0);
