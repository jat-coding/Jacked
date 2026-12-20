import { startServer, stopServer, launch, close, phone } from './harness.mjs';
// Flag 12/19 formatting parity: Routines tiles raised like Metrics cards; equal tiles, no overflow, navbar pinned, fast taps on all 5 widths.
const OUT=process.argv[2]||'/tmp'; const W=[[393,852],[402,874],[420,912],[440,956],[375,667]];
await startServer(); await launch();
try { for (const [w,h] of W) {
  const X = (id, name, muscle) => ({ id, name, muscle, equip: 'Barbell', tracking: 'weight_reps' });
  const cex=[X('t_bench','Bench Press','chest'),X('t_squat','Squat','quadriceps'),X('t_ohp','Overhead Press','shoulders'),X('t_curl','Barbell Curl','biceps')];
  const { page, ctx, errors } = await phone({ width: w, height: h, seed: { cex } });
  await page.evaluate(() => { const R=(id,name,ex)=>({id,name,desc:'',exercises:ex,updatedAt:1});
    localStorage.setItem('jk_routines',JSON.stringify([R('r1','Chest',['t_bench']),R('r2','Shoulders',['t_ohp']),R('r3','Biceps',['t_curl']),R('r4','Legs',['t_squat'])]));
    localStorage.removeItem('jk_mgroups'); localStorage.setItem('jk_hideTrusted','true'); sp('routines'); renderRoutines(); });
  await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(600); await page.screenshot({ path: `${OUT}/routines-${w}.png` });
  const m = await page.evaluate(() => { const L=document.getElementById('routinesList'); const t=[...L.querySelectorAll('.mgg .mgt')].map(e=>e.getBoundingClientRect());
    const nav=document.querySelector('.nav,nav,#nav')||document.querySelector('.nb').parentElement; const nr=nav.getBoundingClientRect();
    const gcOver=[...L.querySelectorAll('.gc')].some(e=>e.scrollWidth>e.clientWidth+1);
    return { hs:[...new Set(t.map(r=>Math.round(r.height)))], ws:[...new Set(t.map(r=>Math.round(r.width)))], overflow: document.documentElement.scrollWidth>innerWidth, gcOver, navBottomGap: Math.round(innerHeight-nr.bottom), navTop: Math.round(nr.top) }; });
  // tap speed: time from pointer tap to the group's cards painted
  const t0 = Date.now(); await page.click('#routinesList .mgt:has(.gn:text-is("Chest"))'); await page.waitForSelector('#routinesList .rc'); const tap = Date.now()-t0;
  const inPage = await page.evaluate(() => new Promise(r => { const s=performance.now(); document.querySelector('#routinesList .mg-back').click(); requestAnimationFrame(()=>requestAnimationFrame(()=>r(Math.round(performance.now()-s)))); }));
  await page.click('#routinesList .mgt:has(.gn:text-is("Chest"))'); await page.waitForTimeout(200); await page.screenshot({ path: `${OUT}/chest-${w}.png` });
  await page.evaluate(() => { document.querySelector('#routinesList .mg-back').click(); window.scrollTo(0, 99999); }); await page.waitForTimeout(250);
  const navAfter = await page.evaluate(() => { const nr=document.querySelector('.nb').parentElement.getBoundingClientRect(); return Math.round(innerHeight-nr.bottom); });
  await page.screenshot({ path: `${OUT}/scrolled-${w}.png` });
  await page.evaluate(() => openQS()); await page.waitForTimeout(500); await page.screenshot({ path: `${OUT}/sheet-${w}.png` });
  console.log(w, JSON.stringify({...m, navAfterScroll: navAfter, tapToCardsMs: tap, backToFrameMs: inPage, errors: errors.length}));
  await ctx.close(); } } finally { await close(); stopServer(); }
