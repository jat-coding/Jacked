// Push-up body-weight fraction (Mr. Roni, 2026-12-10). Run: node tests/pushup-fraction.mjs
import fs from 'fs'; import vm from 'vm';
const src = fs.readFileSync(new URL('../jacked-pwa/index.html', import.meta.url), 'utf8');
const grab = n => { const i = src.indexOf('function ' + n + '('); if (i < 0) throw new Error('missing ' + n); let d = 0, j = src.indexOf('{', i);
  for (let k = j; k < src.length; k++) { if (src[k] === '{') d++; else if (src[k] === '}' && --d === 0) return src.slice(i, k + 1); } };
const ctx = { gBW: () => 81.6466, NOT_BW_IDS: new Set() }; vm.createContext(ctx);   // 180 lb in kg
vm.runInContext('const PUSHUP_BW_FRACTION=0.5, KNEE_PUSHUP_BW_FRACTION=0.35;\n' + ['isBodyweightEx', 'bwMode', 'bwCapable', 'bwFraction', 'effWeight', 'listedWeight'].map(grab).join('\n'), ctx);
let fail = 0; const lb = x => x * 2.20462; const near = (a, b) => Math.abs(a - b) < 0.1;
const check = (n, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + n); if (!ok) fail++; };
const ex = (name, o = {}) => ({ exId: name.replace(/ /g, '_'), name, equip: 'body only', tracking: 'bodyweight_reps', ...o });
const e = (x, w = 0) => lb(ctx.effWeight(x, { weight: w }));
check('push-ups 180 lb -> 90 lb', near(e(ex('Pushups')), 90));
check('knee push-ups -> 63 lb', near(e(ex('Knee Push-Ups')), 63));
check('feet-elevated push-ups -> 90 lb', near(e(ex('Push-Ups With Feet Elevated')), 90));
check('weighted push-up adds on top of 90', near(e({ ...ex('Pushups'), bwMode: 'added' }, 25 / 2.20462), 115));
check('pull-ups unchanged 180', near(e(ex('Pullups')), 180));
check('dips unchanged 180', near(e(ex('Dips - Triceps Version')), 180));
check('handstand push-ups unchanged', near(e(ex('Handstand Push-Ups')), 180));
check('bench untouched', near(lb(ctx.effWeight({ exId: 'Bench', name: 'Bench Press', equip: 'barbell', tracking: 'weight_reps', sets: [] }, { weight: 100 })), 100 * 2.20462));
const l = (x, w = 0) => lb(ctx.listedWeight(x, { weight: w }));
check('push-ups listed weight stays 180 (max reported 90)', near(l(ex('Pushups')), 180) && near(e(ex('Pushups')), 90));
check('knee push-ups listed 180', near(l(ex('Knee Push-Ups')), 180));
check('weighted push-up listed 180+25', near(l({ ...ex('Pushups'), bwMode: 'added' }, 25 / 2.20462), 205));
check('pull-ups listed 180', near(l(ex('Pullups')), 180));
process.exit(fail ? 1 : 0);
