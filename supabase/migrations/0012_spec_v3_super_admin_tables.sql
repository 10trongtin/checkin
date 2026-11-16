-- ============================================================================
-- Migration 0012: SPEC v3 Super Admin Tables & Event Cancelled Support
-- Covers:
-- - event_status += 'CANCELLED', events."cancelledReason"
-- - support_tickets, login_history, feature_flags, tenant_data_requests
-- - v3 compatibility columns on tenant_announcements
-- Note: Zero DROP statements; purely additive forward-only migration.
-- ============================================================================

-- 1. Extend event_status enum with 'CANCELLED' & add events."cancelledReason"
ALTER TYPE public.event_status ADD VALUE IF NOT EXISTS 'CANCELLED';

ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS "cancelledReason" text;

UPDATE public.events
SET "cancelledReason" = "cancelReason"
WHERE "cancelledReason" IS NULL AND "cancelReason" IS NOT NULL;

-- 2. Extend tenant_announcements with v3 spec columns while preserving 0010 compatibility
ALTER TABLE public.tenant_announcements
  ADD COLUMN IF NOT EXISTS "tenantId" uuid REFERENCES public.tenants(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS "planTarget" text,
  ADD COLUMN IF NOT EXISTS "body" text;

UPDATE public.tenant_announcements
SET
  "tenantId" = COALESCE("tenantId", "targetTenantId"),
  "planTarget" = COALESCE("planTarget", "targetPlanKey"),
  "body" = COALESCE("body", "content")
WHERE "tenantId" IS NULL OR "planTarget" IS NULL OR "body" IS NULL;

CREATE INDEX IF NOT EXISTS "tenant_announcements_tenant_id_v3_idx"
  ON public.tenant_announcements ("tenantId");

-- 3. Create v3 enums safely
DO $$ BEGIN
  CREATE TYPE public.support_ticket_status AS ENUM ('OPEN', 'IN_PROGRESS', 'RESOLVED');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.data_request_type AS ENUM ('EXPORT', 'DELETE');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.data_request_status AS ENUM ('PENDING', 'APPROVED', 'EXECUTED', 'REJECTED');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- 4. support_tickets (SPEC v3 §9.1 / §10.8 Nhóm 8)
CREATE TABLE IF NOT EXISTS public.support_tickets (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "tenantId" uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  "title" text NOT NULL,
  "content" text NOT NULL,
  "status" public.support_ticket_status NOT NULL DEFAULT 'OPEN',
  "createdBy" uuid REFERENCES public.users(id) ON DELETE SET NULL,
  "resolvedBy" uuid REFERENCES public.users(id) ON DELETE SET NULL,
  "resolvedAt" timestamptz,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "support_tickets_tenant_id_idx" ON public.support_tickets ("tenantId");
CREATE INDEX IF NOT EXISTS "support_tickets_created_by_idx" ON public.support_tickets ("createdBy");
CREATE INDEX IF NOT EXISTS "support_tickets_resolved_by_idx" ON public.support_tickets ("resolvedBy");

-- Migrate any existing rows from support_requests into support_tickets idempotently
INSERT INTO public.support_tickets ("id", "tenantId", "title", "content", "status", "createdBy", "resolvedBy", "resolvedAt", "createdAt", "updatedAt")
SELECT
  sr."id",
  sr."tenantId",
  sr."subject",
  sr."description",
  CASE sr."status"
    WHEN 'IN_PROGRESS' THEN 'IN_PROGRESS'::public.support_ticket_status
    WHEN 'RESOLVED' THEN 'RESOLVED'::public.support_ticket_status
    ELSE 'OPEN'::public.support_ticket_status
  END,
  sr."createdBy",
  sr."updatedBy",
  sr."resolvedAt",
  sr."createdAt",
  sr."updatedAt"
FROM public.support_requests sr
ON CONFLICT ("id") DO NOTHING;

-- 5. login_history (SPEC v3 §9.1 / §10.8 Nhóm 7 — 90-day retention)
CREATE TABLE IF NOT EXISTS public.login_history (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "userId" uuid REFERENCES public.users(id) ON DELETE CASCADE,
  "tenantId" uuid REFERENCES public.tenants(id) ON DELETE CASCADE,
  "ip" text,
  "userAgent" text,
  "success" boolean NOT NULL,
  "createdAt" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "login_history_user_id_idx" ON public.login_history ("userId");
CREATE INDEX IF NOT EXISTS "login_history_tenant_id_idx" ON public.login_history ("tenantId");
CREATE INDEX IF NOT EXISTS "login_history_created_at_idx" ON public.login_history ("createdAt");

-- 6. feature_flags (SPEC v3 §9.1 / §10.8 Nhóm 5 — per-tenant toggle)
CREATE TABLE IF NOT EXISTS public.feature_flags (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "tenantId" uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  "featureKey" text NOT NULL,
  "enabled" boolean NOT NULL DEFAULT true,
  "updatedBy" uuid REFERENCES public.users(id) ON DELETE SET NULL,
  "updatedAt" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "feature_flags_tenant_feature_unique" UNIQUE ("tenantId", "featureKey")
);

CREATE INDEX IF NOT EXISTS "feature_flags_tenant_id_idx" ON public.feature_flags ("tenantId");
CREATE INDEX IF NOT EXISTS "feature_flags_updated_by_idx" ON public.feature_flags ("updatedBy");

-- 7. tenant_data_requests (SPEC v3 §9.1 / §10.8 Nhóm 7 — GDPR/PDPD export & delete requests)
CREATE TABLE IF NOT EXISTS public.tenant_data_requests (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "tenantId" uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  "type" public.data_request_type NOT NULL,
  "status" public.data_request_status NOT NULL DEFAULT 'PENDING',
  "requestedBy" uuid REFERENCES public.users(id) ON DELETE SET NULL,
  "decidedBy" uuid REFERENCES public.users(id) ON DELETE SET NULL,
  "reason" text NOT NULL,
  "executedAt" timestamptz,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "tenant_data_requests_tenant_id_idx" ON public.tenant_data_requests ("tenantId");
CREATE INDEX IF NOT EXISTS "tenant_data_requests_requested_by_idx" ON public.tenant_data_requests ("requestedBy");
CREATE INDEX IF NOT EXISTS "tenant_data_requests_decided_by_idx" ON public.tenant_data_requests ("decidedBy");

-- 8. RLS & Least-Privilege Grants
ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.login_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.feature_flags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_data_requests ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.support_tickets FROM anon, authenticated;
REVOKE ALL ON public.login_history FROM anon, authenticated;
REVOKE ALL ON public.feature_flags FROM anon, authenticated;
REVOKE ALL ON public.tenant_data_requests FROM anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.support_tickets TO postgres;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.login_history TO postgres;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.feature_flags TO postgres;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.tenant_data_requests TO postgres;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'checkin_user') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.support_tickets TO checkin_user;
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.login_history TO checkin_user;
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.feature_flags TO checkin_user;
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.tenant_data_requests TO checkin_user;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'checkin_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.support_tickets TO checkin_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.login_history TO checkin_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.feature_flags TO checkin_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.tenant_data_requests TO checkin_app;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='support_tickets' AND policyname='support_tickets_server_only') THEN
    CREATE POLICY "support_tickets_server_only" ON public.support_tickets
      FOR ALL TO PUBLIC
      USING (current_user IN ('postgres', 'checkin_app', 'checkin_user', 'service_role'))
      WITH CHECK (current_user IN ('postgres', 'checkin_app', 'checkin_user', 'service_role'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='login_history' AND policyname='login_history_server_only') THEN
    CREATE POLICY "login_history_server_only" ON public.login_history
      FOR ALL TO PUBLIC
      USING (current_user IN ('postgres', 'checkin_app', 'checkin_user', 'service_role'))
      WITH CHECK (current_user IN ('postgres', 'checkin_app', 'checkin_user', 'service_role'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='feature_flags' AND policyname='feature_flags_server_only') THEN
    CREATE POLICY "feature_flags_server_only" ON public.feature_flags
      FOR ALL TO PUBLIC
      USING (current_user IN ('postgres', 'checkin_app', 'checkin_user', 'service_role'))
      WITH CHECK (current_user IN ('postgres', 'checkin_app', 'checkin_user', 'service_role'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='tenant_data_requests' AND policyname='tenant_data_requests_server_only') THEN
    CREATE POLICY "tenant_data_requests_server_only" ON public.tenant_data_requests
      FOR ALL TO PUBLIC
      USING (current_user IN ('postgres', 'checkin_app', 'checkin_user', 'service_role'))
      WITH CHECK (current_user IN ('postgres', 'checkin_app', 'checkin_user', 'service_role'));
  END IF;
END $$;
