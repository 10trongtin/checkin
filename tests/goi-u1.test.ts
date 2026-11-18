import { describe, it, expect, beforeAll, afterAll } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { GET as publicEventGet } from "@/app/api/public/events/[slug]/route";
import { POST as publicRegisterPost } from "@/app/api/public/events/[slug]/register/route";
import { PATCH as adminEventPatch } from "@/app/api/admin/events/[id]/route";
import { registerAttendee, validatePublicRegistrationFields } from "@/lib/registration/service";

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

describe("GÓI U1 — Form đăng ký khách (onBlur, Avatar luôn hiện, Trùng SĐT & validateOnly, Thành công tối giản)", () => {
  const suffix = Date.now();
  const tenantId = randomUUID();
  const adminUserId = randomUUID();
  const eventId = randomUUID();
  const agencyId = randomUUID();
  const attendeeTypeId = randomUUID();
  const eventSlug = `u1-event-${suffix}`;

  beforeAll(async () => {
    const startsAt = new Date(Date.now() + 5 * 86400000).toISOString();
    const endsAt = new Date(Date.now() + 5 * 86400000 + 3 * 3600000).toISOString();

    await db.insert(schema.tenants).values({
      id: tenantId,
      name: `U1 Tenant ${suffix}`,
      slug: `u1-tenant-${suffix}`,
      plan: "PREMIUM",
      status: "ACTIVE",
    });

    await db.insert(schema.users).values({
      id: adminUserId,
      tenantId,
      name: "Admin U1",
      email: `admin-u1-${suffix}@example.com`,
      role: "ADMIN",
      isActive: true,
    });

    await db.insert(schema.events).values({
      id: eventId,
      tenantId,
      name: `Sự kiện Kiểm thử U1 ${suffix}`,
      slug: eventSlug,
      startsAt,
      endsAt,
      location: "Nhà mẫu Skyview",
      registrationDeadline: startsAt,
      ticketPrefix: "U1T",
      status: "OPEN",
      createdBy: adminUserId,
      registrationMode: "OPEN",
      slotsEnabled: false,
      companionsEnabled: false,
      allowDuplicatePhone: false,
      consentConfig: {
        textVersion: "v1.0",
        purposes: [
          {
            purposeKey: "EVENT_PROCESSING",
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
      name: "Sàn Trung Tâm U1",
      sortOrder: 0,
      isActive: true,
    });

    await db.insert(schema.attendeeTypes).values({
      id: attendeeTypeId,
      tenantId,
      eventId,
      code: "SALE",
      name: "Sale",
      colorHex: "#0A2969",
      publicSelectable: true,
      sortOrder: 0,
      isActive: true,
    });
  });

  afterAll(async () => {
    await db.delete(schema.jobs).where(eq(schema.jobs.tenantId, tenantId));
    await db.delete(schema.emailLogs).where(eq(schema.emailLogs.tenantId, tenantId));
    await db
      .delete(schema.registrationConsents)
      .where(eq(schema.registrationConsents.tenantId, tenantId));
    await db.delete(schema.registrations).where(eq(schema.registrations.tenantId, tenantId));
    await db.delete(schema.attendeeTypes).where(eq(schema.attendeeTypes.tenantId, tenantId));
    await db.delete(schema.agencies).where(eq(schema.agencies.tenantId, tenantId));
    await db.delete(schema.auditLogs).where(eq(schema.auditLogs.tenantId, tenantId));
    await db.delete(schema.events).where(inArray(schema.events.id, [eventId]));
    await db.delete(schema.users).where(eq(schema.users.tenantId, tenantId));
    await db.delete(schema.tenants).where(eq(schema.tenants.id, tenantId));
  });

  it("U1.3: API #1 returns allowDuplicatePhone=false by default and API #2 validateOnly checks phone without creating records", async () => {
    // 1. GET API #1 returns allowDuplicatePhone: false
    const pubRes = await publicEventGet(makeReq(`http://localhost:3000/api/public/events/${eventSlug}`), {
      params: Promise.resolve({ slug: eventSlug }),
    });
    expect(pubRes.status).toBe(200);
    const pubJson = await pubRes.json();
    expect(pubJson.allowDuplicatePhone).toBe(false);

    // 2. validateOnly with invalid phone -> 422 VALIDATION_ERROR
    const invalidPhoneRes = await publicRegisterPost(
      makeReq(`http://localhost:3000/api/public/events/${eventSlug}/register`, {
        method: "POST",
        body: { validateOnly: true, phone: "12345" },
      }),
      { params: Promise.resolve({ slug: eventSlug }) }
    );
    expect(invalidPhoneRes.status).toBe(422);
    const invalidPhoneJson = await invalidPhoneRes.json();
    expect(invalidPhoneJson.error?.code).toBe("VALIDATION_ERROR");
    expect(invalidPhoneJson.error?.fields?.phone).toBeTruthy();

    // 3. Create 1st registration
    const firstReg = await registerAttendee(eventSlug, {
      fullName: "Nguyễn Văn An",
      phone: "0901112233",
      email: "an-u1@example.com",
      agencyId,
      attendeeTypeId,
      consents: [{ purposeKey: "EVENT_PROCESSING", granted: true }],
    });
    expect(firstReg.success).toBe(true);
    const firstTicket = firstReg.success && "ticketCode" in firstReg ? firstReg.ticketCode : null;
    expect(firstTicket).toBeTruthy();

    // 4. validateOnly with matching normalized phone -> 409 DUPLICATE_PHONE, masked name, existingTicketUrl, NO extra registration rows!
    const dupCheckRes = await publicRegisterPost(
      makeReq(`http://localhost:3000/api/public/events/${eventSlug}/register`, {
        method: "POST",
        body: { validateOnly: true, phone: "+84 901 112 233" },
      }),
      { params: Promise.resolve({ slug: eventSlug }) }
    );
    expect(dupCheckRes.status).toBe(409);
    const dupCheckJson = await dupCheckRes.json();
    expect(dupCheckJson.error?.code).toBe("DUPLICATE_PHONE");
    expect(dupCheckJson.existingTicketUrl).toBe(`/t/${firstTicket}`);
    expect(dupCheckJson.existing?.maskedFullName).toBe("Nguyễn V** A*");
    expect(dupCheckJson.existing?.maskedFullName).not.toContain("Nguyễn Văn An");
    expect(JSON.stringify(dupCheckJson)).not.toContain("an-u1@example.com");

    const regsAfterValidate = await db
      .select({ id: schema.registrations.id })
      .from(schema.registrations)
      .where(eq(schema.registrations.eventId, eventId));
    expect(regsAfterValidate).toHaveLength(1);
  });

  it("U1.3: allows re-registration when old registration is CANCELLED, and supports Admin toggling allowDuplicatePhone (max 3x)", async () => {
    // 1. Register a guest and CANCEL it -> validateOnly and register MUST allow new registration!
    const cancelledPhone = "0902223344";
    const regCancelTest = await registerAttendee(eventSlug, {
      fullName: "Trần Thị Bình",
      phone: cancelledPhone,
      email: "binh-u1@example.com",
      agencyId,
      attendeeTypeId,
      consents: [{ purposeKey: "EVENT_PROCESSING", granted: true }],
    });
    expect(regCancelTest.success).toBe(true);
    if (regCancelTest.success) {
      await db
        .update(schema.registrations)
        .set({ status: "CANCELLED" })
        .where(eq(schema.registrations.id, regCancelTest.registrationId));
    }

    const checkCancelled = await validatePublicRegistrationFields(eventSlug, { phone: cancelledPhone });
    expect(checkCancelled.valid).toBe(true);
    if (checkCancelled.valid) {
      expect(checkCancelled.duplicatePhone).toBe(false);
    }

    // 2. Admin enables allowDuplicatePhone = true via API #10 PATCH
    const patchRes = await adminEventPatch(
      makeReq(`http://localhost:3000/api/admin/events/${eventId}`, {
        method: "PATCH",
        headers: { "x-user-id": adminUserId, "x-tenant-id": tenantId },
        body: { allowDuplicatePhone: true },
      }),
      { params: Promise.resolve({ id: eventId }) }
    );
    expect(patchRes.status).toBe(200);
    const patchJson = await patchRes.json();
    expect(patchJson.event?.allowDuplicatePhone).toBe(true);

    // 3. validateOnly on existing phone (0901112233, 1 active reg) now returns 200 with gentle duplicate note
    const allowCheck = await validatePublicRegistrationFields(eventSlug, { phone: "0901112233" });
    expect(allowCheck.valid).toBe(true);
    if (allowCheck.valid) {
      expect(allowCheck.duplicatePhone).toBe(true);
      expect(allowCheck.allowDuplicatePhone).toBe(true);
      expect(allowCheck.message).toContain("SĐT này đã đăng ký trước đó");
    }

    // 4. Register 2nd & 3rd time for 0901112233 -> ALLOWED (§6.4 / §6.5)
    const reg2 = await registerAttendee(eventSlug, {
      fullName: "Nguyễn Văn An Lần 2",
      phone: "0901112233",
      email: "an2-u1@example.com",
      agencyId,
      attendeeTypeId,
      consents: [{ purposeKey: "EVENT_PROCESSING", granted: true }],
    });
    expect(reg2.success).toBe(true);

    const reg3 = await registerAttendee(eventSlug, {
      fullName: "Nguyễn Văn An Lần 3",
      phone: "0901112233",
      email: "an3-u1@example.com",
      agencyId,
      attendeeTypeId,
      consents: [{ purposeKey: "EVENT_PROCESSING", granted: true }],
    });
    expect(reg3.success).toBe(true);

    // 5. 4th registration & validateOnly on 0901112233 -> blocked with 429 PHONE_REGISTRATION_LIMIT
    const check4 = await validatePublicRegistrationFields(eventSlug, { phone: "0901112233" });
    expect(check4.valid).toBe(false);
    expect(check4.statusCode).toBe(429);
    if (!check4.valid) {
      expect(check4.code).toBe("PHONE_REGISTRATION_LIMIT");
    }

    const reg4 = await registerAttendee(eventSlug, {
      fullName: "Nguyễn Văn An Lần 4",
      phone: "0901112233",
      email: "an4-u1@example.com",
      agencyId,
      attendeeTypeId,
      consents: [{ purposeKey: "EVENT_PROCESSING", granted: true }],
    });
    expect(reg4.success).toBe(false);
    if (!reg4.success) {
      expect(reg4.statusCode).toBe(429);
      expect(reg4.code).toBe("PHONE_REGISTRATION_LIMIT");
    }
  });

  it("U1.1–U1.4 UI & Wizard Step 2: verifies onBlur validation, always-visible large avatar section, minimal success screen, and Admin toggle", () => {
    const formSrc = fs.readFileSync(
      path.join(process.cwd(), "components", "registration-form.tsx"),
      "utf8"
    );
    const step2Src = fs.readFileSync(
      path.join(process.cwd(), "components", "admin", "wizard-step2-setup.tsx"),
      "utf8"
    );

    // U1.1: onBlur validation, scroll to error, explicit disabled submit reason
    expect(formSrc).toContain("onBlur={() => validateFieldOnBlur(\"fullName\")}");
    expect(formSrc).toContain("onBlur={handlePhoneBlur}");
    expect(formSrc).toContain("onBlur={() => validateFieldOnBlur(\"email\")}");
    expect(formSrc).toContain("scrollToErrorField");
    expect(formSrc).toContain('data-testid="submit-lock-reason"');

    // U1.2: Always-visible avatar section outside <details>, large drag-drop (>=160px) & preview (>=120px)
    const avatarIdx = formSrc.indexOf('data-testid="avatar-upload-section"');
    const detailsIdx = formSrc.indexOf("<details");
    expect(avatarIdx).toBeGreaterThan(-1);
    expect(detailsIdx === -1 || avatarIdx < detailsIdx).toBe(true);
    expect(formSrc).toContain("Ảnh đại diện của bạn");
    expect(formSrc).toContain("Tải ảnh đại diện lên — kéo thả ảnh vào đây hoặc bấm để chọn");
    expect(formSrc).toContain("min-h-[168px]");
    expect(formSrc).toContain("min-w-[128px] min-h-[128px]");
    expect(formSrc).toContain("Đổi ảnh");
    expect(formSrc).toContain("Xoá ảnh");
    expect(formSrc).not.toContain("ảnh đại diện…");

    // U1.3: Phone blur calls validateOnly & Wizard Step 2 exposes allowDuplicatePhone toggle
    expect(formSrc).toContain("validateOnly: true");
    expect(formSrc).toContain('data-testid="phone-duplicate-warning"');
    expect(step2Src).toContain("Cho phép 1 SĐT đăng ký nhiều lần");
    expect(step2Src).toContain('data-testid="wizard-step2-allow-duplicate-phone"');

    // U1.4: Minimal success screen: Card -> 2 >=48px buttons -> Email status + /t/[ticketCode]
    const successStart = formSrc.indexOf('data-testid="registration-success-screen"');
    const imgIdx = formSrc.indexOf('alt="Thiệp mời tham dự"', successStart);
    const downloadIdx = formSrc.indexOf("Tải thiệp về", successStart);
    const sendEmailIdx = formSrc.indexOf("Gửi qua Email", successStart);
    const linkIdx = formSrc.indexOf("{resultState.ticketUrl}", successStart);
    expect(imgIdx).toBeGreaterThan(successStart);
    expect(downloadIdx).toBeGreaterThan(imgIdx);
    expect(sendEmailIdx).toBeGreaterThan(downloadIdx);
    expect(linkIdx).toBeGreaterThan(sendEmailIdx);
    expect(formSrc).toContain("min-h-[48px]");
    expect(formSrc).toContain("Đã gửi thiệp tới email");
  });
});
