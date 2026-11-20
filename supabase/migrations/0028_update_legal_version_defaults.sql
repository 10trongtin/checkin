-- Task 4 — Cập nhật SQL column DEFAULT & các event cũ còn 'DRAFT-0.0' sang '2026-11-v1' (idempotent)

ALTER TABLE public.events
  ALTER COLUMN "consentConfig"
  SET DEFAULT '{"textVersion": "2026-11-v1", "checkboxLabel": "Tôi đã đọc và đồng ý với Chính sách quyền riêng tư"}'::jsonb;

ALTER TABLE public.trial_signups
  ALTER COLUMN "termsVersion" SET DEFAULT '2026-11-v1',
  ALTER COLUMN "privacyVersion" SET DEFAULT '2026-11-v1';

UPDATE public.events
SET "consentConfig" = jsonb_set(
      COALESCE("consentConfig", '{}'::jsonb),
      '{textVersion}',
      '"2026-11-v1"'::jsonb,
      true
    ),
    "updatedAt" = now()
WHERE COALESCE("consentConfig"->>'textVersion', '') = 'DRAFT-0.0';
