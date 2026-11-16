import { NextRequest, NextResponse } from "next/server";
import { getSuperAdminContext } from "@/lib/auth/context";
import { endBreakGlassSession } from "@/lib/super/break-glass";
import { getClientIp } from "@/lib/security/rate-limit";
import { superErrorResponse } from "@/lib/super/http";

export async function POST(request: NextRequest) {
  try {
    const ctx = await getSuperAdminContext(request);
    const body = await request.json();
    if (!body?.sessionId) {
      return NextResponse.json(
        { error: { code: "VALIDATION_ERROR", message: "Thiếu sessionId cần kết thúc." } },
        { status: 422 }
      );
    }
    const session = await endBreakGlassSession(ctx.userId, body.sessionId, getClientIp(request));
    return NextResponse.json({ session });
  } catch (error: any) {
    return superErrorResponse(error, "Lỗi kết thúc phiên Break-glass");
  }
}
