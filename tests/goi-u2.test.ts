import { describe, it, expect, beforeAll, afterAll } from "vitest";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { eq, inArray, asc } from "drizzle-orm";
import jsQR from "jsqr";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import {
  SYSTEM_INVITATION_TEMPLATES,
  getSystemTemplateByKey,
} from "@/lib/templates";
import { renderInvitationCard } from "@/lib/ticket/render";
import { renderRegistrationInvitationCard } from "@/lib/ticket/render-service";
import { parseQrPayload } from "@/lib/ticket/qr";
import { signTicket } from "@/lib/ticket/crypto";
import {
  buildDefaultMapUrl,
  composeInvitationEmail,
} from "@/lib/email/composer";
import * as emailService from "@/lib/email/service";
import { clearMockInbox, getMockInbox } from "@/lib/email/providers/mock";
import { testSendEmail, updateTenantEmailSettings } from "@/lib/admin/email-settings";
import { GET as getInvitationTemplatesApi } from "@/app/api/admin/invitation-templates/route";
import { PATCH as adminEventPatch } from "@/app/api/admin/events/[id]/route";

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

/**
 * Pure Node PNG -> RGBA decoder for verifying real PNG dimensions and scanning QR via jsQR.
 */
function decodePngToRgba(pngBuffer: Buffer): {
  width: number;
  height: number;
  rgba: Uint8ClampedArray;
} {
  const magic = pngBuffer.subarray(0, 8).toString("hex");
  if (magic !== "89504e470d0a1a0a") {
    throw new Error(`Invalid PNG signature: ${magic}`);
  }

  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idatChunks: Buffer[] = [];

  while (offset + 8 <= pngBuffer.length) {
    const length = pngBuffer.readUInt32BE(offset);
    const type = pngBuffer.subarray(offset + 4, offset + 8).toString("ascii");
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    const chunkData = pngBuffer.subarray(dataStart, dataEnd);

    if (type === "IHDR") {
      width = chunkData.readUInt32BE(0);
      height = chunkData.readUInt32BE(4);
      bitDepth = chunkData[8];
      colorType = chunkData[9];
    } else if (type === "IDAT") {
      idatChunks.push(chunkData);
    } else if (type === "IEND") {
      break;
    }

    offset = dataEnd + 4; // skip CRC
  }

  if (bitDepth !== 8 || (colorType !== 6 && colorType !== 2)) {
    throw new Error(`Unsupported PNG format: bitDepth=${bitDepth}, colorType=${colorType}`);
  }

  const bpp = colorType === 6 ? 4 : 3;
  const stride = width * bpp;
  const raw = zlib.inflateSync(Buffer.concat(idatChunks));
  const unfiltered = Buffer.alloc(height * stride);

  const paethPredictor = (a: number, b: number, c: number) => {
    const p = a + b - c;
    const pa = Math.abs(p - a);
    const pb = Math.abs(p - b);
    const pc = Math.abs(p - c);
    if (pa <= pb && pa <= pc) return a;
    if (pb <= pc) return b;
    return c;
  };

  for (let y = 0; y < height; y++) {
    const filterType = raw[y * (stride + 1)];
    const scanlineStart = y * (stride + 1) + 1;
    const rowStart = y * stride;

    for (let x = 0; x < stride; x++) {
      const rawByte = raw[scanlineStart + x];
      const left = x >= bpp ? unfiltered[rowStart + x - bpp] : 0;
      const up = y > 0 ? unfiltered[rowStart - stride + x] : 0;
      const upLeft = y > 0 && x >= bpp ? unfiltered[rowStart - stride + x - bpp] : 0;

      let val = rawByte;
      if (filterType === 1) {
        val = (rawByte + left) & 0xff;
      } else if (filterType === 2) {
        val = (rawByte + up) & 0xff;
      } else if (filterType === 3) {
        val = (rawByte + ((left + up) >> 1)) & 0xff;
      } else if (filterType === 4) {
        val = (rawByte + paethPredictor(left, up, upLeft)) & 0xff;
      }
      unfiltered[rowStart + x] = val;
    }
  }

  if (bpp === 4) {
    return { width, height, rgba: new Uint8ClampedArray(unfiltered) };
  }

  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let i = 0, j = 0; i < width * height; i++, j += 3) {
    rgba[i * 4] = unfiltered[j];
    rgba[i * 4 + 1] = unfiltered[j + 1];
    rgba[i * 4 + 2] = unfiltered[j + 2];
    rgba[i * 4 + 3] = 255;
  }
  return { width, height, rgba };
}

