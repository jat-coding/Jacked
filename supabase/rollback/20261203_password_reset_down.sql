-- Rollback for 20261203_password_reset.sql
drop table if exists public.password_reset_tokens;
drop table if exists public.password_reset_attempts;
