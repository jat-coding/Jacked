// Password reset by email. Two actions on one endpoint (jacked-reset):
//   {action:"request", identifier}      identifier = real email or @username
//   {action:"confirm", token, password}
// Properties (APP_STORE_READINESS #21):
//  - No account enumeration: "request" answers {status:"ok"} for unknown ids, ids with no email,
//    unclaimed profiles and per-account throttling alike. Only the caller's own IP can get
//    "rate_limited", which says nothing about the account.
//  - Token: 32 random bytes, only its SHA-256 is stored, 30 min expiry, single use (atomic consume),
//    a newer request voids older tokens.
//  - Password rule matches jacked-auth: 8-72 chars.
export type Target = { user_id: string; email: string; code: string };

export interface Store {
  // Claimed profile with a real email, by email (lowercased) or by @username; null otherwise.
  findTarget(kind: "email" | "code", value: string): Promise<Target | null>;
  // Attempts recorded for `key` in the last `windowMs`.
  countAttempts(key: string, windowMs: number): Promise<number>;
  recordAttempt(key: string): Promise<void>;
  // Stores the new token hash and voids this user's earlier unused tokens.
  saveToken(hash: string, userId: string, expiresAt: Date): Promise<void>;
  // Atomically marks an unused, unexpired token used and returns its user; null if none.
  consumeToken(hash: string): Promise<string | null>;
  restoreToken(hash: string): Promise<void>;
  // true ok, "weak" refused by Auth's strength / breach rules, false failure.
  setPassword(userId: string, password: string): Promise<true | "weak" | false>;
  send(to: string, link: string, code: string): Promise<boolean>;
}

export const TOKEN_TTL_MS = 30 * 60_000;
const HOUR = 3_600_000;
export const LIMITS = { ipRequest: 10, targetRequest: 3, ipConfirm: 20 };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export function normU(s: unknown): string {
  const h = String(s ?? "").trim().replace(/^@+/, "").toLowerCase().replace(/[^a-z0-9_]/g, "");
  return h ? "@" + h : "";
}

export async function sha256Hex(s: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
export function newToken(): string {
  const b = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
// Accepts a bare token or the whole emailed link / "#reset=..." fragment.
export function extractToken(raw: unknown): string {
  const s = String(raw ?? "").trim();
  const m = s.match(/[#?&]reset=([A-Za-z0-9_-]+)/);
  return m ? m[1] : s;
}

export type Ctx = { ip: string; appUrl: string; now?: () => number };

export async function requestReset(store: Store, ctx: Ctx, body: { identifier?: unknown }) {
  const ipKey = "req-ip:" + ctx.ip;
  if ((await store.countAttempts(ipKey, HOUR)) >= LIMITS.ipRequest) return { status: "rate_limited" };
  await store.recordAttempt(ipKey);

  const raw = String(body.identifier ?? "").trim().toLowerCase();
  if (!raw || raw.length > 255) return { status: "ok" };
  const target = EMAIL_RE.test(raw) ? await store.findTarget("email", raw) : await store.findTarget("code", normU(raw));
  if (!target) return { status: "ok" };

  const tKey = "req-uid:" + target.user_id;
  if ((await store.countAttempts(tKey, HOUR)) >= LIMITS.targetRequest) return { status: "ok" };
  await store.recordAttempt(tKey);

  const token = newToken();
  await store.saveToken(await sha256Hex(token), target.user_id, new Date((ctx.now?.() ?? Date.now()) + TOKEN_TTL_MS));
  const link = `${ctx.appUrl.replace(/\/+$/, "")}/#reset=${token}`;
  try { await store.send(target.email, link, token); } catch (e) { console.error("jacked-reset send", e); }
  return { status: "ok" };
}

export async function confirmReset(store: Store, ctx: Ctx, body: { token?: unknown; password?: unknown }) {
  const ipKey = "conf-ip:" + ctx.ip;
  if ((await store.countAttempts(ipKey, HOUR)) >= LIMITS.ipConfirm) return { status: "rate_limited" };
  await store.recordAttempt(ipKey);

  const password = typeof body.password === "string" ? body.password : "";
  if (password.length < 8 || password.length > 72) return { status: "weak_password" };
  const token = extractToken(body.token);
  if (!/^[A-Za-z0-9_-]{20,128}$/.test(token)) return { status: "invalid_token" };

  const hash = await sha256Hex(token);
  const uid = await store.consumeToken(hash);
  if (!uid) return { status: "invalid_token" };
  const r = await store.setPassword(uid, password);
  if (r === true) return { status: "ok" };
  await store.restoreToken(hash); // let them retry with a stronger password
  return { status: r === "weak" ? "weak_password" : "error" };
}
