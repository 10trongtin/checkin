import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { createAdminEvent, getAdminEvent, updateAdminEvent } from "@/lib/admin/events";
import { getPublicEventData, registerAttendee } from "@/lib/registration/service";
import { verifyAndCheckIn, manualLookup, walkInRegisterAndCheckIn } from "@/lib/checkin/service";
import { getLcdState, getLatestLcdWelcomeSnapshot } from "@/lib/lcd/service";
import { lcdBus } from "@/lib/lcd/events";
import { GET as getCheckinContextApi } from "@/app/api/checkin/context/route";
import { POST as postEventTestEmailApi } from "@/app/api/admin/events/[id]/test-email/route";
import * as emailSettingsLib from "@/lib/admin/email-settings";

function readRepoFile(...parts: string[]): string {
  return fs.readFileSync(path.join(process.cwd(), ...parts), "utf8");
}

function makeAuthReq(
  url: string,
  userId: string,
  tenantId: string,
  init?: { method?: string; body?: string }
): NextRequest {
  const headers: Record<string, string> = {
    "x-user-id": userId,
    "x-tenant-id": tenantId,
  };
  if (init?.body) headers["content-type"] = "application/json";
  return new NextRequest(url, {
    method: init?.method || "GET",
    headers,
    body: init?.body,
  });
}

