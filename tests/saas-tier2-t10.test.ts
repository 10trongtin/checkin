import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from "vitest";
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { and, eq, inArray, like } from "drizzle-orm";
import QRCode from "qrcode";
import jsQR from "jsqr";
import { invalidateEdgeHostCache, middleware } from "@/middleware";
import { GET as publicResolveHostGet } from "@/app/api/public/resolve-host/route";
import { createAdminEvent } from "@/lib/admin/events";
import { registerAttendee } from "@/lib/registration/service";
import { checkOpenEventsLimit, getTenantPlanUsageSummary } from "@/lib/saas/limits";
import { renderToStaticMarkup } from "react-dom/server";
import React from "react";
import {
  addEventDomain,
  buildDomainDnsInstructions,
  extractRootDomain,
  getDomainCnameTarget,
  getEffectiveEventDomainInfo,
  getEventDomainStatus,
  normalizeAndValidateCustomHostname,
  removeEventDomain,
  runBackgroundDomainHealthChecks,
  setPrimaryEventDomain,
  translateDomainStatusForBuyer,
  verifyEmailSenderDomainDns,
  verifyEventDomain,
  type DnsLookupAdapter,
  type VercelDomainsAdapter,
} from "@/lib/saas/domains";
import { EmailProviderQuotaWarning } from "@/components/email/provider-quota-warning";
import { invalidateHostCache, resolveHostTarget } from "@/lib/saas/host";
import {
  updateSystemSettings,
  invalidateSystemSettingsCache,
} from "@/lib/super/system-settings";
import {
  clearSenderDnsVerificationCache,
  doesEmailDomainMatchCustomHost,
  resolveEmailSettings,
  sendRegistrationEmail,
} from "@/lib/email/service";
import {
  getTenantEmailSettings,
  updateTenantEmailSettings,
  verifyDomainSenderEmailDns,
} from "@/lib/admin/email-settings";
import { buildQrPayload, parseQrPayload } from "@/lib/ticket/qr";
import { verifyAndCheckIn } from "@/lib/checkin/service";

import { GET as publicResolveGet } from "@/app/api/public/resolve/route";
import { GET as adminDomainsGet, POST as adminDomainsPost } from "@/app/api/admin/events/[id]/domains/route";
import { DELETE as adminDomainDelete } from "@/app/api/admin/events/[id]/domains/[domainId]/route";
import { POST as adminDomainSetPrimary } from "@/app/api/admin/events/[id]/domains/[domainId]/set-primary/route";
import { GET as adminDomainStatus } from "@/app/api/admin/events/[id]/domains/[domainId]/status/route";
import { GET as adminEmbedGet } from "@/app/api/admin/events/[id]/embed/route";

function makeReq(
  url: string,
  options: {
    method?: string;
    body?: any;
    headers?: Record<string, string>;
  } = {}
): NextRequest {
  const init: RequestInit = {
    method: options.method || "GET",
    headers: options.headers || {},
  };
  if (options.body !== undefined) {
    init.body = JSON.stringify(options.body);
    (init.headers as Record<string, string>)["content-type"] = "application/json";
  }
  return new NextRequest(url, init as any);
}

