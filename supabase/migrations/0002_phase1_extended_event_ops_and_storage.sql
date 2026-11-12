-- ============================================================================
-- Migration 0002: Phase 1 Extended Event Operations & Storage (§25.11, §26, §5)
-- Creates §25.11 tables, adds §25.11/§26 columns to core tables, enables RLS,
-- and provisions private Storage buckets `avatars` and `invitations`.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Enums (§25.1, §25.4, §25.6, §25.8, §25.9, §25.11)
-- ----------------------------------------------------------------------------
DO $$ BEGIN
  CREATE TYPE public.event_preset_key AS ENUM (
    'LE_MO_BAN',
    'THAM_QUAN_NHA_MAU',
    'SU_KIEN_MO'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.registration_mode AS ENUM (
    'OPEN',
    'APPROVAL',
    'INVITE_ONLY'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.registration_source AS ENUM (
    'PUBLIC',
    'WALK_IN',
    'ADMIN'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.invite_entry_status AS ENUM (
    'INVITED',
    'CLAIMED'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.integration_event_kind AS ENUM (
    'REGISTRATION_CREATED',
    'REGISTRATION_APPROVED',
    'CHECKED_IN',
    'TEST'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.integration_delivery_status AS ENUM (
    'QUEUED',
    'SENT',
    'FAILED'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.consent_purpose_key AS ENUM (
    'EVENT_PROCESSING',
    'LCD_DISPLAY',
    'MARKETING'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.consent_source AS ENUM (
    'PUBLIC',
    'WALK_IN',
    'ADMIN_RECORD'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ----------------------------------------------------------------------------
-- 2. Tables of §25.11
-- ----------------------------------------------------------------------------

-- 2.1. attendee_types (§25.2, §25.11)
CREATE TABLE IF NOT EXISTS public.attendee_types (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "tenantId" uuid NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  "eventId" uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  code text NOT NULL,
  name text NOT NULL,
  "colorHex" text NOT NULL CHECK ("colorHex" ~ '^#[0-9A-Fa-f]{6}$'),
  quota integer NULL CHECK (quota IS NULL OR quota >= 0),
  "publicSelectable" boolean NOT NULL DEFAULT true,
  "receptionNote" text NULL,
  "sortOrder" integer NOT NULL DEFAULT 0,
  "isActive" boolean NOT NULL DEFAULT true,
  "createdAt" timestamptz NOT NULL DEFAULT timezone('utc', now()),
  "updatedAt" timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT attendee_types_event_code_unique UNIQUE ("eventId", code)
);

CREATE INDEX IF NOT EXISTS attendee_types_tenant_id_idx ON public.attendee_types ("tenantId");
CREATE INDEX IF NOT EXISTS attendee_types_event_id_idx ON public.attendee_types ("eventId");

-- 2.2. event_time_slots (§25.3, §25.11)
CREATE TABLE IF NOT EXISTS public.event_time_slots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "tenantId" uuid NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  "eventId" uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  label text NOT NULL,
  "startsAt" timestamptz NOT NULL,
  "endsAt" timestamptz NOT NULL,
  capacity integer NULL CHECK (capacity IS NULL OR capacity >= 0),
  "sortOrder" integer NOT NULL DEFAULT 0,
  "isActive" boolean NOT NULL DEFAULT true,
  "createdAt" timestamptz NOT NULL DEFAULT timezone('utc', now()),
  "updatedAt" timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT event_time_slots_ends_after_starts_check CHECK ("endsAt" > "startsAt")
);

CREATE INDEX IF NOT EXISTS event_time_slots_tenant_id_idx ON public.event_time_slots ("tenantId");
CREATE INDEX IF NOT EXISTS event_time_slots_event_id_idx ON public.event_time_slots ("eventId");

-- 2.3. invite_imports (§25.4, §25.11)
CREATE TABLE IF NOT EXISTS public.invite_imports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "tenantId" uuid NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  "eventId" uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  "importedBy" uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  "totalRows" integer NOT NULL DEFAULT 0,
  "importedCount" integer NOT NULL DEFAULT 0,
  "duplicateCount" integer NOT NULL DEFAULT 0,
  "errorCount" integer NOT NULL DEFAULT 0,
  errors jsonb NOT NULL DEFAULT '[]'::jsonb,
  "createdAt" timestamptz NOT NULL DEFAULT timezone('utc', now()),
  "updatedAt" timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS invite_imports_tenant_id_idx ON public.invite_imports ("tenantId");
CREATE INDEX IF NOT EXISTS invite_imports_event_id_idx ON public.invite_imports ("eventId");

-- 2.4. invite_list_entries (§25.4, §25.11)
CREATE TABLE IF NOT EXISTS public.invite_list_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "tenantId" uuid NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  "eventId" uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  "importId" uuid NOT NULL REFERENCES public.invite_imports(id) ON DELETE CASCADE,
  "fullName" text NULL,
  phone text NOT NULL,
  email text NULL,
  "agencyId" uuid NULL REFERENCES public.agencies(id) ON DELETE SET NULL,
  "attendeeTypeId" uuid NULL REFERENCES public.attendee_types(id) ON DELETE SET NULL,
  "timeSlotId" uuid NULL REFERENCES public.event_time_slots(id) ON DELETE SET NULL,
  status public.invite_entry_status NOT NULL DEFAULT 'INVITED',
  "registrationId" uuid NULL REFERENCES public.registrations(id) ON DELETE SET NULL,
  "createdAt" timestamptz NOT NULL DEFAULT timezone('utc', now()),
  "updatedAt" timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS invite_list_entries_tenant_id_idx ON public.invite_list_entries ("tenantId");
CREATE INDEX IF NOT EXISTS invite_list_entries_event_id_idx ON public.invite_list_entries ("eventId");
CREATE INDEX IF NOT EXISTS invite_list_entries_import_id_idx ON public.invite_list_entries ("importId");
CREATE UNIQUE INDEX IF NOT EXISTS invite_list_entries_event_phone_invited_idx
  ON public.invite_list_entries ("eventId", phone)
  WHERE (status = 'INVITED');

-- 2.5. event_integrations (§25.8, §25.11)
CREATE TABLE IF NOT EXISTS public.event_integrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "tenantId" uuid NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  "eventId" uuid NOT NULL UNIQUE REFERENCES public.events(id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT false,
  "destinationUrl" text NOT NULL DEFAULT '',
  "signingSecretEncrypted" text NULL,
  events jsonb NOT NULL DEFAULT '[]'::jsonb,
  "updatedBy" uuid NULL REFERENCES public.users(id) ON DELETE SET NULL,
  "createdAt" timestamptz NOT NULL DEFAULT timezone('utc', now()),
  "updatedAt" timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS event_integrations_tenant_id_idx ON public.event_integrations ("tenantId");

-- 2.6. integration_deliveries (§25.8, §25.11)
CREATE TABLE IF NOT EXISTS public.integration_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "tenantId" uuid NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  "eventId" uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  "integrationId" uuid NOT NULL REFERENCES public.event_integrations(id) ON DELETE CASCADE,
  "registrationId" uuid NULL REFERENCES public.registrations(id) ON DELETE SET NULL,
  "eventKind" public.integration_event_kind NOT NULL,
  "dedupeKey" text NOT NULL UNIQUE,
  status public.integration_delivery_status NOT NULL DEFAULT 'QUEUED',
  attempts integer NOT NULL DEFAULT 0,
  "lastError" text NULL,
  "createdAt" timestamptz NOT NULL DEFAULT timezone('utc', now()),
  "updatedAt" timestamptz NOT NULL DEFAULT timezone('utc', now()),
  "sentAt" timestamptz NULL
);

CREATE INDEX IF NOT EXISTS integration_deliveries_tenant_id_idx ON public.integration_deliveries ("tenantId");
CREATE INDEX IF NOT EXISTS integration_deliveries_event_id_idx ON public.integration_deliveries ("eventId");
CREATE INDEX IF NOT EXISTS integration_deliveries_integration_id_idx ON public.integration_deliveries ("integrationId");
CREATE INDEX IF NOT EXISTS integration_deliveries_registration_id_idx ON public.integration_deliveries ("registrationId");

-- 2.7. registration_consents (§25.9, §25.11, §21)
CREATE TABLE IF NOT EXISTS public.registration_consents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "tenantId" uuid NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  "registrationId" uuid NULL REFERENCES public.registrations(id) ON DELETE SET NULL,
  "purposeKey" public.consent_purpose_key NOT NULL,
  granted boolean NOT NULL,
  "textVersion" text NOT NULL,
  "textHash" text NOT NULL,
  source public.consent_source NOT NULL,
  ip text NULL,
  "userAgent" text NULL,
  "createdAt" timestamptz NOT NULL DEFAULT timezone('utc', now()),
  "updatedAt" timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS registration_consents_tenant_id_idx ON public.registration_consents ("tenantId");
CREATE INDEX IF NOT EXISTS registration_consents_reg_purpose_created_idx
  ON public.registration_consents ("registrationId", "purposeKey", "createdAt");

-- ----------------------------------------------------------------------------
-- 3. Additional §25.11 / §26 Columns on Core Tables
-- ----------------------------------------------------------------------------

-- 3.1. events columns (§9.1, §25.11, §26.1)
ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS "presetKey" public.event_preset_key NULL,
  ADD COLUMN IF NOT EXISTS "registrationMode" public.registration_mode NOT NULL DEFAULT 'OPEN',
  ADD COLUMN IF NOT EXISTS "slotsEnabled" boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "companionsEnabled" boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "reminderConfig" jsonb NOT NULL DEFAULT '{"autoEnabled": false, "offsetsHours": []}'::jsonb,
  ADD COLUMN IF NOT EXISTS "notifyOnRejection" boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "consentConfig" jsonb NOT NULL DEFAULT '{"textVersion": "DRAFT-0.0", "purposes": []}'::jsonb,
  ADD COLUMN IF NOT EXISTS "embedConfig" jsonb NOT NULL DEFAULT '{"enabled": false, "allowedOrigins": []}'::jsonb;

-- 3.2. agencies columns (§9.1, §25.5, §25.11)
ALTER TABLE public.agencies
  ADD COLUMN IF NOT EXISTS quota integer NULL CHECK (quota IS NULL OR quota >= 0);

-- 3.3. registrations columns (§9.1, §25.11)
ALTER TABLE public.registrations
  ADD COLUMN IF NOT EXISTS "attendeeTypeId" uuid NOT NULL REFERENCES public.attendee_types(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS "timeSlotId" uuid NULL REFERENCES public.event_time_slots(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS "plannedGuestCount" integer NOT NULL DEFAULT 0 CHECK ("plannedGuestCount" BETWEEN 0 AND 10),
  ADD COLUMN IF NOT EXISTS "actualGuestCount" integer NULL CHECK ("actualGuestCount" IS NULL OR "actualGuestCount" >= 0),
  ADD COLUMN IF NOT EXISTS "checkedInPartySize" integer NULL CHECK ("checkedInPartySize" IS NULL OR "checkedInPartySize" >= 1),
  ADD COLUMN IF NOT EXISTS "registrationSource" public.registration_source NOT NULL DEFAULT 'PUBLIC',
  ADD COLUMN IF NOT EXISTS "inviteEntryId" uuid NULL REFERENCES public.invite_list_entries(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS "approvedBy" uuid NULL REFERENCES public.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS "approvedAt" timestamptz NULL,
  ADD COLUMN IF NOT EXISTS "rejectionReason" text NULL;

CREATE INDEX IF NOT EXISTS registrations_attendee_type_id_idx ON public.registrations ("attendeeTypeId");
CREATE INDEX IF NOT EXISTS registrations_time_slot_id_idx ON public.registrations ("timeSlotId");
CREATE INDEX IF NOT EXISTS registrations_invite_entry_id_idx ON public.registrations ("inviteEntryId");

-- 3.4. email_logs columns (§9.1, §25.7, §25.11)
ALTER TABLE public.email_logs
  ADD COLUMN IF NOT EXISTS "reminderOffsetHours" integer NULL;

-- ----------------------------------------------------------------------------
-- 4. UpdatedAt Triggers & RLS for 0002 Tables (§9.2, §17.3)
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'attendee_types',
    'event_time_slots',
    'invite_imports',
    'invite_list_entries',
    'event_integrations',
    'integration_deliveries',
    'registration_consents'
  ]
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_trigger WHERE tgname = format('set_%s_updated_at', t)
    ) THEN
      EXECUTE format(
        'CREATE TRIGGER set_%I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();',
        t, t
      );
    END IF;

    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', t);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY;', t);
    IF NOT EXISTS (
      SELECT 1 FROM pg_policies
      WHERE schemaname = 'public'
        AND tablename = t
        AND policyname = format('%s_tenant_isolation_policy', t)
    ) THEN
      EXECUTE format(
        'CREATE POLICY %I_tenant_isolation_policy ON public.%I FOR ALL USING ("tenantId" = public.current_tenant_id()) WITH CHECK ("tenantId" = public.current_tenant_id());',
        t, t
      );
    END IF;
  END LOOP;
END $$;

GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.attendee_types,
  public.event_time_slots,
  public.invite_imports,
  public.invite_list_entries,
  public.event_integrations,
  public.integration_deliveries,
  public.registration_consents
TO authenticated;

GRANT SELECT ON public.attendee_types, public.event_time_slots TO anon;
GRANT SELECT, INSERT ON public.registration_consents TO anon;

-- ----------------------------------------------------------------------------
-- 5. Supabase Storage Buckets (`avatars`, `invitations`) (§5, §12.5, §12.6, §17.3)
-- ----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('avatars', 'avatars', false, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp']),
  ('invitations', 'invitations', false, 10485760, ARRAY['image/png', 'image/jpeg'])
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'storage_tenant_isolation_select'
  ) THEN
    CREATE POLICY storage_tenant_isolation_select ON storage.objects
      FOR SELECT TO authenticated
      USING (
        bucket_id IN ('avatars', 'invitations')
        AND (storage.foldername(name))[1] = 'tenants'
        AND (storage.foldername(name))[2] = public.current_tenant_id()::text
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'storage_tenant_isolation_insert'
  ) THEN
    CREATE POLICY storage_tenant_isolation_insert ON storage.objects
      FOR INSERT TO authenticated
      WITH CHECK (
        bucket_id IN ('avatars', 'invitations')
        AND (storage.foldername(name))[1] = 'tenants'
        AND (storage.foldername(name))[2] = public.current_tenant_id()::text
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'storage_tenant_isolation_update'
  ) THEN
    CREATE POLICY storage_tenant_isolation_update ON storage.objects
      FOR UPDATE TO authenticated
      USING (
        bucket_id IN ('avatars', 'invitations')
        AND (storage.foldername(name))[1] = 'tenants'
        AND (storage.foldername(name))[2] = public.current_tenant_id()::text
      )
      WITH CHECK (
        bucket_id IN ('avatars', 'invitations')
        AND (storage.foldername(name))[1] = 'tenants'
        AND (storage.foldername(name))[2] = public.current_tenant_id()::text
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'storage_tenant_isolation_delete'
  ) THEN
    CREATE POLICY storage_tenant_isolation_delete ON storage.objects
      FOR DELETE TO authenticated
      USING (
        bucket_id IN ('avatars', 'invitations')
        AND (storage.foldername(name))[1] = 'tenants'
        AND (storage.foldername(name))[2] = public.current_tenant_id()::text
      );
  END IF;
END $$;
