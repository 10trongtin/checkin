import { NextRequest, NextResponse } from "next/server";
import { getSuperAdminContext } from "@/lib/auth/context";
import { lookupSingleRegistrationInBreakGlass } from "@/lib/super/break-glass";
import { getClientIp } from "@/lib/security/rate-limit";
import { superErrorResponse } from "@/lib/super/http";

export async function POST(request: NextRequest) {
  try {
    const ctx = await getSuperAdminContext(request);
    const body = await request.json();
    const result = await lookupSingleRegistrationInBreakGlass(
      ctx.userId,
      {
        sessionId: body.sessionId,
        ticketCode: body.ticketCode,
        email: body.email,
      },
      getClientIp(request)
    );
    return NextResponse.json(result);
  } catch (error: any) {
    return superErrorResponse(error, "Không thể tra cứu hồ sơ hỗ trợ");
  }
}
