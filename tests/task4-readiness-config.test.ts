import { describe, it, expect, afterEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { verifyCronSecret } from "@/lib/billing/crons";
import {
  DEFAULT_LEGAL_DOCUMENT_VERSION,
  DEFAULT_PRIVACY_VERSION,
  DEFAULT_TERMS_VERSION,
} from "@/lib/legal";
import { DEFAULT_CONSENT_TEXT_VERSION, EVENT_PRESETS } from "@/lib/presets";

function readFile(rel: string): string {
  return fs.readFileSync(path.join(process.cwd(), rel), "utf8");
}

describe("Task 4 — Staging/Migration/Legal/Cron Readiness", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("centralizes legal version away from DRAFT-0.0 across presets, privacy, and terms", () => {
    expect(DEFAULT_LEGAL_DOCUMENT_VERSION).toBeTruthy();
    expect(DEFAULT_LEGAL_DOCUMENT_VERSION).not.toBe("DRAFT-0.0");
    expect(DEFAULT_CONSENT_TEXT_VERSION).toBe(DEFAULT_PRIVACY_VERSION);
    expect(DEFAULT_TERMS_VERSION).toBeTruthy();

    for (const preset of Object.values(EVENT_PRESETS)) {
      expect(preset.consentConfig.textVersion).toBe(DEFAULT_CONSENT_TEXT_VERSION);
      expect(preset.consentConfig.textVersion).not.toBe("DRAFT-0.0");
    }

    const privacySrc = readFile("app/privacy/page.tsx");
    const termsSrc = readFile("app/terms/page.tsx");
    expect(privacySrc).toContain("DEFAULT_PRIVACY_VERSION");
    expect(termsSrc).toContain("DEFAULT_TERMS_VERSION");
  });

  it("verifyCronSecret fails closed in NODE_ENV=production when CRON_SECRET is missing and handles Bearer/?key=", () => {
    delete process.env.CRON_SECRET;
    process.env = { ...process.env, NODE_ENV: "production" };
    expect(verifyCronSecret(new NextRequest("http://localhost/api/cron/jobs"))).toBe(false);

    process.env = { ...process.env, NODE_ENV: "production", CRON_SECRET: "secret-123" };
    expect(verifyCronSecret(new NextRequest("http://localhost/api/cron/jobs"))).toBe(false);
    expect(
      verifyCronSecret(
        new NextRequest("http://localhost/api/cron/jobs", {
          headers: { authorization: "bearer secret-123" },
        })
      )
    ).toBe(true);
    expect(
      verifyCronSecret(new NextRequest("http://localhost/api/cron/jobs?key=secret-123"))
    ).toBe(true);

    const jobsRouteSrc = readFile("app/api/cron/jobs/route.ts");
    expect(jobsRouteSrc).toContain("verifyCronSecret");
  });

  it("migrations 0025-0027 maintain RLS, valid join on tenants.featureFlags, and Spec v2 catalog sync", () => {
    const mig25 = readFile("supabase/migrations/0025_email_suppressions_and_priority.sql");
    expect(mig25).toContain("tenant_feature_grants_feature_check");
    expect(mig25).toContain("'CUSTOM_EMAIL'");
    expect(mig25).toContain("ALTER TABLE public.email_suppressions ENABLE ROW LEVEL SECURITY");
    expect(mig25).toContain("TO checkin_app");

    const mig26 = readFile("supabase/migrations/0026_backfill_custom_email_grants.sql");
    expect(mig26).toContain("JOIN public.tenants t");
    expect(mig26).toContain("customEmailServerEnabled");
    expect(mig26).not.toContain('es."customEmailServerEnabled"');

    const mig27 = readFile("supabase/migrations/0027_sync_plan_catalog_and_defaults.sql");
    expect(mig27).toContain('"maxRegistrationsPerEvent" = 500');
    expect(mig27).toContain('"maxRegistrationsPerEvent" = 5000');

    const mig28 = readFile("supabase/migrations/0028_update_legal_version_defaults.sql");
    expect(mig28).toContain("2026-11-v1");
    expect(readFile("db/schema.ts")).not.toContain('"DRAFT-0.0"');
  });

  it(".env.example documents all required Phase 1 & Phase 2 Staging variables", () => {
    const envExample = readFile(".env.example");
    const requiredKeys = [
      "DATABASE_URL=",
      "SUPABASE_URL=",
      "NEXT_PUBLIC_SUPABASE_URL=",
      "SUPABASE_ANON_KEY=",
      "SUPABASE_SERVICE_ROLE_KEY=",
      "BILLING_ENABLED=",
      "PAYOS_CLIENT_ID=",
      "PAYOS_API_KEY=",
      "PAYOS_CHECKSUM_KEY=",
      "PAYMENT_BANK_NAME=",
      "SALES_DOMAIN=",
      "SALES_CONTACT_EMAIL=",
      "SELLER_LEGAL_NAME=",
      "NEXT_PUBLIC_LEGAL_VERSION=",
      "EMAIL_WEBHOOK_SECRET=",
      "CRON_SECRET=",
    ];
    for (const k of requiredKeys) {
      expect(envExample).toContain(k);
    }

    const vitestCfg = readFile("vitest.config.ts");
    const setupEnv = readFile("tests/setup-env.ts");
    expect(vitestCfg).toContain("./tests/setup-env.ts");
    expect(setupEnv).toContain("loadLocalEnvFiles");

    for (const scriptRel of [
      "scripts/seed.ts",
      "scripts/clean-db.ts",
      "scripts/playwright-verify-t5.ts",
      "scripts/playwright-verify-t8.ts",
      "scripts/run-load-test.ts",
      "scripts/run-load-test-http-t8.ts",
    ]) {
      expect(readFile(scriptRel)).toContain('import "./_load-env";');
    }
  });
});
