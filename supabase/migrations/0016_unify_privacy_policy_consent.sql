-- ============================================================================
-- Migration 0016: Unify 3 Consent Checkboxes into 1 Privacy Policy Consent (GÓI U5, §25.9, §25.11)
-- - Adds 'PRIVACY_POLICY' to public.consent_purpose_key while keeping legacy enum
--   labels intact at the physical DB level so existing historical rows in
--   public.registration_consents remain 100% immutable proof (no UPDATE/DELETE).
-- - Converts public.events."consentConfig" to { textVersion, checkboxLabel }.
-- ============================================================================

ALTER TYPE public.consent_purpose_key ADD VALUE IF NOT EXISTS 'PRIVACY_POLICY';

ALTER TABLE public.events
  ALTER COLUMN "consentConfig"
  SET DEFAULT '{"textVersion": "DRAFT-0.0", "checkboxLabel": "Tôi đã đọc và đồng ý với Chính sách quyền riêng tư"}'::jsonb;

UPDATE public.events
SET "consentConfig" = jsonb_build_object(
  'textVersion', COALESCE(NULLIF("consentConfig"->>'textVersion', ''), 'DRAFT-0.0'),
  'checkboxLabel', COALESCE(
    NULLIF("consentConfig"->>'checkboxLabel', ''),
    'Tôi đã đọc và đồng ý với Chính sách quyền riêng tư'
  )
)
WHERE "consentConfig" IS NULL
   OR NOT ("consentConfig" ? 'checkboxLabel')
   OR ("consentConfig" ? 'purposes');
