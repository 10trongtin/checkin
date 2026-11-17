import { describe, it, expect, beforeAll, afterAll } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { eq, and, sql } from "drizzle-orm";
import { GET as getCheckinContextApi } from "@/app/api/checkin/context/route";
import { POST as postWalkInApi } from "@/app/api/checkin/walk-in/route";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { signTicket } from "@/lib/ticket/crypto";
import { generateTicketCode } from "@/lib/ticket/code";
import {
  verifyAndCheckIn,
  manualLookup,
  walkInRegisterAndCheckIn,
  getOfflineFallbackList,
  parseQrPayload,
  maskPhone,
} from "@/lib/checkin/service";
import { getLcdState, validateLcdToken } from "@/lib/lcd/service";
import { lcdBus } from "@/lib/lcd/events";

describe("Reception & LCD Display — Task T5 (§7.3, §7.4, §10.1, §10.2, §25.2, §25.6, §25.10)", () => {
  const tenantSlug = "t5-test-tenant";
  let tenantId: string;
  let userId: string;
  let eventId: string;
  let otherEventId: string;
  let agencyId: string;
  let attendeeTypeIdVip: string;
  let attendeeTypeIdStandard: string;

  const lcdToken = "lcd-secret-token-t5";

  beforeAll(async () => {
    // 1. Clean up old test data
    await db.delete(schema.tenants).where(eq(schema.tenants.slug, tenantSlug));
    await db.delete(schema.tenants).where(eq(schema.tenants.slug, "t5-other-tenant"));

    // 2. Create Tenant & User
    const [t] = await db
      .insert(schema.tenants)
      .values({
        name: "Tenant T5 Checkin",
        slug: tenantSlug,
        plan: "INTERNAL",
      })
      .returning();
    tenantId = t.id;

    const [u] = await db
      .insert(schema.users)
      .values({
        tenantId,
        email: "receptionist-t5@picity.vn",
        name: "Lễ Tân T5",
        role: "RECEPTIONIST",
      })
      .returning();
    userId = u.id;

    // 3. Create Main Event with LCD Config
    const startsAt = new Date(Date.now() + 3600000).toISOString();
    const endsAt = new Date(Date.now() + 7200000).toISOString();

    const [ev] = await db
      .insert(schema.events)
      .values({
        tenantId,
        createdBy: userId,
        name: "Lễ Mở Bán Picity Sky Park T5",
        slug: "le-mo-ban-picity-t5",
        startsAt,
        endsAt,
        location: "Trung tâm Hội nghị Picity",
        registrationDeadline: endsAt,
        ticketPrefix: "PCT",
        status: "OPEN",
        capacity: 100,
        companionsEnabled: true,
        lcdConfig: {
          token: lcdToken,
          welcomeDurationSeconds: 8,
        },
      })
      .returning();
    eventId = ev.id;

    // Create another event for WRONG_EVENT test
    const [evOther] = await db
      .insert(schema.events)
      .values({
        tenantId,
        createdBy: userId,
        name: "Sự kiện khác T5",
        slug: "su-kien-khac-t5",
        startsAt,
        endsAt,
        location: "Địa điểm khác",
        registrationDeadline: endsAt,
        ticketPrefix: "OTHER",
        status: "OPEN",
      })
      .returning();
    otherEventId = evOther.id;

    // 4. Create Agency & Attendee Types
    const [ag] = await db
      .insert(schema.agencies)
      .values({
        tenantId,
        eventId,
        name: "Sàn Đất Xanh Miền Đông",
      })
      .returning();
    agencyId = ag.id;

    const [atVip] = await db
      .insert(schema.attendeeTypes)
      .values({
        tenantId,
        eventId,
        code: "VIP",
        name: "Khách VIP",
        colorHex: "#FFD700",
        receptionNote: "Hộ tống khách lên tầng 2 phòng VIP",
      })
      .returning();
    attendeeTypeIdVip = atVip.id;

    const [atStd] = await db
      .insert(schema.attendeeTypes)
      .values({
        tenantId,
        eventId,
        code: "KHACH",
        name: "Khách Mời Tiêu Chuẩn",
        colorHex: "#00D2D3",
      })
      .returning();
    attendeeTypeIdStandard = atStd.id;
  });

  afterAll(async () => {
    // Teardown
    await db.delete(schema.registrationConsents).where(eq(schema.registrationConsents.tenantId, tenantId));
    await db.delete(schema.integrationDeliveries).where(eq(schema.integrationDeliveries.tenantId, tenantId));
    await db.delete(schema.emailLogs).where(eq(schema.emailLogs.tenantId, tenantId));
    await db.delete(schema.jobs).where(eq(schema.jobs.tenantId, tenantId));
    await db.delete(schema.auditLogs).where(eq(schema.auditLogs.tenantId, tenantId));
    await db.delete(schema.registrations).where(eq(schema.registrations.tenantId, tenantId));
    await db.delete(schema.attendeeTypes).where(eq(schema.attendeeTypes.tenantId, tenantId));
    await db.delete(schema.agencies).where(eq(schema.agencies.tenantId, tenantId));
    await db.delete(schema.events).where(eq(schema.events.tenantId, tenantId));
    await db.delete(schema.users).where(eq(schema.users.tenantId, tenantId));
    await db.delete(schema.tenants).where(eq(schema.tenants.id, tenantId));
  });

  // =========================================================================
  // 1. QR Payload Parsing & Verification (§7.2, §7.4)
  // =========================================================================
  describe("QR Payload Parsing & Verification (§7.2, §7.4)", () => {
    it("parses full URL, query string, and direct ticket code accurately", () => {
      const p1 = parseQrPayload("https://checkin.picity.vn/checkin/verify?t=PCT-8K2F9A&s=abc123sig");
      expect(p1).toEqual({ ticketCode: "PCT-8K2F9A", signature: "abc123sig" });

      const p2 = parseQrPayload("t=PCT-999ZZZ&s=signature456");
      expect(p2).toEqual({ ticketCode: "PCT-999ZZZ", signature: "signature456" });

      const p3 = parseQrPayload("PCT-123456");
      expect(p3).toEqual({ ticketCode: "PCT-123456" });

      const pInvalid = parseQrPayload("https://malicious.site/random");
      expect(pInvalid).toBeNull();
    });

    it("masks phone number properly showing only start and end digits (§10.1)", () => {
      expect(maskPhone("0907123456")).toBe("090****456");
      expect(maskPhone("0988776655")).toBe("098****655");
    });
  });

  // =========================================================================
  // 2. Camera QR Verification & Signature Enforcement (§7.2, §7.4)
  // =========================================================================
  describe("Camera QR Verification & Signature Enforcement (§7.2, §7.4)", () => {
    it("verifies valid QR signature and performs successful check-in (SUCCESS)", async () => {
      const ticketCode = generateTicketCode("PCT");
      const signature = signTicket(ticketCode, eventId);

      const [reg] = await db
        .insert(schema.registrations)
        .values({
          tenantId,
          eventId,
          agencyId,
          attendeeTypeId: attendeeTypeIdVip,
          fullName: "Nguyễn Văn VIP",
          phone: "0901112233",
          email: "vip@picity.vn",
          ticketCode,
          ticketSignature: signature,
          status: "REGISTERED",
          plannedGuestCount: 2,
        })
        .returning();

      // Grant LCD consent (§25.9)
      await db.insert(schema.registrationConsents).values({
        tenantId,
        registrationId: reg.id,
        purposeKey: "LCD_DISPLAY",
        granted: true,
        textVersion: "1.0",
        textHash: "hash-lcd-vip",
        source: "PUBLIC",
      });

      const qrPayload = `https://checkin.picity.vn/checkin/verify?t=${ticketCode}&s=${signature}`;
      const result = await verifyAndCheckIn({
        payload: qrPayload,
        eventId,
        checkedInBy: userId,
      });

      expect(result.result).toBe("SUCCESS");
      expect(result.fullName).toBe("Nguyễn Văn VIP");
      expect(result.agencyName).toBe("Sàn Đất Xanh Miền Đông");
      expect(result.attendeeType?.name).toBe("Khách VIP");
      expect(result.attendeeType?.receptionNote).toBe("Hộ tống khách lên tầng 2 phòng VIP");
      expect(result.plannedGuestCount).toBe(2);
      expect(result.checkedInPartySize).toBe(3); // 1 + 2 planned guests
      expect(result.checkedInAt).toBeTruthy();

      // Verify in DB
      const updated = await db
        .select()
        .from(schema.registrations)
        .where(eq(schema.registrations.id, reg.id));
      expect(updated[0].status).toBe("CHECKED_IN");
      expect(updated[0].checkedInAt).toBeTruthy();
    });

    it("rejects tampered QR payload or invalid signature (INVALID)", async () => {
      const ticketCode = generateTicketCode("PCT");
      const validSig = signTicket(ticketCode, eventId);

      await db.insert(schema.registrations).values({
        tenantId,
        eventId,
        agencyId,
        attendeeTypeId: attendeeTypeIdStandard,
        fullName: "Trần Giả Mạo",
        phone: "0909998877",
        email: "fake@picity.vn",
        ticketCode,
        ticketSignature: validSig,
        status: "REGISTERED",
      });

      // Tampered signature
      const tamperedPayload = `https://checkin.picity.vn/checkin/verify?t=${ticketCode}&s=TAMPERED_SIG_12345`;
      const result = await verifyAndCheckIn({
        payload: tamperedPayload,
        eventId,
      });

      expect(result.result).toBe("INVALID");
      expect(result.message).toContain("không hợp lệ");
    });

    it("rejects ticket scanned at the wrong event (WRONG_EVENT)", async () => {
      const ticketCode = generateTicketCode("OTHER");
      const signature = signTicket(ticketCode, otherEventId);

      await db.insert(schema.registrations).values({
        tenantId,
        eventId: otherEventId, // Belongs to other event!
        agencyId,
        attendeeTypeId: attendeeTypeIdStandard,
        fullName: "Khách Nhầm Sự Kiện",
        phone: "0908887766",
        email: "wrong@picity.vn",
        ticketCode,
        ticketSignature: signature,
        status: "REGISTERED",
      });

      // Receptionist scans at main eventId
      const result = await verifyAndCheckIn({
        ticketCode,
        eventId, // Scanned at main event
      });

      expect(result.result).toBe("WRONG_EVENT");
      expect(result.message).toContain("thuộc sự kiện khác");
    });

    it("rejects expired ticket (EXPIRED)", async () => {
      const ticketCode = generateTicketCode("PCT");
      const signature = signTicket(ticketCode, eventId);

      // Create an event that expired yesterday
      const startsAtPast = new Date(Date.now() - 100000000).toISOString();
      const endsAtPast = new Date(Date.now() - 86400000).toISOString();
      const [evPast] = await db
        .insert(schema.events)
        .values({
          tenantId,
          createdBy: userId,
          name: "Sự kiện hôm qua đã hết hạn",
          slug: "su-kien-hom-qua-t5",
          startsAt: startsAtPast,
          endsAt: endsAtPast,
          location: "Địa điểm cũ",
          registrationDeadline: startsAtPast,
          ticketExpiresAt: endsAtPast, // Expired!
          status: "CLOSED",
        })
        .returning();

      await db.insert(schema.registrations).values({
        tenantId,
        eventId: evPast.id,
        agencyId,
        attendeeTypeId: attendeeTypeIdStandard,
        fullName: "Khách Đến Muộn",
        phone: "0905554433",
        email: "late@picity.vn",
        ticketCode,
        ticketSignature: signature,
        status: "REGISTERED",
      });

      const result = await verifyAndCheckIn({
        ticketCode,
        eventId: evPast.id,
      });

      expect(result.result).toBe("EXPIRED");
      expect(result.message).toContain("hết hạn");
    });
  });

  // =========================================================================
  // 3. Concurrency Race: 2 Scanners Simultaneously (§7.3, §10.1)
  // =========================================================================
  describe("Concurrency Race: 2 Scanners Simultaneously (§7.3, §10.1)", () => {
    it("ensures exactly ONE SUCCESS and ONE ALREADY_CHECKED_IN when scanned concurrently", async () => {
      const ticketCode = generateTicketCode("PCT");
      const signature = signTicket(ticketCode, eventId);

      await db.insert(schema.registrations).values({
        tenantId,
        eventId,
        agencyId,
        attendeeTypeId: attendeeTypeIdStandard,
        fullName: "Võ Đua Đồng Thời",
        phone: "0902223344",
        email: "race@picity.vn",
        ticketCode,
        ticketSignature: signature,
        status: "REGISTERED",
      });

      // Simulate 2 receptionists scanning at the exact same millisecond
      const [resA, resB] = await Promise.all([
        verifyAndCheckIn({ ticketCode, eventId, checkedInBy: userId }),
        verifyAndCheckIn({ ticketCode, eventId, checkedInBy: userId }),
      ]);

      const results = [resA.result, resB.result].sort();
      expect(results).toEqual(["ALREADY_CHECKED_IN", "SUCCESS"]);

      // Verify the loser received the winner's check-in timestamp
      const loser = resA.result === "ALREADY_CHECKED_IN" ? resA : resB;
      const winner = resA.result === "SUCCESS" ? resA : resB;

      expect(new Date(loser.firstCheckedInAt!).getTime()).toBe(new Date(winner.checkedInAt!).getTime());
    });

    it("returns ALREADY_CHECKED_IN with previous check-in time on subsequent scans", async () => {
      const ticketCode = generateTicketCode("PCT");
      const signature = signTicket(ticketCode, eventId);

      await db.insert(schema.registrations).values({
        tenantId,
        eventId,
        agencyId,
        attendeeTypeId: attendeeTypeIdStandard,
        fullName: "Lê Checkin Lại",
        phone: "0903334455",
        email: "repeat@picity.vn",
        ticketCode,
        ticketSignature: signature,
        status: "REGISTERED",
      });

      const firstScan = await verifyAndCheckIn({ ticketCode, eventId });
      expect(firstScan.result).toBe("SUCCESS");

      const secondScan = await verifyAndCheckIn({ ticketCode, eventId });
      expect(secondScan.result).toBe("ALREADY_CHECKED_IN");
      expect(new Date(secondScan.firstCheckedInAt!).getTime()).toBe(new Date(firstScan.checkedInAt!).getTime());
      expect(secondScan.fullName).toBe("Lê Checkin Lại");
    });
  });

  // =========================================================================
  // 4. LCD Display & Avatar Consent Rules (§10.2, §25.9)
  // =========================================================================
  describe("LCD Display & Avatar Consent Rules (§10.2, §25.9)", () => {
    it("hides avatar on LCD when attendee did NOT grant LCD_DISPLAY consent (§25.9)", async () => {
      const ticketCode = generateTicketCode("PCT");
      const signature = signTicket(ticketCode, eventId);

      const [reg] = await db
        .insert(schema.registrations)
        .values({
          tenantId,
          eventId,
          agencyId,
          attendeeTypeId: attendeeTypeIdStandard,
          fullName: "Phạm Giấu Mặt",
          phone: "0906665544",
          email: "private@picity.vn",
          avatarUrl: "https://picity.vn/avatars/real-photo.jpg",
          ticketCode,
          ticketSignature: signature,
          status: "REGISTERED",
        })
        .returning();

      // Attendee granted EVENT_PROCESSING but DENIED LCD_DISPLAY
      await db.insert(schema.registrationConsents).values({
        tenantId,
        registrationId: reg.id,
        purposeKey: "LCD_DISPLAY",
        granted: false, // DENIED
        textVersion: "1.0",
        textHash: "hash-denied",
        source: "PUBLIC",
      });

      const checkinRes = await verifyAndCheckIn({ ticketCode, eventId });
      expect(checkinRes.result).toBe("SUCCESS");
      // Must be null to respect privacy (§25.9)
      expect(checkinRes.avatarUrl).toBeNull();
    });

    it("validates LCD token properly without falling back to eventId (§10.2, #15)", async () => {
      const validCheck = await validateLcdToken(eventId, lcdToken);
      expect(validCheck.valid).toBe(true);

      const invalidCheck = await validateLcdToken(eventId, "wrong-token-123");
      expect(invalidCheck.valid).toBe(false);

      const eventIdFallbackCheck = await validateLcdToken(eventId, eventId);
      expect(eventIdFallbackCheck.valid).toBe(false);

      const [evNoToken] = await db
        .insert(schema.events)
        .values({
          tenantId,
          createdBy: userId,
          name: "Sự kiện thiếu LCD token",
          slug: `su-kien-thieu-lcd-${Date.now()}`,
          startsAt: new Date().toISOString(),
          endsAt: new Date(Date.now() + 3600000).toISOString(),
          location: "Phòng họp",
          registrationDeadline: new Date().toISOString(),
          lcdConfig: {},
          status: "OPEN",
        })
        .returning();

      const missingTokenCheck = await validateLcdToken(evNoToken.id, evNoToken.id);
      expect(missingTokenCheck.valid).toBe(false);
    });

    it("retrieves LCD state snapshot with realtime counters and recent check-ins", async () => {
      const lcdState = await getLcdState(eventId, lcdToken);
      expect(lcdState).not.toBeNull();
      expect(lcdState!.event.name).toBe("Lễ Mở Bán Picity Sky Park T5");
      expect(lcdState!.event.welcomeDurationSeconds).toBe(8);
      expect(lcdState!.stats.registered).toBeGreaterThan(0);
      expect(lcdState!.stats.checkedIn).toBeGreaterThan(0);
      expect(lcdState!.recentCheckins.length).toBeGreaterThan(0);
    });
  });

  // =========================================================================
  // 5. 2-Step Manual Lookup (API #7, §10.1)
  // =========================================================================
  describe("2-Step Manual Lookup (API #7, §10.1)", () => {
    it("looks up attendee by phone number with masked phone (Step 1)", async () => {
      const ticketCode = generateTicketCode("PCT");
      const signature = signTicket(ticketCode, eventId);

      await db.insert(schema.registrations).values({
        tenantId,
        eventId,
        agencyId,
        attendeeTypeId: attendeeTypeIdVip,
        fullName: "Hoàng Tra Tay",
        phone: "0907891234",
        email: "tratay@picity.vn",
        ticketCode,
        ticketSignature: signature,
        status: "REGISTERED",
      });

      const lookup = await manualLookup({ eventId, phone: "0907891234" });
      expect(lookup.found).toBe(true);
      expect(lookup.registration?.fullName).toBe("Hoàng Tra Tay");
      expect(lookup.registration?.phoneMasked).toBe("090****234");
      expect(lookup.registration?.ticketCode).toBe(ticketCode);
      expect(lookup.registration?.attendeeType.name).toBe("Khách VIP");
    });

    it("looks up attendee by ticket code", async () => {
      const ticketCode = generateTicketCode("PCT");
      const signature = signTicket(ticketCode, eventId);

      await db.insert(schema.registrations).values({
        tenantId,
        eventId,
        agencyId,
        attendeeTypeId: attendeeTypeIdStandard,
        fullName: "Đỗ Tra Mã",
        phone: "0908765432",
        email: "trama@picity.vn",
        ticketCode,
        ticketSignature: signature,
        status: "REGISTERED",
      });

      const lookup = await manualLookup({ eventId, ticketCode });
      expect(lookup.found).toBe(true);
      expect(lookup.registration?.fullName).toBe("Đỗ Tra Mã");
      expect(lookup.registration?.status).toBe("REGISTERED");
    });

    it("normalizes +84 and 84 phone prefixes during manual lookup (#15)", async () => {
      const plus84 = await manualLookup({ eventId, phone: "+84 907 891 234" });
      expect(plus84.found).toBe(true);
      expect(plus84.registration?.fullName).toBe("Hoàng Tra Tay");

      const bare84 = await manualLookup({ eventId, phone: "84907891234" });
      expect(bare84.found).toBe(true);
      expect(bare84.registration?.fullName).toBe("Hoàng Tra Tay");
    });

    it("blocks check-in of PENDING_APPROVAL registration (#3)", async () => {
      const pendingCode = generateTicketCode("PCT");
      await db.insert(schema.registrations).values({
        tenantId,
        eventId,
        agencyId,
        attendeeTypeId: attendeeTypeIdStandard,
        fullName: "Nguyễn Chờ Duyệt",
        phone: "0909888777",
        email: "choduyet@picity.vn",
        ticketCode: pendingCode,
        ticketSignature: signTicket(pendingCode, eventId),
        status: "PENDING_APPROVAL",
      });

      const res = await verifyAndCheckIn({ ticketCode: pendingCode, eventId });
      expect(res.result).toBe("INVALID");
      expect(res.message).toContain("chờ duyệt");
    });
  });

  // =========================================================================
  // 6. Walk-In Registration at Booth (API #29, §25.6)
  // =========================================================================
  describe("Walk-In Registration at Booth (API #29, §25.6)", () => {
    it("registers walk-in guest and checks in immediately when checkInNow is true", async () => {
      const result = await walkInRegisterAndCheckIn({
        eventId,
        fullName: "Khách Vãng Lai Tại Quầy",
        phone: "0912345678",
        agencyId,
        attendeeTypeId: attendeeTypeIdStandard,
        plannedGuestCount: 1,
        checkInNow: true,
        checkedInBy: userId,
        consents: [
          { purposeKey: "EVENT_PROCESSING", granted: true },
          { purposeKey: "LCD_DISPLAY", granted: true },
        ],
      });

      expect(result.success).toBe(true);
      expect(result.ticketCode).toBeTruthy();
      expect(result.ticketUrl).toContain("/t/PCT");
      expect(result.checkinResult?.result).toBe("SUCCESS");
      expect(result.checkinResult?.checkedInPartySize).toBe(2);

      // Verify in DB that registrationSource is WALK_IN
      const reg = await db
        .select()
        .from(schema.registrations)
        .where(eq(schema.registrations.id, result.registrationId!));
      expect(reg[0].registrationSource).toBe("WALK_IN");
      expect(reg[0].status).toBe("CHECKED_IN");
      expect(reg[0].email).toBe(""); // Allowed blank email at booth (§25.6)
    });

    it("blocks walk-in when capacity is full unless receptionist overrides with audit log (§25.5, §25.6)", async () => {
      // Create limited capacity event
      const [evLimited] = await db
        .insert(schema.events)
        .values({
          tenantId,
          createdBy: userId,
          name: "Sự kiện giới hạn 1 người",
          slug: "su-kien-gioi-han-1-nguoi",
          startsAt: new Date().toISOString(),
          endsAt: new Date(Date.now() + 3600000).toISOString(),
          location: "Phòng VIP Picity",
          registrationDeadline: new Date().toISOString(),
          capacity: 1, // Full with 1 person
          status: "OPEN",
        })
        .returning();

      // 1. First attendee fills capacity
      await walkInRegisterAndCheckIn({
        eventId: evLimited.id,
        fullName: "Người Thứ Nhất",
        phone: "0911111111",
        agencyId,
        attendeeTypeId: attendeeTypeIdStandard,
      });

      // 2. Second attendee without override should be BLOCKED (409 EVENT_FULL)
      const blocked = await walkInRegisterAndCheckIn({
        eventId: evLimited.id,
        fullName: "Người Thứ Hai",
        phone: "0922222222",
        agencyId,
        attendeeTypeId: attendeeTypeIdStandard,
        forceOverCapacity: false,
      });

      expect(blocked.success).toBe(false);
      expect(blocked.error?.code).toBe("EVENT_FULL");

      // 3. Second attendee WITH override should SUCCEED and record audit log
      const overridden = await walkInRegisterAndCheckIn({
        eventId: evLimited.id,
        fullName: "Người Thứ Hai Được Vượt",
        phone: "0922222222",
        agencyId,
        attendeeTypeId: attendeeTypeIdStandard,
        forceOverCapacity: true,
        overrideReason: "Khách mời của Lãnh đạo cấp cao",
        checkedInBy: userId,
      });

      expect(overridden.success).toBe(true);

      // Verify audit log recorded (§25.6)
      const audit = await db
        .select()
        .from(schema.auditLogs)
        .where(
          and(
            eq(schema.auditLogs.action, "registration.walk_in.over_capacity_override"),
            eq(schema.auditLogs.tenantId, tenantId)
          )
        );
      expect(audit.length).toBeGreaterThan(0);
      expect((audit[0].detail as any).overrideReason).toBe("Khách mời của Lãnh đạo cấp cao");
    });

    it("blocks duplicate phone, enforces 4-tier quotas, and enqueues walk-in jobs (#3)", async () => {
      const [evTier] = await db
        .insert(schema.events)
        .values({
          tenantId,
          createdBy: userId,
          name: "Sự kiện kiểm tra 4 tầng tại quầy",
          slug: `su-kien-4-tang-${Date.now()}`,
          startsAt: new Date().toISOString(),
          endsAt: new Date(Date.now() + 3600000).toISOString(),
          location: "Hall A",
          registrationDeadline: new Date().toISOString(),
          capacity: 20,
          slotsEnabled: true,
          status: "OPEN",
        })
        .returning();

      const [limitedAgency] = await db
        .insert(schema.agencies)
        .values({ tenantId, eventId: evTier.id, name: "Sàn Quota 2", quota: 2 })
        .returning();
      const [limitedType] = await db
        .insert(schema.attendeeTypes)
        .values({
          tenantId,
          eventId: evTier.id,
          code: "VIP_Q",
          name: "VIP Quota 1",
          colorHex: "#D4AF37",
          quota: 1,
        })
        .returning();
      const [normalType] = await db
        .insert(schema.attendeeTypes)
        .values({
          tenantId,
          eventId: evTier.id,
          code: "STD_Q",
          name: "Chuẩn Unlimited",
          colorHex: "#00D2D3",
          quota: null,
        })
        .returning();
      const [slotLimited] = await db
        .insert(schema.eventTimeSlots)
        .values({
          tenantId,
          eventId: evTier.id,
          label: "Ca sáng (1 người)",
          startsAt: new Date().toISOString(),
          endsAt: new Date(Date.now() + 3600000).toISOString(),
          capacity: 1,
        })
        .returning();

      // 1. First walk-in fills slot + VIP_Q (with email -> enqueues RENDER, PUSH_REGISTRATION, SEND_EMAIL)
      const first = await walkInRegisterAndCheckIn({
        eventId: evTier.id,
        fullName: "Khách Walkin Email",
        phone: "+84931234567",
        email: "walkin-job@picity.vn",
        agencyId: limitedAgency.id,
        attendeeTypeId: limitedType.id,
        timeSlotId: slotLimited.id,
        checkInNow: false,
      });
      expect(first.success).toBe(true);

      const enqueuedJobs = await db
        .select()
        .from(schema.jobs)
        .where(eq(schema.jobs.tenantId, tenantId));
      expect(enqueuedJobs.some((j) => j.dedupeKey === `render:${first.registrationId}`)).toBe(true);
      expect(enqueuedJobs.some((j) => j.dedupeKey === `push:created:${first.registrationId}`)).toBe(true);
      expect(enqueuedJobs.some((j) => j.dedupeKey === `email_invitation:${first.registrationId}`)).toBe(true);

      // 2. Duplicate normalized phone -> DUPLICATE_PHONE
      const dup = await walkInRegisterAndCheckIn({
        eventId: evTier.id,
        fullName: "Trùng SĐT",
        phone: "0931234567",
        agencyId: limitedAgency.id,
        attendeeTypeId: normalType.id,
      });
      expect(dup.success).toBe(false);
      expect(dup.error?.code).toBe("DUPLICATE_PHONE");

      // 3. Tier 2 SLOT_FULL
      const slotFull = await walkInRegisterAndCheckIn({
        eventId: evTier.id,
        fullName: "Vượt Slot",
        phone: "0931234568",
        agencyId: limitedAgency.id,
        attendeeTypeId: normalType.id,
        timeSlotId: slotLimited.id,
      });
      expect(slotFull.success).toBe(false);
      expect(slotFull.error?.code).toBe("SLOT_FULL");

      // 4. Tier 4 TYPE_QUOTA_FULL
      const typeFull = await walkInRegisterAndCheckIn({
        eventId: evTier.id,
        fullName: "Vượt Loại VIP",
        phone: "0931234569",
        agencyId: limitedAgency.id,
        attendeeTypeId: limitedType.id,
      });
      expect(typeFull.success).toBe(false);
      expect(typeFull.error?.code).toBe("TYPE_QUOTA_FULL");

      // 5. Fill remaining Agency quota cleanly, then Tier 3 AGENCY_QUOTA_FULL
      const second = await walkInRegisterAndCheckIn({
        eventId: evTier.id,
        fullName: "Khách thứ 2 của Sàn",
        phone: "0931234570",
        agencyId: limitedAgency.id,
        attendeeTypeId: normalType.id,
      });
      expect(second.success).toBe(true);

      const agencyFull = await walkInRegisterAndCheckIn({
        eventId: evTier.id,
        fullName: "Vượt Quota Sàn",
        phone: "0931234571",
        agencyId: limitedAgency.id,
        attendeeTypeId: normalType.id,
      });
      expect(agencyFull.success).toBe(false);
      expect(agencyFull.error?.code).toBe("AGENCY_QUOTA_FULL");
    });
  });

  // =========================================================================
  // 7. Offline Fallback List (§25.10, API #31)
  // =========================================================================
  describe("Offline Fallback List (§25.10, API #31)", () => {
    it("generates offline fallback list grouped by agency with masked phone and checklist structure", async () => {
      const fallbackList = await getOfflineFallbackList(eventId, "agency");
      expect(fallbackList).not.toBeNull();
      expect(fallbackList!.eventName).toBe("Lễ Mở Bán Picity Sky Park T5");
      expect(fallbackList!.snapshotAt).toBeTruthy();
      expect(fallbackList!.totalAttendees).toBeGreaterThan(0);

      const defaultGroup = fallbackList!.groups.find((g) => g.groupKey === "Sàn Đất Xanh Miền Đông");
      expect(defaultGroup).toBeDefined();
      expect(defaultGroup!.attendees.length).toBeGreaterThan(0);

      const firstAttendee = defaultGroup!.attendees[0];
      expect(firstAttendee.ticketCode).toMatch(/^PCT-/);
      expect(firstAttendee.phoneMasked).toMatch(/^\d{3}\*{4}\d{3}$/);
      expect(firstAttendee.fullName).toBeTruthy();
    });

    it("supports grouping by attendee type and time slot", async () => {
      const listByType = await getOfflineFallbackList(eventId, "type");
      expect(listByType).not.toBeNull();
      expect(listByType!.groups.some((g) => g.groupKey === "Khách VIP")).toBe(true);
    });
  });

  // =========================================================================
  // 8. LCD Avatar Resolution & Cover Image (FIX-02 / BUG-02)
  // =========================================================================
  describe("LCD Avatar Signed/Proxy Priority & coverImageUrl (FIX-02)", () => {
    it("prioritizes avatarSignedUrl over proxy avatarUrl, renders coverImageUrl, and keeps data:image initials fallback", () => {
      const lcdSrc = fs.readFileSync(
        path.join(process.cwd(), "app", "lcd", "[eventId]", "page.tsx"),
        "utf-8"
      );
      expect(lcdSrc).toContain("resolveLcdAvatarUrl");
      expect(lcdSrc).toContain("item.avatarSignedUrl");
      expect(lcdSrc).toContain('trimmed.startsWith("https://")');
      expect(lcdSrc).toContain("eventInfo?.coverImageUrl");
      expect(lcdSrc).toContain('data-testid="lcd-cover-image"');
      expect(lcdSrc).toContain("lcd-avatar-initials");

      const storageSrc = fs.readFileSync(
        path.join(process.cwd(), "lib", "storage.ts"),
        "utf-8"
      );
      expect(storageSrc).toContain("uploadAvatarImage: Supabase Storage upload failed");
      expect(storageSrc).toContain("uploadAvatarImage: Supabase Storage client unavailable");
    });
  });

  // =========================================================================
  // 9. Walk-In customFields, Avatar Upload & Full AttendeeTypes (FIX-04 / BUG-04)
  // =========================================================================
  describe("Walk-In Modal & API Sync: customFields, avatarUrl & attendeeTypes (FIX-04)", () => {
    it("returns formConfig + all attendeeTypes in /api/checkin/context and validates/persists customFields + avatarUrl in /api/checkin/walk-in", async () => {
      const [evCustom] = await db
        .insert(schema.events)
        .values({
          tenantId,
          createdBy: userId,
          name: "Sự kiện Walk-in CustomFields",
          slug: `su-kien-walkin-cf-${Date.now()}`,
          startsAt: new Date().toISOString(),
          endsAt: new Date(Date.now() + 3600000).toISOString(),
          location: "Picity Booth",
          registrationDeadline: new Date().toISOString(),
          status: "OPEN",
          formConfig: {
            customFields: [
              { key: "company", label: "Tên công ty", type: "text", required: true, enabled: true },
              {
                key: "tier",
                label: "Hạng căn hộ",
                type: "select",
                required: false,
                enabled: true,
                options: ["1PN", "2PN"],
              },
            ],
          },
        })
        .returning();

      const [agCustom] = await db
        .insert(schema.agencies)
        .values({ tenantId, eventId: evCustom.id, name: "Sàn Booth CF" })
        .returning();
      const [vipType] = await db
        .insert(schema.attendeeTypes)
        .values({
          tenantId,
          eventId: evCustom.id,
          code: "VIP_INTERNAL",
          name: "VIP Nội Bộ",
          colorHex: "#F59E0B",
          publicSelectable: false,
          sortOrder: 1,
        })
        .returning();
      const [guestType] = await db
        .insert(schema.attendeeTypes)
        .values({
          tenantId,
          eventId: evCustom.id,
          code: "KHACH",
          name: "Khách thường",
          colorHex: "#1E90FF",
          publicSelectable: true,
          sortOrder: 2,
        })
        .returning();

      await db.insert(schema.eventAssignments).values({
        tenantId,
        userId,
        eventId: evCustom.id,
        assignmentRole: "RECEPTIONIST",
      });

      try {
        const ctxRes = await getCheckinContextApi(
          new NextRequest(`http://localhost:3000/api/checkin/context?eventId=${evCustom.id}`, {
            headers: { "x-user-id": userId, "x-tenant-id": tenantId },
          })
        );
        expect(ctxRes.status).toBe(200);
        const ctxJson = await ctxRes.json();
        expect(ctxJson.event?.slug).toBe(evCustom.slug);
        expect(ctxJson.event?.formConfig?.customFields).toHaveLength(2);
        expect(ctxJson.attendeeTypes.map((t: any) => t.id)).toEqual([vipType.id, guestType.id]);

        // Missing required customField -> 422 MISSING_CUSTOM_FIELD
        const missingCfRes = await postWalkInApi(
          new NextRequest("http://localhost:3000/api/checkin/walk-in", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-user-id": userId,
              "x-tenant-id": tenantId,
            },
            body: JSON.stringify({
              eventId: evCustom.id,
              fullName: "Nguyễn Thiếu CF",
              phone: "0941234567",
              email: "thieucf@picity.vn",
              agencyId: agCustom.id,
              attendeeTypeId: vipType.id,
              customFields: { tier: "1PN" },
              consents: [{ purposeKey: "EVENT_PROCESSING", granted: true }],
            }),
          })
        );
        expect(missingCfRes.status).toBe(422);
        expect((await missingCfRes.json()).error?.code).toBe("MISSING_CUSTOM_FIELD");

        // Valid walk-in with avatarUrl + sanitized customFields -> 201
        const avatarProxy = `/api/public/uploads/avatar?path=${tenantId}/11111111-1111-4111-8111-111111111111.png`;
        const okRes = await postWalkInApi(
          new NextRequest("http://localhost:3000/api/checkin/walk-in", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-user-id": userId,
              "x-tenant-id": tenantId,
            },
            body: JSON.stringify({
              eventId: evCustom.id,
              fullName: "Lê Đủ Walk-in",
              phone: "0941234568",
              email: "duwalkin@picity.vn",
              avatarUrl: avatarProxy,
              agencyId: agCustom.id,
              attendeeTypeId: vipType.id,
              customFields: { company: "<b>Picity Group</b>", tier: "2PN" },
              checkInNow: true,
              consents: [
                { purposeKey: "EVENT_PROCESSING", granted: true },
                { purposeKey: "LCD_DISPLAY", granted: true },
              ],
            }),
          })
        );
        expect(okRes.status).toBe(201);
        const okJson = await okRes.json();
        expect(okJson.success).toBe(true);
        expect(okJson.checkinResult?.avatarUrl).toBe(avatarProxy);

        const [savedReg] = await db
          .select()
          .from(schema.registrations)
          .where(eq(schema.registrations.id, okJson.registrationId));
        expect(savedReg.avatarUrl).toBe(avatarProxy);
        expect((savedReg.customFields as any)?.company).toBe("Picity Group");
        expect((savedReg.customFields as any)?.tier).toBe("2PN");

        const checkinUiSrc = fs.readFileSync(
          path.join(process.cwd(), "app", "checkin", "[eventId]", "page.tsx"),
          "utf-8"
        );
        expect(checkinUiSrc).toContain('data-testid="walkin-avatar-input"');
        expect(checkinUiSrc).toContain("walkin-cf-");
        expect(checkinUiSrc).toContain("/api/public/uploads/avatar");
        expect(checkinUiSrc).toContain("Email *");
      } finally {
        await db.delete(schema.events).where(eq(schema.events.id, evCustom.id));
      }
    });
  });

  // =========================================================================
  // 10. Multi-Segment Plain Ticket Code & ALREADY_CHECKED_IN Hold (BT-14, BT-15)
  // =========================================================================
  describe("Multi-hyphen ticketCode & ALREADY_CHECKED_IN Hold (BT-14, BT-15)", () => {
    it("accepts multi-hyphen plain ticket codes like PCT-MAU-ZQW7BE on verify and holds ALREADY_CHECKED_IN until tap", async () => {
      const parsed = parseQrPayload("PCT-MAU-ZQW7BE");
      expect(parsed).toEqual({ ticketCode: "PCT-MAU-ZQW7BE" });

      const sampleCode = `PCT-MAU-BT14${Date.now().toString().slice(-4)}`;
      const [regSample] = await db
        .insert(schema.registrations)
        .values({
          tenantId,
          eventId,
          agencyId,
          attendeeTypeId: attendeeTypeIdStandard,
          fullName: "Khách Test BT14",
          phone: "0912000188",
          email: "bt14@example.com",
          ticketCode: sampleCode,
          ticketSignature: signTicket(sampleCode, eventId),
          status: "REGISTERED",
        })
        .returning();

      try {
        // 1st scan using plain ticketCode (no QR query params) -> SUCCESS
        const firstRes = await verifyAndCheckIn({
          payload: sampleCode,
          eventId,
          tenantId,
          checkedInBy: userId,
          checkinMethod: "QR",
        });
        expect(firstRes.result).toBe("SUCCESS");
        expect(firstRes.checkedInAt).toBeTruthy();

        // 2nd scan of same plain ticketCode -> ALREADY_CHECKED_IN with firstCheckedInAt (never INVALID)
        const dupRes = await verifyAndCheckIn({
          payload: sampleCode,
          eventId,
          tenantId,
          checkedInBy: userId,
          checkinMethod: "QR",
        });
        expect(dupRes.result).toBe("ALREADY_CHECKED_IN");
        expect(dupRes.firstCheckedInAt).toBeTruthy();
        expect(new Date(dupRes.firstCheckedInAt!).getTime()).toBe(
          new Date(firstRes.checkedInAt!).getTime()
        );

        const checkinUiSrc = fs.readFileSync(
          path.join(process.cwd(), "app", "checkin", "[eventId]", "page.tsx"),
          "utf-8"
        );
        expect(checkinUiSrc).toContain('data.result === "ALREADY_CHECKED_IN"');
        expect(checkinUiSrc).toContain("clearResultAutoHide()");
        expect(checkinUiSrc).toContain("Chạm màn hình để đóng và quét tiếp");
      } finally {
        await db.delete(schema.registrations).where(eq(schema.registrations.id, regSample.id));
      }
    });
  });
});
