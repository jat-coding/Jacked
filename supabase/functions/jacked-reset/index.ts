// Deploy with verify_jwt = false (signed-out callers, publishable key).
// Secrets: RESEND_API_KEY, RESET_FROM ("Jacked <no-reply@YOURDOMAIN>"), RESET_APP_URL (PWA origin).
// RESET_SENDER=stub logs the link instead of mailing (tests only; never set in prod).
import { createClient } from "npm:@supabase/supabase-js@2";
import { confirmReset, requestReset, type Store } from "./logic.ts";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const store: Store = {
  async findTarget(kind, value) {
    const { data, error } = await admin.from("profiles").select("code,user_id,email")
      .eq(kind === "email" ? "email" : "code", value).not("user_id", "is", null).not("email", "is", null).maybeSingle();
    if (error) throw error;
    return data ? { user_id: data.user_id, email: data.email, code: data.code } : null;
  },
  async countAttempts(key, windowMs) {
    const since = new Date(Date.now() - windowMs).toISOString();
    const { count, error } = await admin.from("password_reset_attempts").select("*", { count: "exact", head: true })
      .eq("key", key).gt("at", since);
    if (error) throw error;
    return count ?? 0;
  },
  async recordAttempt(key) {
    const { error } = await admin.from("password_reset_attempts").insert({ key });
    if (error) throw error;
    // opportunistic cleanup keeps the table tiny
    await admin.from("password_reset_attempts").delete().lt("at", new Date(Date.now() - 86_400_000).toISOString());
  },
  async saveToken(hash, userId, expiresAt) {
    await admin.from("password_reset_tokens").update({ used_at: new Date().toISOString() })
      .eq("user_id", userId).is("used_at", null);
    const { error } = await admin.from("password_reset_tokens")
      .insert({ token_hash: hash, user_id: userId, expires_at: expiresAt.toISOString() });
    if (error) throw error;
  },
  async consumeToken(hash) {
    const { data, error } = await admin.from("password_reset_tokens").update({ used_at: new Date().toISOString() })
      .eq("token_hash", hash).is("used_at", null).gt("expires_at", new Date().toISOString()).select("user_id");
    if (error) throw error;
    return data?.length === 1 ? data[0].user_id : null;
  },
  async restoreToken(hash) {
    await admin.from("password_reset_tokens").update({ used_at: null }).eq("token_hash", hash);
  },
  async setPassword(userId, password) {
    const { error } = await admin.auth.admin.updateUserById(userId, { password });
    if (!error) return true;
    console.error("jacked-reset setPassword", error);
    return (error as { code?: string }).code === "weak_password" ? "weak" : false;
  },
  async send(to, link, code) {
    if (Deno.env.get("RESET_SENDER") === "stub") { console.log("STUB reset mail", to, link); return true; }
    const key = Deno.env.get("RESEND_API_KEY"), from = Deno.env.get("RESET_FROM");
    if (!key || !from) { console.error("jacked-reset: RESEND_API_KEY / RESET_FROM not configured"); return false; }
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from, to: [to], subject: "Reset your Jacked password",
        text: `Reset your Jacked password (link valid 30 minutes, works once):\n${link}\n\nIn the iPhone app choose "I have a reset code" and paste this code:\n${code}\n\nDidn't ask for this? Ignore this email; your password is unchanged.`,
        html: `<p>Reset your Jacked password. The link is valid for 30 minutes and works once.</p><p><a href="${link}">Choose a new password</a></p><p>In the iPhone app choose "I have a reset code" and paste:<br><code>${code}</code></p><p>Didn't ask for this? Ignore this email; your password is unchanged.</p>`,
      }),
    });
    if (!r.ok) console.error("jacked-reset resend", r.status, await r.text());
    return r.ok;
  },
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ status: "bad_request" }, 405);
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ status: "bad_request" }, 400); }
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
  const ctx = { ip, appUrl: Deno.env.get("RESET_APP_URL") ?? "https://jacked.example.com" };
  try {
    if (body.action === "request") return json(await requestReset(store, ctx, body));
    if (body.action === "confirm") return json(await confirmReset(store, ctx, body));
    return json({ status: "bad_request" }, 400);
  } catch (e) {
    console.error("jacked-reset", e);
    return json({ status: "error" }, 500);
  }
});
