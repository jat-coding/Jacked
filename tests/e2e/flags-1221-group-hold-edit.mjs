// Mr. Roni flag f1797909089 12/21: "Start Workout, inside a muscle group (Chest): remove the Edit button (circled, top
// right). Instead, press and hold the group's button/tile (the Chest group tile on the Muscle groups screen) to edit it."
// Checks, in the Start Workout sheet AND the Routines tab (one shared renderer): no Edit button in the group header,
// a short tap still opens the group, a 650 ms hold opens that group's editor (and not the group), the release after a
// hold does not also open the group, a drag that moves the finger cancels the hold, and the long-press callout is off.
// Run: PW=<playwright> node tests/e2e/flags-1221-group-hold-edit.mjs [outDir]
import { startServer, stopServer, launch, close, phone, check, results } from './harness.mjs';
const OUT = process.argv[2] || '/tmp';
await startServer(); await launch();
try {
  const X = (id, name, muscle) => ({ id, name, muscle, equip: 'Barbell', tracking: 'weight_reps' });
  const cex = [X('t_bench', 'Bench Press', 'chest'), X('t_incl', 'Incline Press', 'chest'), X('t_curl', 'Barbell Curl', 'biceps')];
  const { page, errors } = await phone({ width: 393, height: 852, seed: { cex } });
  await page.evaluate(() => {
    const R = (id, name, ex) => ({ id, name, desc: '', exercises: ex, updatedAt: 1 });
    localStorage.setItem('jk_routines', JSON.stringify([R('r1', 'Chest', ['t_bench', 't_incl']), R('r2', 'Chest 2', ['t_incl']), R('r3', 'Bicep Day', ['t_curl'])]));
    localStorage.removeItem('jk_mgroups'); localStorage.setItem('jk_hideTrusted', 'true'); sp('routines'); renderRoutines();
  });
  const SEL = { rt: '#routinesList', qs: '#qsRoutines' };
  for (const c of ['qs', 'rt']) {
    const reset = async () => { if (c === 'qs') await page.evaluate(() => { cm('qsModal'); openQS(); }); else await page.evaluate(() => { cm('qsModal'); Object.assign(MGS.rt, { sel: null, edit: null, add: false }); renderRoutines(); }); await page.waitForTimeout(450); };
    const state = () => page.evaluate((c) => ({ sel: MGS[c].sel, edit: MGS[c].edit }), c);
    const tile = `${SEL[c]} .mgt:has(.gn:text-is("Chest"))`;
    await reset();
    await page.click(tile); await page.waitForTimeout(200);
    let s = await state();
    check(`${c}: tap on Chest tile opens the group`, s.sel === 'chest' && !s.edit, JSON.stringify(s));
    const hdBtns = await page.evaluate((q) => [...document.querySelectorAll(q + ' .mg-hd button')].map(b => b.textContent.trim()), SEL[c]);
    check(`${c}: inside Chest there is no Edit button in the header`, hdBtns.length === 0 && !(await page.locator(`${SEL[c]} button:text-is("Edit")`).count()), JSON.stringify(hdBtns));
    await page.screenshot({ path: `${OUT}/f1221-${c}-chest-no-edit.png` });
    await reset();
    await page.click(tile, { delay: 650 }); await page.waitForTimeout(250);
    s = await state();
    check(`${c}: press and hold the Chest tile opens the Chest editor`, s.edit === 'chest', JSON.stringify(s));
    check(`${c}: editor shows the group name`, (await page.inputValue(`${SEL[c]} .mg-name`)) === 'Chest');
    await page.screenshot({ path: `${OUT}/f1221-${c}-hold-editor.png` });
    // Back from a hold-opened editor returns to the tiles, and the next tap opens normally (no swallowed tap).
    await page.evaluate((c) => mgBack(c), c); await page.waitForTimeout(150);
    s = await state();
    check(`${c}: Back from the editor lands on the tiles`, !s.sel && !s.edit, JSON.stringify(s));
    await page.waitForTimeout(400);
    await page.click(tile); await page.waitForTimeout(200);
    check(`${c}: a normal tap after a hold still opens the group`, (await state()).sel === 'chest');
    // A scroll-like drag cancels the hold.
    await reset();
    const b = await page.locator(tile).boundingBox();
    await page.mouse.move(b.x + 20, b.y + 20); await page.mouse.down(); await page.mouse.move(b.x + 20, b.y + 60, { steps: 4 });
    await page.waitForTimeout(650); await page.mouse.up(); await page.waitForTimeout(200);
    check(`${c}: moving the finger cancels the hold (no editor)`, !(await state()).edit);
    await reset();
    const us = await page.evaluate((q) => { const cs = getComputedStyle(document.querySelector(q + ' .mgt')); return cs.userSelect || cs.webkitUserSelect; }, SEL[c]);
    check(`${c}: long-press text select off on tiles`, us === 'none', String(us));
  }
  check('no page errors', errors.length === 0, errors.join(' | '));
} finally { await close(); stopServer(); }
const bad = results.filter(r => !r.ok); console.log(`${results.length - bad.length}/${results.length} passed`); process.exit(bad.length ? 1 : 0);
