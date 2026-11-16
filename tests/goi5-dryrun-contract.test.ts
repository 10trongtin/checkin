import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { createAdminEvent } from "@/lib/admin/events";
import { POST as postDryRunApi } from "@/app/api/admin/events/[id]/dry-run/route";

describe("SPEC v3 GÓI 5 — API #39 Dry Run Contract, steps[] shape & 10 runs/hr/event Rate Limit (§12.3)", () => {
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  let tenantId = "";
  let adminUserId = "";
  let eventId = "";

  beforeAll(async () => {
    process.env.ALLOW_HEADER_AUTH_BYPASS_FOR_TESTS = "true";

    const [tenant] = await db
      .insert(schema.tenants)
      .values({
        name: `Goi5 DryRun Tenant ${suffix}`,
        slug: `goi5-dr-${suffix}`,
        plan: "STANDARD",
        contactName: "Test Contact",
        contactPhone: "0905551122",
        contactEmail: `contact-g5-${suffix}@picity.vn`,
      })
      .returning();
    tenantId = tenant.id;

    const [admin] = await db
      .insert(schema.users)
      .values({
        tenantId,
        name: "Goi5 Admin",
        email: `admin-g5-${suffix}@picity.vn`,
        role: "ADMIN",
        isActive: true,
        inviteState: "ACCEPTED",
      })
      .returning();
    adminUserId = admin.id;

    const ev = await createAdminEvent(tenantId, adminUserId, {
      name: `DryRun Contract ${suffix}`,
      presetKey: "SU_KIEN_MO",
      startsAt: new Date(Date.now() + 86400_000).toISOString(),
      endsAt: new Date(Date.now() + 2 * 86400_000).toISOString(),
      location: "Picity Sky Park",
      formConfig: {
        requireEmail: true,
        customFields: [
          { key: "department", label: "Phòng ban", type: "text", required: true, enabled: true },
        ],
      },
    });
    eventId = ev.id;
  });

  afterAll(async () => {
    if (eventId) {
      await db
        .delete(schema.authRateLimits)
        .where(eq(schema.authRateLimits.key, `dry-run:event:${eventId}`));
      await db.delete(schema.events).where(eq(schema.events.id, eventId));
    }
    if (tenantId) {
      await db.delete(schema.auditLogs).where(eq(schema.auditLogs.tenantId, tenantId));
      await db.delete(schema.users).where(eq(schema.users.tenantId, tenantId));
      await db.delete(schema.tenants).where(eq(schema.tenants.id, tenantId));
    }
  });

  it("returns steps[] array contract matching §9.3 #39 and enforces 10 runs/hr/event -> 429 (§12.3)", async () => {
    // Seed 9 prior runs into auth_rate_limits so 10th passes and 11th returns 429 quickly
    await db
      .insert(schema.authRateLimits)
      .values({
        key: `dry-run:event:${eventId}`,
        count: 9,
        resetAt: new Date(Date.now() + 3600_000).toISOString(),
      })
      .onConflictDoUpdate({
        target: schema.authRateLimits.key,
        set: { count: 9, resetAt: new Date(Date.now() + 3600_000).toISOString() },
      });

    // 10th run executes with server-generated formConfig data (even if client passes spurious payload)
    const run10 = await postDryRunApi(
      new NextRequest(`http://localhost:3000/api/admin/events/${eventId}/dry-run`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-user-id": adminUserId,
          "x-tenant-id": tenantId,
        },
        body: JSON.stringify({ fullName: "Client Override Should Be Ignored", phone: "bad" }),
      }),
      { params: Promise.resolve({ id: eventId }) }
    );
    expect(run10.status).toBe(200);
    const json10 = await run10.json();
    expect(Array.isArray(json10.steps)).toBe(true);
    expect(json10.steps).toHaveLength(4);
    expect(json10.steps[0].step).toBe("registration");
    expect(json10.steps[0].status).toBe("PASSED");

    // 11th run in same 1-hour window -> 429 RATE_LIMITED (§12.3)
    const run11 = await postDryRunApi(
      new NextRequest(`http://localhost:3000/api/admin/events/${eventId}/dry-run`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-user-id": adminUserId,
          "x-tenant-id": tenantId,
        },
        body: "{}",
      }),
      { params: Promise.resolve({ id: eventId }) }
    );
    expect(run11.status).toBe(429);
    const json11 = await run11.json();
    expect(json11.error?.code).toBe("RATE_LIMITED");
  });
});
