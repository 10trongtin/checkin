import { eq, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { addSeconds, now, parseBillingDate } from "./clock";

export interface BillingRateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAt: string;
  count: number;
}

/**
 * Clock-aware persistent rate limit check without incrementing (§12).
 * Uses `now()` from `./clock` instead of system clock calls.
 */
export async function peekBillingRateLimit(
  key: string,
  limit: number
): Promise<BillingRateLimitResult> {
  const current = now();
  const currentIso = current.toISOString();
  const [row] = await db
    .select({
      count: schema.authRateLimits.count,
      resetAt: schema.authRateLimits.resetAt,
    })
    .from(schema.authRateLimits)
    .where(eq(schema.authRateLimits.key, key))
    .limit(1);

  const resetDate = parseBillingDate(row?.resetAt);
  if (!row || !resetDate || resetDate.getTime() <= current.getTime()) {
    return {
      allowed: true,
      remaining: limit,
      resetAt: currentIso,
      count: 0,
    };
  }

  return {
    allowed: row.count < limit,
    remaining: Math.max(0, limit - row.count),
    resetAt: row.resetAt,
    count: row.count,
  };
}

/**
 * Clock-aware atomic persistent counter in `auth_rate_limits` (§12).
 */
export async function checkBillingRateLimit(
  key: string,
  limit: number,
  windowSeconds: number
): Promise<BillingRateLimitResult> {
  const current = now();
  const nowIsoStr = current.toISOString();
  const nextResetIso = addSeconds(current, windowSeconds).toISOString();

  const [row] = await db
    .insert(schema.authRateLimits)
    .values({
      key,
      count: 1,
      resetAt: nextResetIso,
      updatedAt: nowIsoStr,
    })
    .onConflictDoUpdate({
      target: schema.authRateLimits.key,
      set: {
        count: sql`CASE
          WHEN ${schema.authRateLimits.resetAt} <= ${nowIsoStr}::timestamptz THEN 1
          ELSE ${schema.authRateLimits.count} + 1
        END`,
        resetAt: sql`CASE
          WHEN ${schema.authRateLimits.resetAt} <= ${nowIsoStr}::timestamptz THEN ${nextResetIso}::timestamptz
          ELSE ${schema.authRateLimits.resetAt}
        END`,
        updatedAt: nowIsoStr,
      },
    })
    .returning({
      count: schema.authRateLimits.count,
      resetAt: schema.authRateLimits.resetAt,
    });

  const count = row?.count ?? 1;
  return {
    allowed: count <= limit,
    remaining: Math.max(0, limit - count),
    resetAt: row?.resetAt ?? nextResetIso,
    count,
  };
}
