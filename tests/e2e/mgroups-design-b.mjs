// Start Workout Design B muscle groups (Mr. Roni flags 12/17, spec confirmed 12/17 10:23 PM). Renders the picker at
// 5 iPhone widths and checks his rules: only groups with routines show as tiles, tile size/spacing from his
// screenshot, the list scrolls with >6 tiles and nothing shrinks, All routines row last, default grouping, Add group
// opens unused presets (Cardio) and fills them, move any routine, custom group with title + his own photo,
// New Routine picks its group, Edit Routine back to auto, deleting a custom group sends its routines back to auto.
// Run: PW=<playwright> node tests/e2e/mgroups-design-b.mjs [outDir]
import { startServer, stopServer, launch, close, phone, check, results } from './harness.mjs';
const OUT = process.argv[2] || '/tmp';
const PHOTO = process.env.MG_PHOTO || new URL('../../jacked-pwa/img/mg/legs.png', import.meta.url).pathname;
const SIZES = [['375', 375, 667], ['393', 393, 852], ['402', 402, 874], ['420', 420, 912], ['440', 440, 956]];
await startServer(); await launch();
try {
  for (const [tag, w, h] of SIZES) {
    const X = (id, name, muscle) => ({ id, name, muscle, equip: 'Barbell', tracking: 'weight_reps' });
    const cex = [X('t_bench', 'Bench Press', 'chest'), X('t_incl', 'Incline Press', 'chest'), X('t_squat', 'Squat', 'quadriceps'), X('t_lp', 'Leg Press', 'quadriceps'), X('t_row', 'Barbell Row', 'lats'), X('t_dl', 'Deadlift', 'lower back'),
      X('t_ohp', 'Overhead Press', 'shoulders'), X('t_lat', 'Lateral Raise', 'shoulders'), X('t_curl', 'Barbell Curl', 'biceps'), X('t_push', 'Triceps Pushdown', 'triceps'), X('t_crunch', 'Cable Crunch', 'abdominals')];
    const { page, ctx, errors } = await phone({ width: w, height: h, seed: { cex } });
    await page.evaluate(() => {
      const R = (id, name, ex) => ({ id, name, desc: '', exercises: ex, updatedAt: 1 });
      localStorage.setItem('jk_routines', JSON.stringify([R('r1', 'Push', ['t_bench', 't_incl', 't_ohp']), R('r2', 'Pull', ['t_row', 't_dl', 't_curl']), R('r3', 'Legs', ['t_squat', 't_lp']),
        R('r4', 'Shoulder day', ['t_ohp', 't_lat']), R('r5', 'Arms', ['t_curl', 't_push', 't_curl']), R('r6', 'Warm up', ['wu_fullbody', 'wu_core']),
        R('r7', 'Pushdowns', ['t_push', 't_push']), R('r8', 'Abs', ['t_crunch', 't_crunch'])]));
      localStorage.removeItem('jk_mgroups');
      openQS();
    });
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${OUT}/start-${tag}.png` });
    const grid = () => page.evaluate(() => { const t = [...document.querySelectorAll('#qsModal .mgg .mgt:not(.all)')].map(e => e.getBoundingClientRect());
      const md = document.querySelector('#qsModal .md'); const kids = [...document.querySelector('#qsModal .mgg').children];
      return { n: t.length, w: t.map(r => Math.round(r.width)), h: t.map(r => Math.round(r.height)), gapX: Math.round(t[1].left - t[0].right), gapY: Math.round(t[2].top - t[0].bottom), scrolls: md.scrollHeight > md.clientHeight,
        allLast: kids[kids.length - 1].classList.contains('all'), allCount: document.querySelector('#qsModal .mgt.all .gc').textContent,
        counts: Object.fromEntries([...document.querySelectorAll('#qsModal .mgt:not(.all)')].map(e => [e.querySelector('.gn').textContent, e.querySelector('.gc').textContent])) }; });
    const m = await grid();
    check(`${tag}: only groups with routines (8) + Add group, no empty tiles`, m.n === 9 && !Object.values(m.counts).includes('0 routines') && !('Cardio' in m.counts) && !('Glutes' in m.counts), JSON.stringify(m.counts));
    check(`${tag}: every tile same size, 10px gaps`, new Set(m.w).size === 1 && new Set(m.h).size === 1 && m.gapX === 10 && m.gapY === 10, `w=${m.w[0]} h=${m.h[0]} gap=${m.gapX}/${m.gapY}`);
    check(`${tag}: >6 tiles, sheet scrolls instead of shrinking`, m.scrolls);
    check(`${tag}: All routines row last, counts all 8`, m.allLast && m.allCount === '8 routines', m.allCount);
    await page.evaluate(() => { const md = document.querySelector('#qsModal .md'); md.scrollTop = md.scrollHeight; }); await page.waitForTimeout(150);
    await page.screenshot({ path: `${OUT}/start-scrolled-${tag}.png` });
    // navbar stays pinned at the bottom of the screen behind the sheet
    const nav = await page.evaluate(() => { const n = document.querySelector('nav, .nav, #nav, .tabbar'); if (!n) return null; const r = n.getBoundingClientRect(); return { gap: Math.round(window.innerHeight - r.bottom), pos: getComputedStyle(n).position }; });
    check(`${tag}: navbar pinned at bottom`, nav && nav.pos === 'fixed' && nav.gap >= 0 && nav.gap <= 12, JSON.stringify(nav));
    if (tag === '393') {
      check('defaults: Push->Chest, Pull->Back, Legs->Legs, Arms->Biceps, Pushdowns->Triceps, Abs->Core, Warm up->Warm-up', m.counts.Chest === '1 routine' && m.counts.Back === '1 routine' && m.counts.Legs === '1 routine' && m.counts.Biceps === '1 routine' && m.counts.Triceps === '1 routine' && m.counts.Core === '1 routine' && m.counts['Warm-up'] === '1 routine' && m.counts.Shoulders === '1 routine', JSON.stringify(m.counts));
      // Add group -> unused presets
      await page.click('#qsModal .mgt.add'); await page.waitForTimeout(200);
      await page.screenshot({ path: `${OUT}/add-group-${tag}.png` });
      const unused = await page.evaluate(() => [...document.querySelectorAll('#qsRoutines .mgt .gn')].map(e => e.textContent));
      check('Add group lists the unused presets (Glutes, Cardio)', JSON.stringify(unused) === '["Glutes","Cardio"]', JSON.stringify(unused));
      await page.click('#qsRoutines .mgt:has(.gn:text-is("Cardio"))'); await page.waitForTimeout(150);
      await page.click('text=+ Add routines to Cardio'); await page.waitForTimeout(150);
      await page.screenshot({ path: `${OUT}/cardio-add-${tag}.png` });
      await page.click('#qsRoutines .rc:has(.rn:text-is("Pull")) button:text-is("Add")'); await page.waitForTimeout(150);
      const c = await page.evaluate(() => [...document.querySelectorAll('#qsRoutines .mg-wrap .rn')].map(e => e.textContent.trim()));
      check('Cardio now holds Pull', c.includes('Pull'), JSON.stringify(c));
      // move Push via the Move-to select in All routines
      await page.evaluate(() => mgOpen('all')); await page.waitForTimeout(150);
      await page.screenshot({ path: `${OUT}/all-routines-${tag}.png` });
      await page.selectOption('#qsRoutines .mg-wrap:has(.rn:text-is("Push")) select', 'glutes');
      const st = await page.evaluate(() => JSON.parse(localStorage.getItem('jk_mgroups')).assign);
      check('Move to select saves Push -> Glutes, Pull -> Cardio', st.r1 === 'glutes' && st.r2 === 'cardio', JSON.stringify(st));
      await page.evaluate(() => mgOpen(null)); await page.waitForTimeout(150);
      const m2 = await grid();
      check('Chest tile gone once empty; Cardio and Glutes now show', !('Chest' in m2.counts) && m2.counts.Cardio === '1 routine' && m2.counts.Glutes === '1 routine', JSON.stringify(m2.counts));
      // custom group with his own photo (file input)
      await page.evaluate(() => mgOpen('pick')); await page.click('text=Create your own group'); await page.waitForTimeout(150);
      await page.fill('#mgName', 'Upper body');
      await page.setInputFiles('#mgFile', PHOTO); await page.waitForTimeout(500);
      await page.screenshot({ path: `${OUT}/new-group-${tag}.png` });
      await page.click('.mg-ed-hd button:text-is("Add")'); await page.waitForTimeout(150);
      const cg = await page.evaluate(() => { const d = JSON.parse(localStorage.getItem('jk_mgroups')); const id = d.custom[0]; return { id, name: d.meta[id].name, img: (d.meta[id].img || '').slice(0, 23), sel: mgSel }; });
      check('custom group saved with title + photo, opens it', cg.name === 'Upper body' && cg.img === 'data:image/jpeg;base64,' && cg.sel === cg.id, JSON.stringify(cg));
      await page.click('text=+ Add routines to Upper body'); await page.waitForTimeout(100);
      await page.click('#qsRoutines .rc:has(.rn:text-is("Shoulder day")) button:text-is("Add")'); await page.waitForTimeout(150);
      await page.evaluate(() => mgOpen(null)); await page.waitForTimeout(200);
      await page.evaluate(() => { const md = document.querySelector('#qsModal .md'); md.scrollTop = md.scrollHeight; }); await page.waitForTimeout(150);
      await page.screenshot({ path: `${OUT}/custom-tile-${tag}.png` });
      const ct = await page.evaluate(() => { const t = [...document.querySelectorAll('#qsModal .mgt')].find(e => e.querySelector('.gn').textContent === 'Upper body'); return t ? { sub: t.querySelector('.gc').textContent, img: t.querySelector('img').src.slice(0, 10), h: Math.round(t.getBoundingClientRect().height) } : null; });
      check('custom tile shows his photo, 1 routine, same height', ct && ct.sub === '1 routine' && ct.img === 'data:image' && ct.h === m.h[0], JSON.stringify(ct));
      await page.evaluate(() => cm('qsModal')); await page.waitForTimeout(300);
      // New Routine: pick its group
      await page.evaluate(() => { openCR(); }); await page.waitForTimeout(300);
      await page.fill('#rName', 'Hill sprints');
      const opts = await page.evaluate(() => [...document.querySelectorAll('#rGroup option')].map(o => o.textContent));
      check('New Routine offers Auto + every group incl. custom', opts[0].startsWith('Auto') && opts.includes('Cardio') && opts.includes('Upper body') && opts.length === 12, JSON.stringify(opts));
      await page.selectOption('#rGroup', 'cardio');
      await page.screenshot({ path: `${OUT}/create-routine-${tag}.png` });
      await page.evaluate(() => { rExs = ['t_squat']; saveR(); }); await page.waitForTimeout(200);
      const nr = await page.evaluate(() => { const r = gR().find(x => x.name === 'Hill sprints'); return JSON.parse(localStorage.getItem('jk_mgroups')).assign[r.id]; });
      check('new routine saved into Cardio (not its auto Legs)', nr === 'cardio', nr);
      // Edit Routine shows its group; set back to auto
      await page.evaluate(() => editR('r2')); await page.waitForTimeout(200);
      const ev = await page.evaluate(() => document.getElementById('rGroup').value);
      check('Edit Routine shows Pull in Cardio', ev === 'cardio', ev);
      await page.selectOption('#rGroup', ''); await page.evaluate(() => saveR()); await page.waitForTimeout(150);
      const ar = await page.evaluate(() => JSON.parse(localStorage.getItem('jk_mgroups')).assign.r2);
      check('Auto clears the pick (Pull back to Back)', ar === undefined, String(ar));
      // delete the custom group: Shoulder day falls back to Shoulders
      await page.evaluate(id => { openQS(); mgOpen(id); mgEditOpen(id); }, cg.id); await page.waitForTimeout(150);
      await page.evaluate(() => { window.confirm = () => true; mgEditDrop(); }); await page.waitForTimeout(150);
      const m3 = await grid();
      check('deleted custom group gone, Shoulder day back in Shoulders', !('Upper body' in m3.counts) && m3.counts.Shoulders === '1 routine', JSON.stringify(m3.counts));
    }
    check(`${tag}: no page errors`, !errors.length, errors.join(' | ').slice(0, 300)); await ctx.close();
  }
} finally { await close(); stopServer(); }
const bad = results.filter(r => !r.ok).length; console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0);
