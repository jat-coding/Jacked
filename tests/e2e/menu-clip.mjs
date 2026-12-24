// Flag f1798139165 (12/24): no dropdown/popover menu may be cut off. Every .pop menu (exercise 3-dot, routine 3-dot,
// long "pick a routine" list) must sit fully inside the screen, never under the workout header, every row tappable
// (elementFromPoint hits the row itself), and scroll when it is taller than the room. 5 phone widths, plus a short screen.
import { startServer, stopServer, launch, close, phone, check, results } from './harness.mjs';
const cex = Array.from({ length: 4 }, (_, i) => ({ id: 'cex' + i, name: 'Exercise ' + i, muscle: 'chest', equip: 'barbell', tracking: 'weight_reps', category: 'strength', notes: '', images: [], _c: true }));
const routines = Array.from({ length: 12 }, (_, i) => ({ id: 'r' + i, name: 'Routine ' + i, desc: '', exercises: cex.map(c => c.id) }));
const seed = { cex, routines };
const SHOT = process.env.SHOT_DIR || '';
async function inspect(page, menuId) {
  return page.evaluate((menuId) => {
    const mo = document.getElementById(menuId), md = mo.querySelector('.md'), m = md.getBoundingClientRect();
    const rows = [...md.querySelectorAll('.rmenu-row')];
    const hits = [];
    for (const row of rows) {
      row.scrollIntoView({ block: 'nearest' });
      const b = row.getBoundingClientRect(), mm = md.getBoundingClientRect();
      const x = b.left + b.width / 2, y = b.top + b.height / 2;
      const inside = b.top >= mm.top - 0.5 && b.bottom <= mm.bottom + 0.5;
      const h = document.elementFromPoint(x, y);
      hits.push({ id: row.id || row.textContent.trim(), ok: inside && !!h && (h === row || row.contains(h)) });
    }
    md.scrollTop = 0;
    return { open: mo.classList.contains('open'), t: m.top, b: m.bottom, l: m.left, r: m.right, vw: innerWidth, vh: innerHeight, scroll: md.scrollHeight > md.clientHeight + 1, ov: getComputedStyle(md).overflowY, hits };
  }, menuId);
}
function judge(tag, r) {
  check(`${tag} opens`, r.open);
  check(`${tag} inside screen`, r.t >= 11.5 && r.b <= r.vh - 11.5 && r.l >= 0 && r.r <= r.vw, JSON.stringify({ t: r.t, b: r.b, vh: r.vh }));
  check(`${tag} every row visible and tappable`, r.hits.length > 0 && r.hits.every(h => h.ok), JSON.stringify(r.hits.filter(h => !h.ok)));
  if (r.scroll) check(`${tag} tall menu scrolls`, r.ov === 'auto' || r.ov === 'scroll', r.ov);
}
await startServer(); await launch();
try {
  for (const [w, hgt] of [[375, 812], [393, 852], [402, 874], [430, 932], [440, 956], [393, 520]]) {
    const { page, errors } = await phone({ width: w, height: hgt, seed });
    const T = `w${w}x${hgt}`;
    await page.evaluate(() => startRW('r0')); await page.waitForTimeout(600);
    // 1. his case: exercise card scrolled right under the workout header, then its 3-dot tapped
    for (const ei of [0, 1, 3]) {
      await page.evaluate((ei) => {
        const b = document.getElementById('exMore' + ei); let sc = b.parentElement; while (sc && !(sc.scrollHeight > sc.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(sc).overflowY))) sc = sc.parentElement;
        const hdr = document.querySelector('#page-active .aw-strip, #page-active header, #page-active .ph') ; const top = sc ? sc.getBoundingClientRect().top : 0;
        if (sc) sc.scrollTop += b.getBoundingClientRect().top - top - 8;
      }, ei);
      await page.waitForTimeout(150);
      await page.locator('#exMore' + ei).tap(); await page.waitForTimeout(550);
      if (SHOT && w === 393 && hgt === 852 && ei === 0) await page.screenshot({ path: `${SHOT}/ex-under-header-393.png` });
      judge(`${T} exercise ${ei} menu`, await inspect(page, 'actMenu'));
      // flags f1798139430 + f1798139470 (12/24): drops DOWN from the 3 dots when there is room, and sits on top of every card
      { const d = await page.evaluate((ei) => { const b = document.getElementById('exMore' + ei).getBoundingClientRect(), md = document.querySelector('#actMenu .md'), m = md.getBoundingClientRect();
          const room = innerHeight - b.bottom - 20; const bg = getComputedStyle(md).backgroundColor; const z = +getComputedStyle(document.getElementById('actMenu')).zIndex;
          return { below: m.top >= b.bottom - 1, fits: m.height <= room, opaque: !/rgba\(.*,\s*0(\.\d+)?\)$/.test(bg), z, open: document.querySelectorAll('.mo.pop.open').length }; }, ei);
        if (d.fits) check(`${T} exercise ${ei} menu drops below the 3 dots`, d.below, JSON.stringify(d));
        check(`${T} exercise ${ei} menu opaque, top layer, only one open`, d.opaque && d.z >= 300 && d.open === 1, JSON.stringify(d)); }
      await page.evaluate(() => cm('actMenu')); await page.waitForTimeout(350);
    }
    // 2. exercise card at the very bottom of the screen
    await page.evaluate(() => { const b = document.getElementById('exMore3'); b.scrollIntoView({ block: 'end' }); }); await page.waitForTimeout(150);
    await page.locator('#exMore3').tap(); await page.waitForTimeout(550);
    judge(`${T} exercise bottom menu`, await inspect(page, 'actMenu'));
    await page.evaluate(() => cm('actMenu')); await page.waitForTimeout(350);
    // 3. a 12-row list opened from a mid-screen control (has to scroll on short screens)
    await page.evaluate(() => document.getElementById('exMore1').scrollIntoView({ block: 'center' })); await page.waitForTimeout(150);
    await page.locator('#exMore1').dispatchEvent('pointerdown');
    await page.evaluate(() => openActMenu('Pick a routine', gR().map(r => ({ id: 'sug-' + r.id, label: r.name, icon: 'dumbbell', fn: () => {} }))));
    await page.waitForTimeout(550);
    if (SHOT && w === 393 && hgt === 520) await page.screenshot({ path: `${SHOT}/long-list-short-screen.png` });
    judge(`${T} long list menu`, await inspect(page, 'actMenu'));
    await page.evaluate(() => cm('actMenu')); await page.waitForTimeout(350);
    check(`${T} no page errors`, errors.length === 0, errors.join('|'));
    await page.context().close().catch(() => {});
    // 4. routine card 3-dot on the Routines page (fresh page, no workout running)
    const p2 = await phone({ width: w, height: hgt, seed });
    await p2.page.click('#nav-routines'); await p2.page.waitForTimeout(600);
    await p2.page.click('#routinesList .mgt[data-mgg]'); await p2.page.waitForTimeout(600);
    const btns = p2.page.locator('.rc-more:visible');
    const n = await btns.count();
    if (n) {
      for (const which of [0, n - 1]) {
        await btns.nth(which).scrollIntoViewIfNeeded(); await btns.nth(which).tap(); await p2.page.waitForTimeout(550);
        if (SHOT && w === 393 && hgt === 852 && which === n - 1) await p2.page.screenshot({ path: `${SHOT}/routine-last-393.png` });
        judge(`${T} routine menu #${which}`, await inspect(p2.page, 'rMenuModal'));
        await p2.page.evaluate(() => cm('rMenuModal')); await p2.page.waitForTimeout(350);
      }
    } else check(`${T} routine 3-dot found`, false);
    check(`${T} no page errors (routines)`, p2.errors.length === 0, p2.errors.join('|'));
    await p2.page.context().close().catch(() => {});
  }
} finally { await close(); await stopServer(); }
const f = results.filter(r => !r.ok); console.log(`${results.length - f.length} passed, ${f.length} failed`); f.forEach(x => console.log('FAIL', x.name, x.detail || '')); process.exit(f.length ? 1 : 0);
