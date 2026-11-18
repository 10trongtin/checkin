import { NextRequest, NextResponse } from "next/server";
import { runBillingRemindersCron, verifyCronSecret } from "@/lib/billing/crons";

async function handleReminders(request: NextRequest) {
  if (!verifyCronSecret(request)) {
    return NextResponse.json(
      { error: { code: "UNAUTHORIZED", message: "Invalid or missing CRON_SECRET" } },
      { status: 401 }
    );
  }

  try {
    const result = await runBillingRemindersCron();
    return NextResponse.json(result);
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "CRON_EXECUTION_FAILED",
          message: error.message || "Lỗi chạy cron nhắc gia hạn SaaS",
        },
      },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  return handleReminders(request);
}

export async function GET(request: NextRequest) {
  return handleReminders(request);
}
