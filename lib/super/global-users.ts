import { and, desc, eq, ne, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { logAudit } from "@/lib/audit/log";
import {
  adminResetTenantUserPassword,
  computeEffectiveInviteState,
  resendTenantUserInvite,
  unlockTenantUser,
  updateTenantUser,
} from "@/lib/admin/users";
import { sendPasswordResetEmail, sendUserInviteEmail } from "@/lib/auth/emails";
import { countUserActiveSessions, revokeAllUserSessions } from "@/lib/auth/sessions";
import { clearUserFailedLogins } from "@/lib/auth/lockout";
import { assertNotLastActiveSuperAdmin } from "@/lib/super/tenants";

function createGlobalUserError(message: string, statusCode: number, code: string): Error {
  const err: any = new Error(message);
  err.statusCode = statusCode;
  err.code = code;
  return err;
}

export async function listGlobalUsers(filters?: {
  search?: string;
  tenantId?: string;
  role?: string;
  status?: "ACTIVE" | "LOCKED" | "TEMP_LOCKED" | "PENDING_INVITE";
  page?: number;
  pageSize?: number;
}) {
  const nowIso = new Date().toISOString();
  const rows = await db
    .select({
      id: schema.users.id,
      tenantId: schema.users.tenantId,
      tenantName: schema.tenants.name,
      tenantSlug: schema.tenants.slug,
      name: schema.users.name,
      email: schema.users.email,
      phone: schema.users.phone,
      role: schema.users.role,
      isActive: schema.users.isActive,
      inviteState: schema.users.inviteState,
      inviteExpiresAt: schema.users.inviteExpiresAt,
      failedLoginCount: schema.users.failedLoginCount,
      lockedUntilAt: schema.users.lockedUntilAt,
      lastLoginAt: schema.users.lastLoginAt,
      createdAt: schema.users.createdAt,
    })
    .from(schema.users)
    .leftJoin(schema.tenants, eq(schema.users.tenantId, schema.tenants.id))
    .orderBy(desc(schema.users.createdAt));

  let items = rows.map((u) => {
    const isTempLocked = Boolean(
      u.lockedUntilAt && new Date(u.lockedUntilAt).getTime() > Date.now()
    );
    const effectiveInviteState = computeEffectiveInviteState(
      u.inviteState,
      u.inviteExpiresAt
    );
    return {
      ...u,
      effectiveInviteState,
      isTempLocked,
    };
  });

  const search = filters?.search?.trim().toLowerCase();
  if (search) {
    items = items.filter(
      (u) =>
        u.name.toLowerCase().includes(search) ||
        u.email.toLowerCase().includes(search) ||
        (u.phone || "").toLowerCase().includes(search) ||
        (u.tenantName || "").toLowerCase().includes(search)
    );
  }
  if (filters?.tenantId === "SYSTEM") {
    items = items.filter((u) => !u.tenantId);
  } else if (filters?.tenantId) {
    items = items.filter((u) => u.tenantId === filters.tenantId);
  }
  if (filters?.role) {
    items = items.filter((u) => u.role === filters.role);
  }
  if (filters?.status === "ACTIVE") {
    items = items.filter((u) => u.isActive && !u.isTempLocked);
  } else if (filters?.status === "LOCKED") {
    items = items.filter((u) => !u.isActive);
  } else if (filters?.status === "TEMP_LOCKED") {
    items = items.filter((u) => u.isTempLocked);
  } else if (filters?.status === "PENDING_INVITE") {
    items = items.filter((u) => u.effectiveInviteState !== "ACCEPTED");
  }

  const pageSize = Math.min(100, Math.max(1, filters?.pageSize || 20));
  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(totalPages, Math.max(1, filters?.page || 1));
  const offset = (page - 1) * pageSize;

  return {
    users: items.slice(offset, offset + pageSize),
    total,
    page,
    pageSize,
    totalPages,
    nowIso,
  };
}

export async function getGlobalUserDetail(actorUserId: string, targetUserId: string, ip?: string | null) {
  const [user] = await db
    .select({
      id: schema.users.id,
      tenantId: schema.users.tenantId,
      tenantName: schema.tenants.name,
      tenantSlug: schema.tenants.slug,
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
      createdAt: schema.users.createdAt,
      updatedAt: schema.users.updatedAt,
    })
    .from(schema.users)
    .leftJoin(schema.tenants, eq(schema.users.tenantId, schema.tenants.id))
    .where(eq(schema.users.id, targetUserId))
    .limit(1);

  if (!user) {
    throw createGlobalUserError("Tài khoản không tồn tại.", 404, "USER_NOT_FOUND");
  }

  const sessions = await db
    .select()
    .from(schema.userSessions)
    .where(eq(schema.userSessions.userId, targetUserId))
    .orderBy(desc(schema.userSessions.createdAt))
    .limit(20);

  const activityLogs = await db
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
      sql`${schema.auditLogs.actorUserId} = ${targetUserId} OR (${schema.auditLogs.entityType} = 'user' AND ${schema.auditLogs.entityId} = ${targetUserId})`
    )
    .orderBy(desc(schema.auditLogs.createdAt))
    .limit(40);

  const activeSessionsCount = await countUserActiveSessions(targetUserId);

  await logAudit({
    tenantId: user.tenantId,
    actorUserId,
    action: "super.global_user.view",
    entityType: "user",
    entityId: targetUserId,
    ip,
  });

  return {
    user: {
      ...user,
      effectiveInviteState: computeEffectiveInviteState(
        user.inviteState,
        user.inviteExpiresAt
      ),
      isTempLocked: Boolean(
        user.lockedUntilAt && new Date(user.lockedUntilAt).getTime() > Date.now()
      ),
      activeSessionsCount,
    },
    sessions,
    activityLogs,
  };
}

