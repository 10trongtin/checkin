import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { createAdminEvent } from "@/lib/admin/events";
import { registerAttendee } from "@/lib/registration/service";
import { verifyAndCheckIn } from "@/lib/checkin/service";
import { getLatestLcdWelcomeSnapshot, getLcdState } from "@/lib/lcd/service";
import { POST as postLcdTokenApi } from "@/app/api/admin/events/[id]/lcd-token/route";
import {
  GET as getEmbedApi,
  PATCH as patchEmbedApi,
  normalizeOrigin,
  MAX_EMBED_ORIGINS,
} from "@/app/api/admin/events/[id]/embed/route";
import { GET as getPublicEventApi } from "@/app/api/public/events/[slug]/route";
import { getPrimaryAdminBaseUrl } from "@/lib/saas/config";
import { middleware } from "@/middleware";

describe("Segment 3 Fixes (#9 Embed 403/Max10/UI + #8 Perf & LCD Signed Avatar)", () => {
  const tenantSlug = `seg3-tenant-${Date.now()}`;
  let tenantId: string;
  let adminUserId: string;
  let managerUserId: string;
  let viewerUserId: string;
  let eventId: string;
  let eventSlug: string;
  let lcdToken: string;
  let agencyId: string;
  let attendeeTypeId: string;

  function authHeaders(userId: string) {
    return {
      "x-user-id": userId,
      "x-tenant-id": tenantId,
      "Content-Type": "application/json",
    };
  }

  beforeAll(async () => {
    const [t] = await db
      .insert(schema.tenants)
      .values({
        name: "Segment 3 Tenant",
        slug: tenantSlug,
        status: "ACTIVE",
        plan: "INTERNAL",
      })
      .returning();
    tenantId = t.id;

    const suffix = Date.now();
    const [admin] = await db
      .insert(schema.users)
      .values({
        tenantId,
        email: `seg3-admin-${suffix}@picity.vn`,
        name: "Seg3 Admin",
        role: "ADMIN",
        isActive: true,
      })
      .returning();
    adminUserId = admin.id;

    const [manager] = await db
      .insert(schema.users)
      .values({
        tenantId,
        email: `seg3-mgr-${suffix}@picity.vn`,
        name: "Seg3 Manager",
        role: "EVENT_MANAGER",
        isActive: true,
      })
      .returning();
    managerUserId = manager.id;

    const [viewer] = await db
      .insert(schema.users)
      .values({
        tenantId,
        email: `seg3-view-${suffix}@picity.vn`,
        name: "Seg3 Viewer",
        role: "VIEWER",
        isActive: true,
      })
      .returning();
    viewerUserId = viewer.id;

    const created = await createAdminEvent(tenantId, adminUserId, {
      name: `Segment 3 Event ${suffix}`,
      presetKey: "SU_KIEN_MO",
      startsAt: new Date(Date.now() + 86400_000).toISOString(),
      endsAt: new Date(Date.now() + 90000_000).toISOString(),
      location: "Picity Sky Park",
      capacity: 10,
    });
    eventId = created.id;
    eventSlug = created.slug;
    const lcdTokRes = await postLcdTokenApi(
      new NextRequest(`http://localhost:3000/api/admin/events/${eventId}/lcd-token`, {
        method: "POST",
        headers: authHeaders(adminUserId),
        body: JSON.stringify({ rotate: true }),
      }),
      { params: Promise.resolve({ id: eventId }) }
    );
    lcdToken = (await lcdTokRes.json()).lcdToken;

    await db.insert(schema.eventAssignments).values({
      tenantId,
      eventId,
      userId: managerUserId,
      assignmentRole: "EVENT_MANAGER",
    });

    await db
      .update(schema.events)
      .set({ status: "OPEN" })
      .where(eq(schema.events.id, eventId));

    const [ag] = await db
      .insert(schema.agencies)
      .values({ tenantId, eventId, name: "Sàn Seg3", quota: 5 })
      .returning();
    agencyId = ag.id;

    const [at] = await db
      .insert(schema.attendeeTypes)
      .values({
        tenantId,
        eventId,
        code: "SEG3_GUEST",
        name: "Khách Seg3",
        colorHex: "#00D2D3",
        publicSelectable: true,
        quota: 5,
      })
      .returning();
    attendeeTypeId = at.id;
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    await db.delete(schema.registrationConsents).where(eq(schema.registrationConsents.tenantId, tenantId));
    await db.delete(schema.emailLogs).where(eq(schema.emailLogs.tenantId, tenantId));
    await db.delete(schema.jobs).where(eq(schema.jobs.tenantId, tenantId));
    await db.delete(schema.auditLogs).where(eq(schema.auditLogs.tenantId, tenantId));
    await db.delete(schema.registrations).where(eq(schema.registrations.tenantId, tenantId));
    await db.delete(schema.attendeeTypes).where(eq(schema.attendeeTypes.tenantId, tenantId));
    await db.delete(schema.agencies).where(eq(schema.agencies.tenantId, tenantId));
    await db.delete(schema.eventAssignments).where(eq(schema.eventAssignments.tenantId, tenantId));
    await db.delete(schema.events).where(eq(schema.events.tenantId, tenantId));
    await db.delete(schema.users).where(eq(schema.users.tenantId, tenantId));
    await db.delete(schema.tenants).where(eq(schema.tenants.id, tenantId));
  });

  describe("#9 Embed 403, Max 10 Origins & RBAC", () => {
    it("enforces HTTPS-only in APP_ENV=production while allowing localhost in Dev/Staging", () => {
      expect(normalizeOrigin("http://localhost:4101", { allowLocalhostHttp: true })).toBe(
        "http://localhost:4101"
      );
      expect(normalizeOrigin("http://localhost:4101", { allowLocalhostHttp: false })).toBeNull();
      expect(normalizeOrigin("https://picity.vn/su-kien?a=1")).toBe("https://picity.vn");
      expect(normalizeOrigin("https://*.picity.vn")).toBeNull();
      expect(normalizeOrigin("*")).toBeNull();
    });

    it("enforces max 10 origins (422 EMBED_ORIGINS_LIMIT) & ADMIN-only PATCH", async () => {
      // VIEWER cannot access GET
      const viewReq = new NextRequest(`http://localhost/api/admin/events/${eventId}/embed`, {
        headers: authHeaders(viewerUserId),
      });
      const viewRes = await getEmbedApi(viewReq, { params: Promise.resolve({ id: eventId }) });
      expect(viewRes.status).toBe(403);

      // Assigned EVENT_MANAGER can GET (canEdit: false) but gets 403 on PATCH
      const mgrGetReq = new NextRequest(`http://localhost/api/admin/events/${eventId}/embed`, {
        headers: authHeaders(managerUserId),
      });
      const mgrGetRes = await getEmbedApi(mgrGetReq, { params: Promise.resolve({ id: eventId }) });
      expect(mgrGetRes.status).toBe(200);
      const mgrGetBody = await mgrGetRes.json();
      expect(mgrGetBody.canEdit).toBe(false);

      const mgrPatchReq = new NextRequest(`http://localhost/api/admin/events/${eventId}/embed`, {
        method: "PATCH",
        headers: authHeaders(managerUserId),
        body: JSON.stringify({ enabled: true, allowedOrigins: ["https://picity.vn"] }),
      });
      const mgrPatchRes = await patchEmbedApi(mgrPatchReq, { params: Promise.resolve({ id: eventId }) });
      expect(mgrPatchRes.status).toBe(403);

      // ADMIN submitting 11 unique valid origins must be rejected with 422 EMBED_ORIGINS_LIMIT
      expect(MAX_EMBED_ORIGINS).toBe(10);
      const elevenOrigins = Array.from({ length: 11 }, (_, i) => `https://site${i + 1}.vn`);
      const overLimitReq = new NextRequest(`http://localhost/api/admin/events/${eventId}/embed`, {
        method: "PATCH",
        headers: authHeaders(adminUserId),
        body: JSON.stringify({ enabled: true, allowedOrigins: elevenOrigins }),
      });
      const overLimitRes = await patchEmbedApi(overLimitReq, { params: Promise.resolve({ id: eventId }) });
      expect(overLimitRes.status).toBe(422);
      const overLimitBody = await overLimitRes.json();
      expect(overLimitBody.error?.code).toBe("EMBED_ORIGINS_LIMIT");

      // ADMIN saving 2 valid origins + duplicate normalizes to 2 entries
      const okReq = new NextRequest(`http://localhost/api/admin/events/${eventId}/embed`, {
        method: "PATCH",
        headers: authHeaders(adminUserId),
        body: JSON.stringify({
          enabled: true,
          allowedOrigins: ["https://picity.vn/landing", "https://picity.vn", "https://partner.vn"],
        }),
      });
      const okRes = await patchEmbedApi(okReq, { params: Promise.resolve({ id: eventId }) });
      expect(okRes.status).toBe(200);
      const okBody = await okRes.json();
      expect(okBody.embedConfig.allowedOrigins).toEqual(["https://picity.vn", "https://partner.vn"]);
      expect(okBody.embedConfig.enabled).toBe(true);
    });

    it("returns HTTP 403 neutral HTML + frame-ancestors 'none' when embed is disabled", async () => {
      // Disable embed first
      const disableReq = new NextRequest(`http://localhost/api/admin/events/${eventId}/embed`, {
        method: "PATCH",
        headers: authHeaders(adminUserId),
        body: JSON.stringify({ enabled: false, allowedOrigins: [] }),
      });
      const dRes = await patchEmbedApi(disableReq, { params: Promise.resolve({ id: eventId }) });
      expect(dRes.status).toBe(200);

      // Stub internal fetch in middleware to route to real GET /api/public/events/[slug] handler
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input: any, init?: any) => {
        const url =
          typeof input === "string"
            ? input
            : input instanceof URL
              ? input.toString()
              : input?.url || "";
        if (url.includes(`/api/public/events/${eventSlug}`)) {
          const policyReq = new NextRequest(url, {
            headers: init?.headers ?? { "x-embed-policy": "1" },
          });
          return await getPublicEventApi(policyReq, { params: Promise.resolve({ slug: eventSlug }) });
        }
        return new Response("Not Found", { status: 404 });
      });

      try {
        const adminOrigin = getPrimaryAdminBaseUrl("http://localhost:3000");
        const mwReqDisabled = new NextRequest(`${adminOrigin}/e/${eventSlug}/embed`);
        const mwResDisabled = await middleware(mwReqDisabled);
        expect(mwResDisabled.status).toBe(403);
        expect(mwResDisabled.headers.get("content-security-policy")).toBe("frame-ancestors 'none';");
        expect(mwResDisabled.headers.get("x-frame-options")).toBe("DENY");
        const htmlDisabled = await mwResDisabled.text();
        expect(htmlDisabled).toContain("Form đăng ký này chưa được mở nhúng");
        expect(htmlDisabled).not.toContain("<form");

        // Enable embed and confirm HTTP 200 with ONLY frame-ancestors CSP and NO X-Frame-Options
        const enableReq = new NextRequest(`http://localhost/api/admin/events/${eventId}/embed`, {
          method: "PATCH",
          headers: authHeaders(adminUserId),
          body: JSON.stringify({ enabled: true, allowedOrigins: ["https://picity.vn"] }),
        });
        await patchEmbedApi(enableReq, { params: Promise.resolve({ id: eventId }) });

        const mwReqEnabled = new NextRequest(`${adminOrigin}/e/${eventSlug}/embed`);
        const mwResEnabled = await middleware(mwReqEnabled);
        expect(mwResEnabled.status).toBe(200);
        expect(mwResEnabled.headers.get("content-security-policy")).toBe(
          "frame-ancestors 'self' https://picity.vn;"
        );
        expect(mwResEnabled.headers.get("x-frame-options")).toBeNull();
      } finally {
        fetchSpy.mockRestore();
      }
    });
  });

  describe("#8 Consolidated Registration & LCD Signed Avatar", () => {
    it("runs consolidated CTE registration cleanly with duplicate guard, capacity quota & check-in LCD snapshot", async () => {
      // Invalid UUID must return 422 VALIDATION_ERROR without hitting DB failure
      const badUuid = await registerAttendee(eventSlug, {
        fullName: "Nguyễn Văn A",
        phone: "0901112233",
        email: "a@example.com",
        agencyId: "not-a-uuid",
        attendeeTypeId,
        consents: [{ purposeKey: "EVENT_PROCESSING", granted: true }],
      });
      expect(badUuid.success).toBe(false);
      expect(badUuid.statusCode).toBe(422);

      // Valid registration creates registration, 3 consents, emailLog, and 3 jobs
      const reg1 = await registerAttendee(eventSlug, {
        fullName: "Lê Thị Perf",
        phone: "0901112233",
        email: "perf1@example.com",
        agencyId,
        attendeeTypeId,
        consents: [
          { purposeKey: "EVENT_PROCESSING", granted: true },
          { purposeKey: "LCD_DISPLAY", granted: false },
          { purposeKey: "MARKETING", granted: true },
        ],
      });
      expect(reg1.success).toBe(true);
      expect(reg1.statusCode).toBe(201);
      if (!reg1.success || reg1.status !== "REGISTERED") {
        throw new Error("Expected REGISTERED ticket result");
      }

      const consents = await db
        .select()
        .from(schema.registrationConsents)
        .where(eq(schema.registrationConsents.registrationId, reg1.registrationId));
      expect(consents).toHaveLength(3);
      expect(consents.find((c) => c.purposeKey === "LCD_DISPLAY")?.granted).toBe(false);

      const createdJobs = await db
        .select()
        .from(schema.jobs)
        .where(eq(schema.jobs.tenantId, tenantId));
      expect(createdJobs.length).toBeGreaterThanOrEqual(3);

      // Duplicate phone check returns 409 DUPLICATE_PHONE
      const dup = await registerAttendee(eventSlug, {
        fullName: "Lê Thị Trùng",
        phone: "+84901112233",
        email: "dup@example.com",
        agencyId,
        attendeeTypeId,
        consents: [{ purposeKey: "EVENT_PROCESSING", granted: true }],
      });
      expect(dup.success).toBe(false);
      if (dup.success) throw new Error("Expected duplicate phone failure");
      expect(dup.code).toBe("DUPLICATE_PHONE");

      // Check in reg1 -> LCD_DISPLAY=false must hide avatar in verifyAndCheckIn & LCD snapshot
      const chk = await verifyAndCheckIn({
        ticketCode: reg1.ticketCode,
        eventId,
        tenantId,
        checkedInBy: adminUserId,
        checkinMethod: "MANUAL",
        ignoreExpiry: true,
      });
      expect(chk.result).toBe("SUCCESS");
      expect(chk.avatarUrl).toBeNull();

      const snap = await getLatestLcdWelcomeSnapshot(eventId, 10, null);
      expect(snap?.registrationId).toBe(reg1.registrationId);
      expect(snap?.avatarUrl).toBeNull();

      // lastSeenKey skip optimization returns null when unchanged
      const snapSame = await getLatestLcdWelcomeSnapshot(
        eventId,
        10,
        `${snap!.id}:${snap!.checkedInAt}`
      );
      expect(snapSame).toBeNull();

      const state = await getLcdState(eventId, lcdToken);
      expect(state?.stats.checkedIn).toBe(1);
    });

    it("enforces exact atomic capacity (no overbooking) under 15 concurrent registrations on capacity=5", async () => {
      const capEv = await createAdminEvent(tenantId, adminUserId, {
        name: `Cap Race Event ${Date.now()}`,
        presetKey: "SU_KIEN_MO",
        startsAt: new Date(Date.now() + 86400_000).toISOString(),
        endsAt: new Date(Date.now() + 90000_000).toISOString(),
        location: "Picity Race Hall",
        capacity: 5,
      });

      await db
        .update(schema.events)
        .set({ status: "OPEN" })
        .where(eq(schema.events.id, capEv.id));

      const [capAg] = await db
        .insert(schema.agencies)
        .values({ tenantId, eventId: capEv.id, name: "Sàn Race", quota: null })
        .returning();

      const [capAt] = await db
        .insert(schema.attendeeTypes)
        .values({
          tenantId,
          eventId: capEv.id,
          code: "RACE_GUEST",
          name: "Khách Race",
          colorHex: "#00D2D3",
          publicSelectable: true,
          quota: null,
        })
        .returning();

      const results = await Promise.all(
        Array.from({ length: 15 }, (_, idx) =>
          registerAttendee(capEv.slug, {
            fullName: `Khách Đua Chỗ ${idx + 1}`,
            phone: `090888${String(idx + 1).padStart(4, "0")}`,
            email: `race-${idx + 1}@example.com`,
            agencyId: capAg.id,
            attendeeTypeId: capAt.id,
            consents: [{ purposeKey: "EVENT_PROCESSING", granted: true }],
          })
        )
      );

      const okCount = results.filter((r) => r.success).length;
      const fullCount = results.filter((r) => !r.success && r.code === "EVENT_FULL").length;
      expect(okCount).toBe(5);
      expect(fullCount).toBe(10);

      const savedRows = await db
        .select({ id: schema.registrations.id })
        .from(schema.registrations)
        .where(eq(schema.registrations.eventId, capEv.id));
      expect(savedRows).toHaveLength(5);
    });
  });
});
