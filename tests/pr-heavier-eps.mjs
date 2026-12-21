// prHeavier (backup merge, jk_prs) uses the same W_EPS rule as commitPRs/beatsW (2026-12-20): two weights within
// W_EPS kg are the same weight, more reps wins. Pulls the real PWA source and checks the Swift twin matches.
// Run: node tests/pr-heavier-eps.mjs
import fs from 'fs'; import vm from 'vm';
const html = fs.readFileSync(new URL('../jacked-pwa/index.html', import.meta.url), 'utf8');
const merge = fs.readFileSync(new URL('../ios/Jacked/Data/BackupMerge.swift', import.meta.url), 'utf8');
const wlog = fs.readFileSync(new URL('../ios/Jacked/Data/WorkoutLog.swift', import.meta.url), 'utf8');
const line = n => { const m = html.match(new RegExp(`^(const ${n}\\s*=.*|function ${n}\\(.*)$`, 'm')); if (!m) throw new Error('missing ' + n); return m[0]; };
const ctx = {}; vm.createContext(ctx);
vm.runInContext(['W_EPS', 'sameW', 'beatsW', 'prHeavier'].map(line).join('\n') + '\nglobalThis.__p=prHeavier;globalThis.__e=W_EPS;', ctx);
const H = ctx.__p, P = (weight, reps) => ({ weight, reps });
let fail = 0; const check = (n, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + n); if (!ok) fail++; };
check('rounded copy (102.06x5) loses to same lift typed today with more reps (102.0584x8)', H(P(102.0584, 8), P(102.06, 5)) === true);
check('a hair more weight with fewer reps does not win (102.06x5 vs 102.0584x8)', H(P(102.06, 5), P(102.0584, 8)) === false);
check('equal weight, equal reps: no swap', H(P(100, 5), P(100, 5)) === false);
check('clearly heavier wins even with fewer reps', H(P(100.02, 1), P(100, 10)) === true);
check('clearly lighter never wins on reps', H(P(99.98, 20), P(100, 1)) === false);
check('missing current record: any record wins', H(P(50, 1), undefined) === true);
check('missing weight/reps count as 0', H({}, {}) === false && H(P(0, 3), {}) === true);
const swiftEps = s => { const m = s.match(/static let wEps = ([0-9.]+)/); return m ? +m[1] : NaN; };
check('Swift BackupMerge.wEps == PWA W_EPS', swiftEps(merge) === ctx.__e);
check('Swift WorkoutMath.wEps == PWA W_EPS', swiftEps(wlog) === ctx.__e);
check('Swift prHeavier compares with wEps tolerance', /static func prHeavier[\s\S]{0,200}abs\(nw - cw\) < wEps \? jsNum\(n\?\["reps"\]\) > jsNum\(c\?\["reps"\]\) : nw > cw/.test(merge));
console.log(fail ? fail + ' FAILED' : 'ALL PASS'); process.exit(fail ? 1 : 0);
