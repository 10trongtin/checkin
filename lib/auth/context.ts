import { NextRequest } from "next/server";
import { cookies } from "next/headers";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { eq, and } from "drizzle-orm";
import {
  ACCESS_TOKEN_COOKIE,
  SESSION_ID_COOKIE,
  verifySupabaseAccessToken,
} from "@/lib/auth/supabase";
import { validateUserSession } from "@/lib/auth/sessions";
import { isSaasEnabled } from "@/lib/saas/config";
import { isSystemLockdownEnabled } from "@/lib/super/system-settings";

export type UserRole =
  | "SUPER_ADMIN"
  | "ADMIN"
  | "EVENT_MANAGER"
  | "RECEPTIONIST"
  | "VIEWER";

export interface AdminContext {
  userId: string;
  tenantId: string;
  role: UserRole;
  name: string;
  email: string;
}

export interface SuperAdminContext {
  userId: string;
  tenantId: null;
  role: "SUPER_ADMIN";
  name: string;
  email: string;
  sessionId?: string | null;
}

export interface SessionUser {
  userId: string;
  tenantId: string | null;
  role: UserRole;
  name: string;
  email: string;
  sessionId?: string | null;
  mustChangePassword?: boolean;
  passwordChangedAt?: string | null;
}

function assertUserLoginEligible(u: {
  isActive: boolean;
  inviteState?: string | null;
  lockedUntilAt?: string | null;
}): void {
  if (!u.isActive) {
    throw createAuthError("Tài khoản đã bị tạm khoá", 403, "ACCOUNT_DISABLED");
  }
  if (u.inviteState && u.inviteState !== "ACCEPTED") {
    throw createAuthError(
      "Tài khoản chưa hoàn tất đặt mật khẩu từ lời mời.",
      403,
      "INVITE_NOT_ACCEPTED"
    );
  }
  if (u.lockedUntilAt && new Date(u.lockedUntilAt).getTime() > Date.now()) {
    throw createAuthError(
      "Tài khoản tạm khoá, thử lại sau 15 phút hoặc liên hệ Admin.",
      429,
      "ACCOUNT_LOCKED"
    );
  }
}

function createAuthError(
  message: string,
  statusCode: number,
  code: string
): Error {
  const error: any = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  return error;
}

