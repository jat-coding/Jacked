// Parity fixtures for the Swift live-shared-workout document rules (ios/Jacked/Data/LiveDoc.swift).
// Runs the PWA's REAL liveGt / liveSeq / mergeLive / liveIn / liveOut / liveFold / liveTouch (pulled out of
// jacked-pwa/index.html, no copy) on seeded random documents, writes live-fixtures.json.
//   node live-gen.mjs [count]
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
const NOW = 1794000500000;
const ctx = { console, liveDevice: () => 'phone-test', Date: { now: () => NOW } };
vm.createContext(ctx);
vm.runInContext(['LIVE_Z', 'canonJson', 'liveGt', 'liveSeq', 'mergeLive', 'liveIn', 'liveOut', 'liveFold', 'liveTouch'].map(extract).join('\n') +
  '\nglobalThis.__f={mergeLive,liveIn,liveOut,liveFold,liveTouch,liveGt};', ctx);
const F = ctx.__f;
const clone = o => JSON.parse(JSON.stringify(o));

let seed = 20261129; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const pick = a => a[Math.floor(rnd() * a.length)], maybe = (p = 0.5) => rnd() < p;
const UDS = ['phone-a', 'phone-b', 'wear-c', 'watchos-d'];
const stamp = () => ({ u: pick([0, 1000, 2000, 2000, 3000, 4000, 5000]), ud: pick(UDS) });
const LIDS = ['x1', 'x2', 'x3', 'x4'], SIDS = ['s1', 's2', 's3', 's4', 's5', 's6'];
const EXIDS = ['Barbell_Squat', 'Pullups', 'Hammer_Curls', 'Plank'];
function genSet(sid) {
  const s = { weight: pick([0, 20, 45.36, 60, 100]), reps: pick([0, 5, 8, 10]), done: maybe(), ...stamp() };
  if (sid) s.sid = sid; if (maybe(0.2)) s.single = maybe();
  return s;
}
function genEx(lid) {
  const e = { exId: pick(EXIDS), name: 'Ex', muscle: 'legs', equip: 'barbell', assist: false, tracking: 'weight_reps', ...stamp(), sets: [] };
  if (lid) e.lid = lid;
  const sids = SIDS.filter(() => maybe(0.45)); sids.forEach(s => e.sets.push(genSet(s)));
  if (maybe(0.1)) e.sets.push(genSet(null));
  return e;
}
function genDoc() {
  const d = { v: 1, id: 'w1794000000000', name: pick(['Quick Workout', 'Push', 'Legs']), date: '2026-11-29T10:00:00.000Z', startedAt: pick([1794000000000, 1794000001000, 1794000002000, 0]),
    startedBy: pick(['phone', 'watchos', 'wear']), stamps: {}, tomb: {}, exercises: [] };
  if (maybe(0.5)) d.notes = pick(['a', 'b']);
  if (maybe(0.4)) d.swaps = Object.fromEntries(EXIDS.filter(() => maybe(0.4)).map(k => [k, pick(EXIDS)]));
  if (maybe(0.5)) d.rest = { endsAt: 1794000100000 + Math.floor(rnd() * 5) * 1000, dur: pick([60, 90]), ...stamp() };
  ['name', 'notes', 'swaps', 'order'].forEach(k => { if (maybe(0.7)) d.stamps[k] = stamp(); });
  const lids = LIDS.filter(() => maybe(0.6)); rnd() < 0.5 && lids.reverse();
  lids.forEach(l => d.exercises.push(genEx(l)));
  if (maybe(0.1)) d.exercises.push(genEx(null));
  const dead = id => maybe(0.15) && (d.tomb[id] = { ...stamp() });
  LIDS.forEach(l => { if (!lids.includes(l)) dead(l); });
  SIDS.forEach(s => { if (maybe(0.2)) d.tomb[s] = { ...stamp(), p: pick(LIDS) }; });
  return d;
}
const N = +(process.argv[2] || 500), cases = [];
for (let i = 0; i < N; i++) {
  const a = genDoc(), b = genDoc();
  const wire = F.liveOut(clone(a));
  cases.push({ name: 'case' + i, a, b, expected: {
    merge: clone(F.mergeLive(clone(a), clone(b))), mergeNullA: clone(F.mergeLive(null, clone(b))),
    out: clone(wire), roundtrip: clone(F.liveIn(clone(wire))),
    fold: clone(F.liveFold(clone(a), clone(b))), touch: F.liveTouch(clone(a)),
    gt: [F.liveGt(a.rest, b.rest), F.liveGt(b.stamps.name, a.stamps.name)] } });
}
fs.writeFileSync(path.join(here, 'live-fixtures.json'), JSON.stringify({ now: NOW, cases }));
console.log('node live', cases.length, 'cases');
