import { NextRequest, NextResponse } from "next/server";
import { getAdminContext, requireEventAccess, requireRole } from "@/lib/auth/context";
import { changeEventTemplate } from "@/lib/admin/events";
import { triggerBackgroundJobDrain } from "@/lib/jobs/trigger";

/**
 * 4-step Template Change after Event OPEN (§19.2, §18.12, API #10)
 * Role: ADMIN ONLY (§11)
 */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const ctx = await getAdminContext(request);
    requireRole(ctx, ["ADMIN"]);
    await requireEventAccess(ctx, id, ["ADMIN"]);

    const body = await request.json();
    const isCustomMode = body.invitationConfig?.templateMode === "CUSTOM_IMAGE";
    if (!body.templateId && !isCustomMode && !body.isRevert) {
      return NextResponse.json(
        { error: { code: "TEMPLATE_ID_REQUIRED", message: "Vui lòng chọn mẫu thiệp mới" } },
        { status: 422 }
      );
    }

    const result = await changeEventTemplate({
      tenantId: ctx.tenantId,
      userId: ctx.userId,
      eventId: id,
      templateId: body.templateId ? String(body.templateId) : null,
      invitationConfig: body.invitationConfig,
      previousInvitationConfig: body.previousInvitationConfig || null,
      resendEmails: Boolean(body.resendEmails),
      isRevert: Boolean(body.isRevert),
    });

    if (result.queuedEmailCount > 0) {
      triggerBackgroundJobDrain(20, ctx.tenantId);
    }

    return NextResponse.json(result);
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: error.message || "Lỗi đổi mẫu thiệp sự kiện",
        },
      },
      { status: error.statusCode || 500 }
    );
  }
}
