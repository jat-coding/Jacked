// My routines on the Routines page uses the Start Workout muscle-group tiles (Mr. Roni flag 12/18): no collapsed
// section headers or chip list on the page; same tiles, names and counts as the Start Workout sheet; a tile opens its
// group's full routine cards with Start Workout; back returns to the tiles; Add group / All routines work; a move
// made from the page shows in the Start Workout sheet too.
// Run: PW=<playwright> node tests/e2e/my-routines-tiles.mjs [outDir]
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
      localStorage.setItem('jk_routines', JSON.stringify([R('r1', 'Chest', ['t_bench', 't_incl', 't_push']), R('r2', 'Chest 2', ['t_incl', 't_bench']), R('r3', 'Chest 3', ['t_bench']),
        R('r4', 'Back', ['t_row', 't_curl', 't_row']), R('r5', 'Legs', ['t_squat']), R('r6', 'Shoulders', ['t_ohp'])]));
      localStorage.removeItem('jk_mgroups'); localStorage.setItem('jk_hideTrusted', 'true');
      sp('routines'); renderRoutines();
    });
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${OUT}/routines-${tag}.png` });
    const pg = await page.evaluate(() => {
      const L = document.getElementById('routinesList');
      const t = [...L.querySelectorAll('.mgg .mgt:not(.all)')].map(e => e.getBoundingClientRect());
      return { secs: L.querySelectorAll('.rsec, .blk-chev, .badge').length, cards: L.querySelectorAll('.rc').length,
        tiles: Object.fromEntries([...L.querySelectorAll('.mgt:not(.all):not(.add)')].map(e => [e.querySelector('.gn').textContent, e.querySelector('.gc').textContent])),
        add: !!L.querySelector('.mgt.add'), all: (L.querySelector('.mgt.all .gc') || {}).textContent,
        w: t.map(r => Math.round(r.width)), gapX: Math.round(t[1].left - t[0].right), gapY: Math.round(t[2].top - t[0].bottom),
        overflow: document.documentElement.scrollWidth > innerWidth };
    });
    check(`${tag}: no section headers, chips or long cards on the page`, pg.secs === 0 && pg.cards === 0, JSON.stringify(pg));
    check(`${tag}: tiles per group with counts`, JSON.stringify(pg.tiles) === '{"Chest":"3 routines","Back":"1 routine","Shoulders":"1 routine","Legs":"1 routine"}' && pg.add && pg.all === '6 routines', JSON.stringify(pg.tiles) + ' all=' + pg.all);
    check(`${tag}: 2 equal columns, 10px gaps, no sideways overflow`, new Set(pg.w).size === 1 && pg.gapX === 10 && pg.gapY === 10 && !pg.overflow, `w=${pg.w[0]} gap=${pg.gapX}/${pg.gapY}`);
    // same tiles as the Start Workout sheet
    const qs = await page.evaluate(() => { openQS(); const o = Object.fromEntries([...document.querySelectorAll('#qsRoutines .mgt:not(.all):not(.add)')].map(e => [e.querySelector('.gn').textContent, e.querySelector('.gc').textContent])); cm('qsModal'); return o; });
    check(`${tag}: same groups and counts as Start Workout`, JSON.stringify(qs) === JSON.stringify(pg.tiles), JSON.stringify(qs));
    await page.waitForTimeout(300);
    await page.click('#routinesList .mgt:has(.gn:text-is("Chest"))'); await page.waitForTimeout(200);
    await page.screenshot({ path: `${OUT}/routines-chest-${tag}.png` });
    const ch = await page.evaluate(() => ({ names: [...document.querySelectorAll('#routinesList .rc .rn')].map(e => e.textContent), starts: document.querySelectorAll('#routinesList .rc .rsb').length,
      menus: document.querySelectorAll('#routinesList .rc .rc-more').length, back: !!document.querySelector('#routinesList .mg-back') }));
    check(`${tag}: Chest tile opens its 3 routines with menu + Start Workout`, JSON.stringify(ch.names) === '["Chest","Chest 2","Chest 3"]' && ch.starts === 3 && ch.menus === 3 && ch.back, JSON.stringify(ch));
    await page.click('#routinesList .mg-back'); await page.waitForTimeout(150);
    check(`${tag}: back returns to the tiles`, await page.evaluate(() => !!document.querySelector('#routinesList .mgg') && !document.querySelector('#routinesList .rc')));
    if (tag === '393') {
      await page.click('#routinesList .mgt.all'); await page.waitForTimeout(150);
      check('All routines lists all 6', await page.evaluate(() => document.querySelectorAll('#routinesList .rc').length) === 6);
      await page.click('#routinesList .mg-back');
      await page.click('#routinesList .mgt.add'); await page.waitForTimeout(150);
      await page.screenshot({ path: `${OUT}/routines-addgroup-${tag}.png` });
      const un = await page.evaluate(() => [...document.querySelectorAll('#routinesList .mgt .gn')].map(e => e.textContent));
      check('Add group lists empty presets incl. Cardio', un.includes('Cardio') && !un.includes('Chest'), JSON.stringify(un));
      await page.click('#routinesList .mgt:has(.gn:text-is("Cardio"))'); await page.waitForTimeout(150);
      await page.click('#routinesList button:text-is("+ Add routines to Cardio")'); await page.waitForTimeout(150);
      await page.click('#routinesList .rc:has(.rn:text-is("Legs")) button:text-is("Add")'); await page.waitForTimeout(200);
      const cn = await page.evaluate(() => [...document.querySelectorAll('#routinesList .rc .rsb')].length);
      check('Legs moved into Cardio from the page', cn === 1, String(cn));
      const qs2 = await page.evaluate(() => { openQS(); const o = [...document.querySelectorAll('#qsRoutines .mgt .gn')].map(e => e.textContent); cm('qsModal'); return o; });
      check('Start Workout sheet shows the move too (Cardio tile, no Legs tile)', qs2.includes('Cardio') && !qs2.includes('Legs'), JSON.stringify(qs2));
      await page.waitForTimeout(300);
      // Edit opens the Start Workout sheet's group editor
      await page.evaluate(() => rgEdit('cardio')); await page.waitForTimeout(300);
      check('Edit opens the group editor', await page.evaluate(() => !!document.getElementById('mgName') && document.getElementById('qsModal').classList.contains('open') || !!document.getElementById('mgName')));
      await page.evaluate(() => cm('qsModal'));
      // Start Workout from a group card starts the routine
      await page.evaluate(() => rgOpen('chest')); await page.waitForTimeout(150);
      await page.click('#routinesList .rc:has(.rn:text-is("Chest 2")) .rsb'); await page.waitForTimeout(300);
      check('Start Workout on a card starts that routine', await page.evaluate(() => aw && aw.name === 'Chest 2'));
    }
    check(`${tag}: no page errors`, !errors.length, errors.join(' | ').slice(0, 300)); await ctx.close();
  }
} finally { await close(); stopServer(); }
const bad = results.filter(r => !r.ok).length; console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0);
