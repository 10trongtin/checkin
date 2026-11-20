import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { eq, and, sql } from "drizzle-orm";
import { NextRequest } from "next/server";
import {
  getAdminContext,
  requireRole,
  canAccessEvent,
  requireEventAccess,
} from "@/lib/auth/context";
import {
  listTenantUsers,
  createTenantUser,
  updateTenantUser,
  deleteTenantUser,
} from "@/lib/admin/users";
import {
  getTenantPlanLimits,
  checkOpenEventsLimit,
  checkUserLimit,
  getEffectiveEventCapacity,
} from "@/lib/saas/limits";
import { getDefaultLimitsForPlan } from "@/lib/billing/plan-catalog";
import {
  checkRateLimit,
  recordFailedLogin,
  isAccountLocked,
  resetFailedLogins,
  resetRateLimitStore,
} from "@/lib/security/rate-limit";
import { hardDeleteRegistration } from "@/lib/admin/registrations";
import { logAudit, listAuditLogs } from "@/lib/audit/log";
import { escapeHtml, renderTemplate, composeInvitationEmail } from "@/lib/email/composer";
import { createAdminEvent, updateAdminEvent } from "@/lib/admin/events";
import { registerAttendee } from "@/lib/registration/service";

// Handlers to test
import { GET as getUsersApi, POST as postUsersApi } from "@/app/api/admin/users/route";
import { PATCH as patchUserApi, DELETE as deleteUserApi } from "@/app/api/admin/users/[id]/route";
import { GET as getEmailSettingsApi } from "@/app/api/admin/settings/email/route";
import { PATCH as patchEventApi } from "@/app/api/admin/events/[id]/route";
import { DELETE as deleteRegistrationApi } from "@/app/api/admin/registrations/[id]/route";
import { GET as getTicketApi } from "@/app/api/public/tickets/[ticketCode]/route";
import { POST as verifyCheckinApi } from "@/app/api/checkin/verify/route";
import { GET as getAttendeeTypesApi } from "@/app/api/admin/events/[id]/attendee-types/route";
import { POST as cloneEventApi } from "@/app/api/admin/events/[id]/clone/route";
import { POST as dryRunEventApi } from "@/app/api/admin/events/[id]/dry-run/route";
import { GET as getIntegrationApi, PATCH as patchIntegrationApi } from "@/app/api/admin/events/[id]/integration/route";
import { GET as getInvitesApi } from "@/app/api/admin/events/[id]/invites/route";
import { POST as importInvitesApi } from "@/app/api/admin/events/[id]/invites/import/route";
import { GET as getStatsApi } from "@/app/api/admin/events/[id]/stats/route";
import { GET as getTimeSlotsApi } from "@/app/api/admin/events/[id]/time-slots/route";

