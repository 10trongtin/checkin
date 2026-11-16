import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { NextRequest } from "next/server";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { invalidateHostCache } from "@/lib/saas/host";
import { getAdminEvent, listAdminEvents } from "@/lib/admin/events";
import { getPublicEventData } from "@/lib/registration/service";

import { GET as getSuperEvents } from "@/app/api/super/events/route";
import {
  GET as getSuperEventDetailRoute,
  PATCH as patchSuperEventRoute,
  DELETE as deleteSuperEventRoute,
} from "@/app/api/super/events/[id]/route";
import { POST as postSuperEventAction } from "@/app/api/super/events/[id]/action/route";
import { POST as postSuperEventRestore } from "@/app/api/super/events/[id]/restore/route";
import { DELETE as hardDeleteSuperEventRoute } from "@/app/api/super/events/[id]/hard-delete/route";
import { GET as getSuperRegDetailRoute } from "@/app/api/super/events/[id]/registrations/[regId]/route";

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

describe("Super Admin Event Management Group 10 (§10.8, §10.6, §10.7)", () => {
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  let superAdminId: string;
  let tenantAId: string;
  let tenantBId: string;
  let tenantAdminAId: string;
  let eventOpenId: string;
  let eventOpenName: string;
  let eventToCancelId: string;
  let eventToPurgeId: string;
  let regOpenId: string;
  let regCancelId: string;

  const createdTenantIds: string[] = [];
  const createdUserIds: string[] = [];

  const origSaasEnabled = process.env.SAAS_ENABLED;
  const origAdminHosts = process.env.SAAS_ADMIN_HOSTS;
  const origHeaderBypass = process.env.ALLOW_HEADER_AUTH_BYPASS_FOR_TESTS;

  beforeAll(async () => {
    process.env.SAAS_ENABLED = "true";
    process.env.SAAS_ADMIN_HOSTS = "admin.g10.picity.vn";
    process.env.ALLOW_HEADER_AUTH_BYPASS_FOR_TESTS = "true";
    invalidateHostCache();

    const [sa] = await db
      .insert(schema.users)
      .values({
        tenantId: null,
        name: `Super G10 ${suffix}`,
        email: `super-g10-${suffix}@picity.vn`,
        role: "SUPER_ADMIN",
        isActive: true,
        inviteState: "ACCEPTED",
      })
      .returning();
    superAdminId = sa.id;
    createdUserIds.push(sa.id);

    const [tA] = await db
      .insert(schema.tenants)
      .values({
        name: `Org Alpha G10 ${suffix}`,
        slug: `alpha-g10-${suffix}`,
        status: "ACTIVE",
        plan: "STANDARD",
        planKey: "STANDARD",
        contactName: "Alpha Contact",
        contactPhone: "0901000111",
        contactEmail: `alpha-contact-${suffix}@example.vn`,
        createdBy: superAdminId,
      })
      .returning();
    tenantAId = tA.id;
    createdTenantIds.push(tA.id);

    const [tB] = await db
      .insert(schema.tenants)
      .values({
        name: `Org Beta G10 ${suffix}`,
        slug: `beta-g10-${suffix}`,
        status: "ACTIVE",
        plan: "STANDARD",
        planKey: "STANDARD",
        contactName: "Beta Contact",
        contactPhone: "0901000222",
        contactEmail: `beta-contact-${suffix}@example.vn`,
        createdBy: superAdminId,
      })
      .returning();
    tenantBId = tB.id;
    createdTenantIds.push(tB.id);

    const [tAdminA] = await db
      .insert(schema.users)
      .values({
        tenantId: tenantAId,
        name: `Tenant Admin Alpha ${suffix}`,
        email: `tadmin-a-${suffix}@example.vn`,
        role: "ADMIN",
        isActive: true,
        inviteState: "ACCEPTED",
      })
      .returning();
    tenantAdminAId = tAdminA.id;
    createdUserIds.push(tAdminA.id);

    const [tAdminB] = await db
      .insert(schema.users)
      .values({
        tenantId: tenantBId,
        name: `Tenant Admin Beta ${suffix}`,
        email: `tadmin-b-${suffix}@example.vn`,
        role: "ADMIN",
        isActive: true,
        inviteState: "ACCEPTED",
      })
      .returning();
    createdUserIds.push(tAdminB.id);

    const now = new Date();
    const endsAt = new Date(now.getTime() + 4 * 60 * 60 * 1000).toISOString();
    const deadline = new Date(now.getTime() + 2 * 60 * 60 * 1000).toISOString();

    eventOpenName = `Sự kiện Mở Bán G10 ${suffix}`;
    const [ev1] = await db
      .insert(schema.events)
      .values({
        tenantId: tenantAId,
        name: eventOpenName,
        slug: `open-g10-${suffix}`,
        status: "OPEN",
        startsAt: now.toISOString(),
        endsAt,
        registrationDeadline: deadline,
        location: "Landmark 81",
        capacity: 100,
        createdBy: tenantAdminAId,
      })
      .returning();
    eventOpenId = ev1.id;

    const [ev2] = await db
      .insert(schema.events)
      .values({
        tenantId: tenantBId,
        name: `Sự kiện Huỷ G10 ${suffix}`,
        slug: `cancel-g10-${suffix}`,
        status: "OPEN",
        startsAt: now.toISOString(),
        endsAt,
        registrationDeadline: deadline,
        location: "Quận 1",
        createdBy: tAdminB.id,
      })
      .returning();
    eventToCancelId = ev2.id;

    // Pre-expired deleted event for purge test
    const pastIso = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
    const [ev3] = await db
      .insert(schema.events)
      .values({
        tenantId: tenantBId,
        name: `Sự kiện Hết Hạn Purge ${suffix}`,
        slug: `purge-g10-${suffix}`,
        status: "DELETED",
        preDeleteStatus: "CLOSED",
        deletedAt: pastIso,
        restoreDeadlineAt: pastIso,
        deleteReason: "Expired test",
        startsAt: now.toISOString(),
        endsAt,
        registrationDeadline: deadline,
        location: "Quận 2",
        createdBy: tAdminB.id,
      })
      .returning();
    eventToPurgeId = ev3.id;

    // Seed registrations for ev1 and ev2
    const [ag1] = await db
      .insert(schema.agencies)
      .values({ tenantId: tenantAId, eventId: eventOpenId, name: "Sàn Alpha" })
      .returning();
    const [at1] = await db
      .insert(schema.attendeeTypes)
      .values({
        tenantId: tenantAId,
        eventId: eventOpenId,
        name: "Khách",
        code: `K1-${suffix.slice(-4)}`,
        colorHex: "#0A2969",
      })
      .returning();

    const [reg1] = await db
      .insert(schema.registrations)
      .values({
        tenantId: tenantAId,
        eventId: eventOpenId,
        agencyId: ag1.id,
        attendeeTypeId: at1.id,
        fullName: "Nguyễn Văn A",
        phone: "0909123456",
        email: `khacha-${suffix}@example.vn`,
        status: "REGISTERED",
        ticketCode: `G10A-${suffix.slice(-6)}`,
      })
      .returning();
    regOpenId = reg1.id;

    const [ag2] = await db
      .insert(schema.agencies)
      .values({ tenantId: tenantBId, eventId: eventToCancelId, name: "Sàn Beta" })
      .returning();
    const [at2] = await db
      .insert(schema.attendeeTypes)
      .values({
        tenantId: tenantBId,
        eventId: eventToCancelId,
        name: "Khách B",
        code: `K2-${suffix.slice(-4)}`,
        colorHex: "#00D2D3",
      })
      .returning();

    const [reg2] = await db
      .insert(schema.registrations)
      .values({
        tenantId: tenantBId,
        eventId: eventToCancelId,
        agencyId: ag2.id,
        attendeeTypeId: at2.id,
        fullName: "Trần Thị B",
        phone: "0909654321",
        email: `khachb-${suffix}@example.vn`,
        status: "REGISTERED",
        ticketCode: `G10B-${suffix.slice(-6)}`,
      })
      .returning();
    regCancelId = reg2.id;
  });

  afterAll(async () => {
    process.env.SAAS_ENABLED = origSaasEnabled;
    process.env.SAAS_ADMIN_HOSTS = origAdminHosts;
    process.env.ALLOW_HEADER_AUTH_BYPASS_FOR_TESTS = origHeaderBypass;
    invalidateHostCache();

    if (createdTenantIds.length > 0) {
      await db.delete(schema.registrations).where(inArray(schema.registrations.tenantId, createdTenantIds));
      await db.delete(schema.attendeeTypes).where(inArray(schema.attendeeTypes.tenantId, createdTenantIds));
      await db.delete(schema.agencies).where(inArray(schema.agencies.tenantId, createdTenantIds));
      await db.delete(schema.events).where(inArray(schema.events.tenantId, createdTenantIds));
      await db.delete(schema.auditLogs).where(inArray(schema.auditLogs.tenantId, createdTenantIds));
      await db.delete(schema.users).where(inArray(schema.users.tenantId, createdTenantIds));
      await db.delete(schema.tenants).where(inArray(schema.tenants.id, createdTenantIds));
    }
    if (createdUserIds.length > 0) {
      await db.delete(schema.auditLogs).where(inArray(schema.auditLogs.actorUserId, createdUserIds));
      await db.delete(schema.users).where(inArray(schema.users.id, createdUserIds));
    }
  });

  it("blocks Tenant Admin with 404 on Group 10 /api/super/events/* routes", async () => {
    const res1 = await getSuperEvents(
      makeReq("http://admin.g10.picity.vn/api/super/events", {
        headers: { "x-user-id": tenantAdminAId },
      })
    );
    expect(res1.status).toBe(404);

    const res2 = await getSuperEventDetailRoute(
      makeReq(`http://admin.g10.picity.vn/api/super/events/${eventOpenId}`, {
        headers: { "x-user-id": tenantAdminAId },
      }),
      { params: Promise.resolve({ id: eventOpenId }) }
    );
    expect(res2.status).toBe(404);
  });

  it("lists events across all tenants with search, tenantId & status filters, and 20/page pagination", async () => {
    const resAll = await getSuperEvents(
      makeReq(`http://admin.g10.picity.vn/api/super/events?search=${encodeURIComponent(suffix)}`, {
        headers: { "x-user-id": superAdminId },
      })
    );
    expect(resAll.status).toBe(200);
    const jsonAll = await resAll.json();
    expect(jsonAll.pageSize).toBe(20);
    expect(jsonAll.events.some((e: any) => e.id === eventOpenId)).toBe(true);
    expect(jsonAll.events.some((e: any) => e.id === eventToCancelId)).toBe(true);
    // Deleted events excluded unless status=DELETED
    expect(jsonAll.events.some((e: any) => e.id === eventToPurgeId)).toBe(false);

    const resDeleted = await getSuperEvents(
      makeReq(`http://admin.g10.picity.vn/api/super/events?status=DELETED&search=${encodeURIComponent(suffix)}`, {
        headers: { "x-user-id": superAdminId },
      })
    );
    expect(resDeleted.status).toBe(200);
    const jsonDeleted = await resDeleted.json();
    expect(jsonDeleted.events.some((e: any) => e.id === eventToPurgeId)).toBe(true);
  });

  it("views full event detail + PII registrations + audit super.event.view / super.registration.view & Super Admin intervention history", async () => {
    const res = await getSuperEventDetailRoute(
      makeReq(`http://admin.g10.picity.vn/api/super/events/${eventOpenId}`, {
        headers: { "x-user-id": superAdminId },
      }),
      { params: Promise.resolve({ id: eventOpenId }) }
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.event.id).toBe(eventOpenId);
    expect(json.dashboard.registered).toBe(1);
    expect(json.registrations[0].phone).toBe("0909123456");
    expect(json.registrations[0].email).toBe(`khacha-${suffix}@example.vn`);
    expect(json.superInterventions.some((a: any) => a.action === "super.event.view")).toBe(true);

    const regRes = await getSuperRegDetailRoute(
      makeReq(`http://admin.g10.picity.vn/api/super/events/${eventOpenId}/registrations/${regOpenId}`, {
        headers: { "x-user-id": superAdminId },
      }),
      { params: Promise.resolve({ id: eventOpenId, regId: regOpenId }) }
    );
    expect(regRes.status).toBe(200);
    const regAudit = await db
      .select()
      .from(schema.auditLogs)
      .where(
        and(
          eq(schema.auditLogs.action, "super.registration.view"),
          eq(schema.auditLogs.entityId, regOpenId)
        )
      );
    expect(regAudit.length).toBeGreaterThanOrEqual(1);
  });

  it("edits any field even when event is OPEN (only for new registrations), records event.update audit & keeps old registrations", async () => {
    const newLocation = "Trung tâm Hội nghị Quốc gia (Đã sửa bởi Super Admin)";
    const patchRes = await patchSuperEventRoute(
      makeReq(`http://admin.g10.picity.vn/api/super/events/${eventOpenId}`, {
        method: "PATCH",
        headers: { "x-user-id": superAdminId },
        body: {
          location: newLocation,
          capacity: 250,
          invitationConfig: { templateKey: "vip-gold-custom" },
          reason: "Cập nhật sức chứa và địa điểm theo yêu cầu khẩn từ BTC",
        },
      }),
      { params: Promise.resolve({ id: eventOpenId }) }
    );
    expect(patchRes.status).toBe(200);
    const patchJson = await patchRes.json();
    expect(patchJson.event.location).toBe(newLocation);
    expect(patchJson.event.capacity).toBe(250);
    expect(patchJson.emailNotificationStatus.notifiedEmails).toContain(`tadmin-a-${suffix}@example.vn`);
    expect(patchJson.emailNotificationStatus.notifiedEmails).toContain(`alpha-contact-${suffix}@example.vn`);

    // Existing registration kept untouched
    const [existingReg] = await db
      .select()
      .from(schema.registrations)
      .where(eq(schema.registrations.id, regOpenId));
    expect(existingReg.status).toBe("REGISTERED");

    const audits = await db
      .select()
      .from(schema.auditLogs)
      .where(and(eq(schema.auditLogs.entityId, eventOpenId), eq(schema.auditLogs.action, "event.update")));
    expect(audits.length).toBe(1);
    expect((audits[0].detail as any).bySuperAdmin).toBe(true);
    expect((audits[0].detail as any).appliesToNewRegistrationsOnly).toBe(true);
  });

  it("enforces mandatory reason on CLOSE/CANCEL, cannot soft-delete OPEN event, soft-deletes & hides from Tenant/Public, and restores within 30d", async () => {
    // 1. Cannot soft-delete OPEN event directly -> 422 EVENT_MUST_CLOSE_FIRST (§9.3 #47)
    const delOpen = await deleteSuperEventRoute(
      makeReq(`http://admin.g10.picity.vn/api/super/events/${eventOpenId}`, {
        method: "DELETE",
        headers: { "x-user-id": superAdminId },
        body: { reason: "Muốn xoá luôn", confirmName: eventOpenName },
      }),
      { params: Promise.resolve({ id: eventOpenId }) }
    );
    expect(delOpen.status).toBe(422);
    expect((await delOpen.json()).error.code).toBe("EVENT_MUST_CLOSE_FIRST");

    // 2. CLOSE without reason -> 422 REASON_REQUIRED
    const closeNoReason = await postSuperEventAction(
      makeReq(`http://admin.g10.picity.vn/api/super/events/${eventOpenId}/action`, {
        method: "POST",
        headers: { "x-user-id": superAdminId },
        body: { action: "CLOSE", reason: "no" },
      }),
      { params: Promise.resolve({ id: eventOpenId }) }
    );
    expect(closeNoReason.status).toBe(422);
    expect((await closeNoReason.json()).error.code).toBe("REASON_REQUIRED");

    // 3. CLOSE with reason -> status=CLOSED, existing registration stays REGISTERED
    const closeOk = await postSuperEventAction(
      makeReq(`http://admin.g10.picity.vn/api/super/events/${eventOpenId}/action`, {
        method: "POST",
        headers: { "x-user-id": superAdminId },
        body: { action: "CLOSE", reason: "Kết thúc nhận đăng ký theo đề nghị tổ chức" },
      }),
      { params: Promise.resolve({ id: eventOpenId }) }
    );
    expect(closeOk.status).toBe(200);
    expect((await closeOk.json()).event.status).toBe("CLOSED");

    const [regAfterClose] = await db
      .select()
      .from(schema.registrations)
      .where(eq(schema.registrations.id, regOpenId));
    expect(regAfterClose.status).toBe("REGISTERED");

    // 4. Soft-delete mismatched event name -> 422 CONFIRM_NAME_MISMATCH
    const delWrongName = await deleteSuperEventRoute(
      makeReq(`http://admin.g10.picity.vn/api/super/events/${eventOpenId}`, {
        method: "DELETE",
        headers: { "x-user-id": superAdminId },
        body: { reason: "Sự kiện trùng lặp cần xoá mềm", confirmName: "Tên sai" },
      }),
      { params: Promise.resolve({ id: eventOpenId }) }
    );
    expect(delWrongName.status).toBe(422);
    expect((await delWrongName.json()).error.code).toBe("CONFIRM_NAME_MISMATCH");

    // 5. Soft-delete valid -> status=DELETED, hidden from Tenant Admin & Public, registration becomes CANCELLED
    const delOk = await deleteSuperEventRoute(
      makeReq(`http://admin.g10.picity.vn/api/super/events/${eventOpenId}`, {
        method: "DELETE",
        headers: { "x-user-id": superAdminId },
        body: { reason: "Sự kiện trùng lặp cần xoá mềm", confirmName: eventOpenName },
      }),
      { params: Promise.resolve({ id: eventOpenId }) }
    );
    expect(delOk.status).toBe(200);
    const delJson = await delOk.json();
    expect(delJson.event.status).toBe("DELETED");
    expect(delJson.cancelledRegistrationsCount).toBe(1);

    const tenantEventsHidden = await listAdminEvents(tenantAId);
    expect(tenantEventsHidden.some((e) => e.id === eventOpenId)).toBe(false);
    expect(await getAdminEvent(tenantAId, eventOpenId)).toBeNull();
    expect(await getPublicEventData(`open-g10-${suffix}`)).toBeNull();

    // 6. Restore within 30d -> restored back to CLOSED & visible to Tenant Admin
    const restoreOk = await postSuperEventAction(
      makeReq(`http://admin.g10.picity.vn/api/super/events/${eventOpenId}/action`, {
        method: "POST",
        headers: { "x-user-id": superAdminId },
        body: { action: "RESTORE", reason: "Khôi phục theo yêu cầu mở lại sự kiện" },
      }),
      { params: Promise.resolve({ id: eventOpenId }) }
    );
    expect(restoreOk.status).toBe(200);
    expect((await restoreOk.json()).event.status).toBe("CLOSED");
    expect(await getAdminEvent(tenantAId, eventOpenId)).not.toBeNull();

    // 7. CANCEL ev2 -> status = CANCELLED, cancelledReason saved, transitions regCancelId to CANCELLED
    const cancelOk = await postSuperEventAction(
      makeReq(`http://admin.g10.picity.vn/api/super/events/${eventToCancelId}/action`, {
        method: "POST",
        headers: { "x-user-id": superAdminId },
        body: { action: "CANCEL", reason: "Huỷ sự kiện do bất khả kháng thời tiết" },
      }),
      { params: Promise.resolve({ id: eventToCancelId }) }
    );
    expect(cancelOk.status).toBe(200);
    const cancelJson = await cancelOk.json();
    expect(cancelJson.event.status).toBe("CANCELLED");
    expect(cancelJson.cancelledRegistrationsCount).toBe(1);
    const [regAfterCancel] = await db
      .select()
      .from(schema.registrations)
      .where(eq(schema.registrations.id, regCancelId));
    expect(regAfterCancel.status).toBe("CANCELLED");

    // 8. Expired 30d restore window -> 422 RESTORE_WINDOW_EXPIRED via dedicated #47 /restore route,
    // and also verify dedicated /restore succeeds for a soft-deleted event within 30d (§9.3 #47, FIX-05)
    const restoreExpiredViaRestoreRoute = await postSuperEventRestore(
      makeReq(`http://admin.g10.picity.vn/api/super/events/${eventToPurgeId}/restore`, {
        method: "POST",
        headers: { "x-user-id": superAdminId },
        body: { reason: "Thử khôi phục quá hạn qua /restore" },
      }),
      { params: Promise.resolve({ id: eventToPurgeId }) }
    );
    expect(restoreExpiredViaRestoreRoute.status).toBe(422);
    expect((await restoreExpiredViaRestoreRoute.json()).error.code).toBe("RESTORE_WINDOW_EXPIRED");

    // Non-super-admin rejected (404 per §10.6 getSuperAdminContext hiding)
    const restoreForbidden = await postSuperEventRestore(
      makeReq(`http://admin.g10.picity.vn/api/super/events/${eventOpenId}/restore`, {
        method: "POST",
        headers: { "x-user-id": tenantAdminAId },
        body: { reason: "Thử vượt quyền" },
      }),
      { params: Promise.resolve({ id: eventOpenId }) }
    );
    expect(restoreForbidden.status).toBe(404);

    // Delete & restore eventOpenId using dedicated /restore endpoint cleanly
    const delAgain = await deleteSuperEventRoute(
      makeReq(`http://admin.g10.picity.vn/api/super/events/${eventOpenId}`, {
        method: "DELETE",
        headers: { "x-user-id": superAdminId },
        body: {
          reason: "Xoá tạm để kiểm tra /restore",
          confirmName: eventOpenName,
        },
      }),
      { params: Promise.resolve({ id: eventOpenId }) }
    );
    expect(delAgain.status).toBe(200);
    const restoreViaEndpoint = await postSuperEventRestore(
      makeReq(`http://admin.g10.picity.vn/api/super/events/${eventOpenId}/restore`, {
        method: "POST",
        headers: { "x-user-id": superAdminId },
        body: { reason: "Khôi phục qua POST /restore (§9.3 #47)" },
      }),
      { params: Promise.resolve({ id: eventOpenId }) }
    );
    expect(restoreViaEndpoint.status).toBe(200);
    expect((await restoreViaEndpoint.json()).event.status).toBe("CLOSED");

    const hardRes = await hardDeleteSuperEventRoute(
      makeReq(`http://admin.g10.picity.vn/api/super/events/${eventToPurgeId}/hard-delete`, {
        method: "DELETE",
        headers: { "x-user-id": superAdminId },
        body: {
          reason: "Xoá cứng thủ công sau 30 ngày hết hạn khôi phục",
          confirmName: `Sự kiện Hết Hạn Purge ${suffix}`,
        },
      }),
      { params: Promise.resolve({ id: eventToPurgeId }) }
    );
    expect(hardRes.status).toBe(200);
    const [afterPurge] = await db
      .select()
      .from(schema.events)
      .where(eq(schema.events.id, eventToPurgeId));
    expect(afterPurge).toBeUndefined();
  });
});
