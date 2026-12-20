// Flag f1797739827 (12/19, Mr. Roni): "Have these categories be under the title EXERCISES inside the tile so then the
// whole tile would be spaced perfectly under the title of the tab just like all the other tabs are." Supersedes the
// 7:21 PM chip-gap and equal title-to-tiles flags. Checks at 5 iPhone widths: title row bottom -> first card top is
// equal on every tab, and on Library the muscle chips sit inside the Exercises card, under its heading, above the list.
// Run: PW=<playwright> node tests/e2e/flags-1219l-title-gap.mjs [outDir]
import { startServer, stopServer, launch, close, phone, check, results, wk, ex } from './harness.mjs';
const OUT = process.argv[2] || '/tmp';
const SIZES = [['375', 375, 667], ['393', 393, 852], ['402', 402, 874], ['420', 420, 912], ['440', 440, 956]];
const TABS = ['home', 'routines', 'exercises', 'metrics', 'leaderboard'];
const seed = { hist: [wk('2026-12-15', [ex('Barbell Bench Press', [[185, 5]])])] };
await startServer(); await launch();
const table = {};
try {
  for (const [tag, w, h] of SIZES) {
    const { page, ctx, errors } = await phone({ width: w, height: h, seed });
    const row = {};
    for (const t of TABS) {
      await page.evaluate(t => { sp(t); scrollTo(0, 0); }, t); await page.waitForTimeout(500);
      row[t] = await page.evaluate(t => {
        const pg = document.getElementById('page-' + t), ph = pg.querySelector('.ph');
        const hb = ph.getBoundingClientRect().bottom;
        // first visible tile: first element after the title row that paints a card background, top-most
        const cands = [...pg.querySelectorAll('*')].filter(e => !ph.contains(e))
          .filter(e => { const r = e.getBoundingClientRect(), cs = getComputedStyle(e);
            if (r.height < 24 || r.width < innerWidth * 0.5 || cs.visibility === 'hidden') return false;
            return (cs.backgroundImage !== 'none' || (cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && cs.backgroundColor !== 'transparent')); });
        const top = Math.min(...cands.map(e => e.getBoundingClientRect().top));
        const out = { gap: Math.round(top - hb) };
        if (t === 'exercises') { const card = pg.querySelector('.sec'), head = card.querySelector('.blk-head'), mc = document.getElementById('muscleChips'),
            list = document.getElementById('exList'), k = mc.getBoundingClientRect();
          out.inCard = card.contains(mc); out.chipsBelowHead = Math.round(k.top - head.getBoundingClientRect().bottom);
          out.listBelowChips = Math.round(list.getBoundingClientRect().top - k.bottom); out.chips = mc.children.length; }
        return out;
      }, t);
      await page.screenshot({ path: `${OUT}/libchips-${tag}-${t}.png` });
    }
    table[tag] = row;
    const gaps = TABS.map(t => row[t].gap);
    check(`${tag}: title-to-first-tile gap equal on every tab`, Math.max(...gaps) - Math.min(...gaps) <= 1, JSON.stringify(row));
    check(`${tag}: Library chips inside the Exercises card, under its heading, above the list`, row.exercises.inCard && row.exercises.chips >= 5
      && row.exercises.chipsBelowHead >= 0 && row.exercises.listBelowChips >= 0, JSON.stringify(row.exercises));
    check(`${tag}: no page errors`, errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
} finally { await close(); stopServer(); }
console.log('TABLE ' + JSON.stringify(table));
const fails = results.filter(r => !r.ok); console.log(fails.length ? `FAIL ${fails.length}` : 'ALL PASS'); process.exit(fails.length ? 1 : 0);