describe("SaaS Tier 2 Custom Domains, Email Level 2, T9 Sample Exclusion & QR Decode (Task T10)", () => {
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  let tenantAId: string;
  let tenantBId: string;
  let adminAId: string;
  let adminBId: string;
  let eventAId: string;
  let eventASlug: string;
  let eventBId: string;
  let eventBSlug: string;
  let sampleEventAId: string;
  let regAId: string;
  let ticketCodeA: string;

  const createdTenantIds: string[] = [];
  const createdUserIds: string[] = [];

  const origSaasEnabled = process.env.SAAS_ENABLED;
  const origRootDomain = process.env.SAAS_ROOT_DOMAIN;
  const origAdminHosts = process.env.SAAS_ADMIN_HOSTS;
  const origCnameTarget = process.env.DOMAIN_CNAME_TARGET;
  const origTxtPrefix = process.env.DOMAIN_TXT_PREFIX;

  async function cleanupTenantsByIds(tenantIds: string[]) {
    if (tenantIds.length === 0) return;
    await db.delete(schema.registrationConsents).where(inArray(schema.registrationConsents.tenantId, tenantIds));
    await db.delete(schema.integrationDeliveries).where(inArray(schema.integrationDeliveries.tenantId, tenantIds));
    await db.delete(schema.eventIntegrations).where(inArray(schema.eventIntegrations.tenantId, tenantIds));
    await db.delete(schema.emailLogs).where(inArray(schema.emailLogs.tenantId, tenantIds));
    await db.delete(schema.jobs).where(inArray(schema.jobs.tenantId, tenantIds));
    await db.delete(schema.registrations).where(inArray(schema.registrations.tenantId, tenantIds));
    await db.delete(schema.inviteListEntries).where(inArray(schema.inviteListEntries.tenantId, tenantIds));
    await db.delete(schema.inviteImports).where(inArray(schema.inviteImports.tenantId, tenantIds));
    await db.delete(schema.eventTimeSlots).where(inArray(schema.eventTimeSlots.tenantId, tenantIds));
    await db.delete(schema.attendeeTypes).where(inArray(schema.attendeeTypes.tenantId, tenantIds));
    await db.delete(schema.agencies).where(inArray(schema.agencies.tenantId, tenantIds));
    await db.delete(schema.emailSettings).where(inArray(schema.emailSettings.tenantId, tenantIds));
    await db.delete(schema.eventDomains).where(inArray(schema.eventDomains.tenantId, tenantIds));
    await db.delete(schema.eventAssignments).where(inArray(schema.eventAssignments.tenantId, tenantIds));
    await db.delete(schema.events).where(inArray(schema.events.tenantId, tenantIds));
    await db.delete(schema.auditLogs).where(inArray(schema.auditLogs.tenantId, tenantIds));
    await db.delete(schema.users).where(inArray(schema.users.tenantId, tenantIds));
    await db.delete(schema.tenants).where(inArray(schema.tenants.id, tenantIds));
  }

  beforeAll(async () => {
    const leftoverTenants = await db
      .select({ id: schema.tenants.id })
      .from(schema.tenants)
      .where(like(schema.tenants.slug, "t10-%"));
    if (leftoverTenants.length > 0) {
      await cleanupTenantsByIds(leftoverTenants.map((t) => t.id));
    }

    process.env.SAAS_ENABLED = "true";
    process.env.SAAS_ROOT_DOMAIN = "checkin.picity.vn";
    process.env.SAAS_ADMIN_HOSTS = "app.checkin.picity.vn,checkin.picity.vn";
    process.env.DOMAIN_CNAME_TARGET = "cname.checkin.picity.vn";
    process.env.DOMAIN_TXT_PREFIX = "_picity-verify";

    const [tA] = await db
      .insert(schema.tenants)
      .values({
        name: `Test T10 Tenant A ${suffix}`,
        slug: `t10-a-${suffix}`,
        status: "ACTIVE",
        plan: "PREMIUM",
        planLimits: {
          maxOpenEvents: 1,
          maxRegistrationsPerEvent: 500,
          maxCustomDomainsPerEvent: 1,
        },
      })
      .returning();
    tenantAId = tA.id;
    createdTenantIds.push(tenantAId);

    const [tB] = await db
      .insert(schema.tenants)
      .values({
        name: `Test T10 Tenant B ${suffix}`,
        slug: `t10-b-${suffix}`,
        status: "ACTIVE",
        plan: "PREMIUM",
        planLimits: {
          maxOpenEvents: 2,
          maxRegistrationsPerEvent: 500,
          maxCustomDomainsPerEvent: 2,
        },
      })
      .returning();
    tenantBId = tB.id;
    createdTenantIds.push(tenantBId);

    const [uA] = await db
      .insert(schema.users)
      .values({
        tenantId: tenantAId,
        email: `admin-a-${suffix}@test.local`,
        name: "Admin A",
        role: "ADMIN",
        isActive: true,
      })
      .returning();
    adminAId = uA.id;
    createdUserIds.push(adminAId);

    const [uB] = await db
      .insert(schema.users)
      .values({
        tenantId: tenantBId,
        email: `admin-b-${suffix}@test.local`,
        name: "Admin B",
        role: "ADMIN",
        isActive: true,
      })
      .returning();
    adminBId = uB.id;
    createdUserIds.push(adminBId);

    const startsAt = new Date(Date.now() + 86400000).toISOString();
    const endsAt = new Date(Date.now() + 90000000).toISOString();

    eventASlug = `t10-ev-a-${suffix}`;
    const evA = await createAdminEvent(tenantAId, adminAId, {
      name: `Sự kiện T10 A ${suffix}`,
      slug: eventASlug,
      presetKey: "SU_KIEN_MO",
      location: "Picity Sky Park",
      startsAt,
      endsAt,
      status: "OPEN",
      capacity: 100,
    });
    eventAId = evA.id;

    // Add a sample event for Tenant A (created as DRAFT, marked isSample: true, then OPEN — should NOT count towards maxOpenEvents = 1!)
    const evSample = await createAdminEvent(tenantAId, adminAId, {
      name: `Sự kiện mẫu T10 ${suffix}`,
      slug: `t10-sample-${suffix}`,
      presetKey: "THAM_QUAN_NHA_MAU",
      location: "Nhà mẫu",
      startsAt,
      endsAt,
      status: "DRAFT",
      capacity: 50,
    });
    sampleEventAId = evSample.id;
    await db
      .update(schema.events)
      .set({
        status: "OPEN",
        formConfig: { ...(evSample.formConfig as any), isSample: true },
      })
      .where(eq(schema.events.id, sampleEventAId));

    eventBSlug = `t10-ev-b-${suffix}`;
    const evB = await createAdminEvent(tenantBId, adminBId, {
      name: `Sự kiện T10 B ${suffix}`,
      slug: eventBSlug,
      presetKey: "LE_MO_BAN",
      location: "Picity B",
      startsAt,
      endsAt,
      status: "OPEN",
      capacity: 100,
    });
    eventBId = evB.id;

    // Seed 1 attendee for Event A
    const [agencyA] = await db
      .select()
      .from(schema.agencies)
      .where(eq(schema.agencies.eventId, eventAId))
      .limit(1);
    const [typeA] = await db
      .select()
      .from(schema.attendeeTypes)
      .where(eq(schema.attendeeTypes.eventId, eventAId))
      .limit(1);
    const [slotA] = await db
      .select()
      .from(schema.eventTimeSlots)
      .where(eq(schema.eventTimeSlots.eventId, eventAId))
      .limit(1);

    const regRes = await registerAttendee(eventASlug, {
      fullName: "Nguyễn Văn Test",
      phone: `0901${Math.floor(100000 + Math.random() * 899999)}`,
      email: `guest-${suffix}@test.local`,
      agencyId: agencyA.id,
      attendeeTypeId: typeA.id,
      timeSlotId: slotA?.id || null,
      plannedGuestCount: 0,
      consents: [
        { purposeKey: "PRIVACY_POLICY", granted: true },
      ],
    });
    if (!regRes.success || regRes.status !== "REGISTERED") {
      throw new Error(`Seed registration failed: ${JSON.stringify(regRes)}`);
    }
    regAId = regRes.registrationId;
    ticketCodeA = regRes.ticketCode;

    process.env.DOMAIN_CNAME_TARGET = "cname.checkin.picity.vn";
    process.env.DOMAIN_TXT_PREFIX = "_picity-verify";
    invalidateHostCache();
    invalidateEdgeHostCache();
    invalidateSystemSettingsCache();

    await updateSystemSettings(adminAId, {
      saas: { wildcardSubdomainConfigured: true },
    });
  });

  const origFetch = globalThis.fetch;

  beforeEach(() => {
    process.env.SAAS_ENABLED = "true";
    process.env.SAAS_ROOT_DOMAIN = "checkin.picity.vn";
    process.env.SAAS_ADMIN_HOSTS = "app.checkin.picity.vn,checkin.picity.vn";
    process.env.DOMAIN_CNAME_TARGET = "cname.checkin.picity.vn";
    process.env.DOMAIN_TXT_PREFIX = "_picity-verify";
    invalidateHostCache();
    invalidateEdgeHostCache();
    clearSenderDnsVerificationCache();

    // Route internal middleware Edge fetches directly to local Next route handlers during Vitest
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const urlStr = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (urlStr.includes("/api/public/resolve-host")) {
        return await publicResolveHostGet(new NextRequest(urlStr, init as any));
      }
      if (urlStr.includes("/api/public/events/")) {
        return new Response(JSON.stringify({ embedConfig: { enabled: false, allowedOrigins: [] } }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      return origFetch(input, init);
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    invalidateHostCache();
    invalidateEdgeHostCache();
    clearSenderDnsVerificationCache();
  });

  afterAll(async () => {
    await updateSystemSettings(adminAId, {
      saas: { wildcardSubdomainConfigured: false },
    }).catch(() => {});
    invalidateSystemSettingsCache();
    await cleanupTenantsByIds(createdTenantIds);
    if (origSaasEnabled === undefined) delete process.env.SAAS_ENABLED;
    else process.env.SAAS_ENABLED = origSaasEnabled;
    if (origRootDomain === undefined) delete process.env.SAAS_ROOT_DOMAIN;
    else process.env.SAAS_ROOT_DOMAIN = origRootDomain;
    if (origAdminHosts === undefined) delete process.env.SAAS_ADMIN_HOSTS;
    else process.env.SAAS_ADMIN_HOSTS = origAdminHosts;
    if (origCnameTarget === undefined) delete process.env.DOMAIN_CNAME_TARGET;
    else process.env.DOMAIN_CNAME_TARGET = origCnameTarget;
    if (origTxtPrefix === undefined) delete process.env.DOMAIN_TXT_PREFIX;
    else process.env.DOMAIN_TXT_PREFIX = origTxtPrefix;
  });

  it("1. T9 Quota exclusion: isSample=true event does not count against maxOpenEvents", async () => {
    const usage = await getTenantPlanUsageSummary(tenantAId);
    expect(usage.usage.openEvents).toBe(1); // eventAId only, sampleEventAId excluded!

    const check = await checkOpenEventsLimit(tenantAId, eventAId);
    expect(check.allowed).toBe(true);
    expect(check.current).toBe(0);
  });

  it("2. Hostname normalization, invalid/platform host rejection, and buyer status translation (§18.7)", () => {
    expect(normalizeAndValidateCustomHostname("https://Checkin-Sky.ChuDauTu.VN/path")).toBe(
      "checkin-sky.chudautu.vn"
    );
    expect(() => normalizeAndValidateCustomHostname("*.chudautu.vn")).toThrow();
    expect(() => normalizeAndValidateCustomHostname("checkin.picity.vn")).toThrow();
    expect(() => normalizeAndValidateCustomHostname("khonghopLe")).toThrow();

    const pendingView = translateDomainStatusForBuyer({
      status: "PENDING_DNS",
      isPrimary: false,
      hostname: "checkin.chudautu.vn",
      effectiveRegistrationUrl: `https://${eventASlug}.checkin.picity.vn`,
    });
    expect(pendingView.label).toBe("Đang chờ tên miền cập nhật");
    expect(pendingView.summary).toContain(eventASlug);
  });

  it("3. Full T10 Custom Domain lifecycle + Vercel & DNS adapters + limit + cross-tenant protection", async () => {
    const customHost = `sky-${suffix}.chudautu.vn`.toLowerCase();

    // Add domain via API #18
    const addRes = await adminDomainsPost(
      makeReq(`https://app.checkin.picity.vn/api/admin/events/${eventAId}/domains`, {
        method: "POST",
        body: { hostname: customHost },
        headers: { "x-user-id": adminAId, "x-tenant-id": tenantAId },
      }),
      { params: Promise.resolve({ id: eventAId }) }
    );
    expect(addRes.status).toBe(201);
    const added = await addRes.json();
    expect(added.hostname).toBe(customHost);
    expect(added.cnameTarget).toBe("cname.checkin.picity.vn");
    expect(added.txtName).toBe(`_picity-verify.${customHost}`);
    expect(added.txtValue).toBeTruthy();

    // Tenant A customDomainLimit = 1 -> second domain must return 422 PLAN_DOMAIN_LIMIT
    const secondAddRes = await adminDomainsPost(
      makeReq(`https://app.checkin.picity.vn/api/admin/events/${eventAId}/domains`, {
        method: "POST",
        body: { hostname: `second-${suffix}.chudautu.vn` },
        headers: { "x-user-id": adminAId, "x-tenant-id": tenantAId },
      }),
      { params: Promise.resolve({ id: eventAId }) }
    );
    expect(secondAddRes.status).toBe(422);
    expect((await secondAddRes.json()).error.code).toBe("PLAN_DOMAIN_LIMIT");

    // Tenant B trying to claim same hostname -> 409 DOMAIN_TAKEN
    await expect(
      addEventDomain(tenantBId, eventBId, adminBId, customHost)
    ).rejects.toMatchObject({ code: "DOMAIN_TAKEN", statusCode: 409 });

    // Tenant B trying to query Tenant A's event domains -> 404 EVENT_NOT_FOUND
    const crossListRes = await adminDomainsGet(
      makeReq(`https://app.checkin.picity.vn/api/admin/events/${eventAId}/domains`, {
        headers: { "x-user-id": adminBId, "x-tenant-id": tenantBId },
      }),
      { params: Promise.resolve({ id: eventAId }) }
    );
    expect(crossListRes.status).toBe(404);

    // Host resolver while PENDING_DNS -> returns neutral DOMAIN_CONFIGURING & middleware returns neutral HTML 404
    const pendingTarget = await resolveHostTarget(customHost);
    expect(pendingTarget?.kind).toBe("DOMAIN_CONFIGURING");

    const mwPending = await middleware(
      makeReq(`https://${customHost}/`, { headers: { host: customHost } })
    );
    expect(mwPending.status).toBe(404);
    expect(await mwPending.text()).toContain("Domain đang được cấu hình");

    // set-primary before ACTIVE -> 422 DOMAIN_NOT_ACTIVE
    const earlyPrimaryRes = await adminDomainSetPrimary(
      makeReq(
        `https://app.checkin.picity.vn/api/admin/events/${eventAId}/domains/${added.domainId}/set-primary`,
        {
          method: "POST",
          headers: { "x-user-id": adminAId, "x-tenant-id": tenantAId },
        }
      ),
      { params: Promise.resolve({ id: eventAId, domainId: added.domainId }) }
    );
    expect(earlyPrimaryRes.status).toBe(422);
    expect((await earlyPrimaryRes.json()).error.code).toBe("DOMAIN_NOT_ACTIVE");

    // Verify step 1: CNAME ok, TXT missing -> PENDING_VERIFY
    const dnsCnameOnly: DnsLookupAdapter = {
      resolveCname: async (h) => (h === customHost ? ["cname.checkin.picity.vn"] : []),
      resolveTxt: async () => [],
    };
    let vercelAddedCount = 0;
    const mockVercelSslPending: VercelDomainsAdapter = {
      addDomain: async () => {
        vercelAddedCount += 1;
        return { ok: true, verified: false };
      },
      getDomainStatus: async () => ({
        ok: true,
        exists: true,
        verified: false,
        sslReady: false,
        misconfigured: true,
      }),
      removeDomain: async () => ({ ok: true }),
    };

    const stepVerify1 = await verifyEventDomain(
      tenantAId,
      eventAId,
      added.domainId,
      adminAId,
      null,
      { dns: dnsCnameOnly, vercel: mockVercelSslPending }
    );
    expect(stepVerify1.status).toBe("PENDING_VERIFY");

    // Verify step 2: CNAME + TXT ok, Vercel SSL still pending -> SSL_PENDING
    const dnsFullValid: DnsLookupAdapter = {
      resolveCname: async (h) => (h === customHost ? ["cname.checkin.picity.vn"] : []),
      resolveTxt: async (h) => (h === added.txtName ? [[added.txtValue]] : []),
    };
    const stepVerify2 = await verifyEventDomain(
      tenantAId,
      eventAId,
      added.domainId,
      adminAId,
      null,
      { dns: dnsFullValid, vercel: mockVercelSslPending }
    );
    expect(stepVerify2.status).toBe("SSL_PENDING");
    expect(vercelAddedCount).toBe(1);

    // Verify step 3: Vercel SSL valid -> ACTIVE!
    const mockVercelReady: VercelDomainsAdapter = {
      addDomain: async () => ({ ok: true, verified: true }),
      getDomainStatus: async () => ({
        ok: true,
        exists: true,
        verified: true,
        sslReady: true,
        misconfigured: false,
      }),
      removeDomain: async () => ({ ok: true }),
    };
    const stepVerify3 = await verifyEventDomain(
      tenantAId,
      eventAId,
      added.domainId,
      adminAId,
      null,
      { dns: dnsFullValid, vercel: mockVercelReady }
    );
    expect(stepVerify3.status).toBe("ACTIVE");

    // Before setting primary: effective domain still uses subdomain
    const effBeforePrimary = await getEffectiveEventDomainInfo(eventAId, eventASlug);
    expect(effBeforePrimary.usesCustomDomain).toBe(false);
    expect(effBeforePrimary.baseUrl).toBe(`https://${eventASlug}.checkin.picity.vn`);

    // Set Primary via API #19
    const setPrimaryRes = await adminDomainSetPrimary(
      makeReq(
        `https://app.checkin.picity.vn/api/admin/events/${eventAId}/domains/${added.domainId}/set-primary`,
        {
          method: "POST",
          headers: { "x-user-id": adminAId, "x-tenant-id": tenantAId },
        }
      ),
      { params: Promise.resolve({ id: eventAId, domainId: added.domainId }) }
    );
    expect(setPrimaryRes.status).toBe(200);

    // Effective domain & embed URL now return custom domain!
    const effAfterPrimary = await getEffectiveEventDomainInfo(eventAId, eventASlug);
    expect(effAfterPrimary.usesCustomDomain).toBe(true);
    expect(effAfterPrimary.baseUrl).toBe(`https://${customHost}`);

    const embedRes = await adminEmbedGet(
      makeReq(`https://app.checkin.picity.vn/api/admin/events/${eventAId}/embed`, {
        headers: { "x-user-id": adminAId, "x-tenant-id": tenantAId },
      }),
      { params: Promise.resolve({ id: eventAId }) }
    );
    expect(embedRes.status).toBe(200);
    const embedJson = await embedRes.json();
    expect(embedJson.embedUrl).toBe(`https://${customHost}/e/${eventASlug}/embed`);

    // API #20 /api/public/resolve (uses Host header server-side, + www. matching §17.5)
    const resolveExact = await publicResolveGet(
      makeReq(`https://${customHost}/api/public/resolve`, {
        headers: { host: customHost },
      })
    );
    expect(resolveExact.status).toBe(200);
    const exactJson = await resolveExact.json();
    expect(exactJson.eventSlug).toBe(eventASlug);
    expect(exactJson.domainType).toBe("PRIMARY");

    const resolveWww = await publicResolveGet(
      makeReq(`https://www.${customHost}/api/public/resolve`, {
        headers: { host: `www.${customHost}` },
      })
    );
    expect(resolveWww.status).toBe(200);
    expect((await resolveWww.json()).domainType).toBe("PRIMARY");

    const resolveUnknown = await publicResolveGet(
      makeReq(`https://unknown-${suffix}.vn/api/public/resolve`, {
        headers: { host: `unknown-${suffix}.vn` },
      })
    );
    expect(resolveUnknown.status).toBe(404);
    expect((await resolveUnknown.json()).error.code).toBe("DOMAIN_NOT_FOUND");

    // Middleware custom domain routing: "/" -> /e/[slug], "/admin" -> redirect to admin host
    const mwRoot = await middleware(makeReq(`https://${customHost}/`, { headers: { host: customHost } }));
    expect(mwRoot.headers.get("x-middleware-rewrite")).toContain(`/e/${eventASlug}`);

    const mwAdmin = await middleware(makeReq(`https://${customHost}/admin`, { headers: { host: customHost } }));
    expect(mwAdmin.status).toBe(307);
    expect(mwAdmin.headers.get("location")).toContain("app.checkin.picity.vn/admin");
  });

  it("4. Level-2 Email SPF/DKIM/DMARC verification + automatic fallback to Level 1 + email_logs.fromDomain", async () => {
    // Get active custom domain of Event A from previous test
    const [activeDom] = await db
      .select()
      .from(schema.eventDomains)
      .where(
        and(
          eq(schema.eventDomains.tenantId, tenantAId),
          eq(schema.eventDomains.eventId, eventAId),
          eq(schema.eventDomains.status, "ACTIVE")
        )
      )
      .limit(1);
    expect(activeDom).toBeTruthy();

    // Update tenant Level-1 settings first
    await updateTenantEmailSettings(tenantAId, adminAId, {
      fromName: "Chủ Đầu Tư Skyline T10",
      replyTo: "reply-t10@picity.vn",
    });

    // Configure DOMAIN email using root domain of customHost (`chudautu.vn`)
    await updateTenantEmailSettings(tenantAId, adminAId, {
      eventDomainId: activeDom.id,
      fromName: "Ban Tổ Chức Chủ Đầu Tư",
      fromEmail: "ve-moi@chudautu.vn",
      replyTo: "cskh@chudautu.vn",
    });

    // Case A: SPF valid, DKIM missing, DMARC missing -> verifyEmailSenderDomainDns fails -> MUST fall back to LEVEL_1!
    const incompleteDns: DnsLookupAdapter = {
      resolveCname: async () => [],
      resolveTxt: async (h) => (h === "chudautu.vn" ? [["v=spf1 include:spf.brevo.com ~all"]] : []),
    };
    const checkFail = await verifyDomainSenderEmailDns(tenantAId, activeDom.id, incompleteDns);
    expect(checkFail.level2Ready).toBe(false);
    expect(checkFail.spfOk).toBe(true);
    expect(checkFail.dkimOk).toBe(false);
    expect(checkFail.dmarcOk).toBe(false);
    expect(checkFail.statusMessage).toBe("Email đang gửi từ địa chỉ mặc định để tránh vào thư rác");

    const level1Baseline = await resolveEmailSettings(tenantAId, null);
    const fallbackResolved = await resolveEmailSettings(tenantAId, activeDom.id, {
      dnsAdapter: incompleteDns,
    });
    expect(fallbackResolved.level).toBe("LEVEL_1");
    expect(fallbackResolved.fromEmail).toBe(level1Baseline.fromEmail);
    expect(fallbackResolved.fromEmail).not.toBe("ve-moi@chudautu.vn");
    expect(fallbackResolved.replyTo).toBe("reply-t10@picity.vn");

    // Case B: All 3 SPF + DKIM + DMARC present -> LEVEL_2!
    const fullEmailDns: DnsLookupAdapter = {
      resolveCname: async () => [],
      resolveTxt: async (h) => {
        if (h === "chudautu.vn") return [["v=spf1 include:spf.brevo.com ~all"]];
        if (h === "mail._domainkey.chudautu.vn") return [["v=DKIM1; k=rsa; p=MIGfMA0..."]];
        if (h === "_dmarc.chudautu.vn") return [["v=DMARC1; p=none; rua=mailto:dmarc@chudautu.vn"]];
        return [];
      },
    };
    const checkPass = await verifyDomainSenderEmailDns(tenantAId, activeDom.id, fullEmailDns);
    expect(checkPass.level2Ready).toBe(true);
    expect(checkPass.statusMessage).toBe("Email đã sẵn sàng, hạn chế vào thư rác");

    const level2Resolved = await resolveEmailSettings(tenantAId, activeDom.id, {
      dnsAdapter: fullEmailDns,
    });
    expect(level2Resolved.level).toBe("LEVEL_2");
    expect(level2Resolved.fromEmail).toBe("ve-moi@chudautu.vn");
    expect(level2Resolved.fromDomain).toBe("chudautu.vn");

    // Verify sendRegistrationEmail logs fromDomain (in test without mocked global DNS, falls back to Level 1 cleanly!)
    const sendRes = await sendRegistrationEmail({
      registrationId: regAId,
      type: "REMINDER",
      reminderOffsetHours: 24,
    });
    expect(sendRes.success).toBe(true);

    const [logRow] = await db
      .select()
      .from(schema.emailLogs)
      .where(eq(schema.emailLogs.id, sendRes.emailLogId!))
      .limit(1);
    expect(logRow).toBeTruthy();
    expect(logRow.fromDomain).toBeTruthy();

    // Check Admin Email settings view contains domainEmailConfigs
    const view = await getTenantEmailSettings(tenantAId, {
      checkDns: true,
      dnsAdapter: fullEmailDns,
    });
    expect(view.domainEmailConfigs.length).toBeGreaterThanOrEqual(1);
    expect(view.level).toBe(2);
  });

  it("5. ACTIVE domain tolerates missing TXT & triggers 3-strike degradation only after 3 consecutive CNAME+provider failures", async () => {
    const [activeDom] = await db
      .select()
      .from(schema.eventDomains)
      .where(
        and(
          eq(schema.eventDomains.tenantId, tenantAId),
          eq(schema.eventDomains.eventId, eventAId),
          eq(schema.eventDomains.status, "ACTIVE")
        )
      )
      .limit(1);
    expect(activeDom).toBeTruthy();

    // Delete TXT only while CNAME & Vercel are still valid -> stays ACTIVE!
    const dnsNoTxtValidCname: DnsLookupAdapter = {
      resolveCname: async (h) => (h === activeDom.hostname ? ["cname.checkin.picity.vn"] : []),
      resolveTxt: async () => [],
    };
    const vercelValid: VercelDomainsAdapter = {
      addDomain: async () => ({ ok: true, verified: true }),
      getDomainStatus: async () => ({
        ok: true,
        exists: true,
        verified: true,
        sslReady: true,
        misconfigured: false,
      }),
      removeDomain: async () => ({ ok: true }),
    };

    const resTxtDeleted = await verifyEventDomain(
      tenantAId,
      eventAId,
      activeDom.id,
      adminAId,
      null,
      { dns: dnsNoTxtValidCname, vercel: vercelValid }
    );
    expect(resTxtDeleted.status).toBe("ACTIVE");

    // 3-strike degradation: force lastCheckedAt old so background cron picks it up 3 times
    const brokenDns: DnsLookupAdapter = {
      resolveCname: async () => [],
      resolveTxt: async () => [],
    };
    const brokenVercel: VercelDomainsAdapter = {
      addDomain: async () => ({ ok: true, verified: false }),
      getDomainStatus: async () => ({
        ok: true,
        exists: true,
        verified: false,
        sslReady: false,
        misconfigured: true,
      }),
      removeDomain: async () => ({ ok: true }),
    };

    // Strike 1 & Strike 2 -> still ACTIVE
    for (let strike = 1; strike <= 2; strike++) {
      await db
        .update(schema.eventDomains)
        .set({ lastCheckedAt: new Date(Date.now() - 7 * 60 * 60 * 1000).toISOString() })
        .where(eq(schema.eventDomains.id, activeDom.id));
      await runBackgroundDomainHealthChecks({ dns: brokenDns, vercel: brokenVercel });
      const [after] = await db
        .select()
        .from(schema.eventDomains)
        .where(eq(schema.eventDomains.id, activeDom.id));
      expect(after.status).toBe("ACTIVE");
    }

    // Strike 3 -> transitions to FAILED
    await db
      .update(schema.eventDomains)
      .set({ lastCheckedAt: new Date(Date.now() - 7 * 60 * 60 * 1000).toISOString() })
      .where(eq(schema.eventDomains.id, activeDom.id));
    await runBackgroundDomainHealthChecks({ dns: brokenDns, vercel: brokenVercel });

    const [failedDom] = await db
      .select()
      .from(schema.eventDomains)
      .where(eq(schema.eventDomains.id, activeDom.id));
    expect(failedDom.status).toBe("FAILED");
    expect(failedDom.isPrimary).toBe(false);

    // Effective URL falls back cleanly to subdomain
    const effAfterFail = await getEffectiveEventDomainInfo(eventAId, eventASlug);
    expect(effAfterFail.baseUrl).toBe(`https://${eventASlug}.checkin.picity.vn`);

    // Restore to ACTIVE + primary for delete/replacement test (using regenerated txtToken)
    expect(failedDom.txtToken).toBeTruthy();
    await verifyEventDomain(tenantAId, eventAId, activeDom.id, adminAId, null, {
      dns: {
        resolveCname: async (h) => (h === activeDom.hostname ? ["cname.checkin.picity.vn"] : []),
        resolveTxt: async (h) => (h.includes(activeDom.hostname) ? [[failedDom.txtToken || ""]] : []),
      },
      vercel: vercelValid,
    });
    await setPrimaryEventDomain(tenantAId, eventAId, activeDom.id, adminAId);
  });

  it("6. Removing primary custom domain enforces replacementPrimary, revokes Vercel first, and old ticket QR still checks in", async () => {
    const [primaryDom] = await db
      .select()
      .from(schema.eventDomains)
      .where(
        and(
          eq(schema.eventDomains.tenantId, tenantAId),
          eq(schema.eventDomains.eventId, eventAId),
          eq(schema.eventDomains.isPrimary, true)
        )
      )
      .limit(1);
    expect(primaryDom).toBeTruthy();

    // Issue QR using the custom domain URL before deleting it
    const [reg] = await db
      .select()
      .from(schema.registrations)
      .where(eq(schema.registrations.id, regAId))
      .limit(1);
    const oldDomainQrPayload = buildQrPayload({
      ticketCode: reg.ticketCode!,
      signature: reg.ticketSignature!,
      domain: `https://${primaryDom.hostname}`,
    });
    expect(oldDomainQrPayload).toContain(primaryDom.hostname);

    // Deleting primary while event OPEN without replacementPrimary -> 422 REPLACEMENT_PRIMARY_REQUIRED
    await expect(
      removeEventDomain(tenantAId, eventAId, primaryDom.id, adminAId)
    ).rejects.toMatchObject({
      code: "REPLACEMENT_PRIMARY_REQUIRED",
      statusCode: 422,
    });

    // Deleting with replacementPrimary = "SUBDOMAIN" revokes on Vercel BEFORE DB DISABLED
    let revokedHost: string | null = null;
    const mockVercelRemove: VercelDomainsAdapter = {
      addDomain: async () => ({ ok: true, verified: true }),
      getDomainStatus: async () => ({
        ok: true,
        exists: true,
        verified: true,
        sslReady: true,
        misconfigured: false,
      }),
      removeDomain: async (h) => {
        revokedHost = h;
        return { ok: true };
      },
    };
    const delResult = await removeEventDomain(
      tenantAId,
      eventAId,
      primaryDom.id,
      adminAId,
      "SUBDOMAIN",
      null,
      mockVercelRemove
    );
    expect(delResult.success).toBe(true);
    expect(revokedHost).toBe(primaryDom.hostname);

    // Check status endpoint returns DISABLED cleanly via getEventDomainStatus
    const st = await getEventDomainStatus(tenantAId, eventAId, primaryDom.id);
    expect(st.status).toBe("DISABLED");

    // Old QR payload with removed custom domain MUST still verify and check in! (§17.7, §22)
    const parsed = parseQrPayload(oldDomainQrPayload);
    expect(parsed).toMatchObject({
      ticketCode: reg.ticketCode,
      signature: reg.ticketSignature,
      isValidStructure: true,
    });
    const checkinResult = await verifyAndCheckIn({
      payload: oldDomainQrPayload,
      eventId: eventAId,
      tenantId: tenantAId,
    });
    expect(checkinResult.result).toBe("SUCCESS");
  });

  it("7. jsQR decodes QR frames generated with buildQrPayload across iPhone/Android fallback canvas", () => {
    const sampleUrl = buildQrPayload({
      ticketCode: "PCT-QR888",
      signature: "abcdef123456",
      domain: "https://checkin-sky.chudautu.vn",
    });

    const qr = QRCode.create(sampleUrl, { errorCorrectionLevel: "M" });
    const modules = qr.modules;
    const scale = 6;
    const margin = 4 * scale;
    const size = modules.size * scale + margin * 2;
    const rgba = new Uint8ClampedArray(size * size * 4);

    // Fill white background
    rgba.fill(255);

    for (let r = 0; r < modules.size; r++) {
      for (let c = 0; c < modules.size; c++) {
        if (modules.get(r, c)) {
          for (let y = 0; y < scale; y++) {
            for (let x = 0; x < scale; x++) {
              const px = margin + c * scale + x;
              const py = margin + r * scale + y;
              const idx = (py * size + px) * 4;
              rgba[idx] = 0;
              rgba[idx + 1] = 0;
              rgba[idx + 2] = 0;
              rgba[idx + 3] = 255;
            }
          }
        }
      }
    }

    const decoded = jsQR(rgba, size, size, { inversionAttempts: "attemptBoth" });
    expect(decoded?.data).toBe(sampleUrl);
    expect(parseQrPayload(decoded!.data)).toMatchObject({
      ticketCode: "PCT-QR888",
      signature: "abcdef123456",
      isValidStructure: true,
    });
  });

  it("8. Handles .com.vn root domains, Vercel CNAME default, IT DNS bundle, provider vs DNS failure messages, and Resend/Brevo quota warnings", () => {
    // 1. Default CNAME target falls back to cname.vercel-dns.com when env is unset
    const prevTarget = process.env.DOMAIN_CNAME_TARGET;
    delete process.env.DOMAIN_CNAME_TARGET;
    expect(getDomainCnameTarget()).toBe("cname.vercel-dns.com");
    process.env.DOMAIN_CNAME_TARGET = prevTarget;

    // 2. Second-level VN public suffixes (.com.vn, .org.vn...) are extracted properly & blocked as bare email domain
    expect(extractRootDomain("checkin.congty.com.vn")).toBe("congty.com.vn");
    expect(doesEmailDomainMatchCustomHost("congty.com.vn", "checkin.congty.com.vn")).toBe(true);
    expect(doesEmailDomainMatchCustomHost("com.vn", "checkin.congty.com.vn")).toBe(false);

    // 3. Apex domains rejected with DOMAIN_SUBDOMAIN_REQUIRED
    expect(() => normalizeAndValidateCustomHostname("congty.vn")).toThrow();
    expect(() => normalizeAndValidateCustomHostname("congty.com.vn")).toThrow();

    // 4. IT DNS bundle includes CNAME, TXT, short prefix hint, and Cloudflare DNS-only note
    const ins = buildDomainDnsInstructions("checkin.congty.com.vn", "picity-verify=tok123");
    expect(ins.cnameType).toBe("CNAME");
    expect(ins.txtType).toBe("TXT");
    expect(ins.cnameShortName).toBe("checkin");
    expect(ins.itBundle).toContain("Loại (Type): CNAME");
    expect(ins.itBundle).toContain("Loại (Type): TXT");
    expect(ins.itBundle).toContain("Cloudflare");

    // 5. Provider errors vs DNS errors translate distinctly for buyers
    const providerFailView = translateDomainStatusForBuyer({
      status: "FAILED",
      isPrimary: false,
      hostname: "checkin.congty.vn",
      effectiveRegistrationUrl: "https://checkin-one-beta.vercel.app/e/demo",
      lastError: "PROVIDER_ERROR: Domain already assigned to another project",
    });
    expect(providerFailView.label).toBe("Cần hỗ trợ kích hoạt kết nối");

    const dnsFailView = translateDomainStatusForBuyer({
      status: "FAILED",
      isPrimary: false,
      hostname: "checkin.congty.vn",
      effectiveRegistrationUrl: "https://checkin-one-beta.vercel.app/e/demo",
      lastError: "CONSECUTIVE_FAIL:3 CNAME & SSL không còn trỏ về hệ thống",
    });
    expect(dnsFailView.label).toBe("Tên miền chưa trỏ về hệ thống");

    // 6. Resend & Brevo free-tier warnings render exact quota explanations
    const resendHtml = renderToStaticMarkup(
      React.createElement(EmailProviderQuotaWarning, { providerType: "RESEND" })
    );
    expect(resendHtml).toContain("100 email/ngày");
    expect(resendHtml).toContain("3.000 email/tháng");

    const brevoHtml = renderToStaticMarkup(
      React.createElement(EmailProviderQuotaWarning, { providerType: "BREVO" })
    );
    expect(brevoHtml).toContain("300 email/ngày");
  });
});
