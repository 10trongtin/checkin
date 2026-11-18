-- Migration 0018: GÓI U7 — data_snapshots, restore_requests, data_subject_requests (§28.10, §28.11, §28.13)

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'snapshot_type') THEN
    CREATE TYPE public.snapshot_type AS ENUM ('AUTO', 'MANUAL');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'restore_scope') THEN
    CREATE TYPE public.restore_scope AS ENUM ('TENANT', 'EVENT');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'restore_request_status') THEN
    CREATE TYPE public.restore_request_status AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'DONE');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'dsr_type') THEN
    CREATE TYPE public.dsr_type AS ENUM ('DELETE', 'CORRECT', 'EXPORT');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'dsr_status') THEN
    CREATE TYPE public.dsr_status AS ENUM ('PENDING', 'IN_PROGRESS', 'DONE', 'REJECTED');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.data_snapshots (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "tenantId" uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  "type" public.snapshot_type NOT NULL DEFAULT 'AUTO',
  "storagePath" text NOT NULL,
  "sizeBytes" integer NOT NULL DEFAULT 0,
  "registrationCount" integer NOT NULL DEFAULT 0,
  "eventCount" integer NOT NULL DEFAULT 0,
  "createdAt" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "data_snapshots_tenant_id_idx" ON public.data_snapshots ("tenantId");
CREATE INDEX IF NOT EXISTS "data_snapshots_created_at_idx" ON public.data_snapshots ("createdAt");

CREATE TABLE IF NOT EXISTS public.restore_requests (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "tenantId" uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  "requestedBy" uuid REFERENCES public.users(id) ON DELETE SET NULL,
  "scope" public.restore_scope NOT NULL DEFAULT 'TENANT',
  "eventId" uuid REFERENCES public.events(id) ON DELETE SET NULL,
  "snapshotId" uuid REFERENCES public.data_snapshots(id) ON DELETE SET NULL,
  "reason" text NOT NULL,
  "status" public.restore_request_status NOT NULL DEFAULT 'PENDING',
  "handledBy" uuid REFERENCES public.users(id) ON DELETE SET NULL,
  "handledAt" timestamptz,
  "createdAt" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "restore_requests_tenant_id_idx" ON public.restore_requests ("tenantId");
CREATE INDEX IF NOT EXISTS "restore_requests_requested_by_idx" ON public.restore_requests ("requestedBy");
CREATE INDEX IF NOT EXISTS "restore_requests_handled_by_idx" ON public.restore_requests ("handledBy");

CREATE TABLE IF NOT EXISTS public.data_subject_requests (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "tenantId" uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  "registrationId" uuid REFERENCES public.registrations(id) ON DELETE SET NULL,
  "requesterName" text NOT NULL,
  "requesterContact" text NOT NULL,
  "type" public.dsr_type NOT NULL DEFAULT 'DELETE',
  "detail" text NOT NULL DEFAULT '',
  "status" public.dsr_status NOT NULL DEFAULT 'PENDING',
  "dueAt" timestamptz NOT NULL,
  "handledBy" uuid REFERENCES public.users(id) ON DELETE SET NULL,
  "handledAt" timestamptz,
  "note" text,
  "createdAt" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "data_subject_requests_tenant_id_idx" ON public.data_subject_requests ("tenantId");
CREATE INDEX IF NOT EXISTS "data_subject_requests_registration_id_idx" ON public.data_subject_requests ("registrationId");
CREATE INDEX IF NOT EXISTS "data_subject_requests_handled_by_idx" ON public.data_subject_requests ("handledBy");

ALTER TABLE public.data_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.restore_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.data_subject_requests ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.data_snapshots FROM anon, authenticated;
REVOKE ALL ON public.restore_requests FROM anon, authenticated;
REVOKE ALL ON public.data_subject_requests FROM anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.data_snapshots TO postgres;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.restore_requests TO postgres;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.data_subject_requests TO postgres;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'checkin_user') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.data_snapshots TO checkin_user;
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.restore_requests TO checkin_user;
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.data_subject_requests TO checkin_user;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'checkin_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.data_snapshots TO checkin_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.restore_requests TO checkin_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.data_subject_requests TO checkin_app;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='data_snapshots' AND policyname='data_snapshots_server_only') THEN
    CREATE POLICY "data_snapshots_server_only" ON public.data_snapshots
      FOR ALL TO PUBLIC
      USING (current_user IN ('postgres', 'checkin_app', 'checkin_user', 'service_role'))
      WITH CHECK (current_user IN ('postgres', 'checkin_app', 'checkin_user', 'service_role'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='restore_requests' AND policyname='restore_requests_server_only') THEN
    CREATE POLICY "restore_requests_server_only" ON public.restore_requests
      FOR ALL TO PUBLIC
      USING (current_user IN ('postgres', 'checkin_app', 'checkin_user', 'service_role'))
      WITH CHECK (current_user IN ('postgres', 'checkin_app', 'checkin_user', 'service_role'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='data_subject_requests' AND policyname='data_subject_requests_server_only') THEN
    CREATE POLICY "data_subject_requests_server_only" ON public.data_subject_requests
      FOR ALL TO PUBLIC
      USING (current_user IN ('postgres', 'checkin_app', 'checkin_user', 'service_role'))
      WITH CHECK (current_user IN ('postgres', 'checkin_app', 'checkin_user', 'service_role'));
  END IF;
END $$;
