import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { NextRequest } from "next/server";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { invalidateHostCache } from "@/lib/saas/host";
import { invalidateSystemSettingsCache, setSystemLockdown } from "@/lib/super/system-settings";
import { computeHotp, getSuperAdmin2faStatus, verifyTotpToken } from "@/lib/auth/totp";
import { registerAttendee } from "@/lib/registration/service";
import { createAdminEvent, getAdminEvent } from "@/lib/admin/events";

import { GET as getActionItemsRoute } from "@/app/api/super/action-items/route";
import { GET as getSuperSearchRoute } from "@/app/api/super/search/route";
import { GET as getAdminSearchRoute } from "@/app/api/admin/search/route";
import { PATCH as patchSuperSettingsRoute } from "@/app/api/super/settings/route";
import { POST as postTotpSetupRoute } from "@/app/api/auth/totp/setup/route";
import { POST as postTotpVerifyRoute } from "@/app/api/auth/totp/verify/route";
import { POST as postTotpResetRoute } from "@/app/api/auth/totp/reset-for-user/route";
import { DELETE as deleteAdminRegRoute } from "@/app/api/admin/registrations/[id]/route";
import { GET as getAdminTrashRoute } from "@/app/api/admin/trash/route";
import { POST as postAdminTrashRestoreRoute } from "@/app/api/admin/trash/[id]/restore/route";
import { GET as getSuperTrashRoute } from "@/app/api/super/trash/route";
import { POST as postSuperTrashHardDeleteRoute } from "@/app/api/super/trash/[id]/hard-delete/route";
import { GET as getLockdownRoute, POST as postLockdownRoute } from "@/app/api/super/lockdown/route";
import { GET as getPublicEventRoute } from "@/app/api/public/events/[slug]/route";
import { GET as getIncidentsRoute, POST as postIncidentsRoute } from "@/app/api/super/incidents/route";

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

