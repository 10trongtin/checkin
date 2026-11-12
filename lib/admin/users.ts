import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { eq, and, sql, inArray } from "drizzle-orm";
import { checkUserLimit } from "@/lib/saas/limits";
import { logAudit } from "@/lib/audit/log";
import { UserRole } from "@/lib/auth/context";

export interface TenantUserItem {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  assignments: {
    eventId: string;
    eventName: string;
    eventSlug: string;
    assignmentRole: UserRole;
  }[];
}

/**
 * Lists all users belonging to a tenant (§11).
 */
export async function listTenantUsers(tenantId: string): Promise<TenantUserItem[]> {
  const userRows = await db
    .select({
      id: schema.users.id,
      name: schema.users.name,
      email: schema.users.email,
      role: schema.users.role,
      isActive: schema.users.isActive,
      lastLoginAt: schema.users.lastLoginAt,
      createdAt: schema.users.createdAt,
    })
    .from(schema.users)
    .where(eq(schema.users.tenantId, tenantId))
    .orderBy(schema.users.createdAt);

  const userIds = userRows.map((u) => u.id);
  const assignmentMap: Record<string, TenantUserItem["assignments"]> = {};

  if (userIds.length > 0) {
    const assignments = await db
      .select({
        userId: schema.eventAssignments.userId,
        eventId: schema.eventAssignments.eventId,
        assignmentRole: schema.eventAssignments.assignmentRole,
        eventName: schema.events.name,
        eventSlug: schema.events.slug,
      })
      .from(schema.eventAssignments)
      .innerJoin(schema.events, eq(schema.eventAssignments.eventId, schema.events.id))
      .where(
        and(
          eq(schema.eventAssignments.tenantId, tenantId),
          inArray(schema.eventAssignments.userId, userIds)
        )
      );

    for (const a of assignments) {
      if (!assignmentMap[a.userId]) assignmentMap[a.userId] = [];
      assignmentMap[a.userId].push({
        eventId: a.eventId,
        eventName: a.eventName,
        eventSlug: a.eventSlug,
        assignmentRole: a.assignmentRole as UserRole,
      });
    }
  }

  return userRows.map((u) => ({
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role as UserRole,
    isActive: u.isActive,
    lastLoginAt: u.lastLoginAt,
    createdAt: u.createdAt,
    assignments: assignmentMap[u.id] || [],
  }));
}

export interface CreateTenantUserInput {
  name: string;
  email: string;
  role: UserRole;
  eventIds?: string[];
}

/**
 * Creates a new user in the tenant, checking plan limits and recording audit (§11, §17.9).
 */
export async function createTenantUser(
  tenantId: string,
  actorUserId: string,
  input: CreateTenantUserInput
) {
  const normalizedEmail = input.email.trim().toLowerCase();

  // 1. Check SaaS plan limit on internal users (§17.9)
  const limitCheck = await checkUserLimit(tenantId);
  if (!limitCheck.allowed) {
    const error: any = new Error(
      `Đã đạt hạn mức tối đa (${limitCheck.max} tài khoản) của gói dịch vụ.`
    );
    error.statusCode = 422;
    error.code = "PLAN_USER_LIMIT";
    throw error;
  }

  // 2. Check email uniqueness globally
  const [existing] = await db
    .select({ id: schema.users.id })
    .from(schema.users)
    .where(eq(schema.users.email, normalizedEmail))
    .limit(1);

  if (existing) {
    const error: any = new Error("Địa chỉ email này đã tồn tại trong hệ thống.");
    error.statusCode = 409;
    error.code = "EMAIL_EXISTS";
    throw error;
  }

  // 3. Insert user
  const [newUser] = await db
    .insert(schema.users)
    .values({
      tenantId,
      name: input.name.trim(),
      email: normalizedEmail,
      role: input.role,
      isActive: true,
    })
    .returning();

  // 4. Assign to events if applicable
  if (input.eventIds && input.eventIds.length > 0) {
    const assignmentRows = input.eventIds.map((eventId) => ({
      tenantId,
      eventId,
      userId: newUser.id,
      assignmentRole: input.role,
    }));
    await db.insert(schema.eventAssignments).values(assignmentRows);
  }

  // 5. Audit Log
  await logAudit({
    tenantId,
    actorUserId,
    action: "user.create",
    entityType: "user",
    entityId: newUser.id,
    detail: {
      name: newUser.name,
      email: newUser.email,
      role: newUser.role,
      eventIds: input.eventIds || [],
    },
  });

  return newUser;
}

export interface UpdateTenantUserInput {
  name?: string;
  role?: UserRole;
  isActive?: boolean;
  eventIds?: string[];
}

/**
 * Updates a tenant user with strict protection of the last active Admin (§11).
 */
