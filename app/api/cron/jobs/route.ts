import { NextRequest, NextResponse } from "next/server";
import { processNextJobs } from "@/lib/jobs/worker";
import { scanAndScheduleReminders } from "@/lib/jobs/reminder";
import { runBackgroundDomainHealthChecks } from "@/lib/saas/domains";
import { recordCronHealth } from "@/lib/super/system-settings";
import { purgeExpiredDeletedEvents } from "@/lib/super/events";

export async function POST(request: NextRequest) {
  return handleCron(request);
}

export async function GET(request: NextRequest) {
  return handleCron(request);
}

async function handleCron(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = request.headers.get("authorization");
  const providedSecret =
    authHeader?.replace(/^Bearer\s+/i, "").trim() ||
    request.nextUrl.searchParams.get("key");

  // Require CRON_SECRET (Bearer token or ?key=) whenever configured
  if (cronSecret && providedSecret !== cronSecret) {
    return NextResponse.json(
      { error: { code: "UNAUTHORIZED", message: "Invalid or missing CRON_SECRET" } },
      { status: 401 }
    );
  }

  try {
    // 1. Scan and schedule reminders (§25.7)
    const reminderResult = await scanAndScheduleReminders();

    // 2. Process queued jobs batch; if SEND_REMINDER fanned out SEND_EMAIL jobs, flush them immediately
    const workerResult = await processNextJobs(20);
    if (
      workerResult.results.some(
        (r) => r.type === "SEND_REMINDER" && r.status === "SUCCEEDED"
      )
    ) {
      const followUp = await processNextJobs(50);
      workerResult.processed += followUp.processed;
      workerResult.succeeded += followUp.succeeded;
      workerResult.failed += followUp.failed;
      workerResult.results.push(...followUp.results);
    }

    // 3. Background DNS/SSL checks for custom domains (§17.6, §17.8)
    let domainChecks: any = null;
    try {
      domainChecks = await runBackgroundDomainHealthChecks();
    } catch (domainErr: any) {
      domainChecks = { error: domainErr?.message || "Domain health check skipped" };
    }

    // 4. Hard purge soft-deleted events past 30-day restore deadline (§10.8 Group 10)
    let purgedDeletedEvents = 0;
    try {
      purgedDeletedEvents = await purgeExpiredDeletedEvents(null);
    } catch {
      // Non-fatal
    }

    await recordCronHealth({
      lastStatus: "OK",
      processed: workerResult.processed,
      succeeded: workerResult.succeeded,
      failed: workerResult.failed,
      remindersScheduled:
        typeof (reminderResult as any)?.scheduled === "number"
          ? (reminderResult as any).scheduled
          : 0,
      lastError: null,
    });

    return NextResponse.json({
      success: true,
      timestamp: new Date().toISOString(),
      reminders: reminderResult,
      worker: workerResult,
      domains: domainChecks,
    });
  } catch (error: any) {
    // 4. Hard purge soft-deleted events past 30-day restore deadline (§10.8 Group 10)
    let purgedDeletedEvents = 0;
    try {
      purgedDeletedEvents = await purgeExpiredDeletedEvents(null);
    } catch {
      // Non-fatal
    }

    await recordCronHealth({
      lastStatus: "ERROR",
      lastError: error?.message || "Failed to execute cron jobs",
    });
    return NextResponse.json(
      {
        error: {
          code: "CRON_EXECUTION_FAILED",
          message: error.message || "Failed to execute cron jobs",
        },
      },
      { status: 500 }
    );
  }
}
