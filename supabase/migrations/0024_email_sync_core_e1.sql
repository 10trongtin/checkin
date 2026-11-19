-- Gói E1 — Đồng bộ & an toàn email cốt lõi (Phase 1 v3 §9.1 C.1/C.2 & Phase 2 v3 §9.1 E.6/E.8)

-- 1. Mở rộng email_status enum thêm 'UNKNOWN' (timeout gửi qua email riêng chưa rõ kết quả)
ALTER TYPE public.email_status ADD VALUE IF NOT EXISTS 'UNKNOWN';

-- 2. Bảng email_settings: thêm 5 cột trạng thái email riêng (C.2)
ALTER TABLE public.email_settings
  ADD COLUMN IF NOT EXISTS "customEmailStatus" text NOT NULL DEFAULT 'OFF',
  ADD COLUMN IF NOT EXISTS "customEmailVerifiedAt" timestamptz,
  ADD COLUMN IF NOT EXISTS "customEmailFailStreak" integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "customEmailLastErrorAt" timestamptz,
  ADD COLUMN IF NOT EXISTS "fallbackToSystem" boolean NOT NULL DEFAULT true;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.email_settings'::regclass
      AND conname = 'email_settings_custom_email_status_check'
  ) THEN
    ALTER TABLE public.email_settings
      ADD CONSTRAINT email_settings_custom_email_status_check
      CHECK ("customEmailStatus" IN ('OFF', 'UNVERIFIED', 'ACTIVE', 'DEGRADED'));
  END IF;
END $$;

-- 3. Bảng email_logs: thêm route & fallbackReason (C.2)
ALTER TABLE public.email_logs
  ADD COLUMN IF NOT EXISTS route text,
  ADD COLUMN IF NOT EXISTS "fallbackReason" text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.email_logs'::regclass
      AND conname = 'email_logs_route_check'
  ) THEN
    ALTER TABLE public.email_logs
      ADD CONSTRAINT email_logs_route_check
      CHECK (route IS NULL OR route IN ('SYSTEM', 'TENANT', 'DOMAIN', 'FALLBACK'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS email_logs_route_idx ON public.email_logs (route);

-- 4. Bảng system_email_logs: thêm kind, route, tenantId (nullable) và mở rộng status thêm 'QUEUED', 'BOUNCED' (E.6)
ALTER TABLE public.system_email_logs
  ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'NOTICE',
  ADD COLUMN IF NOT EXISTS route text NOT NULL DEFAULT 'SYSTEM',
  ADD COLUMN IF NOT EXISTS "tenantId" uuid REFERENCES public.tenants(id) ON DELETE SET NULL;

DO $$
DECLARE
  c record;
BEGIN
  FOR c IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.system_email_logs'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%status%'
  LOOP
    EXECUTE format('ALTER TABLE public.system_email_logs DROP CONSTRAINT IF EXISTS %I;', c.conname);
  END LOOP;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.system_email_logs'::regclass
      AND conname = 'system_email_logs_status_check'
  ) THEN
    ALTER TABLE public.system_email_logs
      ADD CONSTRAINT system_email_logs_status_check
      CHECK (status IN ('QUEUED', 'SENT', 'FAILED', 'BOUNCED'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.system_email_logs'::regclass
      AND conname = 'system_email_logs_kind_check'
  ) THEN
    ALTER TABLE public.system_email_logs
      ADD CONSTRAINT system_email_logs_kind_check
      CHECK (kind IN ('CRITICAL', 'NOTICE'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.system_email_logs'::regclass
      AND conname = 'system_email_logs_route_check'
  ) THEN
    ALTER TABLE public.system_email_logs
      ADD CONSTRAINT system_email_logs_route_check
      CHECK (route = 'SYSTEM');
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS system_email_logs_kind_idx ON public.system_email_logs (kind);
CREATE INDEX IF NOT EXISTS system_email_logs_tenant_id_idx ON public.system_email_logs ("tenantId");
CREATE INDEX IF NOT EXISTS system_email_logs_created_at_idx ON public.system_email_logs ("createdAt");
