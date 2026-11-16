import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { NextRequest } from "next/server";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { createUserSession, validateUserSession } from "@/lib/auth/sessions";
import { invalidateHostCache } from "@/lib/saas/host";
import { invalidateSystemSettingsCache } from "@/lib/super/system-settings";

import { GET as getOverview } from "@/app/api/super/overview/route";
import { POST as postTenant } from "@/app/api/super/tenants/route";
import { PATCH as patchTenant } from "@/app/api/super/tenants/[id]/route";
import { GET as exportTenantsXlsx } from "@/app/api/super/tenants/export.xlsx/route";
import { GET as getPlans, POST as postPlan } from "@/app/api/super/plans/route";
import { PATCH as patchPlan } from "@/app/api/super/plans/[key]/route";
import { GET as getGlobalUsers } from "@/app/api/super/users/route";
import { GET as getGlobalUserDetail, POST as postGlobalUserAction } from "@/app/api/super/users/[id]/route";
import { GET as getTemplates, POST as postTemplate, PATCH as patchTemplate } from "@/app/api/super/templates/route";
import { PATCH as patchSettings } from "@/app/api/super/settings/route";
import { GET as getOps, POST as postOps } from "@/app/api/super/ops/route";
import { GET as getCompliance, POST as postCompliance } from "@/app/api/super/compliance/route";
import { GET as exportAuditXlsx } from "@/app/api/super/audit-logs/export.xlsx/route";
import * as auditLogsRoute from "@/app/api/super/audit-logs/route";
import { GET as getComms, POST as postComms, PATCH as patchComms } from "@/app/api/super/comms/route";
import { GET as getAdminAnnouncements } from "@/app/api/admin/announcements/route";
import { GET as getBreakGlass, POST as postBreakGlass } from "@/app/api/super/break-glass/route";
import { POST as postBreakGlassLookup } from "@/app/api/super/break-glass/lookup/route";

