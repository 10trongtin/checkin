import { describe, it, expect, beforeAll, afterAll } from "vitest";
import fs from "fs";
import path from "path";
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { eq, and } from "drizzle-orm";
import {
  createAdminEvent,
  cloneAdminEvent,
  updateAdminEvent,
  getAdminEvent,
  getAdminEventStats,
  exportEventExcelBuffer,
} from "@/lib/admin/events";
import { GET as getFallbackListApi } from "@/app/api/admin/events/[id]/fallback-list/route";
import {
  processInviteImport,
  generateInviteTemplateBuffer,
  listEventInvites,
} from "@/lib/admin/invites";
import {
  getTenantEmailSettings,
  updateTenantEmailSettings,
  testSendEmail,
} from "@/lib/admin/email-settings";
import { normalizeOrigin } from "@/app/api/admin/events/[id]/embed/route";
import { runEventDryRun } from "@/lib/admin/dryrun";
import * as XLSX from "xlsx";

describe("Task T6: Admin Wizard, Dashboard, Excel Import/Export, and Settings (§10.3–§10.5, §15, §18, §19, §25, §26)", () => {
  let tenantId: string;
  let adminUserId: string;
  let organizerUserId: string;

  beforeAll(async () => {
    // 1. Create a dedicated test tenant
    const [t] = await db
      .insert(schema.tenants)
      .values({
        name: "Tenant Admin Test T6",
        slug: `tenant-t6-${Date.now()}`,
        status: "ACTIVE",
        plan: "INTERNAL",
      })
      .returning();
    tenantId = t.id;

    // 2. Create an ADMIN user
    const [uAdmin] = await db
      .insert(schema.users)
      .values({
        tenantId,
        email: `admin-t6-${Date.now()}@picity.vn`,
        name: "Admin T6",
        role: "ADMIN",
        isActive: true,
      })
      .returning();
    adminUserId = uAdmin.id;

    // 3. Create an ORGANIZER (BTC) user
    const [uOrg] = await db
      .insert(schema.users)
      .values({
        tenantId,
        email: `btc-t6-${Date.now()}@picity.vn`,
        name: "BTC T6",
        role: "EVENT_MANAGER",
        isActive: true,
      })
      .returning();
    organizerUserId = uOrg.id;
  });

  afterAll(async () => {
    // Cleanup tenant and cascading records in foreign-key safe order
    if (tenantId) {
      await db.delete(schema.registrationConsents).where(eq(schema.registrationConsents.tenantId, tenantId));
      await db.delete(schema.integrationDeliveries).where(eq(schema.integrationDeliveries.tenantId, tenantId));
      await db.delete(schema.eventIntegrations).where(eq(schema.eventIntegrations.tenantId, tenantId));
      await db.delete(schema.registrations).where(eq(schema.registrations.tenantId, tenantId));
      await db.delete(schema.inviteListEntries).where(eq(schema.inviteListEntries.tenantId, tenantId));
      await db.delete(schema.inviteImports).where(eq(schema.inviteImports.tenantId, tenantId));
      await db.delete(schema.attendeeTypes).where(eq(schema.attendeeTypes.tenantId, tenantId));
      await db.delete(schema.agencies).where(eq(schema.agencies.tenantId, tenantId));
      await db.delete(schema.eventTimeSlots).where(eq(schema.eventTimeSlots.tenantId, tenantId));
      await db.delete(schema.auditLogs).where(eq(schema.auditLogs.tenantId, tenantId));
      await db.delete(schema.eventAssignments).where(eq(schema.eventAssignments.tenantId, tenantId));
      await db.delete(schema.events).where(eq(schema.events.tenantId, tenantId));
      await db.delete(schema.emailSettings).where(eq(schema.emailSettings.tenantId, tenantId));
      await db.delete(schema.users).where(eq(schema.users.tenantId, tenantId));
      await db.delete(schema.tenants).where(eq(schema.tenants.id, tenantId));
    }
  });

  // =========================================================================
  // 1. Presets and Event Creation (§10.3, §25.1, §15)
  // =========================================================================
  describe("1. Presets and Event Creation (§10.3, §25.1, §15)", () => {
    it("creates 3 events with 3 presets and copies exact default configs (§25.1)", async () => {
      const startsAt = new Date(Date.now() + 86400000).toISOString();
      const endsAt = new Date(Date.now() + 86400000 + 7200000).toISOString();

      // Preset 1: LE_MO_BAN
      const evMoBan = await createAdminEvent(tenantId, adminUserId, {
        name: "Lễ Mở Bán Test",
        presetKey: "LE_MO_BAN",
        startsAt,
        endsAt,
        location: "Picity Sky Park",
      });
      expect(evMoBan.registrationMode).toBe("INVITE_ONLY");
      expect(evMoBan.slotsEnabled).toBe(false);
      expect(evMoBan.companionsEnabled).toBe(false);
      expect((evMoBan.reminderConfig as any).offsetsHours).toEqual([24]);

      // Preset 2: THAM_QUAN_NHA_MAU
      const evNhaMau = await createAdminEvent(tenantId, adminUserId, {
        name: "Tham Quan Nhà Mẫu Test",
        presetKey: "THAM_QUAN_NHA_MAU",
        startsAt,
        endsAt,
        location: "Nhà mẫu Picity",
      });
      expect(evNhaMau.registrationMode).toBe("APPROVAL");
      expect(evNhaMau.slotsEnabled).toBe(true);
      expect(evNhaMau.companionsEnabled).toBe(true);
      expect((evNhaMau.reminderConfig as any).offsetsHours).toEqual([24, 3]);

      // Preset 3: SU_KIEN_MO
      const evMo = await createAdminEvent(tenantId, adminUserId, {
        name: "Sự Kiện Mở Test",
        presetKey: "SU_KIEN_MO",
        startsAt,
        endsAt,
        location: "Công viên Picity",
      });
      expect(evMo.registrationMode).toBe("OPEN");
      expect(evMo.slotsEnabled).toBe(false);
      expect(evMo.companionsEnabled).toBe(false);
      expect((evMo.reminderConfig as any).autoEnabled).toBe(false);

      // Verify each event has 5 default attendee types automatically seeded (§25.2)
      const attendeeTypes = await db
        .select()
        .from(schema.attendeeTypes)
        .where(eq(schema.attendeeTypes.eventId, evMoBan.id));
      expect(attendeeTypes.length).toBe(5);
      const codes = attendeeTypes.map((a) => a.code);
      expect(codes).toContain("SALE");
      expect(codes).toContain("KHACH");
      expect(codes).toContain("VIP");
      expect(codes).toContain("NHAN_SU");
      expect(codes).toContain("DOI_TAC");
    });

    it("allows updating individual configuration items after preset selection without code branching (§25.1)", async () => {
      const startsAt = new Date(Date.now() + 86400000).toISOString();
      const endsAt = new Date(Date.now() + 86400000 + 7200000).toISOString();

      const ev = await createAdminEvent(tenantId, adminUserId, {
        name: "Sự Kiện Thay Đổi Cấu Hình",
        presetKey: "LE_MO_BAN",
        startsAt,
        endsAt,
        location: "Picity Park",
      });

      // Switch registration mode to OPEN, enable slots, change reminders
      const updated = await updateAdminEvent(tenantId, adminUserId, ev.id, {
        registrationMode: "OPEN",
        slotsEnabled: true,
        reminderConfig: { autoEnabled: true, offsetsHours: [48, 12] },
      });

      expect(updated.presetKey).toBe("LE_MO_BAN"); // presetKey unchanged
      expect(updated.registrationMode).toBe("OPEN"); // modified value applied
      expect(updated.slotsEnabled).toBe(true);
      expect((updated.reminderConfig as any).offsetsHours).toEqual([48, 12]);
    });
  });

  // =========================================================================
  // 2. Template Lock Check (§19.2, §15)
  // =========================================================================
  describe("2. Template Lock Check (§19.2, §15)", () => {
    it("locks templateId modification when event is OPEN and has registrations (422 TEMPLATE_LOCKED)", async () => {
      const startsAt = new Date(Date.now() + 86400000).toISOString();
      const endsAt = new Date(Date.now() + 86400000 + 7200000).toISOString();

      // Find template IDs
      const tmpls = await db.select().from(schema.invitationTemplates).limit(2);
      const tmpl1 = tmpls[0].id;
      const tmpl2 = tmpls[1].id;

      const ev = await createAdminEvent(tenantId, adminUserId, {
        name: "Sự Kiện Lock Template",
        presetKey: "SU_KIEN_MO",
        startsAt,
        endsAt,
        location: "Picity Center",
        invitationConfig: { templateId: tmpl1 },
      });

      // Publish event -> OPEN
      await updateAdminEvent(tenantId, adminUserId, ev.id, { status: "OPEN" });

      // Add a registration
      const agencies = await db
        .select()
        .from(schema.agencies)
        .where(eq(schema.agencies.eventId, ev.id));
      const attendeeTypes = await db
        .select()
        .from(schema.attendeeTypes)
        .where(eq(schema.attendeeTypes.eventId, ev.id));

      await db.insert(schema.registrations).values({
        tenantId,
        eventId: ev.id,
        agencyId: agencies[0].id,
        attendeeTypeId: attendeeTypes[0].id,
        fullName: "Khách Lock Test",
        phone: "0901999888",
        email: "lock-test@picity.vn",
        status: "REGISTERED",
        ticketCode: "LCK-001",
      });

      // Attempting to change templateId via standard updateAdminEvent must throw TEMPLATE_LOCKED (422)
      await expect(
        updateAdminEvent(tenantId, adminUserId, ev.id, {
          invitationConfig: { templateId: tmpl2 },
        })
      ).rejects.toMatchObject({
        statusCode: 422,
        code: "TEMPLATE_LOCKED",
      });
    });

    it("allows templateId update when event is in DRAFT", async () => {
      const startsAt = new Date(Date.now() + 86400000).toISOString();
      const endsAt = new Date(Date.now() + 86400000 + 7200000).toISOString();

      const tmpls = await db.select().from(schema.invitationTemplates).limit(2);
      const tmpl1 = tmpls[0].id;
      const tmpl2 = tmpls[1].id;

      const ev = await createAdminEvent(tenantId, adminUserId, {
        name: "Sự Kiện Draft Template Change",
        presetKey: "SU_KIEN_MO",
        startsAt,
        endsAt,
        location: "Picity Center",
        invitationConfig: { templateId: tmpl1 },
      });

      const updated = await updateAdminEvent(tenantId, adminUserId, ev.id, {
        invitationConfig: { templateId: tmpl2 },
      });

      expect((updated.invitationConfig as any).templateId).toBe(tmpl2);
    });
  });

  // =========================================================================
  // 3. Event Cloning (§10.3, §15)
  // =========================================================================
  describe("3. Event Cloning (§10.3, §15)", () => {
    it("clones event configuration but NEVER copies registrations, invites, or deliveries", async () => {
      const startsAt = new Date(Date.now() + 86400000).toISOString();
      const endsAt = new Date(Date.now() + 86400000 + 7200000).toISOString();

      const sourceEv = await createAdminEvent(tenantId, adminUserId, {
        name: "Sự Kiện Gốc Để Nhân Bản",
        presetKey: "LE_MO_BAN",
        startsAt,
        endsAt,
        location: "Khách sạn Sheraton",
        capacity: 500,
      });

      // Add registrations to source event
      const agencies = await db
        .select()
        .from(schema.agencies)
        .where(eq(schema.agencies.eventId, sourceEv.id));
      const attendeeTypes = await db
        .select()
        .from(schema.attendeeTypes)
        .where(eq(schema.attendeeTypes.eventId, sourceEv.id));

      await db.insert(schema.registrations).values({
        tenantId,
        eventId: sourceEv.id,
        agencyId: agencies[0].id,
        attendeeTypeId: attendeeTypes[0].id,
        fullName: "Người Đăng Ký Cũ",
        phone: "0901234999",
        email: "old-reg@picity.vn",
        status: "REGISTERED",
        ticketCode: "OLD-001",
      });

      // Clone event
      const nextWeekStart = new Date(Date.now() + 7 * 86400000).toISOString();
      const nextWeekEnd = new Date(Date.now() + 7 * 86400000 + 7200000).toISOString();

      const clonedEv = await cloneAdminEvent(tenantId, adminUserId, sourceEv.id, {
        name: "Sự Kiện Nhân Bản Mới",
        startsAt: nextWeekStart,
        endsAt: nextWeekEnd,
        registrationDeadline: nextWeekStart,
      });

      expect(clonedEv.id).not.toBe(sourceEv.id);
      expect(clonedEv.name).toBe("Sự Kiện Nhân Bản Mới");
      expect(clonedEv.status).toBe("DRAFT");
      expect(clonedEv.location).toBe(sourceEv.location);
      expect(clonedEv.registrationMode).toBe(sourceEv.registrationMode);

      // Verify copied agencies and attendee types
      const clonedAgencies = await db
        .select()
        .from(schema.agencies)
        .where(eq(schema.agencies.eventId, clonedEv.id));
      expect(clonedAgencies.length).toBe(agencies.length);

      // CRITICAL: Cloned event must have ZERO registrations (§10.3, §15)
      const clonedRegistrations = await db
        .select()
        .from(schema.registrations)
        .where(eq(schema.registrations.eventId, clonedEv.id));
      expect(clonedRegistrations.length).toBe(0);
    });
  });

  // =========================================================================
  // 4. Excel Import for Invites (API #27, §25.4, §15)
  // =========================================================================
  describe("4. Excel Import for Invites (API #27, §25.4, §15)", () => {
    it("generates an Excel template with correct headers", () => {
      const buffer = generateInviteTemplateBuffer();
      expect(buffer).toBeInstanceOf(Buffer);

      const wb = XLSX.read(buffer, { type: "buffer" });
      expect(wb.SheetNames).toContain("Danh sách mời");
      const sheet = wb.Sheets["Danh sách mời"];
      const data: any[] = XLSX.utils.sheet_to_json(sheet);
      expect(data.length).toBeGreaterThan(0);
      expect(data[0]["Họ tên"]).toBeDefined();
      expect(data[0]["Số điện thoại"]).toBeDefined();
    });

    it("parses Excel, imports valid rows, skips duplicates, and reports invalid rows", async () => {
      const startsAt = new Date(Date.now() + 86400000).toISOString();
      const endsAt = new Date(Date.now() + 86400000 + 7200000).toISOString();

      const ev = await createAdminEvent(tenantId, adminUserId, {
        name: "Sự Kiện Test Import Excel",
        presetKey: "LE_MO_BAN",
        startsAt,
        endsAt,
        location: "Picity Park",
      });

      // Prepare Excel rows:
      // Row 1: Valid
      // Row 2: Duplicate of Row 1
      // Row 3: Invalid phone
      // Row 4: Valid
      const testRows = [
        { "Họ tên": "Khách A", "Số điện thoại": "0901111222", Email: "a@picity.vn" },
        { "Họ tên": "Khách Trùng", "Số điện thoại": "0901111222", Email: "trung@picity.vn" },
        { "Họ tên": "Khách Sai SĐT", "Số điện thoại": "12345", Email: "sai@picity.vn" },
        { "Họ tên": "Khách B", "Số điện thoại": "+84903333444", Email: "b@picity.vn" },
      ];

      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.json_to_sheet(testRows);
      XLSX.utils.book_append_sheet(wb, ws, "Import Test");
      const excelBuffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });

      const result = await processInviteImport(tenantId, ev.id, adminUserId, excelBuffer);

      expect(result.totalRows).toBe(4);
      expect(result.importedCount).toBe(2); // Khách A + Khách B
      expect(result.duplicateCount).toBe(1); // Row 2 duplicate
      expect(result.errorCount).toBe(1); // Row 3 invalid phone
      expect(result.errors[0].reason).toContain("không hợp lệ");

      // Verify list invites
      const inviteList = await listEventInvites(tenantId, ev.id);
      expect(inviteList.total).toBe(2);
      expect(inviteList.items.some((i) => i.phone === "0901111222")).toBe(true);
      expect(inviteList.items.some((i) => i.phone === "0903333444")).toBe(true); // +84 normalized
    });
  });

  // =========================================================================
  // 5. Dashboard 3 Big Numbers & By-Agency Report (§10.4, §15, §18.10)
  // =========================================================================
  describe("5. Dashboard 3 Big Numbers & By-Agency Report (§10.4, §15, §18.10)", () => {
    it("calculates Đã đăng ký, Đã đến, Chưa đến and By-Agency report accurately with formula", async () => {
      const startsAt = new Date(Date.now() + 86400000).toISOString();
      const endsAt = new Date(Date.now() + 86400000 + 7200000).toISOString();

      const ev = await createAdminEvent(tenantId, adminUserId, {
        name: "Sự Kiện Dashboard Test",
        presetKey: "SU_KIEN_MO",
        startsAt,
        endsAt,
        location: "Picity",
        agencies: ["Sàn Alpha", "Sàn Beta", "Sàn Gamma"],
      });

      const agencies = await db
        .select()
        .from(schema.agencies)
        .where(eq(schema.agencies.eventId, ev.id));
      const agencyAlpha = agencies.find((a) => a.name === "Sàn Alpha")!;
      const agencyBeta = agencies.find((a) => a.name === "Sàn Beta")!;
      const agencyGamma = agencies.find((a) => a.name === "Sàn Gamma")!;

      const attendeeTypes = await db
        .select()
        .from(schema.attendeeTypes)
        .where(eq(schema.attendeeTypes.eventId, ev.id));
      const atType = attendeeTypes[0];

      // Sàn Alpha: 3 registered, 2 checked-in -> attendance rate = 66.7%
      await db.insert(schema.registrations).values([
        {
          tenantId,
          eventId: ev.id,
          agencyId: agencyAlpha.id,
          attendeeTypeId: atType.id,
          fullName: "Alpha 1",
          phone: "0901000001",
          email: "alpha1@picity.vn",
          status: "CHECKED_IN",
          ticketCode: "ALP-001",
          checkedInAt: new Date().toISOString(),
          checkedInPartySize: 1,
        },
        {
          tenantId,
          eventId: ev.id,
          agencyId: agencyAlpha.id,
          attendeeTypeId: atType.id,
          fullName: "Alpha 2",
          phone: "0901000002",
          email: "alpha2@picity.vn",
          status: "CHECKED_IN",
          ticketCode: "ALP-002",
          checkedInAt: new Date().toISOString(),
          checkedInPartySize: 1,
        },
        {
          tenantId,
          eventId: ev.id,
          agencyId: agencyAlpha.id,
          attendeeTypeId: atType.id,
          fullName: "Alpha 3",
          phone: "0901000003",
          email: "alpha3@picity.vn",
          status: "REGISTERED",
          ticketCode: "ALP-003",
        },
      ]);

      // Sàn Beta: 1 registered, 0 checked-in -> attendance rate = 0.0%
      await db.insert(schema.registrations).values([
        {
          tenantId,
          eventId: ev.id,
          agencyId: agencyBeta.id,
          attendeeTypeId: atType.id,
          fullName: "Beta 1",
          phone: "0902000001",
          email: "beta1@picity.vn",
          status: "REGISTERED",
          ticketCode: "BET-001",
        },
      ]);

      // Sàn Gamma: 0 registered -> attendance rate = null (displays '—', NOT '0%')

      // Also add 1 PENDING_APPROVAL and 1 REJECTED (MUST NOT count towards registered!)
      await db.insert(schema.registrations).values([
        {
          tenantId,
          eventId: ev.id,
          agencyId: agencyAlpha.id,
          attendeeTypeId: atType.id,
          fullName: "Alpha Pending",
          phone: "0901000004",
          email: "pending@picity.vn",
          status: "PENDING_APPROVAL",
        },
        {
          tenantId,
          eventId: ev.id,
          agencyId: agencyAlpha.id,
          attendeeTypeId: atType.id,
          fullName: "Alpha Rejected",
          phone: "0901000005",
          email: "rejected@picity.vn",
          status: "REJECTED",
        },
      ]);

      const stats = await getAdminEventStats(tenantId, ev.id);
      expect(stats).not.toBeNull();

      // 3 Big Numbers
      expect(stats?.registered).toBe(4); // 3 (Alpha) + 1 (Beta) = 4
      expect(stats?.checkedIn).toBe(2); // 2 (Alpha)
      expect(stats?.notArrived).toBe(2); // 4 - 2 = 2
      expect(stats?.attendanceRatePct).toBe(50); // 2 / 4 * 100 = 50.0%
      expect(stats?.pendingApprovals).toBe(1);

      // By-Agency Breakdown
      const repAlpha = stats?.byAgency.find((a) => a.agencyId === agencyAlpha.id);
      expect(repAlpha?.registered).toBe(3);
      expect(repAlpha?.checkedIn).toBe(2);
      expect(repAlpha?.attendanceRatePct).toBe(66.7); // 2 / 3 * 100 = 66.7%

      const repBeta = stats?.byAgency.find((a) => a.agencyId === agencyBeta.id);
      expect(repBeta?.registered).toBe(1);
      expect(repBeta?.checkedIn).toBe(0);
      expect(repBeta?.attendanceRatePct).toBe(0);

      // Sàn Gamma: 0 registered -> MUST be null (§10.4, §15)
      const repGamma = stats?.byAgency.find((a) => a.agencyId === agencyGamma.id);
      expect(repGamma?.registered).toBe(0);
      expect(repGamma?.checkedIn).toBe(0);
      expect(repGamma?.attendanceRatePct).toBeNull();
    });
  });

  // =========================================================================
  // 6. Excel Export 2 Sheets (API #13, §10.4, §15)
  // =========================================================================
  describe("6. Excel Export 2 Sheets (API #13, §10.4, §15)", () => {
    it("generates a 2-sheet .xlsx workbook with 'Đăng ký' and 'Báo cáo theo Sàn'", async () => {
      const startsAt = new Date(Date.now() + 86400000).toISOString();
      const endsAt = new Date(Date.now() + 86400000 + 7200000).toISOString();

      const ev = await createAdminEvent(tenantId, adminUserId, {
        name: "Sự Kiện Xuất Excel Test",
        presetKey: "SU_KIEN_MO",
        startsAt,
        endsAt,
        location: "Picity",
      });

      const buffer = await exportEventExcelBuffer(tenantId, ev.id);
      expect(buffer).toBeInstanceOf(Buffer);

      const wb = XLSX.read(buffer, { type: "buffer" });
      expect(wb.SheetNames.length).toBe(2);
      expect(wb.SheetNames[0]).toBe("Đăng ký");
      expect(wb.SheetNames[1]).toBe("Báo cáo theo Sàn");

      // Check Sheet 1 headers include "Tổng người dự kiến đã đến" and omit legacy actualGuestCount labels (§10.4)
      const sheet1 = wb.Sheets["Đăng ký"];
      const s1Rows: any[][] = XLSX.utils.sheet_to_json(sheet1, { header: 1 });
      if (s1Rows.length > 0) {
        expect(s1Rows[0]).toContain("Tổng người dự kiến đã đến");
        expect(s1Rows[0]).not.toContain("Người đi cùng thực vào");
        expect(s1Rows[0]).not.toContain("Tổng số người thực vào");
      }

      // Check Sheet 2 contents
      const sheet2 = wb.Sheets["Báo cáo theo Sàn"];
      const s2Data: any[] = XLSX.utils.sheet_to_json(sheet2);
      expect(s2Data.length).toBeGreaterThan(0);
      // Last row must be "Tổng" (§10.4, §15)
      const lastRow = s2Data[s2Data.length - 1];
      expect(lastRow["Sàn"]).toBe("Tổng");
      expect(lastRow["Đã đăng ký"]).toBeDefined();
      expect(lastRow["Đã đến"]).toBeDefined();
      expect(lastRow["Tỉ lệ đến (%)"]).toBeDefined();
    });
  });

  // =========================================================================
  // 7. Email Settings Tab (API #15, §10.5, §15)
  // =========================================================================
  describe("7. Email Settings Tab (API #15, §10.5, §15)", () => {
    it("manages 3 separate sender fields and validates constraints", async () => {
      const initial = await getTenantEmailSettings(tenantId);
      expect(initial.level).toBe(1);
      expect(initial.fromName).toBeDefined();
      expect(initial.fromEmail).toBeDefined();

      // Update with valid 3 separate fields
      const updated = await updateTenantEmailSettings(tenantId, adminUserId, {
        fromName: "Ban Tổ Chức Skyline Event",
        replyTo: "support-event@picity.vn",
        invitationSubject: "Vé Mời Dự Án Mới",
      });

      expect(updated.fromName).toBe("Ban Tổ Chức Skyline Event");
      expect(updated.replyTo).toBe("support-event@picity.vn");
      expect(updated.invitationSubject).toBe("Vé Mời Dự Án Mới");

      // Validate: Rejects newline in fromName
      await expect(
        updateTenantEmailSettings(tenantId, adminUserId, {
          fromName: "Tên\nCó Dòng Mới",
        })
      ).rejects.toMatchObject({
        statusCode: 422,
        code: "INVALID_FROM_NAME",
      });

      // Validate: Rejects invalid email
      await expect(
        updateTenantEmailSettings(tenantId, adminUserId, {
          replyTo: "invalid-email-string",
        })
      ).rejects.toMatchObject({
        statusCode: 422,
        code: "INVALID_REPLY_TO",
      });
    });

    it("sends test email to admin", async () => {
      const result = await testSendEmail(tenantId, "test-admin@picity.vn");
      expect(result.success).toBe(true);
      expect(result.message).toContain("thành công");
    });
  });

  // =========================================================================
  // 8. Embed Form Configuration (§26, API #32, §15)
  // =========================================================================
  describe("8. Embed Form Configuration (§26, API #32, §15)", () => {
    it("normalizes origins, rejects wildcards, and strips paths/queries", () => {
      expect(normalizeOrigin("skyzen.vn")).toBe("https://skyzen.vn");
      expect(normalizeOrigin("https://skyzen.vn/")).toBe("https://skyzen.vn");
      expect(normalizeOrigin("https://Skyzen.VN/path?foo=bar")).toBe("https://skyzen.vn");
      expect(normalizeOrigin("localhost:3000")).toBe("https://localhost:3000");

      // Wildcard is strictly forbidden (§26.1, §15)
      expect(normalizeOrigin("*")).toBeNull();
      expect(normalizeOrigin("https://*.skyzen.vn")).toBeNull();
      expect(normalizeOrigin("http://unsecure-domain.vn")).toBeNull();
    });
  });

  // =========================================================================
  // 9. Dry Run "Chạy thử 1 lượt" (§10.3, §18.8, §15)
  // =========================================================================
  describe("9. Dry Run 'Chạy thử 1 lượt' (§10.3, §18.8, §15)", () => {
    it("picks publicSelectable attendeeType even when VIP has lower sortOrder, handles INVITE_ONLY + required customFields, and cleans up test data", async () => {
      const startsAt = new Date(Date.now() + 86400000).toISOString();
      const endsAt = new Date(Date.now() + 86400000 + 7200000).toISOString();

      const ev = await createAdminEvent(tenantId, adminUserId, {
        name: "Sự Kiện Chạy Thử 1 Lượt",
        presetKey: "LE_MO_BAN",
        registrationMode: "INVITE_ONLY",
        startsAt,
        endsAt,
        location: "Picity Sky Park",
        formConfig: {
          requireSaleCode: true,
          requireAgency: true,
          customFields: [
            { key: "cong_ty", label: "Công ty", type: "text", required: true },
            { key: "so_khach", label: "Số lượng", type: "number", required: true },
            { key: "nguon", label: "Nguồn", type: "select", required: true, options: ["Facebook", "Zalo"] },
          ],
        },
      });

      // Force VIP attendee type to have lowest sortOrder (0) so naive query would pick VIP!
      await db
        .update(schema.attendeeTypes)
        .set({ sortOrder: 0 })
        .where(and(eq(schema.attendeeTypes.eventId, ev.id), eq(schema.attendeeTypes.code, "VIP")));
      await db
        .update(schema.attendeeTypes)
        .set({ sortOrder: 5 })
        .where(and(eq(schema.attendeeTypes.eventId, ev.id), eq(schema.attendeeTypes.publicSelectable, true)));

      const dryRun = await runEventDryRun(tenantId, ev.id, "admin@picity.vn");

      expect(dryRun.ready).toBe(true);
      expect(dryRun.message).toBe("Đã sẵn sàng mở đăng ký");
      expect(dryRun.checks.registration).toBe(true);
      expect(dryRun.checks.email).toBe(true);
      expect(dryRun.checks.checkin).toBe(true);
      expect(dryRun.checks.lcd).toBe(true);
      expect(dryRun.stepStates).toEqual({
        registration: "PASS",
        email: "PASS",
        checkin: "PASS",
        lcd: "PASS",
      });

      // Verify automatic cleanup: no test registration or temporary invite leftover in DB
      const testRegs = await db
        .select()
        .from(schema.registrations)
        .where(eq(schema.registrations.eventId, ev.id));
      expect(testRegs.length).toBe(0);
      const testInvites = await db
        .select()
        .from(schema.inviteListEntries)
        .where(eq(schema.inviteListEntries.eventId, ev.id));
      expect(testInvites.length).toBe(0);
    });

    it("reports Situation #2 exact wording & focus target for missing required select field, keeping later steps NOT_RUN", async () => {
      const startsAt = new Date(Date.now() + 86400000).toISOString();
      const endsAt = new Date(Date.now() + 86400000 + 7200000).toISOString();

      const ev = await createAdminEvent(tenantId, adminUserId, {
        name: "Sự Kiện Thiếu Lựa Chọn Select",
        presetKey: "SU_KIEN_MO",
        startsAt,
        endsAt,
        location: "Picity",
        formConfig: {
          requireSaleCode: false,
          requireAgency: true,
          customFields: [
            {
              key: "ma_sale_chon",
              label: "Mã sale",
              type: "select",
              required: true,
              options: [],
            },
          ],
        },
      });

      const dryRun = await runEventDryRun(tenantId, ev.id, "admin@picity.vn");
      expect(dryRun.ready).toBe(false);
      expect(dryRun.errorPanel?.happened).toBe(
        "Chạy thử dừng ở bước 1 vì thiếu trường bắt buộc 'Mã sale'."
      );
      expect(dryRun.errorPanel?.actionNeeded).toBeTruthy();
      expect(dryRun.errorPanel?.action.label).toBe("Xem trường 'Mã sale'");
      expect(dryRun.errorPanel?.action.step).toBe(2);
      expect(dryRun.errorPanel?.action.focusFieldKey).toBe("ma_sale_chon");
      expect(dryRun.stepStates).toEqual({
        registration: "FAIL",
        email: "NOT_RUN",
        checkin: "NOT_RUN",
        lcd: "NOT_RUN",
      });
    });

    it("implements all remaining §18.8 error table situations (#1, #3, #4, #5, #6, #7, #8), auto-retry (Luật 3), and Wizard UI structure", async () => {
      const startsAt = new Date(Date.now() + 86400000).toISOString();
      const endsAt = new Date(Date.now() + 86400000 + 7200000).toISOString();

      const baseEv = await createAdminEvent(tenantId, adminUserId, {
        name: "Sự Kiện Test 8 Tình Huống",
        presetKey: "SU_KIEN_MO",
        startsAt,
        endsAt,
        location: "Picity",
      });

      // Situation #1: Auto-retry 1x on ATTENDEE_TYPE_NOT_SELECTABLE, then report system error without blaming user config
      let regAttempts = 0;
      const sit1 = await runEventDryRun(tenantId, baseEv.id, "admin@picity.vn", {
        registerFn: async () => {
          regAttempts++;
          return {
            success: false,
            statusCode: 400,
            code: "ATTENDEE_TYPE_NOT_SELECTABLE",
            message: "Loại không được tự chọn",
          };
        },
      });
      expect(regAttempts).toBe(2);
      expect(sit1.errorPanel?.isSystemOrDryRunError).toBe(true);
      expect(sit1.errorPanel?.happened).toContain("không cho khách tự đăng ký");
      expect(sit1.errorPanel?.actionNeeded).toBe(
        "Sự kiện của bạn không sai gì, bạn không cần sửa gì."
      );
      expect(sit1.errorPanel?.action.label).toBe("Chạy thử lại bằng loại 'Khách'");
      expect(sit1.errorPanel?.action.kind).toBe("retry");
      expect(sit1.errorPanel?.happened).not.toContain("ATTENDEE_TYPE_NOT_SELECTABLE");
      expect(sit1.details).toContain("ATTENDEE_TYPE_NOT_SELECTABLE");

      // Situation #6: Step 2 Email fails after 1x auto-retry -> stops before Steps 3 & 4
      let emailAttempts = 0;
      const sit6 = await runEventDryRun(tenantId, baseEv.id, "admin@picity.vn", {
        sendEmailFn: async () => {
          emailAttempts++;
          throw new Error("SMTP timeout");
        },
      });
      expect(emailAttempts).toBe(2);
      expect(sit6.stepStates).toEqual({
        registration: "PASS",
        email: "FAIL",
        checkin: "NOT_RUN",
        lcd: "NOT_RUN",
      });
      expect(sit6.errorPanel?.happened).toBe("Tạo vé xong nhưng chưa gửi được email thử.");
      expect(sit6.errorPanel?.actionNeeded).toBe("Kiểm tra lại email dùng để gửi thư.");
      expect(sit6.errorPanel?.action.label).toBe("Mở Tích hợp Email");
      expect(sit6.errorPanel?.action.href).toBe("/admin/settings/email");

      // Situation #7: Step 3 Check-in fails after 1x auto-retry -> Step 4 remains NOT_RUN
      let checkinAttempts = 0;
      const sit7 = await runEventDryRun(tenantId, baseEv.id, "admin@picity.vn", {
        verifyCheckinFn: async () => {
          checkinAttempts++;
          return { result: "INVALID", message: "Simulated checkin error" } as any;
        },
      });
      expect(checkinAttempts).toBe(2);
      expect(sit7.stepStates).toEqual({
        registration: "PASS",
        email: "PASS",
        checkin: "FAIL",
        lcd: "NOT_RUN",
      });
      expect(sit7.errorPanel?.happened).toBe("Vé đã tạo xong nhưng quét thử chưa được.");
      expect(sit7.errorPanel?.actionNeeded).toBe("Đây là lỗi hệ thống, bạn không cần sửa gì.");
      expect(sit7.errorPanel?.action.label).toBe("Chạy thử lại");

      // Situation #8: Step 4 LCD fails/slow > 2s after 1x auto-retry
      const sit8 = await runEventDryRun(tenantId, baseEv.id, "admin@picity.vn", {
        getLcdStateFn: async () => null,
        lcdTimeoutMs: 50,
        lcdEmitFallbackOnRetry: false,
      });
      expect(sit8.stepStates).toEqual({
        registration: "PASS",
        email: "PASS",
        checkin: "PASS",
        lcd: "FAIL",
      });
      expect(sit8.errorPanel?.happened).toContain("Màn chào mở chậm hơn 2 giây (");
      expect(sit8.errorPanel?.actionNeeded).toBe("Đây là lỗi hệ thống, bạn không cần sửa gì.");
      expect(sit8.errorPanel?.action.label).toBe("Chạy thử lại");

      // Situation #4 & #5: Expired deadline & Full capacity
      const expiredEv = await createAdminEvent(tenantId, adminUserId, {
        name: "Sự Kiện Hết Hạn",
        presetKey: "SU_KIEN_MO",
        startsAt,
        endsAt,
        registrationDeadline: new Date(Date.now() - 3600000).toISOString(),
        location: "Picity",
      });
      const sit4 = await runEventDryRun(tenantId, expiredEv.id, "admin@picity.vn");
      expect(sit4.errorPanel?.happened).toContain("Sự kiện đã hết hạn đăng ký (hạn ngày ");
      expect(sit4.errorPanel?.action.label).toBe("Đổi hạn đăng ký");
      expect(sit4.errorPanel?.action.step).toBe(1);

      const sit5 = await runEventDryRun(tenantId, baseEv.id, "admin@picity.vn", {
        registerFn: async () => ({
          success: false,
          statusCode: 409,
          code: "EVENT_FULL",
          message: "Full",
        }),
      });
      expect(sit5.errorPanel?.happened).toContain("Sự kiện đã đủ số người (");
      expect(sit5.errorPanel?.action.label).toBe("Tăng sức chứa");
      expect(sit5.errorPanel?.action.step).toBe(1);

      // Situation #3: No active agencies
      await db
        .update(schema.agencies)
        .set({ isActive: false })
        .where(eq(schema.agencies.eventId, baseEv.id));
      const sit3 = await runEventDryRun(tenantId, baseEv.id, "admin@picity.vn");
      expect(sit3.errorPanel?.happened).toBe("Chạy thử dừng ở bước 1 vì chưa có Sàn nào đang hoạt động.");
      expect(sit3.errorPanel?.actionNeeded).toBe(
        "Khách đăng ký phải chọn Sàn nên cần ít nhất 1 Sàn."
      );
      expect(sit3.errorPanel?.action.label).toBe("Chọn Sàn");
      expect(sit3.errorPanel?.action.step).toBe(2);

      // Wizard UI structure check (§18.8)
      const wizardSrc = fs.readFileSync(
        path.join(process.cwd(), "components", "admin", "event-wizard.tsx"),
        "utf8"
      );
      expect(wizardSrc).toContain("Đang chạy");
      expect(wizardSrc).toContain("✓ Đạt");
      expect(wizardSrc).toContain("✕ Chưa đạt");
      expect(wizardSrc).toContain("Chưa chạy");
      expect(wizardSrc).toContain("Chi tiết kỹ thuật");
      expect(wizardSrc).toContain("errorPanel?.happened");
      expect(wizardSrc).toContain("errorPanel?.actionNeeded");
    });
  });

  // =========================================================================
  // 10. §18.15 UX & Operational Readiness (Wizard + Dashboard 1-day Banner)
  // =========================================================================
  describe("10. §18.15 UX & Operational Readiness", () => {
    it("tracks assignedReceptionistsCount and fallbackListDownloaded automatically for Dashboard & Step 4/5", async () => {
      const startsAt = new Date(Date.now() + 20 * 3600000).toISOString();
      const endsAt = new Date(Date.now() + 24 * 3600000).toISOString();

      const ev = await createAdminEvent(tenantId, adminUserId, {
        name: "Sự Kiện Ngày Mai",
        presetKey: "SU_KIEN_MO",
        startsAt,
        endsAt,
        location: "Picity Hub",
      });

      // Initially 0 receptionists & fallbackListDownloaded = false
      const beforeDetail = await getAdminEvent(tenantId, ev.id);
      const beforeStats = await getAdminEventStats(tenantId, ev.id);
      expect(beforeDetail?.assignedReceptionistsCount).toBe(0);
      expect(beforeStats?.operationalReadiness?.assignedReceptionistsCount).toBe(0);
      expect(beforeStats?.operationalReadiness?.fallbackListDownloaded).toBe(false);

      // Assign a RECEPTIONIST user
      const [recepUser] = await db
        .insert(schema.users)
        .values({
          tenantId,
          email: `recep-ux-${Date.now()}@picity.vn`,
          name: "Lễ Tân UX",
          role: "RECEPTIONIST",
          isActive: true,
        })
        .returning();

      await db.insert(schema.eventAssignments).values({
        tenantId,
        eventId: ev.id,
        userId: recepUser.id,
        assignmentRole: "RECEPTIONIST",
      });

      // Download fallback list via API #31
      const fbReq = new NextRequest(
        `http://localhost:3000/api/admin/events/${ev.id}/fallback-list?groupBy=agency&format=xlsx`,
        {
          headers: {
            "x-user-id": adminUserId,
            "x-tenant-id": tenantId,
          },
        }
      );
      const fbRes = await getFallbackListApi(fbReq, {
        params: Promise.resolve({ id: ev.id }),
      });
      expect(fbRes.status).toBe(200);

      const afterDetail = await getAdminEvent(tenantId, ev.id);
      const afterStats = await getAdminEventStats(tenantId, ev.id);
      expect(afterDetail?.assignedReceptionistsCount).toBe(1);
      expect(afterStats?.operationalReadiness?.assignedReceptionistsCount).toBe(1);
      expect(afterStats?.operationalReadiness?.fallbackListDownloaded).toBe(true);
    });

    it("enforces §18.15 Wizard & Dashboard UX structure without tour overlays or alert() popups", () => {
      const root = process.cwd();
      const wizardSrc = fs.readFileSync(
        path.join(root, "components", "admin", "event-wizard.tsx"),
        "utf8"
      );
      const dashboardSrc = fs.readFileSync(
        path.join(root, "app", "admin", "events", "[id]", "dashboard", "page.tsx"),
        "utf8"
      );

      // Wizard §18.15 checks
      expect(wizardSrc).toContain("Bước {step}/5 — {currentStepMeta.title}");
      expect(wizardSrc).toContain("Đã lưu nháp lúc");
      expect(wizardSrc).toContain("Đang lưu…");
      expect(wizardSrc).toContain("Bạn đang làm dở sự kiện");
      expect(wizardSrc).toContain("Tiếp tục từ bước");
      expect(wizardSrc).toContain("Bỏ bản nháp");
      expect(wizardSrc).toContain("Tóm tắt 4 bước đã thiết lập");
      expect(wizardSrc).toContain("Cần xem lại");
      expect(wizardSrc).toContain("Lưu & Quay lại Kiểm tra");
      expect(wizardSrc).toContain("Chưa chạy");
      expect(wizardSrc).toContain("Sự kiện đã mở đăng ký");
      expect(wizardSrc).toContain("Gửi link cho sale");
      expect(wizardSrc).toContain("Xem trang đăng ký như sale thấy");
      expect(wizardSrc).toContain("Nhớ tải danh sách dự phòng trước ngày sự kiện");
      expect(wizardSrc).not.toContain("alert(");

      // Dashboard 1-day-before operational banner §18.15
      expect(dashboardSrc).toContain("Ngày mai sự kiện diễn ra — kiểm tra:");
      expect(dashboardSrc).toContain("đã tải danh sách dự phòng");
      expect(dashboardSrc).toContain("đã gán đủ lễ tân");
      expect(dashboardSrc).toContain("link đăng ký đã gửi cho sale");
    });
  });
});
