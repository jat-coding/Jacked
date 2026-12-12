// Bikes toward Cardio-Maxing at 3 bike miles = 1 run mile (Mr. Roni, 2026-12-11). Pulls the real PWA functions.
// Run: node tests/bike-cardio.mjs
import fs from 'fs'; import vm from 'vm';
const src = fs.readFileSync(new URL('../jacked-pwa/index.html', import.meta.url), 'utf8');
const grab = n => { const i = src.indexOf('function ' + n + '('); if (i < 0) throw new Error('missing ' + n); let d = 0, j = src.indexOf('{', i);
  for (let k = j; k < src.length; k++) { if (src[k] === '{') d++; else if (src[k] === '}' && --d === 0) return src.slice(i, k + 1); } };
const line = re => { const m = src.match(re); if (!m) throw new Error('missing ' + re); return m[0]; };
const ctx = {}; vm.createContext(ctx);
vm.runInContext([line(/const isImportedW=.*\n/), line(/const BIKE_IDS=.*\n/), line(/const BIKE_PER_RUN_MILE=.*\n/), ...['badgeStdId', 'mileEquiv', 'cardioEquiv'].map(grab)].join('\n'), ctx);
let fail = 0; const check = (n, ok, got) => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : ' got ' + got)); if (!ok) fail++; };
const w = { id: 'w1' };
const run = ctx.cardioEquiv({ exId: 'bi_run_outdoor' }, w, { weight: 3, reps: 21 });
for (const id of ['Bicycling', 'Bicycling_Stationary']) {
  const bike = ctx.cardioEquiv({ exId: id }, w, { weight: 9, reps: 21 });
  check(`${id}: 9 bike mi in 21:00 = 3 run mi in 21:00`, Math.abs(bike - run) < 1e-9, bike);
}
const one = ctx.cardioEquiv({ exId: 'Bicycling' }, w, { weight: 3, reps: 8 });
check('3 bike mi in 8:00 = a 1 run mile in 8:00', Math.abs(one - 8) < 1e-9, one);
check('treadmill unchanged', Math.abs(ctx.cardioEquiv({ exId: 'Running_Treadmill' }, w, { weight: 3, reps: 21 }) - run) < 1e-9);
check('custom bike not converted to a bike id', ctx.badgeStdId({ exId: 'cex9' }, w) === null);
check('bikes are in BADGE_STD.cardio', /cardio:\['bi_run_outdoor','Running_Treadmill','Jogging_Treadmill','Bicycling','Bicycling_Stationary'\]/.test(src));
check('bikes are built-in library exercises', /id:'Bicycling', name:'Cycling \(outdoor\)'/.test(src) && /id:'Bicycling_Stationary', name:'Cycling \(stationary bike\)'/.test(src));
process.exit(fail ? 1 : 0);
