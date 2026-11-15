import "dotenv/config";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { eq } from "drizzle-orm";
import crypto from "crypto";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { runEventDryRun } from "@/lib/admin/dryrun";

describe("Dry Run with required customFields (§15.1)", () => {
  let tenantId: string;
  let adminUserId: string;
  let adminEmail: string;
  let testEventId: string | null = null;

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
    adminEmail = admin.email;
  });

  afterAll(async () => {
    if (testEventId) {
      await db.delete(schema.auditLogs).where(eq(schema.auditLogs.entityId, testEventId));
      await db.delete(schema.emailLogs).where(eq(schema.emailLogs.eventId, testEventId));
      await db.delete(schema.registrations).where(eq(schema.registrations.eventId, testEventId));
      await db.delete(schema.attendeeTypes).where(eq(schema.attendeeTypes.eventId, testEventId));
      await db.delete(schema.agencies).where(eq(schema.agencies.eventId, testEventId));
      await db.delete(schema.events).where(eq(schema.events.id, testEventId));
    }
  });

  it("passes all 4 dry-run checks when customFields has required text, number, and select fields and cleans up", async () => {
    const suffix = Date.now().toString(36);
    const [ev] = await db
      .insert(schema.events)
      .values({
        tenantId,
        createdBy: adminUserId,
        name: `DryRun Required CustomFields ${suffix}`,
        slug: `dryrun-cf-${suffix}`,
        status: "DRAFT",
        registrationMode: "OPEN",
        startsAt: new Date(Date.now() + 86400_000).toISOString(),
        endsAt: new Date(Date.now() + 90000_000).toISOString(),
        registrationDeadline: new Date(Date.now() + 86400_000).toISOString(),
        location: "Nhà mẫu Picity Sky Park",
        lcdConfig: {
          welcomeDurationSeconds: 10,
          token: crypto.randomUUID(),
        },
        formConfig: {
          requireSaleCode: false,
          requireAgency: true,
          customFields: [
            { key: "company", label: "Công ty", type: "text", required: true, enabled: true },
            { key: "years", label: "Số năm kinh nghiệm", type: "number", required: true, enabled: true },
            {
              key: "interest",
              label: "Sản phẩm quan tâm",
              type: "select",
              required: true,
              enabled: true,
              options: ["2PN", "3PN", "Shophouse"],
            },
          ],
        },
      })
      .returning();
    testEventId = ev.id;

    await db.insert(schema.agencies).values({
      tenantId,
      eventId: ev.id,
      name: "Sàn Picity Test",
      isActive: true,
    });
    await db.insert(schema.attendeeTypes).values({
      tenantId,
      eventId: ev.id,
      name: "Khách",
      code: "KHACH",
      colorHex: "#00D2D3",
      isActive: true,
      publicSelectable: true,
      sortOrder: 1,
    });

    const result = await runEventDryRun(tenantId, ev.id, adminEmail);
    expect(result.ready).toBe(true);
    expect(result.checks).toEqual({
      registration: true,
      email: true,
      checkin: true,
      lcd: true,
    });

    // Verify temporary test registration was cleaned up
    const remainingRegs = await db
      .select()
      .from(schema.registrations)
      .where(eq(schema.registrations.eventId, ev.id));
    expect(remainingRegs).toHaveLength(0);
  });
});
