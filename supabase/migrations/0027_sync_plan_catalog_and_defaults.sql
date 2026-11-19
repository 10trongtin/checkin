-- Task 4 — Đồng bộ hạn mức plan_catalog theo Phase 2 Spec v2 & dọn dữ liệu test cũ (idempotent, non-destructive)

-- 1. Đồng bộ hạn mức mặc định Phase 2 Spec v2 cho STANDARD (500) & PREMIUM (5.000) nếu vẫn đang ở seed Phase 1 cũ
UPDATE public.plan_catalog
SET "maxRegistrationsPerEvent" = 500,
    "updatedAt" = now()
WHERE key = 'STANDARD'
  AND "isSystem" = true
  AND "maxRegistrationsPerEvent" = 2000;

UPDATE public.plan_catalog
SET "maxRegistrationsPerEvent" = 5000,
    "updatedAt" = now()
WHERE key = 'PREMIUM'
  AND "isSystem" = true
  AND "maxRegistrationsPerEvent" = 10000;

-- 2. Vô hiệu hoá bản ghi test cũ (BIZ_6_155) nếu không có tenant nào tham chiếu
UPDATE public.plan_catalog p
SET "isActive" = false,
    "updatedAt" = now()
WHERE p.key = 'BIZ_6_155'
  AND p."isSystem" = false
  AND p."isActive" = true
  AND NOT EXISTS (
    SELECT 1 FROM public.tenants t WHERE t.plan::text = p.key
  );

-- 3. Dọn chuỗi lockdownReason test cũ nếu đang tắt lockdownEnabled
UPDATE public.platform_settings
SET "operationalDefaults" = jsonb_set(
      COALESCE("operationalDefaults", '{}'::jsonb),
      '{lockdownReason}',
      'null'::jsonb,
      true
    ),
    "updatedAt" = now()
WHERE key = 'default'
  AND COALESCE(("operationalDefaults"->>'lockdownEnabled')::boolean, false) = false
  AND "operationalDefaults"->>'lockdownReason' = 'Cleanup test U6';
