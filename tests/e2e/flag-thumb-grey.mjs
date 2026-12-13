// Mr. Roni flags 12/11: (1) an own exercise's photo shows on the workout card thumb, not the dumbbell;
// (3) set numbers grey on tap, typed value replaces, empty leave restores, unticked sets stay grey until checked.
import { startServer, stopServer, launch, close, phone, check, results } from './harness.mjs';
const SHOTS = process.env.JK_SHOTS || '';
const waitDB = page => page.waitForFunction(() => dbLoaded, null, { timeout: 30000 });
await startServer(); await launch();
const { page, ctx, errors } = await phone();
await waitDB(page);
// A real own exercise, made through the app's own store, then a photo attached to it (as the edit sheet does).
const cid = await page.evaluate(() => {
  const id = 'custom_legraise_test';
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); g.fillStyle = '#e04040'; g.fillRect(0, 0, 64, 64);
  startEmpty(); addExToWorkout('Barbell_Bench_Press_-_Medium_Grip');
  aw.exercises.push({ ...aw.exercises[0], exId: id, name: 'Leg raise back rest', imgUrl: null, lid: 'x' + Date.now(), sets: [{ weight: 0, reps: 20, done: false }] });
  setExPhoto(id, c.toDataURL('image/jpeg', 0.9));
  aw.exercises[0].sets = [{ weight: 31.75, reps: 12, done: true }, { weight: 31.75, reps: 10, done: false }];
  renderWS(); return id;
});
await page.waitForTimeout(300);
const thumb = await page.evaluate(() => { const i = document.querySelector('#eb1 .ebh .ebi'); return { tag: i.tagName, src: (i.getAttribute('src') || '').slice(0, 22) }; });
check('flag1: own exercise card thumb is the attached photo', thumb.tag === 'IMG' && thumb.src.startsWith('data:image/jpeg'), JSON.stringify(thumb));
const libThumb = await page.evaluate(() => document.querySelector('#eb0 .ebh .ebi').tagName);
check('flag1: library exercise thumb unchanged', libThumb === 'IMG' || libThumb === 'DIV', libThumb);
if (SHOTS) { await page.locator('#eb1').scrollIntoViewIfNeeded(); await page.screenshot({ path: `${SHOTS}/pwa-custom-thumb.png` }); }

const col = (sel) => page.evaluate(s => { const e = document.querySelector(s); return { c: getComputedStyle(e).color, ph: getComputedStyle(e, '::placeholder').color, v: e.value, p: e.placeholder }; }, sel);
const muted = await page.evaluate(() => getComputedStyle(document.body).getPropertyValue('--muted').trim());
const info = await page.evaluate(() => [...document.querySelectorAll('#eb0 .sr')].map(r => [...r.querySelectorAll('input.si')].map(i => ({ v: i.value, c: getComputedStyle(i).color, done: i.classList.contains('sidone') }))));
check('flag3: ticked set numbers white, unticked set numbers grey', info[0].every(x => x.done && x.c === 'rgb(243, 243, 248)') && info[1].every(x => !x.done && x.c === 'rgb(112, 112, 127)'), JSON.stringify(info) + ' muted=' + muted);
if (SHOTS) { await page.locator('#eb0').scrollIntoViewIfNeeded(); await page.screenshot({ path: `${SHOTS}/pwa-sets-grey-unticked.png` }); }
// Tap the reps box of set 2: it empties, the old 10 shows as the grey hint.
const R2 = () => document.querySelectorAll('#eb0 .sr')[1].querySelectorAll('input.si')[1];
await page.evaluate(`(${R2})().scrollIntoView({block:'center'}); (${R2})().focus()`); await page.waitForTimeout(100);
const f = await page.evaluate(`(e => ({ v: e.value, p: e.placeholder, ph: getComputedStyle(e, '::placeholder').color }))((${R2})())`);
check('flag3: tap turns the number into the grey hint', f.v === '' && f.p === '10' && f.ph === 'rgb(112, 112, 127)', JSON.stringify(f));
if (SHOTS) await page.screenshot({ path: `${SHOTS}/pwa-sets-tapped.png` });
// Leave without typing: back to 10, stored set still 10.
await page.evaluate(() => document.activeElement.blur()); await page.waitForTimeout(150);
const back = await page.evaluate(() => ({ v: document.querySelectorAll('#eb0 .sr')[1].querySelectorAll('input.si')[1].value, s: aw.exercises[0].sets[1].reps }));
check('flag3: leaving with nothing typed restores the value', back.v === '10' && back.s === 10, JSON.stringify(back));
await page.keyboard.press('Escape').catch(() => {});
// Type 8: becomes the new value.
await page.evaluate(`(${R2})().focus()`); await page.keyboard.type('8'); await page.evaluate(() => document.activeElement.blur()); await page.waitForTimeout(150);
const typed = await page.evaluate(() => ({ v: document.querySelectorAll('#eb0 .sr')[1].querySelectorAll('input.si')[1].value, s: aw.exercises[0].sets[1].reps, c: getComputedStyle(document.querySelectorAll('#eb0 .sr')[1].querySelectorAll('input.si')[1]).color }));
check('flag3: typing replaces the value (still grey until ticked)', typed.v === '8' && typed.s === 8 && typed.c === 'rgb(112, 112, 127)', JSON.stringify(typed));
// Tick set 2: numbers go white.
await page.evaluate(() => document.querySelectorAll('#eb0 .sr')[1].querySelector('button.sd').click()); await page.waitForTimeout(300);
const ticked = await page.evaluate(() => [...document.querySelectorAll('#eb0 .sr')[1].querySelectorAll('input.si')].map(i => getComputedStyle(i).color));
check('flag3: checking the set locks numbers in white', ticked.every(c => c === 'rgb(243, 243, 248)'), JSON.stringify(ticked));
if (SHOTS) await page.screenshot({ path: `${SHOTS}/pwa-sets-ticked.png` });
check('no page errors', errors.length === 0, errors.join(' | '));
await ctx.close(); await close(); stopServer();
const bad = results.filter(r => !r.ok); console.log(`${results.length - bad.length}/${results.length} passed`); process.exit(bad.length ? 1 : 0);
