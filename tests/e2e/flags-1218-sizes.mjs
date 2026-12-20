// Flags 12/18 (Suggested today Start buttons, Leaderboards numbers, Library chip gap). Renders each at 5 iPhone
// widths and measures: Start buttons all one width + 13px text + no overlap with row text; leaderboard rank and
// value text 16px and never touching the name; Library gap under the muscle chips.
// Run: PW=<playwright> node tests/e2e/flags-1218-sizes.mjs [outDir]
import { startServer, stopServer, launch, close, phone, check, results } from './harness.mjs';
const OUT = process.argv[2] || '/tmp';
const SIZES = [['375', 375, 667], ['393', 393, 852], ['402', 402, 874], ['420', 420, 912], ['440', 440, 956]];
await startServer(); await launch();
try {
  for (const [tag, w, h] of SIZES) {
    const X = (id, name, muscle) => ({ id, name, muscle, equip: 'Barbell', tracking: 'weight_reps' });
    const cex = [X('t_bench', 'Bench Press', 'chest'), X('t_hip', 'Hip Thrust', 'glutes'), X('t_squat', 'Squat', 'quadriceps'), X('t_crunch', 'Cable Crunch', 'abdominals'), X('t_row', 'Row', 'lats')];
    const { page, ctx, errors } = await phone({ width: w, height: h, seed: { cex } });
    await page.evaluate(() => {
      const day = n => new Date(Date.now() - n * 864e5).toISOString();
      const W = (n, id) => ({ id: 'w' + n + id, name: 'W', date: day(n), totalVolume: 1000, exercises: [{ id, name: id, sets: [{ w: 50, r: 5, done: true }] }] });
      localStorage.setItem('jk_hist', JSON.stringify([W(1, 't_bench'), W(2, 't_row'), W(8, 't_hip'), W(7, 't_crunch'), W(5, 't_squat')]));
      localStorage.setItem('jk_routines', JSON.stringify([{ id: 'r1', name: 'Legs', desc: '', exercises: ['t_hip', 't_squat'], updatedAt: 1 }]));
      localStorage.removeItem('jk_suggestDismiss');
      renderHome();
    });
    await page.waitForTimeout(400);
    const sg = await page.evaluate(() => { const b = [...document.querySelectorAll('#suggestCard .sgst')];
      return { n: b.length, w: b.map(e => Math.round(e.getBoundingClientRect().width)), h: b.map(e => Math.round(e.getBoundingClientRect().height)), fs: b.map(e => getComputedStyle(e).fontSize), txt: b.map(e => e.textContent),
        gap: b.map(e => { const t = e.previousElementSibling; return t ? Math.round(e.getBoundingClientRect().left - t.getBoundingClientRect().right) : null; }) }; });
    check(`${tag}: Suggested Start buttons one size, 13px, all say Start`, sg.n >= 2 && new Set(sg.w).size === 1 && new Set(sg.h).size === 1 && sg.fs.every(f => f === '13px') && sg.txt.every(t => t === 'Start'), JSON.stringify(sg));
    check(`${tag}: row text never runs into its Start`, sg.gap.every(g => g === null || g >= 8), JSON.stringify(sg.gap));
    await page.evaluate(() => document.getElementById('suggestCard').scrollIntoView({ block: 'center' }));
    await page.screenshot({ path: `${OUT}/suggest-${tag}.png` });
    // Leaderboards: 6 friends, all close buddies, All Time weight.
    await page.evaluate(() => {
      const F = (c, n, v) => ({ code: c, name: n, username: '@' + c.toLowerCase(), totalVolume: v, accepted: true });
      const fr = [F('AAAAAA', 'Grant Berry', 128000), F('BBBBBB', 'Dad Berry', 45500), F('CCCCCC', 'Isaac', 27100), F('DDDDDD', 'Ian Duncan', 8700), F('EEEEEE', 'Mom Berry', 0)];
      localStorage.setItem('jk_friends', JSON.stringify(fr)); localStorage.setItem('jk_closeBuddies', JSON.stringify(fr.map(f => f.code)));
      sp('leaderboard'); try { cmpRange = 'all'; } catch (_) {} renderLB();
    });
    await page.waitForTimeout(400);
    const lb = await page.evaluate(() => [...document.querySelectorAll('#compareBoard .lbi')].map(r => { const k = r.children, v = k[k.length - 1], nm = k[k.length - 2].firstElementChild;
      return { rank: k[0].textContent.trim(), rfs: getComputedStyle(k[0]).fontSize, val: v.textContent.trim(), vfs: getComputedStyle(v).fontSize, room: Math.round(v.getBoundingClientRect().left - Math.min(nm.getBoundingClientRect().right, k[k.length - 2].getBoundingClientRect().right)) }; }));
    check(`${tag}: leaderboard rank and value text 16px (was 24)`, lb.length >= 5 && lb.every(r => r.rfs === '16px' && r.vfs === '16px'), JSON.stringify(lb.map(r => [r.rank, r.rfs, r.val, r.vfs])));
    check(`${tag}: value never touches the name`, lb.every(r => r.room >= 8), JSON.stringify(lb.map(r => r.room)));
    await page.evaluate(() => document.getElementById('compareBoard').scrollIntoView({ block: 'start' }));
    await page.screenshot({ path: `${OUT}/leaderboard-${tag}.png` });
    await page.evaluate(() => { sp('exercises'); scrollTo(0, 0); }); await page.waitForTimeout(600);
    const gap = await page.evaluate(() => { const c = document.getElementById('muscleChips'), s = document.querySelector('#page-exercises .sec');
      const cb = Math.max(...[...c.children].map(e => e.getBoundingClientRect().bottom)); return Math.round(s.getBoundingClientRect().top - cb); });
    await page.evaluate(() => scrollTo(0, 600)); await page.waitForTimeout(300);
    const band = await page.evaluate(() => { const c = document.getElementById('muscleChips'), st = document.querySelector('#page-exercises .sticky-sub');
      const cb = Math.max(...[...c.children].map(e => e.getBoundingClientRect().bottom)); return Math.round(st.getBoundingClientRect().bottom - cb); });
    // iOS parity 12/19: the iPhone's chip row has 1 under the chips plus 4 below the row (LibraryView.swift 61,
    // ActiveWorkoutView.swift 986), so the band and the gap are 4-5, not the 9-13 this flag first settled on.
    check(`${tag}: scrolled, black band under the chips as on the iPhone (4-6px)`, band >= 4 && band <= 6, `band=${band}px`);
    check(`${tag}: Library gap under the chips as on the iPhone (4-6px)`, gap >= 4 && gap <= 6, `gap=${gap}px`);
    await page.screenshot({ path: `${OUT}/library-${tag}.png` });
    check(`${tag}: no page errors`, errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
} finally { await close(); stopServer(); }
const fails = results.filter(r => !r.ok); console.log(fails.length ? `FAIL ${fails.length}` : 'ALL PASS'); process.exit(fails.length ? 1 : 0);
