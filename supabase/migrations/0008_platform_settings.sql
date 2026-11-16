-- ============================================================================
-- Migration 0008: System platform settings table (API #33, §10.6, §17.4/§17.6)
-- Stores SaaS defaults, wildcard DNS/SSL readiness flag, security policies,
-- and operational defaults. Note: migration 0007 was already committed for
-- dropping actualGuestCount, so sequential numbering continues at 0008.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.platform_settings (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "key" text NOT NULL UNIQUE DEFAULT 'default',
  "allowNewTenantCustomDomains" boolean NOT NULL DEFAULT true,
  "defaultMaxCustomDomainsPerEvent" integer,
  "defaultPlan" public.tenant_plan NOT NULL DEFAULT 'STANDARD',
  "wildcardSubdomainConfigured" boolean NOT NULL DEFAULT false,
  "securityPolicy" jsonb NOT NULL DEFAULT '{"inviteExpiryHours":48,"resetPasswordExpiryHours":1,"maxFailedLogins":5,"lockoutMinutes":15,"sessionHours":12,"passwordRemindDays":180}'::jsonb,
  "operationalDefaults" jsonb NOT NULL DEFAULT '{"defaultLcdWelcomeSeconds":10,"defaultTicketExpiresHoursAfterEnd":12,"maintenanceMode":false}'::jsonb,
  "systemEmailTemplates" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "updatedBy" uuid REFERENCES public.users(id) ON DELETE SET NULL,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "platform_settings_updated_by_idx"
  ON public.platform_settings ("updatedBy");

INSERT INTO public.platform_settings ("key")
VALUES ('default')
ON CONFLICT ("key") DO NOTHING;

ALTER TABLE public.platform_settings ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.platform_settings FROM anon;
REVOKE ALL ON public.platform_settings FROM authenticated;

GRANT SELECT ON public.platform_settings TO checkin_app;
GRANT SELECT, INSERT, UPDATE ON public.platform_settings TO postgres;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'checkin_user') THEN
    GRANT SELECT, INSERT, UPDATE ON public.platform_settings TO checkin_user;
  END IF;
END $$;

DROP POLICY IF EXISTS "platform_settings_server_read" ON public.platform_settings;
CREATE POLICY "platform_settings_server_read" ON public.platform_settings
  FOR SELECT TO PUBLIC
  USING (current_user IN ('postgres', 'checkin_app', 'checkin_user', 'service_role'));

DROP POLICY IF EXISTS "platform_settings_server_write" ON public.platform_settings;
CREATE POLICY "platform_settings_server_write" ON public.platform_settings
  FOR ALL TO PUBLIC
  USING (current_user IN ('postgres', 'checkin_user', 'service_role'))
  WITH CHECK (current_user IN ('postgres', 'checkin_user', 'service_role'));
