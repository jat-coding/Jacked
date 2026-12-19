// Flag 12/19 f1797667868: Edit Group inside the Start Workout sheet hides Empty Workout (and its separator);
// Since flag f1797713649 (12/19) it only shows on the first sheet (group grid): group view, editor, Back to the group and
// Save all keep it hidden; Back to Muscle groups and reopening bring it back.
// Run: PW=<playwright> node tests/e2e/flags-1219e-edit-no-empty.mjs [outDir]
import { startServer, stopServer, launch, close, phone, check, results } from './harness.mjs';
import fs from 'fs';
const OUT = process.argv[2] || '/tmp/flags-1219e'; fs.mkdirSync(OUT, { recursive: true });
await startServer(); await launch();
for (const width of [375, 393, 402, 420, 440]) {
  const { page, ctx, errors } = await phone({ width, height: 844, seed: {} });
  await page.waitForFunction(() => dbLoaded && byId('Barbell_Squat').muscle, null, { timeout: 30000 });
  await page.evaluate(() => localStorage.setItem('jk_routines', JSON.stringify([{ id: 'rL1', name: 'Legs', desc: '', exercises: ['Barbell_Squat'] }])));
  const vis = () => page.evaluate(() => ['qsEmpty', 'qsEmptySep'].map(id => { const e = document.getElementById(id); return !!e && e.offsetParent !== null; }));
  await page.evaluate(() => openQS()); await page.waitForTimeout(300);
  check(`${width}: grid shows Empty Workout`, (await vis()).every(Boolean));
  await page.evaluate(() => mgOpen('qs', 'legs')); await page.waitForTimeout(200);
  check(`${width}: group view hides Empty Workout (f1797713649)`, (await vis()).every(v => !v));
  await page.locator('#qsModal button', { hasText: /^Edit$/ }).click(); await page.waitForTimeout(250);
  const ed = await vis();
  const title = await page.evaluate(() => document.querySelector('#qsModal').innerText.toLowerCase().includes('edit group'));
  await page.screenshot({ path: `${OUT}/edit-${width}.png` });
  check(`${width}: Edit Group hides Empty Workout and its separator`, title && ed.every(v => !v), JSON.stringify(ed));
  await page.locator('#qsModal button.mg-back').click(); await page.waitForTimeout(250);
  check(`${width}: Back to the group keeps it hidden`, (await vis()).every(v => !v));
  await page.locator('#qsModal button', { hasText: /^Edit$/ }).click(); await page.waitForTimeout(200);
  await page.locator('#qsModal button', { hasText: /^Save$/ }).click(); await page.waitForTimeout(250);
  check(`${width}: Save (back in the group) keeps it hidden`, (await vis()).every(v => !v));
  await page.locator('#qsModal button.mg-back').click(); await page.waitForTimeout(200);
  check(`${width}: Back to Muscle groups brings Empty Workout back`, (await vis()).every(Boolean));
  await page.evaluate(() => { mgOpen('qs', 'pick'); }); await page.waitForTimeout(150);
  await page.locator('#qsModal button', { hasText: 'Create your own group' }).click(); await page.waitForTimeout(250);
  check(`${width}: New group editor also hides Empty Workout`, (await vis()).every(v => !v));
  await page.evaluate(() => { cm('qsModal'); openQS(); }); await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT}/reopen-${width}.png` });
  check(`${width}: reopening the sheet shows Empty Workout`, (await vis()).every(Boolean));
  check(`${width}: no page errors`, errors.length === 0, errors.join(' | '));
  await ctx.close();
}
await close(); stopServer();
const bad = results.filter(r => !r.ok);
console.log(bad.length ? 'FAILED ' + bad.length : 'ALL PASSED ' + results.length);
process.exit(bad.length ? 1 : 0);
