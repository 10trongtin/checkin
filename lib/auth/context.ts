import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { eq, and } from "drizzle-orm";
import {
  ACCESS_TOKEN_COOKIE,
  verifySupabaseAccessToken,
} from "@/lib/auth/supabase";

export type UserRole = "SUPER_ADMIN" | "ADMIN" | "EVENT_MANAGER" | "RECEPTIONIST" | "VIEWER";

export interface AdminContext {
  userId: string;
  tenantId: string;
  role: UserRole;
  name: string;
  email: string;
}

function createAuthError(message: string, statusCode: number, code: string): Error {
  const error: any = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  return error;
}

/**
 * Extracts and verifies the authenticated user and tenant context from request (§11, §12.6, §17.3).
 *
 * Security rules:
 * - In production and development: strictly requires a valid Supabase Auth session
 *   (from HttpOnly cookie `picity_sb_access_token` or `Authorization: Bearer <jwt>`).
 * - Never trusts client-supplied `x-user-id` / `x-tenant-id` headers outside automated Vitest runs (`NODE_ENV === "test"`).
 * - Never falls back to a default ADMIN user.
 */
export async function getAdminContext(request: NextRequest): Promise<AdminContext> {
  // 1. Automated test harness support ONLY when NODE_ENV === "test"
  if (process.env.NODE_ENV === "test") {
    const headerUserId = request.headers.get("x-user-id");
    const headerTenantId = request.headers.get("x-tenant-id");

    if (headerUserId) {
      const userList = await db
        .select()
        .from(schema.users)
        .where(eq(schema.users.id, headerUserId))
        .limit(1);

      if (userList.length > 0) {
        const u = userList[0];
        if (!u.isActive) {
          throw createAuthError("Tài khoản đã bị tạm khoá", 403, "ACCOUNT_DISABLED");
        }
        return {
          userId: u.id,
          tenantId: headerTenantId || u.tenantId || "",
          role: u.role as UserRole,
          name: u.name,
          email: u.email,
        };
      }
    }

    if (headerTenantId) {
      const tenantUsers = await db
        .select()
        .from(schema.users)
        .where(eq(schema.users.tenantId, headerTenantId))
        .limit(10);

      const adminUser = tenantUsers.find((u) => u.role === "ADMIN") || tenantUsers[0];
      if (adminUser) {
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

  // 2. Real Supabase Auth session verification (cookie or Bearer token)
  const cookieToken = request.cookies.get(ACCESS_TOKEN_COOKIE)?.value;
  const authHeader = request.headers.get("authorization");
  const bearerToken = authHeader?.startsWith("Bearer ")
    ? authHeader.slice(7).trim()
    : undefined;

  const token = cookieToken || bearerToken;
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

  // 3. Match Supabase Auth user with `public.users` via `authUserId` (or email on first link)
  let userRows = await db
    .select()
    .from(schema.users)
    .where(eq(schema.users.authUserId, verified.authUserId))
    .limit(1);

  if (userRows.length === 0) {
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
  if (!u.isActive) {
    throw createAuthError(
      "Tài khoản của bạn đã bị tạm khoá",
      403,
      "ACCOUNT_DISABLED"
    );
  }

  return {
    userId: u.id,
    tenantId: u.tenantId || "",
    role: u.role as UserRole,
    name: u.name,
    email: u.email,
  };
}

/**
 * Asserts user has one of the allowed roles, otherwise throws 403 error representation.
 */
export function requireRole(ctx: AdminContext, allowedRoles: UserRole[]): void {
  if (ctx.role === "SUPER_ADMIN") return; // Super admin has global system permissions
  if (!allowedRoles.includes(ctx.role)) {
    throw createAuthError(
      "Tài khoản không có quyền thực hiện thao tác này",
      403,
      "FORBIDDEN"
    );
  }
}

/**
 * Checks whether user has permission to access/manage a specific event (§11).
 * Super Admin & Admin have tenant-wide access.
 * Event Manager (BTC), Receptionist, and Viewer must be explicitly assigned via `event_assignments`.
 */
export async function canAccessEvent(
  ctx: AdminContext,
  eventId: string,
  allowedRoles?: UserRole[]
): Promise<boolean> {
  if (ctx.role === "SUPER_ADMIN") return true;
  if (ctx.role === "ADMIN") return true;

  if (allowedRoles && !allowedRoles.includes(ctx.role)) {
    return false;
  }

  const assignments = await db
    .select({ id: schema.eventAssignments.id, role: schema.eventAssignments.assignmentRole })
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
 * Asserts event access permission, otherwise throws 403.
 */
export async function requireEventAccess(
  ctx: AdminContext,
  eventId: string,
  allowedRoles?: UserRole[]
): Promise<void> {
  const allowed = await canAccessEvent(ctx, eventId, allowedRoles);
  if (!allowed) {
    throw createAuthError(
      "Tài khoản không được phân công quản trị sự kiện này.",
      403,
      "FORBIDDEN"
    );
  }
}
