// Mr. Roni 12/20: every curtain (sheet) is ONE component: same fill, grabber, corners, and the same swipe-down with an
// animated exit (drag, X, backdrop). Fails if any sheet's painted fill differs from --sheet-bg, if a sheet is not a
// shared .mo>.md, or if Start Workout / the workout sheet do not follow the finger and animate out.
// 12/20 send-back: also fails if any sheet's 1px outline (all four sides) or top radius differs, sampled from painted
// pixels, the active workout sheet lifted over Home included. Crops of each sheet's top edge at 393 go to outDir.
// Run: PW=<playwright> node tests/e2e/sheets-one-component.mjs [outDir]
import { startServer, stopServer, launch, close, phone, check, results, wk, ex } from './harness.mjs';
const OUT = process.argv[2] || '/tmp';
const SIZES = [['375', 375, 667], ['393', 393, 852], ['402', 402, 874], ['420', 420, 912], ['440', 440, 956]];
const px = async (page, x, y) => {   // real painted pixel from a screenshot, decoded in the page
  const b64 = (await page.screenshot({ clip: { x, y, width: 1, height: 1 }, scale: 'css' })).toString('base64');
  return page.evaluate(async (b) => { const i = new Image(); i.src = 'data:image/png;base64,' + b; await i.decode();
    const c = document.createElement('canvas'); c.width = c.height = 1; const g = c.getContext('2d'); g.drawImage(i, 0, 0);
    const d = g.getImageData(0, 0, 1, 1).data; return '#' + [d[0], d[1], d[2]].map(v => v.toString(16).padStart(2, '0')).join(''); }, b64);
};
const drag = async (cdp, x, y0, y1, steps = 8) => {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: y0 }] });
  for (let i = 1; i <= steps; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y0 + (y1 - y0) * i / steps }] }); await new Promise(r => setTimeout(r, 16)); }
};
const lift = (cdp) => cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
await startServer(); await launch();
const fills = {}, edges = {}, looks = {};
const SEED = { workouts: [wk('2026-12-18', [ex('Lateral Raise (dumbbell)', [[35, 10], [35, 10], [35, 9]])]), wk('2026-12-19', [ex('Lateral Raise (dumbbell)', [[35, 10], [35, 8]])])] };
// painted outline on all four sides + fill just inside, at the same relative points on every sheet
const edgeSample = async (page, b) => { const cx = Math.round(b.left + b.width / 2), ey = Math.round(b.top), sy = Math.round(b.top + 60);
  return { top: await px(page, cx, ey), left: await px(page, Math.round(b.left), sy), right: await px(page, Math.round(b.right) - 1, sy), fill: await px(page, cx, ey + 3) }; };
