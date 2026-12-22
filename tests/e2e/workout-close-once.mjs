// Mr. Roni 12/21: "The window closes twice when you cancel a workout, and I bet it does the same if you finish the workout too."
// Counts close events for the workout window on Cancel, Finish and the 30 min idle auto-finish, with real taps
// (hold-to-confirm is a real held pointer). A "close" = the workout page leaving view (its .active drop) plus any
// further page swap/fade, sheet dismissal or history step back that happens after it. Expect exactly 1 page swap,
// at most the one confirm sheet exit, and no extra history.back() landing a stale entry that changes the screen.
import { startServer, stopServer, launch, close, phone, check, results } from './harness.mjs';
const OUT = process.env.SHOTS || '/tmp';
const cex = [{ id: 'cex1', name: 'Bench Close', muscle: 'chest', equip: 'Barbell', tracking: 'weight_reps' }];
const T0 = new Date('2026-12-19T17:00:00-07:00').getTime();

async function arm(page) {
  await page.evaluate(() => {
    const L = window._closeLog = [];
    const t = () => Math.round(performance.now());
    const pg = document.getElementById('page-active');
    let wasOn = pg.classList.contains('active');
    new MutationObserver(() => { const on = pg.classList.contains('active'); if (wasOn && !on) L.push({ t: t(), ev: 'aw-page-close', leaving: [...document.querySelectorAll('.mo.sheet-out')].map(m => m.id) }); if (!wasOn && on) L.push({ t: t(), ev: 'aw-page-open' }); wasOn = on; })
      .observe(pg, { attributes: true, attributeFilter: ['class'] });
    // every page that starts its entrance animation (pageIn) = a visible screen swap
    document.querySelectorAll('.page').forEach(p => p.addEventListener('animationstart', e => { if (e.target === p) L.push({ t: t(), ev: 'page-anim', id: p.id, name: e.animationName }); }));
    document.querySelectorAll('.mo').forEach(m => new MutationObserver(() => { if (m.classList.contains('sheet-out')) L.push({ t: t(), ev: 'sheet-out', id: m.id }); })
      .observe(m, { attributes: true, attributeFilter: ['class'] }));
    const ob = history.back.bind(history); history.back = () => { L.push({ t: t(), ev: 'history.back', st: JSON.stringify(history.state) }); ob(); };
    const op = history.pushState.bind(history); history.pushState = (s, a, b) => { L.push({ t: t(), ev: 'push', st: JSON.stringify(s) }); op(s, a, b); };
    addEventListener('popstate', () => L.push({ t: t(), ev: 'popstate', st: JSON.stringify(history.state), home: document.getElementById('page-home').classList.contains('active'), aw: document.getElementById('page-active').classList.contains('active') }));
    const osp = window.sp; window.sp = function (id) { L.push({ t: t(), ev: 'sp', id }); return osp.apply(this, arguments); };
  });
}
async function startW(page) {
  await page.evaluate(() => {
    startEmpty();
    aw.exercises.push({ exId: 'cex1', name: 'Bench Close', muscle: 'chest', equip: 'Barbell', tracking: 'weight_reps', sets: [{ weight: 135, reps: 8, done: true }, { weight: 135, reps: 8, done: false }] });
    renderWS(); saveAW();
  });
  await page.waitForTimeout(500);
}
async function holdOk(page) {   // the confirm OK, held like a finger (hold-to-confirm) or tapped (plain confirm)
  const ok = page.locator('#cfOk'); await ok.waitFor({ state: 'visible' }); await page.waitForTimeout(350);
  const b = await ok.boundingBox(); await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down();
  await page.waitForTimeout(await ok.evaluate(e => e.classList.contains('hold')) ? 900 : 60); await page.mouse.up();
}
// Follow-up evidence 12/21 9:30 PM (his screen recording): after Cancel the sheet first went EMPTY (a blank dark panel)
// and only then slid away. Frame-sequence check: every animation frame while the workout page is on screen must still
// show its content (name + exercise list), and screenshots taken every ~50 ms through the close must never be a blank
// panel (pixel spread of the body area, decoded in a scratch page's canvas, so no image library is needed).
async function sampler(page) {
  await page.evaluate(() => {
    const F = window._frames = []; const pg = document.getElementById('page-active');
    const t0 = performance.now();
    const tick = () => {
      const r = pg.getBoundingClientRect(), cs = getComputedStyle(pg);
      const on = cs.display !== 'none' && cs.visibility !== 'hidden' && +cs.opacity > 0.02 && r.height > 0 && r.bottom > 0 && r.top < innerHeight;
      if (on) F.push({ t: Math.round(performance.now() - t0), name: document.getElementById('awName').textContent.trim(), body: document.getElementById('wSession').innerText.trim().length });
      if (performance.now() - t0 < 2500) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}
async function shots(page, tag) {
  const out = []; const t0 = Date.now();
  while (Date.now() - t0 < 1300) {
    const t = Date.now() - t0; const buf = await page.screenshot({ path: `${OUT}/close-${tag}-${out.length}.png` });
    out.push({ t, b64: buf.toString('base64') });
    const wait = 50 - (Date.now() - t0 - t); if (wait > 0) await page.waitForTimeout(wait);
  }
  return out;
}
async function blankFrames(ctx, frames) {   // luminance spread of the body (below the header, above the tab bar); a blank panel is ~0
  const p = await ctx.newPage();
  const res = await p.evaluate(async fr => {
    const o = [];
    for (const f of fr) {
      const img = new Image(); img.src = 'data:image/png;base64,' + f.b64; await img.decode();
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
      const y0 = Math.round(img.height * 0.18), y1 = Math.round(img.height * 0.82); const d = g.getImageData(0, y0, img.width, y1 - y0).data;
      let n = 0, s = 0, s2 = 0; for (let i = 0; i < d.length; i += 16) { const l = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]; n++; s += l; s2 += l * l; }
      const m = s / n; o.push({ t: f.t, sd: Math.round(Math.sqrt(Math.max(0, s2 / n - m * m)) * 10) / 10 });
    }
    return o;
  }, frames);
  await p.close(); return res;
}
async function frameCheck(page, tag, frames) {
  const F = await page.evaluate(() => window._frames || []);
  const emptyDom = F.filter(f => !f.body || !f.name || f.name === 'Workout');
  check(`${tag}: frame sequence, no animation frame shows the workout page empty (${F.length} frames while on screen)`, emptyDom.length === 0, JSON.stringify(emptyDom.slice(0, 3)));
  const px = await blankFrames(page.context(), frames);
  const gaps = frames.slice(1).map((f, i) => f.t - frames[i].t); const avg = gaps.length ? Math.round(gaps.reduce((a, b) => a + b, 0) / gaps.length) : 0;
  const blank = px.filter(f => f.sd < 3);
  check(`${tag}: frame sequence, ${px.length} screenshots ~${avg} ms apart, none is a blank panel`, px.length >= 10 && blank.length === 0, JSON.stringify(px.map(f => f.sd)));
}
function analyse(tag, L, extra = '') {
  const t0 = (L.find(e => e.ev === 'aw-page-close') || {}).t;
  const closes = L.filter(e => e.ev === 'aw-page-close').length;
  const swaps = L.filter(e => e.ev === 'page-anim').length;
  const sp = L.filter(e => e.ev === 'sp').length;
  const sheets = L.filter(e => e.ev === 'sheet-out' && e.id !== 'confirmModal').length;
  // a popstate that lands somewhere other than Home-with-nothing-changed counts as a close too
  // a confirm card still playing its exit when the page closes = a second close he sees after the first
  const leaving = L.filter(e => e.ev === 'aw-page-close').reduce((a, e) => a + e.leaving.length, 0);
  // (the confirm card's own back step lands on the workout page that is still sliding away: same screen, not a close)
  const strayPop = L.filter(e => e.ev === 'popstate' && !e.home && !e.aw).length;
  console.log(`[${tag}]`, JSON.stringify(L.map(e => ({ ...e, t: t0 ? e.t - t0 : e.t }))));
  const n = closes + Math.max(0, swaps - 1) + Math.max(0, sp - 1) + sheets + strayPop + leaving;
  check(`${tag}: the workout window closes exactly once (close events = 1)`, closes === 1 && n === 1, JSON.stringify({ closes, swaps, sp, sheets, strayPop, leaving }) + extra);
  return n;
}

await startServer(); await launch();
try {
  for (const via of ['tap-x-cancel', 'finish']) {
    const { page, errors } = await phone({ seed: { cex } });
    await page.waitForTimeout(500); await startW(page);
    const hist0 = await page.evaluate(() => gH().length);
    await arm(page);
    if (via === 'tap-x-cancel') await page.locator('#page-active .aw-x').tap();
    else await page.locator('#finBtn').tap();
    await sampler(page); await holdOk(page);
    const frames = await shots(page, via); await page.waitForTimeout(600);
    await frameCheck(page, via, frames);
    const L = await page.evaluate(() => window._closeLog);
    analyse(via, L);
    const s = await page.evaluate(() => ({ aw: !!aw, home: document.getElementById('page-home').classList.contains('active'), hist: gH().length, sum: !!document.querySelector('.mo.open'), st: JSON.stringify(history.state) }));
    if (via === 'finish') {
      check('finish: workout saved once and summary up on Home', !s.aw && s.home && s.hist === hist0 + 1 && s.sum, JSON.stringify(s));
      await page.evaluate(() => closeTopPopup()); await page.waitForTimeout(700);
      const after = await page.evaluate(() => ({ home: document.getElementById('page-home').classList.contains('active'), open: !!topPopup() }));
      check('finish: closing the summary leaves Home, nothing else closes', after.home && !after.open, JSON.stringify(after));
    } else check('cancel: workout gone, Home showing, nothing saved', !s.aw && s.home && s.hist === hist0, JSON.stringify(s));
    check(`${via}: no page errors`, errors.length === 0, errors.join(' | '));
    await page.context().close();
  }
  // auto-finish after 30 min idle: the app's own 1 s timer fires it
  {
    const { page, errors } = await phone({ seed: { cex }, now: new Date(T0) });
    await page.waitForTimeout(500); await startW(page);
    await page.evaluate(() => { awTouch = Date.now(); saveAW(); });
    await arm(page); await sampler(page);
    await page.clock.setFixedTime(new Date(T0 + 31 * 60000));
    const frames = await shots(page, 'auto'); await page.waitForTimeout(800);
    await frameCheck(page, 'auto-finish', frames);
    const L = await page.evaluate(() => window._closeLog);
    analyse('auto-finish', L);
    check('auto-finish: saved and on Home', await page.evaluate(() => !aw && gH().length === 1 && document.getElementById('page-home').classList.contains('active')));
    check('auto-finish: no page errors', errors.length === 0, errors.join(' | '));
    await page.context().close();
  }
} finally { await close(); stopServer(); }
const fails = results.filter(r => !r.ok); console.log(fails.length ? `FAIL ${fails.length} of ${results.length}` : `ALL PASS (${results.length})`); process.exit(fails.length ? 1 : 0);
