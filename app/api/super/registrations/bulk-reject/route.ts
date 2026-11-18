import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSuperAdminContext } from "@/lib/auth/context";
import { superErrorResponse } from "@/lib/super/http";
import { getClientIp } from "@/lib/security/rate-limit";
import { runBulkRegistrationAction } from "@/lib/super/bulk-registrations";

const BulkRejectSchema = z.object({
  registrationIds: z
    .array(z.string().uuid("registrationId phải là UUID hợp lệ"))
    .min(1, "Vui lòng chọn ít nhất 1 đăng ký")
    .max(100, "Tối đa 100 đăng ký mỗi lần thao tác hàng loạt"),
  reason: z.string().trim().min(3, "Vui lòng nhập lý do từ chối (tối thiểu 3 ký tự)").max(500),
});

export async function POST(request: NextRequest) {
  try {
    const ctx = await getSuperAdminContext(request);
    const body = await request.json().catch(() => ({}));
    const parsed = BulkRejectSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: parsed.error.issues[0]?.message || "Dữ liệu không hợp lệ",
          },
        },
        { status: 400 }
      );
    }

    const data = await runBulkRegistrationAction({
      action: "REJECT",
      registrationIds: parsed.data.registrationIds,
      reason: parsed.data.reason,
      actorUserId: ctx.userId,
      ip: getClientIp(request),
    });

    return NextResponse.json({ data });
  } catch (error) {
    return superErrorResponse(error, "Không thể từ chối hàng loạt đăng ký");
  }
}
