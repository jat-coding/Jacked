// Flag f1798140279 (12/24): "Put every badge (PR, 'Go up to 35lb' and any others on the exercise card) in the empty
// space to the right of the exercise name/PR text, so the card height and alignment never change when a badge appears."
// Checks every card state (no badge, PR only, Go up only, PR + tier + Go up) at five phone widths: the Arm row, the
// note, the set header and the card height sit at the same pixel as with no badge, badges sit right of the name
// block and left of the 3-dot button, inside the card, and never overlap the name text.
// Run: PW=<playwright> node tests/e2e/flags-1224-badges-beside-name.mjs [outDir]
import { startServer, stopServer, launch, close, phone, check, results } from './harness.mjs';
import fs from 'fs';
const OUT = process.argv[2] || '/tmp/flags-1224-badges'; fs.mkdirSync(OUT, { recursive: true });
await startServer(); await launch();
const ID = 'Incline_Dumbbell_Curl';
for (const width of [375, 393, 402, 430, 440]) {
  const { page, ctx, errors } = await phone({ width, height: 844, seed: {} });
  await page.waitForFunction(() => dbLoaded && byId('Barbell_Squat').muscle, null, { timeout: 30000 });
  const id = await page.evaluate(i => byId(i) ? i : allDB.find(e => /incline/i.test(e.name) && /curl/i.test(e.name) && SINGLE_BOTH_IDS.has(e.id))?.id, ID);
  await page.evaluate(i => { startEmpty(); addExToWorkout(i); }, id);
  await page.waitForTimeout(400);
  const setState = s => page.evaluate(s => {
    const ex = aw.exercises[0];
    ex.sets.forEach((x, i) => { x.weight = s.pr && i === 0 ? 300 : 20; x.reps = 12; x.done = !!s.pr && i === 0; });
    window.evaluateProgress = s.up ? (() => ({ up: true, next: 35, down: false })) : (() => ({ up: false, down: false }));
    renderWS();
  }, s);
  const measure = () => page.evaluate(() => {
    const eb = document.getElementById('eb0'), r = el => el && el.getBoundingClientRect(), base = r(eb).top;
    const name = eb.querySelector('.ebn span'), pr = eb.querySelector('.eb-pr'), more = eb.querySelector('.rc-more');
    const chips = [...eb.querySelectorAll('.eb-chips .progress-chip')].map(c => ({ t: c.textContent.trim(), ...JSON.parse(JSON.stringify(r(c))) }));
    return { h: Math.round(r(eb).height), arm: Math.round(r(eb.querySelector('.cable-row')).top - base), note: Math.round(r(eb.querySelector('.ex-note')).top - base),
      shr: Math.round(r(eb.querySelector('.shr')).top - base), nameR: r(pr).right, nameH: Math.round(r(name).height), moreL: r(more).left, cardL: r(eb).left, cardR: r(eb).right,
      hdrTop: r(eb.querySelector('.ebh')).top, hdrBot: r(eb.querySelector('.ebh')).bottom, armTop: r(eb.querySelector('.cable-row')).top, chips };
  });
  await setState({}); const none = await measure();
  check(`${width}: no-badge card has no badges`, none.chips.length === 0, JSON.stringify(none.chips));
  for (const [label, s, want] of [['PR only', { pr: true }, 1], ['Go up only', { up: true }, 1], ['PR + Go up', { pr: true, up: true }, 2]]) {
    await setState(s); await page.waitForTimeout(150); const m = await measure();
    await page.screenshot({ path: `${OUT}/${label.replace(/\W+/g, '-')}-${width}.png`, clip: { x: 0, y: Math.max(0, m.hdrTop - 30), width, height: 260 } });
    check(`${width} ${label}: ${want} badge(s) shown`, m.chips.length === want, m.chips.map(c => c.t).join(','));
    check(`${width} ${label}: Arm row, note, set header and card height unchanged`, m.arm === none.arm && m.note === none.note && m.shr === none.shr && m.h === none.h,
      JSON.stringify({ none: [none.arm, none.note, none.shr, none.h], now: [m.arm, m.note, m.shr, m.h] }));
    check(`${width} ${label}: badges right of the PR text, name not wrapped, left of the 3 dots, inside the card`,
      m.nameH === none.nameH && m.chips.every(c => c.left >= m.nameR - 0.5 && c.right <= m.moreL + 0.5 && c.left >= m.cardL && c.right <= m.cardR), JSON.stringify({ nameR: m.nameR, moreL: m.moreL, chips: m.chips.map(c => [c.t, c.left, c.right]) }));
    check(`${width} ${label}: badges stay above the Arm row`, m.chips.every(c => c.bottom <= m.armTop - 2), JSON.stringify({ armTop: m.armTop, chips: m.chips.map(c => c.bottom) }));
  }
  check(`${width}: no page errors`, errors.length === 0, errors.join(' | '));
  await ctx.close();
}
await close(); stopServer();
const bad = results.filter(r => !r.ok);
console.log(bad.length ? 'FAILED ' + bad.length : 'ALL PASSED ' + results.length);
process.exit(bad.length ? 1 : 0);
