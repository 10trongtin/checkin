import { eq, and, sql, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { enqueueJob } from "./queue";
import { resolveFeatureFlags } from "@/lib/saas/limits";

export interface ReminderScanResult {
  eventsScanned: number;
  remindersTriggered: number;
  details: Array<{
    eventId: string;
    offsetHours: number;
    jobId: string;
    isDuplicate: boolean;
  }>;
}

/**
 * Periodic scanner (called every 15m by external cron or once/day fallback on Vercel Hobby) (§25.7).
 * Identifies events starting within configured offset windows (e.g. 24h and 3h) and schedules SEND_REMINDER jobs.
 */
export async function scanAndScheduleReminders(now: Date = new Date()): Promise<ReminderScanResult> {
  // Find all OPEN events that haven't started yet
  const openEvents = await db
    .select({
      event: schema.events,
      tenantFeatureFlags: schema.tenants.featureFlags,
    })
    .from(schema.events)
    .innerJoin(schema.tenants, eq(schema.events.tenantId, schema.tenants.id))
    .where(
      and(
        eq(schema.events.status, "OPEN"),
        sql`${schema.events.startsAt} > ${now.toISOString()}`
      )
    );

  let remindersTriggered = 0;
  const details: ReminderScanResult["details"] = [];

  for (const row of openEvents) {
    const event = row.event;
    const tenantFlags = resolveFeatureFlags(row.tenantFeatureFlags);
    if (!tenantFlags.bulkRemindersEnabled) {
      continue;
    }

    const reminderConfig = (event.reminderConfig as any) || {};
    if (!reminderConfig.autoEnabled || !Array.isArray(reminderConfig.offsetsHours)) {
      continue;
    }

    const sortedOffsets: number[] = Array.from(
      new Set<number>(
        reminderConfig.offsetsHours
          .map((o: unknown) => Number(o))
          .filter((n: number) => Number.isFinite(n) && n > 0)
      )
    ).sort((a, b) => a - b);

    if (sortedOffsets.length === 0) {
      continue;
    }

    const eventStartTime = new Date(event.startsAt).getTime();
    const nowTime = now.getTime();
    const hoursUntilStart = (eventStartTime - nowTime) / (1000 * 60 * 60);

    for (let i = 0; i < sortedOffsets.length; i++) {
      const offsetNum = sortedOffsets[i];
      const lowerBoundHours = i > 0 ? sortedOffsets[i - 1] : 0;

      // Trigger each offset only within its own window: (lowerBoundHours, offsetNum]
      // e.g. for [24, 3]: (3, 24] triggers 24h reminder; (0, 3] triggers 3h reminder.
      if (hoursUntilStart <= offsetNum && hoursUntilStart > lowerBoundHours) {
        const dedupeKey = `reminder_job:${event.id}:${offsetNum}`;

        const enq = await enqueueJob({
          tenantId: event.tenantId,
          type: "SEND_REMINDER",
          payload: {
            eventId: event.id,
            tenantId: event.tenantId,
            offsetHours: offsetNum,
          },
          dedupeKey,
        });

        if (!enq.isDuplicate) {
          remindersTriggered++;
        }

        details.push({
          eventId: event.id,
          offsetHours: offsetNum,
          jobId: enq.jobId,
          isDuplicate: enq.isDuplicate,
        });
      }
    }
  }

  return {
    eventsScanned: openEvents.length,
    remindersTriggered,
    details,
  };
}

/**
 * Transitions PENDING_APPROVAL registrations to EXPIRED once their event's startsAt has passed (§4.2, §25.4).
 * Never auto-approves or generates QR/tickets; automatically frees held event/slot capacity.
 */
export async function expirePendingApprovalsAfterEventStart(
  now: Date = new Date()
): Promise<{ expiredCount: number; eventIds: string[] }> {
  const nowIso = now.toISOString();
  const startedEvents = await db
    .select({ id: schema.events.id })
    .from(schema.events)
    .where(
      and(
        inArray(schema.events.status, ["OPEN", "CLOSED"]),
        sql`${schema.events.startsAt} <= ${nowIso}`
      )
    );

  if (startedEvents.length === 0) {
    return { expiredCount: 0, eventIds: [] };
  }

  const startedEventIds = startedEvents.map((e) => e.id);
  const expiredRows = await db
    .update(schema.registrations)
    .set({
      status: "EXPIRED",
      updatedAt: nowIso,
    })
    .where(
      and(
        inArray(schema.registrations.eventId, startedEventIds),
        eq(schema.registrations.status, "PENDING_APPROVAL")
      )
    )
    .returning({
      id: schema.registrations.id,
      eventId: schema.registrations.eventId,
    });

  return {
    expiredCount: expiredRows.length,
    eventIds: Array.from(new Set(expiredRows.map((r) => r.eventId))),
  };
}
