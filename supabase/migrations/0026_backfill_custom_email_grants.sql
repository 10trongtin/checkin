-- Gói E2 — Migration backfill riêng & idempotent cho quyền CUSTOM_EMAIL (Phase 2 v3 §3.5 E.3 & §15)
-- Ghi nhận grant 'CUSTOM_EMAIL' cho các tenant Phase 1 đã bật customEmailServerEnabled = true.
-- Chạy lại nhiều lần hoàn toàn an toàn, không tạo dòng trùng.

INSERT INTO public.tenant_feature_grants ("tenantId", feature, "grantedAt", "grantedBy", reason)
SELECT
  es."tenantId",
  'CUSTOM_EMAIL',
  now(),
  'SYSTEM_BACKFILL',
  'Đã bật từ Phase 1'
FROM public.email_settings es
WHERE es.scope = 'TENANT'
  AND es."tenantId" IS NOT NULL
  AND es."customEmailServerEnabled" = true
  AND NOT EXISTS (
    SELECT 1
    FROM public.tenant_feature_grants g
    WHERE g."tenantId" = es."tenantId"
      AND g.feature = 'CUSTOM_EMAIL'
      AND g."revokedAt" IS NULL
  );
