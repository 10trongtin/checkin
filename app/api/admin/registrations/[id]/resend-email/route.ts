import { NextRequest, NextResponse } from "next/server";
import { resendRegistrationEmail, requireRegistrationAccess } from "@/lib/admin/registrations";

/**
 * API #12: POST /api/admin/registrations/[id]/resend-email (§9.3)
 * Allowed: ADMIN, EVENT_MANAGER (assigned)
 */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { ctx } = await requireRegistrationAccess(request, id, ["ADMIN", "EVENT_MANAGER"]);

    let type: "INVITATION" | "REMINDER" | "THANK_YOU" = "INVITATION";
    try {
      const body = await request.json();
      if (body?.type === "REMINDER" || body?.type === "THANK_YOU" || body?.type === "INVITATION") {
        type = body.type;
      }
    } catch {
      // Defaults to INVITATION
    }

    const result = await resendRegistrationEmail({
      tenantId: ctx.tenantId,
      actorUserId: ctx.userId,
      registrationId: id,
      type,
    });

    if ("queued" in result && result.queued) {
      return NextResponse.json(
        {
          message:
            result.errorMessage ||
            "Email đã được giữ trong hàng đợi để gửi khi hạ tầng sẵn sàng",
          ...result,
        },
        { status: 202 }
      );
    }

    return NextResponse.json({
      message: "Đã gửi lại email thành công",
      ...result,
    });
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: error.message || "Lỗi gửi lại email",
        },
      },
      { status: error.statusCode || 500 }
    );
  }
}
