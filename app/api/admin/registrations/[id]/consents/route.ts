import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { eq, and, desc } from "drizzle-orm";
import {
  requireRegistrationAccess,
  withdrawRegistrationConsent,
} from "@/lib/admin/registrations";

/**
 * §25.9: View consent history and record consent withdrawal (immutable append-only rows)
 */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { ctx } = await requireRegistrationAccess(request, id, [
      "ADMIN",
      "EVENT_MANAGER",
      "VIEWER",
    ]);

    const history = await db
      .select()
      .from(schema.registrationConsents)
      .where(
        and(
          eq(schema.registrationConsents.tenantId, ctx.tenantId),
          eq(schema.registrationConsents.registrationId, id)
        )
      )
      .orderBy(desc(schema.registrationConsents.createdAt));

    return NextResponse.json({ items: history });
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: error.message || "Lỗi lấy lịch sử đồng ý",
        },
      },
      { status: error.statusCode || 500 }
    );
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { ctx } = await requireRegistrationAccess(request, id, ["ADMIN", "EVENT_MANAGER"]);

    const body = await request.json();
    const purposeKey = body?.purposeKey;
    if (
      purposeKey !== "EVENT_PROCESSING" &&
      purposeKey !== "LCD_DISPLAY" &&
      purposeKey !== "MARKETING"
    ) {
      return NextResponse.json(
        {
          error: {
            code: "INVALID_PURPOSE_KEY",
            message: "Mục đích đồng ý không hợp lệ (EVENT_PROCESSING | LCD_DISPLAY | MARKETING)",
          },
        },
        { status: 422 }
      );
    }

    const result = await withdrawRegistrationConsent({
      tenantId: ctx.tenantId,
      actorUserId: ctx.userId,
      registrationId: id,
      purposeKey,
      reason: typeof body?.reason === "string" ? body.reason : undefined,
    });

    return NextResponse.json({
      message: result.deletedPersonalData
        ? "Đã ghi nhận rút đồng ý xử lý dữ liệu và xoá dữ liệu cá nhân theo §25.9"
        : "Đã ghi nhận rút lại đồng ý",
      ...result,
    });
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: error.message || "Lỗi cập nhật đồng ý",
        },
      },
      { status: error.statusCode || 500 }
    );
  }
}
