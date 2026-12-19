// Flags 12/19 (Start Workout, Legs group): every routine card in a group looks like the Quick workout card (no Move to
// picker on saved routines), and Edit -> Back lands at the top of the sheet looking exactly like before Edit.
// Run: PW=<playwright> node tests/e2e/flags-1219d-group-cards.mjs [outDir]
import { startServer, stopServer, launch, close, phone, check, results } from './harness.mjs';
import fs from 'fs';
const OUT = process.argv[2] || '/tmp/flags-1219d'; fs.mkdirSync(OUT, { recursive: true });
await startServer(); await launch();
for (const width of [375, 393, 402, 420, 440]) {
  const { page, ctx, errors } = await phone({ width, height: 844, seed: {} });
  await page.waitForFunction(() => dbLoaded && byId('Barbell_Squat').muscle, null, { timeout: 30000 });
  const legs = await page.evaluate(() => allDB.map(e => byId(e.id)).filter(e => muscleGroup(e.muscle) === 'legs' && !/stretch/i.test(e.name)).slice(0, 6).map(e => e.id));
  const day = n => new Date(Date.now() - n * 864e5).toISOString();
  const set = { w: 100, r: 8, done: true };
  const routines = [
    { id: 'rL1', name: 'Legs', desc: 'Saved from Jul 6, 2026', exercises: legs.slice(0, 5) },
    { id: 'rL2', name: 'Legs 2', desc: 'Saved from Aug 31, 2026', exercises: legs.slice(1, 5) },
    { id: 'rL3', name: 'Leg Day Long', desc: '', exercises: legs.slice(0, 6) },
  ];
  const hist = legs.slice(0, 5).map((id, i) => ({ id: 'h' + i, date: day(i + 1), name: 'Legs', exercises: [{ exId: id, name: 'x', sets: [set] }] }));
  await page.evaluate(({ routines, hist }) => { localStorage.setItem('jk_routines', JSON.stringify(routines)); localStorage.setItem('jk_hist', JSON.stringify(hist)); }, { routines, hist });
  await page.evaluate(() => { openQS(); mgOpen('qs','legs'); });
  await page.waitForTimeout(400);
  const look = () => page.evaluate(() => {
    const md = document.querySelector('#qsModal .md');
    const cards = [...md.querySelectorAll('.rc')].filter(c => c.querySelector('.rn') && !c.classList.contains('mga'));
    return {
      top: md.scrollTop,
      selects: md.querySelectorAll('select').length,
      names: cards.map(c => c.querySelector('.rn').textContent.trim()),
      // Card structure without the accent border: children count and title right padding must match across cards.
      shapes: cards.map(c => { const rn = c.querySelector('.rn'); return [getComputedStyle(rn).paddingRight, c.parentElement === cards[0].parentElement, rn.getBoundingClientRect().width > 0]; }),
      titleY: md.querySelector('.blk-t') && md.querySelector('.blk-t').getBoundingClientRect().top,
      html: md.innerHTML.length,
    };
  });
  const before = await look();
  await page.screenshot({ path: `${OUT}/legs-before-${width}.png` });
  check(`${width}: Legs group lists only the 3 saved routines (no auto Quick card, flag 12/19)`, before.names.length === 3 && !before.names.some(n => /^Quick /.test(n)), JSON.stringify(before.names));
  check(`${width}: no Move to picker on any card`, before.selects === 0, String(before.selects));
  check(`${width}: every card has the same title padding`, before.shapes.every(s => s[0] === before.shapes[0][0] && s[1] && s[2]), JSON.stringify(before.shapes));
  // His steps: scroll a little, Edit, scroll down in the editor, Back.
  await page.evaluate(() => { document.querySelector('#qsModal .md').scrollTop = 120; });
  await page.locator('#qsModal button', { hasText: /^Edit$/ }).click(); await page.waitForTimeout(250);
  const ed = await page.evaluate(() => ({ top: document.querySelector('#qsModal .md').scrollTop, t: document.querySelector('#qsModal').innerText.toLowerCase().includes('edit group') }));
  check(`${width}: Edit opens the editor at the top`, ed.t && ed.top === 0, JSON.stringify(ed));
  await page.evaluate(() => { const md = document.querySelector('#qsModal .md'); md.scrollTop = md.scrollHeight; });
  await page.locator('#qsModal button.mg-back').click(); await page.waitForTimeout(250);
  const after = await look();
  await page.screenshot({ path: `${OUT}/legs-after-back-${width}.png` });
  check(`${width}: after Back the sheet is at the top (title not cut off)`, after.top === 0, String(after.top));
  check(`${width}: after Back the group looks exactly as before`, JSON.stringify({ ...after, top: 0 }) === JSON.stringify({ ...before, top: 0 }), JSON.stringify([before, after]));
  // Save path also lands at the top; moving a routine in still works through + Add routines.
  await page.locator('#qsModal button', { hasText: /^Edit$/ }).click(); await page.waitForTimeout(200);
  await page.evaluate(() => { const md = document.querySelector('#qsModal .md'); md.scrollTop = md.scrollHeight; });
  await page.locator('#qsModal button', { hasText: /^Save$/ }).click(); await page.waitForTimeout(250);
  check(`${width}: Save returns to the group at the top`, (await look()).top === 0);
  await page.evaluate(() => mgOpen('qs','all')); await page.waitForTimeout(200);
  check(`${width}: All routines has no Move to picker either`, (await look()).selects === 0);
  check(`${width}: no page errors`, errors.length === 0, errors.join(' | '));
  await ctx.close();
}
await close(); stopServer();
const bad = results.filter(r => !r.ok);
console.log(bad.length ? 'FAILED ' + bad.length : 'ALL PASSED ' + results.length);
process.exit(bad.length ? 1 : 0);
