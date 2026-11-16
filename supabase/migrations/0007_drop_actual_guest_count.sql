-- ============================================================================
-- Migration 0007: Drop actualGuestCount column from registrations (§9.1, §25.6)
-- Note: Do not edit older migrations; drop column forward-only.
-- ============================================================================

ALTER TABLE public.registrations
  DROP COLUMN IF EXISTS "actualGuestCount";
