// Unit check for supabase/functions/jacked-reset/logic.ts against an in-memory store + stub sender.
// Run: node supabase/tests/password_reset_logic_test.mjs   (Node 22.18+ strips the TS types)
import { requestReset, confirmReset, sha256Hex, extractToken, TOKEN_TTL_MS, LIMITS } from '../functions/jacked-reset/logic.ts';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };

function fake() {
  const s = {
    profiles: [{ user_id: 'u1', email: 'a@x.com', code: '@alice' }, { user_id: 'u2', email: 'b@x.com', code: '@bob' }],
    attempts: [], tokens: new Map(), pw: {}, mails: [], now: Date.now(), weak: false,
    async findTarget(k, v) { return s.profiles.find((p) => (k === 'email' ? p.email : p.code) === v) ?? null; },
    async countAttempts(key) { return s.attempts.filter((a) => a === key).length; },
    async recordAttempt(key) { s.attempts.push(key); },
    async saveToken(h, u, exp) { for (const t of s.tokens.values()) if (t.u === u) t.used = true; s.tokens.set(h, { u, exp: exp.getTime(), used: false }); },
    async consumeToken(h) { const t = s.tokens.get(h); if (!t || t.used || t.exp <= s.now) return null; t.used = true; return t.u; },
    async restoreToken(h) { s.tokens.get(h).used = false; },
    async setPassword(u, p) { if (s.weak) return 'weak'; s.pw[u] = p; return true; },
    async send(to, link, code) { s.mails.push({ to, link, code }); return true; },
  };
  return s;
}
const ctx = (s, ip = '1.1.1.1') => ({ ip, appUrl: 'https://app.test/', now: () => s.now });
const PW = 'correct horse 9';

{ const s = fake();
  const a = await requestReset(s, ctx(s), { identifier: 'A@x.com' });
  const b = await requestReset(s, ctx(s), { identifier: 'nobody@x.com' });
  const c = await requestReset(s, ctx(s), { identifier: '@nobody' });
  ok(JSON.stringify(a) === JSON.stringify(b) && JSON.stringify(b) === JSON.stringify(c), 'known / unknown email / unknown username give identical responses');
  ok(s.mails.length === 1 && s.mails[0].to === 'a@x.com', 'only the real account was mailed');
  ok(s.mails[0].link.startsWith('https://app.test/#reset='), 'link points at the app reset fragment');
  const tok = extractToken(s.mails[0].link);
  ok(tok === s.mails[0].code, 'link token == code token');
  ok(!s.tokens.has(tok) && s.tokens.has(await sha256Hex(tok)), 'only the hash is stored');
  ok((await requestReset(s, ctx(s), { identifier: '@alice' })).status === 'ok' && s.mails.length === 2, 'username lookup mails the profile email');

  ok((await confirmReset(s, ctx(s), { token: s.mails[0].link, password: PW })).status === 'invalid_token', 'older token voided by newer request');
  ok((await confirmReset(s, ctx(s), { token: s.mails[1].code, password: 'short' })).status === 'weak_password', '7 chars rejected');
  ok((await confirmReset(s, ctx(s), { token: s.mails[1].code, password: 'x'.repeat(73) })).status === 'weak_password', '73 chars rejected');
  ok(!s.pw.u1, 'no password set by rejected attempts');
  ok((await confirmReset(s, ctx(s), { token: s.mails[1].code, password: 'x'.repeat(72) })).status === 'ok' && s.pw.u1 === 'x'.repeat(72), '72 chars accepted, password set');
  ok((await confirmReset(s, ctx(s), { token: s.mails[1].code, password: PW })).status === 'invalid_token', 'token is single-use');
  ok((await confirmReset(s, ctx(s), { token: 'garbage', password: PW })).status === 'invalid_token', 'garbage token rejected'); }

{ const s = fake(); await requestReset(s, ctx(s), { identifier: 'b@x.com' });
  s.now += TOKEN_TTL_MS + 1;
  ok((await confirmReset(s, ctx(s), { token: s.mails[0].code, password: PW })).status === 'invalid_token', 'expired token rejected'); }

{ const s = fake(); await requestReset(s, ctx(s), { identifier: 'b@x.com' }); s.weak = true;
  ok((await confirmReset(s, ctx(s), { token: s.mails[0].code, password: PW })).status === 'weak_password', 'Auth weak-password surfaces');
  s.weak = false;
  ok((await confirmReset(s, ctx(s), { token: s.mails[0].code, password: PW })).status === 'ok', 'token restored after weak-password so retry works'); }

{ const s = fake();
  for (let i = 0; i < 6; i++) await requestReset(s, ctx(s, '2.2.2.' + i), { identifier: 'a@x.com' });
  ok(s.mails.length === LIMITS.targetRequest, `per-account throttle caps mails at ${LIMITS.targetRequest}/h (silently, still "ok")`);
  const r = await requestReset(s, ctx(s, '2.2.2.9'), { identifier: 'a@x.com' });
  ok(r.status === 'ok', 'throttled account still answers ok'); }

{ const s = fake(); let last;
  for (let i = 0; i < LIMITS.ipRequest + 1; i++) last = await requestReset(s, ctx(s), { identifier: 'zzz@x.com' });
  ok(last.status === 'rate_limited', 'per-IP request throttle');
  let c; for (let i = 0; i < LIMITS.ipConfirm + 1; i++) c = await confirmReset(s, ctx(s, '9.9.9.9'), { token: 'a'.repeat(30), password: PW });
  ok(c.status === 'rate_limited', 'per-IP confirm throttle'); }

console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
