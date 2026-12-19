// Flags 12/19: (1) Version notes row on Profile opens a Version History sheet listing every version with its
// date (M/D/YYYY), web + iPhone numbers and all notes. (2) Recent Workouts: volume and unit on ONE line, unit
// small and muted beside the number; "1 set" not "1 sets". Checked at 5 iPhone widths, shots to outDir.
// Run: PW=<playwright> node tests/e2e/flags-1219b-vn-recent.mjs [outDir]
import { startServer, stopServer, launch, close, phone, check, results } from './harness.mjs';
const OUT = process.argv[2] || '/tmp';
const SIZES = [['375', 375, 667], ['393', 393, 852], ['402', 402, 874], ['420', 420, 912], ['440', 440, 956]];
await startServer(); await launch();
try {
  for (const [tag, w, h] of SIZES) {
    const { page, ctx, errors } = await phone({ width: w, height: h });
    await page.evaluate(() => {
      const day = n => new Date(Date.now() - n * 864e5).toISOString();
      const ex = [{ id: 'bench', name: 'Bench', muscle: 'Chest', sets: [{ w: 100, r: 5, done: true }] }];
      localStorage.setItem('jk_hist', JSON.stringify([
        { id: 'a', name: 'Pullups (bodyweight) Day', date: day(1), totalVolume: 20200, sets: 6, duration: '55:47', exercises: ex },
        { id: 'b', name: 'Workout', date: day(2), totalVolume: 0, sets: 1, duration: '00:16', exercises: ex },
        { id: 'c', name: 'Chest 2', date: day(3), totalVolume: 28300, sets: 17, duration: '74:38', exercises: ex }]));
      sp('home'); if (typeof renderHome === 'function') renderHome();
    });
    await page.waitForTimeout(700);
    const rows = await page.evaluate(() => [...document.querySelectorAll('.wli')].slice(0, 3).map(r => {
      const v = r.querySelector('.wli-v'), u = v?.querySelector('.wli-u'), vr = v?.getBoundingClientRect(), ur = u?.getBoundingClientRect();
      return { meta: r.innerText, vh: vr && Math.round(vr.height), uTopDelta: ur && vr && Math.round(ur.bottom - vr.bottom), ufs: u && getComputedStyle(u).fontSize, ucol: u && getComputedStyle(u).color, txt: v?.innerText.replace(/\s+/g, ' ') }; }));
    check(`${tag}: 3 recent rows`, rows.length === 3, JSON.stringify(rows));
    check(`${tag}: volume + unit on one line (value box <= 24px tall)`, rows.every(r => r.vh <= 24), JSON.stringify(rows.map(r => r.vh)));
    check(`${tag}: reads like "20.2K lb" on one line`, rows.every(r => /^[\d.]+K? ?lb$/.test(r.txt || '')), JSON.stringify(rows.map(r => r.txt)));
    check(`${tag}: unit small (11px) and muted`, rows.every(r => r.ufs === '11px' && r.ucol !== 'rgb(255, 255, 255)'), JSON.stringify(rows.map(r => [r.ufs, r.ucol])));
    const metas = rows.map(r => r.meta.replace(/\n/g, ' | '));
    check(`${tag}: "1 set" singular, "6 sets" plural`, metas.some(m => /· 1 set( |$)/.test(m)) && !metas.some(m => /· 1 sets/.test(m)) && metas.some(m => /· 6 sets/.test(m)), JSON.stringify(metas));
    const card = await page.evaluate(() => { const e = [...document.querySelectorAll('.wli')][0].closest('.card,.sec') || document.querySelector('.wli').parentElement; e.scrollIntoView({ block: 'center' }); return true; });
    await page.waitForTimeout(150); await page.screenshot({ path: `${OUT}/recent-${tag}.png` });
    // Version notes -> Version History sheet
    await page.evaluate(() => openProf()); await page.waitForTimeout(600);
    const pt = await page.evaluate(() => { const b = document.getElementById('vnHead'); b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
    await page.waitForTimeout(200); await page.mouse.click(pt.x, pt.y); await page.waitForTimeout(700);
    const vn = await page.evaluate(() => { const m = document.getElementById('vnModal'), md = m.querySelector('.md'), r = md.getBoundingClientRect();
      const cards = [...m.querySelectorAll('.vn-ver')].map(c => ({ head: c.querySelector('.vn-vh').innerText.replace(/\s+/g, ' '), plat: c.querySelector('.vn-plat').innerText, notes: c.querySelectorAll('li').length }));
      const top = document.elementFromPoint(innerWidth / 2, r.top + 60); return { open: m.classList.contains('open'), visible: r.height > 200 && r.top < innerHeight / 2, onTop: m.contains(top), cards, count: RELEASE_NOTES.filter(e => e.pwa).length }; });
    check(`${tag}: tapping Version notes opens Version History on top`, vn.open && vn.visible && vn.onTop, JSON.stringify({ o: vn.open, v: vn.visible, t: vn.onTop }));
    check(`${tag}: one card per version with notes`, vn.cards.length === vn.count && vn.cards.every(c => c.notes > 0), JSON.stringify(vn.cards.map(c => c.notes)));
    check(`${tag}: newest card says v1.12.1 CURRENT 12/18/2026 Web + iPhone`, /v1\.12\.1 CURRENT 12\/18\/2026/.test(vn.cards[0].head) && /Web v1\.12\.1 · iPhone 0\.3\.1/.test(vn.cards[0].plat), vn.cards[0].head + ' | ' + vn.cards[0].plat);
    await page.screenshot({ path: `${OUT}/vn-${tag}.png` });
    await page.evaluate(() => { const md = document.querySelector('#vnModal .md'); md.scrollTop = md.scrollHeight; }); await page.waitForTimeout(150);
    await page.screenshot({ path: `${OUT}/vn-end-${tag}.png` });
    await page.mouse.click(w / 2, 30); await page.waitForTimeout(400);
    check(`${tag}: tapping outside closes it back to Profile`, await page.evaluate(() => !document.getElementById('vnModal').classList.contains('open') && document.getElementById('profModal').classList.contains('open')), '');
    check(`${tag}: no page errors`, errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
} finally { await close(); stopServer(); }
const fails = results.filter(r => !r.ok); console.log(fails.length ? `FAIL ${fails.length}` : 'ALL PASS'); process.exit(fails.length ? 1 : 0);
