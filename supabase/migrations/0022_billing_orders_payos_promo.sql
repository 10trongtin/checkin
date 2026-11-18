-- Phase 2 Batch 2 — Gói c: Đơn hàng, payOS, webhook, khuyến mãi, kỳ gói, tiền chưa khớp, nhật ký email hệ thống (§9.1)
-- KHÔNG tạo lại event_tier_prices (đã tạo ở 0021_billing_trial_signups.sql). Idempotent, không sửa migration cũ.

-- 1. promo_codes (§2.5, §7.5, §9.1)
CREATE TABLE IF NOT EXISTS public.promo_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  "discountType" text NOT NULL CHECK ("discountType" IN ('PERCENT', 'FIXED_VND')),
  "discountValue" integer NOT NULL CHECK ("discountValue" > 0),
  "appliesToPlan" text NOT NULL DEFAULT 'ALL' CHECK ("appliesToPlan" IN ('STANDARD', 'PREMIUM', 'EVENT', 'ALL')),
  "appliesToCycle" text NOT NULL DEFAULT 'ALL' CHECK ("appliesToCycle" IN ('MONTHLY', 'YEARLY', 'ALL')),
  "validFrom" timestamptz NOT NULL DEFAULT now(),
  "validTo" timestamptz,
  "maxUses" integer CHECK ("maxUses" IS NULL OR "maxUses" > 0),
  "maxUsesPerTenant" integer NOT NULL DEFAULT 1 CHECK ("maxUsesPerTenant" > 0),
  "isActive" boolean NOT NULL DEFAULT true,
  "createdBy" uuid REFERENCES public.users(id) ON DELETE SET NULL,
  note text,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS promo_codes_is_active_idx ON public.promo_codes ("isActive");
CREATE INDEX IF NOT EXISTS promo_codes_created_by_idx ON public.promo_codes ("createdBy");

-- 2. order_counters (§6.1, §9.1, P2-53)
CREATE TABLE IF NOT EXISTS public.order_counters (
  date text PRIMARY KEY,
  "nextSeq" integer NOT NULL DEFAULT 1 CHECK ("nextSeq" >= 1),
  "updatedAt" timestamptz NOT NULL DEFAULT now()
);

-- 3. orders (§2.5, §2.6, §5.5, §6.1, §6.2, §9.1)
CREATE TABLE IF NOT EXISTS public.orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "tenantId" uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  "createdBy" uuid REFERENCES public.users(id) ON DELETE SET NULL,
  kind text NOT NULL DEFAULT 'SUBSCRIPTION' CHECK (kind IN ('SUBSCRIPTION', 'EVENT')),
  "eventId" uuid REFERENCES public.events(id) ON DELETE SET NULL,
  tier text CHECK (tier IS NULL OR tier IN ('SINGLE')),
  "validUntil" timestamptz,
  "payosOrderCode" bigint NOT NULL UNIQUE,
  "orderDisplayCode" text NOT NULL UNIQUE,
  plan public.tenant_plan,
  cycle text CHECK (cycle IS NULL OR cycle IN ('MONTHLY', 'YEARLY')),
  "originalAmountVnd" integer NOT NULL CHECK ("originalAmountVnd" >= 0),
  "discountAmountVnd" integer NOT NULL DEFAULT 0 CHECK ("discountAmountVnd" >= 0),
  "upgradeCreditVnd" integer NOT NULL DEFAULT 0 CHECK ("upgradeCreditVnd" >= 0),
  "amountVnd" integer NOT NULL CHECK ("amountVnd" >= 0),
  "paidAmount" integer NOT NULL DEFAULT 0 CHECK ("paidAmount" >= 0),
  "promoCodeId" uuid REFERENCES public.promo_codes(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'PARTIALLY_PAID', 'PAID', 'PAID_MANUAL', 'EXPIRED', 'CANCELLED')),
  "expiredAt" timestamptz NOT NULL,
  "paidAt" timestamptz,
  "payosPaymentLinkId" text,
  "payosCheckoutUrl" text,
  "payosQrCode" text,
  "utmSource" text,
  "utmMedium" text,
  "utmCampaign" text,
  "conversionSent" boolean NOT NULL DEFAULT false,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS orders_tenant_id_idx ON public.orders ("tenantId");
CREATE INDEX IF NOT EXISTS orders_status_idx ON public.orders (status);
CREATE INDEX IF NOT EXISTS orders_event_id_idx ON public.orders ("eventId");
CREATE INDEX IF NOT EXISTS orders_promo_code_id_idx ON public.orders ("promoCodeId");
CREATE INDEX IF NOT EXISTS orders_created_by_idx ON public.orders ("createdBy");
CREATE INDEX IF NOT EXISTS orders_expired_at_idx ON public.orders ("expiredAt");

-- 4. payments (§6.3, §6.4, §9.1, P2-51)
CREATE TABLE IF NOT EXISTS public.payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "orderId" uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  "amountVnd" integer NOT NULL CHECK ("amountVnd" >= 0),
  "bankRef" text,
  "paidAt" timestamptz NOT NULL DEFAULT now(),
  kind text NOT NULL CHECK (kind IN ('FULL', 'PARTIAL', 'OVERPAID', 'MANUAL', 'PROMO_FREE')),
  note text,
  "createdAt" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS payments_order_id_idx ON public.payments ("orderId");
