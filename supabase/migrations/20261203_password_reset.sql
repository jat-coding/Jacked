-- Password reset by email (jacked-reset edge function). Service-role only: RLS on, no policies,
-- all grants revoked. NOT APPLIED AUTOMATICALLY; needs Mr. Roni's go. Safe to re-run.
begin;
create table if not exists public.password_reset_tokens (
  token_hash text primary key,            -- sha256 hex; the raw token only ever lives in the email
  user_id    uuid not null references auth.users(id) on delete cascade,
  expires_at timestamptz not null,
  used_at    timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists password_reset_tokens_user on public.password_reset_tokens(user_id);
create table if not exists public.password_reset_attempts (
  id  bigint generated always as identity primary key,
  key text not null,
  at  timestamptz not null default now()
);
create index if not exists password_reset_attempts_key_at on public.password_reset_attempts(key, at);
alter table public.password_reset_tokens   enable row level security;
alter table public.password_reset_attempts enable row level security;
revoke all on public.password_reset_tokens, public.password_reset_attempts from public, anon, authenticated;
commit;
