// Missing custom exercise shows a name, not its raw id (flag f1797717929, Chest 2 showed cex1792882781190 / cex1797474180500).
// Pulls the real PWA byId()/histExById() and checks the history-name fallback. Run: node tests/missing-cex-name.mjs
import fs from 'fs'; import vm from 'vm';
const src = fs.readFileSync(new URL('../jacked-pwa/index.html', import.meta.url), 'utf8');
const fn = name => { const i = src.indexOf(name); let d = 0, j = src.indexOf('{', i), end;
  for (let k = j; k < src.length; k++) { if (src[k] === '{') d++; else if (src[k] === '}' && --d === 0) { end = k + 1; break; } } return src.slice(i, end); };
const store = {};
const ctx = { JSON, Map, localStorage: { getItem: k => (k in store ? store[k] : null) }, WARMUPS: [], MACHINES: [], RUNS: [], allDB: [],
  gCEx: () => JSON.parse(store.jk_cex || '[]'), gH: () => JSON.parse(store.jk_hist || '[]'), gRenameEx: () => JSON.parse(store.jk_exRename || '{}'),
  exOverride: (id, e) => e, prettyDB: n => n, mapMuscle: m => m, EQUIP_FIX: {}, dbTracking: () => 'weight_reps' };
vm.createContext(ctx);
vm.runInContext(['function exName(', 'function cexById(', 'function byId(', 'function histExById('].map(fn).join('\n')
  + '\nlet _cexMemo={raw:undefined,map:null}; let _histExMemo={raw:undefined,map:null};', ctx);
let fail = 0; const check = (n, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + n); if (!ok) fail++; };
store.jk_cex = '[]';
store.jk_hist = JSON.stringify([
  { date: '2026-11-01', exercises: [{ exId: 'cex1792882781190', name: 'Old Name', tracking: 'weight_reps', sets: [] }] },
  { date: '2026-12-17', exercises: [{ exId: 'cex1792882781190', name: 'Chest Fly (machine)', muscle: 'chest', equip: 'machine', sets: [] },
                                    { exId: 'cex1797474180500', name: 'Hammer Press', tracking: 'weight_reps', sets: [] }] }]);
check('first id resolves to its newest logged name', ctx.byId('cex1792882781190').name === 'Chest Fly (machine)');
check('second id resolves to its logged name', ctx.byId('cex1797474180500').name === 'Hammer Press');
check('muscle and equip carried from history', ctx.byId('cex1792882781190').muscle === 'chest');
check('never logged custom id shows "Custom exercise", not the id', ctx.byId('cex1799999999999').name === 'Custom exercise');
check('non-custom unknown id still humanised', ctx.byId('some_slug-x').name === 'some slug x');
store.jk_exRename = JSON.stringify({ cex1797474180500: 'My Press' });
check('rename still wins', ctx.byId('cex1797474180500').name === 'My Press');
store.jk_cex = JSON.stringify([{ id: 'cex1797474180500', name: 'Library Name' }]); store.jk_exRename = '{}';
check('library entry still wins over history', ctx.byId('cex1797474180500').name === 'Library Name');
store.jk_hist = JSON.stringify([{ exercises: [{ exId: 'cex1792882781190', name: 'Renamed Later', sets: [] }] }]);
check('memo refreshes when history changes', ctx.byId('cex1792882781190').name === 'Renamed Later');
process.exit(fail ? 1 : 0);
