-- psql -X -v ON_ERROR_STOP=1 -v uid=... -v tenant=... -v oid=... -f scripts/link-entra.sql
-- Conferir o titular e o papel local antes de executar.
BEGIN;
CREATE TEMP TABLE link_input ON COMMIT DROP AS
  SELECT :'uid'::text AS uid, :'tenant'::uuid::text || ':' || :'oid'::uuid::text AS identity;
DO $$
BEGIN
  UPDATE public.users u SET entra_identity = i.identity, status = 'active',
    invite_token = NULL, invite_expires_at = NULL
  FROM link_input i WHERE u.id = i.uid AND u.status IN ('active', 'invited')
    AND (u.entra_identity IS NULL OR u.entra_identity = i.identity);
  IF NOT FOUND THEN RAISE EXCEPTION 'Conta inexistente, suspensa ou vinculada a outra identidade'; END IF;
END $$;
COMMIT;
