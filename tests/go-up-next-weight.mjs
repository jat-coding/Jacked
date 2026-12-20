// Go up fires from the last workout's top-weight sets and names a sensible next weight (flag 12/19, Calf Press 330x20).
// Run: node tests/go-up-next-weight.mjs
import fs from 'fs'; import vm from 'vm';
const src = fs.readFileSync(new URL('../jacked-pwa/index.html', import.meta.url), 'utf8');
const fn = name => { const i = src.indexOf(name); let d = 0, j = src.indexOf('{', i), end;
  for (let k = j; k < src.length; k++) { if (src[k] === '{') d++; else if (src[k] === '}' && --d === 0) { end = k + 1; break; } } return src.slice(i, end); };
let H = []; const LB = 2.20462;
const ctx = { Math, gH: () => H, gSet: () => ({}), wUnit: () => 'lb', effWeight: (e, s) => s.weight, bwMode: () => 'added' };
vm.createContext(ctx);
vm.runInContext('const PROGRESS_STREAK=3, REP_MIN_DEFAULT=5, REP_MAX_DEFAULT=12;\n' + ['function progMin(', 'function progMax(', 'function progressTrackable(', 'function toDisp(', 'function evaluateProgress(', 'function nextUpWeight('].map(fn).join('\n'), ctx);
let fail = 0; const check = (n, ok, v) => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (v !== undefined ? ' -> ' + v : '')); if (!ok) fail++; };
const w = (sets) => ({ exercises: [{ exId: 'calf', tracking: 'weight_reps', sets: sets.map(([lb, r]) => ({ weight: lb / LB, reps: r, done: true })) }] });
H = [w([[330, 20], [330, 18], [330, 10], [330, 15]]), w([[310, 20], [330, 20], [330, 12], [330, 15]])];
let p = ctx.evaluateProgress('calf');
check('Calf Press 310x20, 330x20, 330x12, 330x15: Go up fires after ONE workout', p.up === true);
check('next weight is a real step up, not 586.7', p.next > 330 && p.next <= 365, p.next + 'lb');
H = [w([[330, 20], [330, 20], [330, 20]])]; p = ctx.evaluateProgress('calf');
check('20 reps on every set: bigger jump, capped at +10%', p.next === 365, p.next + 'lb');
H = [w([[280, 15], [280, 12]])]; p = ctx.evaluateProgress('calf');
check('Leg Extensions 280x15: next is 290-310, not 352.5', p.up && p.next >= 285 && p.next <= 310, p.next + 'lb');
H = [w([[135, 12], [135, 10]])]; p = ctx.evaluateProgress('calf');
check('a top set under 12: no Go up yet', p.up === false);
H = [w([[95, 8], [135, 12], [135, 13]])]; p = ctx.evaluateProgress('calf');
check('a lighter warm-up set never blocks Go up', p.up === true, p.next + 'lb');
process.exit(fail ? 1 : 0);
