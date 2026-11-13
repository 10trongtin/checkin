import { NextRequest, NextResponse } from "next/server";
import { reissueRegistrationTicket, requireRegistrationAccess } from "@/lib/admin/registrations";
import { triggerBackgroundJobDrain } from "@/lib/jobs/trigger";

/**
 * API #12: POST /api/admin/registrations/[id]/reissue-ticket (§9.3)
 * Allowed: ADMIN, EVENT_MANAGER (assigned)
 */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { ctx } = await requireRegistrationAccess(request, id, ["ADMIN", "EVENT_MANAGER"]);

    const result = await reissueRegistrationTicket({
      tenantId: ctx.tenantId,
      actorUserId: ctx.userId,
      registrationId: id,
    });

    triggerBackgroundJobDrain(5, ctx.tenantId);

    return NextResponse.json({
      message: "Đã cấp lại mã vé mới",
      ...result,
    });
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: error.message || "Lỗi cấp lại vé",
        },
      },
      { status: error.statusCode || 500 }
    );
  }
}
