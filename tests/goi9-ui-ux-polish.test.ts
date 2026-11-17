import { describe, it, expect, beforeAll, afterAll } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { GET as openLcdApi } from "@/app/api/admin/events/[id]/lcd-open/route";
import {
  POST as rotateLcdTokenApi,
  DELETE as revokeLcdTokenApi,
} from "@/app/api/admin/events/[id]/lcd-token/route";
import { GET as lcdStateApi } from "@/app/api/lcd/[eventId]/state/route";
import { GET as checkinContextApi } from "@/app/api/checkin/context/route";
import { POST as walkInApi } from "@/app/api/checkin/walk-in/route";
import { generateAndHashLcdToken } from "@/lib/lcd/service";
import { LCD_PREVIEW_COOKIE_NAME } from "@/lib/lcd/preview-cookie";

function makeAuthReq(
  url: string,
  userId: string,
  tenantId: string,
  init?: { method?: string; body?: string; cookieHeader?: string }
): NextRequest {
  const headers: Record<string, string> = {
    "x-user-id": userId,
    "x-tenant-id": tenantId,
  };
  if (init?.body) headers["content-type"] = "application/json";
  if (init?.cookieHeader) headers["cookie"] = init.cookieHeader;
  return new NextRequest(url, {
    method: init?.method || "GET",
    headers,
    body: init?.body,
  });
}

