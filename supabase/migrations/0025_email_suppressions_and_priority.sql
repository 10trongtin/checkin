-- Gói E2 — Suppression list, Webhook bounce tracking, Jobs Priority & System Email providerMessageId (Phase 1 v3 §9.1 C.4/C.8, Phase 2 v3 §9.1/§15)

-- 1. Enum lý do loại trừ email
DO $$
BEGIN
  CREATE TYPE public.email_suppression_reason AS ENUM ('HARD_BOUNCE', 'COMPLAINT', 'UNSUBSCRIBED');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- 2. Bảng email_suppressions (tenantId NULL = áp toàn hệ thống, ví dụ COMPLAINT)
CREATE TABLE IF NOT EXISTS public.email_suppressions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "tenantId" uuid REFERENCES public.tenants(id) ON DELETE CASCADE,
  "emailNormalized" text NOT NULL,
  reason public.email_suppression_reason NOT NULL,
  provider text,
  "rawCode" text,
  "lastEventAt" timestamptz,
  "createdAt" timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS email_suppressions_global_unique_idx
  ON public.email_suppressions ("emailNormalized", reason)
  WHERE "tenantId" IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS email_suppressions_tenant_unique_idx
  ON public.email_suppressions ("tenantId", "emailNormalized", reason)
  WHERE "tenantId" IS NOT NULL;

CREATE INDEX IF NOT EXISTS email_suppressions_email_idx
  ON public.email_suppressions ("emailNormalized");

-- 3. Cột jobs.priority (hàng đợi ưu tiên SYSTEM_CRITICAL > SYSTEM_NOTICE > EVENT)
ALTER TABLE public.jobs
  ADD COLUMN IF NOT EXISTS priority smallint NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS jobs_priority_run_after_idx
  ON public.jobs (status, priority DESC, "runAfter" ASC, "createdAt" ASC);

-- 4. Cột providerMessageId trên system_email_logs để khớp webhook BOUNCED cho cả email hệ thống
ALTER TABLE public.system_email_logs
  ADD COLUMN IF NOT EXISTS "providerMessageId" text;

CREATE INDEX IF NOT EXISTS system_email_logs_provider_msg_id_idx
  ON public.system_email_logs ("providerMessageId");

-- 5. Mở rộng CHECK constraint của tenant_feature_grants để cho phép 'CUSTOM_EMAIL' (E.3 / §3.5)
DO $$
DECLARE
  c record;
BEGIN
  FOR c IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.tenant_feature_grants'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%feature%'
  LOOP
    EXECUTE format('ALTER TABLE public.tenant_feature_grants DROP CONSTRAINT IF EXISTS %I;', c.conname);
  END LOOP;

  ALTER TABLE public.tenant_feature_grants
    ADD CONSTRAINT tenant_feature_grants_feature_check
    CHECK (feature IN ('WEBHOOK', 'EMBED', 'CUSTOM_EMAIL'));
END $$;

-- 6. RLS & Least-Privilege Grants cho email_suppressions
ALTER TABLE public.email_suppressions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.email_suppressions FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.email_suppressions TO postgres;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'email_suppressions'
      AND policyname = 'email_suppressions_tenant_isolation_policy'
  ) THEN
    CREATE POLICY email_suppressions_tenant_isolation_policy
      ON public.email_suppressions
      FOR ALL
      USING (
        current_user IN ('postgres', 'checkin_user', 'service_role')
        OR "tenantId" IS NULL
        OR "tenantId" = public.current_tenant_id()
      )
      WITH CHECK (
        current_user IN ('postgres', 'checkin_user', 'service_role')
        OR "tenantId" IS NULL
        OR "tenantId" = public.current_tenant_id()
      );
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'checkin_user') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.email_suppressions TO checkin_user;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'checkin_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.email_suppressions TO checkin_app;
  END IF;
END $$;