export async function handleGlobalUserAction(
  actorUserId: string,
  targetUserId: string,
  action: "resend-invite" | "reset-password" | "unlock" | "lock" | "activate" | "revoke-sessions",
  ip?: string | null
) {
  const [target] = await db
    .select()
    .from(schema.users)
    .where(eq(schema.users.id, targetUserId))
    .limit(1);

  if (!target) {
    throw createGlobalUserError("Tài khoản không tồn tại.", 404, "USER_NOT_FOUND");
  }

  // Tenant-scoped users delegate to established tenant user lifecycle helpers (422 LAST_TENANT_ADMIN safe)
  if (target.tenantId) {
    if (action === "resend-invite") {
      return await resendTenantUserInvite(target.tenantId, actorUserId, target.id);
    }
    if (action === "reset-password") {
      return await adminResetTenantUserPassword(target.tenantId, actorUserId, target.id);
    }
    if (action === "unlock") {
      return await unlockTenantUser(target.tenantId, actorUserId, target.id);
    }
    if (action === "lock") {
      if (target.id === actorUserId) {
        throw createGlobalUserError("Không thể tự khoá tài khoản của chính mình.", 422, "CANNOT_SELF_LOCK");
      }
      return await updateTenantUser(target.tenantId, actorUserId, target.id, { isActive: false });
    }
    if (action === "activate") {
      return await updateTenantUser(target.tenantId, actorUserId, target.id, { isActive: true });
    }
  } else {
    // SUPER_ADMIN / system-level user handling
    if (action === "resend-invite") {
      return await sendUserInviteEmail({
        userId: target.id,
        name: target.name,
        email: target.email,
        authUserId: target.authUserId,
        tenantName: "Hệ thống Quản trị Nền tảng",
        actorUserId,
      });
    }
    if (action === "reset-password") {
      const [updated] = await db
        .update(schema.users)
        .set({ mustChangePassword: true, updatedAt: new Date().toISOString() })
        .where(eq(schema.users.id, target.id))
        .returning();

      const emailRes = await sendPasswordResetEmail({
        userId: target.id,
        name: target.name,
        email: target.email,
        actorUserId,
      });

      await logAudit({
        tenantId: null,
        actorUserId,
        action: "super.admin_user.reset_password",
        entityType: "user",
        entityId: target.id,
        detail: { emailSent: emailRes.sent },
        ip,
      });

      return { user: updated, resetStatus: emailRes };
    }
    if (action === "unlock") {
      await clearUserFailedLogins(target.id);
      await logAudit({
        tenantId: null,
        actorUserId,
        action: "super.admin_user.unlock",
        entityType: "user",
        entityId: target.id,
        ip,
      });
      return { unlocked: true };
    }
    if (action === "lock") {
      if (target.id === actorUserId) {
        throw createGlobalUserError("Không thể tự khoá tài khoản của chính mình.", 422, "CANNOT_SELF_LOCK");
      }
      await assertNotLastActiveSuperAdmin(target.id, { isActive: false });
      const [updated] = await db
        .update(schema.users)
        .set({ isActive: false, updatedAt: new Date().toISOString() })
        .where(eq(schema.users.id, target.id))
        .returning();

      const revokedSessions = await revokeAllUserSessions(target.id, "SUPER_ADMIN_LOCKED");
      await logAudit({
        tenantId: null,
        actorUserId,
        action: "super.admin_user.lock",
        entityType: "user",
        entityId: target.id,
        detail: { revokedSessions },
        ip,
      });
      return { user: updated, revokedSessions };
    }
    if (action === "activate") {
      const [updated] = await db
        .update(schema.users)
        .set({ isActive: true, updatedAt: new Date().toISOString() })
        .where(eq(schema.users.id, target.id))
        .returning();

      await logAudit({
        tenantId: null,
        actorUserId,
        action: "super.admin_user.activate",
        entityType: "user",
        entityId: target.id,
        ip,
      });
      return { user: updated };
    }
  }

  if (action === "revoke-sessions") {
    const revokedSessions = await revokeAllUserSessions(target.id, "SUPER_ADMIN_FORCE_LOGOUT");
    await logAudit({
      tenantId: target.tenantId,
      actorUserId,
      action: "super.user.sessions_revoked",
      entityType: "user",
      entityId: target.id,
      detail: { revokedSessions },
      ip,
    });
    return { revokedSessions };
  }

  throw createGlobalUserError("Hành động không hợp lệ.", 422, "INVALID_ACTION");
}
