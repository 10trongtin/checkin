import { NextRequest, NextResponse } from "next/server";
import { runBillingMaintenanceCron, verifyCronSecret } from "@/lib/billing/crons";

async function handleMaintenance(request: NextRequest) {
  if (!verifyCronSecret(request)) {
    return NextResponse.json(
      { error: { code: "UNAUTHORIZED", message: "Invalid or missing CRON_SECRET" } },
      { status: 401 }
    );
  }

  try {
    const result = await runBillingMaintenanceCron();
    return NextResponse.json(result);
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "CRON_EXECUTION_FAILED",
          message: error.message || "Lỗi chạy cron bảo trì thanh toán",
        },
      },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  return handleMaintenance(request);
}

export async function GET(request: NextRequest) {
  return handleMaintenance(request);
}
