import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { and, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { checkUserLimit } from "@/lib/saas/limits";
import { logAudit } from "@/lib/audit/log";
import { UserRole } from "@/lib/auth/context";
import { normalizeAndValidateEmail, normalizePhone } from "@/lib/registration/validation";
import {
  sendEmailChangeVerification,
  sendPasswordResetEmail,
  sendUserInviteEmail,
  type ProvisionInviteEmailResult,
} from "@/lib/auth/emails";
import { countUserActiveSessions, revokeAllUserSessions } from "@/lib/auth/sessions";
import { clearUserFailedLogins } from "@/lib/auth/lockout";

export type EffectiveInviteState = "PENDING" | "ACCEPTED" | "EXPIRED" | "FAILED";

export interface TenantUserItem {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  avatarUrl: string | null;
  role: UserRole;
  isActive: boolean;
  inviteState: EffectiveInviteState;
  inviteExpiresAt: string | null;
  mustChangePassword: boolean;
  passwordChangedAt: string | null;
  failedLoginCount: number;
  lockedUntilAt: string | null;
  lastLoginAt: string | null;
  createdBy: string | null;
  createdByName: string | null;
  createdAt: string;
  assignments: {
    eventId: string;
    eventName: string;
    eventSlug: string;
    assignmentRole: UserRole;
  }[];
}

function createUserError(message: string, statusCode: number, code: string): Error {
  const error: any = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  return error;
}

export function computeEffectiveInviteState(
  inviteState: string,
  inviteExpiresAt: string | null
): EffectiveInviteState {
  if (
    inviteState === "PENDING" &&
    inviteExpiresAt &&
    new Date(inviteExpiresAt).getTime() <= Date.now()
  ) {
    return "EXPIRED";
  }
  if (inviteState === "PENDING" || inviteState === "ACCEPTED" || inviteState === "FAILED") {
    return inviteState;
  }
  return "PENDING";
}

/**
 * Lists all users belonging to a tenant with full lifecycle state (§11.1).
 */
export async function listTenantUsers(tenantId: string): Promise<TenantUserItem[]> {
  const userRows = await db
    .select({
      id: schema.users.id,
      name: schema.users.name,
      email: schema.users.email,
      phone: schema.users.phone,
      avatarUrl: schema.users.avatarUrl,
      role: schema.users.role,
      isActive: schema.users.isActive,
      inviteState: schema.users.inviteState,
      inviteExpiresAt: schema.users.inviteExpiresAt,
      mustChangePassword: schema.users.mustChangePassword,
      passwordChangedAt: schema.users.passwordChangedAt,
      failedLoginCount: schema.users.failedLoginCount,
      lockedUntilAt: schema.users.lockedUntilAt,
      lastLoginAt: schema.users.lastLoginAt,
      createdBy: schema.users.createdBy,
      createdAt: schema.users.createdAt,
    })
    .from(schema.users)
    .where(eq(schema.users.tenantId, tenantId))
    .orderBy(schema.users.createdAt);

  const creatorIds = Array.from(
    new Set(userRows.map((u) => u.createdBy).filter((v): v is string => Boolean(v)))
  );
  const creatorNameMap = new Map<string, string>();
  if (creatorIds.length > 0) {
    const creators = await db
      .select({ id: schema.users.id, name: schema.users.name })
      .from(schema.users)
      .where(inArray(schema.users.id, creatorIds));
    for (const c of creators) {
      creatorNameMap.set(c.id, c.name);
    }
  }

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
    phone: u.phone,
    avatarUrl: u.avatarUrl,
    role: u.role as UserRole,
    isActive: u.isActive,
    inviteState: computeEffectiveInviteState(u.inviteState, u.inviteExpiresAt),
    inviteExpiresAt: u.inviteExpiresAt,
    mustChangePassword: u.mustChangePassword,
    passwordChangedAt: u.passwordChangedAt,
    failedLoginCount: u.failedLoginCount,
    lockedUntilAt:
      u.lockedUntilAt && new Date(u.lockedUntilAt).getTime() > Date.now()
        ? u.lockedUntilAt
        : null,
    lastLoginAt: u.lastLoginAt,
    createdBy: u.createdBy,
    createdByName: u.createdBy ? creatorNameMap.get(u.createdBy) ?? null : null,
    createdAt: u.createdAt,
    assignments: assignmentMap[u.id] || [],
  }));
}

