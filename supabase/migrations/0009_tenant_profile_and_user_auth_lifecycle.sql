-- ============================================================================
-- Migration 0009: Tenant registration profile, user auth lifecycle,
-- server-side sessions, one-time auth tokens, and persistent rate limits.
-- Covers SPEC FINAL §9.1, §11.1, §11.2, §12.3, §17.8, §17.11.
-- Strictly NO passwordHash column on users (§9.1, §12.3).
-- ============================================================================

-- 1. Extend public.tenants (§9.1, §17.11)
ALTER TABLE public.tenants
  ADD COLUMN IF NOT EXISTS "contactName" text,
  ADD COLUMN IF NOT EXISTS "contactPhone" text,
  ADD COLUMN IF NOT EXISTS "contactEmail" text,
  ADD COLUMN IF NOT EXISTS "address" text,
  ADD COLUMN IF NOT EXISTS "notes" text,
  ADD COLUMN IF NOT EXISTS "registrationSource" text NOT NULL DEFAULT 'MANUAL',
  ADD COLUMN IF NOT EXISTS "planStartedAt" timestamptz,
  ADD COLUMN IF NOT EXISTS "planExpiresAt" timestamptz,
  ADD COLUMN IF NOT EXISTS "allowCustomDomains" boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "maxCustomDomainsPerEvent" integer,
  ADD COLUMN IF NOT EXISTS "suspendedAt" timestamptz,
  ADD COLUMN IF NOT EXISTS "suspendedBy" uuid REFERENCES public.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS "suspendedReason" text;

CREATE INDEX IF NOT EXISTS "tenants_suspended_by_idx"
  ON public.tenants ("suspendedBy");

CREATE INDEX IF NOT EXISTS "tenants_plan_expires_at_idx"
  ON public.tenants ("planExpiresAt");

-- 2. Enum & columns for public.users (§9.1, §11.1, §12.3)
DO $$ BEGIN
  CREATE TYPE public.user_invite_state AS ENUM ('PENDING', 'ACCEPTED', 'EXPIRED', 'FAILED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS "phone" text,
  ADD COLUMN IF NOT EXISTS "avatarUrl" text,
  ADD COLUMN IF NOT EXISTS "inviteState" public.user_invite_state NOT NULL DEFAULT 'ACCEPTED',
  ADD COLUMN IF NOT EXISTS "inviteExpiresAt" timestamptz,
  ADD COLUMN IF NOT EXISTS "mustChangePassword" boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "passwordChangedAt" timestamptz,
  ADD COLUMN IF NOT EXISTS "failedLoginCount" integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "lockedUntilAt" timestamptz,
  ADD COLUMN IF NOT EXISTS "createdBy" uuid REFERENCES public.users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS "users_created_by_idx"
  ON public.users ("createdBy");

CREATE INDEX IF NOT EXISTS "users_invite_state_idx"
  ON public.users ("inviteState");

-- 3. Active user sessions for device listing & immediate revocation (§11.2, §12.3, §17.8)
CREATE TABLE IF NOT EXISTS public.user_sessions (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "userId" uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  "tenantId" uuid REFERENCES public.tenants(id) ON DELETE CASCADE,
  "userAgent" text,
  "ip" text,
  "lastActiveAt" timestamptz NOT NULL DEFAULT now(),
  "expiresAt" timestamptz NOT NULL,
  "revokedAt" timestamptz,
  "revokeReason" text,
  "createdAt" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "user_sessions_user_id_idx"
  ON public.user_sessions ("userId");

CREATE INDEX IF NOT EXISTS "user_sessions_tenant_id_idx"
  ON public.user_sessions ("tenantId");

CREATE INDEX IF NOT EXISTS "user_sessions_expires_at_idx"
  ON public.user_sessions ("expiresAt");

-- 4. One-time auth tokens (48h invite, 1h password reset, 24h email change)
DO $$ BEGIN
  CREATE TYPE public.auth_token_purpose AS ENUM ('INVITE', 'PASSWORD_RESET', 'EMAIL_CHANGE');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS public.auth_tokens (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "userId" uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  "purpose" public.auth_token_purpose NOT NULL,
  "tokenHash" text NOT NULL UNIQUE,
  "targetEmail" text,
  "expiresAt" timestamptz NOT NULL,
  "usedAt" timestamptz,
  "revokedAt" timestamptz,
  "createdBy" uuid REFERENCES public.users(id) ON DELETE SET NULL,
  "createdAt" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "auth_tokens_user_id_idx"
  ON public.auth_tokens ("userId");

CREATE INDEX IF NOT EXISTS "auth_tokens_created_by_idx"
  ON public.auth_tokens ("createdBy");

CREATE INDEX IF NOT EXISTS "auth_tokens_purpose_idx"
  ON public.auth_tokens ("purpose");

-- 5. Persistent auth rate limits for forgot-password / auth endpoints (§11.2, API #35)
CREATE TABLE IF NOT EXISTS public.auth_rate_limits (
  "key" text PRIMARY KEY,
  "count" integer NOT NULL DEFAULT 1,
  "resetAt" timestamptz NOT NULL,
  "updatedAt" timestamptz NOT NULL DEFAULT now()
);

-- 6. RLS & Least-Privilege Grants (§9.2, §12.6)
ALTER TABLE public.user_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auth_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auth_rate_limits ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.user_sessions FROM anon, authenticated;
REVOKE ALL ON public.auth_tokens FROM anon, authenticated;
REVOKE ALL ON public.auth_rate_limits FROM anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_sessions TO postgres;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.auth_tokens TO postgres;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.auth_rate_limits TO postgres;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'checkin_user') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_sessions TO checkin_user;
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.auth_tokens TO checkin_user;
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.auth_rate_limits TO checkin_user;
  END IF;
END $$;

DROP POLICY IF EXISTS "user_sessions_server_only" ON public.user_sessions;
CREATE POLICY "user_sessions_server_only" ON public.user_sessions
  FOR ALL TO PUBLIC
  USING (current_user IN ('postgres', 'checkin_user', 'service_role'))
  WITH CHECK (current_user IN ('postgres', 'checkin_user', 'service_role'));

DROP POLICY IF EXISTS "auth_tokens_server_only" ON public.auth_tokens;
CREATE POLICY "auth_tokens_server_only" ON public.auth_tokens
  FOR ALL TO PUBLIC
  USING (current_user IN ('postgres', 'checkin_user', 'service_role'))
  WITH CHECK (current_user IN ('postgres', 'checkin_user', 'service_role'));

DROP POLICY IF EXISTS "auth_rate_limits_server_only" ON public.auth_rate_limits;
CREATE POLICY "auth_rate_limits_server_only" ON public.auth_rate_limits
  FOR ALL TO PUBLIC
  USING (current_user IN ('postgres', 'checkin_user', 'service_role'))
  WITH CHECK (current_user IN ('postgres', 'checkin_user', 'service_role'));
