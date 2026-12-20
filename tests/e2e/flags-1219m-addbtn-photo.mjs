// Flag batch 12/19 (m): "+ Add routines to <group>" label smaller (f1797730110); Edit Photo opens the picker directly,
// Remove Photo only on long-press of the avatar (f1797731223).
import { startServer, stopServer, launch, close, phone, check, results } from './harness.mjs';
const OUT = process.env.SHOTS || '/tmp';
await startServer(); await launch();
try {
  for (const width of [375, 393, 402, 430, 440]) {
    const routines = [{ id: 'r1', name: 'Arm Day', exercises: ['Barbell_Curl'] }, { id: 'r2', name: 'Push', exercises: ['Barbell_Bench_Press_-_Medium_Grip'] }];
    const seed = { routines, mgroups: { assign: { r1: 'biceps', r2: 'chest' }, meta: {}, custom: [] },
      prof: { name: 'Jat', username: '@jat', code: '@jat', avatarUrl: 'data:image/gif;base64,R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==' } };
    const { page, ctx, errors } = await phone({ width, height: 852, seed });
    await page.waitForTimeout(500);
    await page.evaluate(() => { try { showTab && showTab('routines'); } catch (e) {} });
    await page.evaluate(() => { openQS(); mgOpen('qs', 'biceps'); }); await page.waitForTimeout(500);
    const b = await page.evaluate(() => { const el = document.querySelector('#qsModal .mg-add'); if (!el) return null; const cs = getComputedStyle(el), r = el.getBoundingClientRect();
      return { txt: el.textContent.trim(), fs: cs.fontSize, h: Math.round(r.height), w: Math.round(r.width) }; });
    check(`${width}: Add routines button label 13px`, b && b.fs === '13px' && /Add routines to Biceps/.test(b.txt), JSON.stringify(b));
    const el = await page.$('#qsModal .mg-add'); if (el) { await el.scrollIntoViewIfNeeded(); await page.waitForTimeout(150); }
    await page.screenshot({ path: `${OUT}/biceps-${width}.png` });
    await page.evaluate(() => cm('qsModal')); await page.waitForTimeout(400);
    // Profile photo
    await page.evaluate(() => openProf()); await page.waitForTimeout(600);
    const vis = await page.evaluate(() => getComputedStyle(document.getElementById('avEditBtn')).display !== 'none');
    check(`${width}: Edit Photo shown with a photo`, vis, String(vis));
    const fcP = page.waitForEvent('filechooser', { timeout: 2000 }).then(() => true).catch(() => false);
    await page.click('#avEditBtn');
    const fc = await fcP; await page.waitForTimeout(300);
    const menu = await page.evaluate(() => [...document.querySelectorAll('.am-row,.act-row,[role=menuitem],#actMenu button')].filter(x => x.offsetParent).map(x => x.textContent.trim()));
    check(`${width}: Edit Photo opens the file picker straight away, no menu`, fc && menu.length === 0, JSON.stringify({ fc, menu }));
    await page.screenshot({ path: `${OUT}/profile-${width}.png` });
    const box = await (await page.$('#profAvPrev')).boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down(); await page.waitForTimeout(700); await page.mouse.up();
    await page.waitForTimeout(400);
    const txt = await page.evaluate(() => document.body.innerText);
    const hasRemove = /Remove Photo/.test(txt), hasEdit = /\n\s*Edit\s*\n/.test(txt);
    check(`${width}: long-press avatar offers Remove Photo only`, hasRemove && !hasEdit, JSON.stringify({ hasRemove, hasEdit }));
    await page.screenshot({ path: `${OUT}/profile-hold-${width}.png` });
    check(`${width}: no page errors`, errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
} finally {
  await close(); stopServer();
}
const bad = results.filter(r => !r.ok);
console.log(bad.length ? 'FAILED ' + bad.length : 'ALL PASSED ' + results.length);
process.exit(bad.length ? 1 : 0);
