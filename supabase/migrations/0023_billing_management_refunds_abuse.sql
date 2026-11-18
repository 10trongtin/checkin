-- Phase 2 Batch 2 — Gói d: Quyền tính năng cấp riêng, hoàn tiền 4 bước, bộ đếm từ chối hết chỗ, ghi nhớ lạm dụng thử & bucket refund-evidence (§9.1, §0.4, §3.5, §7.6)
-- Idempotent, không sửa migration cũ.

-- 1. tenant_feature_grants (§3.5, §9.1 — Tương thích ngược & cấp/thu hồi tính năng theo tenant)
CREATE TABLE IF NOT EXISTS public.tenant_feature_grants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "tenantId" uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  feature text NOT NULL CHECK (feature IN ('WEBHOOK', 'EMBED')),
  "grantedAt" timestamptz NOT NULL DEFAULT now(),
  "grantedBy" text NOT NULL,
  reason text NOT NULL DEFAULT '',
  "revokedAt" timestamptz,
  "revokedBy" uuid REFERENCES public.users(id) ON DELETE SET NULL,
  "revokeReason" text
);

CREATE INDEX IF NOT EXISTS tenant_feature_grants_tenant_id_idx ON public.tenant_feature_grants ("tenantId");
CREATE INDEX IF NOT EXISTS tenant_feature_grants_feature_idx ON public.tenant_feature_grants (feature);
CREATE UNIQUE INDEX IF NOT EXISTS tenant_feature_grants_active_key
  ON public.tenant_feature_grants ("tenantId", feature)
  WHERE "revokedAt" IS NULL;

-- 2. refunds (§7.6, §9.1 — Append-only 4 bước: REQUESTED -> APPROVED/REJECTED -> COMPLETED)
CREATE TABLE IF NOT EXISTS public.refunds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "orderId" uuid REFERENCES public.orders(id) ON DELETE RESTRICT,
  "unmatchedPaymentId" uuid REFERENCES public.unmatched_payments(id) ON DELETE RESTRICT,
  "amountVnd" integer NOT NULL CHECK ("amountVnd" > 0),
  reason text NOT NULL,
  status text NOT NULL DEFAULT 'REQUESTED' CHECK (status IN ('REQUESTED', 'APPROVED', 'REJECTED', 'COMPLETED')),
  "requestedBy" uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  "requestedAt" timestamptz NOT NULL DEFAULT now(),
  "approvedBy" uuid REFERENCES public.users(id) ON DELETE SET NULL,
  "approvedAt" timestamptz,
  "rejectedReason" text,
  "completedBy" uuid REFERENCES public.users(id) ON DELETE SET NULL,
  "completedAt" timestamptz,
  "refundRef" text,
  "evidenceUrl" text,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT refunds_target_xor CHECK ((("orderId" IS NOT NULL)::int + ("unmatchedPaymentId" IS NOT NULL)::int) = 1)
);

CREATE INDEX IF NOT EXISTS refunds_order_id_idx ON public.refunds ("orderId");
CREATE INDEX IF NOT EXISTS refunds_unmatched_payment_id_idx ON public.refunds ("unmatchedPaymentId");
CREATE INDEX IF NOT EXISTS refunds_status_idx ON public.refunds (status);
CREATE INDEX IF NOT EXISTS refunds_requested_by_idx ON public.refunds ("requestedBy");

-- 3. event_rejection_counts (§3.6, §5.6, §9.1 — Chỉ đếm số lượt bị từ chối vì hết sức chứa, không lưu PII)
CREATE TABLE IF NOT EXISTS public.event_rejection_counts (
  "eventId" uuid PRIMARY KEY REFERENCES public.events(id) ON DELETE CASCADE,
  "rejectedCount" integer NOT NULL DEFAULT 0 CHECK ("rejectedCount" >= 0),
  "lastRejectedAt" timestamptz NOT NULL DEFAULT now()
);

-- 4. trial_abuse_records (§9.1, §12 — Ghi nhớ vĩnh viễn hash email/SĐT/IP khi tenant bị xoá)
CREATE TABLE IF NOT EXISTS public.trial_abuse_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "emailHash" text NOT NULL,
  "phoneHash" text,
  "ipHash" text,
  "tenantId" uuid,
  reason text NOT NULL,
  "recordedAt" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS trial_abuse_records_email_hash_idx ON public.trial_abuse_records ("emailHash");
CREATE INDEX IF NOT EXISTS trial_abuse_records_phone_hash_idx ON public.trial_abuse_records ("phoneHash");
CREATE INDEX IF NOT EXISTS trial_abuse_records_ip_hash_idx ON public.trial_abuse_records ("ipHash");
CREATE INDEX IF NOT EXISTS trial_abuse_records_tenant_id_idx ON public.trial_abuse_records ("tenantId");

