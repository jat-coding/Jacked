// Flag f1797733321 (12/19): Library, "We need a little bit of space. It's too close here." The gap between the muscle
// chips and the EXERCISES card must match the gap between the header and the chips. Measured at 5 iPhone widths,
// at the top and scrolled (the chips stay pinned; the band under them must not grow past the same gap).
// Run: PW=<playwright> node tests/e2e/flags-1219k-chip-gap.mjs [outDir]
import { startServer, stopServer, launch, close, phone, check, results } from './harness.mjs';
const OUT = process.argv[2] || '/tmp';
const SIZES = [['375', 375, 667], ['393', 393, 852], ['402', 402, 874], ['420', 420, 912], ['440', 440, 956]];
await startServer(); await launch();
try {
  for (const [tag, w, h] of SIZES) {
    const { page, ctx, errors } = await phone({ width: w, height: h });
    await page.evaluate(() => { sp('exercises'); scrollTo(0, 0); }); await page.waitForTimeout(600);
    const m = await page.evaluate(() => {
      const c = document.getElementById('muscleChips'), s = document.querySelector('#page-exercises .sec');
      const kids = [...c.children].map(e => e.getBoundingClientRect());
      const ct = Math.min(...kids.map(r => r.top)), cb = Math.max(...kids.map(r => r.bottom));
      const hb = Math.max(...['exSxBtn', 'exCustBtn'].map(id => document.getElementById(id).getBoundingClientRect().bottom));
      return { above: Math.round(ct - hb), below: Math.round(s.getBoundingClientRect().top - cb) };
    });
    check(`${tag}: gap under the chips matches the gap above them`, Math.abs(m.above - m.below) <= 2 && m.below >= 18, JSON.stringify(m));
    await page.screenshot({ path: `${OUT}/chipgap-${tag}.png` });
    await page.evaluate(() => scrollTo(0, 600)); await page.waitForTimeout(300);
    const band = await page.evaluate(() => { const c = document.getElementById('muscleChips'), st = document.querySelector('#page-exercises .sticky-sub');
      const cb = Math.max(...[...c.children].map(e => e.getBoundingClientRect().bottom)); return Math.round(st.getBoundingClientRect().bottom - cb); });
    check(`${tag}: scrolled, band under the pinned chips no bigger than that gap`, band <= m.above + 2, `band=${band}px above=${m.above}px`);
    check(`${tag}: no page errors`, errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
} finally { await close(); stopServer(); }
const fails = results.filter(r => !r.ok); console.log(fails.length ? `FAIL ${fails.length}` : 'ALL PASS'); process.exit(fails.length ? 1 : 0);
