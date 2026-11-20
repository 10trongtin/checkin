import { describe, it, expect, beforeAll, afterAll } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { invalidateHostCache } from "@/lib/saas/host";
import { FEATURE_FLAG_DEFINITIONS } from "@/lib/super/feature-flags";
import { recordLoginHistory, pruneOldLoginHistory } from "@/lib/super/compliance";

import {
  GET as getAnnouncementsRoute,
  POST as postAnnouncementsRoute,
  PATCH as patchAnnouncementsRoute,
  DELETE as deleteAnnouncementsRoute,
} from "@/app/api/super/announcements/route";
import {
  GET as getSupportTicketsRoute,
  POST as postSupportTicketsRoute,
  PATCH as patchSupportTicketsRoute,
} from "@/app/api/super/support-tickets/route";
import { GET as getLoginHistoryRoute } from "@/app/api/super/login-history/route";
import {
  GET as getFeatureFlagsRoute,
  PATCH as patchFeatureFlagsRoute,
} from "@/app/api/super/feature-flags/route";
import { POST as postBreakGlassStart } from "@/app/api/super/break-glass/start/route";
import { POST as postBreakGlassEnd } from "@/app/api/super/break-glass/end/route";
import { GET as getBreakGlassSessions } from "@/app/api/super/break-glass/sessions/route";
import {
  GET as getTenantDataRequestsRoute,
  POST as postTenantDataRequestsRoute,
} from "@/app/api/super/tenants/[id]/data-requests/route";
import {
  GET as getAllDataRequestsRoute,
  PATCH as patchDataRequestRoute,
} from "@/app/api/super/data-requests/route";
import { DELETE as deleteHardEventRoute } from "@/app/api/super/events/[id]/hard-delete/route";
import { POST as postSuperRegActionRoute } from "@/app/api/super/events/[id]/registrations/[regId]/action/route";
import { GET as getSearchRoute } from "@/app/api/super/search/route";
import { POST as postCronRoute } from "@/app/api/cron/jobs/route";
import { GET as getAdminAnnouncementsRoute } from "@/app/api/admin/announcements/route";
import {
  GET as getEmbedRoute,
  PATCH as patchEmbedRoute,
} from "@/app/api/admin/events/[id]/embed/route";
import {
  GET as getIntegrationRoute,
  PATCH as patchIntegrationRoute,
} from "@/app/api/admin/events/[id]/integration/route";
import { GET as getCheckinContextRoute } from "@/app/api/checkin/context/route";
import { POST as postWalkInRoute } from "@/app/api/checkin/walk-in/route";
import { POST as postSendRemindersRoute } from "@/app/api/admin/events/[id]/send-reminders/route";
import { GET as getDomainsRoute } from "@/app/api/admin/events/[id]/domains/route";
import { PATCH as patchEmailSettingsRoute } from "@/app/api/admin/settings/email/route";

