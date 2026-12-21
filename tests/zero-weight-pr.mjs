// A done 0 kg x reps set on a weight lift never documents a PR, not even with no record yet (Mr. Roni, 2026-12-20,
// watch BOARD item 5). Bodyweight lifts keep counting at 0 kg. Runs the REAL prWeightStep / prReplay from
// jacked-pwa/index.html and checks the Swift twin (WorkoutMath.noLoadSet, prWeightStep, PRReplay) uses the same rule.
// Swift behaviour itself is covered by ios/Tests/parity (prreplay, finish, live, launchrepair, histrepair runs).
// Run: node tests/zero-weight-pr.mjs
import fs from 'fs'; import vm from 'vm';
const html = fs.readFileSync(new URL('../jacked-pwa/index.html', import.meta.url), 'utf8');
const wlog = fs.readFileSync(new URL('../ios/Jacked/Data/WorkoutLog.swift', import.meta.url), 'utf8');
const prr = fs.readFileSync(new URL('../ios/Jacked/Data/PRReplay.swift', import.meta.url), 'utf8');
function extract(name) {
  const fn = html.search(new RegExp(`^(async )?function ${name}\\(`, 'm'));
  if (fn >= 0) {
    let i = html.indexOf('{', html.indexOf(')', fn)), depth = 0;
    for (; i < html.length; i++) { const c = html[i]; if (c === '{') depth++; else if (c === '}' && --depth === 0) break; }
    return html.slice(fn, i + 1);
  }
  const at = html.search(new RegExp(`^const ${name}\\s*=`, 'm')); if (at < 0) throw new Error('not found: ' + name);
  let i = html.indexOf('=', at) + 1, depth = 0, started = false, q = null;
  for (; i < html.length; i++) {
    const c = html[i];
    if (q) { if (c === '\\') { i++; continue; } if (c === q) q = null; continue; }
    if (c === "'" || c === '"' || c === '`') { q = c; continue; }
    if ('([{'.includes(c)) { depth++; started = true; } else if (')]}'.includes(c)) depth--;
    else if ((c === ';' || c === '\n') && depth === 0 && (started || c === ';')) break;
  }
  return html.slice(at, i) + ';';
}
const names = ['S', 'gBW', 'histClean', 'gH', 'isHold', 'isCardio', 'isWT', 'e1rm', 'prE1rm', 'mileEquiv', 'SUG_EPS', 'NOT_BW_IDS',
  'isBodyweightEx', 'bwMode', 'bwCapable', 'bwFraction', 'W_EPS', 'sameW', 'beatsW', 'noLoadSet', 'effWeight', 'SINGLE_DEFAULT_IDS',
  'SINGLE_BOTH_IDS', 'DOUBLE_VOL_IDS', 'setSingle', 'IMPORTED_ID', 'importBest', 'prBest', 'prWeightStep', 'sugStands', 'NO_PRS',
  'exSingleUI', 'vParts', 'vKey', 'vId', 'prReplay'];
const store = {};
const ctx = { localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } },
  console, shapeOk: () => true, storageFullWarn: () => {} };
vm.createContext(ctx);
vm.runInContext('var _prMemo=null;\n' + names.map(extract).join('\n') + '\nglobalThis.__step=prWeightStep;globalThis.__rp=prReplay;globalThis.__nl=noLoadSet;', ctx);
const setBW = kg => { if (kg) store.jk_bw = JSON.stringify(kg); else delete store.jk_bw; vm.runInContext('_prMemo=null', ctx); };
let fail = 0; const check = (n, ok, d = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : ' ' + d)); if (!ok) fail++; };
const S = (weight, reps, done = true) => ({ weight, reps, done });
const bench = sets => ({ exId: 'Barbell_Bench_Press_-_Medium_Grip', name: 'Bench Press (barbell)', equip: 'barbell', tracking: 'weight_reps', sets });
const pull = sets => ({ exId: 'Pullups', name: 'Pullups', equip: 'body only', tracking: 'weight_reps', sets });
const dips = sets => ({ exId: 'Dips_-_Triceps_Version', name: 'Dips', equip: 'body only', tracking: 'bodyweight_reps', sets });
const hyper = sets => ({ exId: 'Hyperextensions_Back_Extensions', name: 'Hyperextensions', equip: 'body only', tracking: 'weight_reps', sets });
const doc = (ex, prev, bw = 0) => { setBW(bw); return ctx.__step(ex, prev, undefined).doc; };

