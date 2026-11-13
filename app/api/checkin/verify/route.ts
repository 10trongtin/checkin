import { NextRequest, NextResponse } from "next/server";
import { verifyAndCheckIn } from "@/lib/checkin/service";
import { getAdminContext, requireRole, requireEventAccess } from "@/lib/auth/context";
import { triggerBackgroundJobDrain } from "@/lib/jobs/trigger";

/**
 * API #6: POST /api/checkin/verify (§9.3, §10.1)
 * Receptionist scans QR code or enters ticketCode directly.
 */
export async function POST(request: NextRequest) {
  try {
    const ctx = await getAdminContext(request);
    requireRole(ctx, ["ADMIN", "EVENT_MANAGER", "RECEPTIONIST"]);

    const body = await request.json();
    const { payload, ticketCode, eventId, actualGuestCount } = body;

    if (eventId) {
      await requireEventAccess(ctx, eventId, ["ADMIN", "EVENT_MANAGER", "RECEPTIONIST"]);
    }

    if (!payload && !ticketCode) {
      return NextResponse.json(
        { error: { code: "VALIDATION_ERROR", message: "Vui lòng cung cấp mã QR (payload) hoặc mã vé (ticketCode)" } },
        { status: 422 }
      );
    }

    const result = await verifyAndCheckIn({
      payload,
      ticketCode,
      eventId,
      tenantId: ctx.tenantId,
      actualGuestCount: typeof actualGuestCount === "number" ? actualGuestCount : undefined,
      checkedInBy: ctx.userId,
      checkinMethod: "QR",
    });

    if (result.result === "SUCCESS") {
      triggerBackgroundJobDrain(10, ctx.tenantId);
    }

    return NextResponse.json(result, { status: 200 });
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: error.message || "Lỗi xử lý kiểm tra vé check-in",
        },
      },
      { status: error.statusCode || 500 }
    );
  }
}