describe("GÓI U2 — Thiệp mời luxury 9 mẫu + Email chi tiết trực quan", () => {
  const suffix = Date.now();
  const tenantId = randomUUID();
  const adminUserId = randomUUID();
  const eventId = randomUUID();
  const agencyId = randomUUID();
  const attendeeTypeId = randomUUID();
  const registrationId = randomUUID();
  const ticketCode = `U2T-${String(suffix).slice(-6)}`;
  const eventSlug = `u2-event-${suffix}`;

  const PREMIUM_KEYS = [
    "vang-kim",
    "xanh-reu",
    "trang-toi-gian",
    "gradient-hoang-hon",
    "hong-pastel",
  ] as const;

  beforeAll(async () => {
    const startsAt = new Date(Date.now() + 7 * 86400000).toISOString();
    const endsAt = new Date(Date.now() + 7 * 86400000 + 3 * 3600000).toISOString();

    await db.insert(schema.tenants).values({
      id: tenantId,
      name: `U2 Tenant ${suffix}`,
      slug: `u2-tenant-${suffix}`,
      plan: "PREMIUM",
      status: "ACTIVE",
      contactPhone: "0909123456",
    });

    await db.insert(schema.users).values({
      id: adminUserId,
      tenantId,
      name: "Admin U2",
      email: `admin-u2-${suffix}@example.com`,
      role: "ADMIN",
      isActive: true,
    });

    await db.insert(schema.events).values({
      id: eventId,
      tenantId,
      name: `Lễ Mở Bán Picity Luxury ${suffix}`,
      slug: eventSlug,
      startsAt,
      endsAt,
      location: "Trung tâm Hội nghị White Palace, 194 Hoàng Văn Thụ, Phú Nhuận",
      registrationDeadline: startsAt,
      ticketPrefix: "U2T",
      status: "OPEN",
      createdBy: adminUserId,
      registrationMode: "OPEN",
      slotsEnabled: false,
      companionsEnabled: false,
      allowDuplicatePhone: false,
      landingConfig: {
        footerContact: "1900 6868 (Hotline BTC)",
        mapEmbedUrl: "https://www.google.com/maps/embed?pb=!1m18!mock",
      },
    });

    await db.insert(schema.agencies).values({
      id: agencyId,
      tenantId,
      eventId,
      name: "Sàn Bất Động Sản Luxury",
      sortOrder: 0,
      isActive: true,
    });

    await db.insert(schema.attendeeTypes).values({
      id: attendeeTypeId,
      tenantId,
      eventId,
      code: "KHACH",
      name: "Khách",
      colorHex: "#0A2969",
      publicSelectable: true,
      sortOrder: 0,
      isActive: true,
    });

    const sig = signTicket(ticketCode, eventId);
    await db.insert(schema.registrations).values({
      id: registrationId,
      tenantId,
      eventId,
      agencyId,
      attendeeTypeId,
      fullName: "Nguyễn Thị Hoàng Mai",
      phone: "0908777666",
      email: `guest-u2-${suffix}@example.com`,
      ticketCode,
      ticketSignature: sig,
      status: "REGISTERED",
      registrationSource: "PUBLIC",
    });

    // Save short admin greeting to prove U2.2 preserves the structured event table & inline preview
    await updateTenantEmailSettings(tenantId, adminUserId, {
      fromName: "BTC Luxury Homes",
      replyTo: "btc@example.com",
      invitationSubject: "Thiệp mời: {{eventName}} — Mã vé {{ticketCode}}",
      invitationBodyHtml:
        "<p>Kính mời Quý khách tham dự chương trình đặc biệt cùng {{eventName}}.</p>",
    });
  });

  afterAll(async () => {
    await db.delete(schema.jobs).where(eq(schema.jobs.tenantId, tenantId));
    await db.delete(schema.emailLogs).where(eq(schema.emailLogs.tenantId, tenantId));
    await db.delete(schema.emailSettings).where(eq(schema.emailSettings.tenantId, tenantId));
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

  it("U2.1: seeds 9 system templates (4 default + 5 premium), keeps navy-sang-trong as default, and includes idempotent migration 0015", async () => {
    expect(SYSTEM_INVITATION_TEMPLATES).toHaveLength(9);
    expect(SYSTEM_INVITATION_TEMPLATES[0].key).toBe("navy-sang-trong");

    const dbSystemTemplates = await db
      .select()
      .from(schema.invitationTemplates)
      .where(eq(schema.invitationTemplates.isSystem, true))
      .orderBy(asc(schema.invitationTemplates.sortOrder));

    const keysInDb = dbSystemTemplates.map((t) => t.key);
    expect(keysInDb).toContain("navy-sang-trong");
    expect(keysInDb).toContain("hien-dai-cyan");
    expect(keysInDb).toContain("toi-gian");
    expect(keysInDb).toContain("le-hoi");
    for (const k of PREMIUM_KEYS) {
      expect(keysInDb).toContain(k);
      const def = getSystemTemplateByKey(k);
      expect(def).toBeDefined();
      expect(def!.layout.guestBlock.showPhone).toBe(false);
      expect(def!.layout.guestBlock.showEmail).toBe(false);
      expect(def!.layout.dimensions).toEqual({ width: 1080, height: 1350 });
    }

    // Default when event has not chosen a template = navy-sang-trong (sortOrder = 1)
    expect(dbSystemTemplates[0].key).toBe("navy-sang-trong");

    // API #24 returns all active system templates including the 5 new premium styles
    const apiRes = await getInvitationTemplatesApi(
      makeReq("http://localhost:3000/api/admin/invitation-templates", {
        headers: {
          "x-user-id": adminUserId,
          "x-tenant-id": tenantId,
        },
      })
    );
    expect(apiRes.status).toBe(200);
    const apiJson = await apiRes.json();
    const apiKeys = (apiJson.templates as Array<{ key: string }>).map((t) => t.key);
    expect(apiKeys.length).toBeGreaterThanOrEqual(9);
    for (const k of PREMIUM_KEYS) {
      expect(apiKeys).toContain(k);
    }

    // Migration 0015 exists and uses idempotent ON CONFLICT (key) DO NOTHING
    const migPath = path.join(
      process.cwd(),
      "supabase",
      "migrations",
      "0015_seed_premium_invitation_templates.sql"
    );
    const migSql = fs.readFileSync(migPath, "utf8");
    expect(migSql).toContain("INSERT INTO public.invitation_templates");
    expect(migSql).toContain("ON CONFLICT (key) DO NOTHING");
    for (const k of PREMIUM_KEYS) {
      expect(migSql).toContain(`'${k}'`);
    }
  });

  it("U2.1: renders distinct 1080x1350 PNG cards with scannable QR for each of the 5 new premium templates and blocks direct change after OPEN", async () => {
    const sig = signTicket(ticketCode, eventId);
    const pngBuffers = new Map<string, Buffer>();

    for (const key of PREMIUM_KEYS) {
      const buf = await renderInvitationCard({
        ticketCode,
        signature: sig,
        eventName: "Lễ Mở Bán Picity Skyview",
        startsAt: new Date(Date.now() + 7 * 86400000),
        location: "White Palace Phú Nhuận",
        fullName: "Trần Nguyễn Minh Khang",
        attendeeTypeName: "VIP",
        agencyName: "Sàn Bất Động Sản Luxury",
        timeSlotLabel: "Ca sáng (09:00 - 11:00)",
        templateKey: key,
        domain: "https://checkin.picity.vn",
      });

      const decoded = decodePngToRgba(buf);
      expect(decoded.width).toBe(1080);
      expect(decoded.height).toBe(1350);

      // Verify QR code rendered inside the card PNG is scannable by jsQR
      const qrScan = jsQR(decoded.rgba, decoded.width, decoded.height, {
        inversionAttempts: "attemptBoth",
      });
      expect(qrScan).not.toBeNull();
      const parsed = parseQrPayload(qrScan!.data);
      expect(parsed.isValidStructure).toBe(true);
      expect(parsed.ticketCode).toBe(ticketCode);
      expect(parsed.signature).toBe(sig);

      pngBuffers.set(key, buf);
    }

    // Ensure all 5 premium templates produce distinct PNG renders (not identical fallback)
    const uniqueHashes = new Set(
      Array.from(pngBuffers.values()).map((b) => b.toString("base64").slice(0, 1200))
    );
    const fullUnique = new Set(Array.from(pngBuffers.values()).map((b) => b.length));
    expect(uniqueHashes.size === 5 || fullUnique.size >= 4).toBe(true);
    expect(pngBuffers.get("vang-kim")!.equals(pngBuffers.get("xanh-reu")!)).toBe(false);
    expect(pngBuffers.get("trang-toi-gian")!.equals(pngBuffers.get("hong-pastel")!)).toBe(false);
    expect(
      pngBuffers.get("gradient-hoang-hon")!.equals(pngBuffers.get("vang-kim")!)
    ).toBe(false);

    // Selecting a premium template via DB event renders with that exact key
    const [vangKimRow] = await db
      .select({ id: schema.invitationTemplates.id })
      .from(schema.invitationTemplates)
      .where(eq(schema.invitationTemplates.key, "vang-kim"))
      .limit(1);
    expect(vangKimRow).toBeDefined();

    const [reg] = await db
      .select()
      .from(schema.registrations)
      .where(eq(schema.registrations.id, registrationId))
      .limit(1);
    const [ev] = await db
      .select()
      .from(schema.events)
      .where(eq(schema.events.id, eventId))
      .limit(1);

    const renderedViaService = await renderRegistrationInvitationCard({
      registration: reg,
      event: { ...ev, invitationConfig: { templateId: vangKimRow.id } },
      upload: false,
    });
    expect(renderedViaService.templateKey).toBe("vang-kim");

    // Lock rule after OPEN with active registration still enforces 422 TEMPLATE_LOCKED (§19.2)
    const lockRes = await adminEventPatch(
      makeReq(`http://localhost:3000/api/admin/events/${eventId}`, {
        method: "PATCH",
        headers: {
          "x-user-id": adminUserId,
          "x-tenant-id": tenantId,
        },
        body: {
          invitationConfig: { templateId: vangKimRow.id },
        },
      }),
      { params: Promise.resolve({ id: eventId }) }
    );
    expect(lockRes.status).toBe(422);
    const lockJson = await lockRes.json();
    expect(lockJson.error?.code).toBe("TEMPLATE_LOCKED");
  });

  it("U2.2: INVITATION email has structured event details and one attached PNG without inline duplication", async () => {
    const dummyPng = Buffer.from("89504e470d0a1a0a", "hex");

    // 1. Direct composeInvitationEmail with short admin customBodyHtml retains structured table + CTA
    const composed = composeInvitationEmail(
      {
        fullName: "Nguyễn Thị Hoàng Mai",
        eventName: "Lễ Mở Bán Picity",
        eventDateTime: "09:00, 25/11/2026",
        eventLocation: "White Palace, 194 Hoàng Văn Thụ, Phú Nhuận",
        hotline: "1900 6868",
        ticketCode,
        ticketUrl: `https://checkin.picity.vn/t/${ticketCode}`,
        agencyName: "Sàn Bất Động Sản Luxury",
        timeSlotLabel: "Ca sáng 1",
        plannedGuestCount: 1,
      },
      dummyPng,
      undefined,
      "<p>Rất hân hạnh được đón tiếp Quý khách!</p>"
    );

    expect(composed.html).toContain("<table");
    expect(composed.html).toContain("Thông tin sự kiện");
    expect(composed.html).toContain("Lễ Mở Bán Picity");
    expect(composed.html).toContain("09:00, 25/11/2026");
    expect(composed.html).toContain("White Palace, 194 Hoàng Văn Thụ, Phú Nhuận");
    expect(composed.html).toContain("https://www.google.com/maps/search/?api=1&amp;query=");
    expect(composed.html).toContain("Xem bản đồ");
    expect(composed.html).toContain("1900 6868");
    expect(composed.html).toContain(ticketCode);
    expect(composed.html).toContain("mã QR");
    expect(composed.html).not.toContain("Xem thiệp mời");
    expect(composed.html).toContain("Rất hân hạnh được đón tiếp Quý khách!");
    expect(composed.html).not.toContain("cid:invitation-preview");

    // The card is attached once as a PNG file.
    expect(composed.attachments).toHaveLength(1);
    expect(composed.attachments.find((a) => a.disposition === "attachment")?.filename).toBe(
      `Thiep-moi-${ticketCode}.png`
    );

    const legacyCustomBody = composeInvitationEmail(
      {
        fullName: "Nguyễn Thị Hoàng Mai",
        eventName: "Lễ Mở Bán Picity",
        eventDateTime: "09:00, 25/11/2026",
        eventLocation: "White Palace",
        ticketCode,
      },
      dummyPng,
      undefined,
      '<p>Lời nhắn cũ</p><img src="cid:invitation-preview" alt="Thiệp mời">'
    );
    expect(legacyCustomBody.html).not.toContain("cid:invitation-preview");
    expect(legacyCustomBody.attachments).toHaveLength(1);

    // 2. End-to-end sendRegistrationEmail picks up footerContact hotline and avoids raw /maps/embed URL as external map link
    expect(
      buildDefaultMapUrl("White Palace", "https://www.google.com/maps/embed?pb=!1m18!mock")
    ).toContain("https://www.google.com/maps/embed");

    clearMockInbox();
    const sendRes = await emailService.sendRegistrationEmail({
      registrationId,
      type: "INVITATION",
      customCardBuffer: dummyPng,
    });
    expect(sendRes.success).toBe(true);

    const sentInvitation = getMockInbox().at(-1);
    expect(sentInvitation).toBeDefined();
    expect(sentInvitation!.html).toContain("<table");
    expect(sentInvitation!.html).toContain("Thông tin sự kiện");
    expect(sentInvitation!.html).toContain("1900 6868 (Hotline BTC)");
    expect(sentInvitation!.html).not.toContain("/maps/embed");
    expect(sentInvitation!.html).toContain("https://www.google.com/maps/search/?api=1&amp;query=");
    expect(sentInvitation!.html).toContain(ticketCode);
    expect(sentInvitation!.html).not.toContain("cid:invitation-preview");
    expect(
      sentInvitation!.attachments?.some((a) => a.filename === `Thiep-moi-${ticketCode}.png`)
    ).toBe(true);
    expect(sentInvitation!.attachments).toHaveLength(1);

    // 3. Wizard Step 3 testSendEmail uses the same attachment-only card layout
    clearMockInbox();
    const testEmailRes = await testSendEmail(tenantId, "test-u2@example.com", null, {
      eventId,
      actorUserId: adminUserId,
      sentBy: "ADMIN",
    });
    expect(testEmailRes.success).toBe(true);

    const sentTestEmail = getMockInbox().at(-1);
    expect(sentTestEmail).toBeDefined();
    expect(sentTestEmail!.subject).toContain("[Kiểm tra]");
    expect(sentTestEmail!.html).toContain("<table");
    expect(sentTestEmail!.html).toContain("Thông tin sự kiện");
    expect(sentTestEmail!.html).toContain("1900 6868 (Hotline BTC)");
    expect(sentTestEmail!.html).toContain("U2T-TEST01");
    expect(sentTestEmail!.html).not.toContain("cid:invitation-preview");
    expect(
      sentTestEmail!.attachments?.some((a) => a.filename === "Thiep-moi-U2T-TEST01.png")
    ).toBe(true);
    expect(sentTestEmail!.attachments).toHaveLength(1);
  });
});
