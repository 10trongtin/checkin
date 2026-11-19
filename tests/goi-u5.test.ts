import { describe, it, expect, beforeAll, afterAll } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import {
  EVENT_PRESETS,
  DEFAULT_CONSENT_CHECKBOX_LABEL,
  DEFAULT_CONSENT_TEXT_VERSION,
} from "@/lib/presets";
import {
  getPublicEventData,
  registerAttendee,
  validatePublicRegistrationFields,
} from "@/lib/registration/service";
import { POST as postPublicRegisterApi } from "@/app/api/public/events/[slug]/register/route";
import { verifyAndCheckIn, walkInRegisterAndCheckIn } from "@/lib/checkin/service";
import { getLcdState, getLatestLcdWelcomeSnapshot } from "@/lib/lcd/service";
import { createAdminEvent, updateAdminEvent } from "@/lib/admin/events";
import {
  listEventRegistrations,
  withdrawRegistrationConsent,
} from "@/lib/admin/registrations";
import { runEventDryRun } from "@/lib/admin/dryrun";

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(process.cwd(), relPath), "utf8");
}

describe("GÓI U5 — Gộp 1 ô đồng ý PRIVACY_POLICY & Trang Chính sách quyền riêng tư (§25.9, §25.11)", () => {
  const suffix = Date.now();
  const tenantId = randomUUID();
  const adminUserId = randomUUID();
  const receptionistUserId = randomUUID();
  let eventId = "";
  const eventSlug = `goi-u5-${suffix}`;
  let agencyId = "";
  let attendeeTypeId = "";

  beforeAll(async () => {
    await db.insert(schema.tenants).values({
      id: tenantId,
      name: `Tenant U5 ${suffix}`,
      slug: `tenant-u5-${suffix}`,
      status: "ACTIVE",
      plan: "PREMIUM",
      contactName: "Admin U5",
      contactPhone: "0901234567",
      contactEmail: `u5-${suffix}@example.com`,
    });

    await db.insert(schema.users).values([
      {
        id: adminUserId,
        tenantId,
        name: "Admin U5",
        email: `admin-u5-${suffix}@example.com`,
        role: "ADMIN",
        isActive: true,
        inviteState: "ACCEPTED",
      },
      {
        id: receptionistUserId,
        tenantId,
        name: "Lễ tân U5",
        email: `recep-u5-${suffix}@example.com`,
        role: "RECEPTIONIST",
        isActive: true,
        inviteState: "ACCEPTED",
      },
    ]);

    const created = await createAdminEvent(tenantId, adminUserId, {
      name: "Sự kiện Kiểm thử GÓI U5",
      slug: eventSlug,
      presetKey: "SU_KIEN_MO",
      status: "OPEN",
      startsAt: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
      endsAt: new Date(Date.now() + 28 * 3600 * 1000).toISOString(),
      registrationDeadline: new Date(Date.now() + 20 * 3600 * 1000).toISOString(),
      location: "White Palace, TP.HCM",
      capacity: 100,
      ticketPrefix: "U5T",
    });
    eventId = created.id;

    await db.insert(schema.eventAssignments).values({
      tenantId,
      eventId,
      userId: receptionistUserId,
      assignmentRole: "RECEPTIONIST",
    });

    const pub = await getPublicEventData(eventSlug);
    agencyId = pub!.agencies[0].id;
    attendeeTypeId = pub!.attendeeTypes[0].id;
  });

  afterAll(async () => {
    try {
      await db
        .delete(schema.registrationConsents)
        .where(eq(schema.registrationConsents.tenantId, tenantId));
      await db
        .delete(schema.emailLogs)
        .where(eq(schema.emailLogs.tenantId, tenantId));
      await db.delete(schema.jobs).where(eq(schema.jobs.tenantId, tenantId));
      await db
        .delete(schema.registrations)
        .where(eq(schema.registrations.tenantId, tenantId));
      await db
        .delete(schema.eventAssignments)
        .where(eq(schema.eventAssignments.tenantId, tenantId));
      await db
        .delete(schema.attendeeTypes)
        .where(eq(schema.attendeeTypes.tenantId, tenantId));
      await db.delete(schema.agencies).where(eq(schema.agencies.tenantId, tenantId));
      await db.delete(schema.events).where(eq(schema.events.tenantId, tenantId));
      await db.delete(schema.users).where(eq(schema.users.tenantId, tenantId));
      await db.delete(schema.auditLogs).where(eq(schema.auditLogs.tenantId, tenantId));
      await db.delete(schema.tenants).where(eq(schema.tenants.id, tenantId));
    } catch {
      // Ignore cleanup errors
    }
  });

  it("1. Form đăng ký (công khai, nhúng, tại quầy) & chân trang: chỉ còn 1 ô đồng ý PRIVACY_POLICY mở /privacy ở tab mới", () => {
    const regFormSrc = readRepoFile("components/registration-form.tsx");
    const landingSrc = readRepoFile("app/e/[eventSlug]/page.tsx");
    const walkInSrc = readRepoFile("app/checkin/[eventId]/page.tsx");

    expect(regFormSrc).toContain('data-testid="consent-checkbox-PRIVACY_POLICY"');
    expect(regFormSrc).not.toContain("consent-checkbox-EVENT_PROCESSING");
    expect(regFormSrc).not.toContain("consent-checkbox-LCD_DISPLAY");
    expect(regFormSrc).not.toContain("consent-checkbox-MARKETING");
    expect(regFormSrc).toContain("Tôi đã đọc và đồng ý với Chính sách quyền riêng tư");
    expect(regFormSrc).toContain('href="/privacy"');
    expect(regFormSrc).toContain('target="_blank"');
    expect(regFormSrc).toContain('data-testid="form-privacy-footer"');

    expect(landingSrc).toContain('data-testid="landing-privacy-footer-link"');
    expect(landingSrc).toContain('href="/privacy"');
    expect(landingSrc).toContain('target="_blank"');

    expect(walkInSrc).toContain('data-testid="walkin-consent-checkbox-PRIVACY_POLICY"');
    expect(walkInSrc).not.toContain("purposeKey: \"LCD_DISPLAY\"");
    expect(walkInSrc).not.toContain("purposeKey: \"MARKETING\"");
    expect(walkInSrc).toContain('purposeKey: "PRIVACY_POLICY"');
    expect(walkInSrc).toContain('href="/privacy"');
  });

  it("2. Trang /privacy đủ 9 mục theo Luật 91/2025 & NĐ 356/2025, không hiện chữ 'nháp' ra cho khách; seed/preset ghi rõ 'chờ pháp chế duyệt'", () => {
    const privacySrc = readRepoFile("app/privacy/page.tsx");
    const presetsSrc = readRepoFile("lib/presets.ts");
    const seedSrc = readRepoFile("scripts/seed.ts");

    for (let i = 1; i <= 9; i++) {
      expect(privacySrc).toContain(`${i}. `);
    }
    expect(privacySrc).toContain("Luật Bảo vệ dữ liệu cá nhân số 91/2025/QH15");
    expect(privacySrc).toContain("Nghị định số 356/2025/NĐ-CP");
    expect(privacySrc).toContain("Đơn vị kiểm soát dữ liệu cá nhân");
    expect(privacySrc).toContain("Đơn vị vận hành nền tảng");
    expect(privacySrc).toContain("Thời hạn lưu giữ và cách thức xoá dữ liệu");
    expect(privacySrc).toContain("Quyền của người tham dự và cách thức thực hiện");

    // Strip comment lines before checking visible JSX text
    const nonCommentPrivacy = privacySrc
      .split(/\r?\n/)
      .filter((line) => !line.trim().startsWith("//"))
      .join("\n");
    expect(nonCommentPrivacy.toLowerCase()).not.toContain("bản nháp");
    expect(nonCommentPrivacy.toLowerCase()).not.toContain("chờ pháp chế duyệt");

    expect(presetsSrc).toContain("chờ pháp chế duyệt");
    expect(seedSrc).toContain("chờ pháp chế duyệt");
  });

  it("3. API #1, API #2 & validateOnly: consents chỉ còn [{purposeKey: 'PRIVACY_POLICY', granted}], thiếu trả 422 CONSENT_REQUIRED", async () => {
    const pub = await getPublicEventData(eventSlug);
    expect(pub).not.toBeNull();
    expect(pub!.consentConfig).toEqual({
      textVersion: DEFAULT_CONSENT_TEXT_VERSION,
      checkboxLabel: DEFAULT_CONSENT_CHECKBOX_LABEL,
    });
    expect(pub!.consentPurposes).toHaveLength(1);
    expect(pub!.consentPurposes[0].key).toBe("PRIVACY_POLICY");

    // validateOnly checks consent when consents is passed
    const valMissingConsent = await validatePublicRegistrationFields(eventSlug, {
      phone: "0905556677",
      consents: [{ purposeKey: "PRIVACY_POLICY", granted: false }],
    });
    expect(valMissingConsent.valid).toBe(false);
    if (!valMissingConsent.valid) {
      expect(valMissingConsent.statusCode).toBe(422);
      expect(valMissingConsent.code).toBe("CONSENT_REQUIRED");
    }

    // HTTP POST validateOnly with granted=false -> 422 CONSENT_REQUIRED
    const httpValRes = await postPublicRegisterApi(
      new NextRequest(`http://localhost:3000/api/public/events/${eventSlug}/register`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          validateOnly: true,
          phone: "0905556677",
          consents: [{ purposeKey: "PRIVACY_POLICY", granted: false }],
        }),
      }),
      { params: Promise.resolve({ slug: eventSlug }) }
    );
    expect(httpValRes.status).toBe(422);
    expect((await httpValRes.json()).error.code).toBe("CONSENT_REQUIRED");

    // Submit with granted=false -> 422 CONSENT_REQUIRED
    const submitRejected = await registerAttendee(eventSlug, {
      fullName: "Khách Chưa Tick",
      phone: "0905556677",
      email: "chuatick@example.com",
      agencyId,
      attendeeTypeId,
      consents: [{ purposeKey: "PRIVACY_POLICY", granted: false }],
    });
    expect(submitRejected.success).toBe(false);
    if (!submitRejected.success) {
      expect(submitRejected.statusCode).toBe(422);
      expect(submitRejected.code).toBe("CONSENT_REQUIRED");
    }
  });

  it("4 & 5. DB migration 0016 + LCD & Lễ tân (API #6, #8): hiện ảnh khi đã tải ảnh lên, trả avatarUrl NULL khi chưa tải ảnh", async () => {
    const migSrc = readRepoFile("supabase/migrations/0016_unify_privacy_policy_consent.sql");
    expect(migSrc).toContain("PRIVACY_POLICY");
    expect(migSrc).toContain("checkboxLabel");
    expect(schema.consentPurposeKeyEnum.enumValues).toEqual(["PRIVACY_POLICY"]);

    // Guest A: uploaded avatar
    const regWithAvatar = await registerAttendee(eventSlug, {
      fullName: "Khách Có Ảnh",
      phone: "0905556601",
      email: "coanh@example.com",
      agencyId,
      attendeeTypeId,
      avatarUrl: "https://cdn.example.com/u5-avatar.jpg",
      consents: [{ purposeKey: "PRIVACY_POLICY", granted: true }],
      sourceIp: "203.0.113.10",
    });
    expect(regWithAvatar.success).toBe(true);
    if (!regWithAvatar.success || regWithAvatar.status !== "REGISTERED") {
      throw new Error("Expected REGISTERED");
    }

    const chkA = await verifyAndCheckIn({
      ticketCode: regWithAvatar.ticketCode,
      eventId,
      tenantId,
      checkedInBy: receptionistUserId,
    });
    expect(chkA.result).toBe("SUCCESS");
    expect(chkA.avatarUrl).toBe("https://cdn.example.com/u5-avatar.jpg");

    const lcdSnapA = await getLatestLcdWelcomeSnapshot(eventId, 10, null);
    expect(lcdSnapA?.registrationId).toBe(regWithAvatar.registrationId);
    expect(lcdSnapA?.avatarUrl).toBe("https://cdn.example.com/u5-avatar.jpg");

    // Guest B: no avatar uploaded -> avatarUrl is NULL (LCD renders initials)
    const regNoAvatar = await walkInRegisterAndCheckIn({
      eventId,
      fullName: "Khách Không Ảnh",
      phone: "0905556602",
      email: "khonganh@example.com",
      agencyId,
      attendeeTypeId,
      avatarUrl: null,
      checkInNow: true,
      checkedInBy: receptionistUserId,
      consents: [{ purposeKey: "PRIVACY_POLICY", granted: true }],
    });
    expect(regNoAvatar.success).toBe(true);
    expect(regNoAvatar.checkinResult?.avatarUrl).toBeNull();

    const [evRow] = await db
      .select()
      .from(schema.events)
      .where(eq(schema.events.id, eventId))
      .limit(1);
    const lcdState = await getLcdState(eventId, undefined, evRow);
    const recentNoAvatar = lcdState?.recentCheckins.find(
      (r) => r.id === regNoAvatar.registrationId
    );
    expect(recentNoAvatar).toBeTruthy();
    expect(recentNoAvatar?.avatarUrl).toBeNull();
  });

  it("6. Admin: chi tiết đăng ký 1 dòng đồng ý (PRIVACY_POLICY, textVersion, thời gian, IP), cấu hình 1 ô consentConfig, và dry-run tick 1 ô", async () => {
    // Update consentConfig via Step 2 API
    const updatedEv = await updateAdminEvent(tenantId, adminUserId, eventId, {
      consentConfig: {
        textVersion: "1.1",
        checkboxLabel: "Tôi đã đọc và đồng ý với Chính sách quyền riêng tư của sự kiện",
      },
    });
    expect((updatedEv.consentConfig as any).textVersion).toBe("1.1");
    expect((updatedEv.consentConfig as any).checkboxLabel).toBe(
      "Tôi đã đọc và đồng ý với Chính sách quyền riêng tư của sự kiện"
    );

    // Admin registration list/detail has single primaryConsent with PRIVACY_POLICY, textVersion, createdAt, ip
    const listRes = await listEventRegistrations({
      tenantId,
      eventId,
      viewerRole: "ADMIN",
      page: 1,
      pageSize: 20,
    });
    const guestA = listRes.items.find((i: any) => i.fullName === "Khách Có Ảnh");
    expect(guestA).toBeTruthy();
    expect(guestA?.primaryConsent?.purposeKey).toBe("PRIVACY_POLICY");
    expect(guestA?.primaryConsent?.textVersion).toBe(DEFAULT_CONSENT_TEXT_VERSION);
    expect(guestA?.primaryConsent?.createdAt).toBeTruthy();
    expect(guestA?.primaryConsent?.ip).toBe("203.0.113.10");
    expect(guestA?.consentHistory).toHaveLength(1);

    // Dry-run ticks 1 single PRIVACY_POLICY consent and passes registration check
    const dryRunRes = await runEventDryRun(tenantId, eventId, "admin-u5@example.com");
    expect(dryRunRes.checks.registration).toBe(true);

    // Withdraw PRIVACY_POLICY consent -> appends ADMIN_RECORD and deletes registration
    const withdrawRes = await withdrawRegistrationConsent({
      tenantId,
      actorUserId: adminUserId,
      registrationId: guestA!.id,
      reason: "Kiểm thử rút đồng ý U5",
    });
    expect(withdrawRes.deletedPersonalData).toBe(true);
    expect(withdrawRes.consent.purposeKey).toBe("PRIVACY_POLICY");
    expect(withdrawRes.consent.granted).toBe(false);
    expect(withdrawRes.consent.source).toBe("ADMIN_RECORD");

    for (const preset of Object.values(EVENT_PRESETS)) {
      expect(preset.consentConfig).toEqual({
        textVersion: DEFAULT_CONSENT_TEXT_VERSION,
        checkboxLabel: DEFAULT_CONSENT_CHECKBOX_LABEL,
      });
    }
  });
});
