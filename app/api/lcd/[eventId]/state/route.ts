import { NextRequest, NextResponse } from "next/server";
import { getLcdState, validateLcdToken } from "@/lib/lcd/service";
import { validateLcdPreviewCookie } from "@/lib/lcd/preview-cookie";
import { isSystemLockdownEnabled } from "@/lib/super/system-settings";

/**
 * API #8 (Fallback Polling): GET /api/lcd/[eventId]/state (§9.3, §10.2)
 * Polling state endpoint authenticated by LCD token or HttpOnly admin preview cookie.
 */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ eventId: string }> }
) {
  try {
    if (await isSystemLockdownEnabled()) {
      return NextResponse.json(
        {
          error: {
            code: "SYSTEM_LOCKDOWN",
            message: "Hệ thống đang tạm khoá bảo trì khẩn cấp.",
          },
        },
        { status: 503 }
      );
    }
    const { eventId } = await context.params;
    if (!eventId) {
      return NextResponse.json(
        { error: { code: "EVENT_ID_REQUIRED", message: "Mã sự kiện là bắt buộc" } },
        { status: 400 }
      );
    }

    const { searchParams } = new URL(request.url);
    const token = searchParams.get("token") || request.headers.get("x-lcd-token") || undefined;

    const authResult = token
      ? await validateLcdToken(eventId, token)
      : await validateLcdPreviewCookie(request, eventId);

    if (!authResult.valid || !authResult.event) {
      return NextResponse.json(
        { error: { code: "INVALID_LCD_TOKEN", message: "Sai token hiển thị màn hình LCD" } },
        { status: 403 }
      );
    }

    const state = await getLcdState(eventId, token, authResult.event);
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
