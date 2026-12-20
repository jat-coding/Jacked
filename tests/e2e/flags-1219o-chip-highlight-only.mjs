// Flag f1797728550 (12/19): a selected category chip shows the highlight only, no check on the left and no X on
// the right, on every chip row (Library muscle filter, Add / Switch Exercise picker). Tapping the selected chip
// again still clears it. Renders each row at 5 iPhone widths.
// Run: PW=<playwright> node tests/e2e/flags-1219o-chip-highlight-only.mjs [outDir]
import { startServer, stopServer, launch, close, phone, check, results } from './harness.mjs';
const OUT = process.argv[2] || '/tmp';
const SIZES = [['375', 375, 667], ['393', 393, 852], ['402', 402, 874], ['420', 420, 912], ['440', 440, 956]];
await startServer(); await launch();
// The selected chip vs an unselected one: icons inside, label text, and whether it matches the shared .chip.on fill.
const probe = (sel) => {
  const row = document.querySelector(sel), on = row.querySelectorAll('.chip.on'), c = on[0];
  if (!c) return { on: 0 };
  const cs = getComputedStyle(c);
  return { on: on.length, icons: c.querySelectorAll('svg,img,i').length, text: c.textContent, html: c.innerHTML.trim(),
    bg: cs.backgroundColor, shadow: cs.boxShadow, accent: getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(), first: row.firstElementChild === c };
};
try {
  for (const [tag, w, h] of SIZES) {
    const { page, ctx, errors } = await phone({ width: w, height: h });
    // Library muscle filter
    await page.evaluate(() => { sp('exercises'); scrollTo(0, 0); }); await page.waitForTimeout(500);
    await page.click('#muscleChips .chip[data-muscle="legs"]'); await page.waitForTimeout(300);
    let p = await page.evaluate(probe, '#muscleChips');
    check(`${tag}: Library selected chip is text only (no check, no X), pinned first`, p.on === 1 && p.icons === 0 && p.html === p.text && p.first, JSON.stringify(p));
    check(`${tag}: Library selected chip is the plain highlight (accent fill, no ring)`, p.shadow === 'none' && p.bg !== 'rgba(0, 0, 0, 0)', JSON.stringify([p.bg, p.shadow]));
    await page.screenshot({ path: `${OUT}/chip-library-${tag}.png` });
    await page.click('#muscleChips .chip.on'); await page.waitForTimeout(300);
    check(`${tag}: Library tap selected chip again clears it`, await page.evaluate(() => document.querySelectorAll('#muscleChips .chip.on').length === 0 && mFlt === null));
    // Add / Switch Exercise picker (aeModal)
    await page.evaluate(() => openAEModal('workout')); await page.waitForTimeout(500);
    await page.click('#aeChips .chip[data-muscle="legs"]'); await page.waitForTimeout(300);
    p = await page.evaluate(probe, '#aeChips');
    check(`${tag}: picker selected chip is text only (no check, no X), pinned first`, p.on === 1 && p.icons === 0 && p.html === p.text && p.first, JSON.stringify(p));
    check(`${tag}: picker selected chip is the plain highlight (accent fill, no ring)`, p.shadow === 'none' && p.bg !== 'rgba(0, 0, 0, 0)', JSON.stringify([p.bg, p.shadow]));
    await page.screenshot({ path: `${OUT}/chip-picker-${tag}.png` });
    await page.click('#aeChips .chip.on'); await page.waitForTimeout(300);
    check(`${tag}: picker tap selected chip again clears it`, await page.evaluate(() => document.querySelectorAll('#aeChips .chip.on').length === 0 && aeFlt === null));
    // No selected chip anywhere in the app carries an icon.
    const stray = await page.evaluate(() => [...document.querySelectorAll('.chip.on svg, .chip.sel, .chip-x')].length);
    check(`${tag}: no chip anywhere has a check or X`, stray === 0, String(stray));
    check(`${tag}: no page errors`, errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
} finally { await close(); stopServer(); }
const fails = results.filter(r => !r.ok); console.log(fails.length ? `FAIL ${fails.length}` : 'ALL PASS'); process.exit(fails.length ? 1 : 0);
