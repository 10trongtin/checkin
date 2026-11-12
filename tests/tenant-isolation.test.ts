import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { db, withTenantContext } from "@/lib/db";
import { tenants, users, events, registrations, agencies, attendeeTypes } from "@/db/schema";
import { eq, and } from "drizzle-orm";

describe("Tenant Isolation Tests (§9.2, §12.6, §17.3, §23)", () => {
  let tenantAId: string;
  let tenantBId: string;
  let userAId: string;
  let userBId: string;
  let eventAId: string;
  let eventBId: string;
  let agencyAId: string;
  let agencyBId: string;
  let attendeeTypeAId: string;
  let attendeeTypeBId: string;
  let regAId: string;
  let regBId: string;

  beforeAll(async () => {
    // Setup Tenant A
    const [tA] = await db
      .insert(tenants)
      .values({
        name: "Test Tenant Alpha",
        slug: `test-alpha-${Date.now()}`,
        status: "ACTIVE",
        plan: "INTERNAL",
      })
      .returning();
    tenantAId = tA.id;

    // Setup Tenant B
    const [tB] = await db
      .insert(tenants)
      .values({
        name: "Test Tenant Beta",
        slug: `test-beta-${Date.now()}`,
        status: "ACTIVE",
        plan: "INTERNAL",
      })
      .returning();
    tenantBId = tB.id;

    // Users
    const [uA] = await db
      .insert(users)
      .values({
        name: "Admin Alpha",
        email: `admin.alpha.${Date.now()}@example.com`,
        role: "ADMIN",
        tenantId: tenantAId,
      })
      .returning();
    userAId = uA.id;

    const [uB] = await db
      .insert(users)
      .values({
        name: "Admin Beta",
        email: `admin.beta.${Date.now()}@example.com`,
        role: "ADMIN",
        tenantId: tenantBId,
      })
      .returning();
    userBId = uB.id;

    // Events
    const [evA] = await db
      .insert(events)
      .values({
        tenantId: tenantAId,
        createdBy: userAId,
        name: "Event Alpha",
        slug: `event-alpha-${Date.now()}`,
        location: "Location Alpha",
        startsAt: new Date().toISOString(),
        endsAt: new Date(Date.now() + 3600000).toISOString(),
        registrationDeadline: new Date().toISOString(),
        status: "OPEN",
      })
      .returning();
    eventAId = evA.id;

    const [evB] = await db
      .insert(events)
      .values({
        tenantId: tenantBId,
        createdBy: userBId,
        name: "Event Beta",
        slug: `event-beta-${Date.now()}`,
        location: "Location Beta",
        startsAt: new Date().toISOString(),
        endsAt: new Date(Date.now() + 3600000).toISOString(),
        registrationDeadline: new Date().toISOString(),
        status: "OPEN",
      })
      .returning();
    eventBId = evB.id;

    // Agencies
    const [agA] = await db
      .insert(agencies)
      .values({
        tenantId: tenantAId,
        eventId: eventAId,
        name: "Agency Alpha",
      })
      .returning();
    agencyAId = agA.id;

    const [agB] = await db
      .insert(agencies)
      .values({
        tenantId: tenantBId,
        eventId: eventBId,
        name: "Agency Beta",
      })
      .returning();
    agencyBId = agB.id;

    // Attendee Types
    const [atA] = await db
      .insert(attendeeTypes)
      .values({
        tenantId: tenantAId,
        eventId: eventAId,
        code: "KHACH",
        name: "Khách",
        colorHex: "#2563EB",
      })
      .returning();
    attendeeTypeAId = atA.id;

    const [atB] = await db
      .insert(attendeeTypes)
      .values({
        tenantId: tenantBId,
        eventId: eventBId,
        code: "KHACH",
        name: "Khách",
        colorHex: "#2563EB",
      })
      .returning();
    attendeeTypeBId = atB.id;

    // Registrations
    const [rgA] = await db
      .insert(registrations)
      .values({
        tenantId: tenantAId,
        eventId: eventAId,
        agencyId: agencyAId,
        attendeeTypeId: attendeeTypeAId,
        fullName: "Khách A",
        phone: "0901111111",
        email: "khach.a@example.com",
        status: "REGISTERED",
      })
      .returning();
    regAId = rgA.id;

    const [rgB] = await db
      .insert(registrations)
      .values({
        tenantId: tenantBId,
        eventId: eventBId,
        agencyId: agencyBId,
        attendeeTypeId: attendeeTypeBId,
        fullName: "Khách B",
        phone: "0902222222",
        email: "khach.b@example.com",
        status: "REGISTERED",
      })
      .returning();
    regBId = rgB.id;
  });

  afterAll(async () => {
    // Cleanup test data using base db
    if (regAId) await db.delete(registrations).where(eq(registrations.id, regAId));
    if (regBId) await db.delete(registrations).where(eq(registrations.id, regBId));
    if (agencyAId) await db.delete(agencies).where(eq(agencies.id, agencyAId));
    if (agencyBId) await db.delete(agencies).where(eq(agencies.id, agencyBId));
    if (attendeeTypeAId) await db.delete(attendeeTypes).where(eq(attendeeTypes.id, attendeeTypeAId));
    if (attendeeTypeBId) await db.delete(attendeeTypes).where(eq(attendeeTypes.id, attendeeTypeBId));
    if (eventAId) await db.delete(events).where(eq(events.id, eventAId));
    if (eventBId) await db.delete(events).where(eq(events.id, eventBId));
    if (userAId) await db.delete(users).where(eq(users.id, userAId));
    if (userBId) await db.delete(users).where(eq(users.id, userBId));
    if (tenantAId) await db.delete(tenants).where(eq(tenants.id, tenantAId));
    if (tenantBId) await db.delete(tenants).where(eq(tenants.id, tenantBId));
  });

  it("Tenant A context can only query Tenant A events (RLS + code filter)", async () => {
    await withTenantContext(tenantAId, async (tx) => {
      const visibleEvents = await tx
        .select()
        .from(events)
        .where(eq(events.tenantId, tenantAId));

      expect(visibleEvents.some((e) => e.id === eventAId)).toBe(true);
      expect(visibleEvents.some((e) => e.id === eventBId)).toBe(false);
    });
  });

  it("Tenant A context querying without code filter still cannot see Tenant B events due to RLS", async () => {
    await withTenantContext(tenantAId, async (tx) => {
      // Querying all events under Tenant A RLS context
      const visibleEvents = await tx.select().from(events);

      expect(visibleEvents.some((e) => e.id === eventAId)).toBe(true);
      // Event B MUST NOT be visible
      expect(visibleEvents.some((e) => e.id === eventBId)).toBe(false);
    });
  });

  it("Tenant B context cannot see Tenant A registrations", async () => {
    await withTenantContext(tenantBId, async (tx) => {
      const visibleRegistrations = await tx.select().from(registrations);

      expect(visibleRegistrations.some((r) => r.id === regBId)).toBe(true);
      expect(visibleRegistrations.some((r) => r.id === regAId)).toBe(false);
    });
  });

  it("Cross-tenant insert is rejected by RLS WITH CHECK policy", async () => {
    await withTenantContext(tenantAId, async (tx) => {
      // Attempting to insert a registration belonging to Tenant B while under Tenant A context
      await expect(
        tx.insert(registrations).values({
          tenantId: tenantBId, // Cross-tenant forgery attempt
          eventId: eventAId,
          agencyId: agencyAId,
          attendeeTypeId: attendeeTypeAId,
          fullName: "Attacker",
          phone: "0909999999",
          email: "attacker@example.com",
        })
      ).rejects.toThrow();
    });
  });

  it("Tenant context enforces correct isolation for attendee_types and agencies", async () => {
    await withTenantContext(tenantAId, async (tx) => {
      const visibleAgencies = await tx.select().from(agencies);
      expect(visibleAgencies.some((a) => a.id === agencyAId)).toBe(true);
      expect(visibleAgencies.some((a) => a.id === agencyBId)).toBe(false);

      const visibleTypes = await tx.select().from(attendeeTypes);
      expect(visibleTypes.some((t) => t.id === attendeeTypeAId)).toBe(true);
      expect(visibleTypes.some((t) => t.id === attendeeTypeBId)).toBe(false);
    });
  });
});
