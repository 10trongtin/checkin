-- ============================================================================
-- Migration 0001: Initial Core Schema (§9.1, §9.2, §12.3, §17.3)
-- Creates core multi-tenant tables, enums, constraints, indexes, and RLS.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ----------------------------------------------------------------------------
-- 1. Enums (§9.1)
-- ----------------------------------------------------------------------------
DO $$ BEGIN
  CREATE TYPE public.tenant_status AS ENUM ('ACTIVE', 'SUSPENDED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.tenant_plan AS ENUM ('INTERNAL', 'STANDARD', 'PREMIUM', 'CUSTOM');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.domain_type AS ENUM ('CUSTOM');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.domain_status AS ENUM (
    'PENDING_DNS',
    'PENDING_VERIFY',
    'SSL_PENDING',
    'ACTIVE',
    'FAILED',
    'DISABLED'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.event_status AS ENUM ('DRAFT', 'OPEN', 'CLOSED', 'ARCHIVED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.registration_status AS ENUM (
    'PENDING_APPROVAL',
    'REGISTERED',
    'CHECKED_IN',
    'CANCELLED',
    'EXPIRED',
    'REJECTED'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.checkin_method AS ENUM ('QR', 'MANUAL', 'ADMIN');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.user_role AS ENUM (
    'SUPER_ADMIN',
    'ADMIN',
    'EVENT_MANAGER',
    'RECEPTIONIST',
    'VIEWER'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.email_type AS ENUM ('INVITATION', 'REMINDER', 'THANK_YOU');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.email_status AS ENUM ('QUEUED', 'SENT', 'FAILED', 'BOUNCED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.email_sent_by AS ENUM ('SYSTEM', 'USER_SELF', 'ADMIN');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.email_settings_scope AS ENUM ('SYSTEM', 'TENANT', 'DOMAIN');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.email_provider_type AS ENUM ('SMTP', 'RESEND', 'SENDGRID', 'SES');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.job_type AS ENUM (
    'RENDER_INVITATION',
    'SEND_EMAIL',
    'SEND_REMINDER',
    'PUSH_REGISTRATION',
    'IMPORT_INVITES'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.job_status AS ENUM ('QUEUED', 'RUNNING', 'SUCCEEDED', 'FAILED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ----------------------------------------------------------------------------
-- 2. Helper Functions for updatedAt and RLS Tenant Context (§9.2, §17.3)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW."updatedAt" = timezone('utc', now());
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.current_tenant_id()
RETURNS uuid
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  v_tenant_str text;
BEGIN
  v_tenant_str := NULLIF(current_setting('app.current_tenant_id', true), '');
  IF v_tenant_str IS NOT NULL THEN
    RETURN v_tenant_str::uuid;
  END IF;

  BEGIN
    v_tenant_str := NULLIF(
      (NULLIF(current_setting('request.jwt.claims', true), '')::jsonb -> 'app_metadata' ->> 'tenantId'),
      ''
    );
    IF v_tenant_str IS NOT NULL THEN
      RETURN v_tenant_str::uuid;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RETURN NULL;
  END;

  RETURN NULL;
END;
$$;

-- ----------------------------------------------------------------------------
-- 3. Core Tables (§9.1)
-- ----------------------------------------------------------------------------

-- 3.1. tenants
CREATE TABLE IF NOT EXISTS public.tenants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 150),
  slug text NOT NULL UNIQUE,
  status public.tenant_status NOT NULL DEFAULT 'ACTIVE',
  plan public.tenant_plan NOT NULL DEFAULT 'INTERNAL',
  "planLimits" jsonb NULL,
  "primaryDomain" text NULL,
  "brandConfig" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "createdBy" uuid NULL,
  "createdAt" timestamptz NOT NULL DEFAULT timezone('utc', now()),
  "updatedAt" timestamptz NOT NULL DEFAULT timezone('utc', now())
);

-- 3.2. users (§9.1 + §12.3: linked to Supabase Auth via authUserId)
CREATE TABLE IF NOT EXISTS public.users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "tenantId" uuid NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  "authUserId" uuid NULL UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL,
  name text NOT NULL,
  email text NOT NULL UNIQUE,
  role public.user_role NOT NULL,
  "isActive" boolean NOT NULL DEFAULT true,
  "lastLoginAt" timestamptz NULL,
  "createdAt" timestamptz NOT NULL DEFAULT timezone('utc', now()),
  "updatedAt" timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT users_super_admin_tenant_check CHECK (
    (role = 'SUPER_ADMIN' AND "tenantId" IS NULL)
    OR (role <> 'SUPER_ADMIN' AND "tenantId" IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS users_tenant_id_idx ON public.users ("tenantId");

DO $$ BEGIN
  ALTER TABLE public.tenants
    ADD CONSTRAINT tenants_created_by_fkey
    FOREIGN KEY ("createdBy") REFERENCES public.users(id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 3.3. invitation_templates (§19.2)
CREATE TABLE IF NOT EXISTS public.invitation_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key text NOT NULL UNIQUE,
  name text NOT NULL,
  layout jsonb NOT NULL DEFAULT '{}'::jsonb,
  "isSystem" boolean NOT NULL DEFAULT true,
  "tenantId" uuid NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  "isActive" boolean NOT NULL DEFAULT true,
  "sortOrder" integer NOT NULL DEFAULT 0,
  "createdAt" timestamptz NOT NULL DEFAULT timezone('utc', now()),
  "updatedAt" timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS invitation_templates_tenant_id_idx ON public.invitation_templates ("tenantId");

-- 3.4. events (§9.1 core columns; §25.11 columns added in migration 0002)
CREATE TABLE IF NOT EXISTS public.events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "tenantId" uuid NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 3 AND 150),
  slug text NOT NULL UNIQUE,
  description text NULL,
  "startsAt" timestamptz NOT NULL,
  "endsAt" timestamptz NOT NULL,
  location text NOT NULL,
  "coverImageUrl" text NULL,
  capacity integer NULL CHECK (capacity IS NULL OR capacity >= 0),
  "registrationDeadline" timestamptz NOT NULL,
  "ticketPrefix" text NOT NULL DEFAULT 'PCT',
  "ticketExpiresAt" timestamptz NULL,
  status public.event_status NOT NULL DEFAULT 'DRAFT',
  "formConfig" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "invitationConfig" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "landingConfig" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "brandOverride" jsonb NULL,
  "lcdConfig" jsonb NOT NULL DEFAULT '{"welcomeDurationSeconds": 10}'::jsonb,
  "createdBy" uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  "createdAt" timestamptz NOT NULL DEFAULT timezone('utc', now()),
  "updatedAt" timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT events_ends_after_starts_check CHECK ("endsAt" > "startsAt")
);

CREATE INDEX IF NOT EXISTS events_tenant_id_idx ON public.events ("tenantId");

-- 3.5. event_domains (§9.1, §17.5)
CREATE TABLE IF NOT EXISTS public.event_domains (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "tenantId" uuid NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  "eventId" uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  hostname text NOT NULL UNIQUE,
  type public.domain_type NOT NULL DEFAULT 'CUSTOM',
  "isPrimary" boolean NOT NULL DEFAULT false,
  status public.domain_status NOT NULL DEFAULT 'PENDING_DNS',
  "txtToken" text NULL,
  "providerDomainId" text NULL,
  "sslStatus" text NULL,
  "lastCheckedAt" timestamptz NULL,
  "lastError" text NULL,
  "verifiedAt" timestamptz NULL,
  "createdAt" timestamptz NOT NULL DEFAULT timezone('utc', now()),
  "updatedAt" timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS event_domains_tenant_id_idx ON public.event_domains ("tenantId");
CREATE INDEX IF NOT EXISTS event_domains_event_id_idx ON public.event_domains ("eventId");
CREATE UNIQUE INDEX IF NOT EXISTS event_domains_one_active_primary_idx
  ON public.event_domains ("eventId")
  WHERE ("isPrimary" = true AND status = 'ACTIVE');

-- 3.6. event_assignments (§9.1, §11)
CREATE TABLE IF NOT EXISTS public.event_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "tenantId" uuid NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  "eventId" uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  "userId" uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  "assignmentRole" public.user_role NOT NULL,
  "createdAt" timestamptz NOT NULL DEFAULT timezone('utc', now()),
  "updatedAt" timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT event_assignments_event_user_unique UNIQUE ("eventId", "userId")
);

CREATE INDEX IF NOT EXISTS event_assignments_tenant_id_idx ON public.event_assignments ("tenantId");
CREATE INDEX IF NOT EXISTS event_assignments_user_id_idx ON public.event_assignments ("userId");

-- 3.7. agencies (§9.1)
CREATE TABLE IF NOT EXISTS public.agencies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "tenantId" uuid NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  "eventId" uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  name text NOT NULL,
  "isActive" boolean NOT NULL DEFAULT true,
  "sortOrder" integer NOT NULL DEFAULT 0,
  "createdAt" timestamptz NOT NULL DEFAULT timezone('utc', now()),
  "updatedAt" timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT agencies_tenant_event_name_unique UNIQUE ("tenantId", "eventId", name)
);

CREATE INDEX IF NOT EXISTS agencies_tenant_id_idx ON public.agencies ("tenantId");
CREATE INDEX IF NOT EXISTS agencies_event_id_idx ON public.agencies ("eventId");

-- 3.8. registrations (§9.1 core columns; §25.11 columns added in migration 0002)
CREATE TABLE IF NOT EXISTS public.registrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "tenantId" uuid NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  "eventId" uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  "agencyId" uuid NOT NULL REFERENCES public.agencies(id) ON DELETE RESTRICT,
  "fullName" text NOT NULL,
  phone text NOT NULL,
  email text NOT NULL,
  "avatarUrl" text NULL,
  "customFields" jsonb NOT NULL DEFAULT '{}'::jsonb,
  status public.registration_status NOT NULL DEFAULT 'REGISTERED',
  "ticketCode" text NULL UNIQUE,
  "ticketSignature" text NULL,
  "ticketVersion" integer NOT NULL DEFAULT 1,
  "invitationImageUrl" text NULL,
  "checkedInAt" timestamptz NULL,
  "checkedInBy" uuid NULL REFERENCES public.users(id) ON DELETE SET NULL,
  "checkinMethod" public.checkin_method NULL,
  "sourceIp" text NULL,
  "userAgent" text NULL,
  "createdAt" timestamptz NOT NULL DEFAULT timezone('utc', now()),
  "updatedAt" timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT registrations_checked_in_sync_check CHECK (
    (status = 'CHECKED_IN' AND "checkedInAt" IS NOT NULL)
    OR (status <> 'CHECKED_IN' AND "checkedInAt" IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS registrations_tenant_id_idx ON public.registrations ("tenantId");
CREATE INDEX IF NOT EXISTS registrations_event_id_idx ON public.registrations ("eventId");
CREATE INDEX IF NOT EXISTS registrations_agency_id_idx ON public.registrations ("agencyId");
CREATE UNIQUE INDEX IF NOT EXISTS registrations_event_phone_active_idx
  ON public.registrations ("eventId", phone)
  WHERE (status NOT IN ('CANCELLED', 'REJECTED', 'EXPIRED'));

-- 3.9. email_logs (§9.1)
CREATE TABLE IF NOT EXISTS public.email_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "tenantId" uuid NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  "registrationId" uuid NOT NULL REFERENCES public.registrations(id) ON DELETE CASCADE,
  "eventId" uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  type public.email_type NOT NULL,
  "toEmail" text NOT NULL,
  "fromDomain" text NULL,
  subject text NOT NULL,
  status public.email_status NOT NULL DEFAULT 'QUEUED',
  "providerMessageId" text NULL,
  "errorMessage" text NULL,
  "sentBy" public.email_sent_by NOT NULL DEFAULT 'SYSTEM',
  "createdAt" timestamptz NOT NULL DEFAULT timezone('utc', now()),
  "updatedAt" timestamptz NOT NULL DEFAULT timezone('utc', now()),
  "sentAt" timestamptz NULL
);

CREATE INDEX IF NOT EXISTS email_logs_tenant_id_idx ON public.email_logs ("tenantId");
CREATE INDEX IF NOT EXISTS email_logs_event_id_idx ON public.email_logs ("eventId");
CREATE INDEX IF NOT EXISTS email_logs_registration_id_idx ON public.email_logs ("registrationId");

-- 3.10. email_settings (§9.1, §10.5)
CREATE TABLE IF NOT EXISTS public.email_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "tenantId" uuid NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  scope public.email_settings_scope NOT NULL,
  "eventDomainId" uuid NULL REFERENCES public.event_domains(id) ON DELETE CASCADE,
  "providerType" public.email_provider_type NOT NULL DEFAULT 'SMTP',
  "fromName" text NOT NULL,
  "fromEmail" text NOT NULL,
  "smtpHost" text NULL,
  "smtpPort" integer NULL,
  "smtpUser" text NULL,
  "smtpPassEncrypted" text NULL,
  "apiKeyEncrypted" text NULL,
  "replyTo" text NULL,
  "invitationSubject" text NOT NULL,
  "invitationBodyHtml" text NOT NULL,
  "reminderSubject" text NOT NULL,
  "reminderBodyHtml" text NOT NULL,
  "thankYouSubject" text NULL,
  "thankYouBodyHtml" text NULL,
  "updatedBy" uuid NULL REFERENCES public.users(id) ON DELETE SET NULL,
  "createdAt" timestamptz NOT NULL DEFAULT timezone('utc', now()),
  "updatedAt" timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT email_settings_scope_tenant_check CHECK (
    (scope = 'SYSTEM' AND "tenantId" IS NULL)
    OR (scope <> 'SYSTEM' AND "tenantId" IS NOT NULL)
  ),
  CONSTRAINT email_settings_scope_domain_check CHECK (
    (scope = 'DOMAIN' AND "eventDomainId" IS NOT NULL)
    OR (scope <> 'DOMAIN' AND "eventDomainId" IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS email_settings_tenant_id_idx ON public.email_settings ("tenantId");
CREATE UNIQUE INDEX IF NOT EXISTS email_settings_system_unique_idx
  ON public.email_settings (scope)
  WHERE (scope = 'SYSTEM');
CREATE UNIQUE INDEX IF NOT EXISTS email_settings_tenant_unique_idx
  ON public.email_settings (scope, "tenantId")
  WHERE (scope = 'TENANT');
CREATE UNIQUE INDEX IF NOT EXISTS email_settings_domain_unique_idx
  ON public.email_settings ("eventDomainId")
  WHERE ("eventDomainId" IS NOT NULL);

-- 3.11. jobs (§5, §9.1)
CREATE TABLE IF NOT EXISTS public.jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "tenantId" uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  type public.job_type NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  "dedupeKey" text NULL UNIQUE,
  status public.job_status NOT NULL DEFAULT 'QUEUED',
  attempts integer NOT NULL DEFAULT 0,
  "lastError" text NULL,
  "runAfter" timestamptz NOT NULL DEFAULT timezone('utc', now()),
  "createdAt" timestamptz NOT NULL DEFAULT timezone('utc', now()),
  "updatedAt" timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS jobs_tenant_id_idx ON public.jobs ("tenantId");
CREATE INDEX IF NOT EXISTS jobs_status_run_after_idx ON public.jobs (status, "runAfter");

-- 3.12. audit_logs (§9.1, §12)
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "tenantId" uuid NULL REFERENCES public.tenants(id) ON DELETE SET NULL,
  "actorUserId" uuid NULL REFERENCES public.users(id) ON DELETE SET NULL,
  action text NOT NULL,
  "entityType" text NOT NULL,
  "entityId" uuid NULL,
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  ip text NULL,
  "createdAt" timestamptz NOT NULL DEFAULT timezone('utc', now()),
  "updatedAt" timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS audit_logs_tenant_id_idx ON public.audit_logs ("tenantId");
CREATE INDEX IF NOT EXISTS audit_logs_actor_user_id_idx ON public.audit_logs ("actorUserId");
CREATE INDEX IF NOT EXISTS audit_logs_entity_idx ON public.audit_logs ("entityType", "entityId");

-- ----------------------------------------------------------------------------
-- 4. UpdatedAt Triggers for 0001 Tables
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'tenants',
    'users',
    'invitation_templates',
    'events',
    'event_domains',
    'event_assignments',
    'agencies',
    'registrations',
    'email_logs',
    'email_settings',
    'jobs',
    'audit_logs'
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
  END LOOP;
END $$;

-- ----------------------------------------------------------------------------
-- 5. Row Level Security (RLS) (§9.2, §17.3)
-- ----------------------------------------------------------------------------
ALTER TABLE public.tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenants FORCE ROW LEVEL SECURITY;
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'tenants' AND policyname = 'tenants_isolation_policy'
  ) THEN
    CREATE POLICY tenants_isolation_policy ON public.tenants
      FOR ALL
      USING (id = public.current_tenant_id())
      WITH CHECK (id = public.current_tenant_id());
  END IF;
END $$;

ALTER TABLE public.invitation_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invitation_templates FORCE ROW LEVEL SECURITY;
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'invitation_templates' AND policyname = 'invitation_templates_isolation_policy'
  ) THEN
    CREATE POLICY invitation_templates_isolation_policy ON public.invitation_templates
      FOR ALL
      USING ("isSystem" = true OR "tenantId" = public.current_tenant_id())
      WITH CHECK ("tenantId" = public.current_tenant_id());
  END IF;
END $$;

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'users',
    'events',
    'event_domains',
    'event_assignments',
    'agencies',
    'registrations',
    'email_logs',
    'email_settings',
    'jobs',
    'audit_logs'
  ]
  LOOP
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

GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT SELECT, INSERT ON public.registrations, public.audit_logs TO anon;
GRANT SELECT ON public.tenants, public.events, public.event_domains, public.agencies, public.invitation_templates TO anon;
