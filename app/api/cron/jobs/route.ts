import { NextRequest, NextResponse } from "next/server";
import { processNextJobs } from "@/lib/jobs/worker";
import { scanAndScheduleReminders } from "@/lib/jobs/reminder";
import { runBackgroundDomainHealthChecks } from "@/lib/saas/domains";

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
    authHeader?.replace(/^Bearer\s+/i, "") ||
    request.nextUrl.searchParams.get("key");

  // In production, require CRON_SECRET if configured
  if (cronSecret && providedSecret !== cronSecret) {
    return NextResponse.json(
      { error: { code: "UNAUTHORIZED", message: "Invalid or missing CRON_SECRET" } },
      { status: 401 }
    );
  }

  try {
    // 1. Scan and schedule reminders (§25.7)
    const reminderResult = await scanAndScheduleReminders();

    // 2. Process queued jobs batch
    const workerResult = await processNextJobs(20);

    // 3. Background DNS/SSL checks for custom domains (§17.6, §17.8)
    let domainChecks: any = null;
    try {
      domainChecks = await runBackgroundDomainHealthChecks();
    } catch (domainErr: any) {
      domainChecks = { error: domainErr?.message || "Domain health check skipped" };
    }

    return NextResponse.json({
      success: true,
      timestamp: new Date().toISOString(),
      reminders: reminderResult,
      worker: workerResult,
      domains: domainChecks,
    });
  } catch (error: any) {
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
