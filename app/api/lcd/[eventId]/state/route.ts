import { NextRequest, NextResponse } from "next/server";
import { getLcdState, validateLcdToken } from "@/lib/lcd/service";

/**
 * API #8 (Fallback Polling): GET /api/lcd/[eventId]/state (§9.3, §10.2)
 * Polling state endpoint authenticated by LCD token.
 */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ eventId: string }> }
) {
  try {
    const { eventId } = await context.params;
    if (!eventId) {
      return NextResponse.json(
        { error: { code: "EVENT_ID_REQUIRED", message: "Mã sự kiện là bắt buộc" } },
        { status: 400 }
      );
    }

    const { searchParams } = new URL(request.url);
    const token = searchParams.get("token") || request.headers.get("x-lcd-token") || undefined;

    const state = await getLcdState(eventId, token);
    if (!state) {
      return NextResponse.json(
        { error: { code: "INVALID_LCD_TOKEN", message: "Sai token hiển thị màn hình LCD" } },
        { status: 403 }
      );
    }

    return NextResponse.json(state, { status: 200 });
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: "INTERNAL_SERVER_ERROR",
          message: error.message || "Lỗi lấy trạng thái màn hình LCD",
        },
      },
      { status: 500 }
    );
  }
}
