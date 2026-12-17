// Mr. Roni flags 12/16: Suggested today routine chooser, Edit Routine grip reorder, no X on drag sheets + swipe-down close.
import { startServer, stopServer, launch, close, phone, check, wk, ex, results, STD_ID } from './harness.mjs';
const OUT = process.env.SHOTS || '/tmp';
await startServer(); await launch();
try {
  const old = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10);
  const B = STD_ID['Barbell Bench Press'], S = STD_ID['Barbell Squat'];
  const routines = [
    { id: 'rc1', name: 'Chest A', exercises: [B, 'Dumbbell_Bench_Press'] },
    { id: 'rc2', name: 'Chest B', exercises: ['Dumbbell_Flyes', B, 'Incline_Dumbbell_Press'] },
    { id: 'rl1', name: 'Legs Only', exercises: [S] },
    { id: 'rb1', name: 'Back Day', exercises: ['Bent_Over_Barbell_Row', 'Pullups'] },
    { id: 'rb2', name: 'Pull Day', exercises: ['Pullups', 'Bent_Over_Barbell_Row', 'Seated_Cable_Rows'] },
  ];
  const { page, ctx, errors } = await phone({ seed: { bw: 80, routines, hist: [wk(old, [ex('Barbell Bench Press', [[185, 5]]), ex('Barbell Squat', [[225, 5]])])] } });
  await page.waitForTimeout(600);
  // 1. Suggested today chooser
  const chest = await page.evaluate(() => routinesFor('chest').map(r => r.name));
  check('suggest: both chest routines match', chest.length === 2, JSON.stringify(chest));
  await page.evaluate(() => sugStart('chest')); await page.waitForTimeout(350);
  check('suggest: popover opens with 2 rows', await page.locator('#actMenu.open .rmenu-row').count() === 2);
  await page.evaluate(() => cm('actMenu')); await page.waitForTimeout(300);
  const backBtn = page.locator('#suggestCard button:has-text("Start Back Day"), #suggestCard button:has-text("Start Pull Day")').first();
  check('suggest: Back row button labelled with its best routine', await backBtn.count() === 1);
  await backBtn.scrollIntoViewIfNeeded(); await backBtn.click(); await page.waitForTimeout(400);
  check('suggest: real tap on Start opens the chooser', await page.locator('#actMenu.open .rmenu-row').count() === 2);
  await page.screenshot({ path: OUT + '/picker-1-popover.png' });
  await page.locator('#actMenu.open .rmenu-row').nth(1).click(); await page.waitForTimeout(500);
  check('suggest: tapping a row starts that routine', await page.evaluate(() => typeof aw !== 'undefined' && aw && aw.name), await page.evaluate(() => aw && aw.name));
  await page.evaluate(() => { aw = null; S.s('aw', null); sp('home'); });
  const legs = await page.evaluate(() => routinesFor('legs').length);
  check('suggest: single legs routine (direct start path)', legs === 1, String(legs));
  // 2. Edit Routine grip reorder + no X
  await page.evaluate(() => { editR('rc2'); }); await page.waitForTimeout(400);
  check('edit routine: no Up/Down buttons', await page.locator('#rExPicker .repb:has-text("Up")').count() === 0);
  check('edit routine: 3 grips', await page.locator('#rExPicker .rep-grip').count() === 3);
  check('edit routine: X hidden', !(await page.locator('#crModal .mh .cb').isVisible()));
  await page.screenshot({ path: OUT + '/sheets-1-edit-routine.png' });
  const before = await page.evaluate(() => [...rExs]);
  const g = await page.locator('#rExPicker .rep-grip').nth(0).boundingBox();
  const step = await page.evaluate(() => { const c = document.querySelector('#rExPicker .rep-card'); return c.offsetHeight + 10; });
  await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2); await page.mouse.down(); await page.waitForTimeout(280);
  for (let k = 1; k <= 8; k++) { await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2 + step * 2 * k / 8); await page.waitForTimeout(16); }
  await page.screenshot({ path: OUT + '/sheets-2-dragging.png' });
  await page.mouse.up(); await page.waitForTimeout(200);
  const after = await page.evaluate(() => [...rExs]);
  check('edit routine: drag row 1 two down reorders', after[2] === before[0] && after[0] === before[1], JSON.stringify(after));
  // 3. swipe down closes (touch on the title area)
  const swipe = async (sel) => page.evaluate(async (sel) => {
    const md = document.querySelector(sel + ' .md'), t = md.querySelector('.mh') || md, r = t.getBoundingClientRect();
    const mk = (y) => new Touch({ identifier: 1, target: t, clientX: r.left + 40, clientY: y });
    const fire = (type, y) => t.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: type === 'touchend' ? [] : [mk(y)], changedTouches: [mk(y)] }));
    const y0 = r.top + 10; fire('touchstart', y0);
    for (let k = 1; k <= 10; k++) { fire('touchmove', y0 + k * 18); await new Promise(f => setTimeout(f, 16)); }
    fire('touchend', y0 + 180); await new Promise(f => setTimeout(f, 400));
    return document.querySelector(sel).classList.contains('open');
  }, sel);
  check('swipe: Edit Routine closes on swipe down', (await swipe('#crModal')) === false);
  await page.evaluate(() => { rExs = []; openAEModal('routine'); }); await page.waitForTimeout(400);
  check('add exercises: X hidden', !(await page.locator('#aeModal .mh .cb').isVisible()));
  check('swipe: Add Exercises closes on swipe down', (await swipe('#aeModal')) === false);
  const xs = await page.evaluate(() => [...document.querySelectorAll('.mo:not(.pop) .md .drag-handle')].map(h => h.closest('.mo').id));
  check('every non-popover handle sheet has its X hidden', await page.evaluate(() => [...document.querySelectorAll('.mo:not(.pop) .md .drag-handle~.mh .cb')].every(b => b.closest('.has-bar') || getComputedStyle(b).display === 'none')), xs.join(','));
  check('no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
} finally { await close(); stopServer(); }
const bad = results.filter(r => !r.ok); console.log(`${results.length - bad.length}/${results.length} passed`); process.exit(bad.length ? 1 : 0);
