import { eq, and, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { enqueueJob } from "./queue";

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
 * Periodic scanner (runs every 15m via Vercel Cron or Worker trigger) (§25.7).
 * Identifies events starting soon and schedules SEND_REMINDER jobs.
 */
export async function scanAndScheduleReminders(): Promise<ReminderScanResult> {
  const now = new Date();

  // Find all OPEN events that haven't ended yet
  const openEvents = await db
    .select()
    .from(schema.events)
    .where(
      and(
        eq(schema.events.status, "OPEN"),
        sql`${schema.events.startsAt} > ${now.toISOString()}`
      )
    );

  let remindersTriggered = 0;
  const details: ReminderScanResult["details"] = [];

  for (const event of openEvents) {
    const reminderConfig = (event.reminderConfig as any) || {};
    if (!reminderConfig.autoEnabled || !Array.isArray(reminderConfig.offsetsHours)) {
      continue;
    }

    const eventStartTime = new Date(event.startsAt).getTime();
    const nowTime = now.getTime();
    const hoursUntilStart = (eventStartTime - nowTime) / (1000 * 60 * 60);

    for (const offset of reminderConfig.offsetsHours) {
      const offsetNum = Number(offset);
      if (isNaN(offsetNum) || offsetNum <= 0) continue;

      // If hours until start is <= offset, it is due for reminder
      // We check if it is within window (e.g. <= offset and event hasn't started)
      if (hoursUntilStart <= offsetNum && hoursUntilStart > 0) {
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
