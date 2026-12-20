// Flag batch 12/19 (l): short version notes; Library row stack in the body font, no Suggested; completed set band
// wraps the check button; sheet backdrop shade follows the swipe; sheets cover the tab bar.
import { startServer, stopServer, launch, close, phone, check, wk, ex, results, STD_ID } from './harness.mjs';
const OUT = process.env.SHOTS || '/tmp';
await startServer(); await launch();
try {
  for (const width of [375, 393, 402, 420, 440]) {
    const B = STD_ID['Barbell Bench Press'];
    const routines = [{ id: 'r1', name: 'Legs', exercises: [B, 'Barbell_Squat'] }];
    const seed = { bw: 80, routines, prs: { [B]: { weight: 84, reps: 20, date: '2026-12-10' } }, prSug: { [B]: { weight: 120, reps: 1, date: '2026-12-10' } }, prof: { name: 'Jat', username: '@jat', code: '@jat' }, settings: { wUnit: 'lb' },
      hist: [wk('2026-12-10', [ex('Barbell Bench Press', [[185, 20], [185, 20]])])] };
    const { page, ctx, errors } = await phone({ width, seed });
    await page.waitForTimeout(500);
    // 1. version notes: 2 to 4 short lines per version
    const vn = await page.evaluate(() => RELEASE_NOTES.map(e => e.notes));
    check(`${width}: version notes are 2-4 short lines each`, vn.every(n => n.length >= 2 && n.length <= 4 && n.every(l => l.length <= 60 && l.split(/\s+/).length <= 8)), JSON.stringify(vn));
    // 2. Library rows
    await page.evaluate(() => { localStorage.setItem('jk_prSug', JSON.stringify({ [Object.keys(JSON.parse(localStorage.getItem('jk_prs') || '{}'))[0] || 'x']: { weight: 400, reps: 1, date: '2026-12-10' } })); sp('library'); }); await page.waitForTimeout(900);
    const lib = await page.evaluate(() => { const rows = [...document.querySelectorAll('#exList .eli')].filter(r => /r PR/.test(r.textContent)).concat([...document.querySelectorAll('#exList .eli')].slice(0, 10));
      const fams = new Set(); let sug = 0;
      rows.forEach(r => r.querySelectorAll('*').forEach(el => { if (el.childNodes.length && [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) fams.add(getComputedStyle(el).fontFamily); if (/suggested/i.test(el.textContent) && !el.children.length) sug++; }));
      return { rows: rows.length, pr: rows.filter(r => /r PR/.test(r.textContent)).length, fams: [...fams], sug }; });
    check(`${width}: Library rows use one font family, no Suggested`, lib.rows > 0 && lib.pr > 0 && lib.fams.length === 1 && lib.sug === 0, JSON.stringify(lib));
    if (width === 393) await page.screenshot({ path: `${OUT}/l-library.png` });
    // 3. completed set band wraps the check
    await page.evaluate(() => startRW('r1')); await page.waitForTimeout(800);
    await page.evaluate(() => { const i = document.querySelectorAll('.eb .sr .si'); i[0].value = 185; i[0].dispatchEvent(new Event('input', { bubbles: true })); i[1].value = 8; i[1].dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('.eb .sr .sd').click(); });
    await page.waitForTimeout(500);
    const band = await page.evaluate(() => { const r = document.querySelector('.eb .sr.srdone'); if (!r) return null; const b = getComputedStyle(r, '::before'), rr = r.getBoundingClientRect(), sd = r.querySelector('.sd').getBoundingClientRect();
      const bandRight = rr.right - parseFloat(b.right); return { bandRight, sdRight: sd.right, inset: bandRight - sd.right, radius: b.borderTopLeftRadius }; });
    check(`${width}: done band wraps the check button with an inset`, band && band.inset >= 3 && band.inset <= 6, JSON.stringify(band));
    const hdr = await page.evaluate(() => { const h = document.querySelector('.eb .shr .shr-ck').getBoundingClientRect(), s = document.querySelector('.eb .sr .sd').getBoundingClientRect(); return Math.abs((h.left + h.right) / 2 - (s.left + s.right) / 2); });
    check(`${width}: check header lines up with the check buttons`, hdr < 1.5, String(hdr));
    if (width === 393) await page.screenshot({ path: `${OUT}/l-done-row.png`, clip: await page.evaluate(() => { const r = document.querySelector('.eb').getBoundingClientRect(); return { x: 0, y: r.top, width: innerWidth, height: Math.min(r.height, 420) }; }) });
    // 6.2 workout sheet covers the tab bar
    const navHidden = await page.evaluate(() => getComputedStyle(document.querySelector('body>nav')).display === 'none');
    check(`${width}: tab bar hidden behind the workout sheet`, navHidden);
    // 6.1 sheet backdrop shade follows a real touch drag (exercise info style sheet)
    await page.evaluate(() => { awMinimize(); }); await page.waitForTimeout(500);
    await page.evaluate(() => openProf()); await page.waitForTimeout(500);
    const cover = await page.evaluate(() => { const n = document.querySelector('body>nav').getBoundingClientRect(), x = (n.left + n.right) / 2, y = (n.top + n.bottom) / 2, el = document.elementFromPoint(x, y); return !!(el && el.closest('.mo.open')); });
    check(`${width}: an open sheet covers the tab bar`, cover);
    const cdp = await ctx.newCDPSession(page);
    const md = await page.evaluate(() => { const r = document.querySelector('#profModal .md').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + 12, h: r.height }; });
    const shade = async () => page.evaluate(() => { const m = getComputedStyle(document.getElementById('profModal')).backgroundColor.match(/[\d.]+/g); return m && m.length === 4 ? +m[3] : 1; });
    const t = (type, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: md.x, y }] });
    await t('touchStart', md.y); const s0 = await shade();
    const steps = [];
    for (let k = 1; k <= 6; k++) { await t('touchMove', md.y + k * 20); }
    steps.push(await shade());
    for (let k = 7; k <= 14; k++) { await t('touchMove', md.y + k * 20); }
    steps.push(await shade());
    if (width === 393) await page.screenshot({ path: `${OUT}/l-shade-mid.png` });
    await t('touchEnd'); await page.waitForTimeout(450);
    const gone = await page.evaluate(() => !document.getElementById('profModal').classList.contains('open'));
    check(`${width}: shade lightens as the sheet is pulled down`, s0 > 0.8 && steps[0] < s0 && steps[1] < steps[0], JSON.stringify({ s0, steps }));
    check(`${width}: sheet gone after a long pull`, gone);
    check(`${width}: no page errors`, errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
} finally { await close(); stopServer(); }
const fails = results.filter?.(r => !r.ok)?.length || 0; process.exit(fails ? 1 : 0);
