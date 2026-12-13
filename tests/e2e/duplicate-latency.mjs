// Duplicate-routine tap-speed gate (Mr. Roni 2026-12-12: every button reacts instantly).
// Times pointerdown on "Duplicate routine" -> the editor sheet (crModal) is open AND painted.
//   PW=<playwright path> JK_PORT=8792 node tests/e2e/duplicate-latency.mjs
import { startServer, stopServer, launch, close, phone, check, results } from './harness.mjs';
const LIMIT = Number(process.env.JK_LATENCY_LIMIT_MS || 50);
const RUNS = Number(process.env.JK_LATENCY_RUNS || 7);
const median = a => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const cex = Array.from({ length: 30 }, (_, i) => ({ id: 'cex' + i, name: 'Exercise ' + i, muscle: 'chest', equip: 'barbell', tracking: 'weight_reps', category: 'strength', notes: '', images: [], _c: true }));
const seed = { cex, routines: [{ id: 'r1', name: 'Heavy', desc: '', exercises: cex.map(c => c.id) }] };
await startServer(); await launch();
let rc = 0;
try {
  const { page, ctx, errors } = await phone({ seed });
  await page.evaluate(() => { window.__lat = []; });
  const samples = [];
  for (let i = 0; i < RUNS; i++) {
    await page.evaluate(() => openRMenu('r1'));
    await page.waitForTimeout(150);
    await page.evaluate(() => {
      const b = document.getElementById('rMenuDup');
      b.addEventListener('pointerdown', () => {
        const t0 = performance.now();
        const poll = () => { if (document.getElementById('crModal').classList.contains('open')) {
          requestAnimationFrame(() => { const ch = new MessageChannel(); ch.port1.onmessage = () => window.__lat.push(performance.now() - t0); ch.port2.postMessage(0); });
        } else requestAnimationFrame(poll); };
        requestAnimationFrame(poll);
      }, { once: true });
    });
    await page.locator('#rMenuDup').tap();
    await page.waitForTimeout(200);
    await page.evaluate(() => cm('crModal'));
  }
  const lat = await page.evaluate(() => window.__lat);
  const m = median(lat);
  console.log(`MEASURED duplicate tap (30-exercise routine): median ${m.toFixed(1)} ms over ${lat.length} taps, max ${Math.max(...lat).toFixed(1)} ms; limit ${LIMIT} ms`);
  check('dup-latency: samples collected', lat.length >= RUNS - 1, String(lat.length));
  check(`dup-latency: tap -> editor painted <= ${LIMIT} ms`, m <= LIMIT, m.toFixed(1) + ' ms');
  check('dup-latency: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
} catch (e) { console.log('FAIL dup-latency: harness error ' + e.message); rc = 1; }
finally { await close(); stopServer(); }
const failed = results.filter(r => !r.ok).length;
console.log(`${results.length - failed} passed, ${failed} failed`);
process.exit(rc || (failed ? 1 : 0));
