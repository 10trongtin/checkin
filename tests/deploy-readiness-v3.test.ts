import { describe, it, expect, beforeAll, afterAll } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { createAdminEvent } from "@/lib/admin/events";
import { expirePendingApprovalsAfterEventStart } from "@/lib/jobs/reminder";
import {
  isRateLimitAllowlistedIp,
  resetRateLimitStore,
} from "@/lib/security/rate-limit";
import { POST as postPublicRegisterApi } from "@/app/api/public/events/[slug]/register/route";

describe("Deployment Readiness Fixes from Test Case Audit (v3 Final)", () => {
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  let tenantId = "";
  let adminUserId = "";
  let startedEventId = "";
  let openEventSlug = "";
  let openEventId = "";
  let agencyId = "";
  let typeId = "";

  beforeAll(async () => {
    resetRateLimitStore();

    const [tenant] = await db
      .insert(schema.tenants)
      .values({
        name: `Deploy Audit Tenant ${suffix}`,
        slug: `dep-t-${suffix}`,
        plan: "PREMIUM",
        contactName: "Deploy Contact",
        contactPhone: "0908889991",
        contactEmail: `dep-${suffix}@picity.vn`,
      })
      .returning();
    tenantId = tenant.id;

    const [admin] = await db
      .insert(schema.users)
      .values({
        tenantId,
        name: "Deploy Admin",
        email: `dep-admin-${suffix}@picity.vn`,
        role: "ADMIN",
        isActive: true,
        inviteState: "ACCEPTED",
      })
      .returning();
    adminUserId = admin.id;

    // 1. Event that has ALREADY passed startsAt for expiration job test
    const pastStart = new Date(Date.now() - 2 * 3600 * 1000).toISOString();
    const futureEnd = new Date(Date.now() + 2 * 3600 * 1000).toISOString();
    const pastEv = await createAdminEvent(tenantId, adminUserId, {
      name: `Started Event ${suffix}`,
      presetKey: "THAM_QUAN_NHA_MAU",
      registrationMode: "APPROVAL",
      startsAt: pastStart,
      endsAt: futureEnd,
      location: "Gallery Past",
      status: "OPEN",
      agencies: ["Sàn Past"],
    });
    startedEventId = pastEv.id;

    const [pastAg] = await db
      .select()
      .from(schema.agencies)
      .where(eq(schema.agencies.eventId, startedEventId))
      .limit(1);
    const [pastType] = await db
      .select()
      .from(schema.attendeeTypes)
      .where(eq(schema.attendeeTypes.eventId, startedEventId))
      .limit(1);

    await db.insert(schema.registrations).values([
      {
        tenantId,
        eventId: startedEventId,
        agencyId: pastAg.id,
        attendeeTypeId: pastType.id,
        fullName: "Pending Past",
        phone: "0901118801",
        email: `pp-${suffix}@picity.vn`,
        status: "PENDING_APPROVAL",
      },
      {
        tenantId,
        eventId: startedEventId,
        agencyId: pastAg.id,
        attendeeTypeId: pastType.id,
        fullName: "Registered Past",
        phone: "0901118802",
        email: `rp-${suffix}@picity.vn`,
        status: "REGISTERED",
        ticketCode: `DEP-${suffix}-1`,
      },
    ]);

    // 2. Open event for RATE_LIMIT_ALLOWLIST test
    const futureStart = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
    const futureEnd2 = new Date(Date.now() + 28 * 3600 * 1000).toISOString();
    const openEv = await createAdminEvent(tenantId, adminUserId, {
      name: `Load Allowlist Event ${suffix}`,
      presetKey: "SU_KIEN_MO",
      startsAt: futureStart,
      endsAt: futureEnd2,
      registrationDeadline: futureStart,
      location: "Gallery Open",
      status: "OPEN",
      agencies: ["Sàn Open"],
    });
    openEventId = openEv.id;
    openEventSlug = openEv.slug;

    const [ag] = await db
      .select()
      .from(schema.agencies)
      .where(eq(schema.agencies.eventId, openEventId))
      .limit(1);
    agencyId = ag.id;

    const [at] = await db
      .select()
      .from(schema.attendeeTypes)
      .where(eq(schema.attendeeTypes.eventId, openEventId))
      .limit(1);
    typeId = at.id;
  });

  afterAll(async () => {
    delete process.env.RATE_LIMIT_ALLOWLIST;
    if (tenantId) {
      await db.delete(schema.emailLogs).where(eq(schema.emailLogs.tenantId, tenantId));
      await db
        .delete(schema.registrationConsents)
        .where(eq(schema.registrationConsents.tenantId, tenantId));
      await db.delete(schema.jobs).where(eq(schema.jobs.tenantId, tenantId));
      await db
        .delete(schema.registrations)
        .where(eq(schema.registrations.tenantId, tenantId));
      await db
        .delete(schema.eventTimeSlots)
        .where(eq(schema.eventTimeSlots.tenantId, tenantId));
      await db.delete(schema.agencies).where(eq(schema.agencies.tenantId, tenantId));
      await db
        .delete(schema.attendeeTypes)
        .where(eq(schema.attendeeTypes.tenantId, tenantId));
      await db.delete(schema.events).where(eq(schema.events.tenantId, tenantId));
      await db.delete(schema.users).where(eq(schema.users.tenantId, tenantId));
      await db.delete(schema.tenants).where(eq(schema.tenants.id, tenantId));
    }
  });

  it("1. expirePendingApprovalsAfterEventStart converts PENDING_APPROVAL to EXPIRED without touching REGISTERED (CK-Hệthống-TC2.1)", async () => {
    const res = await expirePendingApprovalsAfterEventStart(new Date());
    expect(res.expiredCount).toBeGreaterThanOrEqual(1);
    expect(res.eventIds).toContain(startedEventId);

    const regs = await db
      .select()
      .from(schema.registrations)
      .where(eq(schema.registrations.eventId, startedEventId));

    const pendingRow = regs.find((r) => r.phone === "0901118801");
    const regRow = regs.find((r) => r.phone === "0901118802");

    expect(pendingRow?.status).toBe("EXPIRED");
    expect(pendingRow?.ticketCode).toBeNull();
    expect(regRow?.status).toBe("REGISTERED");
  });

  it("2. RATE_LIMIT_ALLOWLIST allows Staging load-test runner IP >5/10m while blocking non-allowlisted IP on 6th submit (CK-Load-TC10.1)", async () => {
    process.env.RATE_LIMIT_ALLOWLIST = "198.51.100.42";
    expect(isRateLimitAllowlistedIp("198.51.100.42")).toBe(true);
    expect(isRateLimitAllowlistedIp("203.0.113.99")).toBe(false);

    // 6 rapid submissions from allowlisted IP must NOT hit 429
    for (let i = 1; i <= 6; i++) {
      const req = new NextRequest(
        `http://localhost:3000/api/public/events/${openEventSlug}/register`,
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-forwarded-for": "198.51.100.42",
          },
          body: JSON.stringify({
            fullName: `Load Runner ${i}`,
            phone: `090550000${i}`,
            email: `lr${i}-${suffix}@picity.vn`,
            agencyId,
            attendeeTypeId: typeId,
            consents: [{ purposeKey: "EVENT_PROCESSING", granted: true }],
          }),
        }
      );
      const res = await postPublicRegisterApi(req, {
        params: Promise.resolve({ slug: openEventSlug }),
      });
      expect(res.status).toBe(201);
    }

    // 6th submission from non-allowlisted IP hits 429
    for (let i = 1; i <= 6; i++) {
      const req = new NextRequest(
        `http://localhost:3000/api/public/events/${openEventSlug}/register`,
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-forwarded-for": "203.0.113.99",
          },
          body: JSON.stringify({
            fullName: `Normal User ${i}`,
            phone: `090560000${i}`,
            email: `nu${i}-${suffix}@picity.vn`,
            agencyId,
            attendeeTypeId: typeId,
            consents: [{ purposeKey: "EVENT_PROCESSING", granted: true }],
          }),
        }
      );
      const res = await postPublicRegisterApi(req, {
        params: Promise.resolve({ slug: openEventSlug }),
      });
      if (i <= 5) {
        expect(res.status).toBe(201);
      } else {
        expect(res.status).toBe(429);
      }
    }
  });

  it("3. Wizard invalidates dryRunResult on Steps 1–4 save (CK-Admin-TC6.12) & Checkin page has zero alert() popups", () => {
    const root = process.cwd();
    const wizardSrc = fs.readFileSync(
      path.join(root, "components", "admin", "event-wizard.tsx"),
      "utf8"
    );
    const resetMatches = wizardSrc.match(/setDryRunResult\(null\)/g) || [];
    // Initial handleDryRun reset + 4 step save resets = at least 5
    expect(resetMatches.length).toBeGreaterThanOrEqual(5);

    const checkinSrc = fs.readFileSync(
      path.join(root, "app", "checkin", "[eventId]", "page.tsx"),
      "utf8"
    );
    expect(checkinSrc).not.toContain("alert(");
  });
});