async function resolveSessionFromTokenAndHeaders(
  token: string | undefined,
  testHeaders?: { userId?: string | null; tenantId?: string | null },
  sessionId?: string | null
): Promise<SessionUser> {
  // 1. Automated test harness support ONLY when NODE_ENV === "test"
  if (process.env.NODE_ENV === "test" && testHeaders) {
    const { userId: headerUserId, tenantId: headerTenantId } = testHeaders;

    if (headerUserId) {
      const userList = await db
        .select()
        .from(schema.users)
        .where(eq(schema.users.id, headerUserId))
        .limit(1);

      if (userList.length > 0) {
        const u = userList[0];
        assertUserLoginEligible(u);

        const effectiveTenantId =
          u.role === "SUPER_ADMIN" ? null : headerTenantId || u.tenantId || null;

        if (u.role !== "SUPER_ADMIN" && effectiveTenantId) {
          const [tenant] = await db
            .select({ status: schema.tenants.status })
            .from(schema.tenants)
            .where(eq(schema.tenants.id, effectiveTenantId))
            .limit(1);

          if (!tenant || tenant.status === "SUSPENDED") {
            throw createAuthError(
              "Tổ chức hiện đang tạm dừng hoạt động.",
              403,
              "TENANT_SUSPENDED"
            );
          }
        }

        return {
          userId: u.id,
          tenantId: effectiveTenantId,
          role: u.role as UserRole,
          name: u.name,
          email: u.email,
          sessionId: sessionId ?? null,
          mustChangePassword: u.mustChangePassword,
          passwordChangedAt: u.passwordChangedAt,
        };
      }
    }

    if (headerTenantId) {
      const [tenant] = await db
        .select({ status: schema.tenants.status })
        .from(schema.tenants)
        .where(eq(schema.tenants.id, headerTenantId))
        .limit(1);

      if (!tenant || tenant.status === "SUSPENDED") {
        throw createAuthError(
          "Tổ chức hiện đang tạm dừng hoạt động.",
          403,
          "TENANT_SUSPENDED"
        );
      }

      const tenantUsers = await db
        .select()
        .from(schema.users)
        .where(eq(schema.users.tenantId, headerTenantId))
        .limit(10);

      const adminUser =
        tenantUsers.find((u) => u.role === "ADMIN") || tenantUsers[0];
      if (adminUser) {
        if (!adminUser.isActive) {
          throw createAuthError(
            "Tài khoản đã bị tạm khoá",
            403,
            "ACCOUNT_DISABLED"
          );
        }
        return {
          userId: adminUser.id,
          tenantId: headerTenantId,
          role: adminUser.role as UserRole,
          name: adminUser.name,
          email: adminUser.email,
        };
      }
    }
  }

  // 2. Real Supabase Auth session verification
  if (!token) {
    throw createAuthError(
      "Vui lòng đăng nhập để tiếp tục",
      401,
      "UNAUTHORIZED"
    );
  }

  const verified = await verifySupabaseAccessToken(token);
  if (!verified) {
    throw createAuthError(
      "Phiên đăng nhập không hợp lệ hoặc đã hết hạn",
      401,
      "UNAUTHORIZED"
    );
  }

  // 3. Match Supabase Auth user with `public.users` via `authUserId` (or email on first link ONLY if email is confirmed)
  let userRows = await db
    .select()
    .from(schema.users)
    .where(eq(schema.users.authUserId, verified.authUserId))
    .limit(1);

  if (userRows.length === 0) {
    // Only map by email if the user's email has been confirmed in Supabase Auth
    if (!verified.emailConfirmed) {
      throw createAuthError(
        "Email tài khoản chưa được xác thực trong hệ thống xác thực",
        403,
        "EMAIL_NOT_CONFIRMED"
      );
    }

    userRows = await db
      .select()
      .from(schema.users)
      .where(eq(schema.users.email, verified.email))
      .limit(1);

    if (userRows.length > 0 && !userRows[0].authUserId) {
      await db
        .update(schema.users)
        .set({ authUserId: verified.authUserId })
        .where(eq(schema.users.id, userRows[0].id));
    }
  }

  if (userRows.length === 0) {
    throw createAuthError(
      "Tài khoản chưa được cấp quyền trong hệ thống",
      403,
      "FORBIDDEN"
    );
  }

  const u = userRows[0];
  assertUserLoginEligible(u);

  if (sessionId) {
    const sessionCheck = await validateUserSession(sessionId, u.id);
    if (!sessionCheck.valid) {
      throw createAuthError(
        "Phiên đăng nhập đã hết hạn hoặc bị thu hồi. Vui lòng đăng nhập lại.",
        401,
        sessionCheck.reason || "SESSION_REVOKED"
      );
    }
  }

  // 4. Reject sessions belonging to SUSPENDED tenants (§17.8)
  if (u.role !== "SUPER_ADMIN") {
    if (!u.tenantId) {
      throw createAuthError(
        "Tài khoản chưa được gắn với tổ chức hợp lệ",
        403,
        "FORBIDDEN"
      );
    }

    const [tenant] = await db
      .select({ status: schema.tenants.status })
      .from(schema.tenants)
      .where(eq(schema.tenants.id, u.tenantId))
      .limit(1);

    if (!tenant || tenant.status === "SUSPENDED") {
      throw createAuthError(
        "Tổ chức của bạn hiện đang tạm dừng hoạt động.",
        403,
        "TENANT_SUSPENDED"
      );
    }
  }

  return {
    userId: u.id,
    tenantId: u.role === "SUPER_ADMIN" ? null : u.tenantId,
    role: u.role as UserRole,
    name: u.name,
    email: u.email,
    sessionId: sessionId ?? null,
    mustChangePassword: u.mustChangePassword,
    passwordChangedAt: u.passwordChangedAt,
  };
}

/**
 * Extracts and verifies any authenticated user (tenant user OR SUPER_ADMIN).
 */
export async function getSessionUser(
  request: NextRequest
): Promise<SessionUser> {
  const cookieToken = request.cookies.get(ACCESS_TOKEN_COOKIE)?.value;
  const sessionId = request.cookies.get(SESSION_ID_COOKIE)?.value ?? null;
  const authHeader = request.headers.get("authorization");
  const bearerToken = authHeader?.startsWith("Bearer ")
    ? authHeader.slice(7).trim()
    : undefined;

  return resolveSessionFromTokenAndHeaders(
    cookieToken || bearerToken,
    {
      userId: request.headers.get("x-user-id"),
      tenantId: request.headers.get("x-tenant-id"),
    },
    sessionId
  );
}

/**
 * Extracts and verifies authenticated tenant context (§11, §12.6, §17.3).
 * Rejects SUPER_ADMIN (system-level role may not call tenant business APIs) and SUSPENDED tenants.
 */
export async function getAdminContext(
  request: NextRequest
): Promise<AdminContext> {
  if (await isSystemLockdownEnabled()) {
    throw createAuthError(
      "Hệ thống đang tạm khoá khẩn cấp để bảo trì an toàn.",
      503,
      "SYSTEM_LOCKDOWN"
    );
  }

  const session = await getSessionUser(request);

  if (session.role === "SUPER_ADMIN" || !session.tenantId) {
    throw createAuthError(
      "Tài khoản Super Admin chỉ quản trị hệ thống, không được thao tác dữ liệu nghiệp vụ của tổ chức.",
      403,
      "SUPER_ADMIN_TENANT_FORBIDDEN"
    );
  }

  return {
    userId: session.userId,
    tenantId: session.tenantId,
    role: session.role,
    name: session.name,
    email: session.email,
  };
}

/**
 * Verifies SUPER_ADMIN access for `/api/super/*` (§10.6, §11, §17.1).
 * ALWAYS throws 404 (never 403) when SAAS_ENABLED != "true" or caller is not an active SUPER_ADMIN.
 */
