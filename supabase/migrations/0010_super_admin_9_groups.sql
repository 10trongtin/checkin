-- ============================================================================
-- Migration 0010: Super Admin Full 9-Group Console (§10.8)
-- Adds: plan_catalog, tenant_announcements, support_requests, break_glass_sessions,
-- tenants.planKey + tenants.featureFlags, platform_settings.systemBranding + cronHealth.
-- Note: Zero DROP statements; purely additive forward-only migration.
-- ============================================================================

-- 1. Extend tenants with planKey (for custom catalog plans) and per-tenant featureFlags
ALTER TABLE public.tenants
  ADD COLUMN IF NOT EXISTS "planKey" text,
  ADD COLUMN IF NOT EXISTS "featureFlags" jsonb NOT NULL DEFAULT '{}'::jsonb;

UPDATE public.tenants
SET "planKey" = "plan"::text
WHERE "planKey" IS NULL;

-- 2. Extend platform_settings with systemBranding & cronHealth
ALTER TABLE public.platform_settings
  ADD COLUMN IF NOT EXISTS "systemBranding" jsonb NOT NULL DEFAULT '{"primaryColor":"#0A2969","secondaryColor":"#00D2D3","fontKey":"be-vietnam-pro"}'::jsonb,
  ADD COLUMN IF NOT EXISTS "cronHealth" jsonb NOT NULL DEFAULT '{}'::jsonb;

