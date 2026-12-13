// One Superset button (Mr. Roni, 2026-12-11 flag): "There should be only one Superset button. You press it on one
// exercise, then pick the next exercise to superset with. Apply to both iOS and PWA."
// Real taps: the card's Superset button, then the "Superset with this" button on the partner card.
import { phone, check } from './harness.mjs';

const SHOTS = process.env.JK_SHOTS || '';
const waitDB = page => page.waitForFunction(() => dbLoaded, null, { timeout: 30000 });
const order = page => page.evaluate(() => aw.exercises.map(e => `${e.exId}${e.supersetId ? '*' + e.supersetId.slice(-4) : ''}`));
const groups = page => page.evaluate(() => aw.exercises.map(e => e.supersetId || null));

async function supersetPickFlow() {
  const { page, ctx, errors } = await phone();
  await waitDB(page);
  await page.evaluate(() => { startEmpty(); ['Barbell_Bench_Press_-_Medium_Grip', 'Pullups', 'Barbell_Squat', 'Hammer_Curls'].forEach(id => addExToWorkout(id)); });
  await page.waitForTimeout(300);
  // Exactly one Superset control per card, and no link-adjacent seam buttons any more.
  const perCard = await page.evaluate(() => [...document.querySelectorAll('#wSession .eb')].map(c => c.querySelectorAll('[aria-label="Superset"]').length));
  check('superset: every card has exactly one Superset button', perCard.length === 4 && perCard.every(n => n === 1), JSON.stringify(perCard));
  check('superset: no "Link as superset" seam buttons between unlinked cards', await page.evaluate(() => !document.querySelector('[aria-label="Link as superset"]')));
  check('superset: no above/below wording anywhere', await page.evaluate(() => !/Superset with exercise (above|below)/.test(document.getElementById('wSession').innerText)));

  // Press Superset on Bench (card 0), then pick Squat (card 2, NOT the neighbour).
  await page.locator('#eb0 [aria-label="Superset"]').tap();
  await page.waitForTimeout(200);
  const st = await page.evaluate(() => ({ src: !!document.querySelector('#eb0 .ss-pick-src'), tgts: [...document.querySelectorAll('.ss-pick-tgt')].map(b => b.closest('.eb').id) }));
  check('superset: pressing it marks the card and offers every other card as a partner', st.src && JSON.stringify(st.tgts) === JSON.stringify(['eb1', 'eb2', 'eb3']), JSON.stringify(st));
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/pwa-superset-picking.png` });
  await page.locator('#eb2 .ss-pick-tgt').tap();
  await page.waitForTimeout(250);
  let o = await order(page), g = await groups(page);
  check('superset: picked Squat moves right under Bench and both share one superset', o[0].startsWith('Barbell_Bench') && o[1].startsWith('Barbell_Squat') && g[0] && g[0] === g[1] && !g[2] && !g[3], o.join(' '));
  check('superset: picking ends after the pick', await page.evaluate(() => aw._pairFrom == null && !document.querySelector('.ss-pick-src,.ss-pick-tgt')));
  check('superset: the pair is drawn linked (seam chain is the unlink)', await page.evaluate(() => !!document.querySelector('#eb1 .ss-chain[aria-label="Unlink superset"]')));
  if (SHOTS) { await page.evaluate(() => scrollTo(0, 0)); await page.waitForTimeout(2600); await page.screenshot({ path: `${SHOTS}/pwa-superset-linked.png` }); }

  // Add a third: press Superset on Hammer Curls (last card), pick Bench, which is already in a superset. Curls joins it.
  await page.locator('#eb3 [aria-label="Superset"]').tap(); await page.waitForTimeout(150);
  const t2 = await page.evaluate(() => [...document.querySelectorAll('.ss-pick-tgt')].map(b => b.closest('.eb').id));
  check('superset: cards already in the superset are not offered again', JSON.stringify(t2) === JSON.stringify(['eb0', 'eb1', 'eb2']), JSON.stringify(t2));
  await page.locator('#eb0 .ss-pick-tgt').tap(); await page.waitForTimeout(250);
  o = await order(page); g = await groups(page);
  // Pressed on Curls, picked Bench: Bench's superset (Bench + Squat) moves under Curls and all three are one superset.
  check('superset: picking a card in a superset merges them into one block of three under the pressed card',
    o[0] === 'Pullups' && o[1].startsWith('Hammer_Curls') && o[2].startsWith('Barbell_Bench') && o[3].startsWith('Barbell_Squat') && !g[0] && g[1] && g[1] === g[2] && g[2] === g[3], o.join(' '));

  // Cancel leaves everything as it was.
  const before = JSON.stringify(await order(page));
  await page.locator('#eb0 [aria-label="Superset"]').tap(); await page.waitForTimeout(150);
  await page.locator('#eb0 .ss-pick-src button').tap(); await page.waitForTimeout(150);
  check('superset: Cancel ends picking with nothing changed', JSON.stringify(await order(page)) === before && await page.evaluate(() => aw._pairFrom == null && !document.querySelector('.ss-pick-tgt')));

  // When every card is already in one superset there is no partner left, so no Superset button.
  await page.evaluate(() => { aw.exercises.forEach(e => e.supersetId = 'ssall'); renderWS(); });
  check('superset: no Superset button when all cards are already one superset', await page.evaluate(() => !document.querySelector('#wSession [aria-label="Superset"]')));
  // Saved: the workout on disk carries the grouping, never the picking state.
  check('superset: picking state never goes to the other devices', await page.evaluate(() => { aw._pairFrom = 1; const w = liveWire(aw); aw._pairFrom = null; return !('_pairFrom' in w); }));
  check('superset: no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}

export const SUPERSET_PICK_SUITES = [supersetPickFlow];
