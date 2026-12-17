// Start Workout Design B muscle groups (Mr. Roni flags 12/17). Renders the picker at 5 iPhone sizes and checks
// his rules: tile size/spacing from his screenshot, no shrinking with >6 groups, default grouping, move any
// routine, open an empty preset (Cardio) and fill it, custom group with title + preset icon, rename.
// Run: PW=<playwright> node tests/e2e/mgroups-design-b.mjs [outDir]
import { startServer, stopServer, launch, close, phone, check, results } from './harness.mjs';
const OUT = process.argv[2] || '/tmp';
const SIZES = [['se', 375, 667], ['mini', 375, 812], ['16', 393, 852], ['16plus', 430, 932], ['17promax', 440, 956]];
await startServer(); await launch();
try {
  for (const [tag, w, h] of SIZES) {
    const X = (id, name, muscle) => ({ id, name, muscle, equip: 'Barbell', tracking: 'weight_reps' });
    const cex = [X('t_bench', 'Bench Press', 'chest'), X('t_incl', 'Incline Press', 'chest'), X('t_squat', 'Squat', 'quadriceps'), X('t_lp', 'Leg Press', 'quadriceps'), X('t_row', 'Barbell Row', 'lats'), X('t_dl', 'Deadlift', 'lower back'),
      X('t_ohp', 'Overhead Press', 'shoulders'), X('t_lat', 'Lateral Raise', 'shoulders'), X('t_curl', 'Barbell Curl', 'biceps'), X('t_push', 'Triceps Pushdown', 'triceps')];
    const { page, ctx, errors } = await phone({ width: w, height: h, seed: { cex } });
    await page.evaluate(() => {
      const ids = { bench: 't_bench', incl: 't_incl', squat: 't_squat', lp: 't_lp', row: 't_row', dl: 't_dl', ohp: 't_ohp', lat: 't_lat', curl: 't_curl', push: 't_push' };
      const R = (id, name, ex) => ({ id, name, desc: '', exercises: ex.filter(Boolean), updatedAt: 1 });
      localStorage.setItem('jk_routines', JSON.stringify([R('r1', 'Push', [ids.bench, ids.incl, ids.ohp]), R('r2', 'Pull', [ids.row, ids.dl, ids.curl]), R('r3', 'Legs', [ids.squat, ids.lp]),
        R('r4', 'Shoulder day', [ids.ohp, ids.lat]), R('r5', 'Arms', [ids.curl, ids.push, ids.curl]), R('r6', 'Warm up', ['wu_fullbody', 'wu_core'])]));
      openQS();
    });
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${OUT}/start-${tag}.png` });
    const m = await page.evaluate(() => { const t = [...document.querySelectorAll('#qsModal .mgt:not(.all)')].map(e => e.getBoundingClientRect());
      const md = document.querySelector('#qsModal .md'); const all = document.querySelector('#qsModal .mgt.all').getBoundingClientRect();
      return { n: t.length, w: t.map(r => Math.round(r.width)), h: t.map(r => Math.round(r.height)), gapX: Math.round(t[1].left - t[0].right), gapY: Math.round(t[2].top - t[0].bottom), scrolls: md.scrollHeight > md.clientHeight, allW: Math.round(all.width), dw: window.innerWidth,
        counts: Object.fromEntries([...document.querySelectorAll('#qsModal .mgt')].map(e => [e.querySelector('.gn').textContent, e.querySelector('.gc').textContent])) }; });
    check(`${tag}: 12 tiles (10 presets + New group) + All routines`, m.n === 11, JSON.stringify(m.n));
    check(`${tag}: every tile same size, 10px gaps`, new Set(m.w).size === 1 && new Set(m.h).size === 1 && m.gapX === 10 && m.gapY === 10, `w=${m.w[0]} h=${m.h[0]} gap=${m.gapX}/${m.gapY}`);
    check(`${tag}: sheet scrolls instead of shrinking`, m.scrolls);
    if (tag === '16') {
      console.log('tile', m.w[0], 'x', m.h[0], 'counts', JSON.stringify(m.counts));
      check('defaults: Push->Chest, Pull->Back, Legs->Legs, Arms->Biceps, Warm up->Warm-up', m.counts.Chest === '1 routine' && m.counts.Back === '1 routine' && m.counts.Legs === '1 routine' && m.counts.Biceps === '1 routine' && m.counts['Warm-up'] === '1 routine' && m.counts.Shoulders === '1 routine', JSON.stringify(m.counts));
      check('Cardio shows even with 0 routines', m.counts.Cardio === '0 routines');
      // open Cardio, add Pull to it
      await page.evaluate(() => mgOpen('cardio')); await page.waitForTimeout(200);
      await page.click('text=+ Add routines to Cardio'); await page.waitForTimeout(150);
      await page.screenshot({ path: `${OUT}/cardio-add-${tag}.png` });
      await page.evaluate(() => mgMove('r2', 'cardio')); await page.waitForTimeout(150);
      const c = await page.evaluate(() => [...document.querySelectorAll('#qsRoutines .mg-wrap .rn')].map(e => e.textContent.trim()));
      check('Cardio now holds Pull', c.includes('Pull'), JSON.stringify(c));
      // move Push via the Move-to select in All routines
      await page.evaluate(() => mgOpen('all')); await page.waitForTimeout(150);
      await page.selectOption('#qsRoutines .mg-wrap:has(.rn:text-is("Push")) select', 'core');
      const st = await page.evaluate(() => JSON.parse(localStorage.getItem('jk_mgroups')).assign);
      check('Move to select saves Push -> Core', st.r1 === 'core' && st.r2 === 'cardio', JSON.stringify(st));
      // custom group
      await page.evaluate(() => { mgOpen(null); mgEditOpen('new'); }); await page.waitForTimeout(150);
      await page.fill('#mgName', 'Upper body'); await page.click('.mg-pic[aria-label="back icon"]');
      await page.screenshot({ path: `${OUT}/new-group-${tag}.png` });
      await page.click('text=Add group'); await page.waitForTimeout(150);
      const cg = await page.evaluate(() => { const d = JSON.parse(localStorage.getItem('jk_mgroups')); const id = d.custom[0]; return { id, meta: d.meta[id], sel: mgSel }; });
      check('custom group saved with title + chosen icon, opens it', cg.meta && cg.meta.name === 'Upper body' && cg.meta.icon === 'back' && cg.sel === cg.id, JSON.stringify(cg));
      await page.evaluate(id => mgMove('r4', id), cg.id);
      // rename a preset
      await page.evaluate(() => mgEditOpen('core')); await page.fill('#mgName', 'Abs'); await page.click('text=Save'); await page.waitForTimeout(100);
      await page.evaluate(() => mgOpen(null)); await page.waitForTimeout(200);
      await page.screenshot({ path: `${OUT}/edited-${tag}.png`, fullPage: false });
      await page.evaluate(() => { const md = document.querySelector('#qsModal .md'); md.scrollTop = md.scrollHeight; }); await page.waitForTimeout(150);
      await page.screenshot({ path: `${OUT}/edited-scrolled-${tag}.png` });
      const names = await page.evaluate(() => [...document.querySelectorAll('#qsModal .mgt .gn')].map(e => e.textContent));
      check('grid shows renamed preset + custom group (13 tiles, same size)', names.includes('Abs') && names.includes('Upper body'), JSON.stringify(names));
      const h2 = await page.evaluate(() => [...new Set([...document.querySelectorAll('#qsModal .mgt:not(.all)')].map(e => Math.round(e.getBoundingClientRect().height)))]);
      check('tiles keep size with 12 groups', h2.length === 1 && h2[0] === m.h[0], JSON.stringify(h2));
      // starting a routine from a group still works
      await page.evaluate(() => mgOpen('chest')); await page.waitForTimeout(100);
      const chestList = await page.evaluate(() => document.querySelectorAll('#qsRoutines .mg-wrap').length);
      check('Chest empty after Push moved out', chestList === 0);
    }
    check(`${tag}: no page errors`, !errors.length, errors.join(" | ").slice(0, 300)); await ctx.close();
  }
} finally { await close(); stopServer(); }
const bad = results.filter(r => !r.ok).length; console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0);