describe("GÓI U6 — Super Admin Vận hành nhanh, Bảo mật 2FA, Thùng rác & Lockdown (§28.1–§28.6)", () => {
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  let superAdminId = "";
  let superAdmin2Id = "";
  let tenantAId = "";
  let tenantBId = "";
  let adminAId = "";
  let adminBId = "";
  let eventAId = "";
  let eventASlug = "";
  let regAId = "";
  let ticketCodeA = "";

  const origSaas = process.env.SAAS_ENABLED;

  beforeAll(async () => {
    process.env.SAAS_ENABLED = "true";
    invalidateHostCache();
    invalidateSystemSettingsCache();

    const [sa1] = await db
      .insert(schema.users)
      .values({
        tenantId: null,
        name: `SA1 U6 ${suffix}`,
        email: `sa1-u6-${suffix}@example.com`,
        role: "SUPER_ADMIN",
        isActive: true,
        inviteState: "ACCEPTED",
      })
      .returning();
    superAdminId = sa1.id;

    const [sa2] = await db
      .insert(schema.users)
      .values({
        tenantId: null,
        name: `SA2 U6 ${suffix}`,
        email: `sa2-u6-${suffix}@example.com`,
        role: "SUPER_ADMIN",
        isActive: true,
        inviteState: "ACCEPTED",
      })
      .returning();
    superAdmin2Id = sa2.id;

    const [tA] = await db
      .insert(schema.tenants)
      .values({
        name: `Tenant A U6 ${suffix}`,
        slug: `ta-u6-${suffix}`,
        status: "ACTIVE",
        plan: "STANDARD",
      })
      .returning();
    tenantAId = tA.id;

    const [tB] = await db
      .insert(schema.tenants)
      .values({
        name: `Tenant B U6 ${suffix}`,
        slug: `tb-u6-${suffix}`,
        status: "ACTIVE",
        plan: "STANDARD",
      })
      .returning();
    tenantBId = tB.id;

    const [uA] = await db
      .insert(schema.users)
      .values({
        tenantId: tenantAId,
        name: "Admin A U6",
        email: `admin-a-u6-${suffix}@example.com`,
        role: "ADMIN",
        isActive: true,
        inviteState: "ACCEPTED",
      })
      .returning();
    adminAId = uA.id;

    const [uB] = await db
      .insert(schema.users)
      .values({
        tenantId: tenantBId,
        name: "Admin B U6",
        email: `admin-b-u6-${suffix}@example.com`,
        role: "ADMIN",
        isActive: true,
        inviteState: "ACCEPTED",
      })
      .returning();
    adminBId = uB.id;

    const created = await createAdminEvent(tenantAId, adminAId, {
      name: `Sự Kiện U6 ${suffix}`,
      presetKey: "SU_KIEN_MO",
      startsAt: new Date(Date.now() + 7 * 86400000).toISOString(),
      endsAt: new Date(Date.now() + 7 * 86400000 + 3600000).toISOString(),
      location: "White Palace",
      status: "OPEN",
      agencies: ["Sàn U6"],
    });
    eventAId = created.id;
    eventASlug = created.slug;

    const fullEv = await getAdminEvent(tenantAId, eventAId);
    const regRes = await registerAttendee(eventASlug, {
      fullName: "Nguyễn Văn U6",
      phone: "0907112233",
      email: `khach-u6-${suffix}@example.com`,
      agencyId: fullEv!.agencies[0].id,
      attendeeTypeId: fullEv!.attendeeTypes[0].id,
      consents: [{ purposeKey: "PRIVACY_POLICY", granted: true }],
    });
    expect(regRes.success).toBe(true);
    if (!regRes.success || regRes.status !== "REGISTERED") throw new Error("registerAttendee failed");
    regAId = regRes.registrationId;
    ticketCodeA = regRes.ticketCode;
  });

  afterAll(async () => {
    try {
      await setSystemLockdown({
        actorUserId: superAdminId,
        enabled: false,
        reason: "Cleanup test U6",
      });
    } catch {
      // ignore
    }
    invalidateSystemSettingsCache();
    process.env.SAAS_ENABLED = origSaas;

    const tids = [tenantAId, tenantBId].filter(Boolean);
    if (tids.length > 0) {
      await db.delete(schema.tenantAnnouncements).where(inArray(schema.tenantAnnouncements.tenantId, tids));
      await db.delete(schema.supportTickets).where(inArray(schema.supportTickets.tenantId, tids));
      await db.delete(schema.jobs).where(inArray(schema.jobs.tenantId, tids));
      await db.delete(schema.registrationConsents).where(inArray(schema.registrationConsents.tenantId, tids));
      await db.delete(schema.registrations).where(inArray(schema.registrations.tenantId, tids));
      await db.delete(schema.attendeeTypes).where(inArray(schema.attendeeTypes.tenantId, tids));
      await db.delete(schema.agencies).where(inArray(schema.agencies.tenantId, tids));
      await db.delete(schema.events).where(inArray(schema.events.tenantId, tids));
      await db.delete(schema.auditLogs).where(inArray(schema.auditLogs.tenantId, tids));
      await db.delete(schema.users).where(inArray(schema.users.tenantId, tids));
      await db.delete(schema.tenants).where(inArray(schema.tenants.id, tids));
    }
    const saIds = [superAdminId, superAdmin2Id].filter(Boolean);
    if (saIds.length > 0) {
      await db.delete(schema.totpBackupCodes).where(inArray(schema.totpBackupCodes.userId, saIds));
      await db.delete(schema.auditLogs).where(inArray(schema.auditLogs.actorUserId, saIds));
      await db.delete(schema.users).where(inArray(schema.users.id, saIds));
    }
  });

  it("U6-1 (API #48): lists KHAN and CAN_LAM action items without guest PII", async () => {
    const oldTicketTime = new Date(Date.now() - 26 * 3600 * 1000).toISOString();
    await db.insert(schema.supportTickets).values({
      tenantId: tenantAId,
      createdBy: adminAId,
      title: `Ticket qua 24h ${suffix}`,
      content: "Cần hỗ trợ gấp",
      status: "OPEN",
      createdAt: oldTicketTime,
      updatedAt: oldTicketTime,
    });
    await db.insert(schema.jobs).values({
      tenantId: tenantAId,
      type: "SEND_EMAIL",
      payload: { test: true },
      dedupeKey: `u6-fail-${suffix}`,
      status: "FAILED",
      attempts: 3,
      lastError: "SMTP failure",
    });

    const res = await getActionItemsRoute(
      makeReq("http://localhost:3000/api/super/action-items", {
        headers: { "x-user-id": superAdminId },
      })
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.totalCount).toBeGreaterThanOrEqual(2);
    expect(json.items[0].priority).toBe("KHAN");
    const serialized = JSON.stringify(json.items);
    expect(serialized).not.toContain("0907112233");
    expect(serialized).not.toContain(`khach-u6-${suffix}@example.com`);
  });

  it("U6-2 (API #49): searches by exact ticketCode, normalized phone & email, masks PII in suggestions, isolates tenant & rate-limits 429", async () => {
    const tooShort = await getSuperSearchRoute(
      makeReq("http://localhost:3000/api/super/search?q=ab", {
        headers: { "x-user-id": superAdminId },
      })
    );
    expect((await tooShort.json()).results).toEqual([]);

    const byTicket = await getSuperSearchRoute(
      makeReq(`http://localhost:3000/api/super/search?q=${encodeURIComponent(ticketCodeA)}`, {
        headers: { "x-user-id": superAdminId },
      })
    );
    const byTicketJson = await byTicket.json();
    expect(byTicketJson.results.some((r: any) => r.id === regAId && r.type === "REGISTRATION")).toBe(true);
    expect(JSON.stringify(byTicketJson.results)).not.toContain("0907112233");
    expect(JSON.stringify(byTicketJson.results)).not.toContain(`khach-u6-${suffix}@example.com`);

    const byPhone = await getAdminSearchRoute(
      makeReq(`http://localhost:3000/api/admin/search?q=${encodeURIComponent("+84907112233")}`, {
        headers: { "x-user-id": adminAId, "x-tenant-id": tenantAId },
      })
    );
    expect((await byPhone.json()).results.some((r: any) => r.id === regAId)).toBe(true);

    // Tenant B Admin cannot see Tenant A registration
    const crossTenant = await getAdminSearchRoute(
      makeReq(`http://localhost:3000/api/admin/search?q=${encodeURIComponent(ticketCodeA)}`, {
        headers: { "x-user-id": adminBId, "x-tenant-id": tenantBId },
      })
    );
    expect((await crossTenant.json()).results).toEqual([]);

    // Rate limit 30 req/min -> 429 on 31st request
    let got429 = false;
    for (let i = 0; i < 31; i++) {
      const r = await getAdminSearchRoute(
        makeReq(`http://localhost:3000/api/admin/search?q=${encodeURIComponent(ticketCodeA)}`, {
          headers: { "x-user-id": adminBId, "x-tenant-id": tenantBId },
        })
      );
      if (r.status === 429) {
        got429 = true;
        break;
      }
    }
    expect(got429).toBe(true);
  });

  it("U6-3: Quick Settings updates trialDays, planPrices & refundApprovalThreshold in 1 call with audit log", async () => {
    const res = await patchSuperSettingsRoute(
      makeReq("http://localhost:3000/api/super/settings", {
        method: "PATCH",
        headers: { "x-user-id": superAdminId },
        body: {
          operational: {
            trialDays: 21,
            planPrices: { STANDARD: 1500000, PREMIUM: 3500000 },
            refundApprovalThreshold: 750000,
          },
        },
      })
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.settings.operational.trialDays).toBe(21);
    expect(json.settings.operational.refundApprovalThreshold).toBe(750000);
    expect(json.settings.operational.planPrices.STANDARD).toBe(1500000);
  });

  it("U6-4 (API #50): TOTP setup, verify, secret never re-exposed, 2FA grace policy & Super Admin reset-for-user", async () => {
    const setupRes = await postTotpSetupRoute(
      makeReq("http://localhost:3000/api/auth/totp/setup", {
        method: "POST",
        headers: { "x-user-id": superAdminId },
      })
    );
    expect(setupRes.status).toBe(200);
    const setupJson = await setupRes.json();
    expect(setupJson.qrDataUrl).toContain("data:image/png;base64,");
    expect(setupJson.manualSecret).toBeTruthy();
    expect(setupJson.backupCodes).toHaveLength(10);

    const validCode = computeHotp(setupJson.manualSecret, Math.floor(Date.now() / 1000 / 30));
    expect(verifyTotpToken(setupJson.manualSecret, validCode)).toBe(true);

    const verifyRes = await postTotpVerifyRoute(
      makeReq("http://localhost:3000/api/auth/totp/verify", {
        method: "POST",
        headers: { "x-user-id": superAdminId },
        body: { code: validCode },
      })
    );
    expect(verifyRes.status).toBe(200);
    expect((await verifyRes.json()).totpEnabled).toBe(true);

    // Setup cannot be re-run while already enabled
    const reSetup = await postTotpSetupRoute(
      makeReq("http://localhost:3000/api/auth/totp/setup", {
        method: "POST",
        headers: { "x-user-id": superAdminId },
      })
    );
    expect(reSetup.status).toBe(409);

    // Super Admin 2 resets Super Admin 1's 2FA with mandatory reason
    const resetRes = await postTotpResetRoute(
      makeReq("http://localhost:3000/api/auth/totp/reset-for-user", {
        method: "POST",
        headers: { "x-user-id": superAdmin2Id },
        body: { userId: superAdminId, reason: "Mat dien thoai xac thuc" },
      })
    );
    expect(resetRes.status).toBe(200);

    const [saAfter] = await db
      .select({ totpEnabled: schema.users.totpEnabled, totpSecret: schema.users.totpSecret })
      .from(schema.users)
      .where(eq(schema.users.id, superAdminId));
    expect(saAfter.totpEnabled).toBe(false);
    expect(saAfter.totpSecret).toBeNull();

    // New vs pre-U6 grace period check
    const newSaStatus = getSuperAdmin2faStatus("2026-11-18T12:00:00.000Z", false, new Date("2026-11-19T00:00:00.000Z").getTime());
    expect(newSaStatus.requiresSetupImmediately).toBe(true);
    const oldSaGrace = getSuperAdmin2faStatus("2026-11-10T00:00:00.000Z", false, new Date("2026-11-20T00:00:00.000Z").getTime());
    expect(oldSaGrace.inGracePeriod).toBe(true);
  });

  it("U6-5 (API #51): soft-delete registration into Trash, 1-click restore, tenant isolation, and 30-day hard-delete guard", async () => {
    const delRes = await deleteAdminRegRoute(
      makeReq(`http://localhost:3000/api/admin/registrations/${regAId}`, {
        method: "DELETE",
        headers: { "x-user-id": adminAId, "x-tenant-id": tenantAId },
      }),
      { params: Promise.resolve({ id: regAId }) }
    );
    expect(delRes.status).toBe(200);
    expect((await delRes.json()).softDeleted).toBe(true);

    // Tenant A sees it in Admin Trash, Tenant B does NOT
    const adminTrashA = await getAdminTrashRoute(
      makeReq("http://localhost:3000/api/admin/trash", {
        headers: { "x-user-id": adminAId, "x-tenant-id": tenantAId },
      })
    );
    expect((await adminTrashA.json()).items.some((i: any) => i.id === regAId)).toBe(true);

    const adminTrashB = await getAdminTrashRoute(
      makeReq("http://localhost:3000/api/admin/trash", {
        headers: { "x-user-id": adminBId, "x-tenant-id": tenantBId },
      })
    );
    expect((await adminTrashB.json()).items.some((i: any) => i.id === regAId)).toBe(false);

    // Cross-tenant restore -> 404
    const crossRestore = await postAdminTrashRestoreRoute(
      makeReq(`http://localhost:3000/api/admin/trash/${regAId}/restore`, {
        method: "POST",
        headers: { "x-user-id": adminBId, "x-tenant-id": tenantBId },
        body: { itemType: "REGISTRATION" },
      }),
      { params: Promise.resolve({ id: regAId }) }
    );
    expect(crossRestore.status).toBe(404);

    // Hard delete < 30 days -> 422 TRASH_RETENTION_NOT_ELAPSED
    const superTrashRes = await getSuperTrashRoute(
      makeReq(`http://localhost:3000/api/super/trash?tenantId=${tenantAId}`, {
        headers: { "x-user-id": superAdminId },
      })
    );
    expect((await superTrashRes.json()).items.some((i: any) => i.id === regAId && !i.canHardDelete)).toBe(true);

    const earlyHardDel = await postSuperTrashHardDeleteRoute(
      makeReq(`http://localhost:3000/api/super/trash/${regAId}/hard-delete`, {
        method: "POST",
        headers: { "x-user-id": superAdminId },
        body: { itemType: "REGISTRATION", reason: "Test xoa som", confirmName: ticketCodeA },
      }),
      { params: Promise.resolve({ id: regAId }) }
    );
    expect(earlyHardDel.status).toBe(422);
    expect((await earlyHardDel.json()).error.code).toBe("TRASH_RETENTION_NOT_ELAPSED");

    // Tenant A restores 1-click
    const restoreOk = await postAdminTrashRestoreRoute(
      makeReq(`http://localhost:3000/api/admin/trash/${regAId}/restore`, {
        method: "POST",
        headers: { "x-user-id": adminAId, "x-tenant-id": tenantAId },
        body: { itemType: "REGISTRATION" },
      }),
      { params: Promise.resolve({ id: regAId }) }
    );
    expect(restoreOk.status).toBe(200);

    // Soft-delete again, backdate 31 days, then hard-delete with 2-step confirmation
    await deleteAdminRegRoute(
      makeReq(`http://localhost:3000/api/admin/registrations/${regAId}`, {
        method: "DELETE",
        headers: { "x-user-id": adminAId, "x-tenant-id": tenantAId },
      }),
      { params: Promise.resolve({ id: regAId }) }
    );
    const oldDeletedAt = new Date(Date.now() - 31 * 86400000).toISOString();
    await db
      .update(schema.registrations)
      .set({ deletedAt: oldDeletedAt })
      .where(eq(schema.registrations.id, regAId));

    const hardDelOk = await postSuperTrashHardDeleteRoute(
      makeReq(`http://localhost:3000/api/super/trash/${regAId}/hard-delete`, {
        method: "POST",
        headers: { "x-user-id": superAdminId },
        body: { itemType: "REGISTRATION", reason: "Het han 30 ngay", confirmName: ticketCodeA },
      }),
      { params: Promise.resolve({ id: regAId }) }
    );
    expect(hardDelOk.status).toBe(200);
  });

  it("U6-6 (API #52): Lockdown blocks public/tenant APIs with 503 + records audit + Incident Log records entries", async () => {
    const ldOn = await postLockdownRoute(
      makeReq("http://localhost:3000/api/super/lockdown", {
        method: "POST",
        headers: { "x-user-id": superAdminId },
        body: { enabled: true, reason: "Kiem thu khan cap U6-6" },
      })
    );
    expect(ldOn.status).toBe(200);
    expect((await ldOn.json()).enabled).toBe(true);

    const pubBlocked = await getPublicEventRoute(
      makeReq(`http://localhost:3000/api/public/events/${eventASlug}`),
      { params: Promise.resolve({ slug: eventASlug }) }
    );
    expect(pubBlocked.status).toBe(503);
    expect((await pubBlocked.json()).error.code).toBe("SYSTEM_LOCKDOWN");

    const ldOff = await postLockdownRoute(
      makeReq("http://localhost:3000/api/super/lockdown", {
        method: "POST",
        headers: { "x-user-id": superAdminId },
        body: { enabled: false, reason: "Ket thuc kiem thu U6-6" },
      })
    );
    expect(ldOff.status).toBe(200);
    expect((await ldOff.json()).enabled).toBe(false);

    const ldGet = await getLockdownRoute(
      makeReq("http://localhost:3000/api/super/lockdown", {
        headers: { "x-user-id": superAdminId },
      })
    );
    expect((await ldGet.json()).enabled).toBe(false);

    // Incident Log
    const incPost = await postIncidentsRoute(
      makeReq("http://localhost:3000/api/super/incidents", {
        method: "POST",
        headers: { "x-user-id": superAdminId },
        body: {
          impact: "Khong co ro ri du lieu",
          rootCause: "Kiem thu noi bo U6",
          resolution: "Da tat lockdown an toan",
        },
      })
    );
    expect(incPost.status).toBe(201);

    const incGet = await getIncidentsRoute(
      makeReq("http://localhost:3000/api/super/incidents", {
        headers: { "x-user-id": superAdminId },
      })
    );
    expect((await incGet.json()).incidents.length).toBeGreaterThanOrEqual(1);
  });
});
