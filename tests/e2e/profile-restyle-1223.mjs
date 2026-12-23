// Profile restyle (12/23): Profile sheet matches the rest of the app. Segmented pill tabs (not folder tabs),
// every section in the app's .tile card, no hairline separators between cards, buttons in the app's btn styles.
// Checks at 5 iPhone widths, tab bar still pinned at bottom, tab switch is instant. Screenshots to argv[2].
// Run: PW=<node_modules/playwright> node tests/e2e/profile-restyle-1223.mjs <outdir> [--shots-only]
import { startServer, stopServer, launch, close, phone } from './harness.mjs';
import fs from 'fs';
const OUT = process.argv[2] || '/tmp/prof1223'; fs.mkdirSync(OUT, { recursive: true });
const SHOTS = process.argv.includes('--shots-only');
const W = [[375, 667], [393, 852], [402, 874], [430, 932], [440, 956]];
await startServer(); await launch();
const seed = { prof: { name: 'Jat', username: '@jat', code: '@jat', sex: 'male', birthday: '2000-07-10' }, bw: 229 / 2.20462, settings: { wUnit: 'lb' } };
let fail = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail++; };
for (const [w, h] of W) {
  const { page, ctx, errors } = await phone({ seed, width: w, height: h });
  await page.waitForTimeout(2500);   // boot finishes first, or a late boot step closes the sheet
  await page.evaluate(() => openProf()); await page.waitForTimeout(700);
  await page.screenshot({ path: `${OUT}/profile-${w}-top.png` });
  const r = await page.evaluate(() => {
    const q = s => document.querySelector(s), cs = el => getComputedStyle(el);
    const tog = q('#profTabTog'), b = tog.querySelectorAll('button');
    const act = tog.querySelector('button.active'), ref = q('#setUnitTog');
    const md = q('#profModal .md');
    const seps = [...md.querySelectorAll('.sep')].filter(e => e.offsetParent).length;
    const secs = [...md.querySelectorAll('.pf-card')];
    const tiles = secs.filter(e => e.classList.contains('tile')).length;
    const fn = id => { const e = q(id); return e ? cs(e) : null; };
    const tb = document.querySelector('.tab-bar,#tabBar,nav.tabs,.tabs');
    return {
      togBg: cs(tog).backgroundColor, refBg: cs(ref).backgroundColor,
      actRad: cs(act).borderRadius, refRad: cs(ref.querySelector('button')).borderRadius,
      actBg: cs(act).backgroundColor, refActBg: cs(ref.querySelector('button.active') || ref.querySelector('button')).backgroundColor,
      actShadow: cs(act).boxShadow, seps, secs: secs.length, tiles,
      panelBg: cs(q('.ptabs-panel')).backgroundColor, tileBg: cs(secs[1] || secs[0]).backgroundColor,
      overflowX: md.scrollWidth > md.clientWidth + 1,
      emoji: /\p{Extended_Pictographic}/u.test(md.innerText),
    };
  });
  ok(r.togBg === r.refBg, `${w}: Profile/Body tabs use the lb/in pill track (${r.togBg} vs ${r.refBg})`);
  ok(r.actRad === r.refRad, `${w}: active tab radius matches pill (${r.actRad})`);
  ok(r.actShadow === 'none', `${w}: no folder accent bar on active tab`);
  ok(r.seps === 0, `${w}: no hairline separators left (${r.seps})`);
  ok(r.secs >= 4 && r.tiles === r.secs, `${w}: every section is an app tile card (${r.tiles}/${r.secs})`);
  ok(r.panelBg === r.tileBg, `${w}: tabbed card has the same fill as the other cards`);
  ok(!r.overflowX, `${w}: no sideways overflow`);
  ok(!r.emoji, `${w}: no emoji`);
  // instant tab switch
  const t = await page.evaluate(() => { const b = document.querySelector('#profTabTog button[data-v=body]'); const t0 = performance.now(); b.click(); const vis = document.getElementById('profTab-body').offsetParent !== null; return { ms: performance.now() - t0, vis }; });
  ok(t.vis && t.ms < 50, `${w}: Body Metrics tab switches instantly (${t.ms.toFixed(1)}ms)`);
  await page.waitForTimeout(150);
  await page.evaluate(() => { const md = document.querySelector('#profModal .md'); md.scrollTop = document.getElementById('profTabs').offsetTop - 120; });
  await page.waitForTimeout(200); await page.screenshot({ path: `${OUT}/profile-${w}-body.png` });
  await page.locator('#profTabTog button[data-v=main]').click();
  await page.evaluate(() => { const md = document.querySelector('#profModal .md'); md.scrollTop = md.scrollHeight; });
  await page.waitForTimeout(250); await page.screenshot({ path: `${OUT}/profile-${w}-bottom.png` });
  // close, tab bar pinned at bottom
  await page.evaluate(() => cm('profModal')); await page.waitForTimeout(500);
  const tb = await page.evaluate(() => { const e = document.querySelector('body>nav') || document.querySelector('nav'); if (!e || getComputedStyle(e).position !== 'fixed') return null; return Math.round(innerHeight - e.getBoundingClientRect().bottom); });
  ok(tb !== null && tb >= 0 && tb <= 24, `${w}: tab bar pinned at bottom after closing Profile (gap ${tb})`);
  ok(errors.length === 0, `${w}: no page errors ${errors.join(' | ')}`);
  await ctx.close();
}
console.log(fail ? `FAILED ${fail}` : 'ALL PASS');
await close(); stopServer(); process.exit(SHOTS ? 0 : (fail ? 1 : 0));
