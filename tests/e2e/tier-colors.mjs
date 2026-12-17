// Muscle Map tier colours are per-user: (i) page picks a colour per tier, saved in jk_settings.tierColors (Mr. Roni flag 12/16).
import { startServer, stopServer, launch, close, phone, check, wk, ex, results } from './harness.mjs';
const OUT = process.env.SHOTS || '/tmp';
await startServer(); await launch();
try {
  const recent = new Date(Date.now() - 2 * 864e5).toISOString().slice(0, 10);
  const { page, ctx, errors } = await phone({ seed: { bw: 80, hist: [wk(recent, [ex('Barbell Bench Press', [[265, 5]]), ex('Barbell Squat', [[315, 5]]), ex('Barbell Curl', [[60, 8]])])] } });
  await page.evaluate(() => sp('metrics')); await page.waitForTimeout(400);
  await page.evaluate(() => muscleMapInfo()); await page.waitForTimeout(300);
  await page.screenshot({ path: OUT + '/colors-1-info.png' });
  const t0 = performance.now();
  await page.evaluate(() => setTierCol('elite', '#b18cff'));
  check('tier: setTierCol applied in one frame', performance.now() - t0 < 200);
  await page.waitForTimeout(200);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('jk_settings')).tierColors);
  check('tier: saved per user in jk_settings', saved && saved.Elite === '#b18cff', JSON.stringify(saved));
  await page.screenshot({ path: OUT + '/colors-2-picked.png' });
  await page.evaluate(() => document.getElementById('badgeFull').classList.remove('open'));
  await page.reload(); await page.waitForTimeout(800);
  await page.evaluate(() => sp('metrics')); await page.waitForTimeout(400);
  const html = await page.evaluate(() => document.getElementById('page-metrics').innerHTML);
  check('tier: after reload the map/legend/bars/pills use the picked colour', (html.match(/#b18cff/gi) || []).length >= 3, String((html.match(/#b18cff/gi) || []).length));
  check('tier: default elite gold gone from map', !/#ffd24d/i.test(html));
  await page.evaluate(() => document.querySelector('#page-metrics').scrollTo?.(0, 0));
  await page.screenshot({ path: OUT + '/colors-3-metrics.png', fullPage: true });
  await page.evaluate(() => setTierCol('need', null));
  const after = await page.evaluate(() => TIER_COL.elite);
  check('tier: reset restores defaults', after === '#ffd24d', after);
  check('tier: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
} finally { await close(); stopServer(); }
const bad = results.filter(r => !r.ok); console.log(`${results.length - bad.length}/${results.length} passed`); process.exit(bad.length ? 1 : 0);
