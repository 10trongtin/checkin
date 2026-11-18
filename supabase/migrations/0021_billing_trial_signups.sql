-- Phase 2 Batch 2 — Gói b: Bảng trial_signups (§9.1, §4), event_tier_prices (§2.6, §9.1) + seed trialDays = 14 (§7.2)
-- Idempotent: chạy lại nhiều lần không ghi đè giá/cấu hình Super Admin đã sửa.

CREATE TABLE IF NOT EXISTS public.trial_signups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  "normalizedEmail" text NOT NULL,
  "companyName" text NOT NULL,
  "contactName" text NOT NULL,
  phone text NOT NULL,
  "normalizedPhone" text NOT NULL,
  "tokenHash" text NOT NULL UNIQUE,
  "tokenExpiresAt" timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'VERIFIED', 'EXPIRED')),
  "ipHash" text NOT NULL,
  "utmSource" text,
  "utmMedium" text,
  "utmCampaign" text,
  "resendCount" integer NOT NULL DEFAULT 0,
  "lastResentAt" timestamptz,
  "termsVersion" text NOT NULL DEFAULT 'DRAFT-0.0',
  "privacyVersion" text NOT NULL DEFAULT 'DRAFT-0.0',
  "consentedAt" timestamptz NOT NULL DEFAULT now(),
  "tenantId" uuid REFERENCES public.tenants(id) ON DELETE SET NULL,
  "verifiedAt" timestamptz,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS trial_signups_normalized_email_idx ON public.trial_signups ("normalizedEmail");
CREATE INDEX IF NOT EXISTS trial_signups_normalized_phone_idx ON public.trial_signups ("normalizedPhone");
CREATE INDEX IF NOT EXISTS trial_signups_ip_hash_idx ON public.trial_signups ("ipHash");
CREATE INDEX IF NOT EXISTS trial_signups_status_idx ON public.trial_signups (status);
CREATE INDEX IF NOT EXISTS trial_signups_tenant_id_idx ON public.trial_signups ("tenantId");

ALTER TABLE public.trial_signups ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.trial_signups FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.trial_signups TO postgres;

CREATE TABLE IF NOT EXISTS public.event_tier_prices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tier text NOT NULL UNIQUE DEFAULT 'SINGLE' CHECK (tier = 'SINGLE'),
  "displayName" text NOT NULL DEFAULT 'Lẻ 1 sự kiện',
  "priceVnd" integer NOT NULL CHECK ("priceVnd" >= 0),
  "guestCap" integer NOT NULL DEFAULT 100 CHECK ("guestCap" > 0),
  "isActive" boolean NOT NULL DEFAULT true,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS event_tier_prices_is_active_idx ON public.event_tier_prices ("isActive");

ALTER TABLE public.event_tier_prices ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'event_tier_prices' AND policyname = 'event_tier_prices_public_read'
  ) THEN
    CREATE POLICY event_tier_prices_public_read
      ON public.event_tier_prices
      FOR SELECT
      USING ("isActive" = true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'trial_signups' AND policyname = 'trial_signups_server_only'
  ) THEN
    CREATE POLICY trial_signups_server_only
      ON public.trial_signups
      FOR ALL
      USING (false)
      WITH CHECK (false);
  END IF;
END $$;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'checkin_user') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.trial_signups TO checkin_user;
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.event_tier_prices TO checkin_user;
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.plan_prices TO checkin_user;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'checkin_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.trial_signups TO checkin_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.event_tier_prices TO checkin_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.plan_prices TO checkin_app;
  END IF;
END $$;

-- Seed mức gói lẻ duy nhất SINGLE (v2 §2.6: mặc định 29.000đ / 100 khách — Super Admin đổi được)
INSERT INTO public.event_tier_prices (tier, "displayName", "priceVnd", "guestCap", "isActive")
VALUES ('SINGLE', 'Lẻ 1 sự kiện', 29000, 100, true)
ON CONFLICT (tier) DO NOTHING;

-- Seed platform_settings.operationalDefaults.trialDays = 14 khi chưa có (không ghi đè giá trị đã đặt)
INSERT INTO public.platform_settings (key, "operationalDefaults")
VALUES ('default', '{"trialDays": 14}'::jsonb)
ON CONFLICT (key) DO NOTHING;

UPDATE public.platform_settings
SET "operationalDefaults" = jsonb_set("operationalDefaults", '{trialDays}', '14'::jsonb, true),
    "updatedAt" = now()
WHERE key = 'default'
  AND NOT ("operationalDefaults" ? 'trialDays');
