import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import {
  GET as getSuperSettingsApi,
  PATCH as patchSuperSettingsApi,
} from "@/app/api/super/settings/route";
import {
  GET as getEventIntegrationApi,
  PATCH as patchEventIntegrationApi,
  POST as postEventIntegrationApi,
} from "@/app/api/admin/events/[id]/integration/route";
import { POST as postEventIntegrationTestApi } from "@/app/api/admin/events/[id]/integration/test/route";
import { POST as postRetryDeliveryApi } from "@/app/api/admin/integration-deliveries/[id]/retry/route";
import { dispatchDataPush } from "@/lib/integrations/push";
import { DEFAULT_CONSENT_TEXT_VERSION } from "@/lib/presets";
import { processJob } from "@/lib/jobs/worker";
import {
  getSystemSettings,
  invalidateSystemSettingsCache,
  isSystemDataPushEnabled,
} from "@/lib/super/system-settings";
import { registerAttendee } from "@/lib/registration/service";

function makeReq(
  url: string,
  options?: { method?: string; body?: any; headers?: Record<string, string> }
) {
  return new NextRequest(url, {
    method: options?.method || "GET",
    headers: {
      "content-type": "application/json",
      ...(options?.headers || {}),
    },
    body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
}

describe("GÓI U3 — Tích hợp đẩy dữ liệu (dataPushEnabled) & Cấu hình trường Bước 2", () => {
  const suffix = Date.now();
  const tenantId = randomUUID();
  const superAdminId = randomUUID();
  const adminUserId = randomUUID();
  const eventId = randomUUID();
  const agencyId = randomUUID();
  const attendeeTypeId = randomUUID();
  const queuedJobId = randomUUID();
  const queuedDeliveryId = randomUUID();
  const failedDeliveryId = randomUUID();
  const integrationId = randomUUID();

  let prevSaasEnabled: string | undefined;
  let initialDataPushEnabled = true;

  function superHeaders() {
    return {
      "x-user-id": superAdminId,
    };
  }

  function adminHeaders() {
    return {
      "x-user-id": adminUserId,
      "x-tenant-id": tenantId,
    };
  }

  beforeAll(async () => {
    prevSaasEnabled = process.env.SAAS_ENABLED;
    process.env.SAAS_ENABLED = "true";
    invalidateSystemSettingsCache();
    const initialSettings = await getSystemSettings();
    initialDataPushEnabled = initialSettings.operational.dataPushEnabled !== false;

    const startsAt = new Date(Date.now() + 5 * 86400000).toISOString();
    const endsAt = new Date(Date.now() + 5 * 86400000 + 3 * 3600000).toISOString();

    await db.insert(schema.tenants).values({
      id: tenantId,
      name: `U3 Tenant ${suffix}`,
      slug: `u3-tenant-${suffix}`,
      plan: "PREMIUM",
      status: "ACTIVE",
    });

    await db.insert(schema.users).values([
      {
        id: superAdminId,
        tenantId: null,
        name: "Super Admin U3",
        email: `super-u3-${suffix}@picity.vn`,
        role: "SUPER_ADMIN",
        isActive: true,
      },
      {
        id: adminUserId,
        tenantId,
        name: "Admin U3",
        email: `admin-u3-${suffix}@example.com`,
        role: "ADMIN",
        isActive: true,
      },
    ]);

    await db.insert(schema.events).values({
      id: eventId,
      tenantId,
      name: `Sự kiện Kiểm thử U3 ${suffix}`,
      slug: `u3-event-${suffix}`,
      startsAt,
      endsAt,
      location: "Nhà mẫu Skyview U3",
      registrationDeadline: startsAt,
      ticketPrefix: "U3T",
      status: "OPEN",
      createdBy: adminUserId,
      registrationMode: "OPEN",
      slotsEnabled: false,
      companionsEnabled: false,
      allowDuplicatePhone: false,
      consentConfig: {
        textVersion: DEFAULT_CONSENT_TEXT_VERSION,
        purposes: [
          {
            purposeKey: "PRIVACY_POLICY",
            label: "Xử lý dữ liệu sự kiện",
            required: true,
            text: "Đồng ý xử lý dữ liệu để tham dự sự kiện.",
          },
        ],
      },
    });

    await db.insert(schema.agencies).values({
      id: agencyId,
      tenantId,
      eventId,
      name: "Sàn Test U3",
      isActive: true,
    });

    await db.insert(schema.attendeeTypes).values({
      id: attendeeTypeId,
      tenantId,
      eventId,
      code: "KHACH_MOI",
      name: "Khách mời",
      colorHex: "#0A2969",
      publicSelectable: true,
      isActive: true,
    });

    await db.insert(schema.eventIntegrations).values({
      id: integrationId,
      tenantId,
      eventId,
      enabled: true,
      destinationUrl: "https://example.com/u3-webhook",
      events: ["REGISTRATION_CREATED", "REGISTRATION_APPROVED", "CHECKED_IN"],
      updatedBy: adminUserId,
    });

    await db.insert(schema.jobs).values({
      id: queuedJobId,
      tenantId,
      type: "PUSH_REGISTRATION",
      payload: {
        eventId,
        tenantId,
        eventKind: "TEST",
        dedupeKey: `u3-queued-job-${suffix}`,
      },
      dedupeKey: `u3-queued-job-${suffix}`,
      status: "QUEUED",
      attempts: 0,
    });

    await db.insert(schema.integrationDeliveries).values([
      {
        id: queuedDeliveryId,
        tenantId,
        eventId,
        integrationId,
        eventKind: "TEST",
        dedupeKey: `u3-queued-dlv-${suffix}`,
        status: "QUEUED",
        attempts: 0,
      },
      {
        id: failedDeliveryId,
        tenantId,
        eventId,
        integrationId,
        eventKind: "TEST",
        dedupeKey: `u3-failed-dlv-${suffix}`,
        status: "FAILED",
        attempts: 1,
        lastError: "HTTP 500",
      },
    ]);
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    // Always restore dataPushEnabled to original state so shared Dev DB stays clean
    await patchSuperSettingsApi(
      makeReq("http://localhost/api/super/settings", {
        method: "PATCH",
        headers: superHeaders(),
        body: { dataPushEnabled: initialDataPushEnabled },
      })
    ).catch(() => {});

    if (prevSaasEnabled === undefined) {
      delete process.env.SAAS_ENABLED;
    } else {
      process.env.SAAS_ENABLED = prevSaasEnabled;
    }

    await db
      .delete(schema.integrationDeliveries)
      .where(eq(schema.integrationDeliveries.tenantId, tenantId));
    await db.delete(schema.jobs).where(eq(schema.jobs.tenantId, tenantId));
    await db.delete(schema.eventIntegrations).where(eq(schema.eventIntegrations.tenantId, tenantId));
    await db.delete(schema.registrationConsents).where(eq(schema.registrationConsents.tenantId, tenantId));
    await db.delete(schema.registrations).where(eq(schema.registrations.tenantId, tenantId));
    await db.delete(schema.attendeeTypes).where(eq(schema.attendeeTypes.tenantId, tenantId));
    await db.delete(schema.agencies).where(eq(schema.agencies.tenantId, tenantId));
    await db.delete(schema.events).where(eq(schema.events.tenantId, tenantId));
    await db.delete(schema.auditLogs).where(eq(schema.auditLogs.actorUserId, superAdminId));
    await db.delete(schema.auditLogs).where(eq(schema.auditLogs.tenantId, tenantId));
    await db.delete(schema.users).where(eq(schema.users.id, adminUserId));
    await db.delete(schema.users).where(eq(schema.users.id, superAdminId));
    await db.delete(schema.tenants).where(eq(schema.tenants.id, tenantId));
    invalidateSystemSettingsCache();
  });

  it("U3.1: Super Admin master switch dataPushEnabled toggles globally, cancels queued jobs, blocks event push/enable, writes audit, and preserves per-event config on re-enable", async () => {
    // 1. Default GET returns dataPushEnabled === true
    const getRes1 = await getSuperSettingsApi(
      makeReq("http://localhost/api/super/settings", { headers: superHeaders() })
    );
    expect(getRes1.status).toBe(200);
    const getJson1 = await getRes1.json();
    expect(getJson1.dataPushEnabled).toBe(true);
    expect(getJson1.settings.operational.dataPushEnabled).toBe(true);

    // 2. Super Admin turns OFF dataPushEnabled = false -> writes system.config.change & cancels QUEUED jobs/deliveries
    const offRes = await patchSuperSettingsApi(
      makeReq("http://localhost/api/super/settings", {
        method: "PATCH",
        headers: superHeaders(),
        body: {
          operational: { dataPushEnabled: false },
        },
      })
    );
    expect(offRes.status).toBe(200);
    const offJson = await offRes.json();
    expect(offJson.dataPushEnabled).toBe(false);
    expect(offJson.settings.operational.dataPushEnabled).toBe(false);
    expect(await isSystemDataPushEnabled()).toBe(false);

    // Check audit log written for system.config.change
    const [latestAudit] = await db
      .select()
      .from(schema.auditLogs)
      .where(
        and(
          eq(schema.auditLogs.actorUserId, superAdminId),
          eq(schema.auditLogs.action, "system.config.change")
        )
      )
      .orderBy(desc(schema.auditLogs.createdAt))
      .limit(1);
    expect(latestAudit).toBeDefined();
    expect((latestAudit.detail as any)?.after?.operationalDefaults?.dataPushEnabled).toBe(false);

    // Check queued PUSH_REGISTRATION job & delivery were cancelled immediately
    const [cancelledJob] = await db
      .select()
      .from(schema.jobs)
      .where(eq(schema.jobs.id, queuedJobId))
      .limit(1);
    expect(cancelledJob.status).toBe("FAILED");
    expect(cancelledJob.lastError).toContain("Super Admin");

    const [cancelledDelivery] = await db
      .select()
      .from(schema.integrationDeliveries)
      .where(eq(schema.integrationDeliveries.id, queuedDeliveryId))
      .limit(1);
    expect(cancelledDelivery.status).toBe("FAILED");

    // 3. Per-event config is preserved in DB, GET tells Admin UI dataPushEnabled=false
    const evGetRes = await getEventIntegrationApi(
      makeReq(`http://localhost/api/admin/events/${eventId}/integration`, {
        headers: adminHeaders(),
      }),
      { params: Promise.resolve({ id: eventId }) }
    );
    expect(evGetRes.status).toBe(200);
    const evGetJson = await evGetRes.json();
    expect(evGetJson.dataPushEnabled).toBe(false);
    expect(evGetJson.integration.enabled).toBe(true); // preserved!

    // 4. Attempting to enable or test push at event level is blocked with 422
    const evPatchRes = await patchEventIntegrationApi(
      makeReq(`http://localhost/api/admin/events/${eventId}/integration`, {
        method: "PATCH",
        headers: adminHeaders(),
        body: { enabled: true, destinationUrl: "https://example.com/u3-webhook" },
      }),
      { params: Promise.resolve({ id: eventId }) }
    );
    expect(evPatchRes.status).toBe(422);
    const evPatchJson = await evPatchRes.json();
    expect(evPatchJson.error?.code).toBe("DATA_PUSH_DISABLED_BY_SUPER_ADMIN");
    expect(evPatchJson.error?.message).toBe("Tính năng đẩy dữ liệu đang tắt bởi Super Admin");

    const evPostRes = await postEventIntegrationApi(
      makeReq(`http://localhost/api/admin/events/${eventId}/integration`, {
        method: "POST",
        headers: adminHeaders(),
      }),
      { params: Promise.resolve({ id: eventId }) }
    );
    expect(evPostRes.status).toBe(422);

    const evTestRes = await postEventIntegrationTestApi(
      makeReq(`http://localhost/api/admin/events/${eventId}/integration/test`, {
        method: "POST",
        headers: adminHeaders(),
      }),
      { params: Promise.resolve({ id: eventId }) }
    );
    expect(evTestRes.status).toBe(422);

    const retryRes = await postRetryDeliveryApi(
      makeReq(`http://localhost/api/admin/integration-deliveries/${failedDeliveryId}/retry`, {
        method: "POST",
        headers: adminHeaders(),
      }),
      { params: Promise.resolve({ id: failedDeliveryId }) }
    );
    expect(retryRes.status).toBe(422);

    // 5. dispatchDataPush & worker do NOT call external fetch when disabled
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const pushDisabledRes = await dispatchDataPush({
      eventId,
      tenantId,
      eventKind: "TEST",
      dedupeKey: `u3-blocked-push-${suffix}`,
    });
    expect(pushDisabledRes.success).toBe(false);
    expect(pushDisabledRes.disabledBySuperAdmin).toBe(true);
    expect(pushDisabledRes.error).toBe("Tính năng đẩy dữ liệu đang tắt bởi Super Admin");
    expect(fetchSpy).not.toHaveBeenCalled();

    const [freshPushJob] = await db
      .insert(schema.jobs)
      .values({
        id: randomUUID(),
        tenantId,
        type: "PUSH_REGISTRATION",
        payload: {
          eventId,
          tenantId,
          eventKind: "TEST",
          dedupeKey: `u3-job-while-off-${suffix}`,
        },
        dedupeKey: `u3-job-while-off-${suffix}`,
        status: "QUEUED",
        attempts: 0,
      })
      .returning();

    const workerOutcome = await processJob(freshPushJob);
    expect(workerOutcome.status).toBe("FAILED");
    expect(fetchSpy).not.toHaveBeenCalled();

    // 6. Super Admin turns ON dataPushEnabled = true -> event-level config resumes automatically!
    const onRes = await patchSuperSettingsApi(
      makeReq("http://localhost/api/super/settings", {
        method: "PATCH",
        headers: superHeaders(),
        body: { dataPushEnabled: true },
      })
    );
    expect(onRes.status).toBe(200);
    expect(await isSystemDataPushEnabled()).toBe(true);

    fetchSpy.mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: true }), { status: 200 })
    );
    const pushRestoredRes = await dispatchDataPush({
      eventId,
      tenantId,
      eventKind: "TEST",
      dedupeKey: `u3-resumed-push-${suffix}`,
    });
    expect(pushRestoredRes.success).toBe(true);
    expect(pushRestoredRes.deliveryId).toBeTruthy();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    fetchSpy.mockRestore();

    // 7. Verify UI copy in SuperConsole, WizardStep3Templates, and Event Dashboard
    const superConsoleSrc = fs.readFileSync(
      path.join(process.cwd(), "components/super/super-console.tsx"),
      "utf8"
    );
    expect(superConsoleSrc).toContain("Đẩy dữ liệu ra ngoài");
    expect(superConsoleSrc).toContain(
      "Tắt thì dừng toàn bộ việc đẩy dữ liệu đăng ký/check-in ra hệ thống ngoài trên toàn hệ thống."
    );

    const step3Src = fs.readFileSync(
      path.join(process.cwd(), "components/admin/wizard-step3-templates.tsx"),
      "utf8"
    );
    expect(step3Src).toContain("Tính năng đẩy dữ liệu đang tắt bởi Super Admin");

    const dashboardSrc = fs.readFileSync(
      path.join(process.cwd(), "app/admin/events/[id]/dashboard/page.tsx"),
      "utf8"
    );
    expect(dashboardSrc).toContain("Tính năng đẩy dữ liệu đang tắt bởi Super Admin");
  });

  it("U3.2: Wizard Step 2 displays 2 clear field groups, 1-line explanations, toggles, guest preview button, avatar §6.3 note, and duplicate-phone toggle", async () => {
    const step2Src = fs.readFileSync(
      path.join(process.cwd(), "components/admin/wizard-step2-setup.tsx"),
      "utf8"
    );
    const tabsSrc = fs.readFileSync(
      path.join(process.cwd(), "components/admin/event-tabs-bar.tsx"),
      "utf8"
    );

    // 1. Sub-link in EventTabsBar settings
    expect(tabsSrc).toContain("Trường đăng ký");
    expect(tabsSrc).toContain("?step=2#wizard-step2-customfields");

    // 2. Two explicit field groups
    expect(step2Src).toContain("Trường bắt buộc (khoá, không tắt được)");
    expect(step2Src).toContain("Trường tuỳ chọn");

    // 3. All 4 locked fields present in Group 1 + optional fields in Group 2
    expect(step2Src).toContain('label: "Họ tên"');
    expect(step2Src).toContain('label: "Số điện thoại"');
    expect(step2Src).toContain('label: "Email"');
    expect(step2Src).toContain('label: "Sàn"');

    // 4. Controls + "Xem trên form khách" preview present in shared row renderer
    expect(step2Src).toContain("Bật/Tắt");
    expect(step2Src).toContain("Bắt buộc");
    expect(step2Src).toContain("Xem trên form khách");
    expect(step2Src).toContain("renderGuestFieldPreview");

    // 5. Avatar field explicitly explains its control over the guest form (§6.3)
    expect(step2Src).toContain("Ảnh đại diện khách mời");
    expect(step2Src).toContain("Điều khiển mục 'Ảnh đại diện của bạn' ở form khách");

    // 6. Duplicate phone toggle & explanation
    expect(step2Src).toContain("Cho phép 1 SĐT đăng ký nhiều lần");
    expect(step2Src).toContain(
      "Tắt: 1 SĐT chỉ đăng ký 1 lần, khách nhập trùng sẽ được cảnh báo ngay. Bật: cho phép đăng ký lại, tối đa 3 lần/SĐT."
    );

    // 7. Backend enforcement when requireAvatar is explicitly enabled vs default optional
    await db
      .update(schema.events)
      .set({
        formConfig: {
          requireAgency: true,
          requireSaleCode: false,
          avatarEnabled: true,
          requireAvatar: true,
          customFields: [
            { key: "cong_ty", label: "Công ty", type: "text", required: false, enabled: true },
          ],
        },
      })
      .where(eq(schema.events.id, eventId));

    const missingAvatarRes = await registerAttendee(`u3-event-${suffix}`, {
      fullName: "Nguyễn Văn U3",
      phone: "0912345678",
      email: `u3-guest-${suffix}@example.com`,
      agencyId,
      attendeeTypeId,
      consents: [{ purposeKey: "PRIVACY_POLICY", granted: true }],
    });
    expect(missingAvatarRes.success).toBe(false);
    expect(missingAvatarRes.statusCode).toBe(422);
    expect((missingAvatarRes as any).code).toBe("MISSING_AVATAR");

    // Disabled customField (enabled: false) + default optional avatar (requireAvatar: false) allows registration cleanly
    await db
      .update(schema.events)
      .set({
        formConfig: {
          requireAgency: true,
          requireSaleCode: false,
          avatarEnabled: true,
          requireAvatar: false,
          customFields: [
            { key: "cong_ty", label: "Công ty", type: "text", required: true, enabled: false },
          ],
        },
      })
      .where(eq(schema.events.id, eventId));

    const okWithDisabledCustomField = await registerAttendee(`u3-event-${suffix}`, {
      fullName: "Nguyễn Văn U3 Đạt",
      phone: "0912345679",
      email: `u3-guest2-${suffix}@example.com`,
      agencyId,
      attendeeTypeId,
      consents: [{ purposeKey: "PRIVACY_POLICY", granted: true }],
    });
    expect(okWithDisabledCustomField.success).toBe(true);
    expect(okWithDisabledCustomField.statusCode).toBe(201);
  });
});
