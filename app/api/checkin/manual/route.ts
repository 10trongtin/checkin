import { NextRequest, NextResponse } from "next/server";
import { manualLookup, verifyAndCheckIn } from "@/lib/checkin/service";
import { getAdminContext, requireRole, requireEventAccess } from "@/lib/auth/context";
import { triggerBackgroundJobDrain } from "@/lib/jobs/trigger";

/**
 * API #7: POST /api/checkin/manual (§9.3, §10.1)
 * 2-step manual lookup & confirmation for receptionist.
 */
export async function POST(request: NextRequest) {
  try {
    const ctx = await getAdminContext(request);
    requireRole(ctx, ["ADMIN", "EVENT_MANAGER", "RECEPTIONIST"]);

    const body = await request.json();
    const { eventId, ticketCode, phone, confirm, actualGuestCount } = body;

    if (!eventId) {
      return NextResponse.json(
        { error: { code: "EVENT_ID_REQUIRED", message: "Mã sự kiện là bắt buộc" } },
        { status: 400 }
      );
    }

    await requireEventAccess(ctx, eventId, ["ADMIN", "EVENT_MANAGER", "RECEPTIONIST"]);

    // Step 1: Lookup before confirm
    if (!confirm) {
      const lookupResult = await manualLookup({
        eventId,
        tenantId: ctx.tenantId,
        ticketCode,
        phone,
      });
      if (!lookupResult.found) {
        return NextResponse.json(
          { error: { code: "ATTENDEE_NOT_FOUND", message: lookupResult.message || "Không tìm thấy thông tin đăng ký" } },
          { status: 404 }
        );
      }
      return NextResponse.json(lookupResult, { status: 200 });
    }

    // Step 2: Confirm check-in
    let targetTicketCode = ticketCode;
    if (!targetTicketCode && phone) {
      const lookupResult = await manualLookup({
        eventId,
        tenantId: ctx.tenantId,
        phone,
      });
      if (!lookupResult.found || !lookupResult.registration) {
        return NextResponse.json(
          { error: { code: "ATTENDEE_NOT_FOUND", message: "Không tìm thấy thông tin đăng ký theo số điện thoại" } },
          { status: 404 }
        );
      }
      if (lookupResult.registration.status === "PENDING_APPROVAL") {
        return NextResponse.json(
          { result: "INVALID", message: "Đăng ký đang chờ duyệt, chưa có vé hợp lệ" },
          { status: 200 }
        );
      }
      targetTicketCode = lookupResult.registration.ticketCode;
    }

    const result = await verifyAndCheckIn({
      ticketCode: targetTicketCode,
      eventId,
      tenantId: ctx.tenantId,
      actualGuestCount: typeof actualGuestCount === "number" ? actualGuestCount : undefined,
      checkedInBy: ctx.userId,
      checkinMethod: "MANUAL",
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
          message: error.message || "Lỗi xử lý tra cứu tay và xác nhận check-in",
        },
      },
      { status: error.statusCode || 500 }
    );
  }
}
