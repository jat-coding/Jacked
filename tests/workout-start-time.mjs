// startedAt/endedAt on history records (Mr. Roni, 2026-12-11). Pulls the real histFillTimes/startedLabel from the PWA.
// Run: node tests/workout-start-time.mjs
import fs from 'fs'; import vm from 'vm';
const src = fs.readFileSync(new URL('../jacked-pwa/index.html', import.meta.url), 'utf8');
const grab = n => { const i = src.indexOf('function ' + n + '('); if (i < 0) throw new Error('missing ' + n); let d = 0, j = src.indexOf('{', i);
  for (let k = j; k < src.length; k++) { if (src[k] === '{') d++; else if (src[k] === '}' && --d === 0) return src.slice(i, k + 1); } };
const ctx = {}; vm.createContext(ctx); vm.runInContext(['histFillTimes', 'startedLabel'].map(grab).join('\n'), ctx);
let fail = 0; const check = (n, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + n); if (!ok) fail++; };
const t0 = new Date(2026, 11, 1, 18, 42).getTime();
const w = { date: new Date(t0).toISOString(), duration: '45:30' };
check('old record backfilled, marked estimated', ctx.histFillTimes(w) && w.startedAt === t0 && w.endedAt === t0 + 2730000 && w.timesEst === true);
check('idempotent', ctx.histFillTimes(w) === false);
const d = { date: '2026-12-01', duration: '10:00' };
check('day-only date stays empty', !ctx.histFillTimes(d) && d.startedAt === undefined);
const x = { date: new Date(t0).toISOString(), duration: '—' };
ctx.histFillTimes(x); check('no duration -> start only', x.startedAt === t0 && x.endedAt === undefined);
const real = { startedAt: t0, endedAt: t0 + 1000, date: 'x' };
check('real record untouched', !ctx.histFillTimes(real) && !real.timesEst);
check('label', /^Started 6:42\s?PM$/.test(ctx.startedLabel(w)) && ctx.startedLabel({}) === '');
check('finish record saves both fields', /startedAt:Math\.round\(startTs\|\|endTs\), endedAt:Math\.round\(endTs\)/.test(src));
process.exit(fail ? 1 : 0);