// commitPRs / prWeightStep (live finish)
check('weight lift: 0 x 10 with no record documents nothing', doc(bench([S(0, 10)]), undefined) === null);
check('weight lift: 0 x 10 with a {0,0} record documents nothing', doc(bench([S(0, 10)]), { weight: 0, reps: 0 }) === null);
check('weight lift: old 0 x 5 record is not re-made as 0 x 8', doc(bench([S(0, 8)]), { weight: 0, reps: 5 }) === null);
const mix = doc(bench([S(0, 12), S(20, 5)]), undefined);
check('weight lift: a real set next to a 0 kg set still documents the real one', mix && mix.weight === 20 && mix.reps === 5 && mix.si === 1, JSON.stringify(mix));
const real = doc(bench([S(60, 5)]), { weight: 50, reps: 5 });
check('weight lift: a heavier real set still documents', real && real.weight === 60);
check('weight lift: 0 kg never beats a real record', doc(bench([S(0, 30)]), { weight: 50, reps: 5 }) === null);
check('back extension (machine weight, not bodyweight) at 0 kg is blocked', doc(hyper([S(0, 12)]), undefined) === null);
const p80 = doc(pull([S(0, 10)]), undefined, 80);
check('bodyweight pull-up at 0 kg documents at body weight', p80 && p80.weight === 80 && p80.reps === 10, JSON.stringify(p80));
const p0 = doc(pull([S(0, 10)]), undefined, 0);
check('bodyweight pull-up with no body weight entered still documents (0 x 10 kept)', p0 && p0.weight === 0 && p0.reps === 10, JSON.stringify(p0));
const d0 = doc(dips([S(0, 8)]), { weight: 0, reps: 6 }, 0);
check('bodyweight_reps dips at 0 kg: more reps still beats its record', d0 && d0.reps === 8, JSON.stringify(d0));
check('assisted / added bodyweight modes are not "no load"', !ctx.__nl({ ...pull([]), bwMode: 'added' }, 0) && !ctx.__nl({ ...dips([]), assist: true }, 0));

// prReplay (history, feeds enforceDocumentedPRs / setRepairedPR / replayRecord through docEnd)
const replay = (hist, bw = 0) => { store.jk_hist = JSON.stringify(hist); setBW(bw); return ctx.__rp(); };
const W = (id, day, exercises, extra = {}) => ({ id, name: 'W', date: `2026-07-${String(day).padStart(2, '0')}T12:00:00.000Z`, exercises, prRule: 2, ...extra });
let rp = replay([W('w1794000000001', 1, [bench([S(0, 10)])])]);
check('replay: logged 0 x 10 bench gets no PR star', rp.get('w1794000000001').n === 0);
check('replay: logged 0 x 10 bench leaves no documented record', !rp.docEnd.has('Barbell_Bench_Press_-_Medium_Grip'));
rp = replay([W('w1794000000001', 1, [bench([S(0, 10)])]), W('w1794000000002', 2, [bench([S(40, 5)])])]);
check('replay: first real set after a 0 kg one is the record', rp.docEnd.get('Barbell_Bench_Press_-_Medium_Grip').weight === 40 && rp.get('w1794000000002').n === 1);
rp = replay([W('w17000000000_0', 1, [bench([S(0, 10)])], { prRule: undefined }), W('w17000000001_1', 2, [bench([S(0, 12)])], { prRule: undefined })]);
check('replay: imported 0 kg bench keeps the star the importer counted', rp.get('w17000000000_0').n === 1 && rp.get('w17000000001_1').n === 1);
check('replay: imported 0 kg bench is never replayed into a record', !rp.docEnd.has('Barbell_Bench_Press_-_Medium_Grip'));
rp = replay([W('w17000000000_0', 1, [pull([S(0, 10)])], { prRule: undefined })]);
check('replay: imported bodyweight pull-up at 0 kg still becomes the record', (rp.docEnd.get('Pullups') || {}).reps === 10);
rp = replay([W('w1794000000003', 3, [pull([S(0, 10)])])], 0);
check('replay: logged pull-up with no body weight still documents', rp.get('w1794000000003').n === 1 && rp.docEnd.get('Pullups').reps === 10);

// Swift twin uses the same rule in the same places
check('Swift WorkoutMath.noLoadSet matches the PWA rule',
  /static func noLoadSet\(_ e: LogExercise, _ w: Double\) -> Bool \{ !\(w > 0\) && !\(bwCapable\(e\) \|\| isBodyweightEx\(e\)\) \}/.test(wlog)
  && /function noLoadSet\(ex,w\)\{ return !\(w>0\)&&!\(bwCapable\(ex\)\|\|isBodyweightEx\(ex\)\); \}/.test(html));
check('Swift prWeightStep skips no-load sets for the documented PR', /if !noLoadSet\(e, w\) && \(heavy == nil \|\| beatsW\(w, reps, heavy!\.weight, heavy!\.reps\)\)/.test(wlog));
check('Swift PRReplay import rule never records a no-load set', /if isPR && !WorkoutMath\.noLoadSet\(ex, b\.weight\) \{\s*rec\[kId\]/.test(prr));
console.log(fail ? fail + ' FAILED' : 'ALL PASS'); process.exit(fail ? 1 : 0);
