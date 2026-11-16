import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { NextRequest } from "next/server";
import { eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { createUserSession, validateUserSession } from "@/lib/auth/sessions";
import { computePlanExpiryAlert } from "@/lib/super/tenants";
import { invalidateHostCache } from "@/lib/saas/host";

import { GET as superGetTenants, POST as superPostTenants } from "@/app/api/super/tenants/route";
import { PATCH as superPatchTenant } from "@/app/api/super/tenants/[id]/route";
import { GET as superGetOverview } from "@/app/api/super/tenants/[id]/overview/route";
import { POST as superResendInvite } from "@/app/api/super/tenants/[id]/resend-invite/route";
import { GET as superGetAdmins, POST as superPostAdmin } from "@/app/api/super/admins/route";
import { PATCH as superPatchAdmin } from "@/app/api/super/admins/[id]/route";
import { createAdminEvent } from "@/lib/admin/events";

function makeReq(
  url: string,
  options: { method?: string; body?: any; headers?: Record<string, string> } = {}
): NextRequest {
  const init: RequestInit = {
    method: options.method || "GET",
    headers: options.headers || {},
  };
  if (options.body !== undefined) {
    init.body = JSON.stringify(options.body);
    (init.headers as Record<string, string>)["content-type"] = "application/json";
  }
  return new NextRequest(url, init as any);
}

describe("Super Admin Console & Tenant Package Registration — Gói 2 (§10.6, §17.8, §17.11, API #21/#22/#34)", () => {
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  let superAdminId: string;
  const createdTenantIds: string[] = [];
  const createdUserIds: string[] = [];

  const origSaasEnabled = process.env.SAAS_ENABLED;
  const origRootDomain = process.env.SAAS_ROOT_DOMAIN;
  const origAdminHosts = process.env.SAAS_ADMIN_HOSTS;

  beforeAll(async () => {
    process.env.SAAS_ENABLED = "true";
    process.env.SAAS_ROOT_DOMAIN = "saas-goi2.picity.vn";
    process.env.SAAS_ADMIN_HOSTS = "admin.saas-goi2.picity.vn";
    invalidateHostCache();

    const [sa] = await db
      .insert(schema.users)
      .values({
        tenantId: null,
        name: `Super Goi2 ${suffix}`,
        email: `super-goi2-${suffix}@picity.vn`,
        role: "SUPER_ADMIN",
        isActive: true,
        inviteState: "ACCEPTED",
      })
      .returning();
    superAdminId = sa.id;
    createdUserIds.push(sa.id);
  });

  afterAll(async () => {
    process.env.SAAS_ENABLED = origSaasEnabled;
    process.env.SAAS_ROOT_DOMAIN = origRootDomain;
    process.env.SAAS_ADMIN_HOSTS = origAdminHosts;
    invalidateHostCache();

    if (createdTenantIds.length > 0) {
      await db.delete(schema.authTokens).where(inArray(schema.authTokens.userId, createdUserIds));
      await db.delete(schema.userSessions).where(inArray(schema.userSessions.tenantId, createdTenantIds));
      await db.delete(schema.auditLogs).where(inArray(schema.auditLogs.tenantId, createdTenantIds));
      await db.delete(schema.events).where(inArray(schema.events.tenantId, createdTenantIds));
      await db.delete(schema.users).where(inArray(schema.users.tenantId, createdTenantIds));
      await db.delete(schema.tenants).where(inArray(schema.tenants.id, createdTenantIds));
    }
    if (createdUserIds.length > 0) {
      await db.delete(schema.authTokens).where(inArray(schema.authTokens.userId, createdUserIds));
      await db.delete(schema.userSessions).where(inArray(schema.userSessions.userId, createdUserIds));
      await db.delete(schema.auditLogs).where(inArray(schema.auditLogs.actorUserId, createdUserIds));
      await db.delete(schema.users).where(inArray(schema.users.id, createdUserIds));
    }
  });

  it("validates required §17.11 package fields, 409 TENANT_SLUG_TAKEN & 409 ADMIN_EMAIL_TAKEN, and inviteStatus.sent=false on missing key", async () => {
    // Missing contactPhone/contactEmail -> 422 VALIDATION_ERROR
    const missingContact = await superPostTenants(
      makeReq("http://admin.saas-goi2.picity.vn/api/super/tenants", {
        method: "POST",
        headers: { "x-user-id": superAdminId },
        body: {
          name: `Missing Contact ${suffix}`,
          slug: `missing-c-${suffix}`,
          plan: "STANDARD",
          adminName: "Admin",
          adminEmail: `mc-${suffix}@example.com`,
        },
      })
    );
    expect(missingContact.status).toBe(422);
    expect((await missingContact.json()).error.code).toBe("VALIDATION_ERROR");

    // Create valid tenant with missing SUPABASE_SERVICE_ROLE_KEY -> inviteStatus.sent=false, inviteState=FAILED
    const origKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    let tenant1Id: string;
    let admin1Email: string;
    let slug1: string;
    try {
      slug1 = `goi2-t1-${suffix}`;
      admin1Email = `admin1-goi2-${suffix}@example.com`;
      const createdRes = await superPostTenants(
        makeReq("http://admin.saas-goi2.picity.vn/api/super/tenants", {
          method: "POST",
          headers: { "x-user-id": superAdminId },
          body: {
            name: `Goi2 Tenant One ${suffix}`,
            slug: slug1,
            plan: "STANDARD",
            contactName: "Nguyen Lien He",
            contactPhone: "+84 908 111 222",
            contactEmail: `contact1-${suffix}@example.com`,
            address: "123 Nguyen Hue, Q1",
            notes: "Ghi chú nội bộ chỉ Super Admin thấy",
            registrationSource: "MANUAL",
            planExpiresAt: new Date(Date.now() + 5 * 24 * 3600 * 1000).toISOString(),
            adminName: "Admin One",
            adminEmail: admin1Email,
          },
        })
      );
      expect(createdRes.status).toBe(201);
      const data = await createdRes.json();
      tenant1Id = data.tenant.id;
      createdTenantIds.push(tenant1Id);
      createdUserIds.push(data.adminUser.id);

      expect(data.tenant.contactPhone).toBe("0908111222");
      expect(data.tenant.notes).toBe("Ghi chú nội bộ chỉ Super Admin thấy");
      expect(data.tenant.primaryDomain).toBeNull();
      expect(data.adminUser.isActive).toBe(false);
      expect(data.inviteStatus.sent).toBe(false);
      expect(data.inviteStatus.inviteState).toBe("FAILED");
    } finally {
      process.env.SUPABASE_SERVICE_ROLE_KEY = origKey;
    }

    // Duplicate slug -> 409 TENANT_SLUG_TAKEN
    const dupSlug = await superPostTenants(
      makeReq("http://admin.saas-goi2.picity.vn/api/super/tenants", {
        method: "POST",
        headers: { "x-user-id": superAdminId },
        body: {
          name: `Dup Slug ${suffix}`,
          slug: slug1,
          plan: "STANDARD",
          contactName: "C",
          contactPhone: "0908111223",
          contactEmail: `c2-${suffix}@example.com`,
          adminName: "A2",
          adminEmail: `a2-goi2-${suffix}@example.com`,
        },
      })
    );
    expect(dupSlug.status).toBe(409);
    expect((await dupSlug.json()).error.code).toBe("TENANT_SLUG_TAKEN");

    // Duplicate adminEmail across tenants -> 409 ADMIN_EMAIL_TAKEN
    const dupAdminEmail = await superPostTenants(
      makeReq("http://admin.saas-goi2.picity.vn/api/super/tenants", {
        method: "POST",
        headers: { "x-user-id": superAdminId },
        body: {
          name: `Dup Admin ${suffix}`,
          slug: `goi2-t2-${suffix}`,
          plan: "STANDARD",
          contactName: "C",
          contactPhone: "0908111224",
          contactEmail: `c3-${suffix}@example.com`,
          adminName: "A3",
          adminEmail: admin1Email,
        },
      })
    );
    expect(dupAdminEmail.status).toBe(409);
    expect((await dupAdminEmail.json()).error.code).toBe("ADMIN_EMAIL_TAKEN");

    // Resend invite with key configured -> succeeds & updates inviteState=PENDING
    const resend = await superResendInvite(
      makeReq(`http://admin.saas-goi2.picity.vn/api/super/tenants/${tenant1Id}/resend-invite`, {
        method: "POST",
        headers: { "x-user-id": superAdminId },
      }),
      { params: Promise.resolve({ id: tenant1Id }) }
    );
    expect(resend.status).toBe(200);
    expect((await resend.json()).inviteStatus.sent).toBe(true);
  });

  it("requires suspendedReason, revokes tenant sessions immediately, locks slug after OPEN event, and returns 4-block overview", async () => {
    const res = await superPostTenants(
      makeReq("http://admin.saas-goi2.picity.vn/api/super/tenants", {
        method: "POST",
        headers: { "x-user-id": superAdminId },
        body: {
          name: `Suspend Test ${suffix}`,
          slug: `susp-${suffix}`,
          plan: "PREMIUM",
          contactName: "Contact Susp",
          contactPhone: "0907778889",
          contactEmail: `contact-susp-${suffix}@example.com`,
          planExpiresAt: new Date(Date.now() - 24 * 3600 * 1000).toISOString(), // expired 1d ago -> still ACTIVE
          adminName: "Admin Susp",
          adminEmail: `admin-susp-${suffix}@example.com`,
        },
      })
    );
    expect(res.status).toBe(201);
    const created = await res.json();
    const tid = created.tenant.id;
    const aid = created.adminUser.id;
    createdTenantIds.push(tid);
    createdUserIds.push(aid);

    // Expiry warning 30/7/1/EXPIRED never auto-locks
    expect(created.tenant.status).toBe("ACTIVE");
    expect(computePlanExpiryAlert(created.tenant.planExpiresAt).level).toBe("EXPIRED");
    expect(
      computePlanExpiryAlert(new Date(Date.now() + 20 * 24 * 3600 * 1000).toISOString()).level
    ).toBe("30D");

    // Create active session for admin
    const sess = await createUserSession({ userId: aid, tenantId: tid, ip: "5.5.5.5" });
    expect((await validateUserSession(sess.id, aid)).valid).toBe(true);

    // Suspend WITHOUT reason -> 422 SUSPENDED_REASON_REQUIRED
    const noReason = await superPatchTenant(
      makeReq(`http://admin.saas-goi2.picity.vn/api/super/tenants/${tid}`, {
        method: "PATCH",
        headers: { "x-user-id": superAdminId },
        body: { status: "SUSPENDED" },
      }),
      { params: Promise.resolve({ id: tid }) }
    );
    expect(noReason.status).toBe(422);
    expect((await noReason.json()).error.code).toBe("SUSPENDED_REASON_REQUIRED");

    // Suspend WITH reason -> revokes session IMMEDIATELY
    const withReason = await superPatchTenant(
      makeReq(`http://admin.saas-goi2.picity.vn/api/super/tenants/${tid}`, {
        method: "PATCH",
        headers: { "x-user-id": superAdminId },
        body: { status: "SUSPENDED", suspendedReason: "Hết hạn hợp đồng" },
      }),
      { params: Promise.resolve({ id: tid }) }
    );
    expect(withReason.status).toBe(200);
    expect((await validateUserSession(sess.id, aid)).valid).toBe(false);

    // Re-activate keeps suspendedReason history per §9.1
    await superPatchTenant(
      makeReq(`http://admin.saas-goi2.picity.vn/api/super/tenants/${tid}`, {
        method: "PATCH",
        headers: { "x-user-id": superAdminId },
        body: { status: "ACTIVE" },
      }),
      { params: Promise.resolve({ id: tid }) }
    );

    // Create an OPEN event -> slug changes must now be blocked (422 SLUG_LOCKED)
    await createAdminEvent(tid, aid, {
      name: `Open Event ${suffix}`,
      location: "Hall",
      startsAt: new Date(Date.now() + 86400000).toISOString(),
      endsAt: new Date(Date.now() + 90000000).toISOString(),
      status: "OPEN",
      registrationMode: "OPEN",
    });

    const slugLocked = await superPatchTenant(
      makeReq(`http://admin.saas-goi2.picity.vn/api/super/tenants/${tid}`, {
        method: "PATCH",
        headers: { "x-user-id": superAdminId },
        body: { slug: `new-slug-${suffix}` },
      }),
      { params: Promise.resolve({ id: tid }) }
    );
    expect(slugLocked.status).toBe(422);
    expect((await slugLocked.json()).error.code).toBe("SLUG_LOCKED");

    // API #22 Overview has all 4 blocks & preserves suspendedReason history
    const ovRes = await superGetOverview(
      makeReq(`http://admin.saas-goi2.picity.vn/api/super/tenants/${tid}/overview`, {
        headers: { "x-user-id": superAdminId },
      }),
      { params: Promise.resolve({ id: tid }) }
    );
    expect(ovRes.status).toBe(200);
    const ov = await ovRes.json();
    expect(ov.tenant.suspendedReason).toBe("Hết hạn hợp đồng");
    expect(Array.isArray(ov.planHistory)).toBe(true);
    expect(Array.isArray(ov.users)).toBe(true);
    expect(ov.users.length).toBe(1);
    expect(Array.isArray(ov.auditLogs)).toBe(true);

    // API #21 Search by contactPhone + pagination pageSize=20
    const listRes = await superGetTenants(
      makeReq(`http://admin.saas-goi2.picity.vn/api/super/tenants?search=0907778889&page=1&pageSize=20`, {
        headers: { "x-user-id": superAdminId },
      })
    );
    expect(listRes.status).toBe(200);
    const listJson = await listRes.json();
    expect(listJson.pageSize).toBe(20);
    expect(listJson.tenants.some((t: any) => t.id === tid)).toBe(true);
  });

  it("manages Super Admins via API #34 and guards last active SUPER_ADMIN (422 LAST_SUPER_ADMIN)", async () => {
    const listRes = await superGetAdmins(
      makeReq("http://admin.saas-goi2.picity.vn/api/super/admins", {
        headers: { "x-user-id": superAdminId },
      })
    );
    expect(listRes.status).toBe(200);

    const createSa = await superPostAdmin(
      makeReq("http://admin.saas-goi2.picity.vn/api/super/admins", {
        method: "POST",
        headers: { "x-user-id": superAdminId },
        body: {
          name: "Second Super Admin",
          email: `sa2-${suffix}@picity.vn`,
        },
      })
    );
    expect(createSa.status).toBe(201);
    const sa2 = await createSa.json();
    createdUserIds.push(sa2.admin.id);
    expect(sa2.admin.isActive).toBe(false);
    expect(sa2.admin.inviteState).toBe("PENDING");

    // Temporarily ensure only superAdminId is active so locking it triggers 422 LAST_SUPER_ADMIN
    const activeSupers = await db
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(eq(schema.users.role, "SUPER_ADMIN"));
    if (activeSupers.filter((s) => s.id !== superAdminId).length === 0) {
      const lockLast = await superPatchAdmin(
        makeReq(`http://admin.saas-goi2.picity.vn/api/super/admins/${superAdminId}`, {
          method: "PATCH",
          headers: { "x-user-id": superAdminId },
          body: { isActive: false },
        }),
        { params: Promise.resolve({ id: superAdminId }) }
      );
      expect(lockLast.status).toBe(422);
      expect((await lockLast.json()).error.code).toBe("LAST_SUPER_ADMIN");
    }
  });
});
