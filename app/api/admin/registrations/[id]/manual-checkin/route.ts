import { NextRequest, NextResponse } from "next/server";
import { adminManualCheckin, requireRegistrationAccess } from "@/lib/admin/registrations";

/**
 * API #12: POST /api/admin/registrations/[id]/manual-checkin (§9.3, §25.10)
 * Allowed: ADMIN ONLY per API #12 RBAC table.
 */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { ctx } = await requireRegistrationAccess(request, id, ["ADMIN"]);

    let actualGuestCount: number | undefined;
    let note: string | undefined;
    try {
      const body = await request.json();
      if (body?.actualGuestCount !== undefined && body?.actualGuestCount !== null) {
        actualGuestCount = Number(body.actualGuestCount);
      }
      if (typeof body?.note === "string") note = body.note;
    } catch {
      // Optional body
    }

    const result = await adminManualCheckin({
      tenantId: ctx.tenantId,
      actorUserId: ctx.userId,
      registrationId: id,
      actualGuestCount,
      note,
    });

    return NextResponse.json({
      message: "Đã check-in hộ thành công",
      ...result,
    });
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: error.message || "Lỗi check-in hộ",
        },
      },
      { status: error.statusCode || 500 }
    );
  }
}
