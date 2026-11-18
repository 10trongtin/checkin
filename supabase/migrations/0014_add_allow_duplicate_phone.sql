-- ============================================================================
-- Migration 0014: Add allowDuplicatePhone column to events (§6.5, §9.1)
-- Drop hard partial unique index registrations_event_phone_active_idx so
-- duplicate enforcement depends on events.allowDuplicatePhone inside
-- SELECT ... FOR UPDATE transaction, and replace with non-unique lookup index.
-- ============================================================================

ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS "allowDuplicatePhone" boolean NOT NULL DEFAULT false;

DROP INDEX IF EXISTS public.registrations_event_phone_active_idx;

CREATE INDEX IF NOT EXISTS registrations_event_phone_idx
  ON public.registrations ("eventId", phone);