/**
 * Loads full detail for 1 tenant user including activity audit logs & active sessions count (§11.1, §11.2).
 */
export async function getTenantUserDetail(tenantId: string, targetUserId: string) {
  const users = await listTenantUsers(tenantId);
  const user = users.find((u) => u.id === targetUserId);
  if (!user) {
    throw createUserError("Không tìm thấy người dùng.", 404, "USER_NOT_FOUND");
  }

  const [activeSessionsCount, activityLogs] = await Promise.all([
    countUserActiveSessions(targetUserId),
    db
      .select({
        id: schema.auditLogs.id,
        action: schema.auditLogs.action,
        entityType: schema.auditLogs.entityType,
        entityId: schema.auditLogs.entityId,
        detail: schema.auditLogs.detail,
        ip: schema.auditLogs.ip,
        createdAt: schema.auditLogs.createdAt,
      })
      .from(schema.auditLogs)
      .where(
        and(
          eq(schema.auditLogs.tenantId, tenantId),
          eq(schema.auditLogs.actorUserId, targetUserId)
        )
      )
      .orderBy(desc(schema.auditLogs.createdAt))
      .limit(100),
  ]);

  return {
    user,
    activeSessionsCount,
    activityLogs,
  };
}

export interface CreateTenantUserInput {
  name: string;
  email: string;
  phone?: string | null;
  role: UserRole;
  eventIds?: string[];
}

/**
 * Creates a new user in the tenant via 48h passwordless invite email (§11.1, §17.9).
 * Admin never sets user's password directly; user starts inactive with inviteState = PENDING/FAILED.
 */
export async function createTenantUser(
  tenantId: string,
  actorUserId: string,
  input: CreateTenantUserInput
) {
  if (!["ADMIN", "EVENT_MANAGER", "RECEPTIONIST", "VIEWER"].includes(input.role)) {
    throw createUserError("Vai trò không hợp lệ.", 422, "INVALID_ROLE");
  }

  const emailCheck = normalizeAndValidateEmail(input.email);
  if (!emailCheck.valid) {
    throw createUserError("Địa chỉ email không hợp lệ.", 422, "VALIDATION_ERROR");
  }
  const normalizedEmail = emailCheck.normalized.toLowerCase();

  let normalizedPhone: string | null = null;
  if (input.phone && input.phone.trim()) {
    const phoneCheck = normalizePhone(input.phone.trim());
    if (!phoneCheck.valid) {
      throw createUserError(
        "Số điện thoại phải là 10 chữ số Việt Nam (bắt đầu bằng 0).",
        422,
        "VALIDATION_ERROR"
      );
    }
    normalizedPhone = phoneCheck.normalized;
  }

  // 1. Check SaaS plan limit on active internal users (§17.9)
  const limitCheck = await checkUserLimit(tenantId);
  if (!limitCheck.allowed) {
    throw createUserError(
      `Đã đạt hạn mức tối đa (${limitCheck.max} tài khoản) của gói dịch vụ.`,
      422,
      "PLAN_USER_LIMIT"
    );
  }

  // 2. Check email uniqueness globally (§17.3)
  const [existing] = await db
    .select({ id: schema.users.id })
    .from(schema.users)
    .where(eq(schema.users.email, normalizedEmail))
    .limit(1);

  if (existing) {
    throw createUserError(
      "Địa chỉ email này đã thuộc về một tài khoản khác trên hệ thống.",
      409,
      "USER_EMAIL_TAKEN"
    );
  }

  const [tenant] = await db
    .select({ name: schema.tenants.name })
    .from(schema.tenants)
    .where(eq(schema.tenants.id, tenantId))
    .limit(1);

  // 3. Insert user + event assignments in transaction
  const newUser = await db.transaction(async (tx) => {
    const [inserted] = await tx
      .insert(schema.users)
      .values({
        tenantId,
        name: input.name.trim(),
        email: normalizedEmail,
        phone: normalizedPhone,
        role: input.role,
        isActive: false,
        inviteState: "PENDING",
        createdBy: actorUserId,
      })
      .returning();

    if (input.role !== "ADMIN" && input.eventIds && input.eventIds.length > 0) {
      const assignmentRows = input.eventIds.map((eventId) => ({
        tenantId,
        eventId,
        userId: inserted.id,
        assignmentRole: input.role,
      }));
      await tx.insert(schema.eventAssignments).values(assignmentRows);
    }

    return inserted;
  });

  // 4. Issue 48h invite link & send via system email
  const inviteStatus: ProvisionInviteEmailResult = await sendUserInviteEmail({
    userId: newUser.id,
    name: newUser.name,
    email: newUser.email,
    authUserId: newUser.authUserId,
    tenantName: tenant?.name,
    actorUserId,
  });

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
      inviteState: inviteStatus.inviteState,
      inviteSent: inviteStatus.sent,
    },
  });

  const [refreshed] = await db
    .select()
    .from(schema.users)
    .where(eq(schema.users.id, newUser.id))
    .limit(1);

  return {
    ...(refreshed || newUser),
    inviteStatus,
  };
}

