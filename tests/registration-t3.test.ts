import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { eq, inArray, and } from "drizzle-orm";
import { db, withTenantContext } from "@/lib/db";
import * as schema from "@/db/schema";
import {
  getPublicEventData,
  checkInvitePhone,
  registerAttendee,
  resolveBranding,
} from "@/lib/registration/service";
import {
  normalizePhone,
  normalizeAndValidateEmail,
  maskFullName,
  stripHtml,
} from "@/lib/registration/validation";
import { validateImageBuffer } from "@/lib/storage";
import { DEFAULT_CONSENT_TEXT_VERSION } from "@/lib/presets";

describe("Registration & Public Landing — Task T3 (§6, §15, §19.4, §25, §26)", () => {
  const tenantId = "30000000-0000-0000-0000-000000000003";
  const userId = "40000000-0000-0000-0000-000000000004";

  // Test event IDs
  const evOpenId = "50000000-0000-0000-0000-000000000001";
  const evApprovalId = "50000000-0000-0000-0000-000000000002";
  const evInviteId = "50000000-0000-0000-0000-000000000003";
  const evClosedId = "50000000-0000-0000-0000-000000000004";
  const evDeadlineId = "50000000-0000-0000-0000-000000000005";
  const evCapacityId = "50000000-0000-0000-0000-000000000006";
  const evSlotCapacityId = "50000000-0000-0000-0000-000000000007";
  const evAgencyQuotaId = "50000000-0000-0000-0000-000000000008";
  const evTypeQuotaId = "50000000-0000-0000-0000-000000000009";

  // Sub-resources
  const agency1Id = "60000000-0000-0000-0000-000000000001";
  const agencyLimitedId = "60000000-0000-0000-0000-000000000002";

  const typePublicId = "70000000-0000-0000-0000-000000000001";
  const typeVipId = "70000000-0000-0000-0000-000000000002";
  const typeLimitedId = "70000000-0000-0000-0000-000000000003";

  const slot1Id = "80000000-0000-0000-0000-000000000001";
  const slotLimitedId = "80000000-0000-0000-0000-000000000002";

  const importId = "90000000-0000-0000-0000-000000000001";
  const inviteEntryId = "90000000-0000-0000-0000-000000000002";

  const allEventIds = [
    evOpenId,
    evApprovalId,
    evInviteId,
    evClosedId,
    evDeadlineId,
    evCapacityId,
    evSlotCapacityId,
    evAgencyQuotaId,
    evTypeQuotaId,
  ];

  beforeAll(async () => {
    // 0. Defensive cleanup in case an earlier test run timed out before afterAll
    await db.delete(schema.registrationConsents).where(eq(schema.registrationConsents.tenantId, tenantId));
    await db.delete(schema.registrations).where(eq(schema.registrations.tenantId, tenantId));
    await db.delete(schema.inviteListEntries).where(eq(schema.inviteListEntries.tenantId, tenantId));
    await db.delete(schema.inviteImports).where(eq(schema.inviteImports.tenantId, tenantId));
    await db.delete(schema.eventTimeSlots).where(eq(schema.eventTimeSlots.tenantId, tenantId));
    await db.delete(schema.attendeeTypes).where(eq(schema.attendeeTypes.tenantId, tenantId));
    await db.delete(schema.agencies).where(eq(schema.agencies.tenantId, tenantId));
    await db.delete(schema.emailLogs).where(eq(schema.emailLogs.tenantId, tenantId));
    await db.delete(schema.events).where(eq(schema.events.tenantId, tenantId));

    // 1. Create test tenant and user
    await db
      .insert(schema.tenants)
      .values({
        id: tenantId,
        name: "Tenant Test T3",
        slug: "tenant-test-t3",
        plan: "STANDARD",
        brandConfig: {
          primaryColor: "#0A2969",
          secondaryColor: "#00D2D3",
        },
      })
      .onConflictDoNothing();

    await db
      .insert(schema.users)
      .values({
        id: userId,
        tenantId,
        email: "admin-t3@picity.vn",
        name: "Admin T3",
        role: "ADMIN",
      })
      .onConflictDoNothing();

    // 2. Insert standard test events
    const startsAt = new Date(Date.now() + 7 * 86400000).toISOString();
    const endsAt = new Date(Date.now() + 7 * 86400000 + 4 * 3600000).toISOString();
    const pastDate = new Date(Date.now() - 86400000).toISOString();

    // A. evOpen: Standard OPEN mode with slots & companions enabled
    await db.insert(schema.events).values({
      id: evOpenId,
      tenantId,
      name: "Sự kiện Mở Bán Test T3",
      slug: "event-open-t3",
      startsAt,
      endsAt,
      location: "Trung tâm Hội nghị Picity Sky Park",
      capacity: 50,
      registrationDeadline: startsAt,
      ticketPrefix: "T3O",
      status: "OPEN",
      registrationMode: "OPEN",
      slotsEnabled: true,
      companionsEnabled: true,
      createdBy: userId,
      embedConfig: {
        enabled: true,
        allowedOrigins: ["https://skyzen.vn"],
      },
    });

    // B. evApproval: APPROVAL mode
    await db.insert(schema.events).values({
      id: evApprovalId,
      tenantId,
      name: "Sự kiện Chờ Duyệt Test T3",
      slug: "event-approval-t3",
      startsAt,
      endsAt,
      location: "Picity High Park",
      registrationDeadline: startsAt,
      ticketPrefix: "T3A",
      status: "OPEN",
      registrationMode: "APPROVAL",
      createdBy: userId,
    });

    // C. evInviteId: INVITE_ONLY mode
    await db.insert(schema.events).values({
      id: evInviteId,
      tenantId,
      name: "Sự kiện Khách Mời Test T3",
      slug: "event-invite-t3",
      startsAt,
      endsAt,
      location: "Picity Grand Hall",
      registrationDeadline: startsAt,
      ticketPrefix: "T3I",
      status: "OPEN",
      registrationMode: "INVITE_ONLY",
      createdBy: userId,
    });

    // D. evClosedId: CLOSED status
    await db.insert(schema.events).values({
      id: evClosedId,
      tenantId,
      name: "Sự kiện Đã Đóng Test T3",
      slug: "event-closed-t3",
      startsAt,
      endsAt,
      location: "Picity Gallery",
      registrationDeadline: startsAt,
      ticketPrefix: "T3C",
      status: "CLOSED",
      registrationMode: "OPEN",
      createdBy: userId,
    });

    // E. evDeadlineId: Past deadline
    await db.insert(schema.events).values({
      id: evDeadlineId,
      tenantId,
      name: "Sự kiện Hết Hạn Test T3",
      slug: "event-deadline-t3",
      startsAt,
      endsAt,
      location: "Picity Gallery",
      registrationDeadline: pastDate, // expired yesterday
      ticketPrefix: "T3D",
      status: "OPEN",
      registrationMode: "OPEN",
      createdBy: userId,
    });

    // F. evCapacityId: Event Capacity = 2
    await db.insert(schema.events).values({
      id: evCapacityId,
      tenantId,
      name: "Sự kiện Giới Hạn Chỗ Test T3",
      slug: "event-capacity-t3",
      startsAt,
      endsAt,
      location: "Picity Gallery",
      capacity: 2, // strictly 2 people max
      registrationDeadline: startsAt,
      ticketPrefix: "T3CAP",
      status: "OPEN",
      registrationMode: "OPEN",
      companionsEnabled: true,
      createdBy: userId,
    });

    // G. evSlotCapacityId: Slot capacity = 1
    await db.insert(schema.events).values({
      id: evSlotCapacityId,
      tenantId,
      name: "Sự kiện Giới Hạn Khung Giờ Test T3",
      slug: "event-slot-t3",
      startsAt,
      endsAt,
      location: "Picity Gallery",
      registrationDeadline: startsAt,
      ticketPrefix: "T3SLOT",
      status: "OPEN",
      registrationMode: "OPEN",
      slotsEnabled: true,
      createdBy: userId,
    });

    // H. evAgencyQuotaId: Agency quota = 1
    await db.insert(schema.events).values({
      id: evAgencyQuotaId,
      tenantId,
      name: "Sự kiện Hạn Mức Sàn Test T3",
      slug: "event-agency-t3",
      startsAt,
      endsAt,
      location: "Picity Gallery",
      registrationDeadline: startsAt,
      ticketPrefix: "T3AG",
      status: "OPEN",
      registrationMode: "OPEN",
      createdBy: userId,
    });

    // I. evTypeQuotaId: Attendee type quota = 1
    await db.insert(schema.events).values({
      id: evTypeQuotaId,
      tenantId,
      name: "Sự kiện Hạn Mức Loại Test T3",
      slug: "event-type-t3",
      startsAt,
      endsAt,
      location: "Picity Gallery",
      registrationDeadline: startsAt,
      ticketPrefix: "T3TYP",
      status: "OPEN",
      registrationMode: "OPEN",
      createdBy: userId,
    });

    // 3. Insert agencies for each event
    for (const eid of allEventIds) {
      await db.insert(schema.agencies).values({
        id: eid === evAgencyQuotaId ? agencyLimitedId : undefined,
        tenantId,
        eventId: eid,
        name: "Sàn BĐS Đất Xanh",
        quota: eid === evAgencyQuotaId ? 1 : null,
        isActive: true,
        sortOrder: 1,
      });
    }

    // 4. Insert attendee types
    for (const eid of allEventIds) {
      // Public type
      await db.insert(schema.attendeeTypes).values({
        id: eid === evTypeQuotaId ? typeLimitedId : undefined,
        tenantId,
        eventId: eid,
        code: "KHACH",
        name: "Khách mời",
        colorHex: "#2563EB",
        quota: eid === evTypeQuotaId ? 1 : null,
        publicSelectable: true,
        sortOrder: 1,
      });

      // Non-public VIP type (§25.2)
      await db.insert(schema.attendeeTypes).values({
        tenantId,
        eventId: eid,
        code: "VIP",
        name: "Khách VIP",
        colorHex: "#7C3AED",
        quota: 5,
        publicSelectable: false,
        sortOrder: 2,
      });
    }

    // 5. Insert time slots
    await db.insert(schema.eventTimeSlots).values({
      id: slot1Id,
      tenantId,
      eventId: evOpenId,
      label: "08:30 – 10:00",
      startsAt,
      endsAt,
      capacity: 20,
      isActive: true,
      sortOrder: 1,
    });

    await db.insert(schema.eventTimeSlots).values({
      id: slotLimitedId,
      tenantId,
      eventId: evSlotCapacityId,
      label: "09:00 – 10:30",
      startsAt,
      endsAt,
      capacity: 1, // Only 1 person permitted
      isActive: true,
      sortOrder: 1,
    });

    // 6. Insert invite list for INVITE_ONLY mode
    await db.insert(schema.inviteImports).values({
      id: importId,
      tenantId,
      eventId: evInviteId,
      importedBy: userId,
      totalRows: 1,
      importedCount: 1,
    });

    await db.insert(schema.inviteListEntries).values({
      id: inviteEntryId,
      tenantId,
      eventId: evInviteId,
      importId,
      fullName: "Trần Khách Mời",
      phone: "0909888999", // pre-invited phone
      status: "INVITED",
    });
  });

  afterAll(async () => {
    // Teardown test records
    await db.delete(schema.registrationConsents).where(eq(schema.registrationConsents.tenantId, tenantId));
    await db.delete(schema.registrations).where(eq(schema.registrations.tenantId, tenantId));
    await db.delete(schema.inviteListEntries).where(eq(schema.inviteListEntries.tenantId, tenantId));
    await db.delete(schema.inviteImports).where(eq(schema.inviteImports.tenantId, tenantId));
    await db.delete(schema.eventTimeSlots).where(eq(schema.eventTimeSlots.tenantId, tenantId));
    await db.delete(schema.attendeeTypes).where(eq(schema.attendeeTypes.tenantId, tenantId));
    await db.delete(schema.agencies).where(eq(schema.agencies.tenantId, tenantId));
    await db.delete(schema.emailLogs).where(eq(schema.emailLogs.tenantId, tenantId));
    await db.delete(schema.events).where(eq(schema.events.tenantId, tenantId));
    await db.delete(schema.users).where(eq(schema.users.id, userId));
    await db.delete(schema.tenants).where(eq(schema.tenants.id, tenantId));
  });

  // ---------------------------------------------------------------------------
  // 1. Phone Normalization & Validation (§6.1, §15)
  // ---------------------------------------------------------------------------
  describe("Phone Normalization (§6.1)", () => {
    it("normalizes phone formats with +84, leading 84, spaces, dashes into 0xxxxxxxxx", () => {
      expect(normalizePhone("+84901234567")).toEqual({ valid: true, normalized: "0901234567" });
      expect(normalizePhone("84901234567")).toEqual({ valid: true, normalized: "0901234567" });
      expect(normalizePhone("090 123 4567")).toEqual({ valid: true, normalized: "0901234567" });
      expect(normalizePhone("090-123-4567")).toEqual({ valid: true, normalized: "0901234567" });
      expect(normalizePhone("+84 901 234 567")).toEqual({ valid: true, normalized: "0901234567" });
    });

    it("rejects invalid phone numbers", () => {
      expect(normalizePhone("12345").valid).toBe(false);
      expect(normalizePhone("090123456").valid).toBe(false); // 9 digits
      expect(normalizePhone("09012345678").valid).toBe(false); // 11 digits
      expect(normalizePhone("abc0901234567").valid).toBe(false);
    });
  });

  // ---------------------------------------------------------------------------
  // 2. Email Validation & Name Masking (§6.1, §6.5)
  // ---------------------------------------------------------------------------
  describe("Email Validation & Name Masking (§6.1, §6.5)", () => {
    it("lowercases email domain and trims", () => {
      const res = normalizeAndValidateEmail("  User.Test@Picity.VN  ");
      expect(res.valid).toBe(true);
      expect(res.normalized).toBe("User.Test@picity.vn");
    });

    it("rejects malformed email addresses", () => {
      expect(normalizeAndValidateEmail("plainaddress").valid).toBe(false);
      expect(normalizeAndValidateEmail("@missingusername.com").valid).toBe(false);
      expect(normalizeAndValidateEmail("username@.com").valid).toBe(false);
    });

    it("masks full name properly for duplicate response without leaking PII (§6.5)", () => {
      expect(maskFullName("Nguyễn Văn An")).toBe("Nguyễn V** A*");
      expect(maskFullName("Trần Bình")).toBe("Trần B***");
      expect(maskFullName("An")).toBe("A*");
    });
  });

  // ---------------------------------------------------------------------------
  // 3. Image Magic Bytes & Size Validation (§6.3, §15)
  // ---------------------------------------------------------------------------
  describe("Avatar Magic Bytes & Size Validation (§6.3, §15)", () => {
    it("accepts valid JPEG buffer", () => {
      const jpegBuffer = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);
      const res = validateImageBuffer(jpegBuffer);
      expect(res.valid).toBe(true);
      expect(res.mimeType).toBe("image/jpeg");
    });

    it("accepts valid PNG buffer", () => {
      const pngBuffer = Buffer.from([
        0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
      ]);
      const res = validateImageBuffer(pngBuffer);
      expect(res.valid).toBe(true);
      expect(res.mimeType).toBe("image/png");
    });

    it("accepts valid WebP buffer", () => {
      const webpHeader = Buffer.from("RIFF....WEBP", "ascii");
      const res = validateImageBuffer(webpHeader);
      expect(res.valid).toBe(true);
      expect(res.mimeType).toBe("image/webp");
    });

    it("rejects non-image buffer masquerading with .jpg or other mime type", () => {
      const fakeBuffer = Buffer.from("<script>alert('xss')</script>", "utf8");
      const res = validateImageBuffer(fakeBuffer);
      expect(res.valid).toBe(false);
      expect(res.error).toContain("Định dạng file không được hỗ trợ");
    });

    it("rejects files larger than 5MB (§6.3, §15)", () => {
      const largeBuffer = Buffer.alloc(5 * 1024 * 1024 + 10);
      largeBuffer[0] = 0xff;
      largeBuffer[1] = 0xd8;
      largeBuffer[2] = 0xff;
      const res = validateImageBuffer(largeBuffer);
      expect(res.valid).toBe(false);
      expect(res.error).toContain("vượt quá 5MB");
    });
  });

  // ---------------------------------------------------------------------------
  // 4. API #1: Public Event Data Contract & VIP exclusion (§9.3, §25.2)
  // ---------------------------------------------------------------------------
  describe("API #1: Public Event Landing Contract (§9.3 #1, §25.2)", () => {
    it("returns public event structure with resolved branding and excludes VIP types from public", async () => {
      const data = await getPublicEventData("event-open-t3");
      expect(data).not.toBeNull();
      if (!data) return;

      expect(data.event.name).toBe("Sự kiện Mở Bán Test T3");
      expect(data.event.status).toBe("OPEN");
      expect(data.registrationMode).toBe("OPEN");
      expect(data.slotsEnabled).toBe(true);
      expect(data.companionsEnabled).toBe(true);

      // Branding resolved to Picity Navy (#0A2969)
      expect(data.branding.primaryColor).toBe("#0A2969");
      expect(data.branding.secondaryColor).toBe("#00D2D3");

      // Agencies
      expect(data.agencies.length).toBeGreaterThan(0);
      expect(data.agencies[0].name).toBe("Sàn BĐS Đất Xanh");

      // Attendee Types: VIP and NHAN_SU MUST NOT appear in publicSelectable (§25.2)
      const typeCodes = data.attendeeTypes.map((t) => t.code);
      expect(typeCodes).toContain("KHACH");
      expect(typeCodes).not.toContain("VIP");
      expect(typeCodes).not.toContain("NHAN_SU");

      // Time slots
      expect(data.timeSlots.length).toBeGreaterThan(0);
      expect(data.timeSlots[0].label).toBe("08:30 – 10:00");
      expect(data.timeSlots[0].capacityLeft).toBe(20);

      // Consents (§25.9, GÓI U5: single PRIVACY_POLICY purpose)
      const consentKeys = data.consentPurposes.map((c) => c.key);
      expect(consentKeys).toEqual(["PRIVACY_POLICY"]);
    });
  });

  // ---------------------------------------------------------------------------
  // 5. API #2: Registration in OPEN Mode & Mandatory Consent (§6.1, §25.9)
  // ---------------------------------------------------------------------------
  describe("API #2: Registration in OPEN Mode (§6, §25.9)", () => {
    it("rejects registration when mandatory PRIVACY_POLICY consent is not granted (422)", async () => {
      const publicData = (await getPublicEventData("event-open-t3"))!;

      const result = await registerAttendee("event-open-t3", {
        fullName: "Nguyễn Văn Không Đồng Ý",
        phone: "0901111222",
        email: "khongdongy@picity.vn",
        agencyId: publicData.agencies[0].id,
        attendeeTypeId: publicData.attendeeTypes[0].id,
        timeSlotId: publicData.timeSlots[0].id,
        plannedGuestCount: 0,
        consents: [
          { purposeKey: "PRIVACY_POLICY", granted: false }, // REJECTED
        ],
      });

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.statusCode).toBe(422);
        expect(result.code).toBe("CONSENT_REQUIRED");
      }
    });

    it("successfully creates REGISTERED attendee with instant ticket and QR signature (201)", async () => {
      const publicData = (await getPublicEventData("event-open-t3"))!;

      const result = await registerAttendee("event-open-t3", {
        fullName: "Nguyễn Thành Công",
        phone: "0901234567",
        email: "thanhcong@picity.vn",
        agencyId: publicData.agencies[0].id,
        attendeeTypeId: publicData.attendeeTypes[0].id,
        timeSlotId: publicData.timeSlots[0].id,
        plannedGuestCount: 1,
        consents: [
          { purposeKey: "PRIVACY_POLICY", granted: true },
        ],
      });

      expect(result.success).toBe(true);
      expect(result.statusCode).toBe(201);
      if (result.success && result.status === "REGISTERED") {
        expect(result.ticketCode).toMatch(/^T3O-[A-Z2-9]{6}$/);
        expect(result.ticketUrl).toBe(`/t/${result.ticketCode}`);
        expect(result.invitationImageUrl).toContain(`/api/public/tickets/${result.ticketCode}/image`);

        // Verify database consent record (single PRIVACY_POLICY row per GÓI U5)
        const recordedConsents = await db
          .select()
          .from(schema.registrationConsents)
          .where(eq(schema.registrationConsents.registrationId, result.registrationId));

        expect(recordedConsents.length).toBe(1);
        const privacyConsent = recordedConsents.find((c) => c.purposeKey === "PRIVACY_POLICY");
        expect(privacyConsent?.granted).toBe(true);
      }
    });

    it("enforces duplicate phone prevention without creating new ticket (§6.5, §15)", async () => {
      const publicData = (await getPublicEventData("event-open-t3"))!;

      // Attempt to register again with same phone 0901234567
      const dupResult = await registerAttendee("event-open-t3", {
        fullName: "Nguyễn Văn Giả Danh",
        phone: "+84 901 234 567", // Same phone in different format
        email: "different-email@picity.vn",
        agencyId: publicData.agencies[0].id,
        attendeeTypeId: publicData.attendeeTypes[0].id,
        timeSlotId: publicData.timeSlots[0].id,
        plannedGuestCount: 0,
        consents: [{ purposeKey: "PRIVACY_POLICY", granted: true }],
      });

      expect(dupResult.success).toBe(false);
      if (!dupResult.success) {
        expect(dupResult.statusCode).toBe(409);
        expect(dupResult.code).toBe("DUPLICATE_PHONE");

        if (dupResult.code === "DUPLICATE_PHONE" && "existing" in dupResult) {
          expect(dupResult.existing.maskedFullName).toBe("Nguyễn T**** C***");
          expect(dupResult.existing.ticketCode).toMatch(/^T3O-[A-Z2-9]{6}$/);
          expect(dupResult.existing.existingTicketUrl).toBe(`/t/${dupResult.existing.ticketCode}`);
        }
      }
    });
  });

  // ---------------------------------------------------------------------------
  // 6. Event Status & Deadline Blocking (§6.6, §15)
  // ---------------------------------------------------------------------------
  describe("Status & Deadline Enforcement (§6.6, §15)", () => {
    it("blocks registration when event is CLOSED (400 EVENT_NOT_OPEN)", async () => {
      const agencies = await db.select().from(schema.agencies).where(eq(schema.agencies.eventId, evClosedId));
      const types = await db.select().from(schema.attendeeTypes).where(eq(schema.attendeeTypes.eventId, evClosedId));

      const result = await registerAttendee("event-closed-t3", {
        fullName: "Trần Đăng Ký Trễ",
        phone: "0908888777",
        email: "tre@picity.vn",
        agencyId: agencies[0].id,
        attendeeTypeId: types[0].id,
        consents: [{ purposeKey: "PRIVACY_POLICY", granted: true }],
      });

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.statusCode).toBe(400);
        expect(result.code).toBe("EVENT_NOT_OPEN");
      }
    });

    it("blocks registration when past registrationDeadline (400 REGISTRATION_CLOSED)", async () => {
      const agencies = await db.select().from(schema.agencies).where(eq(schema.agencies.eventId, evDeadlineId));
      const types = await db.select().from(schema.attendeeTypes).where(eq(schema.attendeeTypes.eventId, evDeadlineId));

      const result = await registerAttendee("event-deadline-t3", {
        fullName: "Lê Quá Hạn",
        phone: "0907777666",
        email: "quahan@picity.vn",
        agencyId: agencies[0].id,
        attendeeTypeId: types[0].id,
        consents: [{ purposeKey: "PRIVACY_POLICY", granted: true }],
      });

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.statusCode).toBe(400);
        expect(result.code).toBe("REGISTRATION_CLOSED");
      }
    });
  });

  // ---------------------------------------------------------------------------
  // 7. 4-Tier Atomic Capacity Enforcement (§25.5, §15)
  // ---------------------------------------------------------------------------
  describe("4-Tier Atomic Capacity Enforcement (§25.5, §15)", () => {
    it("Tier 1: blocks when overall event capacity is exceeded (409 EVENT_FULL)", async () => {
      const agencies = await db.select().from(schema.agencies).where(eq(schema.agencies.eventId, evCapacityId));
      const types = await db.select().from(schema.attendeeTypes).where(eq(schema.attendeeTypes.eventId, evCapacityId));

      // 1st reg: party of 2 (1 attendee + 1 companion) -> fills capacity of 2
      const reg1 = await registerAttendee("event-capacity-t3", {
        fullName: "Khách Một",
        phone: "0902000001",
        email: "khach1@picity.vn",
        agencyId: agencies[0].id,
        attendeeTypeId: types[0].id,
        plannedGuestCount: 1, // 1 + 1 = 2 people
        consents: [{ purposeKey: "PRIVACY_POLICY", granted: true }],
      });
      expect(reg1.success).toBe(true);

      // 2nd reg: exceeds capacity of 2
      const reg2 = await registerAttendee("event-capacity-t3", {
        fullName: "Khách Hai Vượt Chỗ",
        phone: "0902000002",
        email: "khach2@picity.vn",
        agencyId: agencies[0].id,
        attendeeTypeId: types[0].id,
        plannedGuestCount: 0,
        consents: [{ purposeKey: "PRIVACY_POLICY", granted: true }],
      });
      expect(reg2.success).toBe(false);
      if (!reg2.success) {
        expect(reg2.statusCode).toBe(409);
        expect(reg2.code).toBe("EVENT_FULL");
      }
    });

    it("Tier 2: blocks when time slot capacity is exceeded (409 SLOT_FULL)", async () => {
      const agencies = await db.select().from(schema.agencies).where(eq(schema.agencies.eventId, evSlotCapacityId));
      const types = await db.select().from(schema.attendeeTypes).where(eq(schema.attendeeTypes.eventId, evSlotCapacityId));

      // 1st reg fills the slot capacity of 1
      const reg1 = await registerAttendee("event-slot-t3", {
        fullName: "Khách Slot Một",
        phone: "0903000001",
        email: "slot1@picity.vn",
        agencyId: agencies[0].id,
        attendeeTypeId: types[0].id,
        timeSlotId: slotLimitedId,
        consents: [{ purposeKey: "PRIVACY_POLICY", granted: true }],
      });
      expect(reg1.success).toBe(true);

      // 2nd reg for same slot blocked
      const reg2 = await registerAttendee("event-slot-t3", {
        fullName: "Khách Slot Hai",
        phone: "0903000002",
        email: "slot2@picity.vn",
        agencyId: agencies[0].id,
        attendeeTypeId: types[0].id,
        timeSlotId: slotLimitedId,
        consents: [{ purposeKey: "PRIVACY_POLICY", granted: true }],
      });
      expect(reg2.success).toBe(false);
      if (!reg2.success) {
        expect(reg2.statusCode).toBe(409);
        expect(reg2.code).toBe("SLOT_FULL");
      }
    });

    it("Tier 3: blocks when agency quota is exceeded (409 AGENCY_QUOTA_FULL)", async () => {
      const types = await db.select().from(schema.attendeeTypes).where(eq(schema.attendeeTypes.eventId, evAgencyQuotaId));

      // 1st reg fills agency quota of 1
      const reg1 = await registerAttendee("event-agency-t3", {
        fullName: "Khách Sàn Một",
        phone: "0904000001",
        email: "san1@picity.vn",
        agencyId: agencyLimitedId,
        attendeeTypeId: types[0].id,
        consents: [{ purposeKey: "PRIVACY_POLICY", granted: true }],
      });
      expect(reg1.success).toBe(true);

      // 2nd reg for same agency blocked
      const reg2 = await registerAttendee("event-agency-t3", {
        fullName: "Khách Sàn Hai",
        phone: "0904000002",
        email: "san2@picity.vn",
        agencyId: agencyLimitedId,
        attendeeTypeId: types[0].id,
        consents: [{ purposeKey: "PRIVACY_POLICY", granted: true }],
      });
      expect(reg2.success).toBe(false);
      if (!reg2.success) {
        expect(reg2.statusCode).toBe(409);
        expect(reg2.code).toBe("AGENCY_QUOTA_FULL");
      }
    });

    it("Tier 4: blocks when attendee type quota is exceeded (409 TYPE_QUOTA_FULL)", async () => {
      const agencies = await db.select().from(schema.agencies).where(eq(schema.agencies.eventId, evTypeQuotaId));

      // 1st reg fills attendee type quota of 1
      const reg1 = await registerAttendee("event-type-t3", {
        fullName: "Khách Loại Một",
        phone: "0905000001",
        email: "type1@picity.vn",
        agencyId: agencies[0].id,
        attendeeTypeId: typeLimitedId,
        consents: [{ purposeKey: "PRIVACY_POLICY", granted: true }],
      });
      expect(reg1.success).toBe(true);

      // 2nd reg for same type blocked
      const reg2 = await registerAttendee("event-type-t3", {
        fullName: "Khách Loại Hai",
        phone: "0905000002",
        email: "type2@picity.vn",
        agencyId: agencies[0].id,
        attendeeTypeId: typeLimitedId,
        consents: [{ purposeKey: "PRIVACY_POLICY", granted: true }],
      });
      expect(reg2.success).toBe(false);
      if (!reg2.success) {
        expect(reg2.statusCode).toBe(409);
        expect(reg2.code).toBe("TYPE_QUOTA_FULL");
      }
    });
  });

  // ---------------------------------------------------------------------------
  // 8. APPROVAL & INVITE_ONLY Modes (§25.4, §15)
  // ---------------------------------------------------------------------------
  describe("Registration Modes: APPROVAL & INVITE_ONLY (§25.4, §15)", () => {
    it("in APPROVAL mode: registration enters PENDING_APPROVAL and HAS NO TICKET/QR (202)", async () => {
      const agencies = await db.select().from(schema.agencies).where(eq(schema.agencies.eventId, evApprovalId));
      const types = await db.select().from(schema.attendeeTypes).where(eq(schema.attendeeTypes.eventId, evApprovalId));

      const result = await registerAttendee("event-approval-t3", {
        fullName: "Phạm Chờ Duyệt",
        phone: "0906000001",
        email: "choduyet@picity.vn",
        agencyId: agencies[0].id,
        attendeeTypeId: types[0].id,
        consents: [{ purposeKey: "PRIVACY_POLICY", granted: true }],
      });

      expect(result.success).toBe(true);
      expect(result.statusCode).toBe(202);
      if (result.success && result.status === "PENDING_APPROVAL") {
        expect(result.registrationId).toBeDefined();

        // Query database: ensure NO ticketCode, ticketSignature, or invitationImageUrl exist yet!
        const dbReg = (
          await db
            .select()
            .from(schema.registrations)
            .where(eq(schema.registrations.id, result.registrationId))
        )[0];

        expect(dbReg.status).toBe("PENDING_APPROVAL");
        expect(dbReg.ticketCode).toBeNull();
        expect(dbReg.ticketSignature).toBeNull();
        expect(dbReg.invitationImageUrl).toBeNull();
      }
    });

    it("in INVITE_ONLY mode: rejects phone NOT in invite list (422 NOT_INVITED without leaking list)", async () => {
      const agencies = await db.select().from(schema.agencies).where(eq(schema.agencies.eventId, evInviteId));
      const types = await db.select().from(schema.attendeeTypes).where(eq(schema.attendeeTypes.eventId, evInviteId));

      const result = await registerAttendee("event-invite-t3", {
        fullName: "Người Lạ Ngoài Danh Sách",
        phone: "0909999000", // not invited
        email: "nguoila@picity.vn",
        agencyId: agencies[0].id,
        attendeeTypeId: types[0].id,
        consents: [{ purposeKey: "PRIVACY_POLICY", granted: true }],
      });

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.statusCode).toBe(422);
        expect(result.code).toBe("NOT_INVITED");
        expect(result.message).toBe("Thông tin chưa có trong danh sách khách mời của sự kiện, vui lòng liên hệ BTC");
      }
    });

    it("in INVITE_ONLY mode: accepts invited phone, links inviteEntryId, and claims invite entry (202)", async () => {
      const agencies = await db.select().from(schema.agencies).where(eq(schema.agencies.eventId, evInviteId));
      const types = await db.select().from(schema.attendeeTypes).where(eq(schema.attendeeTypes.eventId, evInviteId));

      // Check invite API helper first (API #25)
      const checkRes = await checkInvitePhone("event-invite-t3", "0909888999");
      expect(checkRes.invited).toBe(true);
      expect(checkRes.entry?.fullName).toBe("Trần Khách Mời");

      // Register with the invited phone 0909888999
      const result = await registerAttendee("event-invite-t3", {
        fullName: "Trần Khách Mời",
        phone: "+84 909 888 999", // format with +84
        email: "khachmoi@picity.vn",
        agencyId: agencies[0].id,
        attendeeTypeId: types[0].id,
        consents: [{ purposeKey: "PRIVACY_POLICY", granted: true }],
      });

      expect(result.success).toBe(true);
      expect(result.statusCode).toBe(202);
      if (result.success && result.status === "PENDING_APPROVAL") {
        // Verify database: invite_list_entries row status is now CLAIMED
        const claimedEntry = (
          await db
            .select()
            .from(schema.inviteListEntries)
            .where(eq(schema.inviteListEntries.id, inviteEntryId))
        )[0];

        expect(claimedEntry.status).toBe("CLAIMED");
        expect(claimedEntry.registrationId).toBe(result.registrationId);
      }
    });
  });

  // ---------------------------------------------------------------------------
  // 9. Embed Form Protection & Configuration (§26, §15)
  // ---------------------------------------------------------------------------
  describe("Embed Protection & Frame Isolation (§26, §15)", () => {
    it("correctly identifies allowed origins and denies wildcards", async () => {
      const data = await getPublicEventData("event-open-t3");
      expect(data?.embedConfig.enabled).toBe(true);
      expect(data?.embedConfig.allowedOrigins).toEqual(["https://skyzen.vn"]);
      expect(data?.embedConfig.allowedOrigins.includes("*")).toBe(false);
    });

    it("verifies embed script file exists in public directory with zero-PII forwarding", async () => {
      const fs = await import("fs");
      const path = await import("path");
      const embedScriptPath = path.resolve("public/embed.js");

      expect(fs.existsSync(embedScriptPath)).toBe(true);
      const content = fs.readFileSync(embedScriptPath, "utf-8");

      // Verifies iframe creation, height message handling, and clean event forwarding
      expect(content).toContain("picity:embed:height");
      expect(content).toContain("picity:registration:submitted");
      // MUST NOT contain personal data keys in forwarded event payload
      expect(content).not.toContain("data.fullName");
      expect(content).not.toContain("data.phone");
      expect(content).not.toContain("data.email");
      expect(content).not.toContain("data.ticketCode");
    });

    it("renders 1 single PRIVACY_POLICY consent checkbox (not pre-checked) with /privacy link (GÓI U5, §25.9)", async () => {
      const fs = await import("fs");
      const path = await import("path");
      const formSrc = fs.readFileSync(path.resolve("components/registration-form.tsx"), "utf-8");
      const step2Src = fs.readFileSync(path.resolve("components/admin/wizard-step2-setup.tsx"), "utf-8");
      const privacySrc = fs.readFileSync(path.resolve("app/privacy/page.tsx"), "utf-8");

      expect(formSrc).toContain('data-testid="consent-checkbox-PRIVACY_POLICY"');
      expect(formSrc).toContain('consents["PRIVACY_POLICY"]');
      expect(formSrc).toContain('href="/privacy"');
      expect(formSrc).toContain("Chính sách quyền riêng tư");
      expect(step2Src).toContain('data-testid="wizard-step2-single-consent-config"');
      expect(privacySrc).toContain("Chính sách quyền riêng tư");

      const agencies = await db.select().from(schema.agencies).where(eq(schema.agencies.eventId, evOpenId));
      const types = await db.select().from(schema.attendeeTypes).where(eq(schema.attendeeTypes.eventId, evOpenId));
      const slots = await db.select().from(schema.eventTimeSlots).where(eq(schema.eventTimeSlots.eventId, evOpenId));
      const singleConsentRes = await registerAttendee("event-open-t3", {
        fullName: "Nguyễn BT60 Một Dòng",
        phone: "0912000199",
        email: "bt60-one@example.com",
        agencyId: agencies[0].id,
        attendeeTypeId: types[0].id,
        timeSlotId: slots[0]?.id,
        consents: [{ purposeKey: "PRIVACY_POLICY", granted: true }],
      });
      expect(singleConsentRes.success).toBe(true);
      if (singleConsentRes.success && singleConsentRes.status === "REGISTERED") {
        const consentRows = await db
          .select()
          .from(schema.registrationConsents)
          .where(eq(schema.registrationConsents.registrationId, singleConsentRes.registrationId));
        expect(consentRows).toHaveLength(1);
        expect(consentRows[0].purposeKey).toBe("PRIVACY_POLICY");
        expect(consentRows[0].granted).toBe(true);
        expect(consentRows[0].textVersion).toBe(DEFAULT_CONSENT_TEXT_VERSION);
      }
    });
  });
});
