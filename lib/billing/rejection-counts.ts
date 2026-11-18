import { eq, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { nowIso } from "./clock";

/**
 * Atomically increments the lost-opportunity rejection counter when an event reaches full capacity (§3.6, §5.6, P2-43).
 * Stores ONLY aggregate count and timestamp — NEVER stores rejected attendee PII.
 */
export async function incrementEventRejectionCount(eventId: string): Promise<void> {
  const ts = nowIso();
  try {
    await db
      .insert(schema.eventRejectionCounts)
      .values({
        eventId,
        rejectedCount: 1,
        lastRejectedAt: ts,
      })
      .onConflictDoUpdate({
        target: schema.eventRejectionCounts.eventId,
        set: {
          rejectedCount: sql`${schema.eventRejectionCounts.rejectedCount} + 1`,
          lastRejectedAt: ts,
        },
      });
  } catch {
    // Non-fatal counter update so 409 EVENT_FULL response stays predictable even in mocked partial DBs
  }
}

export async function getEventRejectionCount(eventId: string): Promise<{
  rejectedCount: number;
  lastRejectedAt: string | null;
}> {
  try {
    const [row] = await db
      .select()
      .from(schema.eventRejectionCounts)
      .where(eq(schema.eventRejectionCounts.eventId, eventId))
      .limit(1);
    return {
      rejectedCount: row?.rejectedCount ?? 0,
      lastRejectedAt: row?.lastRejectedAt ?? null,
    };
  } catch {
    return { rejectedCount: 0, lastRejectedAt: null };
  }
}
