// Flag f1797756939 (Mr. Roni 12/20): "Restore even row spacing for all names, iOS and web, measure row gaps."
// Friends tab: leaderboard rows and Close Buddies / Friends rows must have an even, visible gap (avatars never touch).
// Run: PW=<playwright> node tests/e2e/friends-row-spacing.mjs [outDir]
import { startServer, stopServer, launch, close, phone, check, results } from './harness.mjs';
const OUT = process.argv[2] || '/tmp';
const SIZES = [['375', 375, 667], ['393', 393, 852], ['402', 402, 874], ['430', 430, 932], ['440', 440, 956]];
await startServer(); await launch();
try {
  for (const [tag, w, h] of SIZES) {
    const { page, ctx, errors } = await phone({ width: w, height: h });
    await page.evaluate(() => {
      const F = (c, n, v, wk) => ({ code: c, name: n, username: '@' + c.toLowerCase(), totalVolume: v, workouts: wk, badges: 2, accepted: true });
      const fr = [F('AAAAAA', 'Grant Berry', 128000, 140), F('BBBBBB', 'Dad Berry', 45500, 95), F('CCCCCC', 'Isaac', 27100, 26), F('DDDDDD', 'Ian Duncan', 8700, 93), F('EEEEEE', 'Mom Berry', 0, 4)];
      localStorage.setItem('jk_friends', JSON.stringify(fr)); localStorage.setItem('jk_closeBuddies', JSON.stringify(fr.slice(0, 4).map(f => f.code)));
      sp('leaderboard'); renderLB();
    });
    await page.waitForTimeout(500);
    const m = await page.evaluate(() => {
      const gaps = sel => { const rows = [...document.querySelectorAll(sel)].filter(e => e.getClientRects().length);
        const av = rows.map(r => r.querySelector('.av') || r.children[1] || r.children[0]);
        return { n: rows.length, rowGap: rows.slice(1).map((r, i) => Math.round(r.getBoundingClientRect().top - rows[i].getBoundingClientRect().bottom)),
          avGap: av.slice(1).map((a, i) => Math.round(a.getBoundingClientRect().top - av[i].getBoundingClientRect().bottom)),
          pitch: rows.slice(1).map((r, i) => Math.round(r.getBoundingClientRect().top - rows[i].getBoundingClientRect().top)) }; };
      return { lb: gaps('#compareBoard .lbi'), cb: gaps('#lbBuddies .fc'), fr: gaps('#lbFriends .fc') };
    });
    for (const [k, nm] of [['lb', 'leaderboard'], ['cb', 'close buddies'], ['fr', 'friends']]) {
      const d = m[k]; if (!d.n) continue;
      check(`${tag} ${nm}: ${d.n} rows, avatars never touch (gap >= 8)`, d.avGap.every(g => g >= 8), JSON.stringify(d));
      check(`${tag} ${nm}: even row pitch`, new Set(d.pitch).size <= 1, JSON.stringify(d.pitch));
    }
    // Same numbers as the iPhone FriendsView: leaderboard box = 42 avatar + 12 + 12 pad, 8 apart (74); buddy row = 42 + 12 + 12 + 1 hairline (67).
    check(`${tag}: leaderboard pitch 74 and buddy pitch 67 (iPhone values)`, m.lb.pitch.every(p => p === 74) && [...m.cb.pitch, ...m.fr.pitch].every(p => p === 67), JSON.stringify([m.lb.pitch, m.cb.pitch]));
    await page.evaluate(() => document.getElementById('compareBoard').scrollIntoView({ block: 'start' }));
    await page.screenshot({ path: `${OUT}/friends-lb-${tag}.png` });
    await page.evaluate(() => document.getElementById('friendsSec').scrollIntoView({ block: 'start' }));
    await page.screenshot({ path: `${OUT}/friends-list-${tag}.png` });
    check(`${tag}: no page errors`, errors.length === 0, errors.slice(0, 2).join(' | '));
    await ctx.close();
  }
} finally { await close(); stopServer(); }
const fails = results.filter(r => !r.ok); console.log(`${results.length - fails.length}/${results.length} passed`);
process.exit(fails.length ? 1 : 0);
