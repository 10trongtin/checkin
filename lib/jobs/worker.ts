import { randomUUID } from "crypto";
import { eq, and, sql, inArray, asc, isNull } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { sendRegistrationEmail } from "@/lib/email/service";
import { renderRegistrationInvitationCard } from "@/lib/ticket/render-service";
import { getEffectiveEventDomainInfo } from "@/lib/saas/domains";
import { getTenantPlanLimits } from "@/lib/saas/limits";
import { dispatchDataPush } from "@/lib/integrations/push";
import { processSystemBillingJob } from "@/lib/billing/system-email";
import { enqueueJob } from "./queue";

export interface JobProcessResult {
  processed: number;
  succeeded: number;
  failed: number;
  results: Array<{
    jobId: string;
    type: string;
    status: "SUCCEEDED" | "FAILED" | "RETRYING";
    error?: string;
  }>;
}

export async function processJob(job: typeof schema.jobs.$inferSelect): Promise<{
  status: "SUCCEEDED" | "FAILED" | "RETRYING";
  error?: string;
}> {
  const maxAttempts = 3;
  const currentAttempts = job.attempts + 1;

  try {
    switch (job.type) {
      case "RENDER_INVITATION": {
        const { registrationId, eventId, tenantId } = job.payload as {
          registrationId: string;
          eventId: string;
          tenantId: string;
        };

        const regList = await db
          .select()
          .from(schema.registrations)
          .where(eq(schema.registrations.id, registrationId))
          .limit(1);

        if (regList.length > 0 && regList[0].ticketCode && regList[0].ticketSignature) {
          const reg = regList[0];
          const eventList = await db
            .select()
            .from(schema.events)
            .where(eq(schema.events.id, eventId))
            .limit(1);
          const event = eventList[0];

          const agency = (
            await db
              .select({ name: schema.agencies.name })
              .from(schema.agencies)
              .where(eq(schema.agencies.id, reg.agencyId))
              .limit(1)
          )[0];

          let attendeeTypeName = "Khách";
          if (reg.attendeeTypeId) {
            const at = (
              await db
                .select({ name: schema.attendeeTypes.name })
                .from(schema.attendeeTypes)
                .where(eq(schema.attendeeTypes.id, reg.attendeeTypeId))
                .limit(1)
            )[0];
            if (at) attendeeTypeName = at.name;
          }

          if (!reg.ticketCode || !reg.ticketSignature || !event) {
            throw new Error(`Cannot render invitation card: registration ${reg.id} is missing ticket data or event`);
          }

          const effectiveDomain = await getEffectiveEventDomainInfo(eventId, event.slug);

          const { imageUrl } = await renderRegistrationInvitationCard({
            registration: reg,
            event,
            agencyName: agency?.name || "Khách mời",
            attendeeTypeName,
            effectiveBaseUrl: effectiveDomain.baseUrl,
            upload: true,
          });

          if (imageUrl) {
            await db
              .update(schema.registrations)
              .set({ invitationImageUrl: imageUrl, updatedAt: new Date().toISOString() })
              .where(eq(schema.registrations.id, reg.id));
          }
        }

        await db
          .update(schema.jobs)
          .set({
            status: "SUCCEEDED",
            attempts: currentAttempts,
            lastError: null,
            updatedAt: new Date().toISOString(),
          })
          .where(eq(schema.jobs.id, job.id));

        return { status: "SUCCEEDED" };
      }

      case "SEND_EMAIL": {
        if ((job.payload as Record<string, any>)?.scope === "SYSTEM") {
          const sysRes = await processSystemBillingJob(job.payload as Record<string, any>);
          if (sysRes.status === "FAILED") {
            const errMsg = sysRes.error || "Failed to send system email";
            const isFinal = currentAttempts >= maxAttempts;
            await db
              .update(schema.jobs)
              .set({
                status: isFinal ? "FAILED" : "QUEUED",
                attempts: currentAttempts,
                lastError: errMsg,
                updatedAt: new Date().toISOString(),
              })
              .where(eq(schema.jobs.id, job.id));

            return {
              status: isFinal ? "FAILED" : "RETRYING",
              error: errMsg,
            };
          }

          await db
            .update(schema.jobs)
            .set({
              status: "SUCCEEDED",
              attempts: currentAttempts,
              lastError: null,
              updatedAt: new Date().toISOString(),
            })
            .where(eq(schema.jobs.id, job.id));

          return { status: "SUCCEEDED" };
        }

        const {
          registrationId,
          type,
          sentBy,
          reminderOffsetHours,
          rejectionReason,
          emailLogId,
        } = job.payload as {
          registrationId: string;
          type: "INVITATION" | "REMINDER" | "THANK_YOU" | "REJECTION";
          sentBy?: "SYSTEM" | "ADMIN" | "USER_SELF";
          reminderOffsetHours?: number;
          rejectionReason?: string;
          emailLogId?: string;
        };

        const result = await sendRegistrationEmail({
          registrationId,
          type,
          sentBy,
          reminderOffsetHours,
          rejectionReason,
          emailLogId,
        });

        if (!result.success) {
          throw new Error(result.errorMessage || "Email delivery failed");
        }

        await db
          .update(schema.jobs)
          .set({
            status: "SUCCEEDED",
            attempts: currentAttempts,
            lastError: null,
            updatedAt: new Date().toISOString(),
          })
          .where(eq(schema.jobs.id, job.id));

        return { status: "SUCCEEDED" };
      }

      case "SEND_REMINDER": {
        const { eventId, tenantId, offsetHours } = job.payload as {
          eventId: string;
          tenantId: string;
          offsetHours: number;
        };

        const { featureFlags } = await getTenantPlanLimits(tenantId);
        if (!featureFlags.bulkRemindersEnabled) {
          const disabledMsg = "Tính năng nhắc lịch tự động đang tắt bởi Super Admin";
          await db
            .update(schema.jobs)
            .set({
              status: "FAILED",
              attempts: currentAttempts,
              lastError: disabledMsg,
              updatedAt: new Date().toISOString(),
            })
            .where(eq(schema.jobs.id, job.id));
          return { status: "FAILED", error: disabledMsg };
        }

        const eligibleRegistrations = await db
          .select({ id: schema.registrations.id, email: schema.registrations.email })
          .from(schema.registrations)
          .where(
            and(
              eq(schema.registrations.eventId, eventId),
              eq(schema.registrations.status, "REGISTERED"),
              isNull(schema.registrations.deletedAt),
              sql`${schema.registrations.checkedInAt} IS NULL`
            )
          );

        for (const reg of eligibleRegistrations) {
          const dedupeKey = `reminder:${eventId}:${reg.id}:${offsetHours}`;
          const emailLogId = randomUUID();
          const enqueued = await enqueueJob({
            tenantId,
            type: "SEND_EMAIL",
            payload: {
              registrationId: reg.id,
              type: "REMINDER",
              sentBy: "SYSTEM",
              reminderOffsetHours: offsetHours,
              emailLogId,
            },
            dedupeKey,
          });

          if (!enqueued.isDuplicate) {
            await db
              .insert(schema.emailLogs)
              .values({
                id: emailLogId,
                tenantId,
                registrationId: reg.id,
                eventId,
                type: "REMINDER",
                toEmail: reg.email,
                subject: `Nhắc lịch tham dự sự kiện`,
                status: "QUEUED",
                sentBy: "SYSTEM",
                reminderOffsetHours: offsetHours,
              })
              .onConflictDoNothing();
          }
        }

        await db
          .update(schema.jobs)
          .set({
            status: "SUCCEEDED",
            attempts: currentAttempts,
            lastError: null,
            updatedAt: new Date().toISOString(),
          })
          .where(eq(schema.jobs.id, job.id));

        return { status: "SUCCEEDED" };
      }

      case "PUSH_REGISTRATION": {
        const { eventId, tenantId, registrationId, eventKind, dedupeKey } = job.payload as {
          eventId: string;
          tenantId: string;
          registrationId?: string;
          eventKind: "REGISTRATION_CREATED" | "REGISTRATION_APPROVED" | "CHECKED_IN" | "TEST";
          dedupeKey: string;
        };

        const result = await dispatchDataPush({
          eventId,
          tenantId,
          registrationId,
          eventKind,
          dedupeKey,
        });

        if (!result.success) {
          if (result.disabledBySuperAdmin) {
            const disabledMsg =
              result.error || "Tính năng đẩy dữ liệu đang tắt bởi Super Admin";
            await db
              .update(schema.jobs)
              .set({
                status: "FAILED",
                attempts: currentAttempts,
                lastError: disabledMsg,
                updatedAt: new Date().toISOString(),
              })
              .where(eq(schema.jobs.id, job.id));

            return { status: "FAILED", error: disabledMsg };
          }
          throw new Error(result.error || "Data push delivery failed");
        }

        await db
          .update(schema.jobs)
          .set({
            status: "SUCCEEDED",
            attempts: currentAttempts,
            lastError: null,
            updatedAt: new Date().toISOString(),
          })
          .where(eq(schema.jobs.id, job.id));

        return { status: "SUCCEEDED" };
      }

      default:
        throw new Error(`Unsupported job type: ${job.type}`);
    }
  } catch (error: any) {
    const errorMsg = error.message || "Unknown error occurred";

    if (currentAttempts >= maxAttempts) {
      await db
        .update(schema.jobs)
        .set({
          status: "FAILED",
          attempts: currentAttempts,
          lastError: errorMsg,
          updatedAt: new Date().toISOString(),
        })
        .where(eq(schema.jobs.id, job.id));

      return { status: "FAILED", error: errorMsg };
    } else {
      // Exponential backoff: 30s * 2^(attempts-1)
      const backoffSeconds = 30 * Math.pow(2, currentAttempts - 1);
      const nextRunAfter = new Date(Date.now() + backoffSeconds * 1000).toISOString();

      await db
        .update(schema.jobs)
        .set({
          status: "QUEUED",
          attempts: currentAttempts,
          runAfter: nextRunAfter,
          lastError: errorMsg,
          updatedAt: new Date().toISOString(),
        })
        .where(eq(schema.jobs.id, job.id));

      return { status: "RETRYING", error: errorMsg };
    }
  }
}

