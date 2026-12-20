// Flag f1797731712 (12/19): every sheet opens at the height its content needs (capped near full height, scrolls inside,
// never stretched when it fits), and the day sheet shows no SUGGESTED tag. Checks one-workout and two-workout days.
import { startServer, stopServer, launch, close, phone, check, results } from './harness.mjs';
const OUT = process.env.SHOTS || '/tmp';
const set = (w, r) => ({ weight: w, reps: r, done: true });
const ex = (id, name, sets) => ({ exId: id, name, sets });
const legs = { id: 'w1', name: 'Legs', date: '2026-12-19T18:00:00.000Z', duration: '89:43', sets: 19, totalVolume: 63700, prCount: 1,
  exercises: [ex('Barbell_Full_Squat', 'Full Squat (barbell)', [set(225, 5), set(225, 5), set(245, 5), set(245, 5)]),
    ex('Standing_Calf_Raises', 'Standing Calf Raises (machine)', [set(300, 12), set(300, 12), set(300, 12), set(350, 12)]),
    ex('Leg_Extensions', 'Leg Extensions (machine)', [set(200, 12), set(220, 12), set(240, 15), set(240, 15)]),
    ex('Thigh_Adductor', 'Thigh Adductor (machine)', [set(150, 12), set(150, 12), set(150, 12), set(150, 12)]),
    ex('Hack_Squat', 'Hack Squat (machine)', [set(270, 10), set(270, 10), set(270, 10)])],
  prSets: [{ exId: 'Barbell_Full_Squat', ei: 0, si: 3, weight: 245, reps: 5 }], sugSets: [{ exId: 'Leg_Extensions', ei: 2, si: 2, weight: 240, reps: 15 }] };
const sh = { ...legs, id: 'w2', name: 'Shoulders', date: '2026-12-19T22:00:00.000Z', prCount: 0, prSets: [], sugSets: [],
  exercises: legs.exercises.map((e, i) => ({ ...e, name: ['Overhead Press', 'Lateral Raise', 'Rear Delt Fly', 'Shrug', 'Face Pull'][i] })) };
await startServer(); await launch();
try {
  for (const width of [375, 393, 402, 430, 440]) for (const [label, hist] of [['one', [legs]], ['two', [legs, sh]]]) {
    const { page, ctx, errors } = await phone({ width, height: 852, seed: { hist } });
    await page.waitForTimeout(500);
    await page.evaluate(() => openDay('2026-12-19')); await page.waitForTimeout(500);
    const m = await page.evaluate(() => { const md = document.querySelector('#dayModal .md'), r = md.getBoundingClientRect();
      const add = [...md.querySelectorAll('button')].find(b => /Log a workout for this day/.test(b.textContent));
      return { h: Math.round(r.height), top: Math.round(r.top), bottom: Math.round(r.bottom), sh: md.scrollHeight, ch: md.clientHeight, vh: innerHeight,
        sug: /suggested/i.test(md.innerText), legExt: [...md.querySelectorAll('span')].filter(s => /Leg Extensions/.test(s.textContent)).map(s => s.parentElement.innerText.replace(/\s+/g, ' '))[0],
        addIn: !!add && add.getBoundingClientRect().bottom <= r.bottom + 1 }; });
    const fits = m.sh <= m.ch + 1;
    check(`${width} ${label}: no SUGGESTED tag in the day sheet`, !m.sug, m.legExt);
    if (label === 'one') check(`${width} one: sheet fits its content, Log button fully inside, no inner scroll`, fits && m.addIn && m.h < m.vh * 0.92, JSON.stringify(m));
    else check(`${width} two: taller than the screen -> capped near full height, scrolls inside`, !fits && m.h >= Math.floor(m.vh * 0.92 - 60), JSON.stringify(m));
    await page.screenshot({ path: `${OUT}/day-${label}-${width}.png` });
    if (label === 'two') { await page.evaluate(() => { const md = document.querySelector('#dayModal .md'); md.scrollTop = md.scrollHeight; }); await page.waitForTimeout(200);
      const vis = await page.evaluate(() => { const md = document.querySelector('#dayModal .md'), r = md.getBoundingClientRect(); const b = [...md.querySelectorAll('button')].find(x => /Log a workout/.test(x.textContent)).getBoundingClientRect(); return b.bottom <= r.bottom + 1 && b.top >= r.top; });
      check(`${width} two: scrolled to the end, Log button reachable`, vis, String(vis)); }
    check(`${width} ${label}: no page errors`, errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
} finally { await close(); stopServer(); }
const bad = results.filter(r => !r.ok);
console.log(bad.length ? 'FAILED ' + bad.length : 'ALL PASSED ' + results.length);
process.exit(bad.length ? 1 : 0);
