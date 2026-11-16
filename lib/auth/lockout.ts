import { eq, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { getSystemSettings } from "@/lib/super/system-settings";

export interface UserLockoutStatus {
  locked: boolean;
  lockedUntilAt: string | null;
  failedLoginCount: number;
  userId: string | null;
}

/**
 * Checks DB-persisted temporary brute-force lockout for a user email (§12.3).
 * Temporary lock auto-expires when `lockedUntilAt <= now()`.
 */
export async function checkUserLockoutByEmail(email: string): Promise<UserLockoutStatus> {
  const normalized = email.trim().toLowerCase();
  const [user] = await db
    .select({
      id: schema.users.id,
      failedLoginCount: schema.users.failedLoginCount,
      lockedUntilAt: schema.users.lockedUntilAt,
    })
    .from(schema.users)
    .where(eq(schema.users.email, normalized))
    .limit(1);

  if (!user) {
    return {
      locked: false,
      lockedUntilAt: null,
      failedLoginCount: 0,
      userId: null,
    };
  }

  const lockMs = user.lockedUntilAt ? new Date(user.lockedUntilAt).getTime() : 0;
  const locked = lockMs > Date.now();

  return {
    locked,
    lockedUntilAt: locked ? user.lockedUntilAt : null,
    failedLoginCount: user.failedLoginCount,
    userId: user.id,
  };
}

/**
 * Atomically increments `failedLoginCount` on a failed login or wrong current-password
 * and locks the account temporarily when reaching `maxFailedLogins` (default 5 -> 15 min, §12.3).
 */
export async function recordUserFailedLoginById(userId: string): Promise<{
  locked: boolean;
  lockedUntilAt: string | null;
  attemptsLeft: number;
  failedLoginCount: number;
}> {
  const settings = await getSystemSettings();
  const maxFailed = Math.max(1, settings.security.maxFailedLogins || 5);
  const lockoutMinutes = Math.max(1, settings.security.lockoutMinutes || 15);
  const nowIso = new Date().toISOString();
  const nextLockUntil = new Date(Date.now() + lockoutMinutes * 60 * 1000).toISOString();

  // If a prior temporary lock already expired, restart counter cleanly at 1.
  const [updated] = await db
    .update(schema.users)
    .set({
      failedLoginCount: sql`CASE
        WHEN ${schema.users.lockedUntilAt} IS NOT NULL AND ${schema.users.lockedUntilAt} <= ${nowIso}::timestamptz
        THEN 1
        ELSE ${schema.users.failedLoginCount} + 1
      END`,
      lockedUntilAt: sql`CASE
        WHEN (
          CASE
            WHEN ${schema.users.lockedUntilAt} IS NOT NULL AND ${schema.users.lockedUntilAt} <= ${nowIso}::timestamptz
            THEN 1
            ELSE ${schema.users.failedLoginCount} + 1
          END
        ) >= ${maxFailed}
        THEN ${nextLockUntil}::timestamptz
        ELSE NULL
      END`,
      updatedAt: nowIso,
    })
    .where(eq(schema.users.id, userId))
    .returning({
      failedLoginCount: schema.users.failedLoginCount,
      lockedUntilAt: schema.users.lockedUntilAt,
    });

  if (!updated) {
    return {
      locked: false,
      lockedUntilAt: null,
      attemptsLeft: maxFailed,
      failedLoginCount: 0,
    };
  }

  const locked = Boolean(
    updated.lockedUntilAt && new Date(updated.lockedUntilAt).getTime() > Date.now()
  );

  return {
    locked,
    lockedUntilAt: updated.lockedUntilAt,
    attemptsLeft: Math.max(0, maxFailed - updated.failedLoginCount),
    failedLoginCount: updated.failedLoginCount,
  };
}

/**
 * Convenience wrapper for login failures keyed by normalized email.
 */
export async function recordUserFailedLoginByEmail(email: string): Promise<{
  locked: boolean;
  lockedUntilAt: string | null;
  attemptsLeft: number;
}> {
  const normalized = email.trim().toLowerCase();
  const [user] = await db
    .select({ id: schema.users.id })
    .from(schema.users)
    .where(eq(schema.users.email, normalized))
    .limit(1);

  if (!user) {
    const settings = await getSystemSettings();
    const maxFailed = Math.max(1, settings.security.maxFailedLogins || 5);
    return {
      locked: false,
      lockedUntilAt: null,
      attemptsLeft: maxFailed,
    };
  }

  return await recordUserFailedLoginById(user.id);
}

/**
 * Resets failed login count and clears any temporary lockout on login success
 * or manual Admin/Super Admin unlock (§11.1, §12.3).
 */
export async function clearUserFailedLogins(userId: string): Promise<void> {
  await db
    .update(schema.users)
    .set({
      failedLoginCount: 0,
      lockedUntilAt: null,
      updatedAt: new Date().toISOString(),
    })
    .where(eq(schema.users.id, userId));
}
