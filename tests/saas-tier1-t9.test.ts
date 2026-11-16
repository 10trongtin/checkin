import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from "vitest";
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { and, eq, inArray, isNull, like } from "drizzle-orm";
import { middleware, invalidateEdgeHostCache } from "@/middleware";
import { getAdminContext } from "@/lib/auth/context";
import {
  extractSubdomainSlug,
  getEffectiveEventUrls,
  invalidateHostCache,
  isOwnedRootDomain,
  normalizeHost,
  resolveHostTarget,
} from "@/lib/saas/host";
import { getEffectiveEventDomainInfo } from "@/lib/saas/domains";
import {
  updateSystemSettings,
  invalidateSystemSettingsCache,
} from "@/lib/super/system-settings";
import { buildQrPayload } from "@/lib/ticket/qr";
import { GET as publicResolveHostGet } from "@/app/api/public/resolve-host/route";
import { GET as superGetSettings, PATCH as superPatchSettings } from "@/app/api/super/settings/route";
import { GET as adminEmbedGet } from "@/app/api/admin/events/[id]/embed/route";
import { createAdminEvent, updateAdminEvent } from "@/lib/admin/events";
import { registerAttendee } from "@/lib/registration/service";
import { assertNotLastActiveSuperAdmin } from "@/lib/super/tenants";

// Super Admin API handlers
import { GET as superGetTenants, POST as superPostTenants } from "@/app/api/super/tenants/route";
import { PATCH as superPatchTenant } from "@/app/api/super/tenants/[id]/route";
import { GET as superGetOverview } from "@/app/api/super/tenants/[id]/overview/route";
import { GET as superGetAuditLogs } from "@/app/api/super/audit-logs/route";
import {
  GET as superGetEmail,
  PATCH as superPatchEmail,
} from "@/app/api/super/settings/email/route";

// Tenant & Public API handlers
import { GET as adminGetEvents } from "@/app/api/admin/events/route";
import { GET as adminGetEvent, PATCH as adminPatchEvent } from "@/app/api/admin/events/[id]/route";
import { GET as adminGetApprovals } from "@/app/api/admin/events/[id]/approvals/route";
import { GET as adminGetFallback } from "@/app/api/admin/events/[id]/fallback-list/route";
import { POST as adminApproveReg } from "@/app/api/admin/registrations/[id]/approve/route";
import { POST as adminRejectReg } from "@/app/api/admin/registrations/[id]/reject/route";
import { DELETE as adminDeleteReg } from "@/app/api/admin/registrations/[id]/route";
import { GET as adminGetEmailSettings } from "@/app/api/admin/settings/email/route";
import { POST as checkinVerifyApi } from "@/app/api/checkin/verify/route";
import { GET as publicGetEvent } from "@/app/api/public/events/[slug]/route";
import { POST as publicRegisterEvent } from "@/app/api/public/events/[slug]/register/route";
import { GET as publicGetTicket } from "@/app/api/public/tickets/[ticketCode]/route";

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

