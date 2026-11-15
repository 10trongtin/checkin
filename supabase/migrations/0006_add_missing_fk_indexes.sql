-- ============================================================================
-- Migration 0006: Add missing foreign key indexes (#17 / Supabase Advisors)
-- Resolves all 11 unindexed_foreign_keys recommendations on public tables.
-- ============================================================================

CREATE INDEX IF NOT EXISTS "tenants_created_by_idx"
  ON "public"."tenants" ("createdBy");

CREATE INDEX IF NOT EXISTS "events_created_by_idx"
  ON "public"."events" ("createdBy");

CREATE INDEX IF NOT EXISTS "invite_imports_imported_by_idx"
  ON "public"."invite_imports" ("importedBy");

CREATE INDEX IF NOT EXISTS "invite_list_entries_agency_id_idx"
  ON "public"."invite_list_entries" ("agencyId");

CREATE INDEX IF NOT EXISTS "invite_list_entries_attendee_type_id_idx"
  ON "public"."invite_list_entries" ("attendeeTypeId");

CREATE INDEX IF NOT EXISTS "invite_list_entries_time_slot_id_idx"
  ON "public"."invite_list_entries" ("timeSlotId");

CREATE INDEX IF NOT EXISTS "invite_list_entries_registration_id_idx"
  ON "public"."invite_list_entries" ("registrationId");

CREATE INDEX IF NOT EXISTS "registrations_checked_in_by_idx"
  ON "public"."registrations" ("checkedInBy");

CREATE INDEX IF NOT EXISTS "registrations_approved_by_idx"
  ON "public"."registrations" ("approvedBy");

CREATE INDEX IF NOT EXISTS "email_settings_updated_by_idx"
  ON "public"."email_settings" ("updatedBy");

CREATE INDEX IF NOT EXISTS "event_integrations_updated_by_idx"
  ON "public"."event_integrations" ("updatedBy");
