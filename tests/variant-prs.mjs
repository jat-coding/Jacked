// Variant-keyed PRs / past sets (Mr. Roni, 2026-12-02). Pure check: pulls the real vParts/vKey/vId/vPrevSets/vReseed
// source out of jacked-pwa/index.html and runs it against fixtures. Run: node tests/variant-prs.mjs
import fs from 'fs'; import vm from 'vm';
const src = fs.readFileSync(new URL('../jacked-pwa/index.html', import.meta.url), 'utf8');
const grab = n => { const i = src.indexOf('function ' + n + '('); if (i < 0) throw new Error('missing ' + n); let d = 0, j = src.indexOf('{', i);
  for (let k = j; k < src.length; k++) { if (src[k] === '{') d++; else if (src[k] === '}' && --d === 0) return src.slice(i, k + 1); } };
const ctx = { SINGLE_BOTH_IDS: new Set(['Dumbbell_Curl']), SINGLE_DEFAULT_IDS: new Set(), H: [],
  bwCapable: () => false, bwMode: () => 'body', gH: () => ctx.H,
  exSingleUI: ex => typeof ex.single === 'boolean' ? ex.single : ((ex.sets || []).length ? ex.sets[ex.sets.length - 1].single === true : false) };
vm.createContext(ctx);
vm.runInContext(['vParts', 'vKey', 'vId', 'vBase', 'vLabel', 'vPrevSets', 'vReseed'].map(grab).join('\n'), ctx);
let fail = 0; const check = (n, ok, d = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : ' ' + d)); if (!ok) fail++; };
const cable = (c, sets) => ({ exId: 'Cable_Row', equip: 'cable', tracking: 'weight_reps', cable: c, sets });
check('default pulley -> plain exId (old records keep working)', ctx.vId(cable('pulley', [])) === 'Cable_Row' && ctx.vId(cable(undefined, [])) === 'Cable_Row');
check('single cable -> its own id', ctx.vId(cable('single', [])) === 'Cable_Row~cable=single');
check('label reads well', ctx.vLabel('Cable_Row~cable=single') === 'cable: single' && ctx.vBase('Cable_Row~cable=single') === 'Cable_Row');
const S = (w, r, extra = {}) => ({ weight: w, reps: r, done: true, ...extra });
ctx.H = [{ exercises: [cable('pulley', [S(135, 9)])] }, { exercises: [cable('single', [S(40, 12)])] }, { exercises: [cable(undefined, [S(140, 8)])] }];
const live = c => cable(c, [{ weight: 0, reps: 0, done: false }]);
check('pulley ghost = latest PULLEY session (legacy no-cable counts as default)', ctx.vPrevSets(live('pulley'))[0].weight === 140);
check('single ghost = latest SINGLE session, not the heavier pulley one', ctx.vPrevSets(live('single'))[0].weight === 40);
ctx.H = [{ exercises: [cable('pulley', [S(135, 9)])] }];
check('variant with no history -> null (no cross-variant ghost)', ctx.vPrevSets(live('single')) === null);
const e = live('single'); e.sets[0].pw = 135; e.sets[0].pr = 9; ctx.vReseed(e);
check('chip switch to a variant without history clears the old ghost', e.sets[0].pw === 0 && e.sets[0].pr === 0);
const e2 = live('pulley'); ctx.vReseed(e2);
check('chip switch back reseeds 135x9', e2.sets[0].pw === 135 && e2.sets[0].pr === 9);
ctx.H = [{ exercises: [{ exId: 'Dumbbell_Curl', tracking: 'weight_reps', sets: [S(30, 10, { single: true }), S(50, 10, { single: false })] }] }];
const dc = { exId: 'Dumbbell_Curl', tracking: 'weight_reps', sets: [{ weight: 0, reps: 0, done: false, single: true }] };
check('arm: per-set attribution inside one saved session', ctx.vPrevSets(dc)[0].weight === 30);
check('arm: Single with no default flag is its own id', ctx.vId(dc) === 'Dumbbell_Curl~arm=single' && ctx.vId({ ...dc, sets: [{ single: false }] }) === 'Dumbbell_Curl');
console.log(fail ? fail + ' FAILED' : 'ALL PASS'); process.exit(fail ? 1 : 0);