-- P2-51: Một lần chuyển thừa tạo 2 dòng payments (FULL + OVERPAID) có thể dùng chung bankRef;
-- đơn 0đ (PROMO_FREE) có bankRef = NULL nên vẫn cho phép nhiều đơn 0đ.
CREATE UNIQUE INDEX IF NOT EXISTS payments_order_bank_ref_kind_key
  ON public.payments ("orderId", "bankRef", kind)
  WHERE "bankRef" IS NOT NULL;

-- 5. payment_webhook_events (§6.4, §9.1)
CREATE TABLE IF NOT EXISTS public.payment_webhook_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "payosRef" text NOT NULL UNIQUE,
  "eventType" text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  "receivedAt" timestamptz NOT NULL DEFAULT now(),
  "processedAt" timestamptz,
  "orderId" uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  "ignoredReason" text CHECK (
    "ignoredReason" IS NULL
    OR "ignoredReason" IN ('ORDER_ALREADY_PAID', 'ORDER_EXPIRED', 'ORDER_CANCELLED', 'UNKNOWN_ORDER')
  )
);

CREATE INDEX IF NOT EXISTS payment_webhook_events_order_id_idx ON public.payment_webhook_events ("orderId");
CREATE INDEX IF NOT EXISTS payment_webhook_events_received_at_idx ON public.payment_webhook_events ("receivedAt");

-- 6. promo_redemptions (§2.5, §9.1)
CREATE TABLE IF NOT EXISTS public.promo_redemptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "promoCodeId" uuid NOT NULL REFERENCES public.promo_codes(id) ON DELETE RESTRICT,
  "tenantId" uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  "orderId" uuid NOT NULL UNIQUE REFERENCES public.orders(id) ON DELETE CASCADE,
  "discountAmountVnd" integer NOT NULL CHECK ("discountAmountVnd" >= 0),
  "redeemedAt" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS promo_redemptions_promo_code_id_idx ON public.promo_redemptions ("promoCodeId");
CREATE INDEX IF NOT EXISTS promo_redemptions_tenant_id_idx ON public.promo_redemptions ("tenantId");

-- 7. subscriptions (§3.1, §6.4, §9.1)
CREATE TABLE IF NOT EXISTS public.subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "tenantId" uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  plan public.tenant_plan NOT NULL,
  cycle text NOT NULL CHECK (cycle IN ('MONTHLY', 'YEARLY')),
  "startedAt" timestamptz NOT NULL,
  "expiresAt" timestamptz NOT NULL,
  "orderId" uuid NOT NULL UNIQUE REFERENCES public.orders(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'ENDED')),
  "createdAt" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS subscriptions_tenant_id_idx ON public.subscriptions ("tenantId");
CREATE INDEX IF NOT EXISTS subscriptions_status_idx ON public.subscriptions (status);

-- 8. unmatched_payments (§6.3, §7.3, §9.1, P2-50)
CREATE TABLE IF NOT EXISTS public.unmatched_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "amountVnd" integer NOT NULL CHECK ("amountVnd" > 0),
  "bankRef" text,
  "receivedAt" timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL DEFAULT 'UNRESOLVED' CHECK (status IN ('UNRESOLVED', 'RESOLVED_APPLIED', 'RESOLVED_REFUNDED')),
  "tenantId" uuid REFERENCES public.tenants(id) ON DELETE SET NULL,
  "orderId" uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  "resolvedBy" uuid REFERENCES public.users(id) ON DELETE SET NULL,
  "resolvedAt" timestamptz,
  note text,
  "createdAt" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS unmatched_payments_status_idx ON public.unmatched_payments (status);
CREATE INDEX IF NOT EXISTS unmatched_payments_tenant_id_idx ON public.unmatched_payments ("tenantId");
CREATE INDEX IF NOT EXISTS unmatched_payments_order_id_idx ON public.unmatched_payments ("orderId");
CREATE INDEX IF NOT EXISTS unmatched_payments_resolved_by_idx ON public.unmatched_payments ("resolvedBy");

-- 9. system_email_logs (§9.1, §11)
CREATE TABLE IF NOT EXISTS public.system_email_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scope text NOT NULL DEFAULT 'SYSTEM' CHECK (scope = 'SYSTEM'),
  template text NOT NULL,
  "toEmail" text NOT NULL,
  status text NOT NULL CHECK (status IN ('SENT', 'FAILED')),
  "sentAt" timestamptz,
  error text,
  "idempotencyKey" text NOT NULL UNIQUE,
  "createdAt" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS system_email_logs_status_idx ON public.system_email_logs (status);
CREATE INDEX IF NOT EXISTS system_email_logs_template_idx ON public.system_email_logs (template);

-- RLS & Least-Privilege Grants
DO $$
DECLARE
  t text;
  tenant_tables text[] := ARRAY['orders', 'promo_redemptions', 'subscriptions'];
  server_tables text[] := ARRAY[
    'promo_codes',
    'order_counters',
    'payments',
    'payment_webhook_events',
    'unmatched_payments',
    'system_email_logs'
  ];
BEGIN
  FOREACH t IN ARRAY tenant_tables LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon, authenticated;', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO postgres;', t);
    IF NOT EXISTS (
      SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = t AND policyname = t || '_tenant_isolation_policy'
    ) THEN
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR ALL USING (current_user IN (''postgres'', ''checkin_user'', ''service_role'') OR "tenantId" = public.current_tenant_id()) WITH CHECK (current_user IN (''postgres'', ''checkin_user'', ''service_role'') OR "tenantId" = public.current_tenant_id());',
        t || '_tenant_isolation_policy', t
      );
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'checkin_user') THEN
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO checkin_user;', t);
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'checkin_app') THEN
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO checkin_app;', t);
    END IF;
  END LOOP;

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
END $$;