describe("GÓI S2 — 22 BT fixes (21 BTs from Lenh_Sua_BT + BT-79)", () => {
  const tenantSlug = `s2-test-tenant-${Date.now()}`;
  let tenantId: string;
  let adminUserId: string;
  let eventId: string;
  let eventSlug: string;
  let agencyId: string;
  let attendeeTypeSaleId: string;

  beforeAll(async () => {
    process.env.ALLOW_HEADER_AUTH_BYPASS_FOR_TESTS = "true";

    const [tenant] = await db
      .insert(schema.tenants)
      .values({
        name: "Tenant Gói S2",
        slug: tenantSlug,
        status: "ACTIVE",
        plan: "INTERNAL",
      })
      .returning();
    tenantId = tenant.id;

    const [admin] = await db
      .insert(schema.users)
      .values({
        tenantId,
        email: `admin-s2-${Date.now()}@picity.vn`,
        name: "Admin S2",
        role: "ADMIN",
        isActive: true,
      })
      .returning();
    adminUserId = admin.id;

    const startsAt = new Date(Date.now() + 2 * 24 * 3600 * 1000).toISOString();
    const endsAt = new Date(Date.now() + 2 * 24 * 3600 * 1000 + 3 * 3600 * 1000).toISOString();

    const created = await createAdminEvent(tenantId, adminUserId, {
      name: "[S2 TEST] Sự Kiện Ra Mắt",
      location: "Nhà mẫu Picity Sky Park, TP.HCM",
      startsAt,
      endsAt,
      capacity: 100,
      presetKey: "SU_KIEN_MO",
      registrationMode: "OPEN",
      slotsEnabled: false,
      companionsEnabled: false,
      formConfig: {
        requireAgency: true,
        requireSaleCode: false,
        showRemainingCapacity: true,
        submitLabel: "Xác nhận tham dự ngay",
        customFields: [],
      },
      agencies: ["Sàn S2 Test"],
    });
    eventId = created.id;
    eventSlug = created.slug;

    // Seed a historical inactive/orphaned slot row even though slotsEnabled=false (for BT-06 check)
    await db.insert(schema.eventTimeSlots).values({
      tenantId,
      eventId,
      label: "Ca lịch sử cũ",
      startsAt,
      endsAt,
      capacity: 50,
      isActive: true,
      sortOrder: 1,
    });

    const [ag] = await db
      .select()
      .from(schema.agencies)
      .where(eq(schema.agencies.eventId, eventId))
      .limit(1);
    agencyId = ag.id;

    const [at] = await db
      .select()
      .from(schema.attendeeTypes)
      .where(eq(schema.attendeeTypes.eventId, eventId))
      .limit(1);
    attendeeTypeSaleId = at.id;

    await updateAdminEvent(tenantId, adminUserId, eventId, {
      status: "OPEN",
      lcdConfig: {
        welcomeDurationSeconds: 12,
        standbyMessage: "Chào mừng Quý khách S2",
        showStandbyStats: true,
        showRecentCheckins: true,
        confirmAssignReceptionistLater: true,
      },
    });
  });

  afterAll(async () => {
    if (tenantId) {
      await db.delete(schema.emailLogs).where(eq(schema.emailLogs.tenantId, tenantId));
      await db
        .delete(schema.registrationConsents)
        .where(eq(schema.registrationConsents.tenantId, tenantId));
      await db.delete(schema.jobs).where(eq(schema.jobs.tenantId, tenantId));
      await db.delete(schema.registrations).where(eq(schema.registrations.tenantId, tenantId));
      await db.delete(schema.eventTimeSlots).where(eq(schema.eventTimeSlots.tenantId, tenantId));
      await db.delete(schema.attendeeTypes).where(eq(schema.attendeeTypes.tenantId, tenantId));
      await db.delete(schema.agencies).where(eq(schema.agencies.tenantId, tenantId));
      await db.delete(schema.auditLogs).where(eq(schema.auditLogs.tenantId, tenantId));
      await db.delete(schema.emailSettings).where(eq(schema.emailSettings.tenantId, tenantId));
      await db.delete(schema.events).where(eq(schema.events.tenantId, tenantId));
      await db.delete(schema.users).where(eq(schema.users.tenantId, tenantId));
      await db.delete(schema.tenants).where(eq(schema.tenants.id, tenantId));
    }
  });

  it("BT-03, BT-10 & BT-53: Public form defaults to 'Đăng ký & Nhận thiệp mời', forces explicit attendeeType choice without fake blue dot, and honors submitLabel + showRemainingCapacity", async () => {
    const pub = await getPublicEventData(eventSlug);
    expect(pub?.formConfig?.submitLabel).toBe("Xác nhận tham dự ngay");
    expect(pub?.formConfig?.showRemainingCapacity).toBe(true);
    expect(pub?.event.capacityLeft).toBe(100);

    const formSrc = readRepoFile("components", "registration-form.tsx");
    const landingSrc = readRepoFile("app", "e", "[eventSlug]", "page.tsx");
    const step2Src = readRepoFile("components", "admin", "wizard-step2-setup.tsx");

    // BT-03 default button label & BT-53 custom label/capacity toggle
    expect(formSrc).toContain('"Đăng ký & Nhận thiệp mời"');
    expect(formSrc).toContain("formConfig?.submitLabel");
    expect(formSrc).toContain("formConfig?.showRemainingCapacity");
    expect(formSrc).toContain('data-testid="form-capacity-left-banner"');
    expect(landingSrc).toContain('data-testid="landing-capacity-left"');
    expect(step2Src).toContain("Hiển thị số chỗ còn lại");
    expect(step2Src).toContain("Nhãn nút gửi form đăng ký");

    // BT-10: attendeeTypeId starts empty, uses role="radio" aria-checked={isSelected}, no unconditional colored dot
    expect(formSrc).toContain("const [attendeeTypeId, setAttendeeTypeId] = useState(\"\")");
    expect(formSrc).toContain('role="radiogroup"');
    expect(formSrc).toContain("aria-checked={isSelected}");
  });

  it("BT-06 & BT-79 & BT-19: /api/checkin/context returns startsAt, endsAt, location, registered+checkedIn totals, and omits historical timeSlots when slotsEnabled=false", async () => {
    const req = makeAuthReq(
      `http://localhost:3000/api/checkin/context?eventId=${eventId}`,
      adminUserId,
      tenantId
    );
    const res = await getCheckinContextApi(req);
    expect(res.status).toBe(200);
    const json = await res.json();

    // BT-79 event metadata
    expect(json.event?.name).toBe("[S2 TEST] Sự Kiện Ra Mắt");
    expect(json.event?.location).toBe("Nhà mẫu Picity Sky Park, TP.HCM");
    expect(json.event?.startsAt).toBeTruthy();
    expect(json.event?.endsAt).toBeTruthy();

    // BT-06 walk-in timeSlots omitted when slotsEnabled=false even if historical rows exist
    expect(json.event?.slotsEnabled).toBe(false);
    expect(json.timeSlots).toEqual([]);

    // BT-19 counter
    expect(typeof json.stats?.registered).toBe("number");
    expect(typeof json.stats?.checkedIn).toBe("number");
  });

  it("BT-16, BT-17, BT-18, BT-20 & BT-79 UI: Reception page displays event info, wide desktop camera, X / Y counter, holds INVALID until tap, shows avatar + status badge", async () => {
    const checkinSrc = readRepoFile("app", "checkin", "[eventId]", "page.tsx");

    // BT-79 header event banner
    expect(checkinSrc).toContain('data-testid="checkin-event-name"');
    expect(checkinSrc).toContain('data-testid="checkin-event-meta"');

    // BT-19 counter + loading guard
    expect(checkinSrc).toContain("Đã check-in:");
    expect(checkinSrc).toContain("/ Tổng đăng ký:");
    expect(checkinSrc).toContain("Đang tải số liệu…");

    // BT-20 larger responsive desktop camera container
    expect(checkinSrc).toContain('maxWidth: "1080px"');
    expect(checkinSrc).toContain('height: "min(62vh, 580px)"');

    // BT-16 hold INVALID (only SUCCESS calls scheduleResultAutoHide)
    expect(checkinSrc).toContain('if (data.result === "SUCCESS") {\r\n          scheduleResultAutoHide();');
    expect(checkinSrc).toContain(
      'lastResult.result === "SUCCESS"\r\n              ? "Tự động quay lại quét tiếp sau 2 giây (chạm màn hình để đóng ngay)"\r\n              : "Chạm màn hình để đóng và quét tiếp"'
    );

    // BT-17 & BT-18 avatars and status badge
    expect(checkinSrc).toContain('data-testid="checkin-result-avatar"');
    expect(checkinSrc).toContain('data-testid="manual-lookup-avatar"');
    expect(checkinSrc).toContain('data-testid="manual-lookup-status"');
  });

  it("BT-17, BT-18, BT-26 & BT-27 integration: Check-in exposes receptionAvatarUrl, manualLookup returns avatarUrl+status, LCD welcome carries real ticketCode (••••4 chars), and standby carries metadata/stats/recentCheckins/standbyMessage", async () => {
    const reg = await registerAttendee(eventSlug, {
      fullName: "Khách S2 Kiểm Tra",
      phone: "0988777666",
      email: "khach.s2@example.com",
      agencyId,
      attendeeTypeId: attendeeTypeSaleId,
      avatarUrl: "/api/public/uploads/avatar?path=t/s2-avatar.png",
      consents: [
        { purposeKey: "EVENT_PROCESSING", granted: true },
        { purposeKey: "LCD_DISPLAY", granted: false },
        { purposeKey: "MARKETING", granted: false },
      ],
    });
    expect(reg.success).toBe(true);
    if (!reg.success || reg.status !== "REGISTERED") {
      throw new Error("Expected REGISTERED result with ticketCode");
    }

    // BT-18: Manual lookup before check-in shows REGISTERED status + avatarUrl
    const beforeLookup = await manualLookup({
      eventId,
      tenantId,
      ticketCode: reg.ticketCode,
    });
    expect(beforeLookup.found).toBe(true);
    expect(beforeLookup.registration?.status).toBe("REGISTERED");
    expect(beforeLookup.registration?.avatarUrl).toBe("/api/public/uploads/avatar?path=t/s2-avatar.png");

    // Verify & check-in
    const checkedIn = await verifyAndCheckIn({
      ticketCode: reg.ticketCode,
      eventId,
      tenantId,
      checkedInBy: adminUserId,
    });
    expect(checkedIn.result).toBe("SUCCESS");
    // BT-17: Receptionist gets guest's photo even when LCD_DISPLAY consent is false; LCD public avatarUrl remains null (§25.9)
    expect(checkedIn.receptionAvatarUrl).toBe("/api/public/uploads/avatar?path=t/s2-avatar.png");
    expect(checkedIn.avatarUrl).toBeNull();

    // BT-27: Broadcast message + getLcdState + getLatestLcdWelcomeSnapshot carry real ticketCode
    const expectedTail = reg.ticketCode.replace(/-/g, "").toUpperCase().slice(-4);
    const busActive = lcdBus.getActiveWelcome(eventId, 12);
    expect(busActive?.ticketCode).toBe(reg.ticketCode);
    expect(busActive?.ticketCode?.replace(/-/g, "").slice(-4)).toBe(expectedTail);

    const lcdState = await getLcdState(eventId, undefined, (await db.select().from(schema.events).where(eq(schema.events.id, eventId)))[0]);
    expect(lcdState?.event.standbyMessage).toBe("Chào mừng Quý khách S2");
    expect(lcdState?.event.showStandbyStats).toBe(true);
    expect(lcdState?.event.showRecentCheckins).toBe(true);
    expect(lcdState?.stats.checkedIn).toBeGreaterThanOrEqual(1);
    expect(lcdState?.recentCheckins.length).toBeGreaterThanOrEqual(1);

    // Clear in-memory bus to verify serverless DB fallback snapshot also carries ticketCode (BT-27)
    lcdBus.clearWelcome(eventId, reg.registrationId);
    const fallbackSnap = await getLatestLcdWelcomeSnapshot(eventId, 12);
    expect(fallbackSnap?.ticketCode).toBe(reg.ticketCode);
  });

  it("BT-25, BT-26 UI, BT-30, BT-32, BT-33, BT-34, BT-35, BT-36, BT-37, BT-38 & BT-50: LCD standby UI, single 'Mở màn chào' button, Wizard Step 1-5 & /admin quick nav contracts", async () => {
    const lcdSrc = readRepoFile("app", "lcd", "[eventId]", "page.tsx");
    const wizardSrc = readRepoFile("components", "admin", "event-wizard.tsx");
    const step3Src = readRepoFile("components", "admin", "wizard-step3-templates.tsx");
    const newPageSrc = readRepoFile("app", "admin", "events", "new", "page.tsx");
    const adminOverviewSrc = readRepoFile("app", "admin", "page.tsx");
    const dashboardSrc = readRepoFile("app", "admin", "events", "[id]", "dashboard", "page.tsx");

    // BT-26 LCD standby elements
    expect(lcdSrc).toContain('data-testid="lcd-idle-meta"');
    expect(lcdSrc).toContain('data-testid="lcd-standby-message"');
    expect(lcdSrc).toContain('data-testid="lcd-standby-stats"');
    expect(lcdSrc).toContain('data-testid="lcd-recent-checkins"');

    // BT-25 Single Mở màn chào on dashboard & wizard step 4 (only EventTabsBar renders lcd-open)
    expect(dashboardSrc).not.toContain("lcd-open");
    expect(wizardSrc).not.toContain("lcd-open");
    expect(dashboardSrc).toContain("Màn hình chào LCD");

    // BT-30 Auto-generated read-only fields, advanced ticketPrefix, startsAt->deadline sync
    expect(wizardSrc).toContain("Thông số kỹ thuật hệ thống tự sinh");
    expect(wizardSrc).toContain("!deadlineManuallyEdited");

    // BT-32 Step 3 Email preview, test send button & skip gate
    expect(step3Src).toContain('data-testid="step3-email-preview"');
    expect(step3Src).toContain("Gửi thử cho tôi");
    expect(step3Src).toContain("Bỏ qua — dùng cấu hình Email hiện tại");
    expect(step3Src).toContain("step3Blocker");

    // BT-33 LCD terminology
    expect(wizardSrc).toContain("Mã mở màn hình chào");
    expect(wizardSrc).not.toContain("Màn hình chào TV tại sảnh (LCD)");
    expect(wizardSrc).not.toContain("chỉ hiển thị mã TV");

    // BT-34 Persisted confirmAssignReceptionistLater + BT-50 DB hydration
    const evView = await getAdminEvent(tenantId, eventId);
    expect((evView?.event?.lcdConfig as any)?.confirmAssignReceptionistLater).toBe(true);
    expect(evView?.event?.registrationMode).toBe("OPEN");
    expect(evView?.event?.slotsEnabled).toBe(false);
    expect(evView?.event?.companionsEnabled).toBe(false);

    // BT-35 Step 5 explicit missing items list & honest green checks
    expect(wizardSrc).toContain('data-testid="step5-missing-list"');
    expect(wizardSrc).toContain("Còn thiếu ({allMissingItems.length}");

    // BT-36 /admin/events/new?step=N honored
    expect(newPageSrc).toContain("searchParams");
    expect(newPageSrc).toContain("initialStep={initialStep}");
    expect(wizardSrc).toContain('data-testid="wizard-new-step-notice"');

    // BT-37 /admin quick action "Màn hình chào LCD" -> /wizard?step=4
    expect(adminOverviewSrc).toContain("Màn hình chào LCD");
    expect(adminOverviewSrc).toContain('setPickerMode("lcd")');
    expect(adminOverviewSrc).toContain("/wizard?step=4");
  });

  it("BT-32 failed email rule: POST /api/admin/events/[id]/test-email rejects/does not falsely mark TESTED when provider fails, and marks TESTED only on success", async () => {
    // 1. Invalid target email -> 400
    const badReq = makeAuthReq(
      `http://localhost:3000/api/admin/events/${eventId}/test-email`,
      adminUserId,
      tenantId,
      {
        method: "POST",
        body: JSON.stringify({ toEmail: "khong-hop-le" }),
      }
    );
    const badRes = await postEventTestEmailApi(badReq, { params: Promise.resolve({ id: eventId }) });
    expect(badRes.status).toBe(400);

    // 2. Provider failure -> success: false, does NOT mark TESTED in DB
    const spyFail = vi
      .spyOn(emailSettingsLib, "testSendEmail")
      .mockResolvedValueOnce({ success: false, message: "SMTP connection refused" });
    const req = makeAuthReq(
      `http://localhost:3000/api/admin/events/${eventId}/test-email`,
      adminUserId,
      tenantId,
      {
        method: "POST",
        body: JSON.stringify({ toEmail: "admin-s2@picity.vn" }),
      }
    );
    const res = await postEventTestEmailApi(req, { params: Promise.resolve({ id: eventId }) });
    spyFail.mockRestore();

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(false);

    const [evAfterFail] = await db
      .select({ invitationConfig: schema.events.invitationConfig })
      .from(schema.events)
      .where(eq(schema.events.id, eventId))
      .limit(1);
    expect((evAfterFail?.invitationConfig as any)?.emailCheckState?.status).not.toBe("TESTED");

    // 3. Real success -> persists emailCheckState = { status: "TESTED" }
    const spyOk = vi
      .spyOn(emailSettingsLib, "testSendEmail")
      .mockResolvedValueOnce({ success: true, message: "Đã gửi thử thành công" });
    const okReq = makeAuthReq(
      `http://localhost:3000/api/admin/events/${eventId}/test-email`,
      adminUserId,
      tenantId,
      {
        method: "POST",
        body: JSON.stringify({ toEmail: "admin-s2@picity.vn" }),
      }
    );
    const okRes = await postEventTestEmailApi(okReq, { params: Promise.resolve({ id: eventId }) });
    spyOk.mockRestore();

    expect(okRes.status).toBe(200);
    const okJson = await okRes.json();
    expect(okJson.success).toBe(true);
    expect(okJson.emailCheckState?.status).toBe("TESTED");

    const [evAfterOk] = await db
      .select({ invitationConfig: schema.events.invitationConfig })
      .from(schema.events)
      .where(eq(schema.events.id, eventId))
      .limit(1);
    expect((evAfterOk?.invitationConfig as any)?.emailCheckState?.status).toBe("TESTED");
  });
});
