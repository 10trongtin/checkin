import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { NextRequest } from "next/server";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import {
  checkUserLockoutByEmail,
  recordUserFailedLoginByEmail,
} from "@/lib/auth/lockout";
import { resetRateLimitStore } from "@/lib/security/rate-limit";

vi.mock("@/lib/auth/supabase", async () => {
  const actual = await vi.importActual<typeof import("@/lib/auth/supabase")>("@/lib/auth/supabase");
  return {
    ...actual,
    getSupabaseAuthClient: () =>
      ({
        auth: {
          signInWithPassword: vi.fn(async () => ({
            data: { session: null, user: null },
            error: { message: "Invalid login credentials" },
          })),
        },
      }) as any,
  };
});

import { POST as postLoginApi } from "@/app/api/auth/login/route";
import { POST as postForgotPasswordApi } from "@/app/api/auth/forgot-password/route";
import { POST as postUnlockUserApi } from "@/app/api/admin/users/[id]/unlock/route";
import { POST as postPublicRegisterApi } from "@/app/api/public/events/[slug]/register/route";

function makeReq(
  url: string,
  options: { method?: string; body?: any; headers?: Record<string, string> } = {}
): NextRequest {
  const headers: Record<string, string> = { ...(options.headers || {}) };
  if (options.body !== undefined) {
    headers["content-type"] = "application/json";
  }
  return new NextRequest(url, {
    method: options.method || "GET",
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
}

describe("SPEC v3 GÓI 3 — Login 20 fails/hr/IP, Account Lockout/Unlock, DB no passwordHash & §12.3 Rate Limits", () => {
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  let tenantId = "";
  let adminUserId = "";
  let memberUserId = "";
  let memberEmail = "";
  const rateKeysToClean: string[] = [];

  beforeAll(async () => {
    resetRateLimitStore();
    process.env.ALLOW_HEADER_AUTH_BYPASS_FOR_TESTS = "true";

    const [tenant] = await db
      .insert(schema.tenants)
      .values({
        name: `Goi3 Auth Tenant ${suffix}`,
        slug: `goi3-t-${suffix}`,
        plan: "STANDARD",
        contactName: "Test Contact",
        contactPhone: "0901112233",
        contactEmail: `contact-g3-${suffix}@picity.vn`,
      })
      .returning();
    tenantId = tenant.id;

    const [admin] = await db
      .insert(schema.users)
      .values({
        tenantId,
        name: "Goi3 Admin",
        email: `admin-g3-${suffix}@picity.vn`,
        role: "ADMIN",
        isActive: true,
        inviteState: "ACCEPTED",
      })
      .returning();
    adminUserId = admin.id;

    memberEmail = `member-g3-${suffix}@picity.vn`;
    const [member] = await db
      .insert(schema.users)
      .values({
        tenantId,
        name: "Goi3 Member",
        email: memberEmail,
        role: "EVENT_MANAGER",
        isActive: true,
        inviteState: "ACCEPTED",
      })
      .returning();
    memberUserId = member.id;
  });

  afterAll(async () => {
    if (rateKeysToClean.length > 0) {
      await db
        .delete(schema.authRateLimits)
        .where(inArray(schema.authRateLimits.key, rateKeysToClean));
    }
    if (tenantId) {
      await db.delete(schema.loginHistory).where(eq(schema.loginHistory.tenantId, tenantId));
      await db.delete(schema.auditLogs).where(eq(schema.auditLogs.tenantId, tenantId));
      await db.delete(schema.users).where(eq(schema.users.tenantId, tenantId));
      await db.delete(schema.tenants).where(eq(schema.tenants.id, tenantId));
    }
  });

  it("enforces schema invariant: users table has NO passwordHash column (§12.3)", async () => {
    const result = await db.execute<{ column_name: string }>(
      sql`SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'users'`
    );
    const cols = ((result as any).rows || result || []).map((r: any) =>
      String(r.column_name).toLowerCase()
    );
    expect(cols).toContain("authuserid");
    expect(cols).not.toContain("passwordhash");
    expect(cols).not.toContain("password_hash");
  });

  it("blocks IP with 429 after 20 failed logins/hour across different accounts & records login_history (§12.3)", async () => {
    const attackerIp = `198.51.100.${Math.floor(Math.random() * 200) + 10}`;
    const innocentIp = `198.51.101.${Math.floor(Math.random() * 200) + 10}`;
    rateKeysToClean.push(`login:fail:ip:${attackerIp}`, `login:fail:ip:${innocentIp}`);

    // 20 failed attempts spread across multiple emails (max 4 per email so email lockout doesn't fire)
    for (let i = 0; i < 20; i++) {
      const targetEmail = `probe-${Math.floor(i / 4)}-${suffix}@picity.vn`;
      const res = await postLoginApi(
        makeReq("http://localhost:3000/api/auth/login", {
          method: "POST",
          headers: { "x-forwarded-for": attackerIp },
          body: { email: targetEmail, password: "WrongPassword123" },
        })
      );
      expect(res.status).toBe(401);
    }

    // 21st attempt from attackerIp (even with a completely fresh email) MUST be 429 RATE_LIMITED
    const blockedRes = await postLoginApi(
      makeReq("http://localhost:3000/api/auth/login", {
        method: "POST",
        headers: { "x-forwarded-for": attackerIp },
        body: { email: `fresh-victim-${suffix}@picity.vn`, password: "ValidLookingPassword1" },
      })
    );
    expect(blockedRes.status).toBe(429);
    const blockedJson = await blockedRes.json();
    expect(blockedJson.error?.code).toBe("RATE_LIMITED");

    // Different IP is unaffected (401 invalid credentials, NOT 429)
    const otherIpRes = await postLoginApi(
      makeReq("http://localhost:3000/api/auth/login", {
        method: "POST",
        headers: { "x-forwarded-for": innocentIp },
        body: { email: `other-${suffix}@picity.vn`, password: "WrongPassword123" },
      })
    );
    expect(otherIpRes.status).toBe(401);

    // login_history recorded all failed attempts from attackerIp
    const histRows = await db
      .select()
      .from(schema.loginHistory)
      .where(and(eq(schema.loginHistory.ip, attackerIp), eq(schema.loginHistory.success, false)));
    expect(histRows.length).toBeGreaterThanOrEqual(21);

    // Cleanup attackerIp / innocentIp login_history rows created above
    await db
      .delete(schema.loginHistory)
      .where(inArray(schema.loginHistory.ip, [attackerIp, innocentIp]));
    await db.delete(schema.auditLogs).where(inArray(schema.auditLogs.ip, [attackerIp, innocentIp]));
  });

  it("locks account for 15m on 5 fails (returns 429 ACCOUNT_LOCKED on login) and Admin unlocks early via API #16", async () => {
    for (let i = 0; i < 5; i++) {
      await recordUserFailedLoginByEmail(memberEmail);
    }
    const lockedCheck = await checkUserLockoutByEmail(memberEmail);
    expect(lockedCheck.locked).toBe(true);

    const lockedIp = `198.51.102.${Math.floor(Math.random() * 200) + 10}`;
    const loginWhileLocked = await postLoginApi(
      makeReq("http://localhost:3000/api/auth/login", {
        method: "POST",
        headers: { "x-forwarded-for": lockedIp },
        body: { email: memberEmail, password: "AnyPassword123" },
      })
    );
    expect(loginWhileLocked.status).toBe(429);
    expect((await loginWhileLocked.json()).error?.code).toBe("ACCOUNT_LOCKED");

    const unlockRes = await postUnlockUserApi(
      makeReq(`http://localhost:3000/api/admin/users/${memberUserId}/unlock`, {
        method: "POST",
        headers: { "x-user-id": adminUserId, "x-tenant-id": tenantId },
      }),
      { params: Promise.resolve({ id: memberUserId }) }
    );
    expect(unlockRes.status).toBe(200);
    expect((await checkUserLockoutByEmail(memberEmail)).locked).toBe(false);

    await db.delete(schema.loginHistory).where(eq(schema.loginHistory.ip, lockedIp));
  });

  it("enforces forgot-password 20 req/hr/IP cap (API #35 §12.3)", async () => {
    const fgIp = `203.0.113.${Math.floor(Math.random() * 200) + 10}`;
    rateKeysToClean.push(`forgot:ip:${fgIp}`);

    for (let i = 0; i < 20; i++) {
      const em = `fg-${i}-${suffix}@picity.vn`;
      rateKeysToClean.push(`forgot:email:${em}`);
      const r = await postForgotPasswordApi(
        makeReq("http://localhost:3000/api/auth/forgot-password", {
          method: "POST",
          headers: { "x-forwarded-for": fgIp },
          body: { email: em },
        })
      );
      expect(r.status).toBe(200);
    }

    const r21 = await postForgotPasswordApi(
      makeReq("http://localhost:3000/api/auth/forgot-password", {
        method: "POST",
        headers: { "x-forwarded-for": fgIp },
        body: { email: `fg-20-${suffix}@picity.vn` },
      })
    );
    expect(r21.status).toBe(429);
  });

  it("enforces public registration 5 submits/10min/IP cap (API #2 §12.3)", async () => {
    const regIp = `203.0.114.${Math.floor(Math.random() * 200) + 10}`;
    for (let i = 0; i < 5; i++) {
      const r = await postPublicRegisterApi(
        makeReq(`http://localhost:3000/api/public/events/nonexistent-${suffix}/register`, {
          method: "POST",
          headers: { "x-forwarded-for": regIp },
          body: { phone: `090123456${i}`, fullName: "Khach", email: `k${i}@example.vn` },
        }),
        { params: Promise.resolve({ slug: `nonexistent-${suffix}` }) }
      );
      expect(r.status).toBe(404);
    }

    const r6 = await postPublicRegisterApi(
      makeReq(`http://localhost:3000/api/public/events/nonexistent-${suffix}/register`, {
        method: "POST",
        headers: { "x-forwarded-for": regIp },
        body: { phone: "0901234569", fullName: "Khach 6", email: "k6@example.vn" },
      }),
      { params: Promise.resolve({ slug: `nonexistent-${suffix}` }) }
    );
    expect(r6.status).toBe(429);
    expect((await r6.json()).error?.code).toBe("RATE_LIMITED");
  });
});
