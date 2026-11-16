import fs from "fs";
import path from "path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from "vitest";
import { NextRequest } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { and, eq, inArray, like, or, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import {
  clearSystemCustomDomainToggleCache,
  getAllowNewTenantCustomDomains,
  setAllowNewTenantCustomDomains,
} from "@/lib/super/tenants";
import { getTenantPlanUsageSummary } from "@/lib/saas/limits";
import { invalidateHostCache, resolveHostTarget } from "@/lib/saas/host";
import { buildEmailDnsInstructions } from "@/lib/admin/email-settings";
import { sha1HexUpper, validatePasswordStrengthAndLeak } from "@/lib/auth/password-policy";
import {
  GET as superGetTenants,
  POST as superPostTenants,
  PATCH as superPatchTenants,
} from "@/app/api/super/tenants/route";
import { PATCH as superPatchTenant } from "@/app/api/super/tenants/[id]/route";

let mockRequestHost = "admin.s5-test.picity.vn";

vi.mock("next/headers", () => ({
  headers: async () => new Headers({ host: mockRequestHost }),
}));

vi.mock("@/app/e/[eventSlug]/page", () => ({
  default: async ({ params }: { params: Promise<{ eventSlug: string }> }) => {
    const resolved = await params;
    return React.createElement("div", { "data-custom-event": resolved.eventSlug }, `EVENT:${resolved.eventSlug}`);
  },
}));

import HomePage from "@/app/page";

function makeReq(
  url: string,
  options: { method?: string; body?: unknown; headers?: Record<string, string> } = {}
): NextRequest {
  const headers: Record<string, string> = { ...(options.headers || {}) };
  let bodyStr: string | undefined;
  if (options.body !== undefined) {
    bodyStr = JSON.stringify(options.body);
    headers["content-type"] = "application/json";
  }
  return new NextRequest(url, {
    method: options.method || "GET",
    headers,
    body: bodyStr,
  });
}

function collectFilesRecursive(dir: string, exts: string[]): string[] {
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFilesRecursive(full, exts));
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      results.push(full);
    }
  }
  return results;
}