describe("SaaS Tier 1 & Multi-Tenant Super Admin — Task T9 (§10.6, §11, §12.6, §15, §17)", () => {
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  let superAdminId: string;
  let tenantAId: string;
  let tenantBId: string;
  let adminAId: string;
  let adminBId: string;
  let eventAId: string;
  let eventASlug: string;
  let eventBId: string;
  let eventBSlug: string;
  let regAId: string;
  let ticketCodeA: string;
  let regBId: string;
  let pendingRegBId: string;
  let ticketCodeB: string;

  const createdTenantIds: string[] = [];
  const createdUserIds: string[] = [];
  let hadInitialSystemEmailSettings = false;
  let initialSystemFromName: string | null = null;

  const origSaasEnabled = process.env.SAAS_ENABLED;
  const origRootDomain = process.env.SAAS_ROOT_DOMAIN;
  const origAdminHosts = process.env.SAAS_ADMIN_HOSTS;
  const origAppBaseUrl = process.env.APP_BASE_URL;
  const origWildcardConfigured = process.env.SAAS_WILDCARD_CONFIGURED;

  async function cleanupTenantsByIds(tenantIds: string[]) {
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
    await db
      .delete(schema.emailLogs)
      .where(inArray(schema.emailLogs.tenantId, tenantIds));
    await db
      .delete(schema.jobs)
      .where(inArray(schema.jobs.tenantId, tenantIds));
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
    await db
      .delete(schema.agencies)
      .where(inArray(schema.agencies.tenantId, tenantIds));
    await db
      .delete(schema.eventAssignments)
      .where(inArray(schema.eventAssignments.tenantId, tenantIds));
    await db
      .delete(schema.eventDomains)
      .where(inArray(schema.eventDomains.tenantId, tenantIds));
    await db
      .delete(schema.events)
      .where(inArray(schema.events.tenantId, tenantIds));
    await db
      .delete(schema.invitationTemplates)
      .where(inArray(schema.invitationTemplates.tenantId, tenantIds));
    await db
      .delete(schema.auditLogs)
      .where(inArray(schema.auditLogs.tenantId, tenantIds));
    await db
      .delete(schema.emailSettings)
      .where(inArray(schema.emailSettings.tenantId, tenantIds));
    await db
      .delete(schema.users)
      .where(inArray(schema.users.tenantId, tenantIds));
    await db
      .delete(schema.tenants)
      .where(inArray(schema.tenants.id, tenantIds));
  }

  beforeAll(async () => {
    process.env.SAAS_ENABLED = "true";
    process.env.SAAS_ROOT_DOMAIN = "saas-test.picity.vn";
    process.env.SAAS_ADMIN_HOSTS = "admin.saas-test.picity.vn";
    invalidateHostCache();

    // Clean any leftover T9 test tenants from an aborted earlier run
    const leftoverTenants = await db
      .select({ id: schema.tenants.id })
      .from(schema.tenants)
      .where(like(schema.tenants.slug, "t9-%"));
    if (leftoverTenants.length > 0) {
      await cleanupTenantsByIds(leftoverTenants.map((t) => t.id));
    }
    const leftoverUsers = await db
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(like(schema.users.email, "super-t9-%"));
    if (leftoverUsers.length > 0) {
      const ids = leftoverUsers.map((u) => u.id);
      await db.delete(schema.auditLogs).where(inArray(schema.auditLogs.actorUserId, ids));
      await db.delete(schema.users).where(inArray(schema.users.id, ids));
    }

    const [existingSysEmail] = await db
      .select({
        id: schema.emailSettings.id,
        fromName: schema.emailSettings.fromName,
      })
      .from(schema.emailSettings)
      .where(and(eq(schema.emailSettings.scope, "SYSTEM"), isNull(schema.emailSettings.tenantId)))
      .limit(1);
    if (existingSysEmail) {
      hadInitialSystemEmailSettings = true;
      initialSystemFromName = existingSysEmail.fromName;
    }

    // Create dedicated SUPER_ADMIN (tenantId = null)
    const [su] = await db
      .insert(schema.users)
      .values({
        tenantId: null,
        name: "Super Admin T9",
        email: `super-t9-${suffix}@picity.vn`,
        role: "SUPER_ADMIN",
        isActive: true,
      })
      .returning();
    superAdminId = su.id;
    createdUserIds.push(su.id);

    await updateSystemSettings(superAdminId, {
      saas: { wildcardSubdomainConfigured: true },
    });
  });

  beforeEach(() => {
    process.env.SAAS_ENABLED = "true";
    process.env.SAAS_ROOT_DOMAIN = "saas-test.picity.vn";
    process.env.SAAS_ADMIN_HOSTS = "admin.saas-test.picity.vn";
    process.env.SAAS_WILDCARD_CONFIGURED = "true";
    invalidateHostCache();
    invalidateEdgeHostCache();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    invalidateHostCache();
    invalidateEdgeHostCache();
  });

  afterAll(async () => {
    process.env.SAAS_ENABLED = origSaasEnabled;
    process.env.SAAS_ROOT_DOMAIN = origRootDomain;
    process.env.SAAS_ADMIN_HOSTS = origAdminHosts;
    process.env.APP_BASE_URL = origAppBaseUrl;
    process.env.SAAS_WILDCARD_CONFIGURED = origWildcardConfigured;
    invalidateSystemSettingsCache();

    // Clean up all test rows safely in FK order
    await cleanupTenantsByIds(createdTenantIds);

    if (hadInitialSystemEmailSettings && initialSystemFromName !== null) {
      await db
        .update(schema.emailSettings)
        .set({ fromName: initialSystemFromName })
        .where(and(eq(schema.emailSettings.scope, "SYSTEM"), isNull(schema.emailSettings.tenantId)));
    } else if (!hadInitialSystemEmailSettings) {
      await db
        .delete(schema.emailSettings)
        .where(and(eq(schema.emailSettings.scope, "SYSTEM"), isNull(schema.emailSettings.tenantId)));
    }

    if (createdUserIds.length > 0) {
      await db
        .delete(schema.auditLogs)
        .where(inArray(schema.auditLogs.actorUserId, createdUserIds));
      await db
        .delete(schema.users)
        .where(inArray(schema.users.id, createdUserIds));
    }
  });

  it("enforces SAAS_ENABLED=false toggle hiding /api/super/* with 404 and keeping single-tenant resolution", async () => {
    process.env.SAAS_ENABLED = "false";

    const resSuper = await superGetTenants(
      makeReq("http://admin.saas-test.picity.vn/api/super/tenants", {
        headers: { "x-user-id": superAdminId },
      })
    );
    expect(resSuper.status).toBe(404);

    const hostRes = await resolveHostTarget("random-slug.saas-test.picity.vn");
    expect(hostRes.kind).toBe("ADMIN_HOST");
    expect(hostRes.saasEnabled).toBe(false);
  });

  it("Super Admin API #21 creates Tenant A and Tenant B without writing tenant email_logs", async () => {
    const reqA = makeReq("http://admin.saas-test.picity.vn/api/super/tenants", {
      method: "POST",
      headers: { "x-user-id": superAdminId },
      body: {
        name: `Tenant Alpha ${suffix}`,
        plan: "PREMIUM",
        contactName: "Contact Alpha",
        contactPhone: "0901110001",
        contactEmail: `contact-a-${suffix}@alpha-t9.vn`,
        adminName: "Admin Alpha",
        adminEmail: `admin-a-${suffix}@alpha-t9.vn`,
      },
    });
    const resA = await superPostTenants(reqA);
    expect(resA.status).toBe(201);
    const dataA = await resA.json();
    tenantAId = dataA.tenant.id;
    adminAId = dataA.adminUser.id;
    createdTenantIds.push(tenantAId);

    const reqB = makeReq("http://admin.saas-test.picity.vn/api/super/tenants", {
      method: "POST",
      headers: { "x-user-id": superAdminId },
      body: {
        name: `Tenant Beta ${suffix}`,
        plan: "STANDARD",
        contactName: "Contact Beta",
        contactPhone: "0901110002",
        contactEmail: `contact-b-${suffix}@beta-t9.vn`,
        adminName: "Admin Beta",
        adminEmail: `admin-b-${suffix}@beta-t9.vn`,
      },
    });
    const resB = await superPostTenants(reqB);
    expect(resB.status).toBe(201);
    const dataB = await resB.json();
    tenantBId = dataB.tenant.id;
    adminBId = dataB.adminUser.id;
    createdTenantIds.push(tenantBId);

    // First admins start inactive/PENDING until password setup (§17.8); activate for subsequent T9 tests
    expect(dataA.adminUser.isActive).toBe(false);
    await db
      .update(schema.users)
      .set({ isActive: true, inviteState: "ACCEPTED" })
      .where(inArray(schema.users.id, [adminAId, adminBId]));

    // Tenant onboarding must NEVER write to event email_logs (§17.8)
    const logs = await db
      .select()
      .from(schema.emailLogs)
      .where(inArray(schema.emailLogs.tenantId, [tenantAId, tenantBId]));
    expect(logs.length).toBe(0);

    // Audit log tenant.create must exist
    const audits = await db
      .select()
      .from(schema.auditLogs)
      .where(
        and(
          eq(schema.auditLogs.tenantId, tenantAId),
          eq(schema.auditLogs.action, "tenant.create")
        )
      );
    expect(audits.length).toBe(1);
  });

  it("returns 404 (never 403) when non-SUPER_ADMIN accesses /api/super/*, and blocks SUPER_ADMIN on tenant APIs (§10.6, §11)", async () => {
    const tenantEndpoints = [
      () =>
        superGetTenants(
          makeReq("http://admin.saas-test.picity.vn/api/super/tenants", {
            headers: { "x-user-id": adminAId, "x-tenant-id": tenantAId },
          })
        ),
      () =>
        superPatchTenant(
          makeReq(`http://admin.saas-test.picity.vn/api/super/tenants/${tenantAId}`, {
            method: "PATCH",
            headers: { "x-user-id": adminAId, "x-tenant-id": tenantAId },
            body: { status: "SUSPENDED" },
          }),
          { params: Promise.resolve({ id: tenantAId }) }
        ),
      () =>
        superGetOverview(
          makeReq(`http://admin.saas-test.picity.vn/api/super/tenants/${tenantAId}/overview`, {
            headers: { "x-user-id": adminAId, "x-tenant-id": tenantAId },
          }),
          { params: Promise.resolve({ id: tenantAId }) }
        ),
      () =>
        superGetAuditLogs(
          makeReq("http://admin.saas-test.picity.vn/api/super/audit-logs", {
            headers: { "x-user-id": adminAId, "x-tenant-id": tenantAId },
          })
        ),
      () =>
        superGetEmail(
          makeReq("http://admin.saas-test.picity.vn/api/super/settings/email", {
            headers: { "x-user-id": adminAId, "x-tenant-id": tenantAId },
          })
        ),
    ];

    for (const invoke of tenantEndpoints) {
      const res = await invoke();
      expect(res.status).toBe(404);
    }

    // Unauthenticated call also returns 404
    const unauthRes = await superGetTenants(
      makeReq("http://admin.saas-test.picity.vn/api/super/tenants")
    );
    expect(unauthRes.status).toBe(404);

    // SUPER_ADMIN is blocked from calling tenant business APIs (§11, §15)
    const superOnEvents = await adminGetEvents(
      makeReq("http://admin.saas-test.picity.vn/api/admin/events", {
        headers: { "x-user-id": superAdminId },
      })
    );
    expect(superOnEvents.status).toBe(403);

    const superOnCheckin = await checkinVerifyApi(
      makeReq("http://admin.saas-test.picity.vn/api/checkin/verify", {
        method: "POST",
        headers: { "x-user-id": superAdminId },
        body: { ticketCode: "PCT-123456" },
      })
    );
    expect(superOnCheckin.status).toBe(403);

    await expect(
      getAdminContext(
        makeReq("http://admin.saas-test.picity.vn/api/admin/events", {
          headers: { "x-user-id": superAdminId },
        })
      )
    ).rejects.toThrow();
  });

  it("creates events with colliding names across Tenant A & B getting unique slugs/subdomains (§15, §17.6)", async () => {
    const start = new Date(Date.now() + 86400000).toISOString();
    const end = new Date(Date.now() + 90000000).toISOString();

    const evA = await createAdminEvent(tenantAId, adminAId, {
      name: `Su Kien Trung Ten ${suffix}`,
      location: "Hall A",
      startsAt: start,
      endsAt: end,
      status: "OPEN",
      registrationMode: "OPEN",
    });
    eventAId = evA.id;
    eventASlug = evA.slug;

    const evB = await createAdminEvent(tenantBId, adminBId, {
      name: `Su Kien Trung Ten ${suffix}`,
      location: "Hall B",
      startsAt: start,
      endsAt: end,
      status: "OPEN",
      registrationMode: "OPEN",
    });
    eventBId = evB.id;
    eventBSlug = evB.slug;

    expect(eventASlug).not.toBe(eventBSlug);

    const urlsA = getEffectiveEventUrls(eventASlug);
    expect(urlsA.usesSubdomain).toBe(true);
    expect(urlsA.landingUrl).toBe(`https://${eventASlug}.saas-test.picity.vn`);

    // Register 1 guest in Event A & 1 guest in Event B, plus 1 PENDING_APPROVAL in Event B
    const agenciesA = await db
      .select()
      .from(schema.agencies)
      .where(eq(schema.agencies.eventId, eventAId));
    const typesA = await db
      .select()
      .from(schema.attendeeTypes)
      .where(eq(schema.attendeeTypes.eventId, eventAId));

    const rA = await registerAttendee(eventASlug, {
      fullName: "Khach Tenant A",
      phone: "0901112201",
      email: "khach-a@alpha-t9.vn",
      agencyId: agenciesA[0].id,
      attendeeTypeId: typesA[0].id,
      consents: [{ purposeKey: "EVENT_PROCESSING", granted: true }],
    });
    expect(rA.success).toBe(true);
    if (rA.success && rA.status === "REGISTERED") {
      regAId = rA.registrationId;
      ticketCodeA = rA.ticketCode;
    }

    const agenciesB = await db
      .select()
      .from(schema.agencies)
      .where(eq(schema.agencies.eventId, eventBId));
    const typesB = await db
      .select()
      .from(schema.attendeeTypes)
      .where(eq(schema.attendeeTypes.eventId, eventBId));

    const rB = await registerAttendee(eventBSlug, {
      fullName: "Khach Tenant B",
      phone: "0901112202",
      email: "khach-b@beta-t9.vn",
      agencyId: agenciesB[0].id,
      attendeeTypeId: typesB[0].id,
      consents: [{ purposeKey: "EVENT_PROCESSING", granted: true }],
    });
    expect(rB.success).toBe(true);
    if (rB.success && rB.status === "REGISTERED") {
      regBId = rB.registrationId;
      ticketCodeB = rB.ticketCode;
    }

    // Create a pending registration in Tenant B to test cross-tenant approve/reject
    const [pendingB] = await db
      .insert(schema.registrations)
      .values({
        tenantId: tenantBId,
        eventId: eventBId,
        agencyId: agenciesB[0].id,
        attendeeTypeId: typesB[0].id,
        fullName: "Cho Duyet B",
        phone: "0901112209",
        email: "pending-b@beta-t9.vn",
        status: "PENDING_APPROVAL",
      })
      .returning();
    pendingRegBId = pendingB.id;
  });

  it("resolves host & subdomain routing cleanly and blocks unknown hosts with 404 DOMAIN_NOT_FOUND (§17.4, §19.4.1)", async () => {
    expect(normalizeHost("HTTPS://Demo.SaaS-Test.Picity.VN:3000/path")).toBe(
      "demo.saas-test.picity.vn"
    );
    expect(extractSubdomainSlug(`${eventASlug}.saas-test.picity.vn:443`)).toBe(eventASlug);
    expect(extractSubdomainSlug("nested.sub.saas-test.picity.vn")).toBeNull();

    const resolvedA = await resolveHostTarget(`${eventASlug}.saas-test.picity.vn`);
    expect(resolvedA.kind).toBe("EVENT_SUBDOMAIN");
    expect(resolvedA.tenantId).toBe(tenantAId);
    expect(resolvedA.eventId).toBe(eventAId);

    const unknown = await resolveHostTarget("evil-unknown.example.com");
    expect(unknown.kind).toBe("UNKNOWN_HOST");

    // Middleware tests
    // 1. Unknown API host -> 404 DOMAIN_NOT_FOUND
    const mwUnknownApi = await middleware(
      makeReq("http://evil-unknown.example.com/api/public/events/x", {
        headers: { host: "evil-unknown.example.com" },
      })
    );
    expect(mwUnknownApi.status).toBe(404);
    const mwUnknownBody = await mwUnknownApi.json();
    expect(mwUnknownBody.error.code).toBe("DOMAIN_NOT_FOUND");

    // 2. Unknown HTML host -> 404 HTML
    const mwUnknownHtml = await middleware(
      makeReq("http://evil-unknown.example.com/", {
        headers: { host: "evil-unknown.example.com" },
      })
    );
    expect(mwUnknownHtml.status).toBe(404);
  });

  it("blocks cross-tenant access across Admin, Check-in, and Subdomain Ticket/Event routes with 404 (§12.6, §15)", async () => {
    // Admin A trying to access Tenant B's event & registrations -> all 404 (never 403 confirming ID!)
    const getEventBByA = await adminGetEvent(
      makeReq(`http://admin.saas-test.picity.vn/api/admin/events/${eventBId}`, {
        headers: { "x-user-id": adminAId, "x-tenant-id": tenantAId },
      }),
      { params: Promise.resolve({ id: eventBId }) }
    );
    expect(getEventBByA.status).toBe(404);

    const patchEventBByA = await adminPatchEvent(
      makeReq(`http://admin.saas-test.picity.vn/api/admin/events/${eventBId}`, {
        method: "PATCH",
        headers: { "x-user-id": adminAId, "x-tenant-id": tenantAId },
        body: { name: "Hacked" },
      }),
      { params: Promise.resolve({ id: eventBId }) }
    );
    expect(patchEventBByA.status).toBe(404);

    const approvalsBByA = await adminGetApprovals(
      makeReq(`http://admin.saas-test.picity.vn/api/admin/events/${eventBId}/approvals`, {
        headers: { "x-user-id": adminAId, "x-tenant-id": tenantAId },
      }),
      { params: Promise.resolve({ id: eventBId }) }
    );
    expect(approvalsBByA.status).toBe(404);

    const fallbackBByA = await adminGetFallback(
      makeReq(`http://admin.saas-test.picity.vn/api/admin/events/${eventBId}/fallback-list`, {
        headers: { "x-user-id": adminAId, "x-tenant-id": tenantAId },
      }),
      { params: Promise.resolve({ id: eventBId }) }
    );
    expect(fallbackBByA.status).toBe(404);

    const approveBByA = await adminApproveReg(
      makeReq(`http://admin.saas-test.picity.vn/api/admin/registrations/${pendingRegBId}/approve`, {
        method: "POST",
        headers: { "x-user-id": adminAId, "x-tenant-id": tenantAId },
      }),
      { params: Promise.resolve({ id: pendingRegBId }) }
    );
    expect(approveBByA.status).toBe(404);

    const rejectBByA = await adminRejectReg(
      makeReq(`http://admin.saas-test.picity.vn/api/admin/registrations/${pendingRegBId}/reject`, {
        method: "POST",
        headers: { "x-user-id": adminAId, "x-tenant-id": tenantAId },
        body: { reason: "hack" },
      }),
      { params: Promise.resolve({ id: pendingRegBId }) }
    );
    expect(rejectBByA.status).toBe(404);

    const deleteBByA = await adminDeleteReg(
      makeReq(`http://admin.saas-test.picity.vn/api/admin/registrations/${regBId}`, {
        method: "DELETE",
        headers: { "x-user-id": adminAId, "x-tenant-id": tenantAId },
      }),
      { params: Promise.resolve({ id: regBId }) }
    );
    expect(deleteBByA.status).toBe(404);

    // Check-in by Tenant A using Tenant B's ticketCode without eventId -> INVALID (does NOT check in Tenant B)
    const verifyCross = await checkinVerifyApi(
      makeReq("http://admin.saas-test.picity.vn/api/checkin/verify", {
        method: "POST",
        headers: { "x-user-id": adminAId, "x-tenant-id": tenantAId },
        body: { ticketCode: ticketCodeB },
      })
    );
    const verifyCrossData = await verifyCross.json();
    expect(verifyCrossData.result).toBe("INVALID");

    // Verify Tenant B registration stayed intact (still PENDING_APPROVAL / REGISTERED, not CHECKED_IN)
    const [bAfter] = await db
      .select({ status: schema.registrations.status })
      .from(schema.registrations)
      .where(eq(schema.registrations.id, regBId));
    expect(bAfter.status).toBe("REGISTERED");

    // Opening Tenant B's ticket from Tenant A's subdomain host -> 404 (§12.6)
    const crossTicketRes = await publicGetTicket(
      makeReq(`https://${eventASlug}.saas-test.picity.vn/api/public/tickets/${ticketCodeB}`, {
        headers: { host: `${eventASlug}.saas-test.picity.vn` },
      }),
      { params: Promise.resolve({ ticketCode: ticketCodeB }) }
    );
    expect(crossTicketRes.status).toBe(404);

    // Opening Tenant B's event API from Tenant A's subdomain host -> 404 (§12.6)
    const crossEventRes = await publicGetEvent(
      makeReq(`https://${eventASlug}.saas-test.picity.vn/api/public/events/${eventBSlug}`, {
        headers: { host: `${eventASlug}.saas-test.picity.vn` },
      }),
      { params: Promise.resolve({ slug: eventBSlug }) }
    );
    expect(crossEventRes.status).toBe(404);
  });

  it("Super Admin API #22 returns aggregated stats without PII and isolates SYSTEM email settings (§10.6, §17.8)", async () => {
    const overviewRes = await superGetOverview(
      makeReq(`http://admin.saas-test.picity.vn/api/super/tenants/${tenantAId}/overview`, {
        headers: { "x-user-id": superAdminId },
      }),
      { params: Promise.resolve({ id: tenantAId }) }
    );
    expect(overviewRes.status).toBe(200);
    const overview = await overviewRes.json();

    expect(overview.metrics.events.open).toBe(1);
    expect(overview.metrics.registrations.registered).toBe(1);
    // Ensure NO attendee PII is leaked in JSON payload
    const serialized = JSON.stringify(overview);
    expect(serialized).not.toContain("khach-a@alpha-t9.vn");
    expect(serialized).not.toContain("0901112201");
    expect(serialized).not.toContain("Khach Tenant A");

    // Verify audit log recorded tenant.overview.view
    const auditRes = await superGetAuditLogs(
      makeReq(`http://admin.saas-test.picity.vn/api/super/audit-logs?tenantId=${tenantAId}`, {
        headers: { "x-user-id": superAdminId },
      })
    );
    expect(auditRes.status).toBe(200);
    const auditData = await auditRes.json();
    expect(auditData.auditLogs.some((l: any) => l.action === "tenant.overview.view")).toBe(true);

    // Verify SYSTEM email settings are isolated from TENANT email settings
    const sysPatchRes = await superPatchEmail(
      makeReq("http://admin.saas-test.picity.vn/api/super/settings/email", {
        method: "PATCH",
        headers: { "x-user-id": superAdminId },
        body: { fromName: "System Platform Mailer" },
      })
    );
    expect(sysPatchRes.status).toBe(200);

    const tenantEmailRes = await adminGetEmailSettings(
      makeReq("http://admin.saas-test.picity.vn/api/admin/settings/email", {
        headers: { "x-user-id": adminAId, "x-tenant-id": tenantAId },
      })
    );
    expect(tenantEmailRes.status).toBe(200);
    const tenantEmailData = await tenantEmailRes.json();
    expect(tenantEmailData.settings.scope).toBe("TENANT");
    expect(tenantEmailData.settings.fromName).not.toBe("System Platform Mailer");
  });

  it("enforces SUSPENDED lifecycle (blocks public & existing admin sessions while Super Admin retains access) (§17.8)", async () => {
    const suspendRes = await superPatchTenant(
      makeReq(`http://admin.saas-test.picity.vn/api/super/tenants/${tenantAId}`, {
        method: "PATCH",
        headers: { "x-user-id": superAdminId },
        body: { status: "SUSPENDED", suspendedReason: "Kiểm thử vòng đời tạm khoá §17.8" },
      }),
      { params: Promise.resolve({ id: tenantAId }) }
    );
    expect(suspendRes.status).toBe(200);

    // 1. Public event & registration API return neutral "Tạm dừng" without leaking reason
    const pubEvRes = await publicGetEvent(
      makeReq(`https://${eventASlug}.saas-test.picity.vn/api/public/events/${eventASlug}`, {
        headers: { host: `${eventASlug}.saas-test.picity.vn` },
      }),
      { params: Promise.resolve({ slug: eventASlug }) }
    );
    expect(pubEvRes.status).toBe(403);
    const pubEvJson = await pubEvRes.json();
    expect(pubEvJson.error.code).toBe("TENANT_SUSPENDED");
    expect(pubEvJson.error.message).toBe("Tạm dừng");

    const pubRegRes = await publicRegisterEvent(
      makeReq(`https://${eventASlug}.saas-test.picity.vn/api/public/events/${eventASlug}/register`, {
        method: "POST",
        headers: { host: `${eventASlug}.saas-test.picity.vn` },
        body: { fullName: "Test" },
      }),
      { params: Promise.resolve({ slug: eventASlug }) }
    );
    expect(pubRegRes.status).toBe(403);

    // 2. Existing Admin session is rejected immediately
    const adminBlockedRes = await adminGetEvents(
      makeReq("http://admin.saas-test.picity.vn/api/admin/events", {
        headers: { "x-user-id": adminAId, "x-tenant-id": tenantAId },
      })
    );
    expect(adminBlockedRes.status).toBe(403);
    const adminBlockedJson = await adminBlockedRes.json();
    expect(adminBlockedJson.error.code).toBe("TENANT_SUSPENDED");

    // 3. Super Admin STILL views overview cleanly while Tenant B stays unaffected
    const superOverviewRes = await superGetOverview(
      makeReq(`http://admin.saas-test.picity.vn/api/super/tenants/${tenantAId}/overview`, {
        headers: { "x-user-id": superAdminId },
      }),
      { params: Promise.resolve({ id: tenantAId }) }
    );
    expect(superOverviewRes.status).toBe(200);

    const tenantBStillWorks = await adminGetEvents(
      makeReq("http://admin.saas-test.picity.vn/api/admin/events", {
        headers: { "x-user-id": adminBId, "x-tenant-id": tenantBId },
      })
    );
    expect(tenantBStillWorks.status).toBe(200);

    // 4. Reactivate Tenant A
    const activateRes = await superPatchTenant(
      makeReq(`http://admin.saas-test.picity.vn/api/super/tenants/${tenantAId}`, {
        method: "PATCH",
        headers: { "x-user-id": superAdminId },
        body: { status: "ACTIVE" },
      }),
      { params: Promise.resolve({ id: tenantAId }) }
    );
    expect(activateRes.status).toBe(200);

    const adminRestored = await adminGetEvents(
      makeReq("http://admin.saas-test.picity.vn/api/admin/events", {
        headers: { "x-user-id": adminAId, "x-tenant-id": tenantAId },
      })
    );
    expect(adminRestored.status).toBe(200);
  });

  it("enforces SaaS plan limits per tenant without impacting other tenants and protects last SUPER_ADMIN (§11, §17.9)", async () => {
    // Restrict Tenant A to maxOpenEvents: 1 (already has 1 OPEN event)
    const changePlanRes = await superPatchTenant(
      makeReq(`http://admin.saas-test.picity.vn/api/super/tenants/${tenantAId}`, {
        method: "PATCH",
        headers: { "x-user-id": superAdminId },
        body: {
          plan: "CUSTOM",
          planLimits: { maxOpenEvents: 1, maxUsers: 1, maxRegistrationsPerEvent: 1 },
        },
      }),
      { params: Promise.resolve({ id: tenantAId }) }
    );
    expect(changePlanRes.status).toBe(200);

    // Tenant A cannot open a 2nd event
    await expect(
      createAdminEvent(tenantAId, adminAId, {
        name: `Event Over Quota ${suffix}`,
        location: "Hall",
        startsAt: new Date(Date.now() + 86400000).toISOString(),
        endsAt: new Date(Date.now() + 90000000).toISOString(),
        status: "OPEN",
      })
    ).rejects.toMatchObject({ code: "PLAN_EVENT_LIMIT" });

    // Tenant A draft event also blocked when publishing to OPEN
    const draftEv = await createAdminEvent(tenantAId, adminAId, {
      name: `Draft Event ${suffix}`,
      location: "Hall",
      startsAt: new Date(Date.now() + 86400000).toISOString(),
      endsAt: new Date(Date.now() + 90000000).toISOString(),
      status: "DRAFT",
    });
    await expect(
      updateAdminEvent(tenantAId, adminAId, draftEv.id, { status: "OPEN" })
    ).rejects.toMatchObject({ code: "PLAN_EVENT_LIMIT" });

    // Tenant B can still open a 2nd event cleanly (STANDARD maxOpenEvents = 5)
    const evB2 = await createAdminEvent(tenantBId, adminBId, {
      name: `Event B2 ${suffix}`,
      location: "Hall B2",
      startsAt: new Date(Date.now() + 86400000).toISOString(),
      endsAt: new Date(Date.now() + 90000000).toISOString(),
      status: "OPEN",
    });
    expect(evB2.status).toBe("OPEN");

    // Protect last active SUPER_ADMIN check if only 1 active SUPER_ADMIN exists in DB
    const activeSupers = await db
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(
        and(
          eq(schema.users.role, "SUPER_ADMIN"),
          eq(schema.users.isActive, true)
        )
      );
    if (activeSupers.length === 1) {
      await expect(
        assertNotLastActiveSuperAdmin(activeSupers[0].id, { isActive: false })
      ).rejects.toMatchObject({ code: "LAST_SUPER_ADMIN_PROTECTED" });
    }
  });

  it("enforces §17.4/§17.6 subdomain feasibility: uses <APP_BASE_URL>/e/[slug] and 301 redirects when unowned or wildcard not configured", async () => {
    expect(isOwnedRootDomain("checkin-one-beta.vercel.app")).toBe(false);
    expect(isOwnedRootDomain("demo.netlify.app")).toBe(false);
    expect(isOwnedRootDomain("checkin.picity.vn")).toBe(true);
    expect(isOwnedRootDomain("saas-test.picity.vn")).toBe(true);

    // 1. API #33 settings GET/PATCH & env readonly guard
    const resSettingsGet = await superGetSettings(
      makeReq("http://admin.saas-test.picity.vn/api/super/settings", {
        headers: { "x-user-id": superAdminId },
      })
    );
    expect(resSettingsGet.status).toBe(200);

    const resEnvEditAttempt = await superPatchSettings(
      makeReq("http://admin.saas-test.picity.vn/api/super/settings", {
        method: "PATCH",
        headers: { "x-user-id": superAdminId },
        body: { saas: { rootDomain: "hacked.com" } },
      })
    );
    expect(resEnvEditAttempt.status).toBe(422);

    // Disable wildcard DNS/SSL via API #33
    const resWildcardOff = await superPatchSettings(
      makeReq("http://admin.saas-test.picity.vn/api/super/settings", {
        method: "PATCH",
        headers: { "x-user-id": superAdminId },
        body: { saas: { wildcardSubdomainConfigured: false } },
      })
    );
    expect(resWildcardOff.status).toBe(200);
    const patchData = await resWildcardOff.json();
    expect(patchData.settings.saas.wildcardSubdomainConfigured).toBe(false);
    expect(patchData.settings.saas.subdomainActive).toBe(false);

    // Non-SuperAdmin hidden with 404 on /api/super/settings (per repo getSuperAdminContext §10.6/§12.6)
    const resForbidden = await superGetSettings(
      makeReq("http://admin.saas-test.picity.vn/api/super/settings", {
        headers: { "x-user-id": adminAId, "x-tenant-id": tenantAId },
      })
    );
    expect(resForbidden.status).toBe(404);

    process.env.APP_BASE_URL = "https://checkin-one-beta.vercel.app";
    process.env.SAAS_ROOT_DOMAIN = "checkin-one-beta.vercel.app";
    process.env.SAAS_ADMIN_HOSTS = "checkin-one-beta.vercel.app";
    process.env.SAAS_WILDCARD_CONFIGURED = "false";
    invalidateHostCache();
    invalidateEdgeHostCache();

    // Even if wildcardSubdomainConfigured is toggled true, unowned *.vercel.app stays infeasible!
    await updateSystemSettings(superAdminId, {
      saas: { wildcardSubdomainConfigured: true },
    });
    const effVercel = await getEffectiveEventDomainInfo(eventAId, eventASlug);
    expect(effVercel.usesSubdomain).toBe(false);
    expect(effVercel.baseUrl).toBe("https://checkin-one-beta.vercel.app");
    expect(effVercel.landingUrl).toBe(`https://checkin-one-beta.vercel.app/e/${eventASlug}`);
    expect(effVercel.embedUrl).toBe(`https://checkin-one-beta.vercel.app/e/${eventASlug}/embed`);
    expect(effVercel.scriptSrc).toBe("https://checkin-one-beta.vercel.app/embed.js");

    // Sync helper also refuses subdomain on unowned domain
    const syncUrlsVercel = getEffectiveEventUrls(eventASlug);
    expect(syncUrlsVercel.usesSubdomain).toBe(false);
    expect(syncUrlsVercel.landingUrl).toBe(`https://checkin-one-beta.vercel.app/e/${eventASlug}`);

    // QR payload & Embed snippets use APP_BASE_URL path instead of dead subdomain
    const qrPayload = buildQrPayload({
      ticketCode: ticketCodeA,
      signature: "test-sig-hmac",
      domain: effVercel.baseUrl,
    });
    expect(qrPayload.startsWith("https://checkin-one-beta.vercel.app/checkin/verify?")).toBe(true);

    const embedRes = await adminEmbedGet(
      makeReq(`https://checkin-one-beta.vercel.app/api/admin/events/${eventAId}/embed`, {
        headers: { "x-user-id": adminAId, "x-tenant-id": tenantAId },
      }),
      { params: Promise.resolve({ id: eventAId }) }
    );
    expect(embedRes.status).toBe(200);
    const embedJson = await embedRes.json();
    expect(embedJson.usesSubdomain).toBe(false);
    expect(embedJson.embedUrl).toBe(`https://checkin-one-beta.vercel.app/e/${eventASlug}/embed`);
    expect(embedJson.iframeSnippet).toContain(
      `https://checkin-one-beta.vercel.app/e/${eventASlug}/embed`
    );
    expect(embedJson.scriptSnippet).toContain("https://checkin-one-beta.vercel.app/embed.js");

    // Owned domain with wildcard=false -> also falls back to path link
    process.env.SAAS_ROOT_DOMAIN = "saas-test.picity.vn";
    await updateSystemSettings(superAdminId, {
      saas: { wildcardSubdomainConfigured: false },
    });
    invalidateHostCache();
    invalidateEdgeHostCache();

    const effUnreadyOwned = await getEffectiveEventDomainInfo(eventAId, eventASlug);
    expect(effUnreadyOwned.usesSubdomain).toBe(false);
    expect(effUnreadyOwned.landingUrl).toBe(`https://checkin-one-beta.vercel.app/e/${eventASlug}`);

    // Middleware 301 redirect when infeasible subdomain resolves an event, 404 when unknown slug
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const urlStr = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (urlStr.includes("/api/public/resolve-host")) {
        return await publicResolveHostGet(new NextRequest(urlStr, init as any));
      }
      return new Response(null, { status: 404 });
    });

    const redirectReq = makeReq(`https://${eventASlug}.saas-test.picity.vn/?utm_source=sale`, {
      headers: { host: `${eventASlug}.saas-test.picity.vn` },
    });
    const redirectRes = await middleware(redirectReq);
    expect(redirectRes.status).toBe(301);
    expect(redirectRes.headers.get("location")).toBe(
      `https://checkin-one-beta.vercel.app/e/${eventASlug}?utm_source=sale`
    );

    const unknownSubReq = makeReq("https://khong-ton-tai.saas-test.picity.vn/", {
      headers: { host: "khong-ton-tai.saas-test.picity.vn" },
    });
    const unknownSubRes = await middleware(unknownSubReq);
    expect(unknownSubRes.status).toBe(404);
  });
});
