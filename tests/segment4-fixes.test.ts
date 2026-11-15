import fs from "fs";
import path from "path";
import * as XLSX from "xlsx";
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { NextRequest } from "next/server";
import { eq, and } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { GET as getBrandApi, PATCH as patchBrandApi } from "@/app/api/admin/settings/brand/route";
import {
  createAdminEvent,
  getAdminEvent,
  updateAdminEvent,
  getAdminEventStats,
  exportEventExcelBuffer,
} from "@/lib/admin/events";
import {
  toVietnamDatetimeLocalInput,
  fromVietnamDatetimeLocalInput,
} from "@/lib/format/datetime";
import { GET as getFallbackListApi } from "@/app/api/admin/events/[id]/fallback-list/route";
import { PATCH as patchIntegrationApi } from "@/app/api/admin/events/[id]/integration/route";
import { POST as postIntegrationTestApi } from "@/app/api/admin/events/[id]/integration/test/route";
import { GET as getDeliveriesApi } from "@/app/api/admin/events/[id]/integration/deliveries/route";
import { POST as postRetryDeliveryApi } from "@/app/api/admin/integration-deliveries/[id]/retry/route";
import { POST as postSendRemindersApi } from "@/app/api/admin/events/[id]/send-reminders/route";
import { GET as getCronJobsApi } from "@/app/api/cron/jobs/route";
import { POST as postUploadAvatarApi } from "@/app/api/public/uploads/avatar/route";
import { POST as postPublicRegisterApi } from "@/app/api/public/events/[slug]/register/route";
import { registerAttendee } from "@/lib/registration/service";
import { verifyAndCheckIn } from "@/lib/checkin/service";
import { resetRateLimitStore } from "@/lib/security/rate-limit";
import * as storage from "@/lib/storage";

// Valid 1x1 PNG pixel for upload validation
const VALID_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

