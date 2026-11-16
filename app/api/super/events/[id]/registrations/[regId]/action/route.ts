import { NextRequest, NextResponse } from "next/server";
import { getSuperAdminContext } from "@/lib/auth/context";
import { superHandleRegistrationAction } from "@/lib/super/events";
import { getClientIp } from "@/lib/security/rate-limit";
import { superErrorResponse } from "@/lib/super/http";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string; regId: string }> }
) {
  try {
    const ctx = await getSuperAdminContext(request);
    const { id, regId } = await context.params;
    const body = await request.json();
    const res = await superHandleRegistrationAction(
      ctx.userId,
      id,
      regId,
      {
        action: body?.action,
        reason: body?.reason,
        partySize: body?.partySize,
        resendEmail: body?.resendEmail,
      },
      getClientIp(request)
    );
    return NextResponse.json(res);
  } catch (error: any) {
    return superErrorResponse(error, "Lỗi xử lý đăng ký bởi Super Admin");
  }
}
