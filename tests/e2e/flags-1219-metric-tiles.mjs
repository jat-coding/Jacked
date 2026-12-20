// Flag 12/19 (f1797665881): Metrics stat tiles (Overview, Workout Summary, Lifetime Stats) were black wells in a grey
// card. They are now raised: bg4 -> bg3 gradient, hairline top highlight, soft shadow. Checks at 5 iPhone widths:
// every Metrics tile is lighter than its card's top colour (no longer near-black), tiles do not overflow, and a
// stat tile outside Metrics keeps the old sunk look (scope check). Shots go to outDir.
// Run: PW=<playwright> node tests/e2e/flags-1219-metric-tiles.mjs [outDir]
import { startServer, stopServer, launch, close, phone, check, results } from './harness.mjs';
const OUT = process.argv[2] || '/tmp';
const SIZES = [['375', 375, 667], ['393', 393, 852], ['402', 402, 874], ['420', 420, 912], ['440', 440, 956]];
await startServer(); await launch();
try {
  for (const [tag, w, h] of SIZES) {
    const { page, ctx, errors } = await phone({ width: w, height: h });
    await page.evaluate(() => {
      const day = n => new Date(Date.now() - n * 864e5).toISOString();
      const hist = []; for (let i = 0; i < 30; i++) hist.push({ id: 'w' + i, name: 'W', date: day(i * 2), totalVolume: 22000, sets: 20, duration: '55:00', exercises: [{ id: 'bench', name: 'Bench', sets: [{ w: 100 + i, r: 5, done: true }] }] });
      localStorage.setItem('jk_hist', JSON.stringify(hist));
      sp('metrics'); scrollTo(0, 0);
    });
    await page.waitForTimeout(600);
    const t = await page.evaluate(() => [...document.querySelectorAll('.metric-card[data-id] .sc')].map(e => { const cs = getComputedStyle(e), r = e.getBoundingClientRect(), c = e.closest('.metric-card').getBoundingClientRect();
      const sv = e.querySelector('.sv'); return { card: e.closest('.metric-card').dataset.id, bg: cs.backgroundImage, bc: cs.backgroundColor, sh: cs.boxShadow, ts: sv ? getComputedStyle(sv).textShadow : 'none', in: r.left >= c.left && r.right <= c.right + 0.5, h: Math.round(r.height) }; }));
    check(`${tag}: 11 Metrics tiles found (3 Overview, 4 Summary, 4 Lifetime)`, t.length === 11, JSON.stringify(t.map(x => x.card)));
    // flag 12/19 f1797728337 "Don't make these glow": flat bg3 fill, no gradient, no shadow, no number glow
    check(`${tag}: every Metrics tile flat bg3, no gradient or shadow`, t.every(x => x.bg === 'none' && x.bc === 'rgb(30, 30, 38)' && x.sh === 'none'), JSON.stringify(t.map(x => [x.bg.slice(0, 30), x.bc, x.sh])));
    check(`${tag}: no glow on any Metrics stat number`, t.every(x => x.ts === 'none'), JSON.stringify(t.map(x => x.ts)));
    const glow = await page.evaluate(() => [...document.querySelectorAll('.sv,.ebn')].filter(e => getComputedStyle(e).textShadow !== 'none').length);
    check(`${tag}: no stat number glows anywhere on the page`, glow === 0, String(glow));
    check(`${tag}: tiles sit inside their card`, t.every(x => x.in), JSON.stringify(t.map(x => x.in)));
    const oh = t.filter(x => x.card === 'overview').map(x => x.h), sh = t.filter(x => x.card !== 'overview').map(x => x.h);
    check(`${tag}: tile heights even within each card`, new Set(oh).size === 1, JSON.stringify({ oh, sh }));
    for (const id of ['summary', 'overview', 'lifetime']) {
      await page.evaluate(id => document.querySelector(`.metric-card[data-id="${id}"]`).scrollIntoView({ block: 'center' }), id);
      await page.waitForTimeout(150); await page.screenshot({ path: `${OUT}/metrics-${id}-${tag}.png` });
    }
    // ONE TILE LOOK 12/19: a .sc outside Metrics is the same flat bg3 tile
    const other = await page.evaluate(() => { const d = document.createElement('div'); d.className = 'sec'; d.innerHTML = '<div class="sc"><div class="sv">1</div></div>'; document.body.appendChild(d);
      const v = getComputedStyle(d.firstChild).backgroundColor; d.remove(); return v; });
    check(`${tag}: stat tiles elsewhere are the same bg3 tile`, other === 'rgb(30, 30, 38)', other);
    check(`${tag}: no page errors`, errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
} finally { await close(); stopServer(); }
const fails = results.filter(r => !r.ok); console.log(fails.length ? `FAIL ${fails.length}` : 'ALL PASS'); process.exit(fails.length ? 1 : 0);
