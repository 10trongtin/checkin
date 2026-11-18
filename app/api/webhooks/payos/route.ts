import { NextRequest, NextResponse } from "next/server";
import { handlePayosWebhook } from "@/lib/billing/orders";

export const dynamic = "force-dynamic";

/**
 * B2-06: POST /api/webhooks/payos (§6.4, §0.5).
 * ALWAYS enabled even when BILLING_ENABLED = false so live payments are never dropped.
 * Authenticated via HMAC-SHA256 signature verification; NEVER logs raw payload.
 */
export async function POST(request: NextRequest) {
  let body: Record<string, any> | null = null;
  try {
    body = (await request.json()) as Record<string, any>;
  } catch {
    return NextResponse.json(
      { error: { code: "INVALID_JSON", message: "Dữ liệu không hợp lệ." } },
      { status: 400 }
    );
  }

  try {
    const result = await handlePayosWebhook(body);
    return NextResponse.json(result, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error: any) {
    const status =
      typeof error?.statusCode === "number" && error.statusCode >= 400 && error.statusCode < 600
        ? error.statusCode
        : 500;
    return NextResponse.json(
      {
        error: {
          code: error?.code || "WEBHOOK_PROCESSING_ERROR",
          message: error?.message || "Không thể xử lý thông báo thanh toán.",
        },
      },
      { status }
    );
  }
}