export async function getSuperAdminContext(
  request: NextRequest
): Promise<SuperAdminContext> {
  if (!isSaasEnabled()) {
    throw createAuthError("Không tìm thấy tài nguyên", 404, "NOT_FOUND");
  }

  try {
    const session = await getSessionUser(request);
    if (session.role !== "SUPER_ADMIN" || session.tenantId !== null) {
      throw createAuthError("Không tìm thấy tài nguyên", 404, "NOT_FOUND");
    }
    return {
      userId: session.userId,
      tenantId: null,
      role: "SUPER_ADMIN",
      name: session.name,
      email: session.email,
      sessionId: session.sessionId ?? null,
    };
  } catch {
    throw createAuthError("Không tìm thấy tài nguyên", 404, "NOT_FOUND");
  }
}

/**
 * Server Component helper for `/super` pages (§10.6).
 * Returns null so page/layout can trigger `notFound()` (404).
 */
export async function getSuperAdminPageContext(): Promise<SuperAdminContext | null> {
  // Read cookies BEFORE checking env flags so Next.js always marks /super routes dynamic (BT-39)
  const cookieStore = await cookies();
  if (!isSaasEnabled()) {
    return null;
  }

  try {
    const token = cookieStore.get(ACCESS_TOKEN_COOKIE)?.value;
    const sessionId = cookieStore.get(SESSION_ID_COOKIE)?.value ?? null;
    if (!token) {
      return null;
    }

    const session = await resolveSessionFromTokenAndHeaders(token, undefined, sessionId);
    if (session.role !== "SUPER_ADMIN" || session.tenantId !== null) {
      return null;
    }

    return {
      userId: session.userId,
      tenantId: null,
      role: "SUPER_ADMIN",
      name: session.name,
      email: session.email,
      sessionId: session.sessionId ?? null,
    };
  } catch {
    return null;
  }
}

/**
 * Server Component helper returning the current session user (if cookie is valid), or null.
 */
export async function getSessionPageUser(): Promise<SessionUser | null> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(ACCESS_TOKEN_COOKIE)?.value;
    const sessionId = cookieStore.get(SESSION_ID_COOKIE)?.value ?? null;
    if (!token) {
      return null;
    }

    return await resolveSessionFromTokenAndHeaders(token, undefined, sessionId);
  } catch {
    return null;
  }
}

/**
 * Asserts user has one of the allowed tenant roles (§11, §15).
 */
export function requireRole(ctx: AdminContext, allowedRoles: UserRole[]): void {
  if (ctx.role === "SUPER_ADMIN" || !allowedRoles.includes(ctx.role)) {
    throw createAuthError(
      "Tài khoản không có quyền thực hiện thao tác này",
      403,
      "FORBIDDEN"
    );
  }
}

/**
 * Checks whether user has permission to access/manage a specific event in their tenant (§11, §12.6).
 */
export async function canAccessEvent(
  ctx: AdminContext,
  eventId: string,
  allowedRoles?: UserRole[]
): Promise<boolean> {
  if (ctx.role === "SUPER_ADMIN") return false;

  const [eventRow] = await db
    .select({ id: schema.events.id })
    .from(schema.events)
    .where(
      and(
        eq(schema.events.id, eventId),
        eq(schema.events.tenantId, ctx.tenantId)
      )
    )
    .limit(1);

  if (!eventRow) {
    return false;
  }

  if (ctx.role === "ADMIN") return true;

  if (allowedRoles && !allowedRoles.includes(ctx.role)) {
    return false;
  }

  const assignments = await db
    .select({
      id: schema.eventAssignments.id,
      role: schema.eventAssignments.assignmentRole,
    })
    .from(schema.eventAssignments)
    .where(
      and(
        eq(schema.eventAssignments.tenantId, ctx.tenantId),
        eq(schema.eventAssignments.eventId, eventId),
        eq(schema.eventAssignments.userId, ctx.userId)
      )
    )
    .limit(1);

  if (assignments.length === 0) {
    return false;
  }

  if (allowedRoles && !allowedRoles.includes(assignments[0].role as UserRole)) {
    return false;
  }

  return true;
}

/**
 * Asserts event exists within caller's tenant (else 404 per §12.6) and caller has access (else 403).
 */
export async function requireEventAccess(
  ctx: AdminContext,
  eventId: string,
  allowedRoles?: UserRole[]
): Promise<void> {
  if (ctx.role === "SUPER_ADMIN") {
    throw createAuthError("Không có quyền truy cập", 403, "FORBIDDEN");
  }

  const [eventRow] = await db
    .select({ id: schema.events.id })
    .from(schema.events)
    .where(
      and(
        eq(schema.events.id, eventId),
        eq(schema.events.tenantId, ctx.tenantId)
      )
    )
    .limit(1);

  if (!eventRow) {
    throw createAuthError("Sự kiện không tồn tại", 404, "EVENT_NOT_FOUND");
  }

  const allowed = await canAccessEvent(ctx, eventId, allowedRoles);
  if (!allowed) {
    throw createAuthError(
      "Tài khoản không được phân công quản trị sự kiện này.",
      403,
      "FORBIDDEN"
    );
  }
}