/**
 * Worker polling loop that executes queued jobs up to batchSize.
 */
export async function processNextJobs(batchSize = 10, tenantId?: string): Promise<JobProcessResult> {
  const claimedJobs = await db.transaction(async (tx) => {
    const conditions = [
      eq(schema.jobs.status, "QUEUED"),
      sql`${schema.jobs.runAfter} <= (NOW() + interval '10 seconds')`,
    ];
    if (tenantId) {
      conditions.push(eq(schema.jobs.tenantId, tenantId));
    }

    const queuedJobs = await tx
      .select()
      .from(schema.jobs)
      .where(and(...conditions))
      .orderBy(asc(schema.jobs.attempts), asc(schema.jobs.createdAt))
      .limit(batchSize)
      .for("update", { skipLocked: true });

    if (queuedJobs.length === 0) {
      return [];
    }

    // Atomically mark claimed jobs as RUNNING before releasing row locks
    const jobIds = queuedJobs.map((j) => j.id);
    await tx
      .update(schema.jobs)
      .set({
        status: "RUNNING",
        updatedAt: new Date().toISOString(),
      })
      .where(inArray(schema.jobs.id, jobIds));

    return queuedJobs;
  });

  if (claimedJobs.length === 0) {
    return {
      processed: 0,
      succeeded: 0,
      failed: 0,
      results: [],
    };
  }

  let succeeded = 0;
  let failed = 0;
  const results: JobProcessResult["results"] = [];

  for (const job of claimedJobs) {
    const outcome = await processJob(job);
    if (outcome.status === "SUCCEEDED") {
      succeeded++;
    } else {
      failed++;
    }

    results.push({
      jobId: job.id,
      type: job.type,
      status: outcome.status,
      error: outcome.error,
    });
  }

  return {
    processed: claimedJobs.length,
    succeeded,
    failed,
    results,
  };
}
