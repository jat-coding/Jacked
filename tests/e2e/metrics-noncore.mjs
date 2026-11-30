// Metrics tab must render with a non-core workout in the window. 22d9066 called exGroups(ex).includes('core'),
// but exGroups returns a Set, so the first non-core exercise threw and the whole Metrics page failed to open.
import { phone, check, wk, ex } from './harness.mjs';

async function metricsNonCoreWorkout() {
  const recent = new Date(Date.now() - 2 * 864e5).toISOString().slice(0, 10);
  const { page, ctx, errors } = await phone({ seed: { bw: 80, hist: [wk(recent, [ex('Barbell Bench Press', [[185, 5]]), ex('Barbell Squat', [[225, 5]])])] } });
  await page.evaluate(() => sp('metrics'));
  await page.waitForTimeout(300);
  check('metrics(non-core): tab is visible', await page.locator('#page-metrics').isVisible());
  const html = await page.evaluate(() => document.getElementById('page-metrics').innerText.length);
  check('metrics(non-core): page has rendered content', html > 50, String(html));
  check('metrics(non-core): no page errors (exGroups(...).includes is not a function)', errors.length === 0, errors.join(' | '));
  await ctx.close();
}
export const METRICS_NONCORE_SUITES = [metricsNonCoreWorkout];
