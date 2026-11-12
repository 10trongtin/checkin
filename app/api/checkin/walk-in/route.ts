import { NextRequest, NextResponse } from "next/server";
import { walkInRegisterAndCheckIn } from "@/lib/checkin/service";

/**
 * API #29: POST /api/checkin/walk-in (§9.3, §25.6)
 * Receptionist registers guest on-site at the booth.
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const {
      eventId,
      fullName,
      phone,
      email,
      agencyId,
      attendeeTypeId,
      timeSlotId,
      plannedGuestCount,
      actualGuestCount,
      checkInNow = true,
      consents,
      customFields,
      checkedInBy,
      forceOverCapacity,
      overrideReason,
    } = body;

    if (!eventId || !fullName || !phone || !agencyId || !attendeeTypeId) {
      return NextResponse.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "Họ tên, số điện thoại, sự kiện, Sàn và loại khách là bắt buộc",
          },
        },
        { status: 422 }
      );
    }

    const result = await walkInRegisterAndCheckIn({
      eventId,
      fullName,
      phone,
      email,
      agencyId,
      attendeeTypeId,
      timeSlotId,
      plannedGuestCount: typeof plannedGuestCount === "number" ? plannedGuestCount : 0,
      actualGuestCount: typeof actualGuestCount === "number" ? actualGuestCount : undefined,
      checkInNow,
      consents,
      customFields,
      checkedInBy,
      forceOverCapacity,
      overrideReason,
    });

    if (!result.success) {
      const code = result.error?.code || "WALK_IN_FAILED";
      const status = code.endsWith("_FULL") ? 409 : 422;
      return NextResponse.json({ error: result.error }, { status });
    }

    return NextResponse.json(result, { status: 201 });
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: "INTERNAL_SERVER_ERROR",
          message: error.message || "Lỗi xử lý đăng ký tại quầy",
        },
      },
      { status: 500 }
    );
  }
}