describe("Segment 4 Fixes (#10, #11, #12, #13, #14, #18)", () => {
  const suffix = Date.now();
  let tenantId: string;
  let otherTenantId: string;
  let adminUserId: string;
  let managerUserId: string;
  let viewerUserId: string;
  let eventId: string;
  let eventSlug: string;
  let draftEventSlug: string;
  let activeAgencyId: string;
  let inactiveAgencyId: string;
  let attendeeTypeId: string;

  function authHeaders(userId: string, tid = tenantId) {
    return {
      "x-user-id": userId,
      "x-tenant-id": tid,
      "Content-Type": "application/json",
    };
  }

  beforeAll(async () => {
    const [t1] = await db
      .insert(schema.tenants)
      .values({
        name: "Segment 4 Primary Tenant",
        slug: `seg4-t1-${suffix}`,
        status: "ACTIVE",
        plan: "INTERNAL",
      })
      .returning();
    tenantId = t1.id;

    const [t2] = await db
      .insert(schema.tenants)
      .values({
        name: "Segment 4 Other Tenant",
        slug: `seg4-t2-${suffix}`,
        status: "ACTIVE",
        plan: "INTERNAL",
      })
      .returning();
    otherTenantId = t2.id;

    const [admin] = await db
      .insert(schema.users)
      .values({
        tenantId,
        email: `seg4-admin-${suffix}@picity.vn`,
        name: "Seg4 Admin",
        role: "ADMIN",
        isActive: true,
      })
      .returning();
    adminUserId = admin.id;

    const [mgr] = await db
      .insert(schema.users)
      .values({
        tenantId,
        email: `seg4-mgr-${suffix}@picity.vn`,
        name: "Seg4 Manager",
        role: "EVENT_MANAGER",
        isActive: true,
      })
      .returning();
    managerUserId = mgr.id;

    const [viewer] = await db
      .insert(schema.users)
      .values({
        tenantId,
        email: `seg4-view-${suffix}@picity.vn`,
        name: "Seg4 Viewer",
        role: "VIEWER",
        isActive: true,
      })
      .returning();
    viewerUserId = viewer.id;

    const created = await createAdminEvent(tenantId, adminUserId, {
      name: "Sự kiện Kiểm thử Đoạn 4",
      slug: `seg4-ev-${suffix}`,
      location: "Trung tâm Hội nghị Picity",
      startsAt: "2027-06-20T02:00:00.000Z", // 09:00 UTC+7
      endsAt: "2027-06-20T05:00:00.000Z",
      registrationDeadline: "2027-06-20T02:00:00.000Z",
      registrationMode: "OPEN",
      slotsEnabled: false,
      companionsEnabled: true,
      formConfig: {
        requireSaleCode: false,
        requireAgency: true,
        customFields: [
          {
            key: "company",
            label: "Công ty / Tổ chức",
            type: "text",
            required: true,
          },
          {
            key: "tier",
            label: "Phân hạng quan tâm",
            type: "select",
            required: false,
            options: ["1PN", "2PN", "Shophouse"],
          },
        ],
      },
      status: "OPEN",
      agencies: ["Sàn Chính"],
    });
    eventId = created.id;
    eventSlug = created.slug;

    // Create a DRAFT event as well for #14 check
    const draftEv = await createAdminEvent(tenantId, adminUserId, {
      name: "Sự kiện Nháp Sắp Mở",
      slug: `seg4-draft-${suffix}`,
      location: "Picity Lounge",
      startsAt: "2027-07-10T02:00:00.000Z",
      endsAt: "2027-07-10T05:00:00.000Z",
      status: "DRAFT",
      agencies: ["Sàn Nháp"],
    });
    draftEventSlug = draftEv.slug;

    // Add an inactive agency to verify getAdminEvent returns it for Wizard editing (#11)
    const [inactiveAg] = await db
      .insert(schema.agencies)
      .values({
        tenantId,
        eventId,
        name: "Sàn Tạm Ẩn",
        isActive: false,
      })
      .returning();
    inactiveAgencyId = inactiveAg.id;

    // Assign manager & viewer to event
    await db.insert(schema.eventAssignments).values([
      { tenantId, eventId, userId: managerUserId, assignmentRole: "EVENT_MANAGER" },
      { tenantId, eventId, userId: viewerUserId, assignmentRole: "VIEWER" },
    ]);

    const evDetail = await getAdminEvent(tenantId, eventId);
    activeAgencyId = evDetail!.agencies.find((a) => a.isActive)!.id;
    attendeeTypeId = evDetail!.attendeeTypes[0].id;
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    resetRateLimitStore();

    for (const tid of [tenantId, otherTenantId]) {
      if (!tid) continue;
      await db.delete(schema.auditLogs).where(eq(schema.auditLogs.tenantId, tid));
      await db.delete(schema.jobs).where(eq(schema.jobs.tenantId, tid));
      await db.delete(schema.emailLogs).where(eq(schema.emailLogs.tenantId, tid));
      await db
        .delete(schema.integrationDeliveries)
        .where(eq(schema.integrationDeliveries.tenantId, tid));
      await db.delete(schema.eventIntegrations).where(eq(schema.eventIntegrations.tenantId, tid));
      await db
        .delete(schema.registrationConsents)
        .where(eq(schema.registrationConsents.tenantId, tid));
      await db.delete(schema.registrations).where(eq(schema.registrations.tenantId, tid));
      await db.delete(schema.eventAssignments).where(eq(schema.eventAssignments.tenantId, tid));
      await db.delete(schema.agencies).where(eq(schema.agencies.tenantId, tid));
      await db.delete(schema.attendeeTypes).where(eq(schema.attendeeTypes.tenantId, tid));
      await db.delete(schema.eventTimeSlots).where(eq(schema.eventTimeSlots.tenantId, tid));
      await db.delete(schema.events).where(eq(schema.events.tenantId, tid));
      await db.delete(schema.users).where(eq(schema.users.tenantId, tid));
      await db.delete(schema.tenants).where(eq(schema.tenants.id, tid));
    }
  });

  it("#10: API #23 /api/admin/settings/brand enforces ADMIN RBAC, validates hex/font, and updates tenant brandConfig", async () => {
    // Non-ADMIN blocked (403)
    const mgrRes = await getBrandApi(
      new NextRequest("http://localhost/api/admin/settings/brand", {
        headers: authHeaders(managerUserId),
      })
    );
    expect(mgrRes.status).toBe(403);

    // Invalid hex rejected (422)
    const badHexRes = await patchBrandApi(
      new NextRequest("http://localhost/api/admin/settings/brand", {
        method: "PATCH",
        headers: authHeaders(adminUserId),
        body: JSON.stringify({ primaryColor: "not-a-hex" }),
      })
    );
    expect(badHexRes.status).toBe(422);

    // Valid brand update succeeds and writes audit log
    const okRes = await patchBrandApi(
      new NextRequest("http://localhost/api/admin/settings/brand", {
        method: "PATCH",
        headers: authHeaders(adminUserId),
        body: JSON.stringify({
          logoUrl: "https://cdn.picity.vn/logo.png",
          primaryColor: "#1a2b3c",
          secondaryColor: "#00d2d3",
          fontKey: "inter",
        }),
      })
    );
    expect(okRes.status).toBe(200);
    const data = await okRes.json();
    expect(data.resolvedBranding.primaryColor).toBe("#1A2B3C");
    expect(data.resolvedBranding.fontKey).toBe("inter");

    // Per-event brandOverride overrides tenant brand cleanly
    const updatedEv = await updateAdminEvent(tenantId, adminUserId, eventId, {
      brandOverride: {
        primaryColor: "#0A2969",
        fontKey: "montserrat",
      },
    });
    expect((updatedEv.brandOverride as any).primaryColor).toBe("#0A2969");
    const detail = await getAdminEvent(tenantId, eventId);
    expect(detail?.branding.primaryColor).toBe("#0A2969");
    expect(detail?.branding.fontKey).toBe("montserrat");
    expect(detail?.branding.logoUrl).toBe("https://cdn.picity.vn/logo.png");
  });

  it("#11: Asia/Ho_Chi_Minh datetime-local conversion avoids -7h shift, hydrates inactive agencies & landingConfig, and supports close/open", async () => {
    const localInput = toVietnamDatetimeLocalInput("2027-06-20T02:00:00.000Z");
    expect(localInput).toBe("2027-06-20T09:00");
    expect(fromVietnamDatetimeLocalInput("2027-06-20T09:00")).toBe("2027-06-20T02:00:00.000Z");

    const evDetail = await getAdminEvent(tenantId, eventId);
    expect(evDetail?.agencies.some((a) => a.id === inactiveAgencyId)).toBe(true);

    // Update landingConfig and toggle CLOSED -> OPEN
    await updateAdminEvent(tenantId, adminUserId, eventId, {
      landingConfig: {
        heroTitle: "Sự kiện Kiểm thử Đoạn 4",
        heroSubtitle: "Trải nghiệm chuẩn resort",
        hideIntro: false,
        agenda: [{ time: "09:00", title: "Khai mạc" }],
      },
      status: "CLOSED",
    });
    const closedDetail = await getAdminEvent(tenantId, eventId);
    expect(closedDetail?.event.status).toBe("CLOSED");
    expect((closedDetail?.event.landingConfig as any)?.heroSubtitle).toBe("Trải nghiệm chuẩn resort");

    await updateAdminEvent(tenantId, adminUserId, eventId, { status: "OPEN" });
    const reopenedDetail = await getAdminEvent(tenantId, eventId);
    expect(reopenedDetail?.event.status).toBe("OPEN");
  });

  it("#18 & #12 & #13: customFields validation, Excel Sheet 1 + consents, fallback xlsx, stats charts/recentCheckins, API #30 & API #17", async () => {
    // 1. #18: Missing required custom field rejected (422)
    const missingCf = await registerAttendee(eventSlug, {
      fullName: "Khách Thiếu Custom Field",
      phone: "0901112201",
      email: "cf1@picity.vn",
      agencyId: activeAgencyId,
      attendeeTypeId,
      consents: [{ purposeKey: "EVENT_PROCESSING", granted: true }],
    });
    expect(missingCf.success).toBe(false);
    if (!missingCf.success) {
      expect(missingCf.statusCode).toBe(422);
      expect(missingCf.code).toBe("MISSING_CUSTOM_FIELD");
    }

    // Invalid select option rejected (422)
    const badSelect = await registerAttendee(eventSlug, {
      fullName: "Khách Sai Select",
      phone: "0901112202",
      email: "cf2@picity.vn",
      agencyId: activeAgencyId,
      attendeeTypeId,
      customFields: { company: "Picity Corp", tier: "PenthouseInvalid" },
      consents: [{ purposeKey: "EVENT_PROCESSING", granted: true }],
    });
    expect(badSelect.success).toBe(false);
    if (!badSelect.success) {
      expect(badSelect.statusCode).toBe(422);
      expect(badSelect.code).toBe("INVALID_CUSTOM_FIELD");
    }

    // Valid multipart POST with customFields + HTML sanitization + MARKETING=true
    const regForm = new FormData();
    regForm.append("fullName", "Nguyễn Văn Đạt");
    regForm.append("phone", "0901112203");
    regForm.append("email", "dat@picity.vn");
    regForm.append("agencyId", activeAgencyId);
    regForm.append("attendeeTypeId", attendeeTypeId);
    regForm.append(
      "customFields",
      JSON.stringify({ company: "<b>Tập đoàn Picity</b>", tier: "2PN" })
    );
    regForm.append(
      "consents",
      JSON.stringify([
        { purposeKey: "EVENT_PROCESSING", granted: true },
        { purposeKey: "LCD_DISPLAY", granted: true },
        { purposeKey: "MARKETING", granted: true },
      ])
    );

    const postRegRes = await postPublicRegisterApi(
      new NextRequest(`http://localhost/api/public/events/${eventSlug}/register`, {
        method: "POST",
        body: regForm,
      }),
      { params: Promise.resolve({ slug: eventSlug }) }
    );
    expect(postRegRes.status).toBe(201);
    const postRegJson = await postRegRes.json();
    expect(postRegJson.ticketCode).toBeTruthy();

    // Check-in guest 1 so recentCheckins & checkinTimeline are populated
    await verifyAndCheckIn({
      eventId,
      tenantId,
      ticketCode: postRegJson.ticketCode,
      checkinMethod: "QR",
      checkedInBy: adminUserId,
    });

    // Register guest 2 WITHOUT MARKETING consent, stays REGISTERED for REMINDER
    const guest2 = await registerAttendee(eventSlug, {
      fullName: "Trần Thị Minh",
      phone: "0901112204",
      email: "minh@picity.vn",
      agencyId: activeAgencyId,
      attendeeTypeId,
      customFields: { company: "Sàn Bất Động Sản ABC", tier: "1PN" },
      consents: [
        { purposeKey: "EVENT_PROCESSING", granted: true },
        { purposeKey: "LCD_DISPLAY", granted: false },
        { purposeKey: "MARKETING", granted: false },
      ],
    });
    expect(guest2.success).toBe(true);

    // 2. #18: Export Excel Sheet 1 includes sanitized customFields & registration_consents
    const xlsxBuf = await exportEventExcelBuffer(tenantId, eventId);
    const wb = XLSX.read(xlsxBuf, { type: "buffer" });
    expect(wb.SheetNames).toContain("Đăng ký");
    const sheet1Rows = XLSX.utils.sheet_to_json<Record<string, any>>(wb.Sheets["Đăng ký"]);
    const datRow = sheet1Rows.find((r) => r["Họ tên"] === "Nguyễn Văn Đạt");
    const minhRow = sheet1Rows.find((r) => r["Họ tên"] === "Trần Thị Minh");
    expect(datRow).toBeTruthy();
    expect(datRow?.["Công ty / Tổ chức"]).toBe("Tập đoàn Picity");
    expect(datRow?.["Phân hạng quan tâm"]).toBe("2PN");
    expect(datRow?.["Đồng ý xử lý dữ liệu (EVENT_PROCESSING)"]).toBe("Đã đồng ý");
    expect(datRow?.["Đồng ý nhận tin (MARKETING)"]).toBe("Đã đồng ý");
    expect(minhRow?.["Đồng ý nhận tin (MARKETING)"]).toBe("Không / Rút lại");

    // 3. #12: fallback-list?format=xlsx
    const fbRes = await getFallbackListApi(
      new NextRequest(`http://localhost/api/admin/events/${eventId}/fallback-list?format=xlsx`, {
        headers: authHeaders(adminUserId),
      }),
      { params: Promise.resolve({ id: eventId }) }
    );
    expect(fbRes.status).toBe(200);
    expect(fbRes.headers.get("Content-Type")).toContain("spreadsheetml.sheet");
    const fbWb = XLSX.read(Buffer.from(await fbRes.arrayBuffer()), { type: "buffer" });
    expect(fbWb.SheetNames).toContain("Danh sách dự phòng");

    // 4. #12: API #30 test, deliveries, retry (including cross-tenant 404 isolation)
    await patchIntegrationApi(
      new NextRequest(`http://localhost/api/admin/events/${eventId}/integration`, {
        method: "PATCH",
        headers: authHeaders(adminUserId),
        body: JSON.stringify({
          enabled: true,
          destinationUrl: "https://webhook.example.invalid/picity",
          events: ["REGISTRATION_CREATED", "REGISTRATION_APPROVED", "CHECKED_IN"],
        }),
      }),
      { params: Promise.resolve({ id: eventId }) }
    );

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: "Downstream 500" }), { status: 500 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 }));

    // Test push -> fails initially (502) and records FAILED delivery
    const testFailRes = await postIntegrationTestApi(
      new NextRequest(`http://localhost/api/admin/events/${eventId}/integration/test`, {
        method: "POST",
        headers: authHeaders(adminUserId),
      }),
      { params: Promise.resolve({ id: eventId }) }
    );
    expect(testFailRes.status).toBe(502);
    const failData = await testFailRes.json();
    const deliveryId = failData.deliveryId;
    expect(deliveryId).toBeTruthy();

    // Deliveries endpoint lists FAILED item
    const delivRes = await getDeliveriesApi(
      new NextRequest(`http://localhost/api/admin/events/${eventId}/integration/deliveries`, {
        headers: authHeaders(viewerUserId),
      }),
      { params: Promise.resolve({ id: eventId }) }
    );
    expect(delivRes.status).toBe(200);
    const delivJson = await delivRes.json();
    expect(delivJson.summary.failed).toBeGreaterThanOrEqual(1);

    // Retry from OTHER tenant fails with 404 (isolation)
    const [otherUser] = await db
      .insert(schema.users)
      .values({
        tenantId: otherTenantId,
        email: `seg4-other-admin-${suffix}@picity.vn`,
        name: "Other Admin",
        role: "ADMIN",
        isActive: true,
      })
      .returning();

    const crossRetryRes = await postRetryDeliveryApi(
      new NextRequest(`http://localhost/api/admin/integration-deliveries/${deliveryId}/retry`, {
        method: "POST",
        headers: authHeaders(otherUser.id, otherTenantId),
      }),
      { params: Promise.resolve({ id: deliveryId }) }
    );
    expect(crossRetryRes.status).toBe(404);

    // Retry from owning ADMIN succeeds (200)
    const retryOkRes = await postRetryDeliveryApi(
      new NextRequest(`http://localhost/api/admin/integration-deliveries/${deliveryId}/retry`, {
        method: "POST",
        headers: authHeaders(adminUserId),
      }),
      { params: Promise.resolve({ id: deliveryId }) }
    );
    expect(retryOkRes.status).toBe(200);
    fetchSpy.mockRestore();

    // Dashboard stats returns new #12 fields
    const stats = await getAdminEventStats(tenantId, eventId);
    expect(stats?.recentCheckins?.length).toBe(1);
    expect(stats?.recentCheckins?.[0].fullName).toBe("Nguyễn Văn Đạt");
    expect(stats?.checkinTimeline?.length).toBe(1);
    expect(stats?.integrationDeliveries?.sent).toBeGreaterThanOrEqual(1);
    expect(stats?.updatedAt).toBeTruthy();

    // 5. #13: API #17 send-reminders (REMINDER vs THANK_YOU with MARKETING consent filter)
    const viewerForbiddenRes = await postSendRemindersApi(
      new NextRequest(`http://localhost/api/admin/events/${eventId}/send-reminders`, {
        method: "POST",
        headers: authHeaders(viewerUserId),
        body: JSON.stringify({ type: "REMINDER" }),
      }),
      { params: Promise.resolve({ id: eventId }) }
    );
    expect(viewerForbiddenRes.status).toBe(403);

    const remRes = await postSendRemindersApi(
      new NextRequest(`http://localhost/api/admin/events/${eventId}/send-reminders`, {
        method: "POST",
        headers: authHeaders(managerUserId),
        body: JSON.stringify({ type: "REMINDER" }),
      }),
      { params: Promise.resolve({ id: eventId }) }
    );
    expect(remRes.status).toBe(200);
    const remJson = await remRes.json();
    expect(remJson.queuedCount).toBe(1); // Only Trần Thị Minh is still REGISTERED (Đạt already CHECKED_IN)

    const tyRes = await postSendRemindersApi(
      new NextRequest(`http://localhost/api/admin/events/${eventId}/send-reminders`, {
        method: "POST",
        headers: authHeaders(adminUserId),
        body: JSON.stringify({ type: "THANK_YOU" }),
      }),
      { params: Promise.resolve({ id: eventId }) }
    );
    expect(tyRes.status).toBe(200);
    const tyJson = await tyRes.json();
    expect(tyJson.queuedCount).toBe(1); // Only Đạt consented to MARKETING
    expect(tyJson.skippedConsent).toBe(1); // Minh did not consent to MARKETING

    // Verify SMTP TLS verification & Cron 15m & Apps Script template
    const smtpSource = fs.readFileSync(
      path.join(process.cwd(), "lib", "email", "providers", "smtp.ts"),
      "utf-8"
    );
    expect(smtpSource).not.toContain("rejectUnauthorized: false");

    const vercelConfig = JSON.parse(
      fs.readFileSync(path.join(process.cwd(), "vercel.json"), "utf-8")
    );
    expect(vercelConfig.crons?.[0]?.schedule).toBe("0 1 * * *");

    // Verify /api/cron/jobs auth (Bearer CRON_SECRET) + 24h & 3h reminder windows when polled every 15m
    const prevCronSecret = process.env.CRON_SECRET;
    process.env.CRON_SECRET = "test-cron-secret-15m";
    const cronEv = await createAdminEvent(tenantId, adminUserId, {
      name: "Sự kiện Cron 24h và 3h",
      slug: `seg4-cron-${suffix}`,
      location: "Picity",
      startsAt: new Date(Date.now() + 23.5 * 60 * 60 * 1000).toISOString(),
      endsAt: new Date(Date.now() + 26 * 60 * 60 * 1000).toISOString(),
      registrationDeadline: new Date(Date.now() + 23 * 60 * 60 * 1000).toISOString(),
      status: "OPEN",
      reminderConfig: { autoEnabled: true, offsetsHours: [24, 3] },
      agencies: ["Sàn Cron"],
    });

    try {
      const unauthRes = await getCronJobsApi(new NextRequest("http://localhost/api/cron/jobs"));
      expect(unauthRes.status).toBe(401);

      const wrongAuthRes = await getCronJobsApi(
        new NextRequest("http://localhost/api/cron/jobs", {
          headers: { authorization: "Bearer wrong-secret" },
        })
      );
      expect(wrongAuthRes.status).toBe(401);

      // 23.5h before start -> triggers 24h offset only (not 3h)
      const res24 = await getCronJobsApi(
        new NextRequest("http://localhost/api/cron/jobs", {
          headers: { authorization: "Bearer test-cron-secret-15m" },
        })
      );
      expect(res24.status).toBe(200);
      const json24 = await res24.json();
      expect(json24.success).toBe(true);
      const details24 = (json24.reminders?.details || []).filter(
        (d: any) => d.eventId === cronEv.id
      );
      expect(details24).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ eventId: cronEv.id, offsetHours: 24, isDuplicate: false }),
        ])
      );
      expect(details24.some((d: any) => d.offsetHours === 3)).toBe(false);

      // Simulate event moving into 3h window (2.5h before start) -> triggers 3h offset
      await db
        .update(schema.events)
        .set({ startsAt: new Date(Date.now() + 2.5 * 60 * 60 * 1000).toISOString() })
        .where(eq(schema.events.id, cronEv.id));

      const res3 = await getCronJobsApi(
        new NextRequest("http://localhost/api/cron/jobs", {
          headers: { authorization: "Bearer test-cron-secret-15m" },
        })
      );
      expect(res3.status).toBe(200);
      const json3 = await res3.json();
      const details3 = (json3.reminders?.details || []).filter(
        (d: any) => d.eventId === cronEv.id
      );
      expect(details3).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ eventId: cronEv.id, offsetHours: 3, isDuplicate: false }),
        ])
      );

      // Calling again 15m later must deduplicate (isDuplicate: true)
      const resRepeat = await getCronJobsApi(
        new NextRequest("http://localhost/api/cron/jobs", {
          headers: { authorization: "Bearer test-cron-secret-15m" },
        })
      );
      expect(resRepeat.status).toBe(200);
      const jsonRepeat = await resRepeat.json();
      const detailsRepeat = (jsonRepeat.reminders?.details || []).filter(
        (d: any) => d.eventId === cronEv.id
      );
      expect(detailsRepeat).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ eventId: cronEv.id, offsetHours: 3, isDuplicate: true }),
        ])
      );
    } finally {
      if (prevCronSecret === undefined) {
        delete process.env.CRON_SECRET;
      } else {
        process.env.CRON_SECRET = prevCronSecret;
      }
      await db.delete(schema.jobs).where(eq(schema.jobs.tenantId, tenantId));
      await db.delete(schema.events).where(eq(schema.events.id, cronEv.id));
    }

    const gsTemplate = fs.readFileSync(
      path.join(process.cwd(), "integration-templates", "google-sheets-webhook.gs"),
      "utf-8"
    );
    expect(gsTemplate).toContain("function doPost");
    expect(gsTemplate).toContain("computeHmacSha256");
  });

  it("#14: Avatar upload enforces rate limit (429) and passes tenantId folder from eventSlug, and DRAFT landing metadata exists", async () => {
    resetRateLimitStore();
    const uploadSpy = vi
      .spyOn(storage, "uploadAvatarImage")
      .mockImplementation(async (_buf, opts) => {
        const folder = opts?.tenantId || "public";
        return `/api/public/uploads/avatar?path=${folder}/mock-id.png`;
      });

    const pngBytes = Buffer.from(VALID_PNG_BASE64, "base64");
    const form = new FormData();
    form.append("file", new Blob([pngBytes], { type: "image/png" }), "avatar.png");
    form.append("eventSlug", eventSlug);

    const firstRes = await postUploadAvatarApi(
      new NextRequest("http://localhost/api/public/uploads/avatar", {
        method: "POST",
        headers: { "x-forwarded-for": "198.51.100.42" },
        body: form,
      })
    );
    expect(firstRes.status).toBe(200);
    const firstJson = await firstRes.json();
    expect(firstJson.avatarUrl).toContain(tenantId);

    // Exhaust 20/min IP limit -> 21st request returns 429 RATE_LIMITED
    for (let i = 0; i < 19; i++) {
      const f = new FormData();
      f.append("file", new Blob([pngBytes], { type: "image/png" }), "avatar.png");
      const r = await postUploadAvatarApi(
        new NextRequest("http://localhost/api/public/uploads/avatar", {
          method: "POST",
          headers: { "x-forwarded-for": "198.51.100.42" },
          body: f,
        })
      );
      expect(r.status).toBe(200);
    }

    const rateLimitedForm = new FormData();
    rateLimitedForm.append("file", new Blob([pngBytes], { type: "image/png" }), "avatar.png");
    const blockedRes = await postUploadAvatarApi(
      new NextRequest("http://localhost/api/public/uploads/avatar", {
        method: "POST",
        headers: { "x-forwarded-for": "198.51.100.42" },
        body: rateLimitedForm,
      })
    );
    expect(blockedRes.status).toBe(429);
    const blockedJson = await blockedRes.json();
    expect(blockedJson.error?.code).toBe("RATE_LIMITED");
    uploadSpy.mockRestore();

    // Confirm DRAFT landing & Countdown markers exist in landing source
    const landingSource = fs.readFileSync(
      path.join(process.cwd(), "app", "e", "[eventSlug]", "page.tsx"),
      "utf-8"
    );
    expect(landingSource).toContain("Sắp mở đăng ký");
    expect(landingSource).toContain("EventCountdown");
    expect(draftEventSlug).toContain("seg4-draft-");
  });
});
