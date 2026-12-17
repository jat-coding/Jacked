// Mr. Roni flag 12/16: the PR / Suggested line under each lift IS the plate calculator button; no separate plate button.
import { startServer, stopServer, launch, close, phone, check, wk, ex, results, STD_ID } from './harness.mjs';
const OUT = process.env.SHOTS || '/tmp';
await startServer(); await launch();
try {
  const B = STD_ID['Barbell Bench Press'];
  const d = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
  const routines = [{ id: 'r1', name: 'Chest 2', exercises: [B, 'Incline_Dumbbell_Press'] }];
  const hist = Array.from({ length: 4 }, (_, k) => wk(d(k + 1), [ex('Barbell Bench Press', [[185, 5], [195, 3]])]));
  const { page, ctx, errors } = await phone({ seed: { bw: 80, routines, hist } });
  await page.waitForTimeout(600);
  await page.evaluate((b) => { S.s('prs', { ...gPR(), [b]: { weight: 88.45, reps: 3, date: '2026-12-10' } }); startRW('r1'); }, B); await page.waitForTimeout(900);
  const pill = page.locator('#wSession .eb-prpc').first();
  check('PR line is a button on each weight lift', await page.locator('#wSession .eb-prpc').count() === 2);
  const txt = (await pill.textContent()).trim();
  check('pill shows the PR weight and reps', /PR: 195lb × 3/.test(txt), txt);
  check('no plate button in the stats tile', await page.locator('#wSession .wstats .wpc').count() === 0 && (await page.locator('#wSession .wstats .wstats-l').count()) === 2);
  check('no Plates button under the exercises', await page.locator('#wSession button', { hasText: /^Plates$/ }).count() === 0);
  check('no plate button in the slim bar', await page.locator('#wMini .wpc').count() === 0);
  await page.screenshot({ path: OUT + '/pwa-workout.png' });
  await pill.click(); await page.waitForTimeout(450);
  check('tapping the PR line opens the plate calculator', await page.locator('#pcModal.open').count() === 1);
  await page.screenshot({ path: OUT + '/pwa-plates-open.png' });
  await page.evaluate(() => cm('pcModal')); await page.waitForTimeout(350);
  await page.evaluate(() => window.scrollTo(0, 900)); await page.waitForTimeout(400);
  await page.screenshot({ path: OUT + '/pwa-workout-scrolled.png' });
  check('no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
} finally { await close(); stopServer(); }
const bad = results.filter(r => !r.ok); console.log(`${results.length - bad.length}/${results.length} passed`); process.exit(bad.length ? 1 : 0);
