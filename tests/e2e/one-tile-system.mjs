// Mr. Roni 12/20: "build one form that fits anything inside it, apply it to all pages and tabs, no discrepancies."
// Two surfaces only: .card (every block) and .tile (every box inside a card or sheet). For every tab (top and bottom)
// and the main sheets at 5 iPhone widths this test:
//  1. checks every .card and every .tile computes to the ONE look (fill, corner, the always-on 1px inset --tile-edge
//     (Mr. Roni 12/20 5:06 PM: tile outlines must show on the lighter card), no other shadow, no gradient, no border),
//     and reads the rendered edge pixel just inside each side: it must be the edge color, at rest
//  2. reads the RENDERED pixels just inside each tile's four sides and four corners and each card's sides: all must be
//     the token fill (no lighter rim, no darker band, no gradient),
//  3. finds any gray box inside a card that is NOT a .tile (a box the system missed).
// Fails if anything differs. Run: PW=<playwright> node tests/e2e/one-tile-system.mjs [outDir]
import { startServer, stopServer, launch, close, phone, check, results } from './harness.mjs';
const OUT = process.argv[2] || '/tmp';
const SIZES = [['375', 375, 667], ['393', 393, 852], ['402', 402, 874], ['430', 430, 932], ['440', 440, 956]];
const TABS = ['home', 'routines', 'exercises', 'metrics', 'leaderboard'];
const SHEETS = [['profile', 'openProf()'], ['versions', 'openVN()'], ['plate', 'openPlate()']];
const CARD = { bg: 'rgb(22, 22, 28)', r: '20px' }, TILE = { bg: 'rgb(30, 30, 38)', r: '14px' };
const EDGE = 'rgb(54, 54, 66)', EDGE_SHADOW = 'rgb(54, 54, 66) 0px 0px 0px 1px inset';
const probe = async (page, b64, CARD, TILE) => page.evaluate(async ([b64, CARD, TILE, EDGE, EDGE_SHADOW]) => {
  const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
  const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height;
  const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0); const k = img.width / innerWidth;
  const px = (x, y) => [...g.getImageData(Math.round(x * k), Math.round(y * k), 1, 1).data].slice(0, 3);
  const near = (a, want) => { const w = want.match(/\d+/g).map(Number); return a.every((v, i) => Math.abs(v - w[i]) <= 2); };
  const vis = e => { const r = e.getBoundingClientRect(); return e.getClientRects().length && r.width > 20 && r.height > 20 && r.top >= 0 && r.bottom <= innerHeight - 90 && getComputedStyle(e).visibility !== 'hidden'; };
  const bad = []; let nT = 0, nC = 0;
  const one = (e, want, kind, corners) => {
    const cs = getComputedStyle(e), r = e.getBoundingClientRect(), name = kind + ':' + (e.id || String(e.className).split(' ').slice(0, 2).join('.'));
    const css = [cs.backgroundColor === want.bg, cs.backgroundImage === 'none', parseFloat(cs.borderTopWidth) === 0 && parseFloat(cs.borderLeftWidth) === 0, cs.borderTopLeftRadius === want.r, cs.boxShadow === EDGE_SHADOW];
    if (css.includes(false)) bad.push({ name, why: 'css', bg: cs.backgroundColor, img: cs.backgroundImage.slice(0, 40), b: cs.borderTopWidth, r: cs.borderTopLeftRadius, sh: cs.boxShadow.slice(0, 40) });
    if (!vis(e)) return;
    const rad = parseFloat(want.r), i = 1.5, mx = r.left + r.width / 2, my = r.top + r.height / 2, c = rad * 0.32 + 1;
    const pts = { top: [mx, r.top + i], bottom: [mx, r.bottom - i - 1], left: [r.left + i, my], right: [r.right - i - 1, my] };
    if (corners) Object.assign(pts, { tl: [r.left + c, r.top + c], tr: [r.right - c - 1, r.top + c], bl: [r.left + c, r.bottom - c - 1], br: [r.right - c - 1, r.bottom - c - 1] });
    for (const [k2, [x, y]] of Object.entries({ etop: [mx, r.top + 0.3], eleft: [r.left + 0.3, my] })) { if (document.elementFromPoint(x, y) !== e) continue;
      // the 1px edge is one CSS px = k device px; after a fractional scroll it can start between device pixels, so read each device row/column inside it
      const ds = [...Array(Math.max(1, Math.round(k))).keys()].map(j => (j + 0.5) / k); const ps = ds.map(d => k2 === 'etop' ? px(x, y - 0.3 + d) : px(x - 0.3 + d, y));
      if (!ps.some(p => near(p, EDGE))) bad.push({ name, why: 'no edge ' + k2, got: ps.map(p => p.join(',')).join(' | '), want: EDGE }); }
    // a point covered by the tile's own content (text/icon/child box) is not an edge sample
    for (const [k2, [x, y]] of Object.entries(pts)) { const hit = document.elementFromPoint(x, y); if (hit !== e) continue;
      if ([...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim() && (() => { const rg = document.createRange(); rg.selectNodeContents(n); return [...rg.getClientRects()].some(q => x >= q.left - 1 && x <= q.right + 1 && y >= q.top - 1 && y <= q.bottom + 1); })())) continue; // own text glyph, not an edge
      if ([...e.querySelectorAll('button,.btn')].some(b => { const q = b.getBoundingClientRect(); return x >= q.left - 24 && x <= q.right + 24 && y >= q.top - 24 && y <= q.bottom + 24; })) continue; // a button's own glow, not a tile edge
      const p = px(x, y); if (!near(p, want.bg)) bad.push({ name, why: 'pixel ' + k2, got: p.join(','), want: want.bg }); }
  };
  const root = document.querySelector('.open[id$=Modal]') || document.querySelector('.page.active');
  for (const e of root.querySelectorAll('.card')) { nC++; one(e, CARD, 'card', false); }
  for (const e of root.querySelectorAll('.tile')) { if (e.closest('.gilded')) continue; nT++; one(e, TILE, 'tile', true); }
  // gray boxes the system missed (inside a card or sheet, not a .tile, not a control or picture)
  const isGray = c => { const m = c.match(/rgba?\(([\d.]+), ([\d.]+), ([\d.]+)(?:, ([\d.]+))?\)/); if (!m) return false; const [R, G, B, A] = [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : +m[4]];
    return A >= .05 && Math.max(R, G, B) - Math.min(R, G, B) <= 24 && Math.max(R, G, B) >= 14 && Math.max(R, G, B) <= 90; };
  for (const e of root.querySelectorAll('.card *, .md *')) {
    if (e.matches('.tile,.card,.md,.mo,button,input,select,textarea,label,img,svg,canvas,.btn,.chip,a,[role=switch],[role=button]') || e.closest('button,.btn,.chip,.gilded')) continue;
    const r = e.getBoundingClientRect(); if (r.width < 24 || r.height < 18 || !e.getClientRects().length) continue;
    if (r.width <= 60 && Math.abs(r.width - r.height) < 4) continue; // square picture/icon well
    if (/thumb|prog|bar\b|track|avatar|av-|photo|img|tog|switch|knob|spark|chart|skel|hm|cal|badge/i.test(String(e.className))) continue;
    const cs = getComputedStyle(e); if (isGray(cs.backgroundColor) && cs.backgroundColor !== TILE.bg && cs.backgroundColor !== CARD.bg) bad.push({ name: 'stray:' + (e.id || String(e.className).slice(0, 30) || e.tagName), why: 'gray box not a tile', bg: cs.backgroundColor });
  }
  return { nT, nC, bad };
}, [b64, CARD, TILE, EDGE, EDGE_SHADOW]);
await startServer(); await launch();
let total = 0;
try {
  for (const [tag, w, h] of SIZES) {
    const { page, ctx, errors } = await phone({ width: w, height: h });
    await page.evaluate(() => {
      const day = n => new Date(Date.now() - n * 864e5).toISOString();
      const hist = []; for (let i = 0; i < 12; i++) hist.push({ id: 'w' + i, name: 'Push day', date: day(i * 2), totalVolume: 22000, sets: 20, duration: '55:00', exercises: [{ id: 'bench', name: 'Bench Press', sets: [{ w: 100 + i, r: 8, done: true }] }] });
      localStorage.setItem('jk_hist', JSON.stringify(hist));
    });
    await page.reload(); await page.waitForTimeout(1200);
    const run = async name => { await page.waitForTimeout(400); const buf = await page.screenshot({ path: `${OUT}/${name}-${tag}.png` });
      const d = await probe(page, buf.toString('base64'), CARD, TILE); total += d.nT;
      check(`${tag} ${name}: ${d.nC} cards + ${d.nT} tiles one look, edge always on`, d.bad.length === 0 && d.nT + d.nC > 0, JSON.stringify(d.bad.slice(0, 4))); };
    for (const t of TABS) { await page.evaluate(id => { document.querySelectorAll('.open[id$=Modal]').forEach(m => cm(m.id)); sp(id); scrollTo(0, 0); }, t);
      await run(t); await page.evaluate(() => scrollTo(0, 1e6)); await run(t + '-bottom'); }
    for (const [name, js] of SHEETS) { await page.evaluate(() => { document.querySelectorAll('.open[id$=Modal]').forEach(m => cm(m.id)); sp('home'); scrollTo(0, 0); });
      try { await page.evaluate(js); } catch (e) { check(`${tag} sheet ${name} opens`, false, String(e).slice(0, 80)); continue; }
      await run('sheet-' + name); }
    check(`${tag}: no page errors`, errors.length === 0, errors.slice(0, 2).join(' | '));
    await ctx.close();
  }
} finally { await close(); stopServer(); }
const fails = results.filter(r => !r.ok); console.log(`${results.length - fails.length}/${results.length} passed, ${total} tile samples`);
process.exit(fails.length ? 1 : 0);
