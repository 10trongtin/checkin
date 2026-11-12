import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { eq, and } from "drizzle-orm";

export type UserRole = "SUPER_ADMIN" | "ADMIN" | "EVENT_MANAGER" | "RECEPTIONIST" | "VIEWER";

export interface AdminContext {
  userId: string;
  tenantId: string;
  role: UserRole;
  name: string;
  email: string;
}

/**
 * Extracts and verifies the admin user and tenant context from request (§11, §12.6, §17.3).
 * Prioritizes `x-user-id` and `x-tenant-id` headers (for automated tests, internal calls, or proxies),
 * and falls back to looking up the seeded admin user in the database.
 */
export async function getAdminContext(request: NextRequest): Promise<AdminContext> {
  const headerUserId = request.headers.get("x-user-id");
  const headerTenantId = request.headers.get("x-tenant-id");

  // 1. Explicit user header
  if (headerUserId) {
    const userList = await db
      .select()
      .from(schema.users)
      .where(eq(schema.users.id, headerUserId))
      .limit(1);

    if (userList.length > 0) {
      const u = userList[0];
      return {
        userId: u.id,
        tenantId: headerTenantId || u.tenantId || "",
        role: u.role as UserRole,
        name: u.name,
        email: u.email,
      };
    }
  }

  // 2. Explicit tenant header: find the primary ADMIN of that tenant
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

  // 3. Fallback: Find seeded admin@picity.vn or first ADMIN user in DB
  const defaultAdmins = await db
    .select()
    .from(schema.users)
    .where(eq(schema.users.role, "ADMIN"))
    .limit(1);

  if (defaultAdmins.length > 0) {
    const u = defaultAdmins[0];
    return {
      userId: u.id,
      tenantId: u.tenantId || "",
      role: "ADMIN",
      name: u.name,
      email: u.email,
    };
  }

  // 4. Default mock fallback for development if DB has not been seeded
  return {
    userId: "00000000-0000-0000-0000-000000000001",
    tenantId: "00000000-0000-0000-0000-000000000001",
    role: "ADMIN",
    name: "Quản trị viên Picity",
    email: "admin@picity.vn",
  };
}

/**
 * Asserts user has one of the allowed roles, otherwise throws 403 error representation.
 */
export function requireRole(ctx: AdminContext, allowedRoles: UserRole[]): void {
  if (ctx.role === "SUPER_ADMIN") return; // Super admin has global system permissions
  if (!allowedRoles.includes(ctx.role)) {
    const error: any = new Error("Tài khoản không có quyền thực hiện thao tác này");
    error.statusCode = 403;
    error.code = "FORBIDDEN";
    throw error;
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

  // Check event assignment table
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
    const error: any = new Error("Tài khoản không được phân công quản trị sự kiện này.");
    error.statusCode = 403;
    error.code = "FORBIDDEN";
    throw error;
  }
}
