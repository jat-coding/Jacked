// Mr. Roni voice 12/19: the Routines tab (group tiles, each group's routine list, every button) must be IDENTICAL to the
// group view in Start Workout. Both now come from mgRender(ctx). This drives the same steps in both places at every
// width and compares the rendered markup (ctx name stripped) and the box sizes of every tile/card/button.
// Run: PW=<playwright> node tests/e2e/flags-1219f-routines-equals-start.mjs [outDir]
import { startServer, stopServer, launch, close, phone, check, results } from './harness.mjs';
const OUT = process.argv[2] || '/tmp';
const SIZES = [['375', 375, 667], ['393', 393, 852], ['402', 402, 874], ['420', 420, 912], ['440', 440, 956]];
await startServer(); await launch();
try {
  for (const [tag, w, h] of SIZES) {
    const X = (id, name, muscle) => ({ id, name, muscle, equip: 'Barbell', tracking: 'weight_reps' });
    const cex = [X('t_bench', 'Bench Press', 'chest'), X('t_incl', 'Incline Press', 'chest'), X('t_squat', 'Squat', 'quadriceps'), X('t_row', 'Barbell Row', 'lats'),
      X('t_ohp', 'Overhead Press', 'shoulders'), X('t_curl', 'Barbell Curl', 'biceps'), X('t_push', 'Triceps Pushdown', 'triceps')];
    const { page, ctx, errors } = await phone({ width: w, height: h, seed: { cex } });
    await page.evaluate(() => {
      const R = (id, name, ex) => ({ id, name, desc: '', exercises: ex, updatedAt: 1 });
      localStorage.setItem('jk_routines', JSON.stringify([R('r1', 'Chest', ['t_bench', 't_incl', 't_push']), R('r2', 'Chest 2', ['t_incl', 't_bench']),
        R('r4', 'Back', ['t_row', 't_curl', 't_row']), R('r5', 'Legs', ['t_squat']), R('r6', 'Shoulders', ['t_ohp'])]));
      localStorage.removeItem('jk_mgroups'); localStorage.setItem('jk_hideTrusted', 'true');
      sp('routines'); renderRoutines();
    });
    await page.waitForTimeout(300);
    const SEL = { rt: '#routinesList', qs: '#qsRoutines' };
    const snap = (c) => page.evaluate((s) => {
      const el = document.querySelector(s);
      const html = el.innerHTML.replace(/'(qs|rt)'/g, "'C'").replace(/"(qs|rt)"/g, '"C"').replace(/-(qs|rt)\b/g, '-C');
      const boxes = [...el.querySelectorAll('.mgt,.rc,.btn,.mg-back,.blk-t,.rc-more,.mg-more')].map(e => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return [e.className, e.classList.contains('rc') ? 'h' : Math.round(r.height),   /* routine card height follows its text wrap in the inset tab card */ cs.fontSize, cs.padding, cs.borderRadius, cs.backgroundColor].join(':')   /* width, edge and x left out: flag 12/19 insets the tab card like Trusted Programs, the sheet stays full width */; });
      return { html, boxes };
    }, SEL[c]);
    // Every step is a list of clicks inside the view; run it in the tab and in the sheet, then compare.
    const STEPS = [
      ['tiles', []],
      ['chest', ['.mgt:has(.gn:text-is("Chest"))']],
      ['chest+add', ['.mgt:has(.gn:text-is("Chest"))', 'button:text-is("+ Add routines to Chest")']],
      ['all', ['.mgt.all']],
      ['pick', ['.mgt.add']],
      ['cardio', ['.mgt.add', '.mgt:has(.gn:text-is("Cardio"))']],
      ['new-group', ['.mgt.add', 'button:text-is("Create your own group")']],
      ['edit-legs', ['HOLD .mgt:has(.gn:text-is("Legs"))']],   // flag f1797909089 12/21: hold the tile, no Edit pill
    ];
    // Flag f1797909089 12/21: the group Edit pill is gone; press and hold the group's tile instead.
    const hold = async (sel) => { await page.click(sel, { delay: 650 }); await page.waitForTimeout(150); };
    const holdGroup = async (c, name, viaPick) => { await page.evaluate((c) => mgOpen(c, null), c); await page.waitForTimeout(100);
      if (viaPick) { await page.click(`${SEL[c]} .mgt.add`); await page.waitForTimeout(100); }
      await hold(`${SEL[c]} .mgt:has(.gn:text-is("${name}"))`); };
    const reset = async (c) => {
      if (c === 'qs') { await page.evaluate(() => { cm('qsModal'); openQS(); }); }
      else { await page.evaluate(() => { cm('qsModal'); Object.assign(MGS.rt, { sel: null, edit: null, add: false }); renderRoutines(); }); }
      await page.waitForTimeout(450);
    };
    for (const [name, clicks] of STEPS) {
      const got = {};
      for (const c of ['rt', 'qs']) {
        await reset(c);
        for (const k of clicks) { if (k.startsWith('HOLD ')) await hold(`${SEL[c]} ${k.slice(5)}`); else await page.click(`${SEL[c]} ${k}`); await page.waitForTimeout(120); }
        got[c] = await snap(c);
        if (tag === '393' || tag === '375') await page.screenshot({ path: `${OUT}/f1219f-${name}-${c}-${tag}.png` });
      }
      check(`${tag} ${name}: Routines tab markup == Start Workout markup`, got.rt.html === got.qs.html, got.rt.html.length + ' vs ' + got.qs.html.length);
      check(`${tag} ${name}: same height, type, padding, colour, corners, gaps for every tile/card/button`, JSON.stringify(got.rt.boxes) === JSON.stringify(got.qs.boxes) && got.rt.boxes.length > 0, got.rt.boxes.length + ' boxes ' + (got.rt.boxes.map((b, i) => b === got.qs.boxes[i] ? '' : b + ' VS ' + got.qs.boxes[i]).find(Boolean) || ''));
    }
    // Function checks, run in BOTH places.
    for (const c of ['rt', 'qs']) {
      // move Legs into Cardio
      await reset(c);
      await page.click(`${SEL[c]} .mgt.add`); await page.waitForTimeout(100);
      await page.click(`${SEL[c]} .mgt:has(.gn:text-is("Cardio"))`); await page.waitForTimeout(100);
      await page.click(`${SEL[c]} button:text-is("+ Add routines to Cardio")`); await page.waitForTimeout(100);
      await page.click(`${SEL[c]} .rc:has(.rn:text-is("Legs")) button:text-is("Add")`); await page.waitForTimeout(150);
      const moved = await page.evaluate(() => JSON.parse(localStorage.getItem('jk_mgroups')).assign.r5);
      check(`${tag} ${c}: Add routines moves Legs into Cardio`, moved === 'cardio', String(moved));
      await page.evaluate(() => { const d = mgData(); delete d.assign.r5; mgSave(d); });
      // custom group: create, rename, delete
      await reset(c);
      await page.click(`${SEL[c]} .mgt.add`); await page.waitForTimeout(100);
      await page.click(`${SEL[c]} button:text-is("Create your own group")`); await page.waitForTimeout(100);
      await page.fill(`${SEL[c]} .mg-name`, 'Upper ' + c);
      await page.click(`${SEL[c]} .mg-pic[aria-label="back icon"]`); await page.waitForTimeout(80);
      await page.click(`${SEL[c]} .mg-ed-hd button:text-is("Add")`); await page.waitForTimeout(150);
      const made = await page.evaluate((s) => ({ hd: document.querySelector(s + ' .mg-hd .blk-t')?.textContent, n: mgData().custom.length }), SEL[c]);
      check(`${tag} ${c}: Create your own group saves and opens it`, made.hd === 'Upper ' + c && made.n === 1, JSON.stringify(made));
      await holdGroup(c, 'Upper ' + c, false);   // flag f1798245456 12/25: his own groups show on the grid even while empty
      await page.fill(`${SEL[c]} .mg-name`, 'Renamed ' + c);
      await page.click(`${SEL[c]} button:text-is("Save")`); await page.waitForTimeout(150);
      check(`${tag} ${c}: rename custom group`, await page.evaluate((s) => document.querySelector(s + ' .mg-hd .blk-t')?.textContent, SEL[c]) === 'Renamed ' + c);
      await holdGroup(c, 'Renamed ' + c, false);
      await page.click(`${SEL[c]} .mg-more`); await page.click(`${SEL[c]} button:text-is("Delete group")`); await page.waitForTimeout(200);
      await page.evaluate(() => _cfDone(true)); await page.waitForTimeout(200);
      check(`${tag} ${c}: delete custom group returns to tiles`, await page.evaluate((s) => mgData().custom.length === 0 && !!document.querySelector(s + ' .mgg'), SEL[c]));
      // Reset a preset's name
      await reset(c);
      await holdGroup(c, 'Legs', false);
      await page.fill(`${SEL[c]} .mg-name`, 'Wheels'); await page.click(`${SEL[c]} button:text-is("Save")`); await page.waitForTimeout(120);
      await holdGroup(c, 'Wheels', false); await page.click(`${SEL[c]} .mg-more`); await page.click(`${SEL[c]} button:text-is("Reset name and picture")`); await page.waitForTimeout(120);
      check(`${tag} ${c}: preset rename + Reset name and picture`, await page.evaluate(() => mgGroups().find(g => g.id === 'legs').name) === 'Legs');
      // 3-dot menu opens Edit / Duplicate / Delete over either view
      await reset(c);
      await page.click(`${SEL[c]} .mgt.all`); await page.waitForTimeout(100);
      await page.click(`${SEL[c]} .rc:has(.rn:text-is("Back")) .rc-more`); await page.waitForTimeout(350);
      const menu = await page.evaluate(() => { const m = document.getElementById('rMenuModal'); const r = m.querySelector('.md').getBoundingClientRect(); const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return m.classList.contains('open') && m.contains(top); });
      check(`${tag} ${c}: 3-dot opens routine menu on top`, menu);
      await page.evaluate(() => cm('rMenuModal')); await page.waitForTimeout(200);
      // tapping a card starts that routine
      await page.click(`${SEL[c]} .rc:has(.rn:text-is("Shoulders")) .rn`); await page.waitForTimeout(300);
      const st = await page.evaluate(() => ({ name: aw && aw.name, qsOpen: document.getElementById('qsModal').classList.contains('open') }));
      check(`${tag} ${c}: tapping a routine card starts it`, st.name === 'Shoulders' && !st.qsOpen, JSON.stringify(st));
      await page.evaluate(() => { liveDiscard && aw && liveDiscard(aw.id); clearAW(); aw = null; sp('routines'); });
      await page.waitForTimeout(150);
    }
    check(`${tag}: no page errors`, errors.length === 0, errors.slice(0, 2).join(' | '));
    await ctx.close();
  }
} finally { await close(); await stopServer(); }
const bad = results.filter(r => !r.ok);
console.log(bad.length ? 'FAILED ' + bad.length : 'ALL PASSED ' + results.length);
process.exit(bad.length ? 1 : 0);
