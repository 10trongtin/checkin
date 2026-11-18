import { NextRequest, NextResponse } from "next/server";
import { walkInRegisterAndCheckIn } from "@/lib/checkin/service";
import { getAdminContext, requireRole, requireEventAccess } from "@/lib/auth/context";
import { triggerBackgroundJobDrain } from "@/lib/jobs/trigger";
import { getTenantPlanLimits } from "@/lib/saas/limits";

/**
 * API #29: POST /api/checkin/walk-in (§9.3, §25.6)
 * Receptionist registers guest on-site at the booth.
 */
export async function POST(request: NextRequest) {
  try {
    const ctx = await getAdminContext(request);
    requireRole(ctx, ["ADMIN", "EVENT_MANAGER", "RECEPTIONIST"]);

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
      avatarUrl,
      checkInNow = true,
      consents,
      customFields,
      forceOverCapacity,
      overrideReason,
    } = body;

    const trimmedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
    if (
      !eventId ||
      !fullName ||
      !phone ||
      !trimmedEmail ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail) ||
      !agencyId ||
      !attendeeTypeId
    ) {
      return NextResponse.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "Họ tên, số điện thoại, email hợp lệ, sự kiện, Sàn và loại khách là bắt buộc",
          },
        },
        { status: 422 }
      );
    }

    await requireEventAccess(ctx, eventId, ["ADMIN", "EVENT_MANAGER", "RECEPTIONIST"]);

    const { featureFlags } = await getTenantPlanLimits(ctx.tenantId);
    if (!featureFlags.walkInEnabled) {
      return NextResponse.json(
        {
          error: {
            code: "FEATURE_DISABLED",
            message:
              "Tính năng đăng ký tại quầy (Walk-in) đang tắt cho tổ chức này bởi Quản trị nền tảng.",
          },
        },
        { status: 403 }
      );
    }

    const hasPrivacyConsent =
      Array.isArray(consents) &&
      consents.some((c: any) => c?.purposeKey === "PRIVACY_POLICY" && c?.granted === true);
    if (!hasPrivacyConsent) {
      return NextResponse.json(
        {
          error: {
            code: "CONSENT_REQUIRED",
            message: "Khách cần đồng ý với Chính sách quyền riêng tư trước khi đăng ký tại quầy",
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
      avatarUrl: typeof avatarUrl === "string" ? avatarUrl.trim() || null : null,
      checkInNow,
      consents,
      customFields,
      checkedInBy: ctx.userId,
      forceOverCapacity,
      overrideReason,
    });

    if (!result.success) {
      const code = result.error?.code || "WALK_IN_FAILED";
      const status = code.endsWith("_FULL") || code === "DUPLICATE_PHONE" ? 409 : 422;
      return NextResponse.json({ error: result.error }, { status });
    }

    triggerBackgroundJobDrain(10, ctx.tenantId);

    return NextResponse.json(result, { status: 201 });
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: error.message || "Lỗi xử lý đăng ký tại quầy",
        },
      },
      { status: error.statusCode || 500 }
    );
  }
}
