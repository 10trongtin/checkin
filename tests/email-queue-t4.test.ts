import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { eq, inArray, and } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import {
  composeInvitationEmail,
  composeReminderEmail,
  composeRejectionEmail,
  escapeHtml,
} from "@/lib/email/composer";
import {
  clearMockInbox,
  getMockInbox,
  sendViaMock,
} from "@/lib/email/providers/mock";
import { sendViaBrevo } from "@/lib/email/providers/brevo";
import {
  resolveEmailSettings,
  sendRegistrationEmail,
} from "@/lib/email/service";
import { enqueueJob } from "@/lib/jobs/queue";
import { processJob, processNextJobs } from "@/lib/jobs/worker";
import { scanAndScheduleReminders } from "@/lib/jobs/reminder";
import {
  approveRegistration,
  rejectRegistration,
  listPendingApprovals,
} from "@/lib/registration/approval";
import { registerAttendee } from "@/lib/registration/service";
import { computeHmacSignature, dispatchDataPush } from "@/lib/integrations/push";
import { encryptSecret, decryptSecret } from "@/lib/crypto/encryption";

describe("Email, Queue, Approval & Integrations — Task T4 (§8, §15, §19.1, §25.4, §25.7, §25.8)", () => {
  const tenantId = "40000000-0000-0000-0000-000000000001";
  const userId = "40000000-0000-0000-0000-000000000002";

  // Event IDs
  const evOpenId = "41000000-0000-0000-0000-000000000001";
  const evApprovalId = "41000000-0000-0000-0000-000000000002";
  const evReminderId = "41000000-0000-0000-0000-000000000003";

  // Agencies & AttendeeTypes per event
  const agencyOpenId = "42000000-0000-0000-0000-000000000001";
  const agencyApprovalId = "42000000-0000-0000-0000-000000000002";
  const agencyReminderId = "42000000-0000-0000-0000-000000000003";

  const typeOpenId = "43000000-0000-0000-0000-000000000001";
  const typeApprovalId = "43000000-0000-0000-0000-000000000002";
  const typeReminderId = "43000000-0000-0000-0000-000000000003";

  const allEventIds = [evOpenId, evApprovalId, evReminderId];

  beforeAll(async () => {
    // 1. Clean previous test runs
    await db
      .delete(schema.integrationDeliveries)
      .where(inArray(schema.integrationDeliveries.eventId, allEventIds));
    await db
      .delete(schema.eventIntegrations)
      .where(inArray(schema.eventIntegrations.eventId, allEventIds));
    await db
      .delete(schema.emailLogs)
      .where(inArray(schema.emailLogs.eventId, allEventIds));
    await db
      .delete(schema.jobs)
      .where(eq(schema.jobs.tenantId, tenantId));
    await db
      .delete(schema.registrationConsents)
      .where(eq(schema.registrationConsents.tenantId, tenantId));
    await db
      .delete(schema.auditLogs)
      .where(eq(schema.auditLogs.tenantId, tenantId));
    await db
      .delete(schema.registrations)
      .where(inArray(schema.registrations.eventId, allEventIds));
    await db
      .delete(schema.attendeeTypes)
      .where(inArray(schema.attendeeTypes.eventId, allEventIds));
    await db
      .delete(schema.agencies)
      .where(inArray(schema.agencies.eventId, allEventIds));
    await db
      .delete(schema.events)
      .where(inArray(schema.events.id, allEventIds));
    await db.delete(schema.users).where(eq(schema.users.id, userId));
    await db.delete(schema.tenants).where(eq(schema.tenants.id, tenantId));

    // 2. Create Tenant & User
    await db.insert(schema.tenants).values({
      id: tenantId,
      name: "T4 Test Tenant",
      slug: "t4-test-tenant",
      plan: "STANDARD",
      brandConfig: {
        primaryColor: "#0A2969",
        secondaryColor: "#00E5FF",
      },
    });

    await db.insert(schema.users).values({
      id: userId,
      tenantId,
      email: "t4-admin@picity.vn",
      name: "Admin T4",
      role: "ADMIN",
    });

    const now = new Date();
    const startsAtNear = new Date(now.getTime() + 2 * 60 * 60 * 1000); // 2 hours from now
    const endsAtNear = new Date(now.getTime() + 6 * 60 * 60 * 1000);

    // 3. Create Events
    await db.insert(schema.events).values([
      {
        id: evOpenId,
        tenantId,
        name: "Sự Kiện Mở T4",
        slug: "su-kien-mo-t4",
        startsAt: startsAtNear.toISOString(),
        endsAt: endsAtNear.toISOString(),
        location: "Trung tâm Hội nghị Picity",
        registrationDeadline: endsAtNear.toISOString(),
        status: "OPEN",
        registrationMode: "OPEN",
        createdBy: userId,
      },
      {
        id: evApprovalId,
        tenantId,
        name: "Lễ Mở Bán Cần Duyệt T4",
        slug: "le-mo-ban-can-duyet-t4",
        startsAt: startsAtNear.toISOString(),
        endsAt: endsAtNear.toISOString(),
        location: "Khu Đô Thị Picity Sky Park",
        registrationDeadline: endsAtNear.toISOString(),
        status: "OPEN",
        registrationMode: "APPROVAL",
        notifyOnRejection: true,
        createdBy: userId,
      },
      {
        id: evReminderId,
        tenantId,
        name: "Tham Quan Nhà Mẫu Nhắc Lịch T4",
        slug: "tham-quan-nha-mau-nhac-lich-t4",
        startsAt: startsAtNear.toISOString(), // Starts in 2 hours
        endsAt: endsAtNear.toISOString(),
        location: "Nhà mẫu Picity Sky Park",
        registrationDeadline: endsAtNear.toISOString(),
        status: "OPEN",
        registrationMode: "OPEN",
        reminderConfig: {
          autoEnabled: true,
          offsetsHours: [24, 3], // 3 hours offset is due because starts in 2 hours
        },
        createdBy: userId,
      },
    ]);

    // 4. Create Agency & AttendeeType for each event
    const eventResourceMap = [
      { evId: evOpenId, agId: agencyOpenId, atId: typeOpenId },
      { evId: evApprovalId, agId: agencyApprovalId, atId: typeApprovalId },
      { evId: evReminderId, agId: agencyReminderId, atId: typeReminderId },
    ];

    for (const res of eventResourceMap) {
      await db.insert(schema.agencies).values({
        id: res.agId,
        tenantId,
        eventId: res.evId,
        name: "Sàn Nam Long",
      });

      await db.insert(schema.attendeeTypes).values({
        id: res.atId,
        tenantId,
        eventId: res.evId,
        code: "KHACH",
        name: "Khách",
        colorHex: "#64748b",
        publicSelectable: true,
      });
    }

    clearMockInbox();
  });

  afterAll(async () => {
    await db
      .delete(schema.integrationDeliveries)
      .where(inArray(schema.integrationDeliveries.eventId, allEventIds));
    await db
      .delete(schema.eventIntegrations)
      .where(inArray(schema.eventIntegrations.eventId, allEventIds));
    await db
      .delete(schema.emailLogs)
      .where(inArray(schema.emailLogs.eventId, allEventIds));
    await db
      .delete(schema.jobs)
      .where(eq(schema.jobs.tenantId, tenantId));
    await db
      .delete(schema.registrationConsents)
      .where(eq(schema.registrationConsents.tenantId, tenantId));
    await db
      .delete(schema.auditLogs)
      .where(eq(schema.auditLogs.tenantId, tenantId));
    await db
      .delete(schema.registrations)
      .where(inArray(schema.registrations.eventId, allEventIds));
    await db
      .delete(schema.attendeeTypes)
      .where(inArray(schema.attendeeTypes.eventId, allEventIds));
    await db
      .delete(schema.agencies)
      .where(inArray(schema.agencies.eventId, allEventIds));
    await db
      .delete(schema.events)
      .where(inArray(schema.events.id, allEventIds));
    await db.delete(schema.users).where(eq(schema.users.id, userId));
    await db.delete(schema.tenants).where(eq(schema.tenants.id, tenantId));
  });

  // =========================================================================
  // 1. MIME Structure & 3 Mandatory Email Parts (§8.4, §19.1)
  // =========================================================================
  describe("MIME Structure & Mandatory 3 Parts (§19.1)", () => {
    it("composes INVITATION email with text, attached PNG, and inline CID preview", () => {
      const dummyCardBuffer = Buffer.from("FAKE_PNG_BINARY_BUFFER_1080x1350");
      const vars = {
        fullName: "Nguyễn Văn An",
        eventName: "Sự Kiện Mở T4",
        eventDateTime: "10:00 20/11/2026",
        eventLocation: "Trung tâm Hội nghị",
        ticketCode: "PCT-TEST-001",
        ticketUrl: "https://checkin.picity.vn/t/PCT-TEST-001",
      };

      const result = composeInvitationEmail(vars, dummyCardBuffer);

      // 1. Text body contains event info, ticket code, and inline preview CID reference
      expect(result.subject).toContain("Thiệp mời: Sự Kiện Mở T4");
      expect(result.subject).toContain("PCT-TEST-001");
      expect(result.html).toContain("Nguyễn Văn An");
      expect(result.html).toContain("PCT-TEST-001");
      expect(result.html).toContain('src="cid:invitation-preview"');
      expect(result.text).toContain("PCT-TEST-001");
      expect(result.text).toContain("Thiep-moi-PCT-TEST-001.png");

      // 2. Attachments contain BOTH:
      // (a) File attachment Thiep-moi-<ticketCode>.png (§8.2, §19.1)
      // (b) Inline CID preview attachment
      expect(result.attachments).toHaveLength(2);

      const fileAttachment = result.attachments.find(
        (a) => a.disposition === "attachment"
      );
      expect(fileAttachment).toBeDefined();
      expect(fileAttachment?.filename).toBe("Thiep-moi-PCT-TEST-001.png");
      expect(fileAttachment?.contentType).toBe("image/png");
      expect(fileAttachment?.content.toString()).toBe("FAKE_PNG_BINARY_BUFFER_1080x1350");

      const inlineAttachment = result.attachments.find(
        (a) => a.cid === "invitation-preview"
      );
      expect(inlineAttachment).toBeDefined();
      expect(inlineAttachment?.disposition).toBe("inline");
      expect(inlineAttachment?.contentType).toBe("image/png");
    });

    it("fails with status FAILED in email_logs when mandatory attachment is missing (§19.1)", async () => {
      // Create a dummy registration with no ticketCode / signature so it cannot render
      const reg = (
        await db
          .insert(schema.registrations)
          .values({
            tenantId,
            eventId: evOpenId,
            agencyId: agencyOpenId,
            attendeeTypeId: typeOpenId,
            fullName: "Trần Thiếu Vé",
            phone: "0901112233",
            email: "thieuve@example.com",
            status: "PENDING_APPROVAL", // Has no ticket code
            ticketCode: null,
            ticketSignature: null,
          })
          .returning()
      )[0];

      const sendResult = await sendRegistrationEmail({
        registrationId: reg.id,
        type: "INVITATION",
      });

      expect(sendResult.success).toBe(false);
      expect(sendResult.errorMessage).toContain("Missing mandatory invitation card attachment");

      // Check email_logs record
      const logs = await db
        .select()
        .from(schema.emailLogs)
        .where(eq(schema.emailLogs.id, sendResult.emailLogId))
        .limit(1);

      expect(logs).toHaveLength(1);
      expect(logs[0].status).toBe("FAILED");
      expect(logs[0].errorMessage).toContain("Missing mandatory invitation card attachment");
    });

    it("composes REMINDER and REJECTION emails cleanly", () => {
      const reminder = composeReminderEmail({
        fullName: "Lê Văn Bình",
        eventName: "Sự Kiện Mở T4",
        eventDateTime: "10:00 20/11/2026",
        eventLocation: "Picity Sky Park",
        ticketCode: "PCT-REMIND",
        timeSlotLabel: "09:00 - 10:30",
        plannedGuestCount: 2,
      });

      expect(reminder.subject).toContain("Nhắc lịch: Sự Kiện Mở T4");
      expect(reminder.html).toContain("09:00 - 10:30");
      expect(reminder.html).toContain("Số người đi cùng dự kiến:</strong> 2");

      const rejection = composeRejectionEmail({
        fullName: "Hoàng Văn Từ Chối",
        eventName: "Lễ Mở Bán T4",
        eventDateTime: "10:00",
        eventLocation: "Picity",
        rejectionReason: "Hồ sơ không thuộc danh sách phân bổ",
      });

      expect(rejection.subject).toContain("Thông báo kết quả đăng ký");
      expect(rejection.html).toContain("Hồ sơ không thuộc danh sách phân bổ");
    });
  });

  // =========================================================================
  // 2. Encryption of sensitive credentials (§13)
  // =========================================================================
  describe("Credentials Encryption (§13)", () => {
    it("encrypts and decrypts secrets using AES-256-GCM", () => {
      const secret = "SuperSecret_API_KEY_re_123456789";
      const encrypted = encryptSecret(secret);

      expect(encrypted).not.toBe(secret);
      expect(encrypted).toContain(":"); // iv:authTag:ciphertext

      const decrypted = decryptSecret(encrypted);
      expect(decrypted).toBe(secret);
    });
  });

  // =========================================================================
  // 3. Queue & Worker Processing (§8, §14)
  // =========================================================================
  describe("Job Queue & Worker Engine (§8)", () => {
    it("enqueues jobs and ignores duplicates based on dedupeKey", async () => {
      const dedupeKey = `test_dedupe_${Date.now()}`;

      const res1 = await enqueueJob({
        tenantId,
        type: "RENDER_INVITATION",
        payload: { test: 1 },
        dedupeKey,
      });
      expect(res1.isDuplicate).toBe(false);

      const res2 = await enqueueJob({
        tenantId,
        type: "RENDER_INVITATION",
        payload: { test: 2 },
        dedupeKey,
      });
      expect(res2.isDuplicate).toBe(true);
      expect(res2.jobId).toBe(res1.jobId);
    });

    it("worker executes queued SEND_EMAIL job and marks it COMPLETED", async () => {
      clearMockInbox();

      // Register an attendee on OPEN event
      const regRes = await registerAttendee("su-kien-mo-t4", {
        fullName: "Phan Văn Queue",
        phone: "0902223344",
        email: "queue@picity.vn",
        agencyId: agencyOpenId,
        attendeeTypeId: typeOpenId,
        consents: [{ purposeKey: "EVENT_PROCESSING", granted: true }],
      });

      expect(regRes.success).toBe(true);
      if (!regRes.success) return;

      // Verify jobs were enqueued for REGISTERED attendee
      const queuedJobs = await db
        .select()
        .from(schema.jobs)
        .where(
          and(
            eq(schema.jobs.tenantId, tenantId),
            eq(schema.jobs.status, "QUEUED")
          )
        );

      expect(queuedJobs.length).toBeGreaterThanOrEqual(2); // RENDER_INVITATION & SEND_EMAIL

      // Check email_logs starts with QUEUED status immediately upon registration (§8.4)
      const queuedLogs = await db
        .select()
        .from(schema.emailLogs)
        .where(eq(schema.emailLogs.registrationId, regRes.registrationId!));

      expect(queuedLogs).toHaveLength(1);
      expect(queuedLogs[0].status).toBe("QUEUED");

      // Run worker
      const workerRes = await processNextJobs(10, tenantId);
      expect(workerRes.processed).toBeGreaterThanOrEqual(1);

      // Check Mock inbox received the email
      const inbox = getMockInbox();
      expect(inbox.length).toBeGreaterThanOrEqual(1);
      const email = inbox.find((m) => m.to === "queue@picity.vn");
      expect(email).toBeDefined();
      expect(email?.subject).toContain("Thiệp mời: Sự Kiện Mở T4");
      expect(email?.attachments).toHaveLength(2);

      // Check email_logs transitioned QUEUED -> SENT (same record updated)
      const logs = await db
        .select()
        .from(schema.emailLogs)
        .where(eq(schema.emailLogs.registrationId, regRes.registrationId!));

      expect(logs).toHaveLength(1);
      expect(logs[0].id).toBe(queuedLogs[0].id);
      expect(logs[0].status).toBe("SENT");
    });
  });

  // =========================================================================
  // 4. Approval & Rejection Flow (§25.4, API #28)
  // =========================================================================
  describe("Approval & Rejection Flow (§25.4, API #28)", () => {
    let pendingRegId: string;

    it("registration on APPROVAL mode creates PENDING_APPROVAL with no ticket or email", async () => {
      const regRes = await registerAttendee("le-mo-ban-can-duyet-t4", {
        fullName: "Vũ Chờ Duyệt",
        phone: "0903334455",
        email: "choduyet@picity.vn",
        agencyId: agencyApprovalId,
        attendeeTypeId: typeApprovalId,
        consents: [{ purposeKey: "EVENT_PROCESSING", granted: true }],
      });

      expect(regRes.success).toBe(true);
      if (!regRes.success) return;

      expect(regRes.status).toBe("PENDING_APPROVAL");
      expect((regRes as any).ticketCode).toBeUndefined();
      pendingRegId = regRes.registrationId!;

      // Confirm in DB: no ticket code, no email sent
      const inDb = (
        await db
          .select()
          .from(schema.registrations)
          .where(eq(schema.registrations.id, pendingRegId))
      )[0];

      expect(inDb.status).toBe("PENDING_APPROVAL");
      expect(inDb.ticketCode).toBeNull();
      expect(inDb.ticketSignature).toBeNull();

      // Check pending list
      const pendingList = await listPendingApprovals(evApprovalId, tenantId);
      expect(pendingList.some((p) => p.id === pendingRegId)).toBe(true);
    });

    it("approving registration generates ticket and queues invitation email and data push", async () => {
      // Register attendee in APPROVAL mode
      const regRes = await registerAttendee("le-mo-ban-can-duyet-t4", {
        fullName: "Nguyễn Được Duyệt",
        phone: "0907778899",
        email: "duocduyet@picity.vn",
        agencyId: agencyApprovalId,
        attendeeTypeId: typeApprovalId,
        consents: [{ purposeKey: "EVENT_PROCESSING", granted: true }],
      });
      expect(regRes.success).toBe(true);
      if (!regRes.success) throw new Error("Expected regRes.success to be true");
      const regId = regRes.registrationId;

      const approveRes = await approveRegistration(regId, userId);

      expect(approveRes.success).toBe(true);
      expect(approveRes.registration?.status).toBe("REGISTERED");
      expect(approveRes.registration?.ticketCode).toBeTruthy();
      expect(approveRes.registration?.ticketUrl).toContain("/t/PCT");

      const ticketCode = approveRes.registration!.ticketCode!;

      // Idempotency: calling approve again returns same ticket
      const approveAgain = await approveRegistration(regId, userId);
      expect(approveAgain.success).toBe(true);
      expect(approveAgain.registration?.ticketCode).toBe(ticketCode);

      // Process worker jobs to send email
      const workerRes = await processNextJobs(10, tenantId);
      expect(workerRes.processed).toBeGreaterThanOrEqual(1);

      // Verify email was sent to approved attendee
      const inbox = getMockInbox();
      const approvedEmail = inbox.find((m) => m.to === "duocduyet@picity.vn");
      expect(approvedEmail).toBeDefined();
      expect(approvedEmail?.subject).toContain(ticketCode);
    });

    it("rejecting registration frees capacity and sends rejection notice if enabled", async () => {
      // Register second attendee on APPROVAL event
      const regRes = await registerAttendee("le-mo-ban-can-duyet-t4", {
        fullName: "Trần Sẽ Bị Từ Chối",
        phone: "0904445566",
        email: "tuchoi@picity.vn",
        agencyId: agencyApprovalId,
        attendeeTypeId: typeApprovalId,
        consents: [{ purposeKey: "EVENT_PROCESSING", granted: true }],
      });

      expect(regRes.success).toBe(true);
      if (!regRes.success) return;
      const regId = regRes.registrationId!;

      // Reject registration
      const rejectRes = await rejectRegistration(
        regId,
        userId,
        "Đã hết hạn ngạch phân bổ cho đơn vị"
      );

      expect(rejectRes.success).toBe(true);

      const inDb = (
        await db
          .select()
          .from(schema.registrations)
          .where(eq(schema.registrations.id, regId))
      )[0];

      expect(inDb.status).toBe("REJECTED");
      expect(inDb.rejectionReason).toBe("Đã hết hạn ngạch phân bổ cho đơn vị");
      expect(inDb.ticketCode).toBeNull();

      // Process worker to send rejection email
      await processNextJobs(10, tenantId);
      const inbox = getMockInbox();
      const rejEmail = inbox.find((m) => m.to === "tuchoi@picity.vn");
      expect(rejEmail).toBeDefined();
      expect(rejEmail?.subject).toContain("Thông báo kết quả đăng ký");
      expect(rejEmail?.html).toContain("Đã hết hạn ngạch phân bổ cho đơn vị");

      // Verify that after rejection, registering again with same phone is permitted (§9.1, §25.4)
      const reRegisterRes = await registerAttendee("le-mo-ban-can-duyet-t4", {
        fullName: "Trần Đăng Ký Lại",
        phone: "0904445566",
        email: "dangky_lai@picity.vn",
        agencyId: agencyApprovalId,
        attendeeTypeId: typeApprovalId,
        consents: [{ purposeKey: "EVENT_PROCESSING", granted: true }],
      });

      expect(reRegisterRes.success).toBe(true);
      if (!reRegisterRes.success) throw new Error("Expected reRegisterRes.success to be true");
      expect(reRegisterRes.status).toBe("PENDING_APPROVAL");
    });
  });

  // =========================================================================
  // 5. Automated Reminder Schedule & Deduplication (§25.7)
  // =========================================================================
  describe("Automated Reminder Schedule & Deduplication (§25.7)", () => {
    it("schedules reminders and prevents duplicate sends on rerun", async () => {
      // 1. Create a registered attendee for evReminderId
      const regRes = await registerAttendee("tham-quan-nha-mau-nhac-lich-t4", {
        fullName: "Đỗ Nhắc Lịch",
        phone: "0905556677",
        email: "nhaclich@picity.vn",
        agencyId: agencyReminderId,
        attendeeTypeId: typeReminderId,
        consents: [{ purposeKey: "EVENT_PROCESSING", granted: true }],
      });

      expect(regRes.success).toBe(true);
      if (!regRes.success) return;

      // Drain any initial jobs
      await processNextJobs(10, tenantId);
      clearMockInbox();

      // 2. Run scanAndScheduleReminders
      const scan1 = await scanAndScheduleReminders();
      expect(scan1.eventsScanned).toBeGreaterThanOrEqual(1);
      expect(scan1.remindersTriggered).toBeGreaterThanOrEqual(1);

      // 3. Process coordinator reminder job + fanned-out email jobs
      const workReminder = await processNextJobs(10, tenantId);
      expect(workReminder.processed).toBeGreaterThanOrEqual(1);

      const workEmail = await processNextJobs(10, tenantId);
      expect(workEmail.processed).toBeGreaterThanOrEqual(1);

      // Verify reminder email was sent
      const inbox1 = getMockInbox();
      const reminderEmail = inbox1.find((m) => m.to === "nhaclich@picity.vn");
      expect(reminderEmail).toBeDefined();
      expect(reminderEmail?.subject).toContain("Nhắc lịch");

      // 4. Rerun scanAndScheduleReminders - must NOT trigger duplicate reminder for same offset (§25.7)
      const scan2 = await scanAndScheduleReminders();
      expect(scan2.remindersTriggered).toBe(0);

      // Process again - no new reminder emails
      clearMockInbox();
      await processNextJobs(10, tenantId);
      const inbox2 = getMockInbox();
      const duplicateEmails = inbox2.filter((m) => m.to === "nhaclich@picity.vn");
      expect(duplicateEmails).toHaveLength(0);
    });
  });

  // =========================================================================
  // 6. Outbound Data Push Webhook (§25.8, API #30)
  // =========================================================================
  describe("Outbound Data Push Webhook (§25.8)", () => {
    it("computes HMAC-SHA256 signature and formats payload correctly", () => {
      const payloadStr = JSON.stringify({ test: "data_push", timestamp: "2026-11-12T00:00:00Z" });
      const secret = "secret_push_key_32_chars_minimum!";
      const signature = computeHmacSignature(payloadStr, secret);

      expect(signature).toHaveLength(64); // SHA256 hex string is 64 characters
      expect(/^[0-9a-f]+$/.test(signature)).toBe(true);

      // Same payload produces same signature
      expect(computeHmacSignature(payloadStr, secret)).toBe(signature);

      // Different payload produces different signature
      expect(computeHmacSignature(payloadStr + "x", secret)).not.toBe(signature);
    });

    it("logs deliveries into integration_deliveries", async () => {
      // Configure integration for evOpenId
      const signingSecret = "test_signing_secret_for_webhook";
      const encryptedSecret = encryptSecret(signingSecret);

      const integration = (
        await db
          .insert(schema.eventIntegrations)
          .values({
            tenantId,
            eventId: evOpenId,
            enabled: true,
            destinationUrl: "https://example.com/webhook/test-receiver",
            signingSecretEncrypted: encryptedSecret,
            events: ["REGISTRATION_CREATED", "REGISTRATION_APPROVED", "CHECKED_IN", "TEST"],
          })
          .returning()
      )[0];

      // Dispatch test data push
      const dedupeKey = `test_push_${Date.now()}`;
      const pushRes = await dispatchDataPush({
        eventId: evOpenId,
        tenantId,
        eventKind: "TEST",
        dedupeKey,
      });

      expect(pushRes.deliveryId).toBeTruthy();

      // Check integration_deliveries record
      const deliveries = await db
        .select()
        .from(schema.integrationDeliveries)
        .where(eq(schema.integrationDeliveries.dedupeKey, dedupeKey))
        .limit(1);

      expect(deliveries).toHaveLength(1);
      expect(deliveries[0].eventKind).toBe("TEST");
      expect(deliveries[0].integrationId).toBe(integration.id);
      expect(deliveries[0].attempts).toBe(1);
    });
  });

  // =========================================================================
  // 7. Brevo Provider Adapter (§19.1, API v3)
  // =========================================================================
  describe("Brevo Transactional Email Adapter", () => {
    it("formats PNG attachment without inline duplicate and rewrites CID only when HTTPS URL provided", async () => {
      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        status: 201,
        json: async () => ({ messageId: "<brevo-msg-123@smtp-relay.mailin.fr>" }),
      });
      vi.stubGlobal("fetch", fetchMock);

      try {
        const composed = composeInvitationEmail(
          {
            fullName: "Trần Thị Brevo",
            eventName: "Sự Kiện Brevo",
            eventDateTime: "10:00 20/11/2026",
            eventLocation: "Picity",
            ticketCode: "PCT-BRV01",
            ticketUrl: "https://checkin.picity.vn/t/PCT-BRV01",
          },
          Buffer.from("fake-png-bytes")
        );

        const res = await sendViaBrevo(
          {
            to: "guest@example.com",
            fromName: "Pi Group",
            fromEmail: "10trongtin@gmail.com",
            subject: composed.subject,
            html: composed.html,
            text: composed.text,
            attachments: composed.attachments,
            inlineImageUrl: "https://example.vercel.app/api/public/tickets/PCT-BRV01/image",
          },
          "xkeysib-test-only",
          "gmail.com"
        );

        expect(res.success).toBe(true);
        expect(res.provider).toBe("BREVO");
        expect(res.messageId).toBe("<brevo-msg-123@smtp-relay.mailin.fr>");

        expect(fetchMock).toHaveBeenCalledTimes(1);
        const [url, init] = fetchMock.mock.calls[0];
        expect(url).toBe("https://api.brevo.com/v3/smtp/email");
        expect(init.headers["api-key"]).toBe("xkeysib-test-only");

        const body = JSON.parse(init.body);
        expect(body.attachment).toHaveLength(1);
        expect(body.attachment[0].name).toBe("Thiep-moi-PCT-BRV01.png");
        expect(body.htmlContent).toContain(
          'src="https://example.vercel.app/api/public/tickets/PCT-BRV01/image"'
        );
        expect(body.htmlContent).not.toContain("cid:invitation-preview");
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it("returns structured failure on Brevo HTTP error", async () => {
      const fetchMock = vi.fn().mockResolvedValue({
        ok: false,
        status: 401,
        json: async () => ({ message: "Key not found" }),
      });
      vi.stubGlobal("fetch", fetchMock);

      try {
        const res = await sendViaBrevo(
          {
            to: "guest@example.com",
            fromName: "Pi Group",
            fromEmail: "10trongtin@gmail.com",
            subject: "Test",
            html: "<p>Test</p>",
          },
          "bad-key",
          "gmail.com"
        );

        expect(res.success).toBe(false);
        expect(res.provider).toBe("BREVO");
        expect(res.errorMessage).toContain("Key not found");
      } finally {
        vi.unstubAllGlobals();
      }
    });
  });
});
