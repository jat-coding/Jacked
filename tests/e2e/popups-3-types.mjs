// Popup 3-type check (12/19): opens every popup at 5 iPhone widths, measures the shell, screenshots it.
// Run: PW=<playwright> HARNESS=$PWD/tests/e2e/harness.mjs JK_PORT=<port> TAG=before|after node cap.mjs
const { startServer, stopServer, launch, close, phone, wk, ex, days } = await import(process.env.HARNESS);
import fs from 'fs';
const TAG = process.env.TAG || 'after';
const OUT = `/home/roni/agent/artifacts/jacked-popups-20261219/${TAG}`; fs.mkdirSync(OUT, { recursive: true });
const SIZES = [[375, 667], [393, 852], [402, 874], [420, 912], [440, 956]];
const SHEET = 'sheet', DROP = 'dropdown', WIN = 'window';
const P = [
  ['qsModal', SHEET, `openQS()`], ['crModal', SHEET, `openCR()`], ['ceModal', SHEET, `openCE()`],
  ['aeModal', SHEET, `openCR();openAEModal('routine')`], ['wdModal', SHEET, `openWD(HID)`], ['weModal', SHEET, `openWE(HID)`],
  ['vnModal', SHEET, `openVN()`], ['cardOrderModal', SHEET, `sp('metrics');openCardOrder()`], ['routineOrderModal', SHEET, `sp('routines');openRoutineOrder()`],
  ['fpModal', SHEET, `sp('leaderboard');openFriend('@tester')`], ['fbModal', SHEET, `om('fbModal')`], ['exInfoModal', SHEET, `openExInfo('Barbell_Squat')`],
  ['profModal', SHEET, `openProf()`], ['pcModal', SHEET, `openPlate()`], ['afModal', SHEET, `sp('leaderboard');openAF()`],
  ['dayModal', SHEET, `openDay('2026-12-03')`], ['achModal', SHEET, `om('achModal')`],
  ['fsModal', SHEET, `showFinishSummary({name:'Push Day',dur:'45:00',ts:12,vol:9000,prList:[{name:'Bench',val:'165 lb'}],sugList:[],progressNotes:[],unlocks:[],ids:[]})`],
  ['reorderModal', SHEET, `startRW('rc1');setTimeout(()=>openReorder(),300)`],
  ['rMenuModal', DROP, `sp('routines');mgOpen('rt','chest');setTimeout(()=>openRMenu('rc1'),120)`],
  ['actMenu', DROP, `openActMenu('Barbell Squat',[{id:'a',label:'Edit',fn(){}},{id:'b',label:'Delete',del:1,fn(){}}])`],
  ['confirmModal', WIN, `showConfirm('Delete this routine? Its history stays.')`], ['cloudPromptModal', WIN, `om('cloudPromptModal')`],
  ['authGate', WIN, `om('authGate')`], ['avLightbox', WIN, `om('avLightbox')`],
];
await startServer(); await launch();
const hist = days('2026-12-01', 18).filter((_, i) => i % 2 === 0).map((d, i) => wk(d, [ex('Barbell Bench Press', [[135, 8], [155, 6], [165, 5]]), ex('Barbell Squat', [[185, 5], [205, 5]])], { pr: i === 2 }));
const rows = [], fails = [];
try {
  for (const [w, h] of SIZES) {
    const { page, ctx } = await phone({ width: w, height: h, seed: { hist }, now: new Date('2026-12-19T12:00:00-07:00') });
    await page.waitForFunction(() => typeof dbLoaded !== 'undefined' && dbLoaded, null, { timeout: 30000 }).catch(() => {});
    await page.evaluate(() => { const ch = allDB.map(e => byId(e.id)).filter(e => muscleGroup(e.muscle) === 'chest');
      localStorage.setItem('jk_routines', JSON.stringify([{ id: 'rc1', name: 'Push Day', desc: 'Chest', exercises: ch.slice(0, 4).map(e => e.id) }])); });
    await page.reload(); await page.waitForFunction(() => typeof dbLoaded !== 'undefined' && dbLoaded, null, { timeout: 30000 }).catch(() => {});
    const hid = await page.evaluate(() => JSON.parse(localStorage.getItem('jk_hist'))[0].id);
    for (const [id, type, js] of P) {
      await page.evaluate(() => { while (typeof closeTopPopup === 'function' && closeTopPopup()) {} document.querySelectorAll('.mo.open').forEach(m => m.classList.remove('open')); });
      await page.evaluate(js => { setTimeout(() => { try { (0, eval)(js); } catch (e) { console.error(e); } }, 0); }, js.replace('HID', JSON.stringify(hid)));
      await page.waitForTimeout(id === 'reorderModal' || id === 'rMenuModal' ? 900 : 650);
      const m = await page.evaluate(id => {
        const mo = document.getElementById(id); if (!mo || !mo.classList.contains('open')) return null;
        const md = mo.querySelector('.md') || mo.querySelector('img'); const r = md.getBoundingClientRect(), s = getComputedStyle(md), ms = getComputedStyle(mo);
        const vis = el => el && el.getClientRects().length && getComputedStyle(el).display !== 'none' && getComputedStyle(el).visibility !== 'hidden';
        const x = [...mo.querySelectorAll('.cb')].find(vis), xr = x && x.getBoundingClientRect(), t = md.querySelector('.mh .mt'), tr = vis(t) && t.getBoundingClientRect();
        return { cls: mo.className, left: Math.round(r.left), right: Math.round(innerWidth - r.right), bottomGap: Math.round(mo.getBoundingClientRect().bottom - r.bottom),
          w: Math.round(r.width), radius: s.borderTopLeftRadius, radiusB: s.borderBottomLeftRadius, padL: s.paddingLeft, handle: !!vis(md.querySelector('.drag-handle')),
          x: !!x, xRight: xr ? Math.round(innerWidth - xr.right) : null, xTop: xr ? Math.round(xr.top - r.top) : null, titleLeft: tr ? Math.round(tr.left - r.left) : null,
          backdrop: ms.backgroundColor, blur: ms.backdropFilter };
      }, id);
      const shot = `${OUT}/${id}-${w}.png`; await page.screenshot({ path: shot });
      const row = { id, type, w, ...(m || { missing: true }) }; rows.push(row);
      if (TAG !== 'after' || !m) { if (!m && TAG === 'after') fails.push(`${id}@${w}: did not open`); continue; }
      const bad = [];
      if (type === SHEET) { if (m.left !== 0 || m.right !== 0) bad.push('not full width'); if (m.bottomGap > 1) bad.push('not on bottom'); if (m.radius !== '24px' || m.radiusB !== '0px') bad.push('radius ' + m.radius);
        if (m.padL !== '20px') bad.push('pad ' + m.padL); if (!m.handle) bad.push('no handle'); if (m.x && !(id === 'aeModal')) bad.push('X shown'); if (m.blur.indexOf('blur') < 0) bad.push('no blur'); }
      if (type === DROP) { if (!/pop/.test(m.cls)) bad.push('not pop'); if (m.radius !== '16px') bad.push('radius ' + m.radius); if (m.w !== 236) bad.push('w ' + m.w); if (m.x) bad.push('X shown'); }
      if (type === WIN && id !== 'avLightbox') { if (m.left < 20 || m.right < 20) bad.push(`margin ${m.left}/${m.right}`); if (m.radius !== '20px' || m.radiusB !== '20px') bad.push('radius'); if (m.padL !== '24px') bad.push('pad ' + m.padL);
        if (id !== 'authGate' && !m.x) bad.push('no X'); if (m.titleLeft !== null && m.titleLeft !== 25) bad.push('title x ' + m.titleLeft); if (m.blur.indexOf('blur') < 0) bad.push('no blur'); }
      if (type === WIN && id === 'avLightbox' && !m.x) bad.push('no X');
      if (bad.length) fails.push(`${id}@${w}: ${bad.join(', ')}`);
    }
    await ctx.close();
  }
} finally { await close(); await stopServer(); }
fs.writeFileSync(`${OUT}/measure.json`, JSON.stringify(rows, null, 1));
console.log(`${TAG}: ${rows.length} popup opens, ${rows.filter(r => r.missing).length} missing`);
if (TAG === 'after') { console.log(fails.length ? 'FAIL\n' + fails.join('\n') : 'PASS: every popup matches its type at all 5 widths'); }
