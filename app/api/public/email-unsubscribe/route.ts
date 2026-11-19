import { NextRequest, NextResponse } from "next/server";
import { recordEmailSuppression } from "@/lib/email/suppressions";
import { verifyUnsubscribeToken } from "@/lib/email/unsubscribe";
import { logAudit } from "@/lib/audit/log";

/**
 * Public confirmation endpoint triggered from fixed EVENT email footer link (C.8).
 * Token is HMAC-signed so raw emails never appear in URLs (§9.2).
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null);
    const parsed = verifyUnsubscribeToken(body?.token);
    if (!parsed) {
      return NextResponse.json(
        {
          error: {
            code: "INVALID_UNSUBSCRIBE_TOKEN",
            message: "Liên kết dừng nhận thư không hợp lệ hoặc đã thay đổi.",
          },
        },
        { status: 400 }
      );
    }

    await recordEmailSuppression({
      tenantId: parsed.tenantId,
      email: parsed.email,
      reason: "UNSUBSCRIBED",
      provider: "SELF_UNSUBSCRIBE",
      rawCode: parsed.eventId ? `event:${parsed.eventId}` : "footer_link",
    });

    await logAudit({
      tenantId: parsed.tenantId,
      actorUserId: null,
      action: "email.unsubscribe",
      entityType: "event",
      entityId: parsed.eventId || null,
      detail: { registrationId: parsed.registrationId || null },
    }).catch(() => {});

    return NextResponse.json({
      ok: true,
      message: "Đã ghi nhận yêu cầu dừng nhận thư. Bạn sẽ không nhận thêm email sự kiện từ tổ chức này.",
    });
  } catch (err: any) {
    return NextResponse.json(
      {
        error: {
          code: "INTERNAL_SERVER_ERROR",
          message: err?.message || "Không thể xử lý yêu cầu dừng nhận thư.",
        },
      },
      { status: 500 }
    );
  }
}
