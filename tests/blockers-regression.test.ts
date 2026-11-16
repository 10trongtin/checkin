import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { eq } from "drizzle-orm";
import {
  formatVietnamTime,
  formatVietnamLongDate,
  formatVietnamTicketDateTime,
  formatVietnamCompactDateTime,
  formatVietnamCardDateTime,
  formatVietnamTimestamp,
} from "@/lib/format/datetime";
import { EVENT_PRESETS } from "@/lib/presets";
import { getPublicEventData } from "@/lib/registration/service";
import { createAdminEvent, updateAdminEvent, cloneAdminEvent } from "@/lib/admin/events";

describe("Blocker ★ Regression Checks", () => {
  let tenantId: string;
  let adminUserId: string;
  const createdEventIds: string[] = [];

  beforeAll(async () => {
    const [t] = await db
      .insert(schema.tenants)
      .values({
        name: "Tenant Blocker Regression",
        slug: `tenant-blk-${Date.now()}`,
        status: "ACTIVE",
        plan: "INTERNAL",
      })
      .returning();
    tenantId = t.id;

    const [u] = await db
      .insert(schema.users)
      .values({
        name: "Admin Blocker",
        email: `admin-blk-${Date.now()}@picity.vn`,
        role: "ADMIN",
        tenantId,
        isActive: true,
      })
      .returning();
    adminUserId = u.id;
  });

  afterAll(async () => {
    for (const evId of createdEventIds) {
      await db.delete(schema.auditLogs).where(eq(schema.auditLogs.entityId, evId));
      await db.delete(schema.agencies).where(eq(schema.agencies.eventId, evId));
      await db.delete(schema.attendeeTypes).where(eq(schema.attendeeTypes.eventId, evId));
      await db.delete(schema.events).where(eq(schema.events.id, evId));
    }
    if (tenantId) {
      await db.delete(schema.auditLogs).where(eq(schema.auditLogs.tenantId, tenantId));
      await db.delete(schema.users).where(eq(schema.users.tenantId, tenantId));
      await db.delete(schema.tenants).where(eq(schema.tenants.id, tenantId));
    }
  });

  it("formats UTC datetimes deterministically in Asia/Ho_Chi_Minh across Landing, Ticket, PNG, and Admin", () => {
    // 2026-12-11T17:26:00.000Z === 2026-12-12 00:26 (Thứ Bảy) Asia/Ho_Chi_Minh (UTC+7)
    const utcIso = "2026-12-11T17:26:00.000Z";

    expect(formatVietnamTime(utcIso)).toBe("00:26");
    expect(formatVietnamLongDate(utcIso)).toBe("Thứ Bảy, 12 tháng 12, 2026");
    expect(formatVietnamTicketDateTime(utcIso)).toBe("00:26 • Thứ Bảy, 12/12/2026");
    expect(formatVietnamCompactDateTime(utcIso)).toBe("00:26 • 12/12/2026");
    expect(formatVietnamCardDateTime(utcIso)).toBe("00:26 — Ngày 12/12/2026");
    expect(formatVietnamTimestamp(utcIso)).toBe("00:26:00 12/12/2026");
  });

  it("includes all 3 §25.9 consent purposes in every event preset", () => {
    for (const preset of Object.values(EVENT_PRESETS)) {
      const keys = preset.consentConfig.purposes.map((p) => p.purposeKey);
      expect(keys).toEqual(["EVENT_PROCESSING", "LCD_DISPLAY", "MARKETING"]);
      expect(preset.consentConfig.purposes.find((p) => p.purposeKey === "EVENT_PROCESSING")?.required).toBe(true);
    }
  });

  it("supplements missing §25.9 consent purposes for existing events in getPublicEventData", async () => {
    const slug = `legacy-consent-${Date.now()}`;
    const [legacyEv] = await db
      .insert(schema.events)
      .values({
        tenantId,
        createdBy: adminUserId,
        name: "Sự kiện thiếu consent",
        slug,
        startsAt: "2026-12-20T02:00:00.000Z",
        endsAt: "2026-12-20T06:00:00.000Z",
        registrationDeadline: "2026-12-19T12:00:00.000Z",
        location: "White Palace",
        ticketPrefix: "LGC",
        status: "OPEN",
        consentConfig: {
          textVersion: "DRAFT-0.0",
          purposes: [
            {
              purposeKey: "EVENT_PROCESSING",
              label: "Đồng ý xử lý dữ liệu (bắt buộc)",
              required: true,
            },
          ],
        },
      })
      .returning();
    createdEventIds.push(legacyEv.id);

    const pub = await getPublicEventData(slug);
    expect(pub).not.toBeNull();
    expect(pub!.consentPurposes.map((c) => c.key)).toEqual([
      "EVENT_PROCESSING",
      "LCD_DISPLAY",
      "MARKETING",
    ]);
  });

  it("generates and preserves lcdConfig.tokenHash (without plaintext token) on create, update, and clone", async () => {
    const ev = await createAdminEvent(tenantId, adminUserId, {
      name: "Sự kiện LCD Token",
      slug: `lcd-tok-${Date.now()}`,
      startsAt: "2026-12-21T02:00:00.000Z",
      endsAt: "2026-12-21T06:00:00.000Z",
      location: "TP.HCM",
      presetKey: "SU_KIEN_MO",
    });
    createdEventIds.push(ev.id);

    const hash1 = (ev.lcdConfig as any)?.tokenHash;
    expect((ev.lcdConfig as any)?.token).toBeUndefined();
    expect(typeof hash1).toBe("string");
    expect(hash1.length).toBe(64);

    // Wizard Step 4 partial update omitting tokenHash must NOT overwrite existing tokenHash
    const updated = await updateAdminEvent(tenantId, adminUserId, ev.id, {
      lcdConfig: {
        welcomeDurationSeconds: 15,
        standbyMessage: "Chào mừng mới",
      },
    });
    expect((updated.lcdConfig as any)?.token).toBeUndefined();
    expect((updated.lcdConfig as any)?.tokenHash).toBe(hash1);
    expect((updated.lcdConfig as any)?.welcomeDurationSeconds).toBe(15);

    // Cloning must issue a distinct tokenHash
    const cloned = await cloneAdminEvent(tenantId, adminUserId, ev.id, {
      name: "Bản sao LCD Token",
      slug: `lcd-tok-clone-${Date.now()}`,
      startsAt: "2026-12-25T02:00:00.000Z",
      endsAt: "2026-12-25T06:00:00.000Z",
      registrationDeadline: "2026-12-24T12:00:00.000Z",
    });
    createdEventIds.push(cloned.id);

    const hash2 = (cloned.lcdConfig as any)?.tokenHash;
    expect((cloned.lcdConfig as any)?.token).toBeUndefined();
    expect(typeof hash2).toBe("string");
    expect(hash2.length).toBe(64);
    expect(hash2).not.toBe(hash1);
  });
});
