import { NextRequest, NextResponse } from "next/server";
import { requireRegistrationAccess, updateRegistrationPartySize } from "@/lib/admin/registrations";

/**
 * API #12: POST /api/admin/registrations/[id]/update-party-size (§9.3, §10.4, §25.6)
 * Allowed: ADMIN, EVENT_MANAGER (assigned to event).
 * Updates checkedInPartySize for CHECKED_IN registrations only; reason is required.
 */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { ctx } = await requireRegistrationAccess(request, id, ["ADMIN", "EVENT_MANAGER"]);

    let checkedInPartySize: unknown;
    let reason = "";
    try {
      const body = await request.json();
      checkedInPartySize = body?.checkedInPartySize;
      if (typeof body?.reason === "string") {
        reason = body.reason;
      }
    } catch {
      return NextResponse.json(
        { error: { code: "VALIDATION_ERROR", message: "Dữ liệu yêu cầu không hợp lệ" } },
        { status: 422 }
      );
    }

    const parsedSize =
      typeof checkedInPartySize === "number"
        ? checkedInPartySize
        : typeof checkedInPartySize === "string" && checkedInPartySize.trim() !== ""
        ? Number(checkedInPartySize)
        : NaN;

    const result = await updateRegistrationPartySize({
      tenantId: ctx.tenantId,
      actorUserId: ctx.userId,
      registrationId: id,
      checkedInPartySize: parsedSize,
      reason,
    });

    return NextResponse.json({
      message: "Đã cập nhật tổng người dự kiến đã đến",
      ...result,
    });
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: error.message || "Lỗi cập nhật số người đã đến",
        },
      },
      { status: error.statusCode || 500 }
    );
  }
}
