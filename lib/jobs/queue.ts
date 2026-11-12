import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";

export type JobType =
  | "RENDER_INVITATION"
  | "SEND_EMAIL"
  | "SEND_REMINDER"
  | "PUSH_REGISTRATION"
  | "IMPORT_INVITES";

export interface EnqueueJobParams {
  tenantId: string;
  type: JobType;
  payload: Record<string, any>;
  dedupeKey?: string;
  runAfter?: Date | string;
}

export async function enqueueJob(params: EnqueueJobParams): Promise<{
  jobId: string;
  isDuplicate: boolean;
}> {
  const { tenantId, type, payload, dedupeKey, runAfter } = params;

  // Check if dedupeKey exists
  if (dedupeKey) {
    const existing = await db
      .select({ id: schema.jobs.id, status: schema.jobs.status })
      .from(schema.jobs)
      .where(eq(schema.jobs.dedupeKey, dedupeKey))
      .limit(1);

    if (existing.length > 0) {
      return {
        jobId: existing[0].id,
        isDuplicate: true,
      };
    }
  }

  const runAfterStr =
    runAfter instanceof Date
      ? runAfter.toISOString()
      : runAfter || new Date().toISOString();

  const inserted = await db
    .insert(schema.jobs)
    .values({
      tenantId,
      type,
      payload,
      dedupeKey: dedupeKey || null,
      status: "QUEUED",
      attempts: 0,
      runAfter: runAfterStr,
    })
    .onConflictDoNothing({ target: schema.jobs.dedupeKey })
    .returning();

  if (inserted.length === 0 && dedupeKey) {
    // Conflict occurred during concurrent insert
    const existing = await db
      .select({ id: schema.jobs.id })
      .from(schema.jobs)
      .where(eq(schema.jobs.dedupeKey, dedupeKey))
      .limit(1);

    return {
      jobId: existing[0]?.id || "",
      isDuplicate: true,
    };
  }

  return {
    jobId: inserted[0].id,
    isDuplicate: false,
  };
}
