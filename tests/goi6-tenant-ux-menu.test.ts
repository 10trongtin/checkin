import { describe, it, expect, beforeAll, afterAll } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { GET as getAdminOverviewApi } from "@/app/api/admin/overview/route";
import { GET as getAdminSearchApi } from "@/app/api/admin/search/route";
import { ADMIN_NAV_ITEMS } from "@/components/admin/admin-nav";

function makeAuthReq(
  url: string,
  userId: string,
  tenantId?: string | null
): NextRequest {
  const headers: Record<string, string> = {
    "x-user-id": userId,
  };
  if (tenantId) {
    headers["x-tenant-id"] = tenantId;
  }
  return new NextRequest(url, { headers });
}

describe("SPEC v3 GÓI 6 — Hướng dẫn tạo sự kiện, Thông báo, Hướng dẫn nhanh & Menu gọn (§18.15–§18.17, §10.9)", () => {
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  let tenantAId = "";
  let tenantBId = "";
  let adminAId = "";
  let receptionistAId = "";
  let adminBId = "";
  let superAdminId = "";

  let eventAOpenId = "";
  let eventADeletedId = "";
  let eventBOpenId = "";

  beforeAll(async () => {
    process.env.ALLOW_HEADER_AUTH_BYPASS_FOR_TESTS = "true";

    const [tA] = await db
      .insert(schema.tenants)
      .values({
        name: `Goi6 Tenant A ${suffix}`,
        slug: `goi6-ta-${suffix}`,
        plan: "STANDARD",
        contactName: "Contact A",
        contactPhone: "0901110001",
        contactEmail: `ca-${suffix}@picity.vn`,
      })
      .returning();
    tenantAId = tA.id;

    const [tB] = await db
      .insert(schema.tenants)
      .values({
        name: `Goi6 Tenant B ${suffix}`,
        slug: `goi6-tb-${suffix}`,
        plan: "STANDARD",
        contactName: "Contact B",
        contactPhone: "0901110002",
        contactEmail: `cb-${suffix}@picity.vn`,
      })
      .returning();
    tenantBId = tB.id;

    const [uA] = await db
      .insert(schema.users)
      .values({
        tenantId: tenantAId,
        name: `Admin A ${suffix}`,
        email: `admin-a-${suffix}@picity.vn`,
        role: "ADMIN",
        isActive: true,
        inviteState: "ACCEPTED",
      })
      .returning();
    adminAId = uA.id;

    const [uRecep] = await db
      .insert(schema.users)
      .values({
        tenantId: tenantAId,
        name: `Recep A ${suffix}`,
        email: `recep-a-${suffix}@picity.vn`,
        role: "RECEPTIONIST",
        isActive: true,
        inviteState: "ACCEPTED",
      })
      .returning();
    receptionistAId = uRecep.id;

    const [uB] = await db
      .insert(schema.users)
      .values({
        tenantId: tenantBId,
        name: `Admin B ${suffix}`,
        email: `admin-b-${suffix}@picity.vn`,
        role: "ADMIN",
        isActive: true,
        inviteState: "ACCEPTED",
      })
      .returning();
    adminBId = uB.id;

    const [uSuper] = await db
      .insert(schema.users)
      .values({
        tenantId: null,
        name: `Super Goi6 ${suffix}`,
        email: `super-g6-${suffix}@picity.vn`,
        role: "SUPER_ADMIN",
        isActive: true,
        inviteState: "ACCEPTED",
      })
      .returning();
    superAdminId = uSuper.id;

    const startsAt = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
    const endsAt = new Date(Date.now() + 28 * 3600 * 1000).toISOString();

    const [evAOpen] = await db
      .insert(schema.events)
      .values({
        tenantId: tenantAId,
        name: `Picity Goi6 Open ${suffix}`,
        slug: `picity-g6-open-${suffix}`,
        status: "OPEN",
        presetKey: "SU_KIEN_MO",
        registrationMode: "APPROVAL",
        startsAt,
        endsAt,
        registrationDeadline: startsAt,
        location: "Sales Gallery A",
        ticketPrefix: "G6A",
        createdBy: adminAId,
      })
      .returning();
    eventAOpenId = evAOpen.id;

    const [evADel] = await db
      .insert(schema.events)
      .values({
        tenantId: tenantAId,
        name: `Picity Goi6 Deleted ${suffix}`,
        slug: `picity-g6-del-${suffix}`,
        status: "DELETED",
        presetKey: "SU_KIEN_MO",
        registrationMode: "OPEN",
        startsAt,
        endsAt,
        registrationDeadline: startsAt,
        location: "Hidden Hall",
        ticketPrefix: "G6D",
        createdBy: adminAId,
      })
      .returning();
    eventADeletedId = evADel.id;

    const [evBOpen] = await db
      .insert(schema.events)
      .values({
        tenantId: tenantBId,
        name: `Secret TenantB Event ${suffix}`,
        slug: `picity-g6-b-${suffix}`,
        status: "OPEN",
        presetKey: "SU_KIEN_MO",
        registrationMode: "OPEN",
        startsAt,
        endsAt,
        registrationDeadline: startsAt,
        location: "Gallery B",
        ticketPrefix: "G6B",
        createdBy: adminBId,
      })
      .returning();
    eventBOpenId = evBOpen.id;

    // Create agencies & attendee types for A and B
    const [agA] = await db
      .insert(schema.agencies)
      .values({ tenantId: tenantAId, eventId: eventAOpenId, name: "Sàn A" })
      .returning();
    const [atA] = await db
      .insert(schema.attendeeTypes)
      .values({
        tenantId: tenantAId,
        eventId: eventAOpenId,
        code: "CUSTOMER",
        name: "Khách",
        colorHex: "#0A2969",
      })
      .returning();

    const [agADel] = await db
      .insert(schema.agencies)
      .values({ tenantId: tenantAId, eventId: eventADeletedId, name: "Sàn Del" })
      .returning();
    const [atADel] = await db
      .insert(schema.attendeeTypes)
      .values({
        tenantId: tenantAId,
        eventId: eventADeletedId,
        code: "CUSTOMER",
        name: "Khách",
        colorHex: "#0A2969",
      })
      .returning();

    const [agB] = await db
      .insert(schema.agencies)
      .values({ tenantId: tenantBId, eventId: eventBOpenId, name: "Sàn B" })
      .returning();
    const [atB] = await db
      .insert(schema.attendeeTypes)
      .values({
        tenantId: tenantBId,
        eventId: eventBOpenId,
        code: "CUSTOMER",
        name: "Khách",
        colorHex: "#0A2969",
      })
      .returning();

    // Seed registrations in Tenant A (1 REGISTERED, 1 CHECKED_IN, 2 PENDING_APPROVAL, plus 8 guests for >8 search cap)
    const guestRows = [
      {
        tenantId: tenantAId,
        eventId: eventAOpenId,
        agencyId: agA.id,
        attendeeTypeId: atA.id,
        fullName: `Khach Timkiem ${suffix} 1`,
        phone: "0909000101",
        email: `g1-${suffix}@picity.vn`,
        status: "REGISTERED" as const,
        ticketCode: `G6A-${suffix}-1`,
      },
      {
        tenantId: tenantAId,
        eventId: eventAOpenId,
        agencyId: agA.id,
        attendeeTypeId: atA.id,
        fullName: `Khach Timkiem ${suffix} 2`,
        phone: "0909000102",
        email: `g2-${suffix}@picity.vn`,
        status: "CHECKED_IN" as const,
        ticketCode: `G6A-${suffix}-2`,
        checkedInAt: new Date().toISOString(),
      },
      {
        tenantId: tenantAId,
        eventId: eventAOpenId,
        agencyId: agA.id,
        attendeeTypeId: atA.id,
        fullName: `Khach Timkiem ${suffix} 3`,
        phone: "0909000103",
        email: `g3-${suffix}@picity.vn`,
        status: "PENDING_APPROVAL" as const,
      },
      {
        tenantId: tenantAId,
        eventId: eventAOpenId,
        agencyId: agA.id,
        attendeeTypeId: atA.id,
        fullName: `Khach Timkiem ${suffix} 4`,
        phone: "0909000104",
        email: `g4-${suffix}@picity.vn`,
        status: "PENDING_APPROVAL" as const,
      },
      {
        tenantId: tenantAId,
        eventId: eventAOpenId,
        agencyId: agA.id,
        attendeeTypeId: atA.id,
        fullName: `Khach Timkiem ${suffix} 5`,
        phone: "0909000105",
        email: `g5-${suffix}@picity.vn`,
        status: "REGISTERED" as const,
        ticketCode: `G6A-${suffix}-5`,
      },
      // Cancelled / deleted registrations must NOT inflate counts
      {
        tenantId: tenantAId,
        eventId: eventAOpenId,
        agencyId: agA.id,
        attendeeTypeId: atA.id,
        fullName: `Khach Cancelled ${suffix}`,
        phone: "0909000199",
        email: `gc-${suffix}@picity.vn`,
        status: "CANCELLED" as const,
      },
      {
        tenantId: tenantAId,
        eventId: eventADeletedId,
        agencyId: agADel.id,
        attendeeTypeId: atADel.id,
        fullName: `Khach DeletedEvent ${suffix}`,
        phone: "0909000198",
        email: `gd-${suffix}@picity.vn`,
        status: "REGISTERED" as const,
        ticketCode: `G6D-${suffix}-1`,
      },
      {
        tenantId: tenantBId,
        eventId: eventBOpenId,
        agencyId: agB.id,
        attendeeTypeId: atB.id,
        fullName: `Secret GuestB ${suffix}`,
        phone: "0909000201",
        email: `gb-${suffix}@picity.vn`,
        status: "REGISTERED" as const,
        ticketCode: `G6B-${suffix}-1`,
      },
    ];
    await db.insert(schema.registrations).values(guestRows);
  });

  afterAll(async () => {
    const tIds = [tenantAId, tenantBId].filter(Boolean);
    if (tIds.length > 0) {
      await db
        .delete(schema.emailLogs)
        .where(inArray(schema.emailLogs.tenantId, tIds));
      await db
        .delete(schema.registrations)
        .where(inArray(schema.registrations.tenantId, tIds));
      await db
        .delete(schema.eventAssignments)
        .where(inArray(schema.eventAssignments.tenantId, tIds));
      await db
        .delete(schema.agencies)
        .where(inArray(schema.agencies.tenantId, tIds));
      await db
        .delete(schema.attendeeTypes)
        .where(inArray(schema.attendeeTypes.tenantId, tIds));
      await db
        .delete(schema.events)
        .where(inArray(schema.events.tenantId, tIds));
      await db
        .delete(schema.users)
        .where(inArray(schema.users.tenantId, tIds));
      await db.delete(schema.tenants).where(inArray(schema.tenants.id, tIds));
    }
    if (superAdminId) {
      await db.delete(schema.users).where(eq(schema.users.id, superAdminId));
    }
  });

  it("1. /api/admin/overview aggregates 3 big numbers strictly isolated by tenantId and excludes DELETED events & CANCELLED guests", async () => {
    const req = makeAuthReq(
      "http://localhost:3000/api/admin/overview",
      adminAId,
      tenantAId
    );
    const res = await getAdminOverviewApi(req);
    expect(res.status).toBe(200);
    const body = await res.json();

    // Tenant A open event has: 2 REGISTERED + 1 CHECKED_IN = 3 valid; 2 PENDING_APPROVAL; 1 CANCELLED excluded; 1 DELETED-event reg excluded; Tenant B excluded
    expect(body.totals.registered).toBe(3);
    expect(body.totals.checkedIn).toBe(1);
    expect(body.totals.notArrived).toBe(2);
    expect(body.totals.updatedAtHHmm).toMatch(/^\d{2}:\d{2}$/);

    expect(body.badges.pendingApprovalsCount).toBe(2);
    expect(body.alerts.length).toBeGreaterThanOrEqual(1);
    expect(
      body.alerts.some((a: any) => a.id === "pending-approvals")
    ).toBe(true);
    expect(body.quickLinks.latestEventId).toBe(eventAOpenId);
  });

  it("2. /api/admin/overview & /api/admin/search respect event_assignments for non-ADMIN roles", async () => {
    // Receptionist A has 0 assigned events -> sees 0 totals & empty search
    const reqOv0 = makeAuthReq(
      "http://localhost:3000/api/admin/overview",
      receptionistAId,
      tenantAId
    );
    const resOv0 = await getAdminOverviewApi(reqOv0);
    expect(resOv0.status).toBe(200);
    const bodyOv0 = await resOv0.json();
    expect(bodyOv0.totals.registered).toBe(0);
    expect(bodyOv0.badges.pendingApprovalsCount).toBe(0);

    const reqSearch0 = makeAuthReq(
      `http://localhost:3000/api/admin/search?q=${encodeURIComponent(suffix)}`,
      receptionistAId,
      tenantAId
    );
    const resSearch0 = await getAdminSearchApi(reqSearch0);
    expect(resSearch0.status).toBe(200);
    const bodySearch0 = await resSearch0.json();
    expect(bodySearch0.results).toHaveLength(0);

    // Assign receptionist to eventAOpenId -> now sees eventAOpenId & its guests, still not users or deleted event
    await db.insert(schema.eventAssignments).values({
      tenantId: tenantAId,
      eventId: eventAOpenId,
      userId: receptionistAId,
      assignmentRole: "RECEPTIONIST",
    });

    const reqSearch1 = makeAuthReq(
      `http://localhost:3000/api/admin/search?q=${encodeURIComponent(suffix)}`,
      receptionistAId,
      tenantAId
    );
    const resSearch1 = await getAdminSearchApi(reqSearch1);
    expect(resSearch1.status).toBe(200);
    const bodySearch1 = await resSearch1.json();
    expect(bodySearch1.results.length).toBeGreaterThan(0);
    expect(bodySearch1.results.every((r: any) => r.type !== "USER")).toBe(true);
    expect(
      bodySearch1.results.some((r: any) => r.id === eventADeletedId)
    ).toBe(false);
  });

  it("3. /api/admin/search enforces strict tenant isolation, excludes DELETED events, caps <= 8 results, and blocks SUPER_ADMIN", async () => {
    const reqA = makeAuthReq(
      `http://localhost:3000/api/admin/search?q=${encodeURIComponent(suffix)}`,
      adminAId,
      tenantAId
    );
    const resA = await getAdminSearchApi(reqA);
    expect(resA.status).toBe(200);
    const bodyA = await resA.json();
    expect(bodyA.results.length).toBeGreaterThan(0);
    expect(bodyA.results.length).toBeLessThanOrEqual(8);

    // Must not leak Tenant B or Deleted Event A
    const serialized = JSON.stringify(bodyA.results);
    expect(serialized).not.toContain("Secret TenantB Event");
    expect(serialized).not.toContain("Secret GuestB");
    expect(serialized).not.toContain("Picity Goi6 Deleted");

    // SUPER_ADMIN cannot call Tenant Admin endpoints
    const reqSuper = makeAuthReq(
      `http://localhost:3000/api/admin/overview`,
      superAdminId,
      null
    );
    const resSuper = await getAdminOverviewApi(reqSuper);
    expect(resSuper.status).toBe(403);
  });

  it("4. Menu gọn §10.9 + §18.17: strictly 5 main items (<= 3 words each), collapsible sidebar, Ctrl+K, ?, bell, avatar, mobile bar", () => {
    expect(ADMIN_NAV_ITEMS).toHaveLength(5);
    expect(ADMIN_NAV_ITEMS.map((i) => i.label)).toEqual([
      "Tổng quan",
      "Sự kiện",
      "Người dùng",
      "Cài đặt",
      "Tài khoản",
    ]);
    for (const item of ADMIN_NAV_ITEMS) {
      expect(item.label.trim().split(/\s+/).length).toBeLessThanOrEqual(3);
    }

    const root = process.cwd();
    const navSrc = fs.readFileSync(
      path.join(root, "components", "admin", "admin-nav.tsx"),
      "utf8"
    );
    expect(navSrc).toContain("w-[220px]");
    expect(navSrc).toContain("w-[64px]");
    expect(navSrc).toContain("Ctrl+K");
    expect(navSrc).toContain("/admin/guide");
    expect(navSrc).toContain("Trang cá nhân");
    expect(navSrc).toContain("Đổi mật khẩu");
    expect(navSrc).toContain("Phiên đăng nhập");
    expect(navSrc).toContain("Đăng xuất");
    expect(navSrc).toContain("Thêm");

    const overviewSrc = fs.readFileSync(
      path.join(root, "app", "admin", "page.tsx"),
      "utf8"
    );
    expect(overviewSrc).toContain("Đã đăng ký");
    expect(overviewSrc).toContain("Đã đến");
    expect(overviewSrc).toContain("Chưa đến");
    expect(overviewSrc).toContain("Cập nhật lúc");
    expect(overviewSrc).toContain("+ Tạo sự kiện");
    expect(overviewSrc).toContain("Quét QR");
    expect(overviewSrc).toContain("Xuất Excel");

    const tabsSrc = fs.readFileSync(
      path.join(root, "components", "admin", "event-tabs-bar.tsx"),
      "utf8"
    );
    expect(tabsSrc).toContain("Tổng quan sự kiện");
    expect(tabsSrc).toContain("Đăng ký");
    expect(tabsSrc).toContain("Cấu hình sự kiện");
    expect(tabsSrc).toContain("Mở trang lễ tân");
    expect(tabsSrc).toContain("Mở màn chào");
  });

  it("5. Hướng dẫn nhanh (/admin/guide) has exact 6 §18.16 items & Wizard contains verbatim copy, Tiếp theo lines, and Điền ví dụ sẵn", () => {
    const root = process.cwd();
    const guideSrc = fs.readFileSync(
      path.join(root, "app", "admin", "guide", "page.tsx"),
      "utf8"
    );
    expect(guideSrc).toContain("Tạo sự kiện mới");
    expect(guideSrc).toContain("Mở Wizard");
    expect(guideSrc).toContain("Xem sự kiện đã mở");
    expect(guideSrc).toContain("Mở danh sách sự kiện");
    expect(guideSrc).toContain("Duyệt đăng ký chờ duyệt");
    expect(guideSrc).toContain("Mở danh sách chờ duyệt");
    expect(guideSrc).toContain("Gửi link cho sale");
    expect(guideSrc).toContain("Mở sự kiện → Sao chép link");
    expect(guideSrc).toContain("Ngày sự kiện: quét QR và xem màn chào");
    expect(guideSrc).toContain("Mở trang lễ tân");
    expect(guideSrc).toContain("Sau sự kiện: xem 3 số và xuất Excel");
    expect(guideSrc).toContain("Mở Dashboard");
    expect(guideSrc).not.toContain("num: 7");

    const wizardSrc = fs.readFileSync(
      path.join(root, "components", "admin", "event-wizard.tsx"),
      "utf8"
    );
    const step2Src = fs.readFileSync(
      path.join(root, "components", "admin", "wizard-step2-setup.tsx"),
      "utf8"
    );
    const step3Src = fs.readFileSync(
      path.join(root, "components", "admin", "wizard-step3-templates.tsx"),
      "utf8"
    );
    const exampleSrc = fs.readFileSync(
      path.join(root, "components", "admin", "wizard-example-bar.tsx"),
      "utf8"
    );

    // §18.16 verbatim top copy
    expect(wizardSrc).toContain(
      "Điền tên, ngày giờ, địa điểm của sự kiện. Sale sẽ thấy đúng những thông tin này trên trang đăng ký."
    );
    expect(step2Src).toContain(
      "Chọn những thông tin sale phải điền. Càng ít trường, sale đăng ký càng nhanh. Chỉ nên bắt buộc: Họ tên, Số điện thoại."
    );
    expect(step3Src).toContain(
      "Chọn mẫu thiệp sale sẽ nhận. Bấm vào mẫu để xem trước thiệp thật với tên của bạn."
    );
    expect(wizardSrc).toContain(
      "Chọn ảnh chào và những gì lễ tân thấy khi quét. Chưa chắc thì cứ để mặc định — vẫn chạy tốt."
    );
    expect(wizardSrc).toContain(
      "Xem lại tất cả 1 lượt rồi bấm Mở đăng ký. Sai chỗ nào bấm Sửa ngay tại đó."
    );

    // §18.16 "Tiếp theo:" lines
    expect(wizardSrc).toContain("Tiếp theo: chọn những thông tin sale phải điền.");
    expect(step2Src).toContain("Tiếp theo: chọn mẫu thiệp sale sẽ nhận.");
    expect(step3Src).toContain("Tiếp theo: chọn màn chào và lễ tân.");
    expect(wizardSrc).toContain("Tiếp theo: kiểm tra lại tất cả rồi mở đăng ký.");

    // §18.16 "Điền ví dụ sẵn" + overwrite prompt + exact errors & toasts
    expect(exampleSrc).toContain("Điền ví dụ sẵn");
    expect(exampleSrc).toContain(
      "Bước này đã có dữ liệu — điền ví dụ sẽ thay hết, bạn có chắc không?"
    );
    expect(wizardSrc).toContain("Lễ mở bán Picity Sky Park");
    expect(wizardSrc).toContain("Sales Gallery Picity Sky Park");
    expect(wizardSrc).toContain(
      "Chưa điền tên sự kiện — điền tên rồi bấm Tiếp tục."
    );
    expect(wizardSrc).toContain(
      "Xong bước 1 — đã có tên, ngày giờ, địa điểm."
    );
    expect(wizardSrc).toContain(
      "Sự kiện đã mở đăng ký — gửi link này cho sale nhé."
    );
    expect(wizardSrc).toContain("Đã sao chép link đăng ký.");
    expect(step2Src).toContain(
      "Sale nhập mã này khi đăng ký — dùng để biết khách của sale nào."
    );
  });
});