-- 3. Plan Catalog (Nhóm 3 — Quản lý gói, Phase 1 không thu tiền)
CREATE TABLE IF NOT EXISTS public.plan_catalog (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "key" text NOT NULL UNIQUE,
  "name" text NOT NULL,
  "description" text,
  "maxOpenEvents" integer,
  "maxRegistrationsPerEvent" integer,
  "maxCustomDomainsPerEvent" integer,
  "maxUsers" integer,
  "isActive" boolean NOT NULL DEFAULT true,
  "isSystem" boolean NOT NULL DEFAULT false,
  "sortOrder" integer NOT NULL DEFAULT 0,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.plan_catalog ("key", "name", "description", "maxOpenEvents", "maxRegistrationsPerEvent", "maxCustomDomainsPerEvent", "maxUsers", "isActive", "isSystem", "sortOrder")
VALUES
  ('INTERNAL', 'Nội bộ (Internal)', 'Gói nội bộ không giới hạn sự kiện/đăng ký/tài khoản', NULL, NULL, 1, NULL, true, true, 1),
  ('STANDARD', 'Tiêu chuẩn (Standard)', 'Gói tiêu chuẩn cho đối tác sự kiện vừa và nhỏ', 5, 2000, 0, 10, true, true, 2),
  ('PREMIUM', 'Cao cấp (Premium)', 'Gói nâng cao hỗ trợ nhiều sự kiện và tên miền riêng', 20, 10000, 2, 50, true, true, 3),
  ('CUSTOM', 'Tuỳ chỉnh (Custom)', 'Gói cấu hình riêng theo thoả thuận hợp đồng', 50, 50000, 5, 100, true, true, 4)
ON CONFLICT ("key") DO NOTHING;

-- 4. Tenant Announcements (Nhóm 8 — Hỗ trợ & truyền thông)
CREATE TABLE IF NOT EXISTS public.tenant_announcements (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "targetScope" text NOT NULL DEFAULT 'ALL',
  "targetPlanKey" text,
  "targetTenantId" uuid REFERENCES public.tenants(id) ON DELETE CASCADE,
  "title" text NOT NULL,
  "content" text NOT NULL,
  "severity" text NOT NULL DEFAULT 'INFO',
  "isActive" boolean NOT NULL DEFAULT true,
  "startsAt" timestamptz NOT NULL DEFAULT now(),
  "expiresAt" timestamptz,
  "createdBy" uuid REFERENCES public.users(id) ON DELETE SET NULL,
  "createdAt" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "tenant_announcements_target_tenant_idx"
  ON public.tenant_announcements ("targetTenantId");

CREATE INDEX IF NOT EXISTS "tenant_announcements_created_by_idx"
  ON public.tenant_announcements ("createdBy");

-- 5. Support Requests (Nhóm 8 — Ghi nhận yêu cầu hỗ trợ ngoài hệ thống)
CREATE TABLE IF NOT EXISTS public.support_requests (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "tenantId" uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  "subject" text NOT NULL,
  "description" text NOT NULL,
  "channel" text NOT NULL DEFAULT 'EMAIL',
  "priority" text NOT NULL DEFAULT 'NORMAL',
  "status" text NOT NULL DEFAULT 'OPEN',
  "internalNotes" text,
  "createdBy" uuid REFERENCES public.users(id) ON DELETE SET NULL,
  "updatedBy" uuid REFERENCES public.users(id) ON DELETE SET NULL,
  "resolvedAt" timestamptz,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "support_requests_tenant_id_idx"
  ON public.support_requests ("tenantId");

CREATE INDEX IF NOT EXISTS "support_requests_created_by_idx"
  ON public.support_requests ("createdBy");

-- 6. Break-glass Emergency Support Sessions (Nhóm 9 — tối đa 30 phút)
CREATE TABLE IF NOT EXISTS public.break_glass_sessions (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "superAdminId" uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  "tenantId" uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  "reason" text NOT NULL,
  "scopeNote" text,
  "notifiedEmails" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "startedAt" timestamptz NOT NULL DEFAULT now(),
  "expiresAt" timestamptz NOT NULL,
  "endedAt" timestamptz,
  "endedBy" uuid REFERENCES public.users(id) ON DELETE SET NULL,
  "createdAt" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "break_glass_sessions_super_admin_idx"
  ON public.break_glass_sessions ("superAdminId");

CREATE INDEX IF NOT EXISTS "break_glass_sessions_tenant_id_idx"
  ON public.break_glass_sessions ("tenantId");

CREATE INDEX IF NOT EXISTS "break_glass_sessions_expires_at_idx"
  ON public.break_glass_sessions ("expiresAt");

-- 7. RLS & Least-Privilege Grants
ALTER TABLE public.plan_catalog ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.break_glass_sessions ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.plan_catalog FROM anon, authenticated;
REVOKE ALL ON public.tenant_announcements FROM anon, authenticated;
REVOKE ALL ON public.support_requests FROM anon, authenticated;
REVOKE ALL ON public.break_glass_sessions FROM anon, authenticated;

GRANT SELECT ON public.plan_catalog TO checkin_app;
GRANT SELECT ON public.tenant_announcements TO checkin_app;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.plan_catalog TO postgres;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.tenant_announcements TO postgres;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.support_requests TO postgres;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.break_glass_sessions TO postgres;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'checkin_user') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.plan_catalog TO checkin_user;
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.tenant_announcements TO checkin_user;
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.support_requests TO checkin_user;
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.break_glass_sessions TO checkin_user;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='plan_catalog' AND policyname='plan_catalog_server_only') THEN
    CREATE POLICY "plan_catalog_server_only" ON public.plan_catalog
      FOR ALL TO PUBLIC
      USING (current_user IN ('postgres', 'checkin_app', 'checkin_user', 'service_role'))
      WITH CHECK (current_user IN ('postgres', 'checkin_user', 'service_role'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='tenant_announcements' AND policyname='tenant_announcements_server_only') THEN
    CREATE POLICY "tenant_announcements_server_only" ON public.tenant_announcements
      FOR ALL TO PUBLIC
      USING (current_user IN ('postgres', 'checkin_app', 'checkin_user', 'service_role'))
      WITH CHECK (current_user IN ('postgres', 'checkin_user', 'service_role'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='support_requests' AND policyname='support_requests_server_only') THEN
    CREATE POLICY "support_requests_server_only" ON public.support_requests
      FOR ALL TO PUBLIC
      USING (current_user IN ('postgres', 'checkin_user', 'service_role'))
      WITH CHECK (current_user IN ('postgres', 'checkin_user', 'service_role'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='break_glass_sessions' AND policyname='break_glass_sessions_server_only') THEN
    CREATE POLICY "break_glass_sessions_server_only" ON public.break_glass_sessions
      FOR ALL TO PUBLIC
      USING (current_user IN ('postgres', 'checkin_user', 'service_role'))
      WITH CHECK (current_user IN ('postgres', 'checkin_user', 'service_role'));
  END IF;
END $$;
