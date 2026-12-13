// Duplicate routine (Mr. Roni, 2026-12-12). Pulls the real PWA dupRoutine() and checks deep copy, new id, editable name, original untouched.
// Run: node tests/duplicate-routine.mjs
import fs from 'fs'; import vm from 'vm';
const src = fs.readFileSync(new URL('../jacked-pwa/index.html', import.meta.url), 'utf8');
const i = src.indexOf('function dupRoutine('); let d = 0, j = src.indexOf('{', i), end;
for (let k = j; k < src.length; k++) { if (src[k] === '{') d++; else if (src[k] === '}' && --d === 0) { end = k + 1; break; } }
const ctx = { JSON, Date }; vm.createContext(ctx); vm.runInContext(src.slice(i, end), ctx);
let fail = 0; const check = (n, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + n); if (!ok) fail++; };
const orig = { id: 'r1', name: 'Chest day', desc: 'Chest', exercises: ['a', 'b', 'c'], sectionId: 's1', updatedAt: 5, extra: { x: [1] } };
const snap = JSON.stringify(orig);
const c = ctx.dupRoutine(orig, 'Upper', 'r2');
check('new id', c.id === 'r2' && orig.id === 'r1');
check('name set to the edited name', c.name === 'Upper');
check('exercises, desc, section copied', JSON.stringify(c.exercises) === '["a","b","c"]' && c.desc === 'Chest' && c.sectionId === 's1');
c.exercises.push('z'); c.extra.x.push(2);
check('deep copy: editing the copy leaves the original', JSON.stringify(orig) === snap);
check('copy gets a fresh updatedAt', c.updatedAt > 5);
check('UI wiring: Duplicate row + menu pick + prefilled "copy" name', /rMenuDup/.test(src) && /act==='dup'\?dupR\(id\)/.test(src) && /r\.name\+' copy'/.test(src));
process.exit(fail ? 1 : 0);