describe("Security, RBAC, and SaaS Limits — Task T7 (§11, §12, §15, §17.9)", () => {
  let tenantId: string;
  let adminUserId: string;
  let eventManagerUserId: string;
  let receptionistUserId: string;
  let viewerUserId: string;
  let testEventId: string;
  let testEventSlug: string;
  let unassignedEventId: string;

  beforeAll(async () => {
    // 1. Create a dedicated test tenant
    const [t] = await db
      .insert(schema.tenants)
      .values({
        name: "Security Test Tenant",
        slug: `sec-tenant-${Date.now()}`,
        plan: "INTERNAL",
      })
      .returning();
    tenantId = t.id;

    // 2. Create an ADMIN user
    const [uAdmin] = await db
      .insert(schema.users)
      .values({
        tenantId,
        email: `admin-t7-${Date.now()}@picity.vn`,
        name: "Admin T7",
        role: "ADMIN",
        isActive: true,
      })
      .returning();
    adminUserId = uAdmin.id;

    // 3. Create an EVENT_MANAGER (BTC) user
    const [uMgr] = await db
      .insert(schema.users)
      .values({
        tenantId,
        email: `mgr-t7-${Date.now()}@picity.vn`,
        name: "Manager T7",
        role: "EVENT_MANAGER",
        isActive: true,
      })
      .returning();
    eventManagerUserId = uMgr.id;

    // 4. Create a RECEPTIONIST user
    const [uRecept] = await db
      .insert(schema.users)
      .values({
        tenantId,
        email: `recept-t7-${Date.now()}@picity.vn`,
        name: "Receptionist T7",
        role: "RECEPTIONIST",
        isActive: true,
      })
      .returning();
    receptionistUserId = uRecept.id;

    // 5. Create a VIEWER user
    const [uViewer] = await db
      .insert(schema.users)
      .values({
        tenantId,
        email: `viewer-t7-${Date.now()}@picity.vn`,
        name: "Viewer T7",
        role: "VIEWER",
        isActive: true,
      })
      .returning();
    viewerUserId = uViewer.id;

    // 6. Create 2 test events
    const ev1 = await createAdminEvent(tenantId, adminUserId, {
      name: "Assigned Event T7",
      presetKey: "SU_KIEN_MO",
      startsAt: new Date(Date.now() + 86400000).toISOString(),
      endsAt: new Date(Date.now() + 90000000).toISOString(),
      location: "Picity Sky Park Showroom",
    });
    testEventId = ev1.id;
    testEventSlug = ev1.slug;

    const ev2 = await createAdminEvent(tenantId, adminUserId, {
      name: "Unassigned Event T7",
      presetKey: "SU_KIEN_MO",
      startsAt: new Date(Date.now() + 86400000).toISOString(),
      endsAt: new Date(Date.now() + 90000000).toISOString(),
      location: "Picity Sky Park Showroom",
    });
    unassignedEventId = ev2.id;

    // 7. Assign Manager and Receptionist to testEventId (but NOT to unassignedEventId)
    await db.insert(schema.eventAssignments).values([
      {
        tenantId,
        eventId: testEventId,
        userId: eventManagerUserId,
        assignmentRole: "EVENT_MANAGER",
      },
      {
        tenantId,
        eventId: testEventId,
        userId: receptionistUserId,
        assignmentRole: "RECEPTIONIST",
      },
      {
        tenantId,
        eventId: testEventId,
        userId: viewerUserId,
        assignmentRole: "VIEWER",
      },
    ]);
  });

  afterAll(async () => {
    // Foreign-key clean-up
    if (tenantId) {
      await db.delete(schema.auditLogs).where(eq(schema.auditLogs.tenantId, tenantId));
      await db.delete(schema.registrationConsents).where(eq(schema.registrationConsents.tenantId, tenantId));
      await db.delete(schema.integrationDeliveries).where(eq(schema.integrationDeliveries.tenantId, tenantId));
      await db.delete(schema.emailLogs).where(eq(schema.emailLogs.tenantId, tenantId));
      await db.delete(schema.registrations).where(eq(schema.registrations.tenantId, tenantId));
      await db.delete(schema.eventAssignments).where(eq(schema.eventAssignments.tenantId, tenantId));
      await db.delete(schema.attendeeTypes).where(eq(schema.attendeeTypes.tenantId, tenantId));
      await db.delete(schema.agencies).where(eq(schema.agencies.tenantId, tenantId));
      await db.delete(schema.events).where(eq(schema.events.tenantId, tenantId));
      await db.delete(schema.users).where(eq(schema.users.tenantId, tenantId));
      await db.delete(schema.tenants).where(eq(schema.tenants.id, tenantId));
    }
  });

  // ---------------------------------------------------------------------------
  // 1. RBAC & Permission Matrix Enforcement (§11, §15)
  // ---------------------------------------------------------------------------
  describe("1. RBAC & Permission Matrix Enforcement (§11, §15)", () => {
    it("rejects Receptionist calling Admin APIs with 403 Forbidden", async () => {
      // Receptionist trying to view users
      const req = new NextRequest("http://localhost:3000/api/admin/users", {
        headers: {
          "x-user-id": receptionistUserId,
          "x-tenant-id": tenantId,
        },
      });

      const res = await getUsersApi(req);
      expect(res.status).toBe(403);
      const json = await res.json();
      expect(json.code).toBe("FORBIDDEN");
    });

    it("rejects Event Manager (BTC) from accessing Email Settings tab (403) (§10.5, §11)", async () => {
      const req = new NextRequest("http://localhost:3000/api/admin/settings/email", {
        headers: {
          "x-user-id": eventManagerUserId,
          "x-tenant-id": tenantId,
        },
      });

      const res = await getEmailSettingsApi(req);
      expect(res.status).toBe(403);
    });

    it("rejects Viewer from modifying event data (403)", async () => {
      const req = new NextRequest(`http://localhost:3000/api/admin/events/${testEventId}`, {
        method: "PATCH",
        headers: {
          "x-user-id": viewerUserId,
          "x-tenant-id": tenantId,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ name: "Hacked by Viewer" }),
      });

      const res = await patchEventApi(req, { params: Promise.resolve({ id: testEventId }) });
      expect(res.status).toBe(403);
    });

    it("enforces event assignment: Event Manager cannot access an unassigned event (403)", async () => {
      const req = new NextRequest(`http://localhost:3000/api/admin/events/${unassignedEventId}`, {
        method: "PATCH",
        headers: {
          "x-user-id": eventManagerUserId,
          "x-tenant-id": tenantId,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ name: "Updated Name" }),
      });

      const res = await patchEventApi(req, { params: Promise.resolve({ id: unassignedEventId }) });
      expect(res.status).toBe(403);
    });

    it("allows Admin to access all events in their tenant without explicit assignment", async () => {
      const allowed = await canAccessEvent(
        {
          userId: adminUserId,
          tenantId,
          role: "ADMIN",
          name: "Admin",
          email: "admin@picity.vn",
        },
        unassignedEventId
      );
      expect(allowed).toBe(true);
    });
  });

  // ---------------------------------------------------------------------------
  // 2. Strict Last-Admin Guard (§11, §15)
  // ---------------------------------------------------------------------------
  describe("2. Strict Last-Admin Guard (§11, §15)", () => {
    it("blocks downgrading the role of the last active Admin of a tenant (400)", async () => {
      await expect(
        updateTenantUser(tenantId, adminUserId, adminUserId, {
          role: "VIEWER",
        })
      ).rejects.toThrow(/Quản trị viên cuối cùng/);
    });

    it("blocks deactivating (locking) the last active Admin of a tenant (400)", async () => {
      await expect(
        updateTenantUser(tenantId, adminUserId, adminUserId, {
          isActive: false,
        })
      ).rejects.toThrow(/Quản trị viên cuối cùng/);
    });

    it("blocks deleting the last active Admin of a tenant (400)", async () => {
      await expect(deleteTenantUser(tenantId, adminUserId, adminUserId)).rejects.toThrow(
        /Quản trị viên cuối cùng/
      );
    });

    it("allows modifying the first Admin after adding a second active Admin", async () => {
      // 1. Create a second Admin (starts inactive with PENDING/FAILED invite until password set per §11.1)
      const secondAdmin = await createTenantUser(tenantId, adminUserId, {
        name: "Second Admin",
        email: `second-admin-${Date.now()}@picity.vn`,
        role: "ADMIN",
      });
      expect(secondAdmin.isActive).toBe(false);

      // Simulate invite accepted so second Admin becomes active
      await db
        .update(schema.users)
        .set({ inviteState: "ACCEPTED", isActive: true })
        .where(eq(schema.users.id, secondAdmin.id));

      // 2. Now the first Admin can be deactivated or downgraded safely
      const updatedFirst = await updateTenantUser(tenantId, secondAdmin.id, adminUserId, {
        isActive: false,
      });
      expect(updatedFirst.isActive).toBe(false);

      // Reactivate first admin and lock second admin (users with audit history are locked, not hard-deleted)
      await updateTenantUser(tenantId, secondAdmin.id, adminUserId, { isActive: true });
      const lockedSecond = await updateTenantUser(tenantId, adminUserId, secondAdmin.id, {
        isActive: false,
      });
      expect(lockedSecond.isActive).toBe(false);
    });
  });

  // ---------------------------------------------------------------------------
  // 3. SaaS Plan Limits (§17.9, §15)
  // ---------------------------------------------------------------------------
  describe("3. SaaS Plan Limits (§17.9, §15)", () => {
    it("returns correct default plan limits for INTERNAL, STANDARD, and PREMIUM (§17.9, Phase 2 v2 §2.2)", async () => {
      expect(getDefaultLimitsForPlan("INTERNAL").maxOpenEvents).toBe(Infinity);
      expect(getDefaultLimitsForPlan("STANDARD").maxOpenEvents).toBe(5);
      expect(getDefaultLimitsForPlan("STANDARD").maxUsers).toBe(10);
      expect(getDefaultLimitsForPlan("PREMIUM").maxOpenEvents).toBe(20);
      expect(getDefaultLimitsForPlan("PREMIUM").maxRegistrationsPerEvent).toBe(5000);
    });

    it("blocks opening more events than the plan allows (422 PLAN_EVENT_LIMIT)", async () => {
      // Temporarily change tenant plan to STANDARD with max 1 open event
      await db
        .update(schema.tenants)
        .set({
          plan: "STANDARD",
          planLimits: { maxOpenEvents: 1 },
        })
        .where(eq(schema.tenants.id, tenantId));

      // 1st event is opened
      await updateAdminEvent(tenantId, adminUserId, testEventId, { status: "OPEN" });

      // 2nd event attempts to open -> must be rejected with PLAN_EVENT_LIMIT
      await expect(
        updateAdminEvent(tenantId, adminUserId, unassignedEventId, { status: "OPEN" })
      ).rejects.toThrow(/hạn mức tối đa/);

      // Restore tenant plan to INTERNAL
      await db
        .update(schema.tenants)
        .set({
          plan: "INTERNAL",
          planLimits: null,
        })
        .where(eq(schema.tenants.id, tenantId));
    });

    it("blocks creating users beyond the plan user limit (422 PLAN_USER_LIMIT)", async () => {
      // Set planLimits.maxUsers to current count of active users
      const currentUsers = await listTenantUsers(tenantId);
      const activeCount = currentUsers.filter((u) => u.isActive).length;

      await db
        .update(schema.tenants)
        .set({
          plan: "STANDARD",
          planLimits: { maxUsers: activeCount },
        })
        .where(eq(schema.tenants.id, tenantId));

      await expect(
        createTenantUser(tenantId, adminUserId, {
          name: "Overlimit User",
          email: `overlimit-${Date.now()}@picity.vn`,
          role: "VIEWER",
        })
      ).rejects.toThrow(/hạn mức tối đa/);

      // Restore plan
      await db
        .update(schema.tenants)
        .set({
          plan: "INTERNAL",
          planLimits: null,
        })
        .where(eq(schema.tenants.id, tenantId));
    });

    it("calculates effective registration capacity = min(event.capacity, planLimit)", async () => {
      // STANDARD plan max registrations per event is 500 (Phase 2 Spec v2 §2.2)
      await db
        .update(schema.tenants)
        .set({ plan: "STANDARD", planLimits: null })
        .where(eq(schema.tenants.id, tenantId));

      // Event wants 5,000 capacity, but plan caps at 500
      const cap1 = await getEffectiveEventCapacity(tenantId, 5000);
      expect(cap1).toBe(500);

      // Event wants 300 capacity -> allowed 300
      const cap2 = await getEffectiveEventCapacity(tenantId, 300);
      expect(cap2).toBe(300);

      // Restore plan
      await db
        .update(schema.tenants)
        .set({ plan: "INTERNAL", planLimits: null })
        .where(eq(schema.tenants.id, tenantId));
    });
  });

  // ---------------------------------------------------------------------------
  // 4. Rate Limiting & Brute-force Protection (§12.2, §12.3, §15)
  // ---------------------------------------------------------------------------
  describe("4. Rate Limiting & Brute-force Protection (§12.2, §12.3, §15)", () => {
    beforeAll(() => {
      resetRateLimitStore();
    });

    it("enforces ticket public route rate limit (60 req / min / IP)", () => {
      const ipKey = "test-ticket-ip-1";
      for (let i = 0; i < 60; i++) {
        const check = checkRateLimit(ipKey, 60, 60);
        expect(check.allowed).toBe(true);
      }

      // 61st request exceeds rate limit
      const check61 = checkRateLimit(ipKey, 60, 60);
      expect(check61.allowed).toBe(false);
      expect(check61.remaining).toBe(0);
    });

    it("locks an account for 15 minutes after 5 failed login attempts (§12.3)", () => {
      const accountEmail = "target-user@picity.vn";

      // Attempts 1 to 4: not locked yet
      for (let i = 1; i <= 4; i++) {
        const res = recordFailedLogin(accountEmail);
        expect(res.locked).toBe(false);
        expect(res.attemptsLeft).toBe(5 - i);
      }

      // Attempt 5: triggers lockout
      const res5 = recordFailedLogin(accountEmail);
      expect(res5.locked).toBe(true);
      expect(res5.attemptsLeft).toBe(0);
      expect(res5.unlockAt).toBeDefined();

      // Subsequent check confirms account is locked
      const status = isAccountLocked(accountEmail);
      expect(status.locked).toBe(true);

      // Reset on success
      resetFailedLogins(accountEmail);
      expect(isAccountLocked(accountEmail).locked).toBe(false);
    });
  });

  // ---------------------------------------------------------------------------
  // 5. Hard Delete for Registrations (§12.4, §15)
  // ---------------------------------------------------------------------------
  describe("5. Hard Delete for Registrations (§12.4, §15)", () => {
    it("completely deletes registration, ticket, consents, deliveries and logs audit entry", async () => {
      // 1. Register a test attendee
      const [agency] = await db
        .select()
        .from(schema.agencies)
        .where(eq(schema.agencies.eventId, testEventId))
        .limit(1);

      const [attendeeType] = await db
        .select()
        .from(schema.attendeeTypes)
        .where(eq(schema.attendeeTypes.eventId, testEventId))
        .limit(1);

      const regResult = await registerAttendee(
        testEventSlug,
        {
          fullName: "Delete Test Attendee",
          phone: "0901999888",
          email: "deleteme@picity.vn",
          agencyId: agency.id,
          attendeeTypeId: attendeeType.id,
          consents: [{ purposeKey: "PRIVACY_POLICY", granted: true }],
        },
        { skipApproval: true, isTest: true }
      );

      expect(regResult.success).toBe(true);
      const regId = (regResult as any).registrationId;

      // Verify ticketCode was generated
      const [regBefore] = await db
        .select()
        .from(schema.registrations)
        .where(eq(schema.registrations.id, regId));
      expect(regBefore).toBeDefined();
      expect(regBefore.ticketCode).toBeDefined();

      // 2. Perform hard delete
      const delResult = await hardDeleteRegistration(tenantId, adminUserId, regId);
      expect(delResult.success).toBe(true);

      // 3. Verify records completely removed
      const regAfter = await db
        .select()
        .from(schema.registrations)
        .where(eq(schema.registrations.id, regId));
      expect(regAfter.length).toBe(0);

      // 4. Verify irreversible audit log entry was recorded
      const auditEntries = await listAuditLogs({
        tenantId,
        entityType: "registration",
        action: "registration.delete",
      });

      expect(auditEntries.length).toBeGreaterThan(0);
      expect(auditEntries[0].entityId).toBe(regId);
    });
  });

  // ---------------------------------------------------------------------------
  // 6. XSS Injection Prevention (§12.1, §15)
  // ---------------------------------------------------------------------------
  describe("6. XSS Injection Prevention (§12.1, §15)", () => {
    it("escapes malicious script tags and onerror vectors in HTML templates", () => {
      const maliciousName = "<script>alert('xss-name')</script>";
      const maliciousAgency = `"><img src=x onerror=alert('xss-agency')>`;

      const escapedName = escapeHtml(maliciousName);
      expect(escapedName).toBe("&lt;script&gt;alert(&#039;xss-name&#039;)&lt;/script&gt;");
      expect(escapedName).not.toContain("<script>");

      const escapedAgency = escapeHtml(maliciousAgency);
      expect(escapedAgency).toBe("&quot;&gt;&lt;img src=x onerror=alert(&#039;xss-agency&#039;)&gt;");
      expect(escapedAgency).not.toContain("<img");
    });

    it("safely interpolates user variables in emails without raw script execution", () => {
      const vars = {
        fullName: "<script>alert(1)</script>",
        eventName: 'Picity Sky "Park" Launch',
        eventDateTime: "08:00 — 12/12/2026",
        eventLocation: '><svg onload=alert("location")>',
        ticketCode: "PCT-XSS99",
      };

      const email = composeInvitationEmail(vars, Buffer.from("dummy-png"));
      expect(email.html).not.toContain("<script>alert(1)</script>");
      expect(email.html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
      expect(email.html).not.toContain('<svg onload=alert("location")>');
      expect(email.html).toContain("&gt;&lt;svg onload=alert(&quot;location&quot;)&gt;");
    });
  });

  // ---------------------------------------------------------------------------
  // 7. Forbidden Strings & Secret Isolation (§12.2, §15, AGENTS.md)
  // ---------------------------------------------------------------------------
  describe("7. Forbidden Strings & Secret Isolation (§12.2, §15, AGENTS.md)", () => {
    it("does not leak secrets or passwords in settings API responses", async () => {
      const req = new NextRequest("http://localhost:3000/api/admin/settings/email", {
        headers: {
          "x-user-id": adminUserId,
          "x-tenant-id": tenantId,
        },
      });

      const res = await getEmailSettingsApi(req);
      expect(res.status).toBe(200);
      const json = await res.json();

      // Ensure no raw passwords or api keys are returned
      expect(json.settings.smtpPass).toBeUndefined();
      expect(json.settings.apiKey).toBeUndefined();
      expect(typeof json.settings.hasApiKey === "boolean").toBe(true);
    });

    it("confirms zero forbidden channels ('zalo', 'mini app', 'zns', 'oa id') in API responses", async () => {
      const req = new NextRequest(`http://localhost:3000/api/admin/events/${testEventId}`, {
        headers: {
          "x-user-id": adminUserId,
          "x-tenant-id": tenantId,
        },
      });

      const res = await patchEventApi(req, { params: Promise.resolve({ id: testEventId }) });
      const text = await res.text();

      const forbiddenRegex = /zalo|mini app|zns|oa id/i;
      expect(forbiddenRegex.test(text)).toBe(false);
    });
  });

  // ---------------------------------------------------------------------------
  // 8. Authentication & Check-in RBAC Enforcement (§11, §12, T8)
  // ---------------------------------------------------------------------------
  describe("8. Authentication & Check-in RBAC Enforcement (§11, §12, T8)", () => {
    it("rejects unauthenticated requests to Admin and Check-in APIs with 401", async () => {
      const adminReq = new NextRequest("http://localhost:3000/api/admin/users");
      const adminRes = await getUsersApi(adminReq);
      expect(adminRes.status).toBe(401);

      const checkinReq = new NextRequest("http://localhost:3000/api/checkin/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ eventId: testEventId, ticketCode: "PCT-TEST1" }),
      });
      const checkinRes = await verifyCheckinApi(checkinReq);
      expect(checkinRes.status).toBe(401);
    });

    it("rejects Viewer and unassigned Receptionist from check-in verify API with 403", async () => {
      const viewerReq = new NextRequest("http://localhost:3000/api/checkin/verify", {
        method: "POST",
        headers: {
          "x-user-id": viewerUserId,
          "x-tenant-id": tenantId,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ eventId: testEventId, ticketCode: "PCT-TEST1" }),
      });
      const viewerRes = await verifyCheckinApi(viewerReq);
      expect(viewerRes.status).toBe(403);

      const unassignedReq = new NextRequest("http://localhost:3000/api/checkin/verify", {
        method: "POST",
        headers: {
          "x-user-id": receptionistUserId,
          "x-tenant-id": tenantId,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ eventId: unassignedEventId, ticketCode: "PCT-TEST1" }),
      });
      const unassignedRes = await verifyCheckinApi(unassignedReq);
      expect(unassignedRes.status).toBe(403);
    });
  });

  // ---------------------------------------------------------------------------
  // 9. Event-Level RBAC Enforcement across all 8 Admin Event Routes (#3)
  // ---------------------------------------------------------------------------
  describe("9. Event-Level RBAC across all 8 Admin Event Routes (#3)", () => {
    it("blocks unassigned EVENT_MANAGER with 403 on all 8 event sub-routes", async () => {
      const headers = {
        "x-user-id": eventManagerUserId,
        "x-tenant-id": tenantId,
        "Content-Type": "application/json",
      };
      const params = Promise.resolve({ id: unassignedEventId });

      const r1 = await getAttendeeTypesApi(
        new NextRequest(`http://localhost:3000/api/admin/events/${unassignedEventId}/attendee-types`, { headers }),
        { params }
      );
      expect(r1.status).toBe(403);

      const r2 = await cloneEventApi(
        new NextRequest(`http://localhost:3000/api/admin/events/${unassignedEventId}/clone`, {
          method: "POST",
          headers,
          body: JSON.stringify({ name: "Clone", startsAt: new Date().toISOString(), endsAt: new Date().toISOString() }),
        }),
        { params }
      );
      expect(r2.status).toBe(403);

      const r3 = await dryRunEventApi(
        new NextRequest(`http://localhost:3000/api/admin/events/${unassignedEventId}/dry-run`, {
          method: "POST",
          headers,
        }),
        { params }
      );
      expect(r3.status).toBe(403);

      const r4 = await getIntegrationApi(
        new NextRequest(`http://localhost:3000/api/admin/events/${unassignedEventId}/integration`, { headers }),
        { params }
      );
      expect(r4.status).toBe(403);

      const r5 = await getInvitesApi(
        new NextRequest(`http://localhost:3000/api/admin/events/${unassignedEventId}/invites`, { headers }),
        { params }
      );
      expect(r5.status).toBe(403);

      const r6 = await importInvitesApi(
        new NextRequest(`http://localhost:3000/api/admin/events/${unassignedEventId}/invites/import`, {
          method: "POST",
          headers: { "x-user-id": eventManagerUserId, "x-tenant-id": tenantId },
        }),
        { params }
      );
      expect(r6.status).toBe(403);

      const r7 = await getStatsApi(
        new NextRequest(`http://localhost:3000/api/admin/events/${unassignedEventId}/stats`, { headers }),
        { params }
      );
      expect(r7.status).toBe(403);

      const r8 = await getTimeSlotsApi(
        new NextRequest(`http://localhost:3000/api/admin/events/${unassignedEventId}/time-slots`, { headers }),
        { params }
      );
      expect(r8.status).toBe(403);

      // Non-ADMIN cannot PATCH integration even on assigned event
      const rPatchAssigned = await patchIntegrationApi(
        new NextRequest(`http://localhost:3000/api/admin/events/${testEventId}/integration`, {
          method: "PATCH",
          headers,
          body: JSON.stringify({ enabled: false }),
        }),
        { params: Promise.resolve({ id: testEventId }) }
      );
      expect(rPatchAssigned.status).toBe(403);
    });

    it("ignores x-user-id and x-tenant-id headers when NODE_ENV is NOT 'test' (§11, §12)", async () => {
      const originalEnv = process.env.NODE_ENV;
      try {
        // Temporarily simulate production runtime
        (process.env as any).NODE_ENV = "production";

        const forgedReq = new NextRequest("http://localhost:3000/api/admin/users", {
          headers: {
            "x-user-id": adminUserId,
            "x-tenant-id": tenantId,
          },
        });

        const res = await getUsersApi(forgedReq);
        // Header spoofing must be completely ignored outside test -> returns 401 UNAUTHORIZED
        expect(res.status).toBe(401);
        const json = await res.json();
        expect(json.code).toBe("UNAUTHORIZED");
      } finally {
        (process.env as any).NODE_ENV = originalEnv;
      }
    });
  });
});
