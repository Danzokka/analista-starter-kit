-- Aplicar uma vez por ambiente antes da troca. Não apaga dados legados.
BEGIN;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS entra_identity text;
CREATE UNIQUE INDEX IF NOT EXISTS users_entra_identity_key ON public.users (entra_identity);
CREATE UNIQUE INDEX IF NOT EXISTS users_email_normalized_key ON public.users (lower(btrim(email)));
CREATE TABLE IF NOT EXISTS public.sso_sessions (
  digest text PRIMARY KEY,
  user_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  identity text NOT NULL,
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS sso_sessions_expiry ON public.sso_sessions (expires_at);
CREATE INDEX IF NOT EXISTS sso_sessions_user ON public.sso_sessions (user_id);
COMMIT;
