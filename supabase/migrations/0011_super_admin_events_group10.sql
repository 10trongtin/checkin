-- ============================================================================
-- Migration 0011: Super Admin Event Management Group 10 (§10.8, §10.6, §10.7)
-- Adds 'DELETED' value to event_status enum & soft-delete / cancel / close
-- tracking columns on public.events (30-day restore window).
-- Zero DROP statements; purely additive forward-only migration.
-- ============================================================================

ALTER TYPE public.event_status ADD VALUE IF NOT EXISTS 'DELETED';

ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS "deletedAt" timestamptz,
  ADD COLUMN IF NOT EXISTS "deletedBy" uuid REFERENCES public.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS "deleteReason" text,
  ADD COLUMN IF NOT EXISTS "restoreDeadlineAt" timestamptz,
  ADD COLUMN IF NOT EXISTS "preDeleteStatus" text,
  ADD COLUMN IF NOT EXISTS "cancelledAt" timestamptz,
  ADD COLUMN IF NOT EXISTS "cancelReason" text,
  ADD COLUMN IF NOT EXISTS "closedReason" text;

CREATE INDEX IF NOT EXISTS "events_deleted_at_idx" ON public.events ("deletedAt");
CREATE INDEX IF NOT EXISTS "events_restore_deadline_idx" ON public.events ("restoreDeadlineAt");
