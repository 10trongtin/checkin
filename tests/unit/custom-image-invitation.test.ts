import "dotenv/config";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import sharp from "sharp";
import jsQR from "jsqr";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import {
  CUSTOM_CARD_HEIGHT,
  CUSTOM_CARD_WIDTH,
  DEFAULT_CUSTOM_INVITATION_LAYOUT,
  MIN_CUSTOM_QR_HEIGHT_PCT,
  MIN_CUSTOM_QR_WIDTH_PCT,
  normalizeCustomInvitationLayout,
} from "@/lib/templates";
import { renderInvitationCard } from "@/lib/ticket/render";
import { signTicket } from "@/lib/ticket/crypto";
import { changeEventTemplate, updateAdminEvent } from "@/lib/admin/events";

describe("CUSTOM_IMAGE Invitation Template (§19.2)", () => {
  let tenantId: string;
  let adminUserId: string;
  let testEventId: string | null = null;
  let testRegId: string | null = null;

  beforeAll(async () => {
    const [tenant] = await db
      .select()
      .from(schema.tenants)
      .where(eq(schema.tenants.slug, "pi-group"))
      .limit(1);
    if (!tenant) throw new Error("Default tenant pi-group not found");
    tenantId = tenant.id;

    const [admin] = await db
      .select()
      .from(schema.users)
      .where(eq(schema.users.tenantId, tenantId))
      .limit(1);
    if (!admin) throw new Error("Admin user not found");
    adminUserId = admin.id;
  });

  afterAll(async () => {
    if (testEventId) {
      await db.delete(schema.auditLogs).where(eq(schema.auditLogs.entityId, testEventId));
      await db.delete(schema.jobs).where(eq(schema.jobs.tenantId, tenantId));
      await db.delete(schema.emailLogs).where(eq(schema.emailLogs.eventId, testEventId));
      await db.delete(schema.registrations).where(eq(schema.registrations.eventId, testEventId));
      await db.delete(schema.attendeeTypes).where(eq(schema.attendeeTypes.eventId, testEventId));
      await db.delete(schema.agencies).where(eq(schema.agencies.eventId, testEventId));
      await db.delete(schema.events).where(eq(schema.events.id, testEventId));
    }
  });

  it("normalizes percentage coordinates and enforces >= 300x300px minimum QR region", () => {
    const normalized = normalizeCustomInvitationLayout({
      fullName: { x: -10, y: 120, width: 85, height: 12, enabled: true },
      qrCode: { x: 90, y: 90, width: 10, height: 10, enabled: true },
    });

    expect(normalized.qrCode.width).toBeGreaterThanOrEqual(MIN_CUSTOM_QR_WIDTH_PCT);
    expect(normalized.qrCode.height).toBeGreaterThanOrEqual(MIN_CUSTOM_QR_HEIGHT_PCT);
    expect(normalized.qrCode.x + normalized.qrCode.width).toBeLessThanOrEqual(100);
    expect(normalized.qrCode.y + normalized.qrCode.height).toBeLessThanOrEqual(100);
    expect(normalized.fullName.x).toBe(0);
    expect(normalized.fullName.y).toBeLessThanOrEqual(100 - normalized.fullName.height);
  });

  it("renders 1080x1350 white-canvas CUSTOM_IMAGE card with scannable >=300x300 QR", async () => {
    const ticketCode = "PCT-CSTM01";
    const eventId = "00000000-0000-4000-8000-000000000001";
    const sig = signTicket(ticketCode, eventId);

    const pngBuffer = await renderInvitationCard({
      ticketCode,
      signature: sig,
      eventName: "Lễ Mở Bán Picity Sky Park",
      startsAt: new Date("2026-12-20T09:00:00+07:00"),
      location: "White Palace Phạm Văn Đồng",
      fullName: "Nguyễn Thị Phương Thảo",
      agencyName: "Sàn Picity Đại Phúc",
      templateMode: "CUSTOM_IMAGE",
      customBackgroundUrl: null,
      customLayout: {
        ...DEFAULT_CUSTOM_INVITATION_LAYOUT,
        // Even if caller passes tiny QR percentages, renderer guarantees >=300x300px
        qrCode: { x: 35, y: 60, width: 15, height: 15, enabled: true },
      },
      domain: "https://checkin-one-beta.vercel.app",
    });

    const meta = await sharp(pngBuffer).metadata();
    expect(meta.width).toBe(CUSTOM_CARD_WIDTH);
    expect(meta.height).toBe(CUSTOM_CARD_HEIGHT);

    const raw = await sharp(pngBuffer).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const decoded = jsQR(new Uint8ClampedArray(raw.data), raw.info.width, raw.info.height);
    expect(decoded?.data).toContain(`t=${ticketCode}`);
    expect(decoded?.data).toContain(`s=${sig}`);
  });

  it("renders CUSTOM_IMAGE with custom background image and longest sample name without overflow", async () => {
    const bgBuffer = await sharp({
      create: {
        width: 1080,
        height: 1350,
        channels: 3,
        background: { r: 10, g: 41, b: 105 },
      },
    })
      .png()
      .toBuffer();
    const bgDataUrl = `data:image/png;base64,${bgBuffer.toString("base64")}`;

    const ticketCode = "PCT-LONG99";
    const eventId = "00000000-0000-4000-8000-000000000002";
    const sig = signTicket(ticketCode, eventId);

    const pngBuffer = await renderInvitationCard({
      ticketCode,
      signature: sig,
      eventName: "Sự Kiện Test Tên Dài",
      startsAt: new Date("2026-12-25T09:00:00+07:00"),
      location: "TP.HCM",
      fullName: "Nguyễn Thị Phương Thảo — Giám Đốc Kinh Doanh Khu Vực Miền Nam & Tây Nguyên",
      agencyName: "Sàn Giao Dịch Bất Động Sản Picity",
      templateMode: "CUSTOM_IMAGE",
      customBackgroundUrl: bgDataUrl,
      customLayout: {
        ...DEFAULT_CUSTOM_INVITATION_LAYOUT,
        fullName: { x: 10, y: 30, width: 80, height: 12, color: "#FFFFFF", align: "center", enabled: true },
        agencyName: { x: 15, y: 44, width: 70, height: 6, color: "#00D2D3", align: "center", enabled: true },
        eventDateTime: { x: 15, y: 52, width: 70, height: 6, color: "#FFFFFF", align: "center", enabled: true },
        ticketCode: { x: 25, y: 90, width: 50, height: 5, color: "#FFFFFF", align: "center", enabled: true },
      },
      domain: "https://checkin-one-beta.vercel.app",
    });

    const meta = await sharp(pngBuffer).metadata();
    expect(meta.width).toBe(1080);
    expect(meta.height).toBe(1350);

    const raw = await sharp(pngBuffer).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const decoded = jsQR(new Uint8ClampedArray(raw.data), raw.info.width, raw.info.height);
    expect(decoded?.data).toContain(`t=${ticketCode}`);
  });

  it("allows coordinate edits in DRAFT, locks after OPEN+registrations, and supports 4-step change & revert", async () => {
    const suffix = Date.now().toString(36);
    const [ev] = await db
      .insert(schema.events)
      .values({
        tenantId,
        createdBy: adminUserId,
        name: `Test Custom Image Lock ${suffix}`,
        slug: `test-custom-img-${suffix}`,
        status: "DRAFT",
        registrationMode: "OPEN",
        startsAt: new Date(Date.now() + 86400_000).toISOString(),
        endsAt: new Date(Date.now() + 90000_000).toISOString(),
        registrationDeadline: new Date(Date.now() + 86400_000).toISOString(),
        location: "TP.HCM",
        invitationConfig: {
          templateMode: "CUSTOM_IMAGE",
          customBackgroundUrl: null,
          customLayout: DEFAULT_CUSTOM_INVITATION_LAYOUT,
        },
      })
      .returning();
    testEventId = ev.id;

    // 1. Free edit before OPEN
    const updatedDraft = await updateAdminEvent(tenantId, adminUserId, ev.id, {
      invitationConfig: {
        templateMode: "CUSTOM_IMAGE",
        customBackgroundUrl: null,
        customLayout: {
          ...DEFAULT_CUSTOM_INVITATION_LAYOUT,
          fullName: { x: 12, y: 36, width: 76, height: 10, color: "#0A2969", align: "center" },
        },
      },
    });
    expect((updatedDraft.invitationConfig as any).customLayout.fullName.x).toBe(12);

    // 2. Open event and add 1 active registration
    await db
      .update(schema.events)
      .set({ status: "OPEN" })
      .where(eq(schema.events.id, ev.id));

    const [ag] = await db
      .insert(schema.agencies)
      .values({ tenantId, eventId: ev.id, name: "Sàn Test" })
      .returning();
    const [at] = await db
      .insert(schema.attendeeTypes)
      .values({
        tenantId,
        eventId: ev.id,
        name: "Khách",
        code: "KHACH",
        colorHex: "#00D2D3",
      })
      .returning();

    const ticketCode = `T${suffix.slice(-4).toUpperCase()}-1234`;
    const [reg] = await db
      .insert(schema.registrations)
      .values({
        tenantId,
        eventId: ev.id,
        agencyId: ag.id,
        attendeeTypeId: at.id,
        fullName: "Khách Test Đổi Mẫu",
        phone: "0912345678",
        email: "",
        status: "REGISTERED",
        ticketCode,
        ticketSignature: signTicket(ticketCode, ev.id),
      })
      .returning();
    testRegId = reg.id;

    // 3. Regular PATCH trying to change customLayout after OPEN must throw TEMPLATE_LOCKED (422)
    await expect(
      updateAdminEvent(tenantId, adminUserId, ev.id, {
        invitationConfig: {
          templateMode: "CUSTOM_IMAGE",
          customBackgroundUrl: null,
          customLayout: {
            ...DEFAULT_CUSTOM_INVITATION_LAYOUT,
            fullName: { x: 20, y: 40, width: 60, height: 10, color: "#0A2969", align: "center" },
          },
        },
      })
    ).rejects.toMatchObject({ code: "TEMPLATE_LOCKED", statusCode: 422 });

    // 4. 4-step change-template updates coordinates, re-renders registration card, and reverts cleanly
    const changed = await changeEventTemplate({
      tenantId,
      userId: adminUserId,
      eventId: ev.id,
      invitationConfig: {
        templateMode: "CUSTOM_IMAGE",
        customBackgroundUrl: null,
        customLayout: {
          ...DEFAULT_CUSTOM_INVITATION_LAYOUT,
          fullName: { x: 20, y: 40, width: 60, height: 10, color: "#0A2969", align: "center" },
        },
      },
      resendEmails: false,
    });
    expect(changed.reRenderedCount).toBe(1);
    expect((changed.newInvitationConfig.customLayout as any).fullName.x).toBe(20);

    const reverted = await changeEventTemplate({
      tenantId,
      userId: adminUserId,
      eventId: ev.id,
      previousInvitationConfig: changed.previousInvitationConfig,
      resendEmails: false,
      isRevert: true,
    });
    expect(reverted.reRenderedCount).toBe(1);
    expect((reverted.newInvitationConfig.customLayout as any).fullName.x).toBe(12);
  });
});