export async function updateTenantUser(
  tenantId: string,
  actorUserId: string,
  targetUserId: string,
  input: UpdateTenantUserInput
) {
  // 1. Fetch existing user
  const [targetUser] = await db
    .select()
    .from(schema.users)
    .where(and(eq(schema.users.id, targetUserId), eq(schema.users.tenantId, tenantId)))
    .limit(1);

  if (!targetUser) {
    const error: any = new Error("Không tìm thấy người dùng.");
    error.statusCode = 404;
    error.code = "USER_NOT_FOUND";
    throw error;
  }

  // 2. Strict Last-Admin Guard (§11):
  // "Luôn tồn tại ít nhất 1 Admin active trong mỗi tenant: hệ thống chặn tự khoá / tự hạ quyền của Admin cuối cùng"
  if (targetUser.role === "ADMIN" && targetUser.isActive) {
    const isDowngradingRole = input.role !== undefined && input.role !== "ADMIN";
    const isDeactivating = input.isActive !== undefined && input.isActive === false;

    if (isDowngradingRole || isDeactivating) {
      const [adminCountRes] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(schema.users)
        .where(
          and(
            eq(schema.users.tenantId, tenantId),
            eq(schema.users.role, "ADMIN"),
            eq(schema.users.isActive, true)
          )
        );

      const activeAdmins = adminCountRes?.count ?? 0;
      if (activeAdmins <= 1) {
        const error: any = new Error(
          "Không thể hạ quyền hoặc khoá tài khoản Quản trị viên cuối cùng của tổ chức."
        );
        error.statusCode = 400;
        error.code = "LAST_ADMIN_CANNOT_BE_MODIFIED";
        throw error;
      }
    }
  }

  // 3. Perform update
  const updateData: Partial<typeof schema.users.$inferInsert> = {
    updatedAt: new Date().toISOString(),
  };
  if (input.name !== undefined) updateData.name = input.name.trim();
  if (input.role !== undefined) updateData.role = input.role;
  if (input.isActive !== undefined) updateData.isActive = input.isActive;

  const [updatedUser] = await db
    .update(schema.users)
    .set(updateData)
    .where(and(eq(schema.users.id, targetUserId), eq(schema.users.tenantId, tenantId)))
    .returning();

  // 4. Update event assignments if provided
  if (input.eventIds !== undefined) {
    await db
      .delete(schema.eventAssignments)
      .where(
        and(
          eq(schema.eventAssignments.tenantId, tenantId),
          eq(schema.eventAssignments.userId, targetUserId)
        )
      );

    if (input.eventIds.length > 0) {
      const targetRole = input.role || targetUser.role;
      const assignmentRows = input.eventIds.map((eventId) => ({
        tenantId,
        eventId,
        userId: targetUserId,
        assignmentRole: targetRole as UserRole,
      }));
      await db.insert(schema.eventAssignments).values(assignmentRows);
    }
  }

  // 5. Audit Log
  await logAudit({
    tenantId,
    actorUserId,
    action: "user.update",
    entityType: "user",
    entityId: targetUserId,
    detail: {
      changedFields: input,
      previousRole: targetUser.role,
      previousActive: targetUser.isActive,
    },
  });

  return updatedUser;
}

/**
 * Deletes a tenant user with strict protection of the last active Admin (§11).
 */
export async function deleteTenantUser(
  tenantId: string,
  actorUserId: string,
  targetUserId: string
) {
  // 1. Fetch user
  const [targetUser] = await db
    .select()
    .from(schema.users)
    .where(and(eq(schema.users.id, targetUserId), eq(schema.users.tenantId, tenantId)))
    .limit(1);

  if (!targetUser) {
    const error: any = new Error("Không tìm thấy người dùng.");
    error.statusCode = 404;
    error.code = "USER_NOT_FOUND";
    throw error;
  }

  // 2. Strict Last-Admin Guard (§11)
  if (targetUser.role === "ADMIN") {
    const [adminCountRes] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(schema.users)
      .where(
        and(
          eq(schema.users.tenantId, tenantId),
          eq(schema.users.role, "ADMIN"),
          eq(schema.users.isActive, true)
        )
      );

    const activeAdmins = adminCountRes?.count ?? 0;
    if (activeAdmins <= 1) {
      const error: any = new Error("Không thể xoá Quản trị viên cuối cùng của tổ chức.");
      error.statusCode = 400;
      error.code = "LAST_ADMIN_CANNOT_BE_DELETED";
      throw error;
    }
  }

  // 3. Delete event assignments
  await db
    .delete(schema.eventAssignments)
    .where(
      and(
        eq(schema.eventAssignments.tenantId, tenantId),
        eq(schema.eventAssignments.userId, targetUserId)
      )
    );

  // 4. Delete user
  await db
    .delete(schema.users)
    .where(and(eq(schema.users.id, targetUserId), eq(schema.users.tenantId, tenantId)));

  // 5. Audit Log
  await logAudit({
    tenantId,
    actorUserId,
    action: "user.delete",
    entityType: "user",
    entityId: targetUserId,
    detail: {
      email: targetUser.email,
      role: targetUser.role,
    },
  });

  return { success: true };
}
