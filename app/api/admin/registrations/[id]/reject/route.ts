import { NextRequest, NextResponse } from "next/server";
import { getAdminContext, requireRole, requireEventAccess } from "@/lib/auth/context";
import { rejectRegistration } from "@/lib/registration/approval";
import { triggerBackgroundJobDrain } from "@/lib/jobs/trigger";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { eq, and } from "drizzle-orm";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await getAdminContext(request);
    requireRole(ctx, ["ADMIN", "EVENT_MANAGER"]);

    const { id } = await context.params;
    if (!id) {
      return NextResponse.json(
        { error: { code: "REGISTRATION_ID_REQUIRED", message: "ID đăng ký là bắt buộc" } },
        { status: 400 }
      );
    }

    const [reg] = await db
      .select({ eventId: schema.registrations.eventId })
      .from(schema.registrations)
      .where(
        and(
          eq(schema.registrations.id, id),
          eq(schema.registrations.tenantId, ctx.tenantId)
        )
      )
      .limit(1);

    if (!reg) {
      return NextResponse.json(
        { error: { code: "REGISTRATION_NOT_FOUND", message: "Không tìm thấy đăng ký" } },
        { status: 404 }
      );
    }

    await requireEventAccess(ctx, reg.eventId, ["ADMIN", "EVENT_MANAGER"]);

    const body = await request.json().catch(() => ({}));
    const reason = typeof body.reason === "string" ? body.reason.trim() : undefined;

    const result = await rejectRegistration(id, ctx.userId, reason, ctx.tenantId);

    if (!result.success) {
      return NextResponse.json(
        { error: { code: result.code, message: result.message } },
        { status: result.statusCode }
      );
    }

    triggerBackgroundJobDrain(10, ctx.tenantId);

    return NextResponse.json(
      { message: result.message },
      { status: result.statusCode }
    );
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: error.message || "Lỗi xử lý từ chối đăng ký",
        },
      },
      { status: error.statusCode || 500 }
    );
  }
}
