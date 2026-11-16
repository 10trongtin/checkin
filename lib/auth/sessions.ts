import { and, desc, eq, gt, isNull, ne, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { getSupabaseServiceClient } from "@/lib/auth/supabase";
import { getSystemSettings } from "@/lib/super/system-settings";

export interface UserSessionView {
  id: string;
  userAgent: string | null;
  ip: string | null;
  lastActiveAt: string;
  expiresAt: string;
  createdAt: string;
  isCurrent: boolean;
}

const LAST_ACTIVE_TOUCH_THROTTLE_MS = 60 * 1000;

/**
 * Creates a server-side session record bound to the user and optional tenant (§11.2, §12.3).
 */
export async function createUserSession(params: {
  userId: string;
  tenantId: string | null;
  userAgent?: string | null;
  ip?: string | null;
  sessionHours?: number;
}): Promise<{ id: string; expiresAt: string; maxAgeSeconds: number }> {
  const settings = await getSystemSettings();
  const sessionHours =
    typeof params.sessionHours === "number" && params.sessionHours > 0
      ? params.sessionHours
      : settings.security.sessionHours || 12;

  const maxAgeSeconds = Math.round(sessionHours * 3600);
  const expiresAt = new Date(Date.now() + maxAgeSeconds * 1000).toISOString();

  const [created] = await db
    .insert(schema.userSessions)
    .values({
      userId: params.userId,
      tenantId: params.tenantId,
      userAgent: params.userAgent ? params.userAgent.slice(0, 500) : null,
      ip: params.ip ? params.ip.slice(0, 100) : null,
      expiresAt,
    })
    .returning({
      id: schema.userSessions.id,
      expiresAt: schema.userSessions.expiresAt,
    });

  return {
    id: created.id,
    expiresAt: created.expiresAt,
    maxAgeSeconds,
  };
}

/**
 * Validates that a session cookie points to an active, unrevoked, unexpired DB session.
 * Rejects immediately after user lock, tenant suspension, password change/reset, or logout.
 */
export async function validateUserSession(
  sessionId: string,
  userId: string
): Promise<{ valid: boolean; reason?: "SESSION_NOT_FOUND" | "SESSION_REVOKED" | "SESSION_EXPIRED" }> {
  const [session] = await db
    .select({
      id: schema.userSessions.id,
      userId: schema.userSessions.userId,
      expiresAt: schema.userSessions.expiresAt,
      revokedAt: schema.userSessions.revokedAt,
      lastActiveAt: schema.userSessions.lastActiveAt,
    })
    .from(schema.userSessions)
    .where(
      and(
        eq(schema.userSessions.id, sessionId),
        eq(schema.userSessions.userId, userId)
      )
    )
    .limit(1);

  if (!session) {
    return { valid: false, reason: "SESSION_NOT_FOUND" };
  }
  if (session.revokedAt) {
    return { valid: false, reason: "SESSION_REVOKED" };
  }
  if (new Date(session.expiresAt).getTime() <= Date.now()) {
    return { valid: false, reason: "SESSION_EXPIRED" };
  }

  // Throttle lastActiveAt writes to at most once per minute per session
  const lastActiveMs = new Date(session.lastActiveAt).getTime();
  if (Date.now() - lastActiveMs > LAST_ACTIVE_TOUCH_THROTTLE_MS) {
    await db
      .update(schema.userSessions)
      .set({ lastActiveAt: new Date().toISOString() })
      .where(eq(schema.userSessions.id, session.id))
      .catch(() => {});
  }

  return { valid: true };
}

/**
 * Lists active sessions for the signed-in user's Profile screen (§11.2, API #36).
 */
export async function listUserActiveSessions(
  userId: string,
  currentSessionId?: string | null
): Promise<UserSessionView[]> {
  const nowIso = new Date().toISOString();
  const rows = await db
    .select({
      id: schema.userSessions.id,
      userAgent: schema.userSessions.userAgent,
      ip: schema.userSessions.ip,
      lastActiveAt: schema.userSessions.lastActiveAt,
      expiresAt: schema.userSessions.expiresAt,
      createdAt: schema.userSessions.createdAt,
    })
    .from(schema.userSessions)
    .where(
      and(
        eq(schema.userSessions.userId, userId),
        isNull(schema.userSessions.revokedAt),
        gt(schema.userSessions.expiresAt, nowIso)
      )
    )
    .orderBy(desc(schema.userSessions.lastActiveAt));

  return rows.map((row) => ({
    ...row,
    isCurrent: Boolean(currentSessionId && row.id === currentSessionId),
  }));
}

/**
 * Returns active session count for Admin / Super Admin user detail views (§11.1, §11.2).
 */
export async function countUserActiveSessions(userId: string): Promise<number> {
  const nowIso = new Date().toISOString();
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(schema.userSessions)
    .where(
      and(
        eq(schema.userSessions.userId, userId),
        isNull(schema.userSessions.revokedAt),
        gt(schema.userSessions.expiresAt, nowIso)
      )
    );

  return row?.count ?? 0;
}

/**
 * Revokes a single session owned by `userId` (self logout / single-device sign-out).
 */
export async function revokeSessionById(
  sessionId: string,
  userId: string,
  reason = "USER_LOGOUT"
): Promise<boolean> {
  const updated = await db
    .update(schema.userSessions)
    .set({
      revokedAt: new Date().toISOString(),
      revokeReason: reason,
    })
    .where(
      and(
        eq(schema.userSessions.id, sessionId),
        eq(schema.userSessions.userId, userId),
        isNull(schema.userSessions.revokedAt)
      )
    )
    .returning({ id: schema.userSessions.id });

  return updated.length > 0;
}

async function bestEffortSupabaseGlobalSignOut(authUserId: string | null | undefined): Promise<void> {
  if (!authUserId) return;
  const supabaseAdmin = getSupabaseServiceClient();
  if (!supabaseAdmin) return;
  try {
    await supabaseAdmin.auth.admin.signOut(authUserId, "global");
  } catch {
    // App session revocation remains authoritative even when Supabase admin key is unavailable
  }
}

/**
 * Immediately revokes all active sessions for a user (optionally keeping `exceptSessionId`
 * when the user changes their own password while signed in — §11.2, §12.3).
 */
export async function revokeAllUserSessions(
  userId: string,
  reason: string,
  exceptSessionId?: string | null
): Promise<number> {
  const conditions = [
    eq(schema.userSessions.userId, userId),
    isNull(schema.userSessions.revokedAt),
  ];
  if (exceptSessionId) {
    conditions.push(ne(schema.userSessions.id, exceptSessionId));
  }

  const revoked = await db
    .update(schema.userSessions)
    .set({
      revokedAt: new Date().toISOString(),
      revokeReason: reason,
    })
    .where(and(...conditions))
    .returning({ id: schema.userSessions.id });

  if (!exceptSessionId) {
    const [u] = await db
      .select({ authUserId: schema.users.authUserId })
      .from(schema.users)
      .where(eq(schema.users.id, userId))
      .limit(1);
    await bestEffortSupabaseGlobalSignOut(u?.authUserId);
  }

  return revoked.length;
}

/**
 * Immediately revokes all active sessions belonging to a suspended tenant (§17.8, §12.3).
 */
export async function revokeAllTenantSessions(
  tenantId: string,
  reason = "TENANT_SUSPENDED"
): Promise<number> {
  const revoked = await db
    .update(schema.userSessions)
    .set({
      revokedAt: new Date().toISOString(),
      revokeReason: reason,
    })
    .where(
      and(
        eq(schema.userSessions.tenantId, tenantId),
        isNull(schema.userSessions.revokedAt)
      )
    )
    .returning({ id: schema.userSessions.id });

  const tenantUsers = await db
    .select({ authUserId: schema.users.authUserId })
    .from(schema.users)
    .where(eq(schema.users.tenantId, tenantId));

  for (const u of tenantUsers) {
    await bestEffortSupabaseGlobalSignOut(u.authUserId);
  }

  return revoked.length;
}