describe("SPEC v3 GÓI 9 — Sửa UI/UX (9a–9e): LCD Preview, Wizard, Form, Lễ tân & Dashboard", () => {
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  let tenantId = "";
  let adminUserId = "";
  let receptionistUserId = "";
  let eventId = "";
  let agencyId = "";
  let attendeeTypeId = "";
  let initialTokenHash = "";

  beforeAll(async () => {
    process.env.ALLOW_HEADER_AUTH_BYPASS_FOR_TESTS = "true";

    const [tenant] = await db
      .insert(schema.tenants)
      .values({
        name: `Goi9 Tenant ${suffix}`,
        slug: `goi9-t-${suffix}`,
        plan: "STANDARD",
        contactName: "Admin Goi9",
        contactPhone: "0909998877",
        contactEmail: `admin-${suffix}@picity.vn`,
      })
      .returning();
    tenantId = tenant.id;

    const [admin] = await db
      .insert(schema.users)
      .values({
        tenantId,
        name: "Admin Goi9",
        email: `admin-${suffix}@picity.vn`,
        role: "ADMIN",
        isActive: true,
        inviteState: "ACCEPTED",
      })
      .returning();
    adminUserId = admin.id;

    const [recep] = await db
      .insert(schema.users)
      .values({
        tenantId,
        name: "Recep Goi9",
        email: `recep-${suffix}@picity.vn`,
        role: "RECEPTIONIST",
        isActive: true,
        inviteState: "ACCEPTED",
      })
      .returning();
    receptionistUserId = recep.id;

    const issued = generateAndHashLcdToken();
    initialTokenHash = issued.tokenHash;

    const [ev] = await db
      .insert(schema.events)
      .values({
        tenantId,
        name: `Sự kiện Gói 9 ${suffix}`,
        slug: `su-kien-goi9-${suffix}`,
        location: "Sales Gallery Picity Sky Park",
        startsAt: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
        endsAt: new Date(Date.now() + 28 * 3600 * 1000).toISOString(),
        registrationDeadline: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
        ticketPrefix: "G9",
        createdBy: adminUserId,
        status: "OPEN",
        presetKey: "SU_KIEN_MO",
        registrationMode: "OPEN",
        slotsEnabled: false,
        companionsEnabled: false,
        lcdConfig: {
          tokenHash: initialTokenHash,
          tokenRotatedAt: new Date().toISOString(),
          standbyMessage: "Chào mừng Quý khách",
          welcomeDurationSeconds: 10,
        },
        consentConfig: {
          textVersion: "1.0",
          purposes: [
            {
              purposeKey: "EVENT_PROCESSING",
              label: "Đồng ý xử lý dữ liệu sự kiện",
              required: true,
            },
          ],
        },
      })
      .returning();
    eventId = ev.id;

    await db.insert(schema.eventAssignments).values({
      tenantId,
      eventId,
      userId: receptionistUserId,
      assignmentRole: "RECEPTIONIST",
    });

    const [ag] = await db
      .insert(schema.agencies)
      .values({
        tenantId,
        eventId,
        name: "Sàn Picity Land",
        sortOrder: 1,
        isActive: true,
      })
      .returning();
    agencyId = ag.id;

    const [at] = await db
      .insert(schema.attendeeTypes)
      .values({
        tenantId,
        eventId,
        code: "VIP",
        name: "Khách VIP",
        colorHex: "#D97706",
        sortOrder: 1,
        isActive: true,
        publicSelectable: false,
      })
      .returning();
    attendeeTypeId = at.id;
  });

  afterAll(async () => {
    if (tenantId) {
      await db.delete(schema.auditLogs).where(eq(schema.auditLogs.tenantId, tenantId));
      await db.delete(schema.eventAssignments).where(eq(schema.eventAssignments.tenantId, tenantId));
      await db.delete(schema.agencies).where(eq(schema.agencies.tenantId, tenantId));
      await db.delete(schema.attendeeTypes).where(eq(schema.attendeeTypes.tenantId, tenantId));
      await db.delete(schema.events).where(eq(schema.events.tenantId, tenantId));
      await db.delete(schema.users).where(eq(schema.users.tenantId, tenantId));
      await db.delete(schema.tenants).where(eq(schema.tenants.id, tenantId));
    }
  });

  it("9a. GET /api/admin/events/[id]/lcd-open opens /lcd/[id] via HttpOnly cookie without exposing or rotating token, and invalidates on rotate/revoke", async () => {
    const reqOpen = makeAuthReq(
      `http://localhost:3000/api/admin/events/${eventId}/lcd-open`,
      adminUserId,
      tenantId
    );
    const resOpen = await openLcdApi(reqOpen, {
      params: Promise.resolve({ id: eventId }),
    });
    expect(resOpen.status).toBe(302);
    const location = resOpen.headers.get("location") || "";
    expect(location).toContain(`/lcd/${eventId}`);
    expect(location).not.toContain("token=");

    const cookieVal = resOpen.cookies.get(LCD_PREVIEW_COOKIE_NAME)?.value;
    expect(cookieVal).toBeTruthy();

    // Ensure DB tokenHash was NOT altered or rotated by opening preview
    const [evAfterOpen] = await db
      .select({ lcdConfig: schema.events.lcdConfig })
      .from(schema.events)
      .where(eq(schema.events.id, eventId))
      .limit(1);
    expect((evAfterOpen.lcdConfig as any)?.tokenHash).toBe(initialTokenHash);

    // State endpoint authenticates cleanly using only the HttpOnly cookie
    const reqStateCookie = new NextRequest(
      `http://localhost:3000/api/lcd/${eventId}/state`,
      { headers: { cookie: `${LCD_PREVIEW_COOKIE_NAME}=${cookieVal}` } }
    );
    const resStateCookie = await lcdStateApi(reqStateCookie, {
      params: Promise.resolve({ eventId }),
    });
    expect(resStateCookie.status).toBe(200);
    const stateJson = await resStateCookie.json();
    expect(stateJson.event.id).toBe(eventId);

    // Rotating token invalidates the prior preview cookie immediately
    const reqRotate = makeAuthReq(
      `http://localhost:3000/api/admin/events/${eventId}/lcd-token`,
      adminUserId,
      tenantId,
      { method: "POST", body: JSON.stringify({ rotate: true }) }
    );
    const resRotate = await rotateLcdTokenApi(reqRotate, {
      params: Promise.resolve({ id: eventId }),
    });
    expect(resRotate.status).toBe(200);

    const resStateAfterRotate = await lcdStateApi(reqStateCookie, {
      params: Promise.resolve({ eventId }),
    });
    expect(resStateAfterRotate.status).toBe(403);

    // Fresh lcd-open after rotate succeeds again; revoking blocks both preview & token
    const resOpenAfterRotate = await openLcdApi(reqOpen, {
      params: Promise.resolve({ id: eventId }),
    });
    const newCookieVal = resOpenAfterRotate.cookies.get(LCD_PREVIEW_COOKIE_NAME)?.value;
    expect(newCookieVal).toBeTruthy();

    const reqRevoke = makeAuthReq(
      `http://localhost:3000/api/admin/events/${eventId}/lcd-token`,
      adminUserId,
      tenantId,
      { method: "DELETE" }
    );
    const resRevoke = await revokeLcdTokenApi(reqRevoke, {
      params: Promise.resolve({ id: eventId }),
    });
    expect(resRevoke.status).toBe(200);

    const reqStateRevoked = new NextRequest(
      `http://localhost:3000/api/lcd/${eventId}/state`,
      { headers: { cookie: `${LCD_PREVIEW_COOKIE_NAME}=${newCookieVal}` } }
    );
    const resStateRevoked = await lcdStateApi(reqStateRevoked, {
      params: Promise.resolve({ eventId }),
    });
    expect(resStateRevoked.status).toBe(403);
  });

  it("9d. /api/checkin/context returns userRole for header Back button gating, and /api/checkin/walk-in requires valid email", async () => {
    const reqAdmin = makeAuthReq(
      `http://localhost:3000/api/checkin/context?eventId=${eventId}`,
      adminUserId,
      tenantId
    );
    const resAdmin = await checkinContextApi(reqAdmin);
    expect(resAdmin.status).toBe(200);
    const jsonAdmin = await resAdmin.json();
    expect(jsonAdmin.userRole).toBe("ADMIN");
    expect(jsonAdmin.attendeeTypes.some((t: any) => t.id === attendeeTypeId)).toBe(true);

    const reqRecep = makeAuthReq(
      `http://localhost:3000/api/checkin/context?eventId=${eventId}`,
      receptionistUserId,
      tenantId
    );
    const resRecep = await checkinContextApi(reqRecep);
    expect(resRecep.status).toBe(200);
    const jsonRecep = await resRecep.json();
    expect(jsonRecep.userRole).toBe("RECEPTIONIST");

    // Walk-in missing email -> 422 VALIDATION_ERROR
    const reqWalkInMissingEmail = makeAuthReq(
      `http://localhost:3000/api/checkin/walk-in`,
      receptionistUserId,
      tenantId,
      {
        method: "POST",
        body: JSON.stringify({
          eventId,
          fullName: "Khách Tại Quầy",
          phone: "0908887766",
          email: "",
          agencyId,
          attendeeTypeId,
          consents: [{ purposeKey: "EVENT_PROCESSING", granted: true }],
        }),
      }
    );
    const resWalkInMissingEmail = await walkInApi(reqWalkInMissingEmail);
    expect(resWalkInMissingEmail.status).toBe(422);
    const walkInErr = await resWalkInMissingEmail.json();
    expect(walkInErr.error?.code).toBe("VALIDATION_ERROR");
  });

  it("9a–9e. Verifies UI polish contracts across Wizard, Public Form, Check-in, Dashboard & Menus", () => {
    const root = process.cwd();
    const wizardPageSrc = fs.readFileSync(
      path.join(root, "app", "admin", "events", "[id]", "wizard", "page.tsx"),
      "utf8"
    );
    const wizardSrc = fs.readFileSync(
      path.join(root, "components", "admin", "event-wizard.tsx"),
      "utf8"
    );
    const step2Src = fs.readFileSync(
      path.join(root, "components", "admin", "wizard-step2-setup.tsx"),
      "utf8"
    );
    const regFormSrc = fs.readFileSync(
      path.join(root, "components", "registration-form.tsx"),
      "utf8"
    );
    const landingSrc = fs.readFileSync(
      path.join(root, "app", "e", "[eventSlug]", "page.tsx"),
      "utf8"
    );
    const checkinSrc = fs.readFileSync(
      path.join(root, "app", "checkin", "[eventId]", "page.tsx"),
      "utf8"
    );
    const tabsSrc = fs.readFileSync(
      path.join(root, "components", "admin", "event-tabs-bar.tsx"),
      "utf8"
    );
    const navSrc = fs.readFileSync(
      path.join(root, "components", "admin", "admin-nav.tsx"),
      "utf8"
    );
    const dashboardSrc = fs.readFileSync(
      path.join(root, "app", "admin", "events", "[id]", "dashboard", "page.tsx"),
      "utf8"
    );
    const overviewSrc = fs.readFileSync(
      path.join(root, "app", "admin", "page.tsx"),
      "utf8"
    );

    // 9a: Deep link ?step=4, single Mở màn chào (BT-25: 1 button in tabs bar, no duplicate on dashboard or step 4), verbatim 2-step rotate confirm
    expect(wizardPageSrc).toContain("initialStep");
    expect(wizardSrc).toContain("Mở màn chào");
    expect(tabsSrc).toContain("lcd-open");
    expect(dashboardSrc).not.toContain("lcd-open");
    expect(wizardSrc).not.toContain("lcd-open");
    expect(wizardSrc).toContain(
      "Link màn chào đang dùng sẽ ngừng hoạt động ngay — TV/màn hình đang mở bằng link cũ sẽ hiện 'Sai token hiển thị'. Bạn có chắc muốn tạo link mới không?"
    );
    expect(wizardSrc).toContain("Tạo link mới");
    expect(wizardSrc).toContain("Giữ link cũ");

    // 9b: Step 4 Draft-only block, Step 5 review before publish banner, conditional Step 2 panels
    expect(wizardSrc).toContain('eventStatus === "DRAFT"');
    expect(wizardSrc).toContain("justPublishedInSession");
    expect(step2Src).toContain('slotsEnabled || focusTarget?.section === "timeSlots"');
    expect(step2Src).toContain('registrationMode === "INVITE_ONLY"');

    // 9c: Empty agency placeholder, disabled submit hint, spaced Chính sách, hero CTA rename
    expect(regFormSrc).toContain('useState("")');
    expect(regFormSrc).toContain("— Chọn sàn —");
    expect(regFormSrc).toContain("Tick vào ô đồng ý để gửi đăng ký");
    expect(landingSrc).toContain("Điền thông tin đăng ký ↓");
    expect(landingSrc).toContain("Xem thêm (giới thiệu & câu hỏi thường gặp)");

    // 9d: Role-gated ← Về quản trị, no Tra tay button, renamed fallback, Email *
    expect(checkinSrc).toContain("← Về quản trị");
    expect(checkinSrc).toContain("Danh sách dự phòng khi mất mạng");
    expect(checkinSrc).not.toContain(">Tra tay<");
    expect(checkinSrc).toContain("Email *");

    // 9e: 3 tabs + 2 buttons, always-visible 2-level nav + breadcrumb, unit formatting, event picker
    expect(tabsSrc).toContain("Tổng quan sự kiện");
    expect(tabsSrc).toContain("Đăng ký");
    expect(tabsSrc).toContain("Cấu hình sự kiện");
    expect(tabsSrc).toContain("Mở trang lễ tân");
    expect(tabsSrc).toContain("Mở màn chào");
    expect(tabsSrc).not.toContain("Lễ tân & LCD");
    expect(navSrc).toContain('aria-label="Breadcrumb"');
    expect(navSrc).toContain("Tên miền riêng");
    expect(navSrc).toContain("Nhúng vào website");
    expect(dashboardSrc).toContain(
      "Đã đến: {stats.checkedIn} lượt đăng ký ({stats.checkedInPeople} người)"
    );
    expect(dashboardSrc).toContain("Xuất Excel đầy đủ");
    expect(dashboardSrc).toContain("Danh sách dự phòng khi mất mạng");
    expect(overviewSrc).toContain("Tổng quan toàn tổ chức");
    expect(overviewSrc).toContain("pickerMode");

    // GÓI S1 guards: BT-28 (confirmedByModal), BT-29 (separate disconnect row), BT-51/52/63 (hydratingEvent + no local draft for initialEventId)
    expect(wizardSrc).toContain("handleIssueOrRotateLcdToken(confirmedByModal");
    expect(wizardSrc).toContain("rotateModalOpenedAtRef");
    expect(wizardSrc).toContain('data-testid="lcd-disconnect-row"');
    expect(wizardSrc).toContain('data-testid="wizard-hydrating-skeleton"');
    expect(wizardSrc).toContain("if (initialEventId) {");
  });
});
