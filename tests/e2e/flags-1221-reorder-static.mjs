// Flag f1797896287 (12/21): Reorder Exercises is a static window, not a pull-down curtain sheet, so dragging an
// exercise row by its grip never moves the window itself. Checks at 5 iPhone widths: centred window (no grabber,
// no X, Done closes), the window does not move during a real touch drag of a grip, the order changes, and a
// swipe down on the title does not move or close it.
// Run: PW=<playwright> node tests/e2e/flags-1221-reorder-static.mjs [outDir]
import { startServer, stopServer, launch, close, phone, check, results } from './harness.mjs';
const OUT = process.argv[2] || '/tmp';
const SIZES = [['375', 375, 667], ['393', 393, 852], ['402', 402, 874], ['420', 420, 912], ['440', 440, 956]];
const EX = ['Barbell_Bench_Press_-_Medium_Grip', 'Barbell_Squat', 'Barbell_Deadlift', 'Barbell_Curl', 'Barbell_Shrug'];
await startServer(); await launch();
try {
  for (const [tag, w, h] of SIZES) {
    const { page, ctx, errors } = await phone({ width: w, height: h });
    const cdp = await ctx.newCDPSession(page);
    const t = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
    await page.evaluate((ex) => { startEmpty(); ex.forEach(id => addExToWorkout(id)); openReorder(); }, EX);
    await page.waitForTimeout(700);
    const shape = await page.evaluate(() => { const m = document.getElementById('reorderModal'), md = m.querySelector('.md'), r = md.getBoundingClientRect();
      return { open: m.classList.contains('open'), ctr: m.classList.contains('ctr'), handle: !!m.querySelector('.drag-handle'), x: !!m.querySelector('.cb'),
        rows: m.querySelectorAll('.ro-row').length, top: r.top, bottom: r.bottom, vh: innerHeight, centred: Math.abs((r.top + r.bottom) / 2 - innerHeight / 2) < 60 }; });
    check(`${tag}: reorder opens as a centred window (no grabber, no X)`, shape.open && shape.ctr && !shape.handle && !shape.x && shape.rows >= 2 && shape.centred, JSON.stringify(shape));
    await page.screenshot({ path: `${OUT}/reorder-static-${tag}.png` });
    const before = await page.evaluate(() => [...document.querySelectorAll('#reorderList .ro-row')].map(r => r.dataset.id));
    const g = await page.evaluate(() => { const r = document.querySelector('#reorderList .ro-row .cdrag').getBoundingClientRect(), r2 = [...document.querySelectorAll('#reorderList .ro-row')].at(-1).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, y2: r2.y + r2.height / 2 }; });
    const mdTop = () => page.evaluate(() => { const md = document.querySelector('#reorderModal .md'); return { top: md.getBoundingClientRect().top, tf: md.style.transform || '' }; });
    const top0 = await mdTop(); let moved = 0;
    await t('touchStart', g.x, g.y);
    for (let i = 1; i <= 12; i++) { await t('touchMove', g.x, g.y + (g.y2 - g.y) * i / 12); await page.waitForTimeout(25); const m = await mdTop(); moved = Math.max(moved, Math.abs(m.top - top0.top)); }
    await page.screenshot({ path: `${OUT}/reorder-static-midrag-${tag}.png` });
    await t('touchEnd'); await page.waitForTimeout(500);
    const after = await page.evaluate(() => [...document.querySelectorAll('#reorderList .ro-row')].map(r => r.dataset.id));
    check(`${tag}: window stays still while dragging a grip (max shift ${moved.toFixed(1)}px)`, moved < 1, String(moved));
    check(`${tag}: the drag reorders the exercises`, JSON.stringify(before) !== JSON.stringify(after) && after.length === before.length, JSON.stringify([before, after]));
    // Swipe down on the title: a curtain would follow the finger and close; this window must not move.
    const tt = await page.evaluate(() => { const r = document.querySelector('#reorderModal .mt').getBoundingClientRect(); return { x: r.x + 20, y: r.y + r.height / 2 }; });
    const top1 = await mdTop(); let moved2 = 0;
    await t('touchStart', tt.x, tt.y);
    for (let i = 1; i <= 10; i++) { await t('touchMove', tt.x, tt.y + 30 * i); await page.waitForTimeout(20); const m = await mdTop(); moved2 = Math.max(moved2, Math.abs(m.top - top1.top)); }
    await t('touchEnd'); await page.waitForTimeout(500);
    const stillOpen = await page.evaluate(() => document.getElementById('reorderModal').classList.contains('open'));
    check(`${tag}: swipe down on the title does not move or close it`, moved2 < 1 && stillOpen, JSON.stringify({ moved2, stillOpen }));
    await page.evaluate(() => [...document.querySelectorAll('#reorderModal button')].find(b => b.textContent.trim() === 'Done').click()); await page.waitForTimeout(500);
    check(`${tag}: Done closes it`, !(await page.evaluate(() => document.getElementById('reorderModal').classList.contains('open'))));
    check(`${tag}: no page errors`, errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
} finally { await close(); stopServer(); }
const fails = results.filter(r => !r.ok); console.log(fails.length ? `FAIL ${fails.length}` : 'ALL PASS'); process.exit(fails.length ? 1 : 0);