export interface UpdateTenantUserInput {
  name?: string;
  phone?: string | null;
  email?: string;
  role?: UserRole;
  isActive?: boolean;
  eventIds?: string[];
}

/**
 * Updates a tenant user with self-lock protection, last-admin guard (422 LAST_TENANT_ADMIN),
 * verified email change, and immediate session revocation when locked (§11.1).
 */
export async function updateTenantUser(
  tenantId: string,
  actorUserId: string,
  targetUserId: string,
  input: UpdateTenantUserInput
) {
  const [targetUser] = await db
    .select()
    .from(schema.users)
    .where(and(eq(schema.users.id, targetUserId), eq(schema.users.tenantId, tenantId)))
    .limit(1);

  if (!targetUser) {
    throw createUserError("Không tìm thấy người dùng.", 404, "USER_NOT_FOUND");
  }

  if (input.role && !["ADMIN", "EVENT_MANAGER", "RECEPTIONIST", "VIEWER"].includes(input.role)) {
    throw createUserError("Vai trò không hợp lệ.", 422, "INVALID_ROLE");
  }

  // Strict Last-Admin Guard (§11.1): 422 LAST_TENANT_ADMIN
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
            eq(schema.users.isActive, true),
            ne(schema.users.id, targetUserId)
          )
        );

      if ((adminCountRes?.count ?? 0) === 0) {
        throw createUserError(
          "Không thể hạ quyền hoặc khoá tài khoản Quản trị viên cuối cùng của tổ chức.",
          422,
          "LAST_TENANT_ADMIN"
        );
      }
    }
  }

  // Prevent locking oneself even when another Admin exists (§11.1)
  if (actorUserId === targetUserId && input.isActive === false) {
    throw createUserError("Không thể tự khoá tài khoản của chính mình.", 422, "CANNOT_LOCK_SELF");
  }

  if (input.isActive === true && targetUser.inviteState !== "ACCEPTED") {
    throw createUserError(
      "Tài khoản chưa đặt mật khẩu từ lời mời nên chưa thể mở hoạt động. Hãy gửi lại lời mời.",
      422,
      "INVITE_NOT_ACCEPTED"
    );
  }

  const updateData: Partial<typeof schema.users.$inferInsert> = {
    updatedAt: new Date().toISOString(),
  };
  if (input.name !== undefined) {
    const trimmed = input.name.trim();
    if (!trimmed) {
      throw createUserError("Họ tên không được để trống.", 422, "VALIDATION_ERROR");
    }
    updateData.name = trimmed;
  }
  if (input.phone !== undefined) {
    if (!input.phone || !input.phone.trim()) {
      updateData.phone = null;
    } else {
      const phoneCheck = normalizePhone(input.phone.trim());
      if (!phoneCheck.valid) {
        throw createUserError(
          "Số điện thoại phải là 10 chữ số Việt Nam (bắt đầu bằng 0).",
          422,
          "VALIDATION_ERROR"
        );
      }
      updateData.phone = phoneCheck.normalized;
    }
  }
  if (input.role !== undefined) updateData.role = input.role;
  if (input.isActive !== undefined) updateData.isActive = input.isActive;

  let emailChangeVerification: { requested: boolean; sent: boolean; targetEmail: string; message: string } | null = null;
  if (input.email !== undefined) {
    const emailCheck = normalizeAndValidateEmail(input.email);
    if (!emailCheck.valid) {
      throw createUserError("Địa chỉ email mới không hợp lệ.", 422, "VALIDATION_ERROR");
    }
    const candidateEmail = emailCheck.normalized.toLowerCase();
    if (candidateEmail !== targetUser.email) {
      const [conflict] = await db
        .select({ id: schema.users.id })
        .from(schema.users)
        .where(eq(schema.users.email, candidateEmail))
        .limit(1);
      if (conflict) {
        throw createUserError(
          "Địa chỉ email này đã thuộc về một tài khoản khác.",
          409,
          "USER_EMAIL_TAKEN"
        );
      }
      const sentEmail = await sendEmailChangeVerification({
        userId: targetUser.id,
        name: updateData.name || targetUser.name,
        targetEmail: candidateEmail,
        actorUserId,
      });
      emailChangeVerification = {
        requested: true,
        sent: sentEmail.sent,
        targetEmail: candidateEmail,
        message: sentEmail.message,
      };
    }
  }

  const [updatedUser] = await db
    .update(schema.users)
    .set(updateData)
    .where(and(eq(schema.users.id, targetUserId), eq(schema.users.tenantId, tenantId)))
    .returning();

  if (input.isActive === false) {
    await revokeAllUserSessions(targetUserId, "USER_LOCKED");
  }

  if (input.eventIds !== undefined) {
    await db
      .delete(schema.eventAssignments)
      .where(
        and(
          eq(schema.eventAssignments.tenantId, tenantId),
          eq(schema.eventAssignments.userId, targetUserId)
        )
      );

    if (input.eventIds.length > 0 && (input.role || targetUser.role) !== "ADMIN") {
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

  await logAudit({
    tenantId,
    actorUserId,
    action:
      input.isActive === false && targetUser.isActive
        ? "user.lock"
        : input.isActive === true && !targetUser.isActive
          ? "user.activate"
          : input.role && input.role !== targetUser.role
            ? "user.role.change"
            : "user.update",
    entityType: "user",
    entityId: targetUserId,
    detail: {
      changedFields: {
        ...input,
        emailChangeRequested: emailChangeVerification?.targetEmail ?? null,
      },
      previousRole: targetUser.role,
      previousActive: targetUser.isActive,
    },
  });

  return {
    ...updatedUser,
    emailChangeVerification,
  };
}

/**
 * Re-sends 48h passwordless invite email, invalidating previous invite link immediately (§11.1).
 */
export async function resendTenantUserInvite(
  tenantId: string,
  actorUserId: string,
  targetUserId: string
) {
  const [targetUser] = await db
    .select()
    .from(schema.users)
    .where(and(eq(schema.users.id, targetUserId), eq(schema.users.tenantId, tenantId)))
    .limit(1);

  if (!targetUser) {
    throw createUserError("Không tìm thấy người dùng.", 404, "USER_NOT_FOUND");
  }

  if (targetUser.inviteState === "ACCEPTED") {
    throw createUserError(
      "Tài khoản đã đặt mật khẩu rồi. Hãy dùng chức năng Gửi link đặt lại mật khẩu.",
      422,
      "ALREADY_ACCEPTED"
    );
  }

  const [tenant] = await db
    .select({ name: schema.tenants.name })
    .from(schema.tenants)
    .where(eq(schema.tenants.id, tenantId))
    .limit(1);

  const inviteStatus = await sendUserInviteEmail({
    userId: targetUser.id,
    name: targetUser.name,
    email: targetUser.email,
    authUserId: targetUser.authUserId,
    tenantName: tenant?.name,
    actorUserId,
  });

  await logAudit({
    tenantId,
    actorUserId,
    action: "user.invite.resend",
    entityType: "user",
    entityId: targetUser.id,
    detail: {
      email: targetUser.email,
      inviteState: inviteStatus.inviteState,
      sent: inviteStatus.sent,
    },
  });

  return inviteStatus;
}

/**
 * Admin-triggered password reset: sets mustChangePassword=true & sends 1h reset link (§11.2).
 * Admin never sees or enters a password for the user.
 */
export async function adminResetTenantUserPassword(
  tenantId: string,
  actorUserId: string,
  targetUserId: string
) {
  const [targetUser] = await db
    .select()
    .from(schema.users)
    .where(and(eq(schema.users.id, targetUserId), eq(schema.users.tenantId, tenantId)))
    .limit(1);

  if (!targetUser) {
    throw createUserError("Không tìm thấy người dùng.", 404, "USER_NOT_FOUND");
  }

  if (targetUser.inviteState !== "ACCEPTED") {
    throw createUserError(
      "Tài khoản chưa kích hoạt mật khẩu ban đầu. Vui lòng gửi lại lời mời.",
      422,
      "INVITE_NOT_ACCEPTED"
    );
  }

  await db
    .update(schema.users)
    .set({
      mustChangePassword: true,
      updatedAt: new Date().toISOString(),
    })
    .where(eq(schema.users.id, targetUser.id));

  const sent = await sendPasswordResetEmail({
    userId: targetUser.id,
    name: targetUser.name,
    email: targetUser.email,
    actorUserId,
  });

  await logAudit({
    tenantId,
    actorUserId,
    action: "user.password.reset",
    entityType: "user",
    entityId: targetUser.id,
    detail: { email: targetUser.email, emailSent: sent.sent },
  });

  return sent;
}

/**
 * Early unlock for a user temporarily locked by brute-force failures (§11.1, §12.3).
 */
export async function unlockTenantUser(
  tenantId: string,
  actorUserId: string,
  targetUserId: string
) {
  const [targetUser] = await db
    .select()
    .from(schema.users)
    .where(and(eq(schema.users.id, targetUserId), eq(schema.users.tenantId, tenantId)))
    .limit(1);

  if (!targetUser) {
    throw createUserError("Không tìm thấy người dùng.", 404, "USER_NOT_FOUND");
  }

  await clearUserFailedLogins(targetUser.id);

  await logAudit({
    tenantId,
    actorUserId,
    action: "user.unlock",
    entityType: "user",
    entityId: targetUser.id,
    detail: {
      previousFailedCount: targetUser.failedLoginCount,
      previousLockedUntilAt: targetUser.lockedUntilAt,
    },
  });

  return { ok: true };
}

/**
 * Phase 1 forbids hard-deleting users via UI/HTTP (§11.1). Kept strictly for automated
 * test cleanup when user has zero audit history; throws 422 LAST_TENANT_ADMIN or AUDIT_PROTECTED.
 */
export async function deleteTenantUser(
  tenantId: string,
  actorUserId: string,
  targetUserId: string
) {
  const [targetUser] = await db
    .select()
    .from(schema.users)
    .where(and(eq(schema.users.id, targetUserId), eq(schema.users.tenantId, tenantId)))
    .limit(1);

  if (!targetUser) {
    throw createUserError("Không tìm thấy người dùng.", 404, "USER_NOT_FOUND");
  }

  if (targetUser.role === "ADMIN") {
    const [adminCountRes] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(schema.users)
      .where(
        and(
          eq(schema.users.tenantId, tenantId),
          eq(schema.users.role, "ADMIN"),
          eq(schema.users.isActive, true),
          ne(schema.users.id, targetUserId)
        )
      );

    if ((adminCountRes?.count ?? 0) === 0) {
      throw createUserError(
        "Không thể xoá Quản trị viên cuối cùng của tổ chức.",
        422,
        "LAST_TENANT_ADMIN"
      );
    }
  }

  if (process.env.NODE_ENV !== "test") {
    throw createUserError(
      "Phase 1 không hỗ trợ xoá cứng tài khoản. Vui lòng khoá tài khoản.",
      405,
      "USER_HARD_DELETE_DISABLED"
    );
  }

  const [auditRef] = await db
    .select({ id: schema.auditLogs.id })
    .from(schema.auditLogs)
    .where(eq(schema.auditLogs.actorUserId, targetUserId))
    .limit(1);

  if (auditRef) {
    throw createUserError(
      "Người dùng đã có lịch sử hoạt động, chỉ được khoá tài khoản.",
      422,
      "USER_HAS_AUDIT_HISTORY"
    );
  }

  await db
    .delete(schema.eventAssignments)
    .where(
      and(
        eq(schema.eventAssignments.tenantId, tenantId),
        eq(schema.eventAssignments.userId, targetUserId)
      )
    );

  await db
    .delete(schema.users)
    .where(and(eq(schema.users.id, targetUserId), eq(schema.users.tenantId, tenantId)));

  await logAudit({
    tenantId,
    actorUserId,
    action: "user.delete",
    entityType: "user",
    entityId: targetUserId,
    detail: { email: targetUser.email, role: targetUser.role },
  });

  return { success: true };
}
