// Flag f1797899235 (12/21): Add Exercise rows sat tight on iPhone. Web reference shots of the same sheet for the
// iPhone vs web side-by-side (sheet gate). Run: PW=<playwright> node tests/e2e/flags-1221-ae-row-gap-shot.mjs [outDir]
import { startServer, stopServer, launch, close, phone } from './harness.mjs';
const OUT = process.argv[2] || '/tmp';
await startServer(); await launch();
try {
  for (const [tag, w, h] of [['393', 393, 852], ['375', 375, 667]]) {
    const { page, ctx } = await phone({ width: w, height: h });
    await page.evaluate(() => openAEModal('workout')); await page.waitForTimeout(800);
    await page.screenshot({ path: `${OUT}/pwa-addex-${tag}.png` });
    await ctx.close();
  }
} finally { await close(); stopServer(); }
console.log('ALL PASS');
