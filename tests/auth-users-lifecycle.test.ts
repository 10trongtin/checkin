import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { NextRequest } from "next/server";
import { and, eq, inArray, isNull, like } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { createUserSession, validateUserSession } from "@/lib/auth/sessions";
import { checkUserLockoutByEmail, recordUserFailedLoginByEmail } from "@/lib/auth/lockout";
import { hashAuthToken, issueAuthToken } from "@/lib/auth/tokens";
import { getSessionUser } from "@/lib/auth/context";

import { GET as getUsersApi, POST as postUsersApi } from "@/app/api/admin/users/route";
import {
  GET as getUserDetailApi,
  PATCH as patchUserApi,
  DELETE as deleteUserApi,
} from "@/app/api/admin/users/[id]/route";
import { POST as resendInviteApi } from "@/app/api/admin/users/[id]/resend-invite/route";
import { POST as adminResetPwApi } from "@/app/api/admin/users/[id]/reset-password/route";
import { POST as unlockUserApi } from "@/app/api/admin/users/[id]/unlock/route";
import { POST as forgotPasswordApi } from "@/app/api/auth/forgot-password/route";
import {
  GET as checkResetTokenApi,
  POST as resetPasswordApi,
} from "@/app/api/auth/reset-password/route";
import { GET as getMeApi, PATCH as patchMeApi } from "@/app/api/auth/me/route";
import { GET as getSessionsApi, DELETE as deleteSessionsApi } from "@/app/api/auth/sessions/route";

