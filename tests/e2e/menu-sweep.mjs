// Menu sweep (12/16): exercise card 3-dot menu is a #4 popover at 5 widths, rows work, navbar pinned.
import { startServer, stopServer, launch, close, phone, check, results } from './harness.mjs';
const cex = Array.from({ length: 3 }, (_, i) => ({ id: 'cex' + i, name: 'Exercise ' + i, muscle: 'chest', equip: 'barbell', tracking: 'weight_reps', category: 'strength', notes: '', images: [], _c: true }));
const seed = { cex, routines: [{ id: 'r1', name: 'Heavy', desc: '', exercises: cex.map(c => c.id) }] };
await startServer(); await launch();
try {
  for (const w of [320, 375, 390, 430, 768]) {
    const { page, errors } = await phone({ width: w, height: w > 500 ? 1024 : 800, seed });
    await page.evaluate(() => { startRW('r1'); }); await page.waitForTimeout(500);
    const btn = page.locator('#exMore1'); await btn.scrollIntoViewIfNeeded(); await btn.tap(); await page.waitForTimeout(60);
    const mid = await page.evaluate(() => getComputedStyle(document.querySelector('#actMenu .md')).transform);
    await page.waitForTimeout(500);
    const r = await page.evaluate(() => { const m = document.querySelector('#actMenu .md').getBoundingClientRect(); const d = document.getElementById('exMore1').getBoundingClientRect(); return { open: document.getElementById('actMenu').classList.contains('open'), l: m.left, r: m.right, t: m.top, b: m.bottom, vw: innerWidth, vh: innerHeight, dx: d.right, rows: [...document.querySelectorAll('#actMenuRows button')].map(x => x.id) }; });
    check(`w${w} exercise menu opens`, r.open);
    check(`w${w} springs (scaled mid-anim)`, mid !== 'none' && mid !== 'matrix(1, 0, 0, 1, 0, 0)', mid);
    check(`w${w} on screen`, r.l >= 0 && r.r <= r.vw && r.t >= 0 && r.b <= r.vh, JSON.stringify(r));
    check(`w${w} has superset/reorder/switch/remove`, ['actMenu-ss', 'actMenu-reorder', 'actMenu-switch', 'actMenu-rm'].every(i => r.rows.includes(i)), r.rows.join());
    await page.click('#actMenu-reorder'); await page.waitForTimeout(300);
    check(`w${w} reorder opens`, await page.evaluate(() => document.getElementById('reorderModal').classList.contains('open')));
    await page.evaluate(() => cm('reorderModal'));
    await page.evaluate(() => { cm('actMenu'); openExMenu(1); }); await page.click('#actMenu-rm'); await page.waitForTimeout(300);
    check(`w${w} remove row acts (confirm or removed)`, await page.evaluate(() => document.getElementById('confirmModal').classList.contains('open') || aw.exercises.length === 2));
    const nav = await page.evaluate(() => { const n = document.querySelector('nav,#nav,.nav'); return n ? Math.round(n.getBoundingClientRect().bottom) : -1; });
    check(`w${w} navbar pinned to bottom`, nav >= 0 && Math.abs(nav - await page.evaluate(() => innerHeight)) < 14, String(nav));
    check(`w${w} no page errors`, errors.length === 0, errors.join('|'));
    await page.context().close().catch(() => {});
  }
} finally { await close(); await stopServer(); }
const f = results.filter(r => !r.ok); console.log(`${results.length - f.length} passed, ${f.length} failed`); f.forEach(x => console.log('FAIL', x.name, x.detail || '')); process.exit(f.length ? 1 : 0);
