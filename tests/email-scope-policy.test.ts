import { describe, it, expect, beforeAll, afterAll } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { hasCustomEmailCredentials, resolveEmailSettings } from "@/lib/email/service";
import { getTenantEmailSettings, testSendEmail, updateTenantEmailSettings } from "@/lib/admin/email-settings";
import { setFeatureFlag } from "@/lib/super/feature-flags";

function readSource(...segments: string[]): string {
  return fs.readFileSync(path.join(process.cwd(), ...segments), "utf8");
}

describe("Email Scope Policy — Org vs System Fallback & Super Admin Toggle", () => {
  const tenantId = "91000000-0000-4000-8000-000000000077";
  const adminUserId = "91000000-0000-4000-8000-000000000078";
  const superUserId = "91000000-0000-4000-8000-000000000079";

  let originalSystemRow: typeof schema.emailSettings.$inferSelect | null = null;

  beforeAll(async () => {
    const sysRows = await db
      .select()
      .from(schema.emailSettings)
      .where(and(eq(schema.emailSettings.scope, "SYSTEM"), isNull(schema.emailSettings.tenantId)))
      .limit(1);
    originalSystemRow = sysRows[0] || null;

    await db.delete(schema.featureFlags).where(eq(schema.featureFlags.tenantId, tenantId));
    await db.delete(schema.auditLogs).where(eq(schema.auditLogs.tenantId, tenantId));
    await db.delete(schema.emailSettings).where(eq(schema.emailSettings.tenantId, tenantId));
    await db.delete(schema.users).where(eq(schema.users.tenantId, tenantId));
    await db.delete(schema.users).where(eq(schema.users.id, superUserId));
    await db.delete(schema.tenants).where(eq(schema.tenants.id, tenantId));

    await db.insert(schema.tenants).values({
      id: tenantId,
      name: "Email Policy Test Tenant",
      slug: "email-policy-test-tenant",
      plan: "STANDARD",
    });

    await db.insert(schema.users).values([
      {
        id: adminUserId,
        tenantId,
        email: "email-policy-admin@picity.vn",
        name: "Email Policy Admin",
        role: "ADMIN",
      },
      {
        id: superUserId,
        tenantId: null,
        email: "email-policy-super@picity.vn",
        name: "Email Policy Super",
        role: "SUPER_ADMIN",
      },
    ]);
  });

  afterAll(async () => {
    // Restore original SYSTEM email_settings row cleanly
    if (originalSystemRow) {
      await db
        .update(schema.emailSettings)
        .set({
          providerType: originalSystemRow.providerType,
          fromName: originalSystemRow.fromName,
          fromEmail: originalSystemRow.fromEmail,
          replyTo: originalSystemRow.replyTo,
          smtpHost: originalSystemRow.smtpHost,
          smtpPort: originalSystemRow.smtpPort,
          smtpUser: originalSystemRow.smtpUser,
          smtpPassEncrypted: originalSystemRow.smtpPassEncrypted,
          apiKeyEncrypted: originalSystemRow.apiKeyEncrypted,
        })
        .where(eq(schema.emailSettings.id, originalSystemRow.id));
    }

    await db.delete(schema.featureFlags).where(eq(schema.featureFlags.tenantId, tenantId));
    await db.delete(schema.auditLogs).where(eq(schema.auditLogs.tenantId, tenantId));
    await db.delete(schema.emailSettings).where(eq(schema.emailSettings.tenantId, tenantId));
    await db.delete(schema.users).where(eq(schema.users.tenantId, tenantId));
    await db.delete(schema.users).where(eq(schema.users.id, superUserId));
    await db.delete(schema.tenants).where(eq(schema.tenants.id, tenantId));
  });

  it("UI clarity & Super Admin flag wiring: separates org vs event settings and exposes customEmailServerEnabled", () => {
    const hubSrc = readSource("app", "admin", "settings", "page.tsx");
    const emailPageSrc = readSource("app", "admin", "settings", "email", "page.tsx");
    const step3Src = readSource("components", "admin", "wizard-step3-templates.tsx");
    const superSrc = readSource("components", "super", "super-console.tsx");

    expect(hubSrc).toContain("Cài đặt tổ chức &amp; Sự kiện");
    expect(hubSrc).toContain("Cài đặt chung cho cả tổ chức");
    expect(hubSrc).toContain("Cấu hình gắn với từng sự kiện");

    expect(emailPageSrc).toContain("Áp dụng chung cho mọi sự kiện thuộc tổ chức của bạn");
    expect(emailPageSrc).toContain("customEmailServerEnabled");
    expect(emailPageSrc).toContain("Máy chủ gửi Email riêng (SMTP / ESP) đang tắt");

    expect(step3Src).toContain("/admin/settings/email");
    expect(step3Src).toContain("Email dùng cấu hình chung của tổ chức");

    expect(superSrc).toContain("customEmailServerEnabled");
  });

  it("hasCustomEmailCredentials accurately distinguishes unconfigured default SMTP rows from real ESP/SMTP configs", () => {
    expect(hasCustomEmailCredentials({ providerType: "SMTP", smtpHost: null, apiKeyEncrypted: null })).toBe(false);
    expect(hasCustomEmailCredentials({ providerType: "SMTP", smtpHost: "   ", apiKeyEncrypted: null })).toBe(false);
    expect(hasCustomEmailCredentials({ providerType: "SMTP", smtpHost: "smtp.mail.vn", apiKeyEncrypted: null })).toBe(true);
    expect(hasCustomEmailCredentials({ providerType: "BREVO", smtpHost: null, apiKeyEncrypted: null })).toBe(false);
    expect(hasCustomEmailCredentials({ providerType: "BREVO", smtpHost: null, apiKeyEncrypted: "enc-key" })).toBe(true);
  });

  it("falls back empty TENANT config to configured SYSTEM server, respects TENANT custom ESP when enabled, and enforces 403 + SYSTEM fallback when Super Admin disables customEmailServerEnabled", async () => {
    // Seed configured SYSTEM mail server temporarily for this test
    if (originalSystemRow) {
      await db
        .update(schema.emailSettings)
        .set({
          providerType: "SMTP",
          fromName: "System Platform Mailer",
          fromEmail: "system-default@picity.vn",
          smtpHost: "smtp.system.internal",
          smtpPort: 587,
          smtpUser: "sys-mailer",
        })
        .where(eq(schema.emailSettings.id, originalSystemRow.id));
    } else {
      const [inserted] = await db
        .insert(schema.emailSettings)
        .values({
          scope: "SYSTEM",
          tenantId: null,
          providerType: "SMTP",
          fromName: "System Platform Mailer",
          fromEmail: "system-default@picity.vn",
          replyTo: "support@picity.vn",
          smtpHost: "smtp.system.internal",
          smtpPort: 587,
          smtpUser: "sys-mailer",
          invitationSubject: "Sys invite",
          invitationBodyHtml: "<p>Sys</p>",
          reminderSubject: "Sys reminder",
          reminderBodyHtml: "<p>Sys rem</p>",
        })
        .returning();
      originalSystemRow = inserted;
    }

    // 1. Fresh tenant auto-creates empty SMTP row -> MUST inherit SYSTEM transport + fromEmail while preserving tenant fromName
    const initialView = await getTenantEmailSettings(tenantId);
    expect(initialView.customEmailServerEnabled).toBe(true);
    expect(initialView.hasTenantCredentials).toBe(false);
    expect(initialView.systemFallbackActive).toBe(true);
    expect(initialView.effectiveFromEmail).toBe("system-default@picity.vn");

    const resolvedDefault = await resolveEmailSettings(tenantId);
    expect(resolvedDefault.smtpHost).toBe("smtp.system.internal");
    expect(resolvedDefault.fromEmail).toBe("system-default@picity.vn");
    expect(resolvedDefault.fromName).toBe("Ban Tổ Chức Sự Kiện");

    // 2. When flag is true, tenant configures its own BREVO server + custom fromEmail (stays UNVERIFIED until test email passes — Gói E1 E-03)
    await updateTenantEmailSettings(tenantId, adminUserId, {
      providerType: "BREVO",
      fromName: "Custom Org Mailer",
      fromEmail: "events@custom-org.vn",
      apiKey: "xkeysib-test-secret-key",
    });

    const unverifiedView = await getTenantEmailSettings(tenantId);
    expect(unverifiedView.hasTenantCredentials).toBe(true);
    expect(unverifiedView.customEmailStatus).toBe("UNVERIFIED");
    expect(unverifiedView.systemFallbackActive).toBe(true);

    // Send verification test email to logged-in admin -> promotes customEmailStatus = ACTIVE
    const verifyRes = await testSendEmail(tenantId, "email-policy-admin@picity.vn", null, {
      actorUserId: adminUserId,
      actorEmail: "email-policy-admin@picity.vn",
      activateCustomOnSuccess: true,
      skipRateLimit: true,
    });
    expect(verifyRes.success).toBe(true);

    const customView = await getTenantEmailSettings(tenantId);
    expect(customView.hasTenantCredentials).toBe(true);
    expect(customView.customEmailStatus).toBe("ACTIVE");
    expect(customView.systemFallbackActive).toBe(false);
    expect(customView.effectiveFromEmail).toBe("events@custom-org.vn");

    const resolvedCustom = await resolveEmailSettings(tenantId);
    expect(resolvedCustom.providerType).toBe("BREVO");
    expect(resolvedCustom.fromEmail).toBe("events@custom-org.vn");
    expect(resolvedCustom.apiKey).toBe("xkeysib-test-secret-key");

    // 3. Super Admin turns OFF customEmailServerEnabled for this tenant
    await setFeatureFlag(superUserId, {
      tenantId,
      featureKey: "customEmailServerEnabled",
      enabled: false,
    });

    // Attempting to update ESP / SMTP / Level-1 fromEmail is blocked with 403 FEATURE_DISABLED
    await expect(
      updateTenantEmailSettings(tenantId, adminUserId, {
        providerType: "RESEND",
        apiKey: "re_forbidden",
      })
    ).rejects.toMatchObject({ statusCode: 403, code: "FEATURE_DISABLED" });

    // Updating fromName / replyTo / templates still succeeds!
    const safeUpdate = await updateTenantEmailSettings(tenantId, adminUserId, {
      fromName: "Locked To System Name",
      replyTo: "cs@custom-org.vn",
    });
    expect(safeUpdate.customEmailServerEnabled).toBe(false);
    expect(safeUpdate.systemFallbackActive).toBe(true);
    expect(safeUpdate.effectiveFromEmail).toBe("system-default@picity.vn");

    // resolveEmailSettings strictly enforces SYSTEM transport & fromEmail even though tenant row had BREVO saved
    const resolvedLocked = await resolveEmailSettings(tenantId);
    expect(resolvedLocked.providerType).toBe("SMTP");
    expect(resolvedLocked.smtpHost).toBe("smtp.system.internal");
    expect(resolvedLocked.fromEmail).toBe("system-default@picity.vn");
    expect(resolvedLocked.fromName).toBe("Locked To System Name");
    expect(resolvedLocked.replyTo).toBe("cs@custom-org.vn");
  });
});