function makeReq(
  url: string,
  options: {
    method?: string;
    body?: any;
    headers?: Record<string, string>;
  } = {}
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

describe("User Lifecycle, Invite 48h, Forgot/Reset Password & Sessions (API #16, #35, #36)", () => {
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  let tenantId: string;
  let adminUserId: string;
  const createdUserIds: string[] = [];
  const rateKeysToClean: string[] = [];

  beforeAll(async () => {
    const [tenant] = await db
      .insert(schema.tenants)
      .values({
        name: `Auth Lifecycle Tenant ${suffix}`,
        slug: `auth-t-${suffix}`,
        plan: "STANDARD",
        contactName: "Test Contact",
        contactPhone: "0901234567",
        contactEmail: `contact-${suffix}@picity.vn`,
      })
      .returning();
    tenantId = tenant.id;

    const [admin] = await db
      .insert(schema.users)
      .values({
        tenantId,
        name: "Primary Admin",
        email: `admin-auth-${suffix}@picity.vn`,
        role: "ADMIN",
        isActive: true,
        inviteState: "ACCEPTED",
      })
      .returning();
    adminUserId = admin.id;
    createdUserIds.push(admin.id);
  });

  afterAll(async () => {
    if (rateKeysToClean.length > 0) {
      await db
        .delete(schema.authRateLimits)
        .where(inArray(schema.authRateLimits.key, rateKeysToClean));
    }
    if (createdUserIds.length > 0) {
      await db.delete(schema.authTokens).where(inArray(schema.authTokens.userId, createdUserIds));
      await db.delete(schema.userSessions).where(inArray(schema.userSessions.userId, createdUserIds));
    }
    if (tenantId) {
      await db.delete(schema.auditLogs).where(eq(schema.auditLogs.tenantId, tenantId));
      await db.delete(schema.eventAssignments).where(eq(schema.eventAssignments.tenantId, tenantId));
      await db.delete(schema.users).where(eq(schema.users.tenantId, tenantId));
      await db.delete(schema.tenants).where(eq(schema.tenants.id, tenantId));
    }
  });

  it("sets inviteState=FAILED when SUPABASE_SERVICE_ROLE_KEY is missing (never fakes sent=true)", async () => {
    const origKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    try {
      const email = `fail-invite-${suffix}@picity.vn`;
      const res = await postUsersApi(
        makeReq("http://localhost:3000/api/admin/users", {
          method: "POST",
          headers: { "x-user-id": adminUserId, "x-tenant-id": tenantId },
          body: {
            name: "No Key Invite",
            email,
            phone: "+84 902 345 678",
            role: "RECEPTIONIST",
          },
        })
      );
      expect(res.status).toBe(201);
      const json = await res.json();
      createdUserIds.push(json.user.id);
      expect(json.inviteStatus.sent).toBe(false);
      expect(json.inviteStatus.inviteState).toBe("FAILED");
      expect(json.user.isActive).toBe(false);
      expect(json.user.phone).toBe("0902345678");
    } finally {
      process.env.SUPABASE_SERVICE_ROLE_KEY = origKey;
    }
  });

  it("creates user via 48h invite, invalidates old invite on resend, rejects weak password, and activates on accept", async () => {
    const origKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    process.env.SUPABASE_SERVICE_ROLE_KEY = origKey || "test-service-role-key";
    try {
      const email = `invite-ok-${suffix}@picity.vn`;
      const createRes = await postUsersApi(
        makeReq("http://localhost:3000/api/admin/users", {
          method: "POST",
          headers: { "x-user-id": adminUserId, "x-tenant-id": tenantId },
          body: {
            name: "Invited Staff",
            email,
            phone: "0903334445",
            role: "EVENT_MANAGER",
          },
        })
      );
      expect(createRes.status).toBe(201);
      const created = await createRes.json();
      const userId = created.user.id;
      createdUserIds.push(userId);
      expect(created.inviteStatus.sent).toBe(true);
      expect(created.user.inviteState).toBe("PENDING");
      expect(created.user.isActive).toBe(false);

      // Duplicate email rejected with 409 USER_EMAIL_TAKEN
      const dupRes = await postUsersApi(
        makeReq("http://localhost:3000/api/admin/users", {
          method: "POST",
          headers: { "x-user-id": adminUserId, "x-tenant-id": tenantId },
          body: { name: "Dup", email, role: "VIEWER" },
        })
      );
      expect(dupRes.status).toBe(409);
      const dupJson = await dupRes.json();
      expect(dupJson.code).toBe("USER_EMAIL_TAKEN");

      // Pending user cannot use forgot-password (§12.3)
      const forgotPendingIp = "10.0.0.51";
      rateKeysToClean.push(`forgot:ip:${forgotPendingIp}`, `forgot:email:${email}`);
      const forgotPending = await forgotPasswordApi(
        makeReq("http://localhost:3000/api/auth/forgot-password", {
          method: "POST",
          headers: { "x-forwarded-for": forgotPendingIp },
          body: { email },
        })
      );
      expect(forgotPending.status).toBe(200);
      const resetTokensBefore = await db
        .select()
        .from(schema.authTokens)
        .where(
          and(
            eq(schema.authTokens.userId, userId),
            eq(schema.authTokens.purpose, "PASSWORD_RESET")
          )
        );
      expect(resetTokensBefore.length).toBe(0);

      // Issue known old invite token, then call resend-invite -> old token must be revoked!
      const oldToken = await issueAuthToken({
        userId,
        purpose: "INVITE",
        ttlHours: 48,
      });

      const resendRes = await resendInviteApi(
        makeReq(`http://localhost:3000/api/admin/users/${userId}/resend-invite`, {
          method: "POST",
          headers: { "x-user-id": adminUserId, "x-tenant-id": tenantId },
        }),
        { params: Promise.resolve({ id: userId }) }
      );
      expect(resendRes.status).toBe(200);

      const oldCheck = await checkResetTokenApi(
        makeReq(
          `http://localhost:3000/api/auth/reset-password?token=${encodeURIComponent(
            oldToken.rawToken
          )}`
        )
      );
      expect((await oldCheck.json()).valid).toBe(false);

      // Issue a fresh invite token to test acceptance end-to-end
      const validInvite = await issueAuthToken({
        userId,
        purpose: "INVITE",
        ttlHours: 48,
      });

      // Weak password rejected (422 WEAK_PASSWORD) WITHOUT consuming the token
      const weakRes = await resetPasswordApi(
        makeReq("http://localhost:3000/api/auth/reset-password", {
          method: "POST",
          body: {
            token: validInvite.rawToken,
            newPassword: "short",
            mode: "invite",
          },
        })
      );
      expect(weakRes.status).toBe(422);
      expect((await weakRes.json()).error.code).toBe("WEAK_PASSWORD");

      // Strong password succeeds, activates user, sets inviteState=ACCEPTED
      const okRes = await resetPasswordApi(
        makeReq("http://localhost:3000/api/auth/reset-password", {
          method: "POST",
          body: {
            token: validInvite.rawToken,
            newPassword: "StrongPassword123",
            mode: "invite",
          },
        })
      );
      expect(okRes.status).toBe(200);

      const [acceptedUser] = await db
        .select()
        .from(schema.users)
        .where(eq(schema.users.id, userId))
        .limit(1);
      expect(acceptedUser.inviteState).toBe("ACCEPTED");
      expect(acceptedUser.isActive).toBe(true);
      expect(acceptedUser.passwordChangedAt).not.toBeNull();

      // Reusing same token fails (single-use)
      const reuseRes = await resetPasswordApi(
        makeReq("http://localhost:3000/api/auth/reset-password", {
          method: "POST",
          body: {
            token: validInvite.rawToken,
            newPassword: "AnotherPassword123",
            mode: "invite",
          },
        })
      );
      expect(reuseRes.status).toBe(422);
      expect((await reuseRes.json()).error.code).toBe("RESET_TOKEN_INVALID");
    } finally {
      process.env.SUPABASE_SERVICE_ROLE_KEY = origKey;
    }
  });

  it("enforces self-lock guard, 422 LAST_TENANT_ADMIN, 405 no hard-delete, immediate session revocation & unlock", async () => {
    const [staff] = await db
      .insert(schema.users)
      .values({
        tenantId,
        name: "Active Staff",
        email: `staff-lock-${suffix}@picity.vn`,
        role: "VIEWER",
        isActive: true,
        inviteState: "ACCEPTED",
      })
      .returning();
    createdUserIds.push(staff.id);

    // Last-Admin downgrade blocked with 422 LAST_TENANT_ADMIN
    const downgradeLastAdmin = await patchUserApi(
      makeReq(`http://localhost:3000/api/admin/users/${adminUserId}`, {
        method: "PATCH",
        headers: { "x-user-id": adminUserId, "x-tenant-id": tenantId },
        body: { role: "VIEWER" },
      }),
      { params: Promise.resolve({ id: adminUserId }) }
    );
    expect(downgradeLastAdmin.status).toBe(422);
    expect((await downgradeLastAdmin.json()).code).toBe("LAST_TENANT_ADMIN");

    // Create 2nd active Admin -> Admin still cannot lock themselves (422 CANNOT_LOCK_SELF)
    const [secondAdmin] = await db
      .insert(schema.users)
      .values({
        tenantId,
        name: "Second Active Admin",
        email: `admin2-lock-${suffix}@picity.vn`,
        role: "ADMIN",
        isActive: true,
        inviteState: "ACCEPTED",
      })
      .returning();
    createdUserIds.push(secondAdmin.id);

    const selfLock = await patchUserApi(
      makeReq(`http://localhost:3000/api/admin/users/${adminUserId}`, {
        method: "PATCH",
        headers: { "x-user-id": adminUserId, "x-tenant-id": tenantId },
        body: { isActive: false },
      }),
      { params: Promise.resolve({ id: adminUserId }) }
    );
    expect(selfLock.status).toBe(422);
    expect((await selfLock.json()).code).toBe("CANNOT_LOCK_SELF");

    // HTTP DELETE hard delete disabled (405)
    const delRes = await deleteUserApi(
      makeReq(`http://localhost:3000/api/admin/users/${staff.id}`, {
        method: "DELETE",
        headers: { "x-user-id": adminUserId, "x-tenant-id": tenantId },
      })
    );
    expect(delRes.status).toBe(405);

    // Create two sessions for staff -> locking staff must revoke both immediately
    const s1 = await createUserSession({ userId: staff.id, tenantId, ip: "1.1.1.1" });
    const s2 = await createUserSession({ userId: staff.id, tenantId, ip: "2.2.2.2" });
    expect((await validateUserSession(s1.id, staff.id)).valid).toBe(true);

    const lockRes = await patchUserApi(
      makeReq(`http://localhost:3000/api/admin/users/${staff.id}`, {
        method: "PATCH",
        headers: { "x-user-id": adminUserId, "x-tenant-id": tenantId },
        body: { isActive: false },
      }),
      { params: Promise.resolve({ id: staff.id }) }
    );
    expect(lockRes.status).toBe(200);
    expect((await validateUserSession(s1.id, staff.id)).valid).toBe(false);
    expect((await validateUserSession(s2.id, staff.id)).valid).toBe(false);

    // Re-activate staff, then test brute-force 5x lock + Admin early unlock
    await patchUserApi(
      makeReq(`http://localhost:3000/api/admin/users/${staff.id}`, {
        method: "PATCH",
        headers: { "x-user-id": adminUserId, "x-tenant-id": tenantId },
        body: { isActive: true },
      }),
      { params: Promise.resolve({ id: staff.id }) }
    );

    for (let i = 0; i < 5; i++) {
      await recordUserFailedLoginByEmail(staff.email);
    }
    const lockState = await checkUserLockoutByEmail(staff.email);
    expect(lockState.locked).toBe(true);
    expect(lockState.failedLoginCount).toBe(5);

    await expect(
      getSessionUser(
        makeReq("http://localhost:3000/api/auth/me", {
          headers: { "x-user-id": staff.id, "x-tenant-id": tenantId },
        })
      )
    ).rejects.toThrow(/tạm khoá/i);

    const unlockRes = await unlockUserApi(
      makeReq(`http://localhost:3000/api/admin/users/${staff.id}/unlock`, {
        method: "POST",
        headers: { "x-user-id": adminUserId, "x-tenant-id": tenantId },
      }),
      { params: Promise.resolve({ id: staff.id }) }
    );
    expect(unlockRes.status).toBe(200);
    expect((await checkUserLockoutByEmail(staff.email)).locked).toBe(false);
  });

  it("enforces forgot-password rate limit (5/hr/email), admin reset-password mustChangePassword, and self profile/sessions isolation (API #35, #36)", async () => {
    const email = `reset-flow-${suffix}@picity.vn`;
    const [member] = await db
      .insert(schema.users)
      .values({
        tenantId,
        name: "Reset Member",
        email,
        role: "EVENT_MANAGER",
        isActive: true,
        inviteState: "ACCEPTED",
      })
      .returning();
    createdUserIds.push(member.id);

    const testIp = `10.0.8.${Math.floor(Math.random() * 200) + 1}`;
    const missingEmail = `nobody-${suffix}@picity.vn`;
    rateKeysToClean.push(
      `forgot:ip:${testIp}`,
      `forgot:email:${email}`,
      `forgot:email:${missingEmail}`
    );

    // Generic message for unknown email (no enumeration)
    const unknownRes = await forgotPasswordApi(
      makeReq("http://localhost:3000/api/auth/forgot-password", {
        method: "POST",
        headers: { "x-forwarded-for": testIp },
        body: { email: missingEmail },
      })
    );
    expect(unknownRes.status).toBe(200);
    const unknownMsg = (await unknownRes.json()).message;

    // 5 requests allowed for same email, 6th returns 429
    for (let i = 0; i < 5; i++) {
      const r = await forgotPasswordApi(
        makeReq("http://localhost:3000/api/auth/forgot-password", {
          method: "POST",
          headers: { "x-forwarded-for": testIp },
          body: { email },
        })
      );
      expect(r.status).toBe(200);
      expect((await r.json()).message).toBe(unknownMsg);
    }
    const sixth = await forgotPasswordApi(
      makeReq("http://localhost:3000/api/auth/forgot-password", {
        method: "POST",
        headers: { "x-forwarded-for": testIp },
        body: { email },
      })
    );
    expect(sixth.status).toBe(429);

    // Admin reset-password sets mustChangePassword = true & issues 1h PASSWORD_RESET token
    const adminReset = await adminResetPwApi(
      makeReq(`http://localhost:3000/api/admin/users/${member.id}/reset-password`, {
        method: "POST",
        headers: { "x-user-id": adminUserId, "x-tenant-id": tenantId },
      }),
      { params: Promise.resolve({ id: member.id }) }
    );
    expect(adminReset.status).toBe(200);

    const [afterAdminReset] = await db
      .select()
      .from(schema.users)
      .where(eq(schema.users.id, member.id))
      .limit(1);
    expect(afterAdminReset.mustChangePassword).toBe(true);

    // Self-profile (API #36): edit name/phone allowed, self-escalation blocked (403), cross-user 404
    const patchOk = await patchMeApi(
      makeReq("http://localhost:3000/api/auth/me", {
        method: "PATCH",
        headers: { "x-user-id": member.id, "x-tenant-id": tenantId },
        body: { name: "Updated Self Name", phone: "+84905556667" },
      })
    );
    expect(patchOk.status).toBe(200);
    const patchOkJson = await patchOk.json();
    expect(patchOkJson.user.name).toBe("Updated Self Name");
    expect(patchOkJson.user.phone).toBe("0905556667");

    const escalateRes = await patchMeApi(
      makeReq("http://localhost:3000/api/auth/me", {
        method: "PATCH",
        headers: { "x-user-id": member.id, "x-tenant-id": tenantId },
        body: { role: "ADMIN" },
      })
    );
    expect(escalateRes.status).toBe(403);

    const otherSessions = await getSessionsApi(
      makeReq(`http://localhost:3000/api/auth/sessions?userId=${adminUserId}`, {
        headers: { "x-user-id": member.id, "x-tenant-id": tenantId },
      })
    );
    expect(otherSessions.status).toBe(404);

    // User detail API returns activeSessionsCount + user activity audit logs
    const sMember = await createUserSession({ userId: member.id, tenantId, ip: "9.9.9.9" });
    const detailRes = await getUserDetailApi(
      makeReq(`http://localhost:3000/api/admin/users/${member.id}`, {
        headers: { "x-user-id": adminUserId, "x-tenant-id": tenantId },
      }),
      { params: Promise.resolve({ id: member.id }) }
    );
    expect(detailRes.status).toBe(200);
    const detailJson = await detailRes.json();
    expect(detailJson.activeSessionsCount).toBeGreaterThanOrEqual(1);
    expect(
      detailJson.activityLogs.some((l: any) => l.action === "user.profile.update")
    ).toBe(true);

    // Self-revoke own session works
    const revokeOwn = await deleteSessionsApi(
      makeReq("http://localhost:3000/api/auth/sessions", {
        method: "DELETE",
        headers: { "x-user-id": member.id, "x-tenant-id": tenantId },
        body: { sessionId: sMember.id },
      })
    );
    expect(revokeOwn.status).toBe(200);
    expect((await validateUserSession(sMember.id, member.id)).valid).toBe(false);

    // Clean check of GET /api/auth/me & GET /api/admin/users
    const meRes = await getMeApi(
      makeReq("http://localhost:3000/api/auth/me", {
        headers: { "x-user-id": adminUserId, "x-tenant-id": tenantId },
      })
    );
    expect(meRes.status).toBe(200);

    const usersList = await getUsersApi(
      makeReq("http://localhost:3000/api/admin/users", {
        headers: { "x-user-id": adminUserId, "x-tenant-id": tenantId },
      })
    );
    expect(usersList.status).toBe(200);
  });
});
