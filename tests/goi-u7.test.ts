import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { NextRequest } from "next/server";
import { eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { invalidateHostCache } from "@/lib/saas/host";
import { createAdminEvent, getAdminEvent } from "@/lib/admin/events";
import { registerAttendee } from "@/lib/registration/service";

import { GET as getHealthRoute } from "@/app/api/super/health/route";
import { POST as postBulkApproveRoute } from "@/app/api/super/registrations/bulk-approve/route";
import { POST as postBulkRejectRoute } from "@/app/api/super/registrations/bulk-reject/route";
import { GET as getSecurityEventsRoute } from "@/app/api/super/security-events/route";
import { GET as getSnapshotsRoute, POST as postSnapshotsRoute } from "@/app/api/super/snapshots/route";
import { POST as postPreviewRestoreRoute } from "@/app/api/super/snapshots/[id]/preview-restore/route";
import { POST as postRestoreSnapshotRoute } from "@/app/api/super/snapshots/[id]/restore/route";
import { POST as postAdminRequestRestoreRoute } from "@/app/api/admin/snapshots/request-restore/route";
import { GET as getRestoreRequestsRoute } from "@/app/api/super/restore-requests/route";
import { POST as postResolveRestoreRequestRoute } from "@/app/api/super/restore-requests/[id]/resolve/route";
import { GET as getSuperDsrRoute, POST as postSuperDsrRoute } from "@/app/api/super/data-subject-requests/route";
import { PATCH as patchSuperDsrRoute } from "@/app/api/super/data-subject-requests/[id]/route";
import { GET as getActionItemsRoute } from "@/app/api/super/action-items/route";
import { GET as getAlertsRoute } from "@/app/api/super/alerts/route";
import { POST as postAckAlertRoute } from "@/app/api/super/alerts/[id]/acknowledge/route";
import { GET as getAlertRulesRoute, PATCH as patchAlertRulesRoute } from "@/app/api/super/alert-rules/route";
import { GET as getAdminMyDataRoute } from "@/app/api/admin/my-data/route";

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

describe("GÓI U7 — Sức khỏe Hệ thống, Thao tác hàng loạt, Security Log, Snapshot/Restore, DSR & Cảnh báo (§28.7–§28.14)", () => {
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  let superAdminId = "";
  let tenantAId = "";
  let tenantBId = "";
  let adminAId = "";
  let adminBId = "";
  let eventAId = "";
  let reg1Id = "";
  let reg2Id = "";
  let snapshotAId = "";
  let restoreReqId = "";
  let dsrId = "";

  const origSaas = process.env.SAAS_ENABLED;

  beforeAll(async () => {
    process.env.SAAS_ENABLED = "true";
    invalidateHostCache();

    const [sa] = await db
      .insert(schema.users)
      .values({
        tenantId: null,
        name: `SA U7 ${suffix}`,
        email: `sa-u7-${suffix}@example.com`,
        role: "SUPER_ADMIN",
        isActive: true,
        inviteState: "ACCEPTED",
      })
      .returning();
    superAdminId = sa.id;

    const [tA] = await db
      .insert(schema.tenants)
      .values({
        name: `Tenant A U7 ${suffix}`,
        slug: `ta-u7-${suffix}`,
        status: "ACTIVE",
        plan: "STANDARD",
      })
      .returning();
    tenantAId = tA.id;

    const [tB] = await db
      .insert(schema.tenants)
      .values({
        name: `Tenant B U7 ${suffix}`,
        slug: `tb-u7-${suffix}`,
        status: "ACTIVE",
        plan: "STANDARD",
      })
      .returning();
    tenantBId = tB.id;

    const [uA] = await db
      .insert(schema.users)
      .values({
        tenantId: tenantAId,
        name: "Admin A U7",
        email: `admin-a-u7-${suffix}@example.com`,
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
        name: "Admin B U7",
        email: `admin-b-u7-${suffix}@example.com`,
        role: "ADMIN",
        isActive: true,
        inviteState: "ACCEPTED",
      })
      .returning();
    adminBId = uB.id;

    const ev = await createAdminEvent(tenantAId, adminAId, {
      name: `Sự kiện U7 ${suffix}`,
      slug: `su-kien-u7-${suffix}`,
      location: "TP. Hồ Chí Minh",
      startsAt: new Date(Date.now() + 86400 * 1000).toISOString(),
      endsAt: new Date(Date.now() + 2 * 86400 * 1000).toISOString(),
      registrationMode: "APPROVAL",
      status: "OPEN",
      ticketPrefix: "U7",
    });
    eventAId = ev.id;

    const fullEv = await getAdminEvent(tenantAId, ev.id);

    const r1 = await registerAttendee(ev.slug, {
      fullName: "Nguyễn Văn Một U7",
      phone: "0901112233",
      email: `khach1-u7-${suffix}@example.com`,
      agencyId: fullEv!.agencies[0].id,
      attendeeTypeId: fullEv!.attendeeTypes[0].id,
      consents: [{ purposeKey: "PRIVACY_POLICY", granted: true }],
    });
    if (!r1.success) throw new Error(`r1 failed: ${r1.message}`);
    reg1Id = r1.registrationId;

    const r2 = await registerAttendee(ev.slug, {
      fullName: "Trần Thị Hai U7",
      phone: "0904445566",
      email: `khach2-u7-${suffix}@example.com`,
      agencyId: fullEv!.agencies[0].id,
      attendeeTypeId: fullEv!.attendeeTypes[0].id,
      consents: [{ purposeKey: "PRIVACY_POLICY", granted: true }],
    });
    if (!r2.success) throw new Error(`r2 failed: ${r2.message}`);
    reg2Id = r2.registrationId;
  });

  afterAll(async () => {
    try {
      await db.delete(schema.dataSubjectRequests).where(inArray(schema.dataSubjectRequests.tenantId, [tenantAId, tenantBId]));
      await db.delete(schema.restoreRequests).where(inArray(schema.restoreRequests.tenantId, [tenantAId, tenantBId]));
      await db.delete(schema.dataSnapshots).where(inArray(schema.dataSnapshots.tenantId, [tenantAId, tenantBId]));
      await db.delete(schema.registrationConsents).where(inArray(schema.registrationConsents.tenantId, [tenantAId, tenantBId]));
      await db.delete(schema.emailLogs).where(inArray(schema.emailLogs.tenantId, [tenantAId, tenantBId]));
      await db.delete(schema.jobs).where(inArray(schema.jobs.tenantId, [tenantAId, tenantBId]));
      await db.delete(schema.registrations).where(inArray(schema.registrations.tenantId, [tenantAId, tenantBId]));
      await db.delete(schema.events).where(inArray(schema.events.tenantId, [tenantAId, tenantBId]));
      await db.delete(schema.auditLogs).where(inArray(schema.auditLogs.tenantId, [tenantAId, tenantBId]));
      await db.delete(schema.users).where(inArray(schema.users.id, [superAdminId, adminAId, adminBId]));
      await db.delete(schema.tenants).where(inArray(schema.tenants.id, [tenantAId, tenantBId]));
    } finally {
      process.env.SAAS_ENABLED = origSaas;
      invalidateHostCache();
    }
  });

  it("U7-1: GET /api/super/health trả 6 dịch vụ, DB block, jobs/email 24h, uptime 30d & chặn non-superadmin", async () => {
    const unauth = await getHealthRoute(
      makeReq("http://localhost/api/super/health", {
        headers: { "x-user-id": adminAId },
      })
    );
    expect([403, 404]).toContain(unauth.status);

    const res = await getHealthRoute(
      makeReq("http://localhost/api/super/health", {
        headers: { "x-user-id": superAdminId },
      })
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data.services.length).toBe(6);
    const payos = json.data.services.find((s: any) => s.key === "PAYOS");
    expect(payos?.status).toBe("NOT_CONFIGURED");
    expect(json.data.database.topTables.length).toBeGreaterThan(0);
    expect(json.data.uptime30d.days.length).toBe(30);
  });

  it("U7-2: Bulk approve & bulk reject đăng ký tối đa 100 dòng, trả kết quả từng dòng", async () => {
    const overLimit = Array.from({ length: 101 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`);
    const badRes = await postBulkApproveRoute(
      makeReq("http://localhost/api/super/registrations/bulk-approve", {
        method: "POST",
        headers: { "x-user-id": superAdminId },
        body: { registrationIds: overLimit },
      })
    );
    expect(badRes.status).toBe(400);

    const appRes = await postBulkApproveRoute(
      makeReq("http://localhost/api/super/registrations/bulk-approve", {
        method: "POST",
        headers: { "x-user-id": superAdminId },
        body: { registrationIds: [reg1Id] },
      })
    );
    expect(appRes.status).toBe(200);
    const appJson = await appRes.json();
    expect(appJson.data.succeeded).toBe(1);

    const rejRes = await postBulkRejectRoute(
      makeReq("http://localhost/api/super/registrations/bulk-reject", {
        method: "POST",
        headers: { "x-user-id": superAdminId },
        body: { registrationIds: [reg2Id], reason: "Không đủ điều kiện tham dự U7" },
      })
    );
    expect(rejRes.status).toBe(200);
    const rejJson = await rejRes.json();
    expect(rejJson.data.succeeded).toBe(1);
  });

  it("U7-3: GET /api/super/security-events hỗ trợ phân trang 20 dòng & xuất Excel", async () => {
    const res = await getSecurityEventsRoute(
      makeReq("http://localhost/api/super/security-events?page=1&pageSize=20", {
        headers: { "x-user-id": superAdminId },
      })
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(Array.isArray(json.data.items)).toBe(true);
    expect(json.data.pageSize).toBe(20);

    const xlsxRes = await getSecurityEventsRoute(
      makeReq("http://localhost/api/super/security-events?format=xlsx", {
        headers: { "x-user-id": superAdminId },
      })
    );
    expect(xlsxRes.status).toBe(200);
    expect(xlsxRes.headers.get("content-type")).toContain("spreadsheetml.sheet");
  });

  it("U7-4: Chụp snapshot mã hóa, xem trước khôi phục, khôi phục đăng ký đã xóa mềm & luồng yêu cầu khôi phục", async () => {
    const snapRes = await postSnapshotsRoute(
      makeReq("http://localhost/api/super/snapshots", {
        method: "POST",
        headers: { "x-user-id": superAdminId },
        body: { tenantId: tenantAId },
      })
    );
    expect(snapRes.status).toBe(201);
    const snapJson = await snapRes.json();
    snapshotAId = snapJson.data.id;

    // Soft-delete reg1Id
    await db
      .update(schema.registrations)
      .set({ deletedAt: new Date().toISOString() })
      .where(eq(schema.registrations.id, reg1Id));

    // Preview restore
    const prevRes = await postPreviewRestoreRoute(
      makeReq(`http://localhost/api/super/snapshots/${snapshotAId}/preview-restore`, {
        method: "POST",
        headers: { "x-user-id": superAdminId },
        body: {},
      }),
      { params: Promise.resolve({ id: snapshotAId }) }
    );
    expect(prevRes.status).toBe(200);
    const prevJson = await prevRes.json();
    expect(prevJson.data.registrationsSoftDeletedInDb).toBeGreaterThanOrEqual(1);

    // Execute restore
    const restRes = await postRestoreSnapshotRoute(
      makeReq(`http://localhost/api/super/snapshots/${snapshotAId}/restore`, {
        method: "POST",
        headers: { "x-user-id": superAdminId },
        body: { reason: "Test khôi phục U7" },
      }),
      { params: Promise.resolve({ id: snapshotAId }) }
    );
    expect(restRes.status).toBe(200);
    const [regCheck] = await db
      .select({ deletedAt: schema.registrations.deletedAt })
      .from(schema.registrations)
      .where(eq(schema.registrations.id, reg1Id));
    expect(regCheck.deletedAt).toBeNull();

    // Tenant A requests restore -> Super Admin approves
    const reqRes = await postAdminRequestRestoreRoute(
      makeReq("http://localhost/api/admin/snapshots/request-restore", {
        method: "POST",
        headers: { "x-user-id": adminAId },
        body: {
          scope: "TENANT",
          snapshotId: snapshotAId,
          reason: "Nhân viên xóa nhầm dữ liệu đăng ký",
        },
      })
    );
    expect(reqRes.status).toBe(201);
    const reqJson = await reqRes.json();
    restoreReqId = reqJson.data.id;

    const listReqRes = await getRestoreRequestsRoute(
      makeReq(`http://localhost/api/super/restore-requests?tenantId=${tenantAId}`, {
        headers: { "x-user-id": superAdminId },
      })
    );
    expect(listReqRes.status).toBe(200);

    const resolveRes = await postResolveRestoreRequestRoute(
      makeReq(`http://localhost/api/super/restore-requests/${restoreReqId}/resolve`, {
        method: "POST",
        headers: { "x-user-id": superAdminId },
        body: { action: "APPROVE" },
      }),
      { params: Promise.resolve({ id: restoreReqId }) }
    );
    expect(resolveRes.status).toBe(200);
    const resolveJson = await resolveRes.json();
    expect(resolveJson.data.request.status).toBe("DONE");

    const listSnapsRes = await getSnapshotsRoute(
      makeReq(`http://localhost/api/super/snapshots?tenantId=${tenantAId}`, {
        headers: { "x-user-id": superAdminId },
      })
    );
    expect(listSnapsRes.status).toBe(200);
  });

  it("U7-5: Tạo DSR hạn 30 ngày, quá hạn nổi KHẨN trong action-items, hoàn tất DELETE DSR xóa bản ghi", async () => {
    const createRes = await postSuperDsrRoute(
      makeReq("http://localhost/api/super/data-subject-requests", {
        method: "POST",
        headers: { "x-user-id": superAdminId },
        body: {
          tenantId: tenantAId,
          registrationId: reg2Id,
          requesterName: "Trần Thị Hai U7",
          requesterContact: "0904445566",
          type: "DELETE",
          detail: "Yêu cầu xóa dữ liệu cá nhân theo Luật 91/2025",
        },
      })
    );
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()).data;
    dsrId = created.id;

    // Backdate dueAt to verify overdue KHAN item
    await db
      .update(schema.dataSubjectRequests)
      .set({ dueAt: new Date(Date.now() - 86400 * 1000).toISOString() })
      .where(eq(schema.dataSubjectRequests.id, dsrId));

    const actionsRes = await getActionItemsRoute(
      makeReq("http://localhost/api/super/action-items", {
        headers: { "x-user-id": superAdminId },
      })
    );
    const actionsJson = await actionsRes.json();
    const overdueItem = (actionsJson.items || []).find(
      (i: any) => i.sourceType === "DSR_OVERDUE" && i.id === `dsr_overdue_${dsrId}`
    );
    expect(overdueItem?.priority).toBe("KHAN");

    // Complete DSR (DELETE -> hard delete registration)
    const doneRes = await patchSuperDsrRoute(
      makeReq(`http://localhost/api/super/data-subject-requests/${dsrId}`, {
        method: "PATCH",
        headers: { "x-user-id": superAdminId },
        body: { status: "DONE", note: "Đã xóa dữ liệu theo yêu cầu" },
      }),
      { params: Promise.resolve({ id: dsrId }) }
    );
    expect(doneRes.status).toBe(200);

    const listDsrRes = await getSuperDsrRoute(
      makeReq(`http://localhost/api/super/data-subject-requests?tenantId=${tenantAId}`, {
        headers: { "x-user-id": superAdminId },
      })
    );
    expect(listDsrRes.status).toBe(200);
  });

  it("U7-6: 8 quy tắc cảnh báo chủ động (§28.12 gồm SPAM_COMPLAINT_DETECTED), đánh giá cảnh báo & acknowledge", async () => {
    const rulesRes = await getAlertRulesRoute(
      makeReq("http://localhost/api/super/alert-rules", {
        headers: { "x-user-id": superAdminId },
      })
    );
    expect(rulesRes.status).toBe(200);
    const rulesJson = await rulesRes.json();
    expect(rulesJson.data.rules.length).toBe(8);
    expect(rulesJson.data.rules.some((r: any) => r.key === "SPAM_COMPLAINT_DETECTED")).toBe(true);

    const patchRes = await patchAlertRulesRoute(
      makeReq("http://localhost/api/super/alert-rules", {
        method: "PATCH",
        headers: { "x-user-id": superAdminId },
        body: {
          rules: [{ key: "JOB_BACKLOG", enabled: true, threshold: 25 }],
        },
      })
    );
    expect(patchRes.status).toBe(200);

    const alertsRes = await getAlertsRoute(
      makeReq("http://localhost/api/super/alerts", {
        headers: { "x-user-id": superAdminId },
      })
    );
    expect(alertsRes.status).toBe(200);

    const ackRes = await postAckAlertRoute(
      makeReq("http://localhost/api/super/alerts/alert_test_u7/acknowledge", {
        method: "POST",
        headers: { "x-user-id": superAdminId },
      }),
      { params: Promise.resolve({ id: "alert_test_u7" }) }
    );
    expect(ackRes.status).toBe(200);
  });

  it("§28.14: Tenant Admin 'Dữ liệu của tôi' cô lập chặt theo tenantId", async () => {
    const resA = await getAdminMyDataRoute(
      makeReq("http://localhost/api/admin/my-data", {
        headers: { "x-user-id": adminAId },
      })
    );
    expect(resA.status).toBe(200);
    const jsonA = await resA.json();
    expect(jsonA.data.tenantId).toBe(tenantAId);
    expect(jsonA.data.snapshots.some((s: any) => s.id === snapshotAId)).toBe(true);

    const resB = await getAdminMyDataRoute(
      makeReq("http://localhost/api/admin/my-data", {
        headers: { "x-user-id": adminBId },
      })
    );
    expect(resB.status).toBe(200);
    const jsonB = await resB.json();
    expect(jsonB.data.tenantId).toBe(tenantBId);
    expect(jsonB.data.snapshots.some((s: any) => s.id === snapshotAId)).toBe(false);
    expect(jsonB.data.dataSubjectRequests.some((d: any) => d.id === dsrId)).toBe(false);
  });
});