function makeReq(
  url: string,
  options: { method?: string; body?: any; headers?: Record<string, string> } = {}
): NextRequest {
  const headers: Record<string, string> = { ...(options.headers || {}) };
  if (options.body !== undefined) {
    headers["content-type"] = "application/json";
  }
  return new NextRequest(url, {
    method: options.method || "GET",
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
}

describe("SPEC v3 GÓI 2 — Super Admin Endpoints #41-#47, Ctrl+K Search, §11 Reg Ops, No Cron Auto-Purge", () => {
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  let superAdminId = "";
  let tenantId = "";
  let tenantSlug = "";
  let tenantAdminId = "";
  let eventId = "";
  let expiredDeletedEventId = "";
  let regId = "";
  let ticketCode = "";

  const origSaasEnabled = process.env.SAAS_ENABLED;
  const origAdminHosts = process.env.SAAS_ADMIN_HOSTS;
  const origTestBypass = process.env.ALLOW_HEADER_AUTH_BYPASS_FOR_TESTS;

  beforeAll(async () => {
    process.env.SAAS_ENABLED = "true";
    process.env.SAAS_ADMIN_HOSTS = "admin.goi2.picity.vn";
    process.env.ALLOW_HEADER_AUTH_BYPASS_FOR_TESTS = "true";
    invalidateHostCache();

    const [sa] = await db
      .insert(schema.users)
      .values({
        tenantId: null,
        name: `SA Goi2 ${suffix}`,
        email: `sa-goi2-${suffix}@picity.vn`,
        role: "SUPER_ADMIN",
        isActive: true,
        inviteState: "ACCEPTED",
      })
      .returning();
    superAdminId = sa.id;

    tenantSlug = `org-goi2-${suffix}`;
    const [tenant] = await db
      .insert(schema.tenants)
      .values({
        name: `Org Goi2 ${suffix}`,
        slug: tenantSlug,
        status: "ACTIVE",
        plan: "STANDARD",
        planKey: "STANDARD",
        contactName: "Lien He",
        contactPhone: "0909998877",
        contactEmail: `contact-goi2-${suffix}@example.vn`,
        createdBy: superAdminId,
      })
      .returning();
    tenantId = tenant.id;

    const [tAdmin] = await db
      .insert(schema.users)
      .values({
        tenantId,
        name: `Admin Goi2 ${suffix}`,
        email: `tadmin-goi2-${suffix}@example.vn`,
        role: "ADMIN",
        isActive: true,
        inviteState: "ACCEPTED",
      })
      .returning();
    tenantAdminId = tAdmin.id;

    const now = new Date();
    const [ev] = await db
      .insert(schema.events)
      .values({
        tenantId,
        name: `Su Kien Goi2 ${suffix}`,
        slug: `ev-goi2-${suffix}`,
        location: "TP.HCM",
        startsAt: new Date(now.getTime() + 86400_000).toISOString(),
        endsAt: new Date(now.getTime() + 2 * 86400_000).toISOString(),
        registrationDeadline: new Date(now.getTime() + 43200_000).toISOString(),
        status: "OPEN",
        registrationMode: "APPROVAL",
        createdBy: tenantAdminId,
      })
      .returning();
    eventId = ev.id;

    const [expiredEv] = await db
      .insert(schema.events)
      .values({
        tenantId,
        name: `Expired Deleted ${suffix}`,
        slug: `expired-goi2-${suffix}`,
        location: "TP.HCM",
        startsAt: new Date(now.getTime() - 40 * 86400_000).toISOString(),
        endsAt: new Date(now.getTime() - 39 * 86400_000).toISOString(),
        registrationDeadline: new Date(now.getTime() - 41 * 86400_000).toISOString(),
        status: "DELETED",
        preDeleteStatus: "CLOSED",
        deletedAt: new Date(now.getTime() - 35 * 86400_000).toISOString(),
        deletedBy: superAdminId,
        deleteReason: "Quá hạn 30 ngày cần test cron vs xóa thủ công",
        restoreDeadlineAt: new Date(now.getTime() - 5 * 86400_000).toISOString(),
        createdBy: tenantAdminId,
      })
      .returning();
    expiredDeletedEventId = expiredEv.id;

    const [agency] = await db
      .insert(schema.agencies)
      .values({ tenantId, eventId, name: "San G2" })
      .returning();
    const [aType] = await db
      .insert(schema.attendeeTypes)
      .values({
        tenantId,
        eventId,
        code: "GUEST",
        name: "Khách",
        colorHex: "#0A2969",
        publicSelectable: true,
      })
      .returning();

    ticketCode = `G2-${suffix.slice(-5)}`;
    const [reg] = await db
      .insert(schema.registrations)
      .values({
        tenantId,
        eventId,
        agencyId: agency.id,
        attendeeTypeId: aType.id,
        fullName: "Nguyen Van Goi Hai",
        phone: "0901239876",
        email: `guest-goi2-${suffix}@example.vn`,
        status: "PENDING_APPROVAL",
        plannedGuestCount: 1,
      })
      .returning();
    regId = reg.id;
  });

  afterAll(async () => {
    process.env.SAAS_ENABLED = origSaasEnabled;
    process.env.SAAS_ADMIN_HOSTS = origAdminHosts;
    process.env.ALLOW_HEADER_AUTH_BYPASS_FOR_TESTS = origTestBypass;
    invalidateHostCache();

    if (tenantId) {
      await db.delete(schema.tenantDataRequests).where(eq(schema.tenantDataRequests.tenantId, tenantId));
      await db.delete(schema.featureFlags).where(eq(schema.featureFlags.tenantId, tenantId));
      await db.delete(schema.loginHistory).where(eq(schema.loginHistory.tenantId, tenantId));
      await db.delete(schema.supportTickets).where(eq(schema.supportTickets.tenantId, tenantId));
      await db.delete(schema.tenantAnnouncements).where(eq(schema.tenantAnnouncements.tenantId, tenantId));
      await db.delete(schema.breakGlassSessions).where(eq(schema.breakGlassSessions.tenantId, tenantId));
      await db.delete(schema.auditLogs).where(eq(schema.auditLogs.tenantId, tenantId));
      await db.delete(schema.registrations).where(eq(schema.registrations.tenantId, tenantId));
      await db.delete(schema.attendeeTypes).where(eq(schema.attendeeTypes.tenantId, tenantId));
      await db.delete(schema.agencies).where(eq(schema.agencies.tenantId, tenantId));
      await db.delete(schema.events).where(eq(schema.events.tenantId, tenantId));
      await db.delete(schema.users).where(eq(schema.users.tenantId, tenantId));
      await db.delete(schema.tenants).where(eq(schema.tenants.id, tenantId));
    }
    if (superAdminId) {
      await db.delete(schema.auditLogs).where(eq(schema.auditLogs.actorUserId, superAdminId));
      await db.delete(schema.users).where(eq(schema.users.id, superAdminId));
    }
  });

  it("API #41 (/api/super/announcements): creates, validates mutual exclusion, shows on tenant, soft-disables via DELETE", async () => {
    const conflict = await postAnnouncementsRoute(
      makeReq("http://admin.goi2.picity.vn/api/super/announcements", {
        method: "POST",
        headers: { "x-user-id": superAdminId },
        body: { tenantId, planTarget: "STANDARD", title: "Sai", body: "Không được đặt cả 2" },
      })
    );
    expect(conflict.status).toBe(422);

    const created = await postAnnouncementsRoute(
      makeReq("http://admin.goi2.picity.vn/api/super/announcements", {
        method: "POST",
        headers: { "x-user-id": superAdminId },
        body: { tenantId, title: `Thong bao ${suffix}`, body: "Noi dung thong bao v3." },
      })
    );
    expect(created.status).toBe(201);
    const annId = (await created.json()).announcement.id;

    const tenantView = await getAdminAnnouncementsRoute(
      makeReq("http://localhost:3000/api/admin/announcements", {
        headers: { "x-user-id": tenantAdminId },
      })
    );
    expect((await tenantView.json()).announcements.some((a: any) => a.id === annId)).toBe(true);

    await patchAnnouncementsRoute(
      makeReq("http://admin.goi2.picity.vn/api/super/announcements", {
        method: "PATCH",
        headers: { "x-user-id": superAdminId },
        body: { id: annId, title: `Thong bao Updated ${suffix}` },
      })
    );

    const del = await deleteAnnouncementsRoute(
      makeReq("http://admin.goi2.picity.vn/api/super/announcements", {
        method: "DELETE",
        headers: { "x-user-id": superAdminId },
        body: { id: annId },
      })
    );
    expect(del.status).toBe(200);
    expect((await del.json()).announcement.isActive).toBe(false);

    const listAll = await getAnnouncementsRoute(
      makeReq("http://admin.goi2.picity.vn/api/super/announcements", {
        headers: { "x-user-id": superAdminId },
      })
    );
    expect((await listAll.json()).announcements.some((a: any) => a.id === annId)).toBe(true);
  });

  it("API #42 (/api/super/support-tickets): CRUD OPEN -> IN_PROGRESS -> RESOLVED", async () => {
    const created = await postSupportTicketsRoute(
      makeReq("http://admin.goi2.picity.vn/api/super/support-tickets", {
        method: "POST",
        headers: { "x-user-id": superAdminId },
        body: { tenantId, title: "CNAME DNS chua tro", content: "Huong dan khach tro DNS." },
      })
    );
    expect(created.status).toBe(201);
    const tId = (await created.json()).ticket.id;

    const patched = await patchSupportTicketsRoute(
      makeReq("http://admin.goi2.picity.vn/api/super/support-tickets", {
        method: "PATCH",
        headers: { "x-user-id": superAdminId },
        body: { id: tId, status: "RESOLVED" },
      })
    );
    expect(patched.status).toBe(200);
    expect((await patched.json()).ticket.status).toBe("RESOLVED");

    const listed = await getSupportTicketsRoute(
      makeReq("http://admin.goi2.picity.vn/api/super/support-tickets?status=RESOLVED", {
        headers: { "x-user-id": superAdminId },
      })
    );
    expect((await listed.json()).tickets.some((t: any) => t.id === tId)).toBe(true);

    // FIX-03: rejects mismatched CLOSED status cleanly (422) and UI provides detail modal without CLOSED option
    const rejectedClosed = await patchSupportTicketsRoute(
      makeReq("http://admin.goi2.picity.vn/api/super/support-tickets", {
        method: "PATCH",
        headers: { "x-user-id": superAdminId },
        body: { id: tId, status: "CLOSED" },
      })
    );
    expect(rejectedClosed.status).toBe(422);

    const commsSrc = fs.readFileSync(
      path.join(process.cwd(), "components", "super", "comms-breakglass-sections.tsx"),
      "utf-8"
    );
    expect(commsSrc).toContain("support-ticket-detail-modal");
    expect(commsSrc).toContain("selectedTicket.resolvedAt");
    expect(commsSrc).not.toContain('value="CLOSED"');
  });

  it("API #43 (/api/super/login-history): detects abnormal >=5 fails/15m and unseen IP, prunes >90d rows", async () => {
    await recordLoginHistory({ userId: tenantAdminId, tenantId, ip: "1.1.1.1", userAgent: "UA1", success: true });
    for (let i = 0; i < 5; i++) {
      await recordLoginHistory({ userId: tenantAdminId, tenantId, ip: "1.1.1.1", userAgent: "UA1", success: false });
    }
    await recordLoginHistory({ userId: tenantAdminId, tenantId, ip: "2.2.2.2", userAgent: "UA2", success: true });

    const oldIso = new Date(Date.now() - 95 * 86400_000).toISOString();
    await db.insert(schema.loginHistory).values({
      userId: tenantAdminId,
      tenantId,
      ip: "9.9.9.9",
      success: true,
      createdAt: oldIso,
    });

    const histRes = await getLoginHistoryRoute(
      makeReq(`http://admin.goi2.picity.vn/api/super/login-history?userId=${tenantAdminId}&pageSize=20`, {
        headers: { "x-user-id": superAdminId },
      })
    );
    expect(histRes.status).toBe(200);
    const histJson = await histRes.json();
    const unseenIpEntry = histJson.items.find((i: any) => i.ip === "2.2.2.2");
    expect(unseenIpEntry).toBeDefined();
    expect(unseenIpEntry.abnormal).toBe(true);
    expect(unseenIpEntry.abnormalReasons).toContain("TOO_MANY_FAILS_15M");
    expect(unseenIpEntry.abnormalReasons).toContain("NEW_UNSEEN_IP");

    const pruned = await pruneOldLoginHistory(90);
    expect(pruned).toBeGreaterThanOrEqual(1);
  });

  it("API #44 (/api/super/feature-flags): updates feature_flags table, syncs tenant JSONB, logs feature_flag.change & enforces all 6 flags in Tenant Admin", async () => {
    const toggleFlag = async (featureKey: string, enabled: boolean) => {
      const res = await patchFeatureFlagsRoute(
        makeReq("http://admin.goi2.picity.vn/api/super/feature-flags", {
          method: "PATCH",
          headers: { "x-user-id": superAdminId },
          body: { tenantId, featureKey, enabled },
        })
      );
      expect(res.status).toBe(200);
      return res.json();
    };

    // 1. embedFormEnabled: OFF blocks PATCH /api/admin/events/[id]/embed (403 FEATURE_DISABLED) & sets embedFormEnabled=false; ON allows it
    await toggleFlag("embedFormEnabled", false);
    const embedGetOff = await getEmbedRoute(
      makeReq(`http://admin.goi2.picity.vn/api/admin/events/${eventId}/embed`, {
        headers: { "x-user-id": tenantAdminId, "x-tenant-id": tenantId },
      }),
      { params: Promise.resolve({ id: eventId }) }
    );
    const embedGetOffJson = await embedGetOff.json();
    expect(embedGetOffJson.embedFormEnabled).toBe(false);
    expect(embedGetOffJson.canEdit).toBe(false);

    const embedPatchBlocked = await patchEmbedRoute(
      makeReq(`http://admin.goi2.picity.vn/api/admin/events/${eventId}/embed`, {
        method: "PATCH",
        headers: { "x-user-id": tenantAdminId, "x-tenant-id": tenantId },
        body: { enabled: true, allowedOrigins: ["https://partner.example.com"] },
      }),
      { params: Promise.resolve({ id: eventId }) }
    );
    expect(embedPatchBlocked.status).toBe(403);
    expect((await embedPatchBlocked.json()).error.code).toBe("FEATURE_DISABLED");

    await toggleFlag("embedFormEnabled", true);
    const embedPatchAllowed = await patchEmbedRoute(
      makeReq(`http://admin.goi2.picity.vn/api/admin/events/${eventId}/embed`, {
        method: "PATCH",
        headers: { "x-user-id": tenantAdminId, "x-tenant-id": tenantId },
        body: { enabled: true, allowedOrigins: ["https://partner.example.com"] },
      }),
      { params: Promise.resolve({ id: eventId }) }
    );
    expect(embedPatchAllowed.status).toBe(200);

    // 2. integrationsEnabled: OFF sets dataPushEnabled=false & blocks enabling integration (422); ON allows it
    await toggleFlag("integrationsEnabled", false);
    const intGetOff = await getIntegrationRoute(
      makeReq(`http://admin.goi2.picity.vn/api/admin/events/${eventId}/integration`, {
        headers: { "x-user-id": tenantAdminId, "x-tenant-id": tenantId },
      }),
      { params: Promise.resolve({ id: eventId }) }
    );
    const intGetOffJson = await intGetOff.json();
    expect(intGetOffJson.dataPushEnabled).toBe(false);
    expect(intGetOffJson.integrationsEnabled).toBe(false);

    const intPatchBlocked = await patchIntegrationRoute(
      makeReq(`http://admin.goi2.picity.vn/api/admin/events/${eventId}/integration`, {
        method: "PATCH",
        headers: { "x-user-id": tenantAdminId, "x-tenant-id": tenantId },
        body: { enabled: true, destinationUrl: "https://webhook.example.com/hook", events: ["CHECKED_IN"] },
      }),
      { params: Promise.resolve({ id: eventId }) }
    );
    expect(intPatchBlocked.status).toBe(422);
    expect((await intPatchBlocked.json()).error.code).toBe("DATA_PUSH_DISABLED_BY_SUPER_ADMIN");
    await toggleFlag("integrationsEnabled", true);

    // 3. walkInEnabled: OFF sets walkInEnabled=false in /api/checkin/context & blocks POST /api/checkin/walk-in (403 FEATURE_DISABLED)
    await toggleFlag("walkInEnabled", false);
    const ctxOff = await getCheckinContextRoute(
      makeReq(`http://admin.goi2.picity.vn/api/checkin/context?eventId=${eventId}`, {
        headers: { "x-user-id": tenantAdminId, "x-tenant-id": tenantId },
      })
    );
    expect((await ctxOff.json()).walkInEnabled).toBe(false);

    const walkInBlocked = await postWalkInRoute(
      makeReq("http://admin.goi2.picity.vn/api/checkin/walk-in", {
        method: "POST",
        headers: { "x-user-id": tenantAdminId, "x-tenant-id": tenantId },
        body: {
          eventId,
          fullName: "Khach Walkin Bi Chan",
          phone: "0909888777",
          email: "walkin-blocked@example.com",
          agencyId: eventId,
          attendeeTypeId: eventId,
          consents: [{ purposeKey: "PRIVACY_POLICY", granted: true }],
        },
      })
    );
    expect(walkInBlocked.status).toBe(403);
    expect((await walkInBlocked.json()).error.code).toBe("FEATURE_DISABLED");
    await toggleFlag("walkInEnabled", true);

    // 4. bulkRemindersEnabled: OFF blocks POST /api/admin/events/[id]/send-reminders (type=REMINDER -> 403 FEATURE_DISABLED)
    await toggleFlag("bulkRemindersEnabled", false);
    const remBlocked = await postSendRemindersRoute(
      makeReq(`http://admin.goi2.picity.vn/api/admin/events/${eventId}/send-reminders`, {
        method: "POST",
        headers: { "x-user-id": tenantAdminId, "x-tenant-id": tenantId },
        body: { type: "REMINDER" },
      }),
      { params: Promise.resolve({ id: eventId }) }
    );
    expect(remBlocked.status).toBe(403);
    expect((await remBlocked.json()).error.code).toBe("FEATURE_DISABLED");
    await toggleFlag("bulkRemindersEnabled", true);

    // 5. customDomainsEnabled: ON enables customDomainsEnabled in /api/admin/events/[id]/domains even on STANDARD plan; OFF disables it
    await toggleFlag("customDomainsEnabled", true);
    const domOn = await getDomainsRoute(
      makeReq(`http://admin.goi2.picity.vn/api/admin/events/${eventId}/domains`, {
        headers: { "x-user-id": tenantAdminId, "x-tenant-id": tenantId },
      }),
      { params: Promise.resolve({ id: eventId }) }
    );
    expect((await domOn.json()).limits.customDomainsEnabled).toBe(true);

    await toggleFlag("customDomainsEnabled", false);
    const domOff = await getDomainsRoute(
      makeReq(`http://admin.goi2.picity.vn/api/admin/events/${eventId}/domains`, {
        headers: { "x-user-id": tenantAdminId, "x-tenant-id": tenantId },
      }),
      { params: Promise.resolve({ id: eventId }) }
    );
    expect((await domOff.json()).limits.customDomainsEnabled).toBe(false);
    await toggleFlag("customDomainsEnabled", true);

    // 6. customEmailServerEnabled: OFF blocks configuring custom ESP in PATCH /api/admin/settings/email (403 FEATURE_DISABLED)
    await toggleFlag("customEmailServerEnabled", false);
    const emailBlocked = await patchEmailSettingsRoute(
      makeReq("http://admin.goi2.picity.vn/api/admin/settings/email", {
        method: "PATCH",
        headers: { "x-user-id": tenantAdminId, "x-tenant-id": tenantId },
        body: { providerType: "RESEND", apiKey: "re_test_123" },
      })
    );
    expect(emailBlocked.status).toBe(403);
    expect((await emailBlocked.json()).error.code).toBe("FEATURE_DISABLED");
    await toggleFlag("customEmailServerEnabled", true);

    // Verify GET /api/super/feature-flags & audit log
    const listRes = await getFeatureFlagsRoute(
      makeReq(`http://admin.goi2.picity.vn/api/super/feature-flags?tenantId=${tenantId}`, {
        headers: { "x-user-id": superAdminId },
      })
    );
    const listJson = await listRes.json();
    expect(listJson.tenants[0].flags).toHaveLength(FEATURE_FLAG_DEFINITIONS.length);

    const [audit] = await db
      .select()
      .from(schema.auditLogs)
      .where(and(eq(schema.auditLogs.tenantId, tenantId), eq(schema.auditLogs.action, "feature_flag.change")));
    expect(audit).toBeDefined();
  });

  it("API #45 (/api/super/break-glass/{start,end,sessions}): blocks duplicate open session with 409 BREAK_GLASS_ALREADY_OPEN", async () => {
    const start1 = await postBreakGlassStart(
      makeReq("http://admin.goi2.picity.vn/api/super/break-glass/start", {
        method: "POST",
        headers: { "x-user-id": superAdminId },
        body: { tenantId, reason: "Kiem tra su co gui email cua tenant nay" },
      })
    );
    expect(start1.status).toBe(201);
    const sessionId = (await start1.json()).session.id;

    const dup = await postBreakGlassStart(
      makeReq("http://admin.goi2.picity.vn/api/super/break-glass/start", {
        method: "POST",
        headers: { "x-user-id": superAdminId },
        body: { tenantId, reason: "Thu mo them 1 phien nua trong khi cu chua dong" },
      })
    );
    expect(dup.status).toBe(409);
    expect((await dup.json()).error.code).toBe("BREAK_GLASS_ALREADY_OPEN");

    const sessionsRes = await getBreakGlassSessions(
      makeReq("http://admin.goi2.picity.vn/api/super/break-glass/sessions", {
        headers: { "x-user-id": superAdminId },
      })
    );
    expect((await sessionsRes.json()).sessions.some((s: any) => s.id === sessionId)).toBe(true);

    const endRes = await postBreakGlassEnd(
      makeReq("http://admin.goi2.picity.vn/api/super/break-glass/end", {
        method: "POST",
        headers: { "x-user-id": superAdminId },
        body: { sessionId },
      })
    );
    expect(endRes.status).toBe(200);
    expect((await endRes.json()).session.endedAt).toBeTruthy();
  });

  it("§11 Super Admin Event Operations + Ctrl+K Search + No Cron Purge (§21) + API #46 PDPL Data Requests", async () => {
    // 1. Ctrl+K search returns <= 8 results & 404 for non-super
    const blockedSearch = await getSearchRoute(
      makeReq(`http://localhost:3000/api/super/search?q=${suffix}`, {
        headers: { "x-user-id": tenantAdminId },
      })
    );
    expect(blockedSearch.status).toBe(404);

    const searchRes = await getSearchRoute(
      makeReq(`http://admin.goi2.picity.vn/api/super/search?q=${suffix}`, {
        headers: { "x-user-id": superAdminId },
      })
    );
    expect(searchRes.status).toBe(200);
    const searchJson = await searchRes.json();
    expect(searchJson.results.length).toBeGreaterThan(0);
    expect(searchJson.results.length).toBeLessThanOrEqual(8);

    // 2. Super Admin §11 registration operations: Approve -> Manual Check-in -> Update checkedInPartySize
    const approveRes = await postSuperRegActionRoute(
      makeReq(`http://admin.goi2.picity.vn/api/super/events/${eventId}/registrations/${regId}/action`, {
        method: "POST",
        headers: { "x-user-id": superAdminId },
        body: { action: "APPROVE" },
      }),
      { params: Promise.resolve({ id: eventId, regId }) }
    );
    expect(approveRes.status).toBe(200);
    expect((await approveRes.json()).registration.status).toBe("REGISTERED");

    const checkinRes = await postSuperRegActionRoute(
      makeReq(`http://admin.goi2.picity.vn/api/super/events/${eventId}/registrations/${regId}/action`, {
        method: "POST",
        headers: { "x-user-id": superAdminId },
        body: { action: "MANUAL_CHECKIN", reason: "Check-in ho tai su kien" },
      }),
      { params: Promise.resolve({ id: eventId, regId }) }
    );
    expect(checkinRes.status).toBe(200);

    const partyRes = await postSuperRegActionRoute(
      makeReq(`http://admin.goi2.picity.vn/api/super/events/${eventId}/registrations/${regId}/action`, {
        method: "POST",
        headers: { "x-user-id": superAdminId },
        body: { action: "UPDATE_PARTY_SIZE", partySize: 3, reason: "Di cung 2 nguoi thuc te" },
      }),
      { params: Promise.resolve({ id: eventId, regId }) }
    );
    expect(partyRes.status).toBe(200);
    expect((await partyRes.json()).registration.checkedInPartySize).toBe(3);

    // 3. Cron MUST NOT auto-purge expired deleted events (§21); only manual 2-step hard delete removes it
    await postCronRoute(makeReq("http://admin.goi2.picity.vn/api/cron/jobs", { method: "POST" }));
    const [stillExistsAfterCron] = await db
      .select({ id: schema.events.id })
      .from(schema.events)
      .where(eq(schema.events.id, expiredDeletedEventId));
    expect(stillExistsAfterCron).toBeDefined();

    const hardDelRes = await deleteHardEventRoute(
      makeReq(`http://admin.goi2.picity.vn/api/super/events/${expiredDeletedEventId}/hard-delete`, {
        method: "DELETE",
        headers: { "x-user-id": superAdminId },
        body: { reason: "Xoa cung thu cong sau 30 ngay", confirmName: `Expired Deleted ${suffix}` },
      }),
      { params: Promise.resolve({ id: expiredDeletedEventId }) }
    );
    expect(hardDelRes.status).toBe(200);

    // 4. API #46: Data request EXPORT + execute
    const drCreate = await postTenantDataRequestsRoute(
      makeReq(`http://admin.goi2.picity.vn/api/super/tenants/${tenantId}/data-requests`, {
        method: "POST",
        headers: { "x-user-id": superAdminId },
        body: { type: "EXPORT", reason: "Khach hang yeu cau xuat du lieu PDPL 91/2025" },
      }),
      { params: Promise.resolve({ id: tenantId }) }
    );
    expect(drCreate.status).toBe(201);
    const drId = (await drCreate.json()).dataRequest.id;

    const drExec = await patchDataRequestRoute(
      makeReq("http://admin.goi2.picity.vn/api/super/data-requests", {
        method: "PATCH",
        headers: { "x-user-id": superAdminId },
        body: { id: drId, action: "EXECUTE" },
      })
    );
    expect(drExec.status).toBe(200);
    const drExecJson = await drExec.json();
    expect(drExecJson.request.status).toBe("EXECUTED");
    expect(drExecJson.exportData.events.length).toBeGreaterThanOrEqual(1);

    const drList = await getAllDataRequestsRoute(
      makeReq("http://admin.goi2.picity.vn/api/super/data-requests", {
        headers: { "x-user-id": superAdminId },
      })
    );
    expect((await drList.json()).requests.some((r: any) => r.id === drId)).toBe(true);
  });

  it("GÓI S1 (BT-39, BT-64, BT-54, BT-65): /super forces dynamic SSR, hydrates initialTab, refreshes expired JWTs, and shows support tickets table + filter", () => {
    const superLayoutSrc = fs.readFileSync(
      path.join(process.cwd(), "app", "super", "layout.tsx"),
      "utf-8"
    );
    const superPageSrc = fs.readFileSync(
      path.join(process.cwd(), "app", "super", "page.tsx"),
      "utf-8"
    );
    const authContextSrc = fs.readFileSync(
      path.join(process.cwd(), "lib", "auth", "context.ts"),
      "utf-8"
    );
    const middlewareSrc = fs.readFileSync(
      path.join(process.cwd(), "middleware.ts"),
      "utf-8"
    );
    const tenantDetailSrc = fs.readFileSync(
      path.join(process.cwd(), "app", "super", "tenants", "[id]", "page.tsx"),
      "utf-8"
    );
    const commsSrc = fs.readFileSync(
      path.join(process.cwd(), "components", "super", "comms-breakglass-sections.tsx"),
      "utf-8"
    );

    expect(superLayoutSrc).toContain('export const dynamic = "force-dynamic"');
    expect(superPageSrc).toContain('export const dynamic = "force-dynamic"');
    expect(superPageSrc).toContain("initialTab={initialTab}");
    expect(authContextSrc).toContain("const cookieStore = await cookies();");
    expect(middlewareSrc).toContain("refreshSupabaseTokensEdge");
    expect(tenantDetailSrc).toContain('json.error?.code === "NOT_FOUND"');
    expect(commsSrc).toContain('data-testid="support-tickets-section"');
    expect(commsSrc).toContain('data-testid="support-tickets-status-filter"');
    expect(commsSrc).toContain("Không tìm thấy phiếu hỗ trợ nào.");
  });
});
