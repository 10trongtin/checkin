import { NextRequest, NextResponse } from "next/server";
import { processNextJobs } from "@/lib/jobs/worker";
import { scanAndScheduleReminders } from "@/lib/jobs/reminder";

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

    return NextResponse.json({
      success: true,
      timestamp: new Date().toISOString(),
      reminders: reminderResult,
      worker: workerResult,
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
