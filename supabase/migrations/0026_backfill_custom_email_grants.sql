-- Gói E2 — Migration backfill riêng & idempotent cho quyền CUSTOM_EMAIL (Phase 2 v3 §3.5 E.3 & §15)
-- Ghi nhận grant 'CUSTOM_EMAIL' cho các tenant đã cấu hình máy chủ email riêng
-- và không bị tắt cờ kill-switch featureFlags.customEmailServerEnabled.
-- Chạy lại nhiều lần hoàn toàn an toàn, không tạo dòng trùng.

INSERT INTO public.tenant_feature_grants ("tenantId", feature, "grantedAt", "grantedBy", reason)
SELECT DISTINCT
  es."tenantId",
  'CUSTOM_EMAIL',
  now(),
  'SYSTEM_BACKFILL',
  'Đã bật từ Phase 1'
FROM public.email_settings es
JOIN public.tenants t ON t.id = es."tenantId"
WHERE es.scope = 'TENANT'
  AND es."tenantId" IS NOT NULL
  AND (
    es."smtpHost" IS NOT NULL
    OR es."apiKeyEncrypted" IS NOT NULL
    OR es."smtpPassEncrypted" IS NOT NULL
  )
  AND COALESCE((t."featureFlags"->>'customEmailServerEnabled')::boolean, true) = true
  AND NOT EXISTS (
    SELECT 1
    FROM public.tenant_feature_grants g
    WHERE g."tenantId" = es."tenantId"
      AND g.feature = 'CUSTOM_EMAIL'
      AND g."revokedAt" IS NULL
  )
ON CONFLICT DO NOTHING;

INSERT INTO public.audit_logs ("tenantId", action, "entityType", "entityId", detail)
SELECT
  g."tenantId",
  'billing.grant.backfill',
  'tenant_feature_grant',
  g.id,
  jsonb_build_object('feature', g.feature, 'reason', g.reason)
FROM public.tenant_feature_grants g
WHERE g.feature = 'CUSTOM_EMAIL'
  AND g."grantedBy" = 'SYSTEM_BACKFILL'
  AND g."revokedAt" IS NULL
  AND NOT EXISTS (
    SELECT 1
    FROM public.audit_logs a
    WHERE a.action = 'billing.grant.backfill'
      AND a."entityId" = g.id
  );
