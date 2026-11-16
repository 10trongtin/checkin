import { NextRequest, NextResponse } from "next/server";
import { getSuperAdminContext } from "@/lib/auth/context";
import { manualHardDeleteSuperEvent } from "@/lib/super/events";
import { getClientIp } from "@/lib/security/rate-limit";
import { superErrorResponse } from "@/lib/super/http";

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await getSuperAdminContext(request);
    const { id } = await context.params;
    const body = await request.json().catch(() => ({}));
    const res = await manualHardDeleteSuperEvent(
      ctx.userId,
      id,
      { reason: body?.reason, confirmName: body?.confirmName },
      getClientIp(request)
    );
    return NextResponse.json(res);
  } catch (error: any) {
    return superErrorResponse(error, "Lỗi xoá cứng sự kiện");
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  return DELETE(request, context);
}
