import { describe, it, expect, beforeAll, afterAll } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { NextRequest } from "next/server";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import {
  GET as getAgenciesApi,
  POST as postAgencyApi,
  PATCH as patchAgencyApi,
  DELETE as deleteAgencyApi,
} from "@/app/api/admin/events/[id]/agencies/route";
import {
  GET as getLcdTokenApi,
  POST as postLcdTokenApi,
  DELETE as deleteLcdTokenApi,
} from "@/app/api/admin/events/[id]/lcd-token/route";
import { GET as getEventDetailApi } from "@/app/api/admin/events/[id]/route";
import { createAdminEvent } from "@/lib/admin/events";
import { validateLcdToken } from "@/lib/lcd/service";
import {
  registerAttendee,
  getPublicEventData,
} from "@/lib/registration/service";

function makeAdminReq(
  url: string,
  userId: string,
  tenantId: string,
  options: { method?: string; body?: any } = {}
): NextRequest {
  const headers: Record<string, string> = {
    "x-user-id": userId,
    "x-tenant-id": tenantId,
  };
  if (options.body !== undefined) {
    headers["content-type"] = "application/json";
  }
  return new NextRequest(url, {
    method: options.method || "GET",
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
}

describe("SPEC v3 GÓI 7 — API #37 Sàn, API #38 LCD Token Hash, Sức chứa theo người (§6.6/§25.5), §18.4 & §5", () => {
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  let tenantId = "";
  let adminUserId = "";
  let managerUserId = "";
  let eventId = "";
  let eventSlug = "";
  let firstAgencyId = "";
  let secondAgencyId = "";
  let publicTypeId = "";
  let slot1Id = "";
  let slot2Id = "";

  beforeAll(async () => {
    process.env.ALLOW_HEADER_AUTH_BYPASS_FOR_TESTS = "true";

    const [tenant] = await db
      .insert(schema.tenants)
      .values({
        name: `Goi7 Tenant ${suffix}`,
        slug: `goi7-t-${suffix}`,
        plan: "PREMIUM",
        contactName: "Contact Goi7",
        contactPhone: "0907778899",
        contactEmail: `g7-${suffix}@picity.vn`,
      })
      .returning();
    tenantId = tenant.id;

    const [admin] = await db
      .insert(schema.users)
      .values({
        tenantId,
        name: "Goi7 Admin",
        email: `admin-g7-${suffix}@picity.vn`,
        role: "ADMIN",
        isActive: true,
        inviteState: "ACCEPTED",
      })
      .returning();
    adminUserId = admin.id;

    const [manager] = await db
      .insert(schema.users)
      .values({
        tenantId,
        name: "Goi7 BTC",
        email: `btc-g7-${suffix}@picity.vn`,
        role: "EVENT_MANAGER",
        isActive: true,
        inviteState: "ACCEPTED",
      })
      .returning();
    managerUserId = manager.id;

    const startsAt = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
    const endsAt = new Date(Date.now() + 28 * 3600 * 1000).toISOString();

    const ev = await createAdminEvent(tenantId, adminUserId, {
      name: `Sự Kiện Gói 7 ${suffix}`,
      presetKey: "SU_KIEN_MO",
      startsAt,
      endsAt,
      registrationDeadline: startsAt,
      location: "Picity Hall",
      capacity: 4,
      slotsEnabled: true,
      companionsEnabled: true,
      status: "OPEN",
      agencies: ["Sàn Chính G7"],
    });
    eventId = ev.id;
    eventSlug = ev.slug;

    // Assign BTC to event
    await db.insert(schema.eventAssignments).values({
      tenantId,
      eventId,
      userId: managerUserId,
      assignmentRole: "EVENT_MANAGER",
    });

    const ags = await db
      .select()
      .from(schema.agencies)
      .where(eq(schema.agencies.eventId, eventId));
    firstAgencyId = ags[0].id;
    await db
      .update(schema.agencies)
      .set({ quota: 2 })
      .where(eq(schema.agencies.id, firstAgencyId));

    const [typeRow] = await db
      .select()
      .from(schema.attendeeTypes)
      .where(
        and(
          eq(schema.attendeeTypes.eventId, eventId),
          eq(schema.attendeeTypes.publicSelectable, true)
        )
      )
      .limit(1);
    publicTypeId = typeRow.id;

    // Create 2 active slots: slot1 (cap = 3), slot2 (cap = 10)
    const [s1] = await db
      .insert(schema.eventTimeSlots)
      .values({
        tenantId,
        eventId,
        label: "Ca Sáng (3 chỗ)",
        startsAt,
        endsAt,
        capacity: 3,
        sortOrder: 1,
        isActive: true,
      })
      .returning();
    slot1Id = s1.id;

    const [s2] = await db
      .insert(schema.eventTimeSlots)
      .values({
        tenantId,
        eventId,
        label: "Ca Chiều (10 chỗ)",
        startsAt,
        endsAt,
        capacity: 10,
        sortOrder: 2,
        isActive: true,
      })
      .returning();
    slot2Id = s2.id;
  });

  afterAll(async () => {
    if (tenantId) {
      await db.delete(schema.auditLogs).where(eq(schema.auditLogs.tenantId, tenantId));
      await db.delete(schema.emailLogs).where(eq(schema.emailLogs.tenantId, tenantId));
      await db.delete(schema.registrationConsents).where(eq(schema.registrationConsents.tenantId, tenantId));
      await db.delete(schema.jobs).where(eq(schema.jobs.tenantId, tenantId));
      await db.delete(schema.registrations).where(eq(schema.registrations.tenantId, tenantId));
      await db.delete(schema.eventTimeSlots).where(eq(schema.eventTimeSlots.tenantId, tenantId));
      await db.delete(schema.eventAssignments).where(eq(schema.eventAssignments.tenantId, tenantId));
      await db.delete(schema.agencies).where(eq(schema.agencies.tenantId, tenantId));
      await db.delete(schema.attendeeTypes).where(eq(schema.attendeeTypes.tenantId, tenantId));
      await db.delete(schema.events).where(eq(schema.events.tenantId, tenantId));
      await db.delete(schema.users).where(eq(schema.users.tenantId, tenantId));
      await db.delete(schema.tenants).where(eq(schema.tenants.id, tenantId));
    }
  });

  it("1. API #38 (lcd-token): stores SHA-256 hash only, returns plaintext 1 time, logs rotate audit, revokes on DELETE, and blocks BTC POST/DELETE", async () => {
    // Initially created event stores tokenHash, NOT plaintext token
    const [rawBefore] = await db
      .select({ lcdConfig: schema.events.lcdConfig })
      .from(schema.events)
      .where(eq(schema.events.id, eventId));
    expect((rawBefore.lcdConfig as any).token).toBeUndefined();
    expect(typeof (rawBefore.lcdConfig as any).tokenHash).toBe("string");

    // GET /api/admin/events/[id] strips tokenHash too
    const evDetailRes = await getEventDetailApi(
      makeAdminReq(`http://localhost:3000/api/admin/events/${eventId}`, adminUserId, tenantId),
      { params: Promise.resolve({ id: eventId }) }
    );
    expect(evDetailRes.status).toBe(200);
    const evDetailJson = await evDetailRes.json();
    expect(evDetailJson.event.lcdConfig.token).toBeUndefined();
    expect(evDetailJson.event.lcdConfig.tokenHash).toBeUndefined();
    expect(evDetailJson.event.lcdConfig.hasToken).toBe(true);

    // BTC (EVENT_MANAGER) can GET status (403 on POST/DELETE)
    const btcGetRes = await getLcdTokenApi(
      makeAdminReq(`http://localhost:3000/api/admin/events/${eventId}/lcd-token`, managerUserId, tenantId),
      { params: Promise.resolve({ id: eventId }) }
    );
    expect(btcGetRes.status).toBe(200);
    const btcGetJson = await btcGetRes.json();
    expect(btcGetJson.hasToken).toBe(true);

    const btcPostRes = await postLcdTokenApi(
      makeAdminReq(`http://localhost:3000/api/admin/events/${eventId}/lcd-token`, managerUserId, tenantId, {
        method: "POST",
        body: { rotate: true },
      }),
      { params: Promise.resolve({ id: eventId }) }
    );
    expect(btcPostRes.status).toBe(403);

    // ADMIN rotates token -> returns lcdToken + lcdUrl + expiresAt
    const rotate1Res = await postLcdTokenApi(
      makeAdminReq(`http://localhost:3000/api/admin/events/${eventId}/lcd-token`, adminUserId, tenantId, {
        method: "POST",
        body: { rotate: true },
      }),
      { params: Promise.resolve({ id: eventId }) }
    );
    expect(rotate1Res.status).toBe(200);
    const rotate1 = await rotate1Res.json();
    expect(rotate1.lcdToken).toBeTruthy();
    expect(rotate1.lcdUrl).toContain(`/lcd/${eventId}?token=${rotate1.lcdToken}`);
    expect(rotate1.expiresAt).toBeTruthy();

    // DB must store ONLY SHA-256 hash, never plaintext
    const [afterRot1] = await db
      .select({ lcdConfig: schema.events.lcdConfig })
      .from(schema.events)
      .where(eq(schema.events.id, eventId));
    const expectedHash1 = createHash("sha256").update(rotate1.lcdToken).digest("hex");
    expect((afterRot1.lcdConfig as any).token).toBeUndefined();
    expect((afterRot1.lcdConfig as any).tokenHash).toBe(expectedHash1);

    // Token 1 validates cleanly
    expect((await validateLcdToken(eventId, rotate1.lcdToken)).valid).toBe(true);

    // Rotate again -> Token 1 immediately invalidated, Token 2 valid
    const rotate2Res = await postLcdTokenApi(
      makeAdminReq(`http://localhost:3000/api/admin/events/${eventId}/lcd-token`, adminUserId, tenantId, {
        method: "POST",
        body: { rotate: true },
      }),
      { params: Promise.resolve({ id: eventId }) }
    );
    const rotate2 = await rotate2Res.json();
    expect(rotate2.lcdToken).not.toBe(rotate1.lcdToken);
    expect((await validateLcdToken(eventId, rotate1.lcdToken)).valid).toBe(false);
    expect((await validateLcdToken(eventId, rotate2.lcdToken)).valid).toBe(true);

    // Verify audit event event.lcd_token.rotate recorded
    const rotAudits = await db
      .select()
      .from(schema.auditLogs)
      .where(
        and(
          eq(schema.auditLogs.tenantId, tenantId),
          eq(schema.auditLogs.action, "event.lcd_token.rotate")
        )
      );
    expect(rotAudits.length).toBeGreaterThanOrEqual(2);

    // DELETE revokes token immediately -> Token 2 invalid
    const delRes = await deleteLcdTokenApi(
      makeAdminReq(`http://localhost:3000/api/admin/events/${eventId}/lcd-token`, adminUserId, tenantId, {
        method: "DELETE",
      }),
      { params: Promise.resolve({ id: eventId }) }
    );
    expect(delRes.status).toBe(200);
    expect((await validateLcdToken(eventId, rotate2.lcdToken)).valid).toBe(false);

    // Re-issue for clean subsequent checks
    await postLcdTokenApi(
      makeAdminReq(`http://localhost:3000/api/admin/events/${eventId}/lcd-token`, adminUserId, tenantId, {
        method: "POST",
        body: { rotate: false },
      }),
      { params: Promise.resolve({ id: eventId }) }
    );
  });

  it("2. Sức chứa tính theo người (1 + plannedGuestCount) cho Event & Slot; Hạn mức Sàn tính theo đăng ký (§6.6, §25.5)", async () => {
    // Event cap = 4, Slot 1 cap = 3, Agency cap = 2 regs.
    // Submit 1 registration + 2 companions => partySize = 3 seats!
    const reg1 = await registerAttendee(eventSlug, {
      fullName: "Khach Nhom 3",
      phone: "0909111222",
      email: `r1-${suffix}@picity.vn`,
      agencyId: firstAgencyId,
      attendeeTypeId: publicTypeId,
      timeSlotId: slot1Id,
      plannedGuestCount: 2,
      consents: [{ purposeKey: "EVENT_PROCESSING", granted: true }],
    });
    expect(reg1.success).toBe(true);

    // Public capacityLeft should reflect 4 - 3 = 1 seat left for event, and 3 - 3 = 0 seats left for slot1!
    const pubAfter1 = await getPublicEventData(eventSlug);
    expect(pubAfter1?.event.capacityLeft).toBe(1);
    const pubSlot1 = pubAfter1?.timeSlots.find((s) => s.id === slot1Id);
    const pubSlot2 = pubAfter1?.timeSlots.find((s) => s.id === slot2Id);
    expect(pubSlot1?.capacityLeft).toBe(0);
    expect(pubSlot2?.capacityLeft).toBe(10);

    // Trying to register 1 person into full slot1 -> 409 SLOT_FULL
    const regSlotFull = await registerAttendee(eventSlug, {
      fullName: "Khach Slot Day",
      phone: "0909111223",
      email: `r2-${suffix}@picity.vn`,
      agencyId: firstAgencyId,
      attendeeTypeId: publicTypeId,
      timeSlotId: slot1Id,
      plannedGuestCount: 0,
      consents: [{ purposeKey: "EVENT_PROCESSING", granted: true }],
    });
    expect(regSlotFull.success).toBe(false);
    expect(regSlotFull.statusCode).toBe(409);
    if (!regSlotFull.success) {
      expect(regSlotFull.code).toBe("SLOT_FULL");
    }

    // Trying to register 2 people (1 + 1 companion) into slot2 when event only has 1 seat left -> 409 EVENT_FULL
    const regEventFull = await registerAttendee(eventSlug, {
      fullName: "Khach Event Thieu Cho",
      phone: "0909111224",
      email: `r3-${suffix}@picity.vn`,
      agencyId: firstAgencyId,
      attendeeTypeId: publicTypeId,
      timeSlotId: slot2Id,
      plannedGuestCount: 1,
      consents: [{ purposeKey: "EVENT_PROCESSING", granted: true }],
    });
    expect(regEventFull.success).toBe(false);
    expect(regEventFull.statusCode).toBe(409);
    if (!regEventFull.success) {
      expect(regEventFull.code).toBe("EVENT_FULL");
    }

    // Register 1 solo person into slot2 -> succeeds (uses last event seat = 4/4, and agency reg 2/2!)
    const regLast = await registerAttendee(eventSlug, {
      fullName: "Khach Cuoi Cung",
      phone: "0909111225",
      email: `r4-${suffix}@picity.vn`,
      agencyId: firstAgencyId,
      attendeeTypeId: publicTypeId,
      timeSlotId: slot2Id,
      plannedGuestCount: 0,
      consents: [{ purposeKey: "EVENT_PROCESSING", granted: true }],
    });
    expect(regLast.success).toBe(true);

    const pubAfterFull = await getPublicEventData(eventSlug);
    expect(pubAfterFull?.event.capacityLeft).toBe(0);

    // Verify client component enforces capacity-per-person locking too
    const regFormSrc = fs.readFileSync(
      path.join(process.cwd(), "components", "registration-form.tsx"),
      "utf8"
    );
    expect(regFormSrc).toContain("isPartyOverCapacity");
    expect(regFormSrc).toContain("maxAllowedCompanions");
    expect(regFormSrc).toContain("isSubmitting ||");
    expect(regFormSrc).toContain('!Boolean(consents["EVENT_PROCESSING"])');
    expect(regFormSrc).toContain("Tick vào ô đồng ý để gửi đăng ký");
  });

  it("3. API #37 (agencies): POST/PATCH/DELETE turns existing-reg agency inactive instead of deleting & hides it from public form", async () => {
    // Create second agency via POST
    const postRes = await postAgencyApi(
      makeAdminReq(`http://localhost:3000/api/admin/events/${eventId}/agencies`, adminUserId, tenantId, {
        method: "POST",
        body: { name: "Sàn Phụ G7", quota: 5 },
      }),
      { params: Promise.resolve({ id: eventId }) }
    );
    expect(postRes.status).toBe(201);
    const postJson = await postRes.json();
    secondAgencyId = postJson.agency.id;

    // PATCH update name/quota
    const patchRes = await patchAgencyApi(
      makeAdminReq(`http://localhost:3000/api/admin/events/${eventId}/agencies`, adminUserId, tenantId, {
        method: "PATCH",
        body: { agencyId: secondAgencyId, quota: 8 },
      }),
      { params: Promise.resolve({ id: eventId }) }
    );
    expect(patchRes.status).toBe(200);

    // DELETE agency that has NO registrations -> deleted: true
    const delUnusedRes = await deleteAgencyApi(
      makeAdminReq(
        `http://localhost:3000/api/admin/events/${eventId}/agencies?agencyId=${secondAgencyId}`,
        adminUserId,
        tenantId,
        { method: "DELETE" }
      ),
      { params: Promise.resolve({ id: eventId }) }
    );
    expect(delUnusedRes.status).toBe(200);
    const delUnusedJson = await delUnusedRes.json();
    expect(delUnusedJson.deleted).toBe(true);

    // Create another active agency so firstAgencyId is NOT the last active one
    const post2Res = await postAgencyApi(
      makeAdminReq(`http://localhost:3000/api/admin/events/${eventId}/agencies`, adminUserId, tenantId, {
        method: "POST",
        body: { name: "Sàn Dự Phòng G7" },
      }),
      { params: Promise.resolve({ id: eventId }) }
    );
    const post2Json = await post2Res.json();
    const spareAgencyId = post2Json.agency.id;

    // DELETE firstAgencyId (which HAS registrations) -> deactivated: true, isActive = false
    const delUsedRes = await deleteAgencyApi(
      makeAdminReq(
        `http://localhost:3000/api/admin/events/${eventId}/agencies?agencyId=${firstAgencyId}`,
        adminUserId,
        tenantId,
        { method: "DELETE" }
      ),
      { params: Promise.resolve({ id: eventId }) }
    );
    expect(delUsedRes.status).toBe(200);
    const delUsedJson = await delUsedRes.json();
    expect(delUsedJson.deleted).toBe(false);
    expect(delUsedJson.deactivated).toBe(true);
    expect(delUsedJson.agency.isActive).toBe(false);

    // Public event form MUST NOT show deactivated agency, only spareAgencyId
    const pubData = await getPublicEventData(eventSlug);
    expect(pubData?.agencies.some((a) => a.id === firstAgencyId)).toBe(false);
    expect(pubData?.agencies.some((a) => a.id === spareAgencyId)).toBe(true);

    // GET agencies in Admin still lists both
    const getListRes = await getAgenciesApi(
      makeAdminReq(`http://localhost:3000/api/admin/events/${eventId}/agencies`, managerUserId, tenantId),
      { params: Promise.resolve({ id: eventId }) }
    );
    expect(getListRes.status).toBe(200);
    const getListJson = await getListRes.json();
    expect(getListJson.agencies.length).toBeGreaterThanOrEqual(2);
  });

  it("4. §18.4 (no Phase 1 self-signup) & §5 Directory Structure check", () => {
    const root = process.cwd();
    // Phase 1 has NO /signup route or self-signup API
    expect(fs.existsSync(path.join(root, "app", "signup"))).toBe(false);
    expect(fs.existsSync(path.join(root, "app", "api", "auth", "signup"))).toBe(false);
    expect(fs.existsSync(path.join(root, "app", "api", "auth", "register"))).toBe(false);

    // §5 required routes under app/ & public/embed.js
    expect(fs.existsSync(path.join(root, "app", "t", "[ticketCode]", "page.tsx"))).toBe(true);
    expect(fs.existsSync(path.join(root, "app", "checkin", "[eventId]", "page.tsx"))).toBe(true);
    expect(fs.existsSync(path.join(root, "app", "lcd", "[eventId]", "page.tsx"))).toBe(true);
    expect(fs.existsSync(path.join(root, "app", "admin"))).toBe(true);
    expect(fs.existsSync(path.join(root, "app", "super"))).toBe(true);
    expect(fs.existsSync(path.join(root, "app", "api"))).toBe(true);
    expect(fs.existsSync(path.join(root, "public", "embed.js"))).toBe(true);
  });
});
