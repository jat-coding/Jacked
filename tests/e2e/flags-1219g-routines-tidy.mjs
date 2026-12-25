// Flags 12/19 Routines tab: Add group text cut off (all tiles), My routines card to the screen edge, Routines title
// not its own black block, Edit group slim layout (title row Back+Save, name, 5 pictures + photos tile, Reset in ... menu,
// no duplicate My routines title, Trusted Programs only as the bottom row while editing).
// Run: PW=<playwright> node tests/e2e/flags-1219g-routines-tidy.mjs [outDir]
import { startServer, stopServer, launch, close, phone, check, results } from './harness.mjs';
import fs from 'fs';
const OUT = process.argv[2] || '/tmp/flags-1219g'; fs.mkdirSync(OUT, { recursive: true });
await startServer(); await launch();
for (const width of [375, 393, 402, 420, 440]) {
  const { page, ctx, errors } = await phone({ width, height: 844, seed: {} });
  await page.waitForFunction(() => dbLoaded && byId('Barbell_Squat').muscle, null, { timeout: 30000 });
  await page.evaluate(() => { const pick = g => allDB.map(e => byId(e.id)).filter(e => muscleGroup(e.muscle) === g).slice(0, 3).map(e => e.id);
    localStorage.setItem('jk_routines', JSON.stringify(['chest','shoulders','biceps','legs'].map(g => ({ id: 'r' + g, name: g + ' day', desc: '', exercises: pick(g) })))); });
  await page.evaluate(() => { sp('routines'); renderRoutines(); }); await page.waitForTimeout(300);
  // Flag 1: every tile's text inside the tile, nothing clipped
  const tiles = await page.evaluate(() => [...document.querySelectorAll('#routinesList .mgt')].map(t => { const r = t.getBoundingClientRect();
    return [...t.querySelectorAll('.gn,.gc')].map(x => { const q = x.getBoundingClientRect(); return { t: x.textContent, inX: q.right <= r.right - 8 && q.left >= r.left, inY: q.bottom <= r.bottom, clip: x.scrollWidth > x.clientWidth + 1 || x.scrollHeight > x.clientHeight + 1 }; }); }).flat());
  const bad = tiles.filter(x => !x.inX || !x.inY || x.clip);
  check(`${width}: all tile text fits (${tiles.length} lines)`, tiles.length >= 8 && !bad.length, JSON.stringify(bad));
  // Flag 2: My routines card inset like Trusted Programs
  const g = await page.evaluate(() => { const a = document.querySelector('#page-routines .mg-sec').getBoundingClientRect(); const b = document.getElementById('curatedWrap'); const sh = document.getElementById('curatedShow');
    const t = (b && b.offsetParent ? b : sh).getBoundingClientRect(); return { l: a.left, r: innerWidth - a.right, tl: t.left, tr: innerWidth - t.right }; });
  check(`${width}: My routines card inset same as Trusted`, g.l >= 12 && Math.abs(g.l - g.tl) < 1 && Math.abs(g.r - g.tr) < 1, JSON.stringify(g));
  await page.screenshot({ path: `${OUT}/rt-${width}.png` });
  // Flag 3: header full-width black block, scrolled
  await page.evaluate(() => { document.querySelector('#page-routines .mg-sec').scrollIntoView({ block: 'start' }); (document.scrollingElement || document.documentElement).scrollBy(0, 150); document.getElementById('jkRoot')?.scrollBy?.(0, 150); });
  await page.waitForTimeout(200);
  const h = await page.evaluate(() => { const ph = document.querySelector('#page-routines .ph').getBoundingClientRect(); return { l: ph.left, r: innerWidth - ph.right, bg: getComputedStyle(document.querySelector('#page-routines .ph')).backgroundColor }; });
  check(`${width}: title block spans the full width`, h.l <= 0.5 && h.r <= 0.5, JSON.stringify(h));
  await page.screenshot({ path: `${OUT}/rt-scrolled-${width}.png` });
  // Flag 4: Edit group slim
  await page.evaluate(() => { mgOpen('rt', 'chest'); mgEditOpen('rt', 'chest'); }); await page.waitForTimeout(250);
  const e = await page.evaluate(() => { const L = document.getElementById('routinesList'), pg = document.getElementById('page-routines');
    const vis = el => !!el && el.offsetParent !== null; const hd = L.querySelector('.mg-ed-hd'); const strip = L.querySelector('.mg-strip').getBoundingClientRect();
    const shown = [...L.querySelectorAll('.mg-strip .mg-pic')].filter(p => { const r = p.getBoundingClientRect(); return r.left >= strip.left - 1 && r.right <= strip.right + 1; }).length;
    const sh = document.getElementById('curatedShow'), mg = pg.querySelector('.mg-sec');
    return { back: !!hd.querySelector('.mg-back'), save: /Save/.test(hd.innerText), name: !!L.querySelector('.mg-name'), shown, photo: vis(L.querySelector('.mg-photo')),
      resetHidden: !document.getElementById('actMenu').classList.contains('open'), bigBtns: L.querySelectorAll('.btn.wf').length, myHdr: vis(mg.querySelector('.blk-head')), trTop: vis(document.getElementById('curatedWrap')),
      trBottom: vis(sh) && sh.getBoundingClientRect().top > mg.getBoundingClientRect().bottom - 1, first: L.querySelector('.mg-strip .mg-pic').classList.contains('on') }; });
  check(`${width}: edit group slim layout`, e.back && e.save && e.name && e.shown === 5 && e.photo && e.resetHidden && e.bigBtns === 0 && !e.myHdr && !e.trTop && e.trBottom && e.first, JSON.stringify(e));
  await page.screenshot({ path: `${OUT}/edit-${width}.png` });
  await page.evaluate(() => document.querySelector('#routinesList .mg-more').click()); await page.waitForTimeout(100);
  const menu = await page.evaluate(() => document.getElementById('actMenu').classList.contains('open') && document.getElementById('actMenu-mgdrop').textContent.trim());   // shared popover (flag f1798182720)
  await page.evaluate(() => cm('actMenu')); await page.waitForTimeout(100);
  check(`${width}: ... menu shows Reset name and picture`, menu === 'Reset name and picture', String(menu));
  await page.screenshot({ path: `${OUT}/edit-menu-${width}.png` });
  await page.evaluate(() => mgBack('rt')); await page.waitForTimeout(150);
  // Flag 12/19 (one title): the card has no heading of its own; the page title reads My Routines.
  const after = await page.evaluate(() => ({ ed: document.getElementById('page-routines').classList.contains('rt-editing'), hdr: !!document.querySelector('#page-routines .mg-sec>.blk-head'), pt: document.querySelector('#page-routines .ph .pt').textContent }));
  check(`${width}: leaving edit keeps one title`, !after.ed && !after.hdr && after.pt === 'My Routines', JSON.stringify(after));
  // Start Workout sheet edit uses the same slim editor
  await page.evaluate(() => { openQS(); mgOpen('qs', 'chest'); mgEditOpen('qs', 'chest'); }); await page.waitForTimeout(250);
  const q = await page.evaluate(() => ({ hd: !!document.querySelector('#qsRoutines .mg-ed-hd'), n: document.querySelectorAll('#qsRoutines .btn.wf').length }));
  check(`${width}: Start Workout edit is slim too`, q.hd && q.n === 0, JSON.stringify(q));
  await page.screenshot({ path: `${OUT}/qs-edit-${width}.png` });
  check(`${width}: no page errors`, errors.length === 0, errors.join(' | '));
  await ctx.close();
}
await close(); stopServer();
const badR = results.filter(r => !r.ok);
console.log(badR.length ? 'FAILED ' + badR.length : 'ALL PASSED ' + results.length);
process.exit(badR.length ? 1 : 0);
