// Jacked PWA input-latency gate (Mr. Roni 2026-11-29, nightly-lessons slug
// 2026-11-28-jacked-input-lag-3-rounds). The typing/check-mark lag was sent back 3 times on
// 2026-11-28 because every fix was "verified by reading the code", never timed. This TIMES it:
//   typing:  keydown -> the digit is painted (next frame after the input handler ran)
//   tap:     pointerdown on the set's check -> the button shows the checked state, painted
// in a 30-exercise workout (the heavy case), and fails over LIMIT_MS (default 50).
// A lag fix may ship only when this passes. A negative control injects a 150 ms handler and
// proves the gate actually catches slowness (a gate that cannot fail is worth nothing).
//
//   PW=<path to node_modules/playwright> node tests/e2e/input-latency.mjs
//   env: JK_LATENCY_LIMIT_MS (default 50)  JK_LATENCY_RUNS (default 7, median is judged)
import { startServer, stopServer, launch, close, phone, check, results } from './harness.mjs';

const LIMIT = Number(process.env.JK_LATENCY_LIMIT_MS || 50);
const RUNS = Number(process.env.JK_LATENCY_RUNS || 7);
const median = a => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };

const cex = Array.from({ length: 30 }, (_, i) => ({ id: 'cex' + i, name: 'Exercise ' + i, muscle: 'chest', equip: 'barbell', tracking: 'weight_reps', category: 'strength', notes: '', images: [], _c: true }));
const seed = { cex, routines: [{ id: 'r1', name: 'Heavy', desc: '', exercises: cex.map(c => c.id) }] };

// In-page probe: stamps t0 on the real event, then resolves when a frame carrying the result
// has been PAINTED (rAF callback, then a MessageChannel task after that frame's commit).
const PROBE = () => {
  window.__lat = { typing: [], tap: [] };
  const afterPaint = cb => requestAnimationFrame(() => { const ch = new MessageChannel(); ch.port1.onmessage = cb; ch.port2.postMessage(0); });
  let t0 = 0;
  document.addEventListener('keydown', () => { t0 = performance.now(); }, true);
  document.addEventListener('input', e => {
    const start = t0;
    afterPaint(() => window.__lat.typing.push(performance.now() - start));
  }, true);
  document.addEventListener('pointerdown', e => {
    const b = e.target.closest && e.target.closest('.sd'); if (!b) return;
    const start = performance.now();
    // click fires after pointerdown/up; record when the click handler's DOM change is painted
    b.addEventListener('click', () => requestAnimationFrame(() => afterPaint(() => window.__lat.tap.push(performance.now() - start))), { once: true });
  }, true);
};

async function measure(label, slowMs = 0) {
  const { page, ctx, errors } = await phone({ seed });
  await page.evaluate(() => startRW('r1'));
  await page.evaluate(PROBE);
  if (slowMs) await page.evaluate(ms => { const o = window.uSet; window.uSet = function () { const e = performance.now() + ms; while (performance.now() < e); return o.apply(this, arguments); }; }, slowMs);
  const w = page.locator('#wSession input.si').nth(0);
  await w.tap();
  for (let i = 0; i < RUNS; i++) { await page.keyboard.type('1'); await page.waitForTimeout(60); }
  // tap: check the first set done, then undo, repeat, so every sample is a real toggle
  for (let i = 0; i < RUNS; i++) { await page.locator('#wSession .sd').first().tap(); await page.waitForTimeout(80); }
  const lat = await page.evaluate(() => window.__lat);
  await ctx.close();
  return { typing: median(lat.typing), tap: median(lat.tap), nTyping: lat.typing.length, nTap: lat.tap.length, errors };
}

await startServer(); await launch();
let rc = 0;
try {
  const real = await measure('real');
  console.log(`MEASURED real app (30 exercises): typing median ${real.typing.toFixed(1)} ms over ${real.nTyping} keys; check-tap median ${real.tap.toFixed(1)} ms over ${real.nTap} taps; limit ${LIMIT} ms`);
  check('latency: samples were actually collected', real.nTyping >= RUNS - 1 && real.nTap >= RUNS - 1, `typing=${real.nTyping} tap=${real.nTap}`);
  check(`latency: typing keydown -> digit painted <= ${LIMIT} ms`, real.typing <= LIMIT, real.typing.toFixed(1) + ' ms');
  check(`latency: check-tap -> checked state painted <= ${LIMIT} ms`, real.tap <= LIMIT, real.tap.toFixed(1) + ' ms');
  check('latency: no page errors', real.errors.length === 0, real.errors.join(' | '));

  const slow = await measure('negative-control', 150);
  console.log(`NEGATIVE CONTROL (150 ms handler injected): typing median ${slow.typing.toFixed(1)} ms`);
  check('latency: gate catches an injected 150 ms typing lag (negative control)', slow.typing > LIMIT, slow.typing.toFixed(1) + ' ms');
} catch (e) { console.log('FAIL latency: harness error ' + e.message); rc = 1; }
finally { await close(); stopServer(); }
const failed = results.filter(r => !r.ok).length;
console.log(`${results.length - failed} passed, ${failed} failed`);
process.exit(rc || (failed ? 1 : 0));