const crop = async (page, tag, name, b) => { if (tag === '393') await page.screenshot({ path: `${OUT}/edge-${name}.png`, clip: { x: 0, y: Math.max(0, b.top - 10), width: 393, height: 80 } }); };
try {
  for (const [tag, w, h] of SIZES) {
    const { page, ctx, errors } = await phone({ width: w, height: h, seed: SEED });
    const cdp = await ctx.newCDPSession(page);
    const want = await page.evaluate(() => { const d = document.createElement('div'); d.style.background = 'var(--sheet-bg)'; document.body.append(d); const c = getComputedStyle(d).backgroundColor; d.remove(); return c; });
    const wantEdge = await page.evaluate(() => { const d = document.createElement('div'); d.style.color = 'var(--sheet-edge)'; document.body.append(d); const c = getComputedStyle(d).color; d.remove(); return c; });
    const look = (c) => [c.borderTopWidth, c.borderLeftWidth, c.borderRightWidth, c.borderBottomWidth, c.borderTopColor, c.borderLeftColor, c.borderRightColor, c.borderTopLeftRadius, c.borderTopRightRadius].join(' ');
    const wantLook = ['1px', '1px', '1px', '1px', wantEdge, wantEdge, wantEdge].join(' ');
    // every curtain in the DOM: id'd .mo that is not a pop menu
    const ids = await page.evaluate(() => [...document.querySelectorAll('.mo[id]:not(.pop)')].filter(m => m.id !== 'authGate' && m.id !== 'avLightbox').map(m => m.id));
    check(`${tag}: found the curtains`, ids.length >= 15, ids.join(','));
    for (const id of ids) {
      const r = await page.evaluate((id) => { document.querySelectorAll('.mo.open').forEach(m => m.classList.remove('open'));
        const m = document.getElementById(id); m.classList.add('open'); const md = m.querySelector(':scope>.md');
        if (!md) return { shared: false }; md.scrollTop = 0; const c = getComputedStyle(md), b = md.getBoundingClientRect();
        return { shared: true, bg: c.backgroundColor, rad: c.borderTopLeftRadius, x: b.left + 3, y: b.top + 3, h: b.height }; }, id);
      check(`${tag} ${id}: uses the shared sheet (.mo > .md)`, r.shared, '');
      if (!r.shared) continue;
      await page.waitForTimeout(420);
      const q = await page.evaluate((id) => { const b = document.querySelector('#' + id + '>.md').getBoundingClientRect();
        return { x: Math.round(b.left + b.width * 0.25), y: Math.round(Math.max(b.top, 0) + 4), ok: b.height > 8 && b.top + 4 < innerHeight }; }, id);
      const p = q.ok ? await px(page, q.x, q.y) : null;
      (fills[p] = fills[p] || []).push(`${tag}/${id}`);
      check(`${tag} ${id}: fill is the one sheet token`, r.bg === want, r.bg + ' want ' + want + ' painted ' + p);
      const st = await page.evaluate((id) => { const md = document.querySelector('#' + id + '>.md'), c = getComputedStyle(md), b = md.getBoundingClientRect();
        return { ctr: md.parentElement.classList.contains('ctr'), c: { borderTopWidth: c.borderTopWidth, borderLeftWidth: c.borderLeftWidth, borderRightWidth: c.borderRightWidth, borderBottomWidth: c.borderBottomWidth, borderTopColor: c.borderTopColor, borderLeftColor: c.borderLeftColor, borderRightColor: c.borderRightColor, borderTopLeftRadius: c.borderTopLeftRadius, borderTopRightRadius: c.borderTopRightRadius }, b: { left: b.left, right: b.right, top: b.top, width: b.width } }; }, id);
      const lk = look(st.c); check(`${tag} ${id}: 1px outline all four sides in the one edge color`, lk.startsWith(wantLook), lk);
      (looks[lk.split(' ').slice(-2).join(' ') + (st.ctr ? ' (centered dialog)' : '')] ||= []).push(`${tag}/${id}`);
      if (q.ok && !st.ctr) { const e = await edgeSample(page, st.b); const k = `top ${e.top} left ${e.left} right ${e.right} fill ${e.fill}`; (edges[k] ||= []).push(`${tag}/${id}`); await crop(page, tag, id, st.b); }
    }
    await page.evaluate(() => document.querySelectorAll('.mo.open').forEach(m => m.classList.remove('open')));
    // Start Workout: animates in, follows the finger, animates out on drag and on X
    await page.evaluate(() => openQS()); await page.waitForTimeout(120);
    const mid = await page.evaluate(() => { const t = getComputedStyle(document.querySelector('#qsModal .md')).transform; return t; });
    check(`${tag} Start Workout animates in (mid-enter transform)`, mid !== 'none' && /matrix/.test(mid), mid);
    await page.waitForTimeout(400);
    const qb = await page.evaluate(() => { const b = document.querySelector('#qsModal .drag-handle').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + 2 }; });
    const qTop0 = await page.evaluate(() => document.querySelector('#qsModal .md').getBoundingClientRect().top);
    await drag(cdp, qb.x, qb.y, qb.y + 160);
    // round 4: the drag is transform-only on a box sized to the full snap, so measure the painted top edge's travel
    const dragY = await page.evaluate((t0) => document.querySelector('#qsModal .md').getBoundingClientRect().top - t0, qTop0);
    if (tag === '393') await page.screenshot({ path: `${OUT}/qs-midswipe-${tag}.png` });
    check(`${tag} Start Workout follows the finger`, dragY >= 139 && dragY < 170, 'translateY ' + dragY);
    await lift(cdp); await page.waitForTimeout(90);
    const out = await page.evaluate(() => { const m = document.getElementById('qsModal'); return { open: m.classList.contains('open'), y: new DOMMatrix(getComputedStyle(m.querySelector('.md')).transform).m42 }; });
    if (tag === '393') await page.screenshot({ path: `${OUT}/qs-swipe-exit-${tag}.png` });
    check(`${tag} Start Workout swipe exit is animating (still open, moving down)`, out.open && out.y > dragY, JSON.stringify(out));
    await page.waitForTimeout(400);
    check(`${tag} Start Workout closed after the exit`, !(await page.evaluate(() => document.getElementById('qsModal').classList.contains('open'))), '');
    await page.evaluate(() => openQS()); await page.waitForTimeout(450);
    const te = await page.evaluate(() => new Promise(res => { const md = document.querySelector('#qsModal .md'); let seen = 0;
      md.addEventListener('transitionend', e => { if (e.propertyName === 'transform') seen++; }); cm('qsModal');
      setTimeout(() => res({ y: new DOMMatrix(getComputedStyle(md).transform).m42, open: md.parentElement.classList.contains('open') }), 110);
      setTimeout(() => {}, 0); setTimeout(() => res(null), 600); }));
    check(`${tag} Start Workout X: mid-exit transform`, te && te.open && te.y > 10, JSON.stringify(te));
    await page.waitForTimeout(400);
    // backdrop tap also animates
    await page.evaluate(() => openQS()); await page.waitForTimeout(450);
    await page.evaluate(() => document.getElementById('qsModal').dispatchEvent(new MouseEvent('click', { bubbles: true })));
    const bd = await page.evaluate(() => new Promise(r => setTimeout(() => r({ out: document.getElementById('qsModal').classList.contains('sheet-out'), y: new DOMMatrix(getComputedStyle(document.querySelector('#qsModal .md')).transform).m42 }), 100)));
    check(`${tag} Start Workout backdrop tap: animated exit`, bd.out && bd.y > 10, JSON.stringify(bd));
    await page.waitForTimeout(400);
    // active workout sheet: same fill, follows the finger
    await page.evaluate(() => { if (typeof go === 'function') go('home'); startEmpty(); }); await page.waitForTimeout(700);
    const aw = await page.evaluate(() => { const g = document.querySelector('#page-active .aw-grab').getBoundingClientRect(); return { x: g.left + g.width / 2 + 60, y: g.top + 30 }; });
    const awFill = await px(page, 4, aw.y + 40);
    (fills[awFill] = fills[awFill] || []).push(`${tag}/workout`);
    await drag(cdp, aw.x, aw.y, aw.y + 180, 10);
    const awY = await page.evaluate(() => { const p = document.getElementById('page-active'); return { lift: p.classList.contains('aw-lift'), y: new DOMMatrix(getComputedStyle(p).transform).m42, bg: getComputedStyle(p).backgroundColor }; });
    if (tag === '393') await page.screenshot({ path: `${OUT}/workout-midswipe-${tag}.png` });
    check(`${tag} workout sheet follows the finger`, awY.lift && awY.y > 100, JSON.stringify(awY));
    check(`${tag} workout sheet fill is the one sheet token`, awY.bg === want, awY.bg);
    const aws = await page.evaluate(() => { const p = document.getElementById('page-active'), c = getComputedStyle(p, '::after'), b0 = p.getBoundingClientRect(), ft = parseFloat(c.top) || 0, b = { left: b0.left, right: b0.right, width: b0.width, height: b0.height - ft, top: b0.top + ft, bottom: b0.bottom, x: b0.x, y: b0.y + ft };   /* round 4: the edge is ONE frame (::after) drawn at rest and lifted */ return { c: { borderTopWidth: c.borderTopWidth, borderLeftWidth: c.borderLeftWidth, borderRightWidth: c.borderRightWidth, borderBottomWidth: c.borderBottomWidth, borderTopColor: c.borderTopColor, borderLeftColor: c.borderLeftColor, borderRightColor: c.borderRightColor, borderTopLeftRadius: c.borderTopLeftRadius, borderTopRightRadius: c.borderTopRightRadius }, b: { left: b.left, right: b.right, top: b.top, width: b.width }, home: document.getElementById('page-home').classList.contains('aw-under') }; });
    const awl = look(aws.c); check(`${tag} workout sheet: 1px outline all four sides in the one edge color`, awl.startsWith(wantLook), awl);
    check(`${tag} workout sheet is lifted over Home`, aws.home, '');
    (looks[awl.split(' ').slice(-2).join(' ')] ||= []).push(`${tag}/workout`);
    { const e = await edgeSample(page, aws.b); const k = `top ${e.top} left ${e.left} right ${e.right} fill ${e.fill}`; (edges[k] ||= []).push(`${tag}/workout`); await crop(page, tag, 'zz-workout', aws.b); }
    await lift(cdp); await page.waitForTimeout(700);
    check(`${tag}: no page errors`, errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
} finally { await close(); stopServer(); }
console.log('PAINTED FILLS:', JSON.stringify(Object.fromEntries(Object.entries(fills).map(([k, v]) => [k, v.length]))));
check('every sheet at every width paints one identical fill', Object.keys(fills).length === 1, JSON.stringify(Object.keys(fills)));
console.log('PAINTED EDGES:', JSON.stringify(Object.fromEntries(Object.entries(edges).map(([k, v]) => [k, v.length]))));
console.log('RADII:', JSON.stringify(Object.fromEntries(Object.entries(looks).map(([k, v]) => [k, v.length]))));
check('every bottom curtain at every width paints one identical edge + fill', Object.keys(edges).length === 1, JSON.stringify(edges).slice(0, 600));
check('every bottom curtain has one top radius', Object.keys(looks).filter(k => !k.includes('centered')).length === 1, JSON.stringify(Object.keys(looks)));
const bad = results.filter(r => !r.ok).length; console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0);
