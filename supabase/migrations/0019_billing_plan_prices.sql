-- Phase 2 Batch 2 — Gói a: Bảng plan_prices (§9.1) + seed giá khởi tạo theo thiết kế v2 (§2.1)
-- Ghi chú: Giá trong seed chỉ là giá khởi tạo mặc định, Super Admin chỉnh sửa được ở nhóm 11 không cần deploy.

CREATE TABLE IF NOT EXISTS public.plan_prices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan public.tenant_plan NOT NULL,
  cycle text NOT NULL CHECK (cycle IN ('MONTHLY', 'YEARLY')),
  "priceVnd" integer NOT NULL CHECK ("priceVnd" >= 0),
  "effectiveFrom" timestamptz NOT NULL DEFAULT now(),
  "isActive" boolean NOT NULL DEFAULT true,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS plan_prices_plan_cycle_key
  ON public.plan_prices (plan, cycle);

CREATE INDEX IF NOT EXISTS plan_prices_is_active_idx
  ON public.plan_prices ("isActive");

ALTER TABLE public.plan_prices ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'plan_prices' AND policyname = 'plan_prices_public_read'
  ) THEN
    CREATE POLICY plan_prices_public_read
      ON public.plan_prices
      FOR SELECT
      USING ("isActive" = true);
  END IF;
END $$;

-- Seed giá khởi tạo (v2 §2.1: Cơ bản 49.000đ/tháng, 490.000đ/năm; Nâng cao 99.000đ/tháng, 990.000đ/năm)
INSERT INTO public.plan_prices (plan, cycle, "priceVnd", "isActive")
VALUES
  ('STANDARD', 'MONTHLY', 49000, true),
  ('STANDARD', 'YEARLY', 490000, true),
  ('PREMIUM', 'MONTHLY', 99000, true),
  ('PREMIUM', 'YEARLY', 990000, true)
ON CONFLICT (plan, cycle) DO NOTHING;
