// Parity fixtures for the six launch-time PR passes (ios/Jacked/Data/LaunchRepair.swift). Runs the PWA's REAL
// repairBackExtBW, repairDipAdded, repairCardioHoldPRs, enforcePRRepairs, enforcePRResets, enforceDocumentedPRs
// (and every helper they call), pulled out of jacked-pwa/index.html, no copy, in the PWA's launch order, over seeded
// random accounts built to need each pass. Writes launchrepair-fixtures.json = [{name, raw, flags, code, expected}]
// with expected = the blob keys the passes write, plus which one-shot flags ended up set.
//   TZ=America/Denver node launchrepair-gen.mjs [count]
import fs from 'node:fs'; import vm from 'node:vm'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const html = fs.readFileSync(path.join(here, '../../../jacked-pwa/index.html'), 'utf8');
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
const names = ['S', 'gBW', 'gBWlog', 'gProf', 'dayKey', 'histClean', 'gH', 'gPR', 'gPRSug', 'gCardioPR', 'gHoldPR', 'isHold', 'isCardio', 'isWT', 'e1rm', 'prE1rm', 'mileEquiv', 'SUG_EPS', 'NOT_BW_IDS',
  'isBodyweightEx', 'bwMode', 'bwCapable', 'bwFraction', 'W_EPS', 'sameW', 'beatsW', 'noLoadSet', 'effWeight', 'SINGLE_DEFAULT_IDS', 'SINGLE_BOTH_IDS', 'DOUBLE_VOL_IDS', 'setSingle', 'IMPORTED_ID',
  'importBest', 'prBest', 'exSingleUI', 'vParts', 'vKey', 'vId', 'prWeightStep', 'sugStands', 'pruneSug', 'prImpliesMore', 'NO_PRS', 'prReplay', 'replayRecord', 'setRepairedPR', 'chHistBest',
  'setRepairedCardioPR', 'setRepairedHoldPR', 'commitHistRepair', 'BACKEXT_REPAIR_FLAG', 'wasBWAdded', 'bwOnDay', 'oldRulePRs', 'repairBackExtBW',
  'prOkAfterRepair', 'enforcePRRepairs', 'dropPreReset', 'clearPRsBefore', 'enforcePRResets', 'enforceDocumentedPRs', 'CH_REPAIR_FLAG', 'chEq', 'chStaleIds',
  'repairCardioHoldPRs', 'DIP_REPAIR_FLAG', 'DIP_FIXES', 'repairDipAdded'];
const AT = '2026-11-30T15:30:00.000Z';
const store = {};
class FDate extends Date { constructor(...a) { if (a.length) super(...a); else super(AT); } static now() { return Date.parse(AT); } }
const ctx = { localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } },
  console: { ...console, info: () => {}, warn: (...a) => { throw new Error('pass failed: ' + a.join(' ')); } }, shapeOk: () => true, storageFullWarn: () => {}, Date: FDate };
vm.createContext(ctx);
vm.runInContext("var _prMemo=null, BUILD='parity', _prDate=r=>r.date, _cardioDate=r=>r.date||r.maxDate;\n" + names.map(extract).join('\n') +
  `\nglobalThis.__launch=()=>{ repairBackExtBW(); repairDipAdded(); repairCardioHoldPRs(); enforcePRRepairs(); enforcePRResets(); enforceDocumentedPRs(); };`, ctx);
