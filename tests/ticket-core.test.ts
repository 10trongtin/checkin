import { describe, it, expect, beforeAll, afterAll } from "vitest";
import {
  generateTicketCode,
  isValidTicketCodeFormat,
  TICKET_CHARSET,
  signTicket,
  verifyTicketSignature,
  buildQrPayload,
  parseQrPayload,
  generateQrBuffer,
  generateQrSvg,
  renderInvitationCard,
  getInvitationFilename,
  verifyAndCheckInTicket,
} from "@/lib/ticket";
import { db, withTenantContext } from "@/lib/db";
import { tenants, users, events, registrations, agencies, attendeeTypes } from "@/db/schema";
import { eq } from "drizzle-orm";

describe("Ticket Core — Task T2 (§7, §8.2, §15, §23)", () => {
  const TEST_SECRET = "test-ticket-signing-secret-at-least-32-chars-long!!";
  const TEST_EVENT_ID = "e0000000-0000-0000-0000-000000000001";

  // ---------------------------------------------------------------------------
  // 1. Ticket Code Generation & 1,000 Uniqueness Test (§7.1, §15)
  // ---------------------------------------------------------------------------
  describe("Ticket Code Generation (§7.1)", () => {
    it("generates code with default prefix PCT and format PCT-XXXXXX", () => {
      const code = generateTicketCode();
      expect(code).toMatch(/^PCT-[A-Z2-9]{6}$/);
      expect(isValidTicketCodeFormat(code)).toBe(true);
    });

    it("generates code with custom prefix and excludes ambiguous chars [0, O, 1, I, L]", () => {
      const code = generateTicketCode("SKY");
      expect(code).toMatch(/^SKY-[A-Z2-9]{6}$/);
      expect(isValidTicketCodeFormat(code, "SKY")).toBe(true);

      const [, randomPart] = code.split("-");
      for (const char of randomPart) {
        expect(TICKET_CHARSET.includes(char)).toBe(true);
        expect(["0", "O", "1", "I", "L"].includes(char)).toBe(false);
      }
    });

    it("generates 1,000 codes without any collisions (§15 requirement)", () => {
      const generated = new Set<string>();
      const total = 1000;

      for (let i = 0; i < total; i++) {
        const code = generateTicketCode("PCT");
        expect(isValidTicketCodeFormat(code, "PCT")).toBe(true);
        generated.add(code);
      }

      expect(generated.size).toBe(total);
    });

    it("correctly identifies invalid ticket code formats", () => {
      expect(isValidTicketCodeFormat("")).toBe(false);
      expect(isValidTicketCodeFormat("PCT-12345")).toBe(false); // only 5 chars
      expect(isValidTicketCodeFormat("PCT-8K2F9A0")).toBe(false); // 7 chars
      expect(isValidTicketCodeFormat("PCT-8K2F9O")).toBe(false); // contains 'O'
      expect(isValidTicketCodeFormat("PCT-8K2F91")).toBe(false); // contains '1'
      expect(isValidTicketCodeFormat("PCT-8K2F9I")).toBe(false); // contains 'I'
      expect(isValidTicketCodeFormat("PCT-8K2F9L")).toBe(false); // contains 'L'
      expect(isValidTicketCodeFormat("PCT-8K2F90")).toBe(false); // contains '0'
      expect(isValidTicketCodeFormat("P-8K2F9A")).toBe(false); // prefix too short
      expect(isValidTicketCodeFormat("TOOLONG-8K2F9A")).toBe(false); // prefix too long
    });
  });

  // ---------------------------------------------------------------------------
  // 2. HMAC Signing & Verification (§7.2, §23)
  // ---------------------------------------------------------------------------
  describe("HMAC Signing & Verification (§7.2, §23)", () => {
    const ticketCode = "PCT-8K2F9A";

    it("produces a 32-character Base64URL signature", () => {
      const sig = signTicket(ticketCode, TEST_EVENT_ID, TEST_SECRET);
      expect(sig.length).toBe(32);
      expect(sig).toMatch(/^[A-Za-z0-9_-]{32}$/);
    });

    it("verifies valid signature successfully", () => {
      const sig = signTicket(ticketCode, TEST_EVENT_ID, TEST_SECRET);
      const isValid = verifyTicketSignature(ticketCode, TEST_EVENT_ID, sig, TEST_SECRET);
      expect(isValid).toBe(true);
    });

    it("fails when 1 character of ticketCode is altered -> INVALID (§23)", () => {
      const sig = signTicket(ticketCode, TEST_EVENT_ID, TEST_SECRET);
      // Alter last char from 'A' to 'B'
      const tamperedCode = "PCT-8K2F9B";
      const isValid = verifyTicketSignature(tamperedCode, TEST_EVENT_ID, sig, TEST_SECRET);
      expect(isValid).toBe(false);
    });

    it("fails when 1 character of eventId is altered -> INVALID (§23)", () => {
      const sig = signTicket(ticketCode, TEST_EVENT_ID, TEST_SECRET);
      // Alter last char of event ID
      const tamperedEventId = "e0000000-0000-0000-0000-000000000002";
      const isValid = verifyTicketSignature(ticketCode, tamperedEventId, sig, TEST_SECRET);
      expect(isValid).toBe(false);
    });

    it("fails when 1 character of signature is altered -> INVALID (§23)", () => {
      const sig = signTicket(ticketCode, TEST_EVENT_ID, TEST_SECRET);
      // Flip the last char
      const lastChar = sig[sig.length - 1];
      const replacement = lastChar === "X" ? "Y" : "X";
      const tamperedSig = sig.slice(0, -1) + replacement;

      const isValid = verifyTicketSignature(ticketCode, TEST_EVENT_ID, tamperedSig, TEST_SECRET);
      expect(isValid).toBe(false);
    });

    it("fails when verified with a different secret key", () => {
      const sig = signTicket(ticketCode, TEST_EVENT_ID, TEST_SECRET);
      const wrongSecret = "completely-different-signing-secret-32-chars!!";
      const isValid = verifyTicketSignature(ticketCode, TEST_EVENT_ID, sig, wrongSecret);
      expect(isValid).toBe(false);
    });
  });

  // ---------------------------------------------------------------------------
  // 3. QR Payload & Privacy Constraints (§7.2)
  // ---------------------------------------------------------------------------
  describe("QR Payload & Zero-PII Verification (§7.2)", () => {
    const ticketCode = "PCT-8K2F9A";
    const sig = signTicket(ticketCode, TEST_EVENT_ID, TEST_SECRET);

    it("builds correct signed QR URL and contains NO personal information", () => {
      const payload = buildQrPayload({
        ticketCode,
        signature: sig,
        domain: "https://checkin.picity.vn",
      });

      expect(payload).toBe(
        `https://checkin.picity.vn/checkin/verify?t=${ticketCode}&s=${sig}`
      );

      // Verify ZERO PII in payload
      expect(payload).not.toMatch(/fullName/i);
      expect(payload).not.toMatch(/phone/i);
      expect(payload).not.toMatch(/email/i);
      expect(payload).not.toMatch(/09[0-9]{8}/); // Vietnamese phone pattern
    });

    it("parses QR payload correctly", () => {
      const payload = `https://checkin.picity.vn/checkin/verify?t=${ticketCode}&s=${sig}`;
      const parsed = parseQrPayload(payload);

      expect(parsed.isValidStructure).toBe(true);
      expect(parsed.ticketCode).toBe(ticketCode);
      expect(parsed.signature).toBe(sig);
    });

    it("generates valid QR Buffer and SVG", async () => {
      const payload = `https://checkin.picity.vn/checkin/verify?t=${ticketCode}&s=${sig}`;
      const svg = await generateQrSvg(payload, { width: 480, margin: 4 });
      expect(svg).toContain("<svg");
      expect(svg).toContain("</svg>");

      const buffer = await generateQrBuffer(payload, { width: 480, margin: 4 });
      expect(Buffer.isBuffer(buffer)).toBe(true);
      expect(buffer.length).toBeGreaterThan(100);
    });
  });

  // ---------------------------------------------------------------------------
  // 4. Server-side Ticket PNG Rendering (§8.2)
  // ---------------------------------------------------------------------------
  describe("Server Ticket PNG Renderer (§8.2)", () => {
    const ticketCode = "PCT-8K2F9A";
    const sig = signTicket(ticketCode, TEST_EVENT_ID, TEST_SECRET);

    it("renders a valid PNG buffer with correct magic header", async () => {
      const pngBuffer = await renderInvitationCard({
        ticketCode,
        signature: sig,
        eventName: "Lễ Ra Mắt & Tham Quan Nhà Mẫu Picity Sky Park",
        startsAt: "2026-12-15T08:30:00+07:00",
        location: "Trung tâm Hội nghị White Palace, 194 Hoàng Văn Thụ, Phú Nhuận",
        fullName: "Nguyễn Thị Thuý Hằng", // Vietnamese diacritics test (§8.2)
        attendeeTypeName: "Sale",
        agencyName: "Sàn Nam Long",
        timeSlotLabel: "Ca sáng đợt 1 (08:30 - 10:00)",
        templateKey: "navy-sang-trong",
      });

      expect(Buffer.isBuffer(pngBuffer)).toBe(true);
      expect(pngBuffer.length).toBeGreaterThan(5000);

      // Validate PNG magic bytes: 89 50 4E 47 0D 0A 1A 0A
      const pngMagic = pngBuffer.subarray(0, 8).toString("hex");
      expect(pngMagic).toBe("89504e470d0a1a0a");
    });

    it("generates exact filename format Thiep-moi-<ticketCode>.png (§8.2)", () => {
      const filename = getInvitationFilename("pct-8k2f9a");
      expect(filename).toBe("Thiep-moi-PCT-8K2F9A.png");
    });

    it("renders across all 4 system templates cleanly (§19.2)", async () => {
      const templates = ["navy-sang-trong", "hien-dai-cyan", "toi-gian", "le-hoi"] as const;

      for (const tpl of templates) {
        const buf = await renderInvitationCard({
          ticketCode: "PCT-8K2F9A",
          signature: sig,
          eventName: "Sự Kiện Mẫu Picity",
          startsAt: new Date(),
          location: "White Palace",
          fullName: "Trần Văn Bình",
          templateKey: tpl,
        });

        expect(buf.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
      }
    });
  });

  // ---------------------------------------------------------------------------
  // 5. Verification & Atomic Check-in Integration (§7.3, §7.4, §23)
  // ---------------------------------------------------------------------------
  describe("Ticket Verification & Atomic Check-in (§7.3, §7.4, §23)", () => {
    let testTenantId: string;
    let testEventId: string;
    let otherEventId: string;
    let expiredEventId: string;
    let testAgencyId: string;
    let testAttendeeTypeId: string;
    let testUserId: string;

    let validTicketCode: string;
    let validSignature: string;
    let validRegId: string;

    let expiredTicketCode: string;
    let expiredSignature: string;
    let expiredRegId: string;

    let cancelledTicketCode: string;
    let cancelledSignature: string;
    let cancelledRegId: string;

    beforeAll(async () => {
      // 1. Setup Tenant
      const [t] = await db
        .insert(tenants)
        .values({
          name: "Tenant Checkin Test",
          slug: `tenant-checkin-${Date.now()}`,
          status: "ACTIVE",
          plan: "INTERNAL",
        })
        .returning();
      testTenantId = t.id;

      // 2. Setup User (receptionist)
      const [u] = await db
        .insert(users)
        .values({
          name: "Lễ Tân 01",
          email: `letan.${Date.now()}@example.com`,
          role: "RECEPTIONIST",
          tenantId: testTenantId,
        })
        .returning();
      testUserId = u.id;

      // 3. Setup Events (Active event and other event)
      const [ev1] = await db
        .insert(events)
        .values({
          tenantId: testTenantId,
          createdBy: testUserId,
          name: "Sự Kiện Check-in Thật",
          slug: `event-checkin-${Date.now()}`,
          location: "White Palace",
          startsAt: new Date().toISOString(),
          endsAt: new Date(Date.now() + 3600000).toISOString(),
          registrationDeadline: new Date().toISOString(),
          ticketExpiresAt: new Date(Date.now() + 86400000).toISOString(), // expires in 24h
          status: "OPEN",
        })
        .returning();
      testEventId = ev1.id;

      const [ev2] = await db
        .insert(events)
        .values({
          tenantId: testTenantId,
          createdBy: testUserId,
          name: "Sự Kiện Khác",
          slug: `event-other-${Date.now()}`,
          location: "White Palace 2",
          startsAt: new Date().toISOString(),
          endsAt: new Date(Date.now() + 3600000).toISOString(),
          registrationDeadline: new Date().toISOString(),
          status: "OPEN",
        })
        .returning();
      otherEventId = ev2.id;

      // 4. Setup Agency & Attendee Type
      const [ag] = await db
        .insert(agencies)
        .values({
          tenantId: testTenantId,
          eventId: testEventId,
          name: "Sàn Test",
        })
        .returning();
      testAgencyId = ag.id;

      const [at] = await db
        .insert(attendeeTypes)
        .values({
          tenantId: testTenantId,
          eventId: testEventId,
          code: "KHACH",
          name: "Khách",
          colorHex: "#2563EB",
        })
        .returning();
      testAttendeeTypeId = at.id;

      // 5. Create Valid Registration
      validTicketCode = generateTicketCode("PCT");
      validSignature = signTicket(validTicketCode, testEventId);

      const [reg1] = await db
        .insert(registrations)
        .values({
          tenantId: testTenantId,
          eventId: testEventId,
          agencyId: testAgencyId,
          attendeeTypeId: testAttendeeTypeId,
          fullName: "Lê Hoàng Long",
          phone: "0903333333",
          email: "long.le@example.com",
          ticketCode: validTicketCode,
          ticketSignature: validSignature,
          status: "REGISTERED",
        })
        .returning();
      validRegId = reg1.id;

      // 6. Create Expired Registration
      // Expired event
      const [evExpired] = await db
        .insert(events)
        .values({
          tenantId: testTenantId,
          createdBy: testUserId,
          name: "Sự Kiện Đã Hết Hạn",
          slug: `event-expired-${Date.now()}`,
          location: "Old Venue",
          startsAt: new Date(Date.now() - 7200000).toISOString(),
          endsAt: new Date(Date.now() - 3600000).toISOString(),
          registrationDeadline: new Date(Date.now() - 7200000).toISOString(),
          ticketExpiresAt: new Date(Date.now() - 1000).toISOString(), // expired in past
          status: "CLOSED",
        })
        .returning();
      expiredEventId = evExpired.id;

      expiredTicketCode = generateTicketCode("PCT");
      expiredSignature = signTicket(expiredTicketCode, expiredEventId);

      const [reg2] = await db
        .insert(registrations)
        .values({
          tenantId: testTenantId,
          eventId: expiredEventId,
          agencyId: testAgencyId,
          attendeeTypeId: testAttendeeTypeId,
          fullName: "Trần Hết Hạn",
          phone: "0904444444",
          email: "hethan@example.com",
          ticketCode: expiredTicketCode,
          ticketSignature: expiredSignature,
          status: "REGISTERED",
        })
        .returning();
      expiredRegId = reg2.id;

      // 7. Create Cancelled Registration
      cancelledTicketCode = generateTicketCode("PCT");
      cancelledSignature = signTicket(cancelledTicketCode, testEventId);

      const [reg3] = await db
        .insert(registrations)
        .values({
          tenantId: testTenantId,
          eventId: testEventId,
          agencyId: testAgencyId,
          attendeeTypeId: testAttendeeTypeId,
          fullName: "Phạm Đã Huỷ",
          phone: "0905555555",
          email: "dahui@example.com",
          ticketCode: cancelledTicketCode,
          ticketSignature: cancelledSignature,
          status: "CANCELLED",
        })
        .returning();
      cancelledRegId = reg3.id;
    });

    afterAll(async () => {
      // Clean up test records
      if (validRegId) await db.delete(registrations).where(eq(registrations.id, validRegId));
      if (expiredRegId) await db.delete(registrations).where(eq(registrations.id, expiredRegId));
      if (cancelledRegId) await db.delete(registrations).where(eq(registrations.id, cancelledRegId));
      if (testAgencyId) await db.delete(agencies).where(eq(agencies.id, testAgencyId));
      if (testAttendeeTypeId) await db.delete(attendeeTypes).where(eq(attendeeTypes.id, testAttendeeTypeId));
      if (testEventId) await db.delete(events).where(eq(events.id, testEventId));
      if (otherEventId) await db.delete(events).where(eq(events.id, otherEventId));
      if (expiredEventId) await db.delete(events).where(eq(events.id, expiredEventId));
      if (testUserId) await db.delete(users).where(eq(users.id, testUserId));
      if (testTenantId) await db.delete(tenants).where(eq(tenants.id, testTenantId));
    });

    it("verifies and checks in a valid ticket -> SUCCESS (§7.4)", async () => {
      await withTenantContext(testTenantId, async (tx) => {
        const result = await verifyAndCheckInTicket(tx, {
          ticketCode: validTicketCode,
          signature: validSignature,
          expectedEventId: testEventId,
          tenantId: testTenantId,
          receptionistUserId: testUserId,
          actualGuestCount: 2, // 1 attendee + 2 companions (§25.6)
        });

        expect(result.code).toBe("SUCCESS");
        expect(result.registration?.fullName).toBe("Lê Hoàng Long");
        expect(result.registration?.checkedInPartySize).toBe(3); // 1 + 2
      });
    });

    it("re-scanning already checked-in ticket returns ALREADY_CHECKED_IN (§7.4)", async () => {
      await withTenantContext(testTenantId, async (tx) => {
        const result = await verifyAndCheckInTicket(tx, {
          ticketCode: validTicketCode,
          signature: validSignature,
          expectedEventId: testEventId,
          tenantId: testTenantId,
        });

        expect(result.code).toBe("ALREADY_CHECKED_IN");
        expect(result.registration?.checkedInAt).toBeDefined();
      });
    });

    it("scanning with wrong eventId returns WRONG_EVENT or INVALID (§7.4, §23)", async () => {
      await withTenantContext(testTenantId, async (tx) => {
        // Scanning validTicketCode against otherEventId with its own signature
        const wrongSig = signTicket(validTicketCode, otherEventId);
        const result = await verifyAndCheckInTicket(tx, {
          ticketCode: validTicketCode,
          signature: wrongSig,
          expectedEventId: otherEventId,
          tenantId: testTenantId,
        });

        expect(result.code).toBe("WRONG_EVENT");
      });
    });

    it("scanning expired ticket returns EXPIRED (§7.4, §23)", async () => {
      // Find event of expired ticket
      const [reg] = await db
        .select({ eventId: registrations.eventId })
        .from(registrations)
        .where(eq(registrations.id, expiredRegId));

      await withTenantContext(testTenantId, async (tx) => {
        const result = await verifyAndCheckInTicket(tx, {
          ticketCode: expiredTicketCode,
          signature: expiredSignature,
          expectedEventId: reg.eventId,
          tenantId: testTenantId,
        });

        expect(result.code).toBe("EXPIRED");
      });
    });

    it("scanning cancelled ticket returns INVALID (§7.3, §7.4)", async () => {
      await withTenantContext(testTenantId, async (tx) => {
        const result = await verifyAndCheckInTicket(tx, {
          ticketCode: cancelledTicketCode,
          signature: cancelledSignature,
          expectedEventId: testEventId,
          tenantId: testTenantId,
        });

        expect(result.code).toBe("INVALID");
      });
    });

    it("scanning with invalid or tampered signature returns INVALID (§7.2, §7.4)", async () => {
      await withTenantContext(testTenantId, async (tx) => {
        const result = await verifyAndCheckInTicket(tx, {
          ticketCode: validTicketCode,
          signature: "tampered-invalid-signature-12345",
          expectedEventId: testEventId,
          tenantId: testTenantId,
        });

        expect(result.code).toBe("INVALID");
      });
    });
  });
});
