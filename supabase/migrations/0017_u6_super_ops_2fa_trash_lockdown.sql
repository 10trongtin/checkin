-- Migration 0017: GÓI U6 — 2FA (TOTP + backup codes), Soft-delete Registrations (Trash) (§28.4, §28.5, §28.13)

-- 1. Add TOTP columns to users
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS "totpEnabled" boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "totpSecret" text;

-- 2. Add soft-delete columns to registrations
ALTER TABLE public.registrations
  ADD COLUMN IF NOT EXISTS "deletedAt" timestamptz,
  ADD COLUMN IF NOT EXISTS "deletedBy" uuid REFERENCES public.users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS "registrations_deleted_at_idx" ON public.registrations ("deletedAt");
CREATE INDEX IF NOT EXISTS "registrations_deleted_by_idx" ON public.registrations ("deletedBy");

-- 3. Create totp_backup_codes table
CREATE TABLE IF NOT EXISTS public.totp_backup_codes (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "userId" uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  "codeHash" text NOT NULL,
  "usedAt" timestamptz,
  "createdAt" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "totp_backup_codes_user_id_idx" ON public.totp_backup_codes ("userId");

-- 4. RLS & Least-Privilege Grants for totp_backup_codes
ALTER TABLE public.totp_backup_codes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.totp_backup_codes FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.totp_backup_codes TO postgres;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'checkin_user') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.totp_backup_codes TO checkin_user;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'checkin_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.totp_backup_codes TO checkin_app;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='public' AND tablename='totp_backup_codes' AND policyname='totp_backup_codes_server_only'
  ) THEN
    CREATE POLICY "totp_backup_codes_server_only" ON public.totp_backup_codes
      FOR ALL TO PUBLIC
      USING (current_user IN ('postgres', 'checkin_app', 'checkin_user', 'service_role'))
      WITH CHECK (current_user IN ('postgres', 'checkin_app', 'checkin_user', 'service_role'));
  END IF;
END $$;
