import { NextRequest, NextResponse } from "next/server";
import { cancelRegistration, requireRegistrationAccess } from "@/lib/admin/registrations";

/**
 * API #12: POST /api/admin/registrations/[id]/cancel (§9.3)
 * Allowed: ADMIN, EVENT_MANAGER (assigned)
 */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { ctx } = await requireRegistrationAccess(request, id, ["ADMIN", "EVENT_MANAGER"]);

    let reason: string | undefined;
    try {
      const body = await request.json();
      if (typeof body?.reason === "string") reason = body.reason;
    } catch {
      // Optional body
    }

    const result = await cancelRegistration({
      tenantId: ctx.tenantId,
      actorUserId: ctx.userId,
      registrationId: id,
      reason,
    });

    return NextResponse.json({
      message: "Đã huỷ đăng ký và giải phóng sức chứa",
      ...result,
    });
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: error.message || "Lỗi huỷ đăng ký",
        },
      },
      { status: error.statusCode || 500 }
    );
  }
}
