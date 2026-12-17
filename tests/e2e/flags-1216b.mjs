// Mr. Roni flags 12/16 (2): Edit Routine row picture/name opens the exercise page; translucent nav bar.
import { startServer, stopServer, launch, close, phone, check, wk, ex, results, STD_ID } from './harness.mjs';
const OUT = process.env.SHOTS || '/tmp';
await startServer(); await launch();
try {
  const B = STD_ID['Barbell Bench Press'];
  const d = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
  const routines = [{ id: 'rc2', name: 'Chest B', exercises: ['Dumbbell_Flyes', B, 'Incline_Dumbbell_Press'] }];
  const hist = Array.from({ length: 8 }, (_, k) => wk(d(k + 1), [ex('Barbell Bench Press', [[185, 5]])]));
  const { page, ctx, errors } = await phone({ seed: { bw: 80, routines, hist } });
  await page.waitForTimeout(600);
  // Flag 1
  await page.evaluate(() => editR('rc2')); await page.waitForTimeout(400);
  const nm = page.locator('#rExPicker .rep-name').nth(1);
  const want = await nm.textContent();
  await nm.click(); await page.waitForTimeout(400);
  check('row name tap opens exercise page', await page.locator('#exInfoModal.open').count() === 1);
  check('exercise page shows that exercise', (await page.locator('#exInfoName').textContent()) === want, want);
  const top = await page.evaluate(() => { const r = document.querySelector('#exInfoModal .md').getBoundingClientRect(); const el = document.elementFromPoint(r.left + r.width / 2, r.top + 30); return !!el.closest('#exInfoModal'); });
  check('exercise page sits on top of Edit Routine', top);
  await page.screenshot({ path: OUT + '/rt-1-exinfo.png' });
  await page.evaluate(() => cm('exInfoModal')); await page.waitForTimeout(350);
  check('Edit Routine still open after closing it', await page.locator('#crModal.open').count() === 1);
  await page.locator('#rExPicker .rep-thumb').nth(0).click(); await page.waitForTimeout(400);
  check('row picture tap opens exercise page', await page.locator('#exInfoModal.open').count() === 1);
  await page.evaluate(() => cm('exInfoModal')); await page.waitForTimeout(350);
  // grip still reorders and does not open the page
  const before = await page.evaluate(() => [...rExs]);
  const g = await page.locator('#rExPicker .rep-grip').nth(0).boundingBox();
  const step = await page.evaluate(() => document.querySelector('#rExPicker .rep-card').offsetHeight + 10);
  await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2); await page.mouse.down(); await page.waitForTimeout(280);
  for (let k = 1; k <= 8; k++) { await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2 + step * k / 8); await page.waitForTimeout(16); }
  await page.mouse.up(); await page.waitForTimeout(300);
  const after = await page.evaluate(() => [...rExs]);
  check('grip drag still reorders', after[1] === before[0] && after[0] === before[1], JSON.stringify(after));
  check('grip does not open exercise page', await page.locator('#exInfoModal.open').count() === 0);
  await page.locator('#rExPicker .repb.del').nth(2).click(); await page.waitForTimeout(250);
  check('Delete still works and does not open the page', (await page.evaluate(() => rExs.length)) === 2 && await page.locator('#exInfoModal.open').count() === 0);
  await page.locator('#rExPicker .repb:not(.del)').nth(0).click(); await page.waitForTimeout(400);
  check('Replace still opens the picker, not the page', await page.locator('#aeModal.open').count() === 1 && await page.locator('#exInfoModal.open').count() === 0);
  await page.screenshot({ path: OUT + '/rt-2-replace.png' });
  await page.evaluate(() => { cm('aeModal'); cm('crModal'); sp('home'); }); await page.waitForTimeout(500);
  // Flag 2
  const st = await page.evaluate(() => { const c = getComputedStyle(document.querySelector('body>nav')); return { bg: c.backgroundColor, bf: c.backdropFilter || c.webkitBackdropFilter }; });
  check('nav fill is translucent black', /rgba\(8, 8, 12, 0\.6\)/.test(st.bg), st.bg);
  check('nav light blur, no saturate', st.bf === 'blur(8px)', st.bf);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight)); await page.waitForTimeout(400);
  await page.screenshot({ path: OUT + '/nav-1-home-scrolled.png' });
  check('no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
} finally { await close(); stopServer(); }
const bad = results.filter(r => !r.ok); console.log(`${results.length - bad.length}/${results.length} passed`); process.exit(bad.length ? 1 : 0);
