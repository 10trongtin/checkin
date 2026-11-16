import { NextRequest, NextResponse } from "next/server";
import { getSuperAdminContext } from "@/lib/auth/context";
import {
  endBreakGlassSession,
  listBreakGlassSessions,
  startBreakGlassSession,
} from "@/lib/super/break-glass";
import { getClientIp } from "@/lib/security/rate-limit";
import { superErrorResponse } from "@/lib/super/http";

export async function GET(request: NextRequest) {
  try {
    await getSuperAdminContext(request);
    const sessions = await listBreakGlassSessions();
    return NextResponse.json({ sessions });
  } catch (error: any) {
    return superErrorResponse(error, "Lỗi tải lịch sử break-glass");
  }
}

export async function POST(request: NextRequest) {
  try {
    const ctx = await getSuperAdminContext(request);
    const body = await request.json();
    const ip = getClientIp(request);

    if (body?.action === "end" && body.sessionId) {
      const session = await endBreakGlassSession(ctx.userId, body.sessionId, ip);
      return NextResponse.json({ session });
    }

    const result = await startBreakGlassSession(
      ctx.userId,
      {
        tenantId: body.tenantId,
        reason: body.reason,
        scopeNote: body.scopeNote,
        durationMinutes: body.durationMinutes,
      },
      ip
    );
    return NextResponse.json(result, { status: 201 });
  } catch (error: any) {
    return superErrorResponse(error, "Không thể xử lý phiên Break-glass");
  }
}
