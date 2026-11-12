import { NextRequest, NextResponse } from "next/server";
import { verifyAndCheckIn } from "@/lib/checkin/service";

/**
 * API #6: POST /api/checkin/verify (§9.3, §10.1)
 * Receptionist scans QR code or enters ticketCode directly.
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { payload, ticketCode, eventId, actualGuestCount, checkedInBy } = body;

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
      actualGuestCount: typeof actualGuestCount === "number" ? actualGuestCount : undefined,
      checkedInBy,
      checkinMethod: "QR",
    });

    return NextResponse.json(result, { status: 200 });
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: "INTERNAL_SERVER_ERROR",
          message: error.message || "Lỗi xử lý kiểm tra vé check-in",
        },
      },
      { status: 500 }
    );
  }
}
