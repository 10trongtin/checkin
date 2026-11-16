import { NextRequest, NextResponse } from "next/server";
import { getSuperAdminContext } from "@/lib/auth/context";
import { startBreakGlassSession } from "@/lib/super/break-glass";
import { getClientIp } from "@/lib/security/rate-limit";
import { superErrorResponse } from "@/lib/super/http";

export async function POST(request: NextRequest) {
  try {
    const ctx = await getSuperAdminContext(request);
    const body = await request.json();
    const res = await startBreakGlassSession(
      ctx.userId,
      {
        tenantId: body?.tenantId,
        reason: body?.reason,
        scopeNote: body?.scopeNote,
        durationMinutes: body?.durationMinutes,
      },
      getClientIp(request)
    );
    return NextResponse.json(res, { status: 201 });
  } catch (error: any) {
    return superErrorResponse(error, "Lỗi mở phiên Break-glass");
  }
}
