// Forgot-password flow end to end in the real PWA UI. The page's SUPA.functions.invoke is wired
// over HTTP to a local server that runs the REAL jacked-reset logic.ts (rate limit, token hash,
// expiry, single use, 8-72 rule) against an in-memory store and a stub mail sender, so the whole
// request -> email link -> new password -> old password rejected path is exercised without Resend.
import http from 'http';
import { requestReset, confirmReset } from '../../supabase/functions/jacked-reset/logic.ts';
import { phone, check } from './harness.mjs';

function backend() {
  const s = {
    profiles: [{ user_id: 'u1', email: 'alice@example.com', code: '@alice' }],
    attempts: [], tokens: new Map(), passwords: { u1: 'old-password-1' }, mails: [],
    async findTarget(k, v) { return s.profiles.find(p => (k === 'email' ? p.email : p.code) === v) ?? null; },
    async countAttempts(key) { return s.attempts.filter(a => a === key).length; },
    async recordAttempt(key) { s.attempts.push(key); },
    async saveToken(h, u, exp) { for (const t of s.tokens.values()) if (t.u === u) t.used = true; s.tokens.set(h, { u, exp: exp.getTime(), used: false }); },
    async consumeToken(h) { const t = s.tokens.get(h); if (!t || t.used || t.exp <= Date.now()) return null; t.used = true; return t.u; },
    async restoreToken(h) { s.tokens.get(h).used = false; },
    async setPassword(u, p) { s.passwords[u] = p; return true; },
    async send(to, link, code) { s.mails.push({ to, link, code }); return true; },
  };
  const srv = http.createServer((req, res) => {
    const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' };
    if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
    let b = ''; req.on('data', d => b += d); req.on('end', async () => {
      const body = JSON.parse(b || '{}'); const ctx = { ip: '127.0.0.1', appUrl: 'http://127.0.0.1:8765/index.html' };
      const out = body.action === 'request' ? await requestReset(s, ctx, body) : await confirmReset(s, ctx, body);
      res.writeHead(200, { ...cors, 'Content-Type': 'application/json' }); res.end(JSON.stringify(out));
    });
  });
  return new Promise(r => srv.listen(0, '127.0.0.1', () => r({ s, srv, port: srv.address().port })));
}

async function wire(page, port) {
  await page.evaluate(port => {
    SUPA = { functions: { invoke: async (name, { body }) => {
      const r = await fetch(`http://127.0.0.1:${port}/${name}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      return { data: await r.json(), error: null };
    } } };
  }, port);
}
const toasts = page => page.evaluate(() => [...document.querySelectorAll('.toast')].map(t => t.textContent).join(' | '));

async function forgotPassword() {
  const { s, srv, port } = await backend();
  try {
    const { page, ctx, errors } = await phone({});
    await page.evaluate(() => { localStorage.removeItem('jk_prof'); checkOnboarding(); });
    await wire(page, port);
    check('forgot: login form shows a "Forgot password?" link', await page.locator('#ob0 #forgotLink').isVisible());
    await page.locator('#forgotLink').click();
    check('forgot: link opens the reset step (#ob2)', await page.evaluate(() => document.getElementById('ob2').classList.contains('active') && !document.getElementById('ob0').classList.contains('active')));

    await page.fill('#rsUser', 'nobody@example.com'); await page.locator('#rsAskBtn').click();
    await page.waitForFunction(() => document.getElementById('rsSet').style.display === 'block');
    const unknownToast = await toasts(page);
    check('forgot: unknown email gets the same neutral message and no mail is sent', /If that account has an email/.test(unknownToast) && s.mails.length === 0, unknownToast);

    await page.evaluate(() => obShowReset());
    await page.fill('#rsUser', 'alice@example.com'); await page.locator('#rsAskBtn').click();
    await page.waitForFunction(() => document.getElementById('rsSet').style.display === 'block');
    check('forgot: known email: same message as unknown (no enumeration)', (await toasts(page)).includes('If that account has an email'));
    check('forgot: exactly one mail went to the account email', s.mails.length === 1 && s.mails[0].to === 'alice@example.com');
    const link = s.mails[0].link;

    // Open the emailed link: new-password step, even on a device that is signed in.
    const page2 = (await phone({})); await wire(page2.page, port);
    await page2.page.evaluate(h => { location.hash = h; checkOnboarding(); }, new URL(link).hash);
    check('link: opens straight to the new-password step over the app', await page2.page.evaluate(() => document.getElementById('onboarding').style.display === 'flex' && document.getElementById('rsSet').style.display === 'block' && document.getElementById('rsTokWrap').style.display === 'none'));
    await page2.page.fill('#rsPw', 'short'); await page2.page.fill('#rsPw2', 'short'); await page2.page.locator('#rsSetBtn').click();
    check('link: 5-char password blocked client-side', /at least 8/.test(await page2.page.textContent('#rsSetMsg')) && !('u1x' in s.passwords) && s.passwords.u1 === 'old-password-1');
    await page2.page.fill('#rsPw', 'brand-new-pass-9'); await page2.page.fill('#rsPw2', 'brand-new-pass-9'); await page2.page.locator('#rsSetBtn').click();
    await page2.page.waitForFunction(() => document.getElementById('onboarding').style.display === 'none');
    check('link: password actually changed on the server', s.passwords.u1 === 'brand-new-pass-9', s.passwords.u1);
    check('link: hash cleared after success', !(await page2.page.evaluate(() => location.hash)).includes('reset='));

    // Single use: replaying the same link fails with a clear message.
    const page3 = (await phone({})); await wire(page3.page, port);
    await page3.page.evaluate(h => { location.hash = h; checkOnboarding(); }, new URL(link).hash);
    await page3.page.fill('#rsPw', 'another-pass-77'); await page3.page.fill('#rsPw2', 'another-pass-77'); await page3.page.locator('#rsSetBtn').click();
    await page3.page.waitForFunction(() => document.getElementById('rsSetMsg').textContent.length > 0);
    check('replay: used link is refused with an expired/used message', /expired or was already used/.test(await page3.page.textContent('#rsSetMsg')));
    check('replay: password unchanged by the replay', s.passwords.u1 === 'brand-new-pass-9');

    // Manual paste path (what the iPhone app does too): paste full link into the code field.
    await page.evaluate(() => obShowReset()); await page.fill('#rsUser', '@alice'); await page.locator('#rsAskBtn').click();
    await page.waitForFunction(() => document.getElementById('rsTokWrap').style.display === 'block');
    await page.fill('#rsTok', s.mails[1].link); await page.fill('#rsPw', 'pasted-flow-pass-5'); await page.fill('#rsPw2', 'pasted-flow-pass-5'); await page.locator('#rsSetBtn').click();
    await page.waitForFunction(() => document.getElementById('ob0').classList.contains('active'));
    check('paste path: username request mails, pasted link sets the password, back on log-in', s.passwords.u1 === 'pasted-flow-pass-5');
    check('no page errors', errors.length === 0 && page2.errors.length === 0 && page3.errors.length === 0, [...errors, ...page2.errors, ...page3.errors].join(' | '));
    await ctx.close(); await page2.ctx.close(); await page3.ctx.close();
  } finally { srv.close(); }
}

export const PASSWORD_RESET_SUITES = [forgotPassword];