let seed = 20261130; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const pick = a => a[Math.floor(rnd() * a.length)], maybe = (p = 0.5) => rnd() < p;
const EX = [
  { exId: 'Barbell_Bench_Press_-_Medium_Grip', name: 'Bench Press (barbell)', equip: 'barbell', tracking: 'weight_reps' },
  { exId: 'Barbell_Squat', name: 'Squat (barbell)', equip: 'barbell', tracking: 'weight_reps' },
  { exId: 'Hammer_Curls', name: 'Hammer Curls (dumbbell)', equip: 'dumbbell', tracking: 'weight_reps' },
  { exId: 'Pullups', name: 'Pullups', equip: 'body only', tracking: 'weight_reps' },
  { exId: 'Dips_-_Triceps_Version', name: 'Dips', equip: 'body only', tracking: 'bodyweight_reps' },
  { exId: 'bi_assisted_pullup_machine', name: 'Assisted Pull-Up (machine)', equip: 'machine', tracking: 'weight_reps', assist: true },
  { exId: 'Hyperextensions_Back_Extensions', name: 'Hyperextensions', equip: 'body only', tracking: 'weight_reps', bwMode: 'added' },
  { exId: 'Hyperextensions_Back_Extensions', name: 'Hyperextensions', equip: 'body only', tracking: 'weight_reps' },
  { exId: 'Weighted_Pull_Ups', name: 'Weighted Pull Ups', equip: 'body only', tracking: 'weight_reps' },
  { exId: 'bi_run_outdoor', name: 'Running (outdoor)', equip: 'body only', tracking: 'distance' },
  { exId: 'bi_run_treadmill', name: 'Treadmill', equip: 'machine', tracking: 'distance' },
  { exId: 'Plank', name: 'Plank', equip: 'body only', tracking: 'duration' },
  { exId: 'Side_Plank', name: 'Side Plank', equip: 'body only', tracking: 'duration' },
  { exId: '?', name: 'Unknown', equip: '', tracking: 'weight_reps' },
];
const num = () => pick([0, 1, 2.5, 5, 8, 10, 12, 20, 22.68, 45.36, 60, 61.235, 100, 102.06, 140, 190, 200]);
const reps = () => pick([0, 1, 1, 3, 3, 5, 5, 8, 10, 12, 15]);
function genSet(ex) {
  const s = { weight: ex.tracking === 'distance' ? pick([0, 1, 2.5, 3.1, 5]) : ex.tracking === 'duration' ? pick([0, 30, 45, 60, 90, 125]) : num(),
    reps: ex.tracking === 'distance' ? pick([0, 9, 21.5, 30, 45]) : ex.tracking === 'duration' ? 0 : reps(), done: maybe(0.85) };
  if (maybe(0.2)) s.single = maybe();
  return s;
}
function genEx() {
  const b = pick(EX), e = { exId: b.exId, name: b.name, muscle: 'x', equip: b.equip, assist: !!b.assist, tracking: b.tracking, imgUrl: null, sets: [] };
  if (b.bwMode) e.bwMode = b.bwMode; else if (maybe(0.15)) e.bwMode = pick(['body', 'added', 'assist']);
  const n = 1 + Math.floor(rnd() * 4); for (let i = 0; i < n; i++) e.sets.push(genSet(e));
  return e;
}
const KEYS = ['jk_hist', 'jk_prs', 'jk_prSug', 'jk_cardioPR', 'jk_holdPR', 'jk_prRepair', 'jk_prReset', 'jk_bw', 'jk_bwlog', 'jk_prof'];
const FLAGS = { backExt: 'jacked_repairBackExt1', dip: 'jacked_repairDip1', cardioHold: 'jacked_repairCardioHold1' };
const N = +(process.argv[2] || 300), cases = []; const stat = { changedCases: 0 };
for (let i = 0; i < N; i++) {
  const hist = [], nw = 1 + Math.floor(rnd() * 9);
  for (let j = 0; j < nw; j++) {
    const imp = maybe(0.08), w = { id: imp ? 'w17000000000' + j + '_' + j : (maybe(0.1) ? 1794000000000 + j : 'w' + (1794000000000 + i * 100 + j)), name: 'W' + j,
      date: new Date(Date.UTC(2026, 6, 1 + Math.floor(rnd() * 140), Math.floor(rnd() * 24), Math.floor(rnd() * 60))).toISOString(), exercises: [] };
    if (maybe(0.55)) w.prRule = 2;
    const ne = 1 + Math.floor(rnd() * 4); for (let k = 0; k < ne; k++) w.exercises.push(genEx());
    if (maybe(0.4)) w.totalVolume = Math.round(rnd() * 20000);
    hist.push(w);
  }
  const code = maybe(0.4) ? '@jat' : '@other';
  if (code === '@jat' && maybe(0.7)) {
    const sets = [0, 1, 2, 3].map(() => ({ weight: maybe(0.85) ? 104.32636917019714 : 60, reps: pick([8, 10, 12]), done: maybe(0.9) }));
    hist.push({ id: 'w1790301227388', name: 'Chest', date: '2026-09-25T04:10:00.000Z', prRule: pick([2, undefined]), totalVolume: 12000,
      exercises: [{ exId: 'Dips_-_Chest_Version', name: 'Dips', muscle: 'chest', equip: 'body only', assist: false, tracking: 'bodyweight_reps', bwMode: 'added', imgUrl: null, sets }] });
  }
  hist.sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
  for (const k of Object.keys(store)) delete store[k];
  const bw = maybe(0.85) ? pick([70, 81.6, 95.25, 104.3]) : 0;
  store.jk_hist = JSON.stringify(hist); if (bw) store.jk_bw = JSON.stringify(bw);
  if (maybe(0.6)) store.jk_bwlog = JSON.stringify([{ d: '2026-07-20', kg: 90 }, { d: '2026-09-10', kg: 96.5 }, { d: '2026-10-25', kg: 99 }].filter(() => maybe(0.8)));
  store.jk_prof = JSON.stringify({ code, name: 'T' });
  vm.runInContext('_prMemo=null', ctx);
  const rp = vm.runInContext('prReplay()', ctx), prs = {}, sug = {}, cardio = {}, hold = {};
  hist.forEach(w => { const e = rp.get(w.id); if (!e) return;
    if (maybe(0.7)) { w.prSets = e.list.map(({ exId, ei, si, weight, reps }) => ({ exId, ei, si, weight, reps })); w.prCount = w.prSets.length + (maybe(0.15) ? 1 : 0); if (maybe(0.15) && w.prSets.length) w.prSets[0].weight += 3; }
    else if (maybe(0.5)) w.prCount = e.list.length;
    if (maybe(0.4)) w.sugSets = e.sug.map(({ exId, ei, si, weight, reps }) => ({ exId, ei, si, weight, reps }));
    e.list.forEach(p => { if (p.cardio) cardio[p.exId] = { dist: p.weight, time: p.reps, date: w.date, maxDist: p.weight, maxDate: w.date };
      else if (p.hold) hold[p.exId] = { sec: p.weight, date: w.date }; else prs[p.exId] = { weight: p.weight, reps: p.reps, date: w.date }; });
    e.sug.forEach(p => { sug[p.exId] = { weight: p.weight, reps: p.reps, date: w.date }; });
  });
  // Make every pass have work to do, some of the time.
  Object.keys(prs).forEach(id => { const r = maybe(); if (r && maybe(0.4)) prs[id] = { ...prs[id], weight: Math.max(1, prs[id].weight * pick([0.6, 0.85, 0.95, 1.2])), reps: pick([1, 3, 5]) }; if (maybe(0.15)) delete prs[id]; });
  Object.keys(cardio).forEach(id => { if (maybe(0.3)) cardio[id] = { ...cardio[id], dist: cardio[id].dist + pick([1, -0.5, 5]) }; if (maybe(0.15)) delete cardio[id]; });
  Object.keys(hold).forEach(id => { if (maybe(0.3)) hold[id] = { ...hold[id], sec: hold[id].sec + pick([20, -10, 60]) }; if (maybe(0.15)) delete hold[id]; });
  if (maybe(0.2)) cardio['bi_run_outdoor'] = { dist: 4, time: 30, date: '2026-07-01T00:00:00.000Z', maxDist: 4, maxDate: '2026-07-01T00:00:00.000Z' };
  if (maybe(0.2)) hold['Plank'] = { sec: 999, date: '2026-07-01T00:00:00.000Z' };
  if (maybe(0.2)) prs['Barbell_Squat'] = { weight: 190, reps: 3, date: hist[0].date };
  if (maybe(0.2)) sug['Barbell_Squat'] = { weight: 205, reps: 1, date: hist[0].date };
  if (maybe(0.3) && prs['Hyperextensions_Back_Extensions']) prs['Hyperextensions_Back_Extensions'] = { weight: 147, reps: 12, date: hist[0].date };
  if (maybe(0.3)) prs['Dips_-_Chest_Version'] = { weight: 208, reps: 12, date: '2026-09-25T04:10:00.000Z' };
  store.jk_hist = JSON.stringify(hist); store.jk_prs = JSON.stringify(prs); store.jk_prSug = JSON.stringify(sug);
  if (maybe(0.85)) store.jk_cardioPR = JSON.stringify(cardio); if (maybe(0.85)) store.jk_holdPR = JSON.stringify(hold);
  const ids = [...new Set(Object.keys(prs).concat(Object.keys(cardio), Object.keys(hold), ['Barbell_Squat']))];
  if (maybe(0.3)) store.jk_prReset = JSON.stringify({ [pick(ids)]: new Date(Date.UTC(2026, 7 + Math.floor(rnd() * 3), 15)).toISOString() });
  if (maybe(0.35)) { const cut = {}; ids.forEach(id => { if (maybe(0.3)) cut[id] = pick(['2026-01-01T00:00:00.000Z', '2026-09-15T00:00:00.000Z', '2027-01-01T00:00:00.000Z']); }); store.jk_prRepair = JSON.stringify(cut);
    Object.keys(prs).forEach(id => { if (maybe(0.2)) { prs[id].repaired = '2026-09-01T00:00:00.000Z'; store.jk_prs = JSON.stringify(prs); } }); }
  const flags0 = {}; Object.entries(FLAGS).forEach(([k, f]) => { flags0[k] = maybe(0.12); if (flags0[k]) store[f] = '{"build":"old"}'; });
  const raw = {}; KEYS.forEach(k => { if (k in store) raw[k] = JSON.parse(store[k]); });
  vm.runInContext('_prMemo=null', ctx);
  ctx.__launch();
  const expected = {}; KEYS.forEach(k => { if (k in store) expected[k] = JSON.parse(store[k]); });
  const flags = {}; Object.entries(FLAGS).forEach(([k, f]) => { flags[k] = f in store; });
  if (JSON.stringify(expected) !== JSON.stringify(raw)) stat.changedCases++;
  cases.push({ name: 'case' + i, raw, flags: flags0, code, expected, expectedFlags: flags });
}
fs.writeFileSync(path.join(here, 'launchrepair-fixtures.json'), JSON.stringify(cases));
// How much work the fixtures gave each pass (so a green run means something): cases where each blob key changed.
const touch = {}; cases.forEach(c => KEYS.forEach(k => { if (JSON.stringify(c.raw[k]) !== JSON.stringify(c.expected[k])) touch[k] = (touch[k] || 0) + 1; }));
console.log('node ran', cases.length, 'launches; cases changed:', stat.changedCases, 'by key:', JSON.stringify(touch));
