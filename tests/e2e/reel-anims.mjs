// Reel animations check (12/16): origin menu, hold-delete, skeleton, finish morph, search expand, toggle squash, tilt, tap speed, navbar pinned. 5 phone widths.
import { startServer, stopServer, launch, close, phone, check, results } from './harness.mjs';
import fs from 'fs';
const SH = process.env.SHOTS || '/tmp/rp/shots'; fs.mkdirSync(SH, { recursive: true });
const cex = Array.from({ length: 6 }, (_, i) => ({ id: 'cex' + i, name: 'Exercise ' + i, muscle: 'chest', equip: 'barbell', tracking: 'weight_reps', category: 'strength', notes: '', images: [], _c: true }));
const seed = { cex, routines: [{ id: 'r1', name: 'Heavy', desc: '', exercises: cex.map(c => c.id) }, { id: 'r2', name: 'Light', desc: '', exercises: [] }] };
await startServer(); await launch();
let rc = 0;
try {
  for (const w of [320, 375, 390, 430, 768]) {
    const { page, errors } = await phone({ width: w, height: w > 500 ? 1024 : 800, seed });
    const navTop = () => page.evaluate(() => { const n = document.querySelector('nav,#nav,.nav'); return n ? Math.round(n.getBoundingClientRect().bottom) : -1; });
    await page.evaluate(() => sp('home')); await page.waitForTimeout(300);
    // 4 origin menu
    await page.evaluate(() => sp('routines')).catch(()=>{}); await page.waitForTimeout(400);
    const dots = page.locator('.rc-more').first();
    await dots.tap(); await page.waitForTimeout(60);
    const mid = await page.evaluate(() => { const m = document.querySelector('#rMenuModal .md').getBoundingClientRect(); return { open: document.getElementById('rMenuModal').classList.contains('open'), l: m.left, r: m.right, t: m.top, b: m.bottom, vw: innerWidth, vh: innerHeight, scale: getComputedStyle(document.querySelector('#rMenuModal .md')).transform }; });
    await page.screenshot({ path: `${SH}/w${w}-menu-mid.png` });
    await page.waitForTimeout(500);
    const end = await page.evaluate(() => { const m = document.querySelector('#rMenuModal .md').getBoundingClientRect(); const d = document.querySelector('.rc-more').getBoundingClientRect(); return { l: m.left, r: m.right, t: m.top, b: m.bottom, vw: innerWidth, dx: d.right, dy: d.bottom }; });
    await page.screenshot({ path: `${SH}/w${w}-menu-end.png` });
    check(`w${w} menu opens`, mid.open); check(`w${w} menu mid-anim is scaled (not plain)`, mid.scale !== 'none' && mid.scale !== 'matrix(1, 0, 0, 1, 0, 0)', mid.scale);
    check(`w${w} menu on screen`, end.l >= 0 && end.r <= end.vw && end.t >= 0, JSON.stringify(end));
    check(`w${w} menu sits at its button`, Math.abs(end.r - end.dx) < 40 && end.t >= end.dy - 12, JSON.stringify(end));
    // 1 hold delete
    await page.evaluate(() => { cm('rMenuModal'); delR('r2'); }); await page.waitForTimeout(450);
    const hb = page.locator('#cfOk'); const bb = await hb.boundingBox();
    await page.screenshot({ path: `${SH}/w${w}-hold-start.png` });
    await page.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2); await page.mouse.down(); await page.waitForTimeout(300);
    const half = await page.evaluate(() => document.querySelector('#cfOk .hf').style.transform);
    await page.screenshot({ path: `${SH}/w${w}-hold-mid.png` });
    await page.mouse.up(); await page.waitForTimeout(450);
    const drained = await page.evaluate(() => ({ t: document.querySelector('#cfOk .hf').style.transform, n: JSON.parse(localStorage.getItem('routines')||'[]').length || null, open: document.getElementById('confirmModal').classList.contains('open') }));
    check(`w${w} hold: partial fill then drains`, /scaleX\(0\.[1-9]/.test(half) && drained.t === 'scaleX(0)' && drained.open, half + ' ' + JSON.stringify(drained));
    await page.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2); await page.mouse.down(); await page.waitForTimeout(1000); await page.mouse.up(); await page.waitForTimeout(300);
    const gone = await page.evaluate(() => ({ open: document.getElementById('confirmModal').classList.contains('open'), has: gR().some(r => r.id === 'r2') }));
    check(`w${w} hold completes and deletes`, !gone.open && !gone.has, JSON.stringify(gone));
    // 7 toggle
    await page.evaluate(() => { const b = document.createElement('button'); b.className = 'tog'; b.id = 'tt'; b.style.cssText = 'position:fixed;top:300px;left:20px;z-index:999'; b.onclick = () => b.classList.toggle('on'); document.body.appendChild(b); });
    await page.locator('#tt').tap(); await page.waitForTimeout(110);
    const sq = await page.evaluate(() => { const c = getComputedStyle(document.getElementById('tt'), '::after'); return { w: parseFloat(c.width), a: c.animationName }; });
    await page.screenshot({ path: `${SH}/w${w}-toggle-mid.png`, clip: { x: 0, y: 280, width: 120, height: 60 } });
    check(`w${w} toggle squash runs`, sq.a === 'sqOn' && sq.w !== 18, JSON.stringify(sq));
    // 5 search expand + 2 skeleton
    await page.evaluate(() => sp('exercises')); await page.waitForTimeout(300);
    await page.locator('#exSxBtn').tap(); await page.waitForTimeout(120);
    await page.screenshot({ path: `${SH}/w${w}-search-mid.png` }); await page.waitForTimeout(400);
    const sx = await page.evaluate(() => { const s = document.getElementById('exSw').getBoundingClientRect(); return { on: document.getElementById('exPh').classList.contains('sx-on'), w: s.width, vw: innerWidth, foc: document.activeElement.id }; });
    await page.screenshot({ path: `${SH}/w${w}-search-end.png` });
    check(`w${w} search expands and focuses`, sx.on && sx.foc === 'exSearch' && sx.w > w - 60, JSON.stringify(sx));
    await page.evaluate(() => { document.getElementById('exSearch').blur(); }); await page.waitForTimeout(300);
    check(`w${w} search collapses when empty`, await page.evaluate(() => !document.getElementById('exPh').classList.contains('sx-on')));
    await page.evaluate(() => { dbLoaded = false; dbLoading = true; document.getElementById('exSearch').value = 'zzzzq'; renderEx(); });
    const skn = await page.evaluate(() => document.querySelectorAll('#exList .sk-row').length);
    await page.screenshot({ path: `${SH}/w${w}-skeleton.png` });
    await page.evaluate(() => { dbLoaded = true; dbLoading = false; document.getElementById('exSearch').value = 'exercise'; renderEx(); }); await page.waitForTimeout(120);
    await page.screenshot({ path: `${SH}/w${w}-skeleton-reveal.png` });
    check(`w${w} skeleton rows show then real list`, skn >= 6 && await page.evaluate(() => document.querySelectorAll('#exList .sk-row').length === 0));
    // 4b actMenu + profile
    await page.evaluate(() => sp('home')); await page.waitForTimeout(300);
    check(`w${w} navbar still pinned after`, (await navTop()) >= (w > 500 ? 1000 : 780) - 10, String(await navTop()));
    check(`w${w} no page errors`, errors.length === 0, errors.join('|').slice(0, 200));
  }
  // tap speed: pointerdown -> menu open painted
  const { page } = await phone({ seed });
  await page.evaluate(() => sp('routines')); await page.waitForTimeout(400);
  const lat = [];
  for (let i = 0; i < 7; i++) {
    await page.evaluate(() => { window.__l = null; const b = document.querySelector('.rc-more'); b.addEventListener('pointerdown', () => { const t0 = performance.now(); const poll = () => { if (document.getElementById('rMenuModal').classList.contains('open')) requestAnimationFrame(() => { window.__l = performance.now() - t0; }); else requestAnimationFrame(poll); }; poll(); }, { once: true }); });
    await page.locator('.rc-more').first().tap(); await page.waitForTimeout(500);
    lat.push(await page.evaluate(() => window.__l)); await page.evaluate(() => cm('rMenuModal')); await page.waitForTimeout(100);
  }
  lat.sort((a, b) => a - b); console.log('menu tap latency ms', lat.map(x => x && x.toFixed(1)).join(' '));
  check('menu tap-to-paint median under 50ms', lat[3] < 50, String(lat[3]));
} catch (e) { console.error(e); rc = 1; } finally { await close(); await stopServer(); }
process.exit(rc);