-- 5. RLS & Least-Privilege Grants
DO $$
DECLARE
  t text;
  server_tables text[] := ARRAY['refunds', 'event_rejection_counts', 'trial_abuse_records'];
BEGIN
  ALTER TABLE public.tenant_feature_grants ENABLE ROW LEVEL SECURITY;
  REVOKE ALL ON public.tenant_feature_grants FROM anon, authenticated;
  GRANT SELECT, INSERT, UPDATE, DELETE ON public.tenant_feature_grants TO postgres;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'tenant_feature_grants' AND policyname = 'tenant_feature_grants_tenant_isolation_policy'
  ) THEN
    CREATE POLICY tenant_feature_grants_tenant_isolation_policy
      ON public.tenant_feature_grants
      FOR ALL
      USING (current_user IN ('postgres', 'checkin_user', 'service_role') OR "tenantId" = public.current_tenant_id())
      WITH CHECK (current_user IN ('postgres', 'checkin_user', 'service_role') OR "tenantId" = public.current_tenant_id());
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'checkin_user') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.tenant_feature_grants TO checkin_user;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'checkin_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.tenant_feature_grants TO checkin_app;
  END IF;

  FOREACH t IN ARRAY server_tables LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon, authenticated;', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO postgres;', t);
    IF NOT EXISTS (
      SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = t AND policyname = t || '_server_only'
    ) THEN
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR ALL TO PUBLIC USING (current_user IN (''postgres'', ''checkin_app'', ''checkin_user'', ''service_role'')) WITH CHECK (current_user IN (''postgres'', ''checkin_app'', ''checkin_user'', ''service_role''));',
        t || '_server_only', t
      );
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'checkin_user') THEN
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO checkin_user;', t);
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'checkin_app') THEN
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO checkin_app;', t);
    END IF;
  END LOOP;

  -- Append-only enforcement on refunds (§7.6)
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'checkin_user') THEN
    REVOKE DELETE ON public.refunds FROM checkin_user;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'checkin_app') THEN
    REVOKE DELETE ON public.refunds FROM checkin_app;
  END IF;
END $$;

-- 6. Storage bucket thứ 3: refund-evidence (riêng tư, JPG/PNG/PDF <= 10 MB — §0.4 override, §7.6)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'refund-evidence',
  'refund-evidence',
  false,
  10485760,
  ARRAY['image/jpeg', 'image/png', 'application/pdf']
)
ON CONFLICT (id) DO NOTHING;

-- 7. Seed systemBranding.poweredByText nếu chưa có (không ghi đè cấu hình Super Admin đã đặt)
UPDATE public.platform_settings
SET "systemBranding" = jsonb_set(
  COALESCE("systemBranding", '{}'::jsonb),
  '{poweredByText}',
  '"Check-in bởi Picity"'::jsonb,
  true
)
WHERE key = 'default'
  AND ("systemBranding"->>'poweredByText') IS NULL;

-- 8. Migration backfill tương thích ngược cho tenant Cơ bản đang bật Webhook/Embed từ Phase 1 (§3.5)
INSERT INTO public.tenant_feature_grants ("tenantId", feature, "grantedAt", "grantedBy", reason)
SELECT DISTINCT ei."tenantId", 'WEBHOOK', now(), 'SYSTEM_BACKFILL', 'Đã bật từ Phase 1'
FROM public.event_integrations ei
JOIN public.tenants t ON t.id = ei."tenantId"
WHERE t.plan = 'STANDARD'
  AND t."registrationSource" = 'MANUAL'
  AND ei.enabled = true
ON CONFLICT DO NOTHING;

INSERT INTO public.tenant_feature_grants ("tenantId", feature, "grantedAt", "grantedBy", reason)
SELECT DISTINCT ev."tenantId", 'EMBED', now(), 'SYSTEM_BACKFILL', 'Đã bật từ Phase 1'
FROM public.events ev
JOIN public.tenants t ON t.id = ev."tenantId"
WHERE t.plan = 'STANDARD'
  AND t."registrationSource" = 'MANUAL'
  AND COALESCE((ev."embedConfig"->>'enabled')::boolean, false) = true
ON CONFLICT DO NOTHING;

INSERT INTO public.audit_logs ("tenantId", action, "entityType", "entityId", detail)
SELECT g."tenantId", 'billing.grant.backfill', 'tenant_feature_grant', g.id::text, jsonb_build_object('feature', g.feature, 'reason', g.reason)
FROM public.tenant_feature_grants g
WHERE g."grantedBy" = 'SYSTEM_BACKFILL'
  AND g."revokedAt" IS NULL
  AND NOT EXISTS (
    SELECT 1 FROM public.audit_logs a
    WHERE a.action = 'billing.grant.backfill'
      AND a."entityId" = g.id::text
  );