function makeReq(
  url: string,
  options: { method?: string; body?: any; headers?: Record<string, string> } = {}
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

describe("Super Admin Console 9 Groups & 4 Hard Limits (§10.8)", () => {
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  let superAdminId: string;
  let tenantId: string;
  let tenantSlug: string;
  let tenantAdminId: string;
  let customPlanKey: string;
  let templateKey: string;
  let eventId: string;
  let registrationId: string;
  let ticketCode: string;
  let failedJobId: string;
  let announcementId: string;
  let supportReqId: string;
  let origSystemBranding: any = null;

  const createdTenantIds: string[] = [];
  const createdUserIds: string[] = [];

  const origSaasEnabled = process.env.SAAS_ENABLED;
  const origAdminHosts = process.env.SAAS_ADMIN_HOSTS;
  const origServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const origHeaderBypass = process.env.ALLOW_HEADER_AUTH_BYPASS_FOR_TESTS;

  beforeAll(async () => {
    process.env.SAAS_ENABLED = "true";
    process.env.SAAS_ADMIN_HOSTS = "admin.10-8.picity.vn";
    process.env.ALLOW_HEADER_AUTH_BYPASS_FOR_TESTS = "true";
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    invalidateHostCache();
    invalidateSystemSettingsCache();

    const [ps] = await db
      .select({ systemBranding: schema.platformSettings.systemBranding })
      .from(schema.platformSettings)
      .where(eq(schema.platformSettings.key, "default"))
      .limit(1);
    origSystemBranding = ps?.systemBranding || null;

    const [sa] = await db
      .insert(schema.users)
      .values({
        tenantId: null,
        name: `Super 10-8 ${suffix}`,
        email: `super-108-${suffix}@picity.vn`,
        role: "SUPER_ADMIN",
        isActive: true,
        inviteState: "ACCEPTED",
      })
      .returning();
    superAdminId = sa.id;
    createdUserIds.push(sa.id);

    tenantSlug = `tenant-108-${suffix}`;
    const [tenant] = await db
      .insert(schema.tenants)
      .values({
        name: `Org 10-8 ${suffix}`,
        slug: tenantSlug,
        status: "ACTIVE",
        plan: "STANDARD",
        planKey: "STANDARD",
        contactName: "Nguyen Lien He",
        contactPhone: "0901234567",
        contactEmail: `contact-108-${suffix}@example.vn`,
        createdBy: superAdminId,
      })
      .returning();
    tenantId = tenant.id;
    createdTenantIds.push(tenant.id);

    const [tAdmin] = await db
      .insert(schema.users)
      .values({
        tenantId,
        name: `Tenant Admin 10-8 ${suffix}`,
        email: `tadmin-108-${suffix}@example.vn`,
        role: "ADMIN",
        isActive: true,
        inviteState: "ACCEPTED",
      })
      .returning();
    tenantAdminId = tAdmin.id;
    createdUserIds.push(tAdmin.id);

    const now = new Date();
    const [ev] = await db
      .insert(schema.events)
      .values({
        tenantId,
        name: `Sự kiện 10-8 ${suffix}`,
        slug: `ev-108-${suffix}`,
        status: "OPEN",
        startsAt: now.toISOString(),
        endsAt: new Date(now.getTime() + 4 * 60 * 60 * 1000).toISOString(),
        registrationDeadline: new Date(now.getTime() + 2 * 60 * 60 * 1000).toISOString(),
        location: "TP.HCM",
        createdBy: tenantAdminId,
      })
      .returning();
    eventId = ev.id;

    const [agency] = await db
      .insert(schema.agencies)
      .values({ tenantId, eventId, name: "Sàn Trung Tâm" })
      .returning();
    const [attType] = await db
      .insert(schema.attendeeTypes)
      .values({
        tenantId,
        eventId,
        name: "Khách mời",
        code: `KH108${suffix.slice(-4)}`,
        colorHex: "#0A2969",
      })
      .returning();

    ticketCode = `T108-${Math.floor(100000 + Math.random() * 899999)}`;
    const [reg] = await db
      .insert(schema.registrations)
      .values({
        tenantId,
        eventId,
        agencyId: agency.id,
        attendeeTypeId: attType.id,
        fullName: "Khách Cần Hỗ Trợ",
        phone: "0912345678",
        email: `guest-108-${suffix}@example.vn`,
        status: "CHECKED_IN",
        checkedInAt: now.toISOString(),
        checkedInPartySize: 1,
        ticketCode,
      })
      .returning();
    registrationId = reg.id;

    const [job] = await db
      .insert(schema.jobs)
      .values({
        tenantId,
        type: "SEND_EMAIL",
        status: "FAILED",
        attempts: 3,
        lastError: "SMTP timeout test Bearer secret-token-abc",
      })
      .returning();
    failedJobId = job.id;
  });

  afterAll(async () => {
    process.env.SAAS_ENABLED = origSaasEnabled;
    process.env.SAAS_ADMIN_HOSTS = origAdminHosts;
    process.env.SUPABASE_SERVICE_ROLE_KEY = origServiceRoleKey;
    process.env.ALLOW_HEADER_AUTH_BYPASS_FOR_TESTS = origHeaderBypass;
    invalidateHostCache();

    if (origSystemBranding) {
      await db
        .update(schema.platformSettings)
        .set({ systemBranding: origSystemBranding })
        .where(eq(schema.platformSettings.key, "default"));
    }
    invalidateSystemSettingsCache();

    if (announcementId) {
      await db.delete(schema.tenantAnnouncements).where(eq(schema.tenantAnnouncements.id, announcementId));
    }
    if (supportReqId) {
      await db.delete(schema.supportRequests).where(eq(schema.supportRequests.id, supportReqId));
    }
    if (templateKey) {
      await db.delete(schema.invitationTemplates).where(eq(schema.invitationTemplates.key, templateKey));
    }
    if (customPlanKey) {
      await db.delete(schema.planCatalog).where(eq(schema.planCatalog.key, customPlanKey));
    }
    if (createdTenantIds.length > 0) {
      await db.delete(schema.breakGlassSessions).where(inArray(schema.breakGlassSessions.tenantId, createdTenantIds));
      await db.delete(schema.userSessions).where(inArray(schema.userSessions.tenantId, createdTenantIds));
      await db.delete(schema.jobs).where(inArray(schema.jobs.tenantId, createdTenantIds));
      await db.delete(schema.registrations).where(inArray(schema.registrations.tenantId, createdTenantIds));
      await db.delete(schema.events).where(inArray(schema.events.tenantId, createdTenantIds));
      await db.delete(schema.attendeeTypes).where(inArray(schema.attendeeTypes.tenantId, createdTenantIds));
      await db.delete(schema.agencies).where(inArray(schema.agencies.tenantId, createdTenantIds));
      await db.delete(schema.auditLogs).where(inArray(schema.auditLogs.tenantId, createdTenantIds));
      await db.delete(schema.users).where(inArray(schema.users.tenantId, createdTenantIds));
      await db.delete(schema.tenants).where(inArray(schema.tenants.id, createdTenantIds));
    }
    if (createdUserIds.length > 0) {
      await db.delete(schema.userSessions).where(inArray(schema.userSessions.userId, createdUserIds));
      await db.delete(schema.auditLogs).where(inArray(schema.auditLogs.actorUserId, createdUserIds));
      await db.delete(schema.users).where(inArray(schema.users.id, createdUserIds));
    }
  });

  it("blocks non-SUPER_ADMIN callers with 404 across new §10.8 routes", async () => {
    const resOverview = await getOverview(
      makeReq("http://admin.10-8.picity.vn/api/super/overview", {
        headers: { "x-user-id": tenantAdminId },
      })
    );
    expect(resOverview.status).toBe(404);

    const resBreakGlass = await postBreakGlass(
      makeReq("http://admin.10-8.picity.vn/api/super/break-glass", {
        method: "POST",
        headers: { "x-user-id": tenantAdminId },
        body: { tenantId, reason: "Unauthorized call" },
      })
    );
    expect(resBreakGlass.status).toBe(404);
  });

  it("Group 1 & Group 2: returns 6 platform KPIs + actionable alerts and exports Tenants Excel", async () => {
    const res = await getOverview(
      makeReq("http://admin.10-8.picity.vn/api/super/overview", {
        headers: { "x-user-id": superAdminId },
      })
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.metrics.tenantsTotal).toBeGreaterThanOrEqual(1);
    expect(data.metrics.eventsOpen).toBeGreaterThanOrEqual(1);
    expect(data.metrics.registrationsThisMonth).toBeGreaterThanOrEqual(1);
    expect(data.metrics.checkedInToday).toBeGreaterThanOrEqual(1);
    expect(data.metrics.queueFailed).toBeGreaterThanOrEqual(1);
    expect(data.alerts).toBeDefined();

    const xlsxRes = await exportTenantsXlsx(
      makeReq("http://admin.10-8.picity.vn/api/super/tenants/export.xlsx", {
        headers: { "x-user-id": superAdminId },
      })
    );
    expect(xlsxRes.status).toBe(200);
    expect(xlsxRes.headers.get("content-type")).toContain("spreadsheetml.sheet");
    const buf = await xlsxRes.arrayBuffer();
    expect(buf.byteLength).toBeGreaterThan(200);
  });

  it("Group 3: Plan Catalog CRUD creates custom plan, updates 4 limits, and blocks inactive plan on new tenants", async () => {
    customPlanKey = `BIZ_${suffix.replace(/[^a-zA-Z0-9]/g, "").slice(-6)}`.toUpperCase();
    const createRes = await postPlan(
      makeReq("http://admin.10-8.picity.vn/api/super/plans", {
        method: "POST",
        headers: { "x-user-id": superAdminId },
        body: {
          key: customPlanKey,
          name: "Gói Doanh Nghiệp Test",
          maxOpenEvents: 15,
          maxRegistrationsPerEvent: 4000,
          maxCustomDomainsPerEvent: 3,
          maxUsers: 25,
        },
      })
    );
    expect(createRes.status).toBe(201);

    const listRes = await getPlans(
      makeReq("http://admin.10-8.picity.vn/api/super/plans", {
        headers: { "x-user-id": superAdminId },
      })
    );
    expect(listRes.status).toBe(200);
    const listJson = await listRes.json();
    expect(listJson.plans.some((p: any) => p.key === customPlanKey)).toBe(true);

    // Deactivate plan -> existing tenants untouched, new tenants rejected with 422 PLAN_INACTIVE
    const patchRes = await patchPlan(
      makeReq(`http://admin.10-8.picity.vn/api/super/plans/${customPlanKey}`, {
        method: "PATCH",
        headers: { "x-user-id": superAdminId },
        body: { isActive: false },
      }),
      { params: Promise.resolve({ key: customPlanKey }) }
    );
    expect(patchRes.status).toBe(200);

    const blockedTenantRes = await postTenant(
      makeReq("http://admin.10-8.picity.vn/api/super/tenants", {
        method: "POST",
        headers: { "x-user-id": superAdminId },
        body: {
          name: "Inactive Plan Org",
          slug: `inactive-${suffix}`,
          planKey: customPlanKey,
          contactName: "Test Contact",
          contactPhone: "0901112233",
          contactEmail: `c-inactive-${suffix}@example.vn`,
          adminName: "Admin Inactive",
          adminEmail: `a-inactive-${suffix}@example.vn`,
        },
      })
    );
    expect(blockedTenantRes.status).toBe(422);
    const blockedJson = await blockedTenantRes.json();
    expect(blockedJson.error.code).toBe("PLAN_INACTIVE");
  });

  it("Group 4 + Hard Limits #1 & #3: Global user search, detail, session revocation, no self-lock/last-admin lock, never leaks password", async () => {
    const sess = await createUserSession({
      userId: tenantAdminId,
      tenantId,
      userAgent: "TestAgent",
      ip: "10.0.0.5",
      sessionHours: 12,
    });
    expect((await validateUserSession(sess.id, tenantAdminId)).valid).toBe(true);

    const listRes = await getGlobalUsers(
      makeReq(`http://admin.10-8.picity.vn/api/super/users?search=${encodeURIComponent(tenantAdminId.slice(0, 0) + `tadmin-108-${suffix}`)}`, {
        headers: { "x-user-id": superAdminId },
      })
    );
    expect(listRes.status).toBe(200);
    const listJson = await listRes.json();
    expect(listJson.users.length).toBe(1);
    expect(listJson.users[0].passwordHash).toBeUndefined();

    const detailRes = await getGlobalUserDetail(
      makeReq(`http://admin.10-8.picity.vn/api/super/users/${tenantAdminId}`, {
        headers: { "x-user-id": superAdminId },
      }),
      { params: Promise.resolve({ id: tenantAdminId }) }
    );
    expect(detailRes.status).toBe(200);
    const detailJson = await detailRes.json();
    expect(detailJson.sessions.length).toBeGreaterThanOrEqual(1);
    expect(detailJson.user.passwordHash).toBeUndefined();

    // Revoke all sessions of user
    const revokeRes = await postGlobalUserAction(
      makeReq(`http://admin.10-8.picity.vn/api/super/users/${tenantAdminId}`, {
        method: "POST",
        headers: { "x-user-id": superAdminId },
        body: { action: "revoke-sessions" },
      }),
      { params: Promise.resolve({ id: tenantAdminId }) }
    );
    expect(revokeRes.status).toBe(200);
    expect((await validateUserSession(sess.id, tenantAdminId)).valid).toBe(false);

    // Hard limit: cannot lock last tenant Admin -> 422 LAST_TENANT_ADMIN
    const lockLastTenantAdmin = await postGlobalUserAction(
      makeReq(`http://admin.10-8.picity.vn/api/super/users/${tenantAdminId}`, {
        method: "POST",
        headers: { "x-user-id": superAdminId },
        body: { action: "lock" },
      }),
      { params: Promise.resolve({ id: tenantAdminId }) }
    );
    expect(lockLastTenantAdmin.status).toBe(422);
    expect((await lockLastTenantAdmin.json()).error.code).toBe("LAST_TENANT_ADMIN");

    // Hard limit: cannot self-lock SUPER_ADMIN -> 422 CANNOT_SELF_LOCK
    const selfLockRes = await postGlobalUserAction(
      makeReq(`http://admin.10-8.picity.vn/api/super/users/${superAdminId}`, {
        method: "POST",
        headers: { "x-user-id": superAdminId },
        body: { action: "lock" },
      }),
      { params: Promise.resolve({ id: superAdminId }) }
    );
    expect(selfLockRes.status).toBe(422);
    expect((await selfLockRes.json()).error.code).toBe("CANNOT_SELF_LOCK");
  });

  it("Group 5: System templates CRUD, systemBranding update, and tenant featureFlags update", async () => {
    templateKey = `tpl-108-${suffix}`;
    const createTpl = await postTemplate(
      makeReq("http://admin.10-8.picity.vn/api/super/templates", {
        method: "POST",
        headers: { "x-user-id": superAdminId },
        body: { key: templateKey, name: "Mẫu Gala 10-8", layout: { headerBadge: "VIP" } },
      })
    );
    expect(createTpl.status).toBe(201);
    const tplId = (await createTpl.json()).template.id;

    const patchTpl = await patchTemplate(
      makeReq("http://admin.10-8.picity.vn/api/super/templates", {
        method: "PATCH",
        headers: { "x-user-id": superAdminId },
        body: { id: tplId, isActive: false },
      })
    );
    expect(patchTpl.status).toBe(200);

    const listTpl = await getTemplates(
      makeReq("http://admin.10-8.picity.vn/api/super/templates", {
        headers: { "x-user-id": superAdminId },
      })
    );
    expect(listTpl.status).toBe(200);
    expect((await listTpl.json()).templates.some((t: any) => t.key === templateKey)).toBe(true);

    // Update systemBranding
    const brandRes = await patchSettings(
      makeReq("http://admin.10-8.picity.vn/api/super/settings", {
        method: "PATCH",
        headers: { "x-user-id": superAdminId },
        body: {
          systemBranding: { primaryColor: "#0A2969", secondaryColor: "#00D2D3", fontKey: "inter" },
        },
      })
    );
    expect(brandRes.status).toBe(200);

    // Update tenant feature flags
    const flagRes = await patchTenant(
      makeReq(`http://admin.10-8.picity.vn/api/super/tenants/${tenantId}`, {
        method: "PATCH",
        headers: { "x-user-id": superAdminId },
        body: { featureFlags: { customDomainsEnabled: false, embedFormEnabled: false } },
      }),
      { params: Promise.resolve({ id: tenantId }) }
    );
    expect(flagRes.status).toBe(200);
  });

  it("Group 6: Monitoring & Ops masks secrets/PII in error logs and retries FAILED job", async () => {
    const opsRes = await getOps(
      makeReq("http://admin.10-8.picity.vn/api/super/ops?jobStatus=FAILED", {
        headers: { "x-user-id": superAdminId },
      })
    );
    expect(opsRes.status).toBe(200);
    const opsJson = await opsRes.json();
    const matchedJob = opsJson.jobs.find((j: any) => j.id === failedJobId);
    expect(matchedJob).toBeDefined();
    expect(matchedJob.lastError).toContain("Bearer [REDACTED]");
    expect(matchedJob.lastError).not.toContain("secret-token-abc");

    const retryRes = await postOps(
      makeReq("http://admin.10-8.picity.vn/api/super/ops", {
        method: "POST",
        headers: { "x-user-id": superAdminId },
        body: { action: "retry-job", jobId: failedJobId },
      })
    );
    expect(retryRes.status).toBe(200);
    expect((await retryRes.json()).job.status).toBe("QUEUED");
  });

  it("Group 8: Broadcast announcement appears in Tenant Admin portal & tracks support requests", async () => {
    const annRes = await postComms(
      makeReq("http://admin.10-8.picity.vn/api/super/comms", {
        method: "POST",
        headers: { "x-user-id": superAdminId },
        body: {
          kind: "announcement",
          targetScope: "TENANT",
          targetTenantId: tenantId,
          severity: "WARNING",
          title: "Bảo trì thử nghiệm",
          content: "Thông báo riêng cho tenant 10-8.",
        },
      })
    );
    expect(annRes.status).toBe(201);
    announcementId = (await annRes.json()).announcement.id;

    // Tenant Admin fetches active banner
    const adminBannerRes = await getAdminAnnouncements(
      makeReq("http://localhost:3000/api/admin/announcements", {
        headers: { "x-user-id": tenantAdminId },
      })
    );
    expect(adminBannerRes.status).toBe(200);
    const bannerJson = await adminBannerRes.json();
    expect(bannerJson.announcements.some((a: any) => a.id === announcementId)).toBe(true);

    // Disable banner
    await patchComms(
      makeReq("http://admin.10-8.picity.vn/api/super/comms", {
        method: "PATCH",
        headers: { "x-user-id": superAdminId },
        body: { kind: "announcement", id: announcementId, isActive: false },
      })
    );

    // Support request create & update
    const supRes = await postComms(
      makeReq("http://admin.10-8.picity.vn/api/super/comms", {
        method: "POST",
        headers: { "x-user-id": superAdminId },
        body: {
          kind: "support",
          tenantId,
          subject: "Yêu cầu kiểm tra domain",
          description: "Tenant hỏi cấu hình CNAME.",
        },
      })
    );
    expect(supRes.status).toBe(201);
    supportReqId = (await supRes.json()).supportRequest.id;

    const commsList = await getComms(
      makeReq("http://admin.10-8.picity.vn/api/super/comms", {
        headers: { "x-user-id": superAdminId },
      })
    );
    expect((await commsList.json()).supportRequests.some((s: any) => s.id === supportReqId)).toBe(true);
  });

  it("Group 9 + Hard Limit #4: Break-glass enforces reason, <=30m TTL, audit break_glass=true, single-record lookup only", async () => {
    // Rejects missing reason
    const noReason = await postBreakGlass(
      makeReq("http://admin.10-8.picity.vn/api/super/break-glass", {
        method: "POST",
        headers: { "x-user-id": superAdminId },
        body: { tenantId, reason: "ngan" },
      })
    );
    expect(noReason.status).toBe(422);
    expect((await noReason.json()).error.code).toBe("BREAK_GLASS_REASON_REQUIRED");

    // Rejects >30 minutes duration
    const overTtl = await postBreakGlass(
      makeReq("http://admin.10-8.picity.vn/api/super/break-glass", {
        method: "POST",
        headers: { "x-user-id": superAdminId },
        body: {
          tenantId,
          reason: "Khách báo không nhận được vé qua email sự kiện",
          durationMinutes: 60,
        },
      })
    );
    expect(overTtl.status).toBe(422);
    expect((await overTtl.json()).error.code).toBe("BREAK_GLASS_DURATION_EXCEEDED");

    // Starts valid 15m break-glass session & collects tenant admin + contact emails
    const startRes = await postBreakGlass(
      makeReq("http://admin.10-8.picity.vn/api/super/break-glass", {
        method: "POST",
        headers: { "x-user-id": superAdminId },
        body: {
          tenantId,
          reason: "Kiểm tra lỗi email không gửi vé cho khách tham dự",
          durationMinutes: 15,
        },
      })
    );
    expect(startRes.status).toBe(201);
    const startJson = await startRes.json();
    const sessionId = startJson.session.id;
    expect(startJson.session.notifiedEmails).toContain(`contact-108-${suffix}@example.vn`);
    expect(startJson.session.notifiedEmails).toContain(`tadmin-108-${suffix}@example.vn`);

    // Rejects bulk/empty lookup
    const emptyLookup = await postBreakGlassLookup(
      makeReq("http://admin.10-8.picity.vn/api/super/break-glass/lookup", {
        method: "POST",
        headers: { "x-user-id": superAdminId },
        body: { sessionId },
      })
    );
    expect(emptyLookup.status).toBe(422);
    expect((await emptyLookup.json()).error.code).toBe("EXACT_SINGLE_LOOKUP_REQUIRED");

    // Allows exact single ticketCode lookup & records break_glass: true audit
    const singleLookup = await postBreakGlassLookup(
      makeReq("http://admin.10-8.picity.vn/api/super/break-glass/lookup", {
        method: "POST",
        headers: { "x-user-id": superAdminId },
        body: { sessionId, ticketCode },
      })
    );
    expect(singleLookup.status).toBe(200);
    const regJson = await singleLookup.json();
    expect(regJson.registration.id).toBe(registrationId);

    const audits = await db
      .select()
      .from(schema.auditLogs)
      .where(
        and(
          eq(schema.auditLogs.tenantId, tenantId),
          eq(schema.auditLogs.action, "break_glass.lookup_registration")
        )
      );
    expect(audits.length).toBeGreaterThanOrEqual(1);
    expect((audits[0].detail as any).break_glass).toBe(true);

    // End session early -> subsequent lookup rejected 403 BREAK_GLASS_EXPIRED
    await postBreakGlass(
      makeReq("http://admin.10-8.picity.vn/api/super/break-glass", {
        method: "POST",
        headers: { "x-user-id": superAdminId },
        body: { action: "end", sessionId },
      })
    );

    const afterEndLookup = await postBreakGlassLookup(
      makeReq("http://admin.10-8.picity.vn/api/super/break-glass/lookup", {
        method: "POST",
        headers: { "x-user-id": superAdminId },
        body: { sessionId, ticketCode },
      })
    );
    expect(afterEndLookup.status).toBe(403);
    expect((await afterEndLookup.json()).error.code).toBe("BREAK_GLASS_EXPIRED");

    const listBg = await getBreakGlass(
      makeReq("http://admin.10-8.picity.vn/api/super/break-glass", {
        headers: { "x-user-id": superAdminId },
      })
    );
    expect(listBg.status).toBe(200);
  });

  it("Group 7 + Hard Limit #2: Compliance view, immutable audit logs (no DELETE/PATCH), Audit Excel & 2-step PDPL erasure", async () => {
    // Hard limit #2: audit logs API has no DELETE or PATCH handlers
    expect((auditLogsRoute as any).DELETE).toBeUndefined();
    expect((auditLogsRoute as any).PATCH).toBeUndefined();

    const compRes = await getCompliance(
      makeReq("http://admin.10-8.picity.vn/api/super/compliance", {
        headers: { "x-user-id": superAdminId },
      })
    );
    expect(compRes.status).toBe(200);
    const compJson = await compRes.json();
    expect(compJson.backupStatus.auditLogImmutable).toBe(true);

    const auditXlsxRes = await exportAuditXlsx(
      makeReq("http://admin.10-8.picity.vn/api/super/audit-logs/export.xlsx", {
        headers: { "x-user-id": superAdminId },
      })
    );
    expect(auditXlsxRes.status).toBe(200);
    expect((await auditXlsxRes.arrayBuffer()).byteLength).toBeGreaterThan(200);

    // Must suspend tenant before PDPL erasure
    const eraseActive = await postCompliance(
      makeReq("http://admin.10-8.picity.vn/api/super/compliance", {
        method: "POST",
        headers: { "x-user-id": superAdminId },
        body: {
          action: "erase-tenant-data",
          tenantId,
          confirmSlug: tenantSlug,
          reason: "PDPL erasure test",
        },
      })
    );
    expect(eraseActive.status).toBe(422);
    expect((await eraseActive.json()).error.code).toBe("TENANT_MUST_BE_SUSPENDED");

    // Suspend tenant
    await patchTenant(
      makeReq(`http://admin.10-8.picity.vn/api/super/tenants/${tenantId}`, {
        method: "PATCH",
        headers: { "x-user-id": superAdminId },
        body: { status: "SUSPENDED", suspendedReason: "PDPL contract termination" },
      }),
      { params: Promise.resolve({ id: tenantId }) }
    );

    // Wrong slug confirmation -> 422 CONFIRM_SLUG_MISMATCH
    const wrongSlug = await postCompliance(
      makeReq("http://admin.10-8.picity.vn/api/super/compliance", {
        method: "POST",
        headers: { "x-user-id": superAdminId },
        body: {
          action: "erase-tenant-data",
          tenantId,
          confirmSlug: "wrong-slug",
          reason: "PDPL erasure test",
        },
      })
    );
    expect(wrongSlug.status).toBe(422);
    expect((await wrongSlug.json()).error.code).toBe("CONFIRM_SLUG_MISMATCH");

    // Matching slug -> deletes registrations while keeping audit_logs immutable
    const eraseOk = await postCompliance(
      makeReq("http://admin.10-8.picity.vn/api/super/compliance", {
        method: "POST",
        headers: { "x-user-id": superAdminId },
        body: {
          action: "erase-tenant-data",
          tenantId,
          confirmSlug: tenantSlug,
          reason: "PDPL Law 91/2025 contract termination",
        },
      })
    );
    expect(eraseOk.status).toBe(200);
    expect((await eraseOk.json()).stats.registrationsDeleted).toBeGreaterThanOrEqual(1);

    const remainingAudits = await db
      .select()
      .from(schema.auditLogs)
      .where(eq(schema.auditLogs.tenantId, tenantId));
    expect(remainingAudits.some((a) => a.action === "tenant.pdpl.data_erased")).toBe(true);
  });
});