describe("Segment 5 Fixes — #16, #17 & T10 Acceptance", () => {
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  let superAdminId: string;
  const createdTenantIds: string[] = [];
  const createdUserIds: string[] = [];
  const createdAuthUserIds: string[] = [];

  const origSaasEnabled = process.env.SAAS_ENABLED;
  const origRootDomain = process.env.SAAS_ROOT_DOMAIN;
  const origAdminHosts = process.env.SAAS_ADMIN_HOSTS;

  async function deleteTestTenants(tenantIds: string[]) {
    if (tenantIds.length === 0) return;
    await db
      .delete(schema.registrationConsents)
      .where(inArray(schema.registrationConsents.tenantId, tenantIds));
    await db
      .delete(schema.integrationDeliveries)
      .where(inArray(schema.integrationDeliveries.tenantId, tenantIds));
    await db
      .delete(schema.eventIntegrations)
      .where(inArray(schema.eventIntegrations.tenantId, tenantIds));
    await db.delete(schema.emailLogs).where(inArray(schema.emailLogs.tenantId, tenantIds));
    await db.delete(schema.jobs).where(inArray(schema.jobs.tenantId, tenantIds));
    await db
      .delete(schema.registrations)
      .where(inArray(schema.registrations.tenantId, tenantIds));
    await db
      .delete(schema.inviteListEntries)
      .where(inArray(schema.inviteListEntries.tenantId, tenantIds));
    await db
      .delete(schema.inviteImports)
      .where(inArray(schema.inviteImports.tenantId, tenantIds));
    await db
      .delete(schema.eventTimeSlots)
      .where(inArray(schema.eventTimeSlots.tenantId, tenantIds));
    await db
      .delete(schema.attendeeTypes)
      .where(inArray(schema.attendeeTypes.tenantId, tenantIds));
    await db.delete(schema.agencies).where(inArray(schema.agencies.tenantId, tenantIds));
    await db
      .delete(schema.eventAssignments)
      .where(inArray(schema.eventAssignments.tenantId, tenantIds));
    await db.delete(schema.eventDomains).where(inArray(schema.eventDomains.tenantId, tenantIds));
    await db.delete(schema.events).where(inArray(schema.events.tenantId, tenantIds));
    await db
      .delete(schema.invitationTemplates)
      .where(inArray(schema.invitationTemplates.tenantId, tenantIds));
    await db.delete(schema.auditLogs).where(inArray(schema.auditLogs.tenantId, tenantIds));
    await db
      .delete(schema.emailSettings)
      .where(inArray(schema.emailSettings.tenantId, tenantIds));
    await db.delete(schema.users).where(inArray(schema.users.tenantId, tenantIds));
    await db.delete(schema.tenants).where(inArray(schema.tenants.id, tenantIds));
  }

  beforeAll(async () => {
    process.env.SAAS_ENABLED = "true";
    process.env.SAAS_ROOT_DOMAIN = "s5-test.picity.vn";
    process.env.SAAS_ADMIN_HOSTS = "admin.s5-test.picity.vn";
    invalidateHostCache();
    clearSystemCustomDomainToggleCache();

    const leftoverTenants = await db
      .select({ id: schema.tenants.id })
      .from(schema.tenants)
      .where(like(schema.tenants.slug, "s5-%"));
    if (leftoverTenants.length > 0) {
      await deleteTestTenants(leftoverTenants.map((t) => t.id));
    }

    const leftoverSupers = await db
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(like(schema.users.email, "super-s5-%"));
    if (leftoverSupers.length > 0) {
      const ids = leftoverSupers.map((u) => u.id);
      await db.delete(schema.auditLogs).where(inArray(schema.auditLogs.actorUserId, ids));
      await db.delete(schema.users).where(inArray(schema.users.id, ids));
    }

    const [su] = await db
      .insert(schema.users)
      .values({
        tenantId: null,
        name: "Super Admin S5",
        email: `super-s5-${suffix}@picity.vn`,
        role: "SUPER_ADMIN",
        isActive: true,
      })
      .returning();
    superAdminId = su.id;
    createdUserIds.push(su.id);
  });

  beforeEach(() => {
    process.env.SAAS_ENABLED = "true";
    process.env.SAAS_ROOT_DOMAIN = "s5-test.picity.vn";
    process.env.SAAS_ADMIN_HOSTS = "admin.s5-test.picity.vn";
    invalidateHostCache();
    clearSystemCustomDomainToggleCache();
  });

  afterEach(() => {
    invalidateHostCache();
    clearSystemCustomDomainToggleCache();
  });

  afterAll(async () => {
    process.env.SAAS_ENABLED = origSaasEnabled;
    process.env.SAAS_ROOT_DOMAIN = origRootDomain;
    process.env.SAAS_ADMIN_HOSTS = origAdminHosts;

    await deleteTestTenants(createdTenantIds);

    if (createdUserIds.length > 0) {
      await db
        .delete(schema.auditLogs)
        .where(inArray(schema.auditLogs.actorUserId, createdUserIds));
      await db.delete(schema.users).where(inArray(schema.users.id, createdUserIds));
    }

    if (
      createdAuthUserIds.length > 0 &&
      process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.SUPABASE_SERVICE_ROLE_KEY
    ) {
      const supa = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL,
        process.env.SUPABASE_SERVICE_ROLE_KEY,
        { auth: { autoRefreshToken: false, persistSession: false } }
      );
      for (const uid of createdAuthUserIds) {
        try {
          await supa.auth.admin.deleteUser(uid);
        } catch {
          // ignore cleanup failure on auth user
        }
      }
    }

    invalidateHostCache();
    clearSystemCustomDomainToggleCache();
  });

  it("#16.1 /super: toggles default custom domain setting and respects maxCustomDomainsPerEvent overrides", async () => {
    // 1. Toggle global default OFF via PATCH /api/super/tenants
    const patchOffRes = await superPatchTenants(
      makeReq("http://admin.s5-test.picity.vn/api/super/tenants", {
        method: "PATCH",
        headers: { "x-user-id": superAdminId },
        body: { allowNewTenantCustomDomains: false },
      })
    );
    expect(patchOffRes.status).toBe(200);
    const patchOffData = await patchOffRes.json();
    expect(patchOffData.config.allowNewTenantCustomDomains).toBe(false);

    clearSystemCustomDomainToggleCache();
    expect(await getAllowNewTenantCustomDomains()).toBe(false);

    // 2. GET /api/super/tenants includes config.allowNewTenantCustomDomains
    const getRes = await superGetTenants(
      makeReq("http://admin.s5-test.picity.vn/api/super/tenants", {
        headers: { "x-user-id": superAdminId },
      })
    );
    expect(getRes.status).toBe(200);
    const getData = await getRes.json();
    expect(getData.config.allowNewTenantCustomDomains).toBe(false);

    // 3. Creating a PREMIUM tenant without override inherits default OFF => maxCustomDomainsPerEvent = 0
    const resDefaultOff = await superPostTenants(
      makeReq("http://admin.s5-test.picity.vn/api/super/tenants", {
        method: "POST",
        headers: { "x-user-id": superAdminId },
        body: {
          name: `S5 Default Off ${suffix}`,
          slug: `s5-default-off-${suffix}`,
          plan: "PREMIUM",
          contactName: "S5 Contact A",
          contactPhone: "0905550001",
          contactEmail: `contact-s5a-${suffix}@example.com`,
          adminName: "Admin S5A",
          adminEmail: `admin-s5a-${suffix}@example.com`,
        },
      })
    );
    expect(resDefaultOff.status).toBe(201);
    const createdOff = await resDefaultOff.json();
    createdTenantIds.push(createdOff.tenant.id);
    if (createdOff.adminUser?.authUserId) createdAuthUserIds.push(createdOff.adminUser.authUserId);
    expect(createdOff.tenant.planLimits?.maxCustomDomainsPerEvent).toBe(0);

    const summaryOff = await getTenantPlanUsageSummary(createdOff.tenant.id);
    expect(summaryOff.limits.maxCustomDomainsPerEvent).toBe(0);

    // 4. Override maxCustomDomainsPerEvent to 4 via PATCH /api/super/tenants/[id]
    const patchLimitRes = await superPatchTenant(
      makeReq(`http://admin.s5-test.picity.vn/api/super/tenants/${createdOff.tenant.id}`, {
        method: "PATCH",
        headers: { "x-user-id": superAdminId },
        body: { planLimits: { maxCustomDomainsPerEvent: 4 } },
      }),
      { params: Promise.resolve({ id: createdOff.tenant.id }) }
    );
    expect(patchLimitRes.status).toBe(200);
    const summaryUpdated = await getTenantPlanUsageSummary(createdOff.tenant.id);
    expect(summaryUpdated.limits.maxCustomDomainsPerEvent).toBe(4);

    // 5. Creating with explicit maxCustomDomainsPerEvent = 7 keeps 7 even when default is OFF
    const resOverride = await superPostTenants(
      makeReq("http://admin.s5-test.picity.vn/api/super/tenants", {
        method: "POST",
        headers: { "x-user-id": superAdminId },
        body: {
          name: `S5 Explicit 7 ${suffix}`,
          slug: `s5-explicit-7-${suffix}`,
          plan: "STANDARD",
          contactName: "S5 Contact B",
          contactPhone: "0905550002",
          contactEmail: `contact-s5b-${suffix}@example.com`,
          allowCustomDomains: true,
          planLimits: { maxCustomDomainsPerEvent: 7 },
          adminName: "Admin S5B",
          adminEmail: `admin-s5b-${suffix}@example.com`,
        },
      })
    );
    expect(resOverride.status).toBe(201);
    const created7 = await resOverride.json();
    createdTenantIds.push(created7.tenant.id);
    if (created7.adminUser?.authUserId) createdAuthUserIds.push(created7.adminUser.authUserId);
    const summary7 = await getTenantPlanUsageSummary(created7.tenant.id);
    expect(summary7.limits.maxCustomDomainsPerEvent).toBe(7);

    // Restore toggle back to true
    await setAllowNewTenantCustomDomains(superAdminId, true);
    expect(await getAllowNewTenantCustomDomains()).toBe(true);
  });

  it("#16.2 / (app/page.tsx): renders EVENT_CUSTOM_DOMAIN, DOMAIN_CONFIGURING, and UNKNOWN_HOST properly", async () => {
    const [tenant] = await db
      .insert(schema.tenants)
      .values({
        name: `S5 Host Tenant ${suffix}`,
        slug: `s5-host-${suffix}`,
        status: "ACTIVE",
        plan: "PREMIUM",
      })
      .returning();
    createdTenantIds.push(tenant.id);

    const [creator] = await db
      .insert(schema.users)
      .values({
        tenantId: tenant.id,
        name: "Admin S5 Host",
        email: `s5-host-admin-${suffix}@example.com`,
        role: "ADMIN",
        isActive: true,
      })
      .returning();

    const eventSlug = `s5-custom-evt-${suffix}`;
    const [event] = await db
      .insert(schema.events)
      .values({
        tenantId: tenant.id,
        name: "S5 Custom Domain Event",
        slug: eventSlug,
        startsAt: new Date(Date.now() + 86400000).toISOString(),
        endsAt: new Date(Date.now() + 2 * 86400000).toISOString(),
        location: "TP.HCM",
        registrationDeadline: new Date(Date.now() + 43200000).toISOString(),
        status: "OPEN",
        createdBy: creator.id,
      })
      .returning();

    const activeHost = `checkin-${suffix}.custom-s5.vn`;
    const configuringHost = `pending-${suffix}.custom-s5.vn`;
    await db.insert(schema.eventDomains).values([
      {
        tenantId: tenant.id,
        eventId: event.id,
        hostname: activeHost,
        type: "CUSTOM",
        isPrimary: true,
        status: "ACTIVE",
      },
      {
        tenantId: tenant.id,
        eventId: event.id,
        hostname: configuringHost,
        type: "CUSTOM",
        isPrimary: false,
        status: "PENDING_DNS",
      },
    ]);
    invalidateHostCache();

    // Active custom domain resolves to EVENT_CUSTOM_DOMAIN and renders the event page
    const resolvedActive = await resolveHostTarget(activeHost);
    expect(resolvedActive.kind).toBe("EVENT_CUSTOM_DOMAIN");
    expect(resolvedActive.eventSlug).toBe(eventSlug);

    mockRequestHost = activeHost;
    const activeHtml = renderToStaticMarkup(await HomePage());
    expect(activeHtml).toContain(`EVENT:${eventSlug}`);

    // Pending custom domain renders DOMAIN_CONFIGURING notice
    mockRequestHost = configuringHost;
    const pendingHtml = renderToStaticMarkup(await HomePage());
    expect(pendingHtml).toContain("Tên miền đang được cấu hình");

    // Unknown host renders neutral 404 DOMAIN_NOT_FOUND notice
    mockRequestHost = `unknown-${suffix}.outside-domain.vn`;
    const unknownHtml = renderToStaticMarkup(await HomePage());
    expect(unknownHtml).toContain("DOMAIN_NOT_FOUND");
  });

  it("#16.3 §18 buyer-language compliance: hides spec section codes and DNS/email jargon from buyer screens", () => {
    const root = process.cwd();
    const buyerFiles = [
      ...collectFilesRecursive(path.join(root, "app", "admin"), [".tsx"]),
      ...collectFilesRecursive(path.join(root, "app", "checkin"), [".tsx"]),
      ...collectFilesRecursive(path.join(root, "app", "lcd"), [".tsx"]),
      ...collectFilesRecursive(path.join(root, "app", "e"), [".tsx"]),
      ...collectFilesRecursive(path.join(root, "components", "admin"), [".tsx"]),
      path.join(root, "components", "registration-form.tsx"),
    ];

    const violations: string[] = [];
    for (const filePath of buyerFiles) {
      const lines = fs.readFileSync(filePath, "utf8").split(/\r?\n/);
      lines.forEach((line, idx) => {
        const trimmed = line.trim();
        // Skip source comments
        if (
          trimmed.startsWith("//") ||
          trimmed.startsWith("/*") ||
          trimmed.startsWith("*") ||
          trimmed.startsWith("{/*")
        ) {
          return;
        }
        const withoutJsExpr = trimmed.replace(/\{[^}]*\}/g, "");
        if (
          /§|\(API\s*#\d+\)|Dòng\s*1\s*—\s*CNAME|Dòng\s*2\s*—\s*TXT|(?:spfOk|dkimOk|dmarcOk)\s*=|(?:status|sslStatus|senderDomain):\s*\{/.test(
            trimmed
          ) ||
          />[^<]*\b(?:spfOk|dkimOk|dmarcOk|CNAME|TXT)\b/.test(withoutJsExpr)
        ) {
          violations.push(`${path.relative(root, filePath)}:${idx + 1}: ${trimmed}`);
        }
      });
    }
    expect(violations).toEqual([]);

    const emailInstructions = buildEmailDnsInstructions("sukien.khachhang.vn", {
      spfOk: true,
      dkimOk: false,
      dmarcOk: false,
    });
    expect(emailInstructions).toHaveLength(3);
    for (const row of emailInstructions) {
      expect(row.label).not.toMatch(/\b(SPF|DKIM|DMARC|TXT|CNAME|DNS)\b/i);
    }
  });

  it("#17.1 Supabase Auth config.toml & HIBP password policy guard", async () => {
    const configPath = path.join(process.cwd(), "supabase", "config.toml");
    expect(fs.existsSync(configPath)).toBe(true);
    const configContent = fs.readFileSync(configPath, "utf8");
    expect(configContent).toContain("minimum_password_length = 10");
    expect(configContent).toContain('password_requirements = "lower_upper_letters_digits"');

    // Short / weak passwords are rejected locally without network calls
    const shortRes = await validatePasswordStrengthAndLeak("Short1A");
    expect(shortRes.valid).toBe(false);

    const noUpperRes = await validatePasswordStrengthAndLeak("alllowercase123");
    expect(noUpperRes.valid).toBe(false);

    // Mocked HIBP range API catches compromised password using k-anonymity suffix match
    const compromisedPw = "CompromisedPass123!";
    const sha = sha1HexUpper(compromisedPw);
    const prefix = sha.slice(0, 5);
    const suffixHash = sha.slice(5);

    const leakedFetch: typeof fetch = async (input) => {
      expect(String(input)).toBe(`https://api.pwnedpasswords.com/range/${prefix}`);
      return new Response(`00000000000000000000000000000000000:1\r\n${suffixHash}:158\r\n`, {
        status: 200,
      });
    };

    const leakedRes = await validatePasswordStrengthAndLeak(compromisedPw, {
      fetchImpl: leakedFetch,
    });
    expect(leakedRes.valid).toBe(false);
    expect(leakedRes.leakedCount).toBe(158);
    expect(leakedRes.hibpChecked).toBe(true);

    // Clean unique password passes when suffix is absent from HIBP response
    const cleanFetch: typeof fetch = async () =>
      new Response("AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA:2\r\n", { status: 200 });
    const okRes = await validatePasswordStrengthAndLeak("V3ryStrong#Picity2026", {
      fetchImpl: cleanFetch,
    });
    expect(okRes.valid).toBe(true);
    expect(okRes.hibpChecked).toBe(true);
  });

  it("#17.2 & #17.3 Dev DB has all 11 FK indexes and zero leftover PCT-MAU-9U2T3U / 0909888777 rows", async () => {
    const expectedIndexes = [
      "tenants_created_by_idx",
      "events_created_by_idx",
      "invite_imports_imported_by_idx",
      "invite_list_entries_agency_id_idx",
      "invite_list_entries_attendee_type_id_idx",
      "invite_list_entries_time_slot_id_idx",
      "invite_list_entries_registration_id_idx",
      "registrations_checked_in_by_idx",
      "registrations_approved_by_idx",
      "email_settings_updated_by_idx",
      "event_integrations_updated_by_idx",
    ];

    const idxRes = await db.execute<{ indexname: string }>(
      sql`SELECT indexname FROM pg_indexes WHERE schemaname = 'public' AND indexname IN (${sql.join(
        expectedIndexes.map((name) => sql`${name}`),
        sql`, `
      )})`
    );
    const present = new Set(idxRes.rows.map((r) => r.indexname));
    for (const name of expectedIndexes) {
      expect(present.has(name)).toBe(true);
    }

    const leftoverRegs = await db
      .select({ id: schema.registrations.id })
      .from(schema.registrations)
      .where(
        or(
          eq(schema.registrations.ticketCode, "PCT-MAU-9U2T3U"),
          eq(schema.registrations.phone, "0909888777")
        )
      );
    expect(leftoverRegs).toHaveLength(0);
  });
});
