import { NextRequest, NextResponse } from "next/server";
import { getSuperAdminContext } from "@/lib/auth/context";
import { getSuperRegistrationDetail } from "@/lib/super/events";
import { getClientIp } from "@/lib/security/rate-limit";
import { superErrorResponse } from "@/lib/super/http";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string; regId: string }> }
) {
  try {
    const ctx = await getSuperAdminContext(request);
    const { id, regId } = await context.params;
    const detail = await getSuperRegistrationDetail(
      ctx.userId,
      id,
      regId,
      getClientIp(request)
    );
    return NextResponse.json(detail);
  } catch (error: any) {
    return superErrorResponse(error, "Không tải được chi tiết đăng ký");
  }
}
