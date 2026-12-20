// Mr. Roni 12/19: "ONE tile design everywhere: same layout, color, outline, shape, corner radius, shading, padding and
// type scale, regardless of tile size." Every inner gray box (stat tiles, muscle-group tiles, list tiles, program tiles,
// version / invite boxes) must compute to the one tile look: bg3 fill, no border, 14 radius, no shadow, 12 padding.
// Checks every tab at 5 iPhone widths, the nav stays pinned at the bottom, and a tab tap lands fast. Shots go to outDir.
// Run: PW=<playwright> node tests/e2e/flags-1219n-one-tile.mjs [outDir]
import { startServer, stopServer, launch, close, phone, check, results } from './harness.mjs';
const OUT = process.argv[2] || '/tmp';
const SIZES = [['375', 375, 667], ['393', 393, 852], ['402', 402, 874], ['430', 430, 932], ['440', 440, 956]];
const TABS = ['home', 'routines', 'exercises', 'metrics', 'leaderboard'];
const SEL = '.sc,.mgt:not(.add),.rc-tile,.rc-row,.invite-code,.vn-ver,.rep-card,.ro-row,.we-card,.fp-gy,.qc,#curatedList .cur-card';
await startServer(); await launch();
try {
  for (const [tag, w, h] of SIZES) {
    const { page, ctx, errors } = await phone({ width: w, height: h });
    await page.evaluate(() => {
      const day = n => new Date(Date.now() - n * 864e5).toISOString();
      const hist = []; for (let i = 0; i < 30; i++) hist.push({ id: 'w' + i, name: 'W', date: day(i * 2), totalVolume: 22000, sets: 20, duration: '55:00', exercises: [{ id: 'bench', name: 'Bench', sets: [{ w: 100 + i, r: 5, done: true }] }] });
      localStorage.setItem('jk_hist', JSON.stringify(hist));
    });
    for (const tab of TABS) {
      const t0 = Date.now();
      await page.evaluate(id => { sp(id); scrollTo(0, 0); }, tab);
      await page.waitForSelector(`#page-${tab}.active`, { timeout: 3000 });
      const ms = Date.now() - t0;
      await page.waitForTimeout(350);
      const tiles = await page.evaluate(sel => [...document.querySelectorAll(`#page-${document.querySelector('.page.active').id.slice(5)} :is(${sel})`)]
        .filter(e => e.offsetParent && !e.closest('.sec .gilded')).map(e => { const cs = getComputedStyle(e);
          return { c: e.className.split(' ')[0], bg: cs.backgroundColor, img: cs.backgroundImage, b: cs.borderTopWidth, r: cs.borderTopLeftRadius, sh: cs.boxShadow, p: cs.paddingTop + '/' + cs.paddingLeft }; }), SEL);
      const bad = tiles.filter(x => x.bg !== 'rgb(30, 30, 38)' || x.img !== 'none' || x.b !== '0px' || x.r !== '14px' || x.sh !== 'none' || x.p !== '12px/12px');
      check(`${tag} ${tab}: ${tiles.length} tiles all the one look`, bad.length === 0, JSON.stringify(bad.slice(0, 4)));
      const nav = await page.evaluate(() => { const n = document.querySelector('body>nav'); const r = n.getBoundingClientRect(); return { pos: getComputedStyle(n).position, gap: Math.round(innerHeight - r.bottom) }; });
      check(`${tag} ${tab}: navbar pinned at bottom`, nav.pos === 'fixed' && nav.gap >= 0 && nav.gap < 60, JSON.stringify(nav));
      check(`${tag} ${tab}: tab switch under 300 ms`, ms < 300, ms + 'ms');
      await page.screenshot({ path: `${OUT}/pwa-${tab}-${tag}.png` });
    }
    check(`${tag}: no page errors`, errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
} finally { await close(); stopServer(); }
const fails = results.filter(r => !r.ok); console.log(fails.length ? `FAIL ${fails.length}` : 'ALL PASS'); process.exit(fails.length ? 1 : 0);
