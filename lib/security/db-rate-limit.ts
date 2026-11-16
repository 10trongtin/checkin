import { sql } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";

export interface PersistentRateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAt: string;
}

/**
 * Atomic Postgres sliding-window counter for security-sensitive auth endpoints
 * (e.g., forgot-password: 5/hr/email + 20/hr/IP across all serverless instances, §11.2, API #35).
 */
export async function checkPersistentRateLimit(
  key: string,
  limit: number,
  windowSeconds: number
): Promise<PersistentRateLimitResult> {
  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  const nextResetIso = new Date(now + windowSeconds * 1000).toISOString();

  const [row] = await db
    .insert(schema.authRateLimits)
    .values({
      key,
      count: 1,
      resetAt: nextResetIso,
      updatedAt: nowIso,
    })
    .onConflictDoUpdate({
      target: schema.authRateLimits.key,
      set: {
        count: sql`CASE
          WHEN ${schema.authRateLimits.resetAt} <= ${nowIso}::timestamptz THEN 1
          ELSE ${schema.authRateLimits.count} + 1
        END`,
        resetAt: sql`CASE
          WHEN ${schema.authRateLimits.resetAt} <= ${nowIso}::timestamptz THEN ${nextResetIso}::timestamptz
          ELSE ${schema.authRateLimits.resetAt}
        END`,
        updatedAt: nowIso,
      },
    })
    .returning({
      count: schema.authRateLimits.count,
      resetAt: schema.authRateLimits.resetAt,
    });

  const currentCount = row?.count ?? 1;
  return {
    allowed: currentCount <= limit,
    remaining: Math.max(0, limit - currentCount),
    resetAt: row?.resetAt ?? nextResetIso,
  };
}
