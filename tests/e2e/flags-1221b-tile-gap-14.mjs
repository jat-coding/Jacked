// Mr. Roni 12/21 answer to the tile-gap question: "use the tighter Metrics spacing (14), not Home's 22" on every tab.
// Checks at 5 iPhone widths: every gap between two stacked cards/tiles on Home (Streak -> calendar -> Start Workout ->
// Suggested -> Recent), Routines, Library, Metrics and Friends is 14px, and the CSS token --page-gap is 14px.
// Run: PW=<playwright> node tests/e2e/flags-1221b-tile-gap-14.mjs [outDir]
import { startServer, stopServer, launch, close, phone, check, results, wk, ex, days } from './harness.mjs';
const OUT = process.argv[2] || '/tmp';
const SIZES = [['375', 375, 667], ['393', 393, 852], ['402', 402, 874], ['420', 420, 912], ['440', 440, 956]];
const TABS = ['home', 'routines', 'exercises', 'metrics', 'leaderboard'];
const NOW = new Date('2026-12-21T12:00:00-07:00');
const seed = { hist: days('2026-12-15', 7).map(d => wk(d, [ex('Barbell Bench Press', [[185, 5]])])) };
await startServer(); await launch();
const table = {};
try {
  for (const [tag, w, h] of SIZES) {
    const { page, ctx, errors } = await phone({ width: w, height: h, seed, now: NOW });
    const row = {};
    for (const t of TABS) {
      await page.evaluate(t => { sp(t); scrollTo(0, 0); }, t); await page.waitForTimeout(500);
      row[t] = await page.evaluate(t => {
        const pg = document.getElementById('page-' + t);
        // stacked blocks = visible direct children of the page (and of #metricsCards / #compareBoard), title row excluded
        let kids = [...pg.children];
        kids = kids.flatMap(k => (k.id === 'metricsCards' || k.id === 'compareBoard') ? [...k.children] : [k]);
        const vis = kids.filter(k => !k.classList.contains('ph') && k.id !== 'homeVersion' && getComputedStyle(k).display !== 'none'
          && k.getBoundingClientRect().height > 20 && k.getBoundingClientRect().width > innerWidth * 0.5);
        const gaps = [];
        for (let i = 1; i < vis.length; i++) {
          const a = vis[i - 1].getBoundingClientRect(), b = vis[i].getBoundingClientRect();
          gaps.push({ from: vis[i - 1].id || vis[i - 1].className.split(' ')[0] || vis[i - 1].tagName, to: vis[i].id || vis[i].className.split(' ')[0] || vis[i].tagName, gap: Math.round((b.top - a.bottom) * 10) / 10 });
        }
        return { token: getComputedStyle(document.documentElement).getPropertyValue('--page-gap').trim(), gaps };
      }, t);
      await page.screenshot({ path: `${OUT}/gap14-${tag}-${t}.png`, fullPage: false });
    }
    table[tag] = row;
    check(`${tag}: --page-gap token is 14px`, row.home.token === '14px', row.home.token);
    const sc = row.home.gaps.find(g => g.from === 'streakBanner');
    check(`${tag}: Home Streak -> calendar gap is 14`, sc && Math.abs(sc.gap - 14) <= 0.5, JSON.stringify(sc));
    for (const t of TABS) {
      const bad = row[t].gaps.filter(g => Math.abs(g.gap - 14) > 0.5);
      check(`${tag}: ${t} every stacked tile gap is 14 (${row[t].gaps.length} gaps)`, bad.length === 0, JSON.stringify(bad));
    }
    check(`${tag}: no page errors`, errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
} finally { await close(); stopServer(); }
console.log('TABLE ' + JSON.stringify(table));
const fails = results.filter(r => !r.ok); console.log(fails.length ? `FAIL ${fails.length}` : 'ALL PASS'); process.exit(fails.length ? 1 : 0);
