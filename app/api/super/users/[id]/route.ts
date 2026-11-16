import { NextRequest, NextResponse } from "next/server";
import { getSuperAdminContext } from "@/lib/auth/context";
import { getGlobalUserDetail, handleGlobalUserAction } from "@/lib/super/global-users";
import { getClientIp } from "@/lib/security/rate-limit";
import { superErrorResponse } from "@/lib/super/http";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await getSuperAdminContext(request);
    const { id } = await context.params;
    const detail = await getGlobalUserDetail(ctx.userId, id, getClientIp(request));
    return NextResponse.json(detail);
  } catch (error: any) {
    return superErrorResponse(error, "Lỗi tải chi tiết tài khoản");
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await getSuperAdminContext(request);
    const { id } = await context.params;
    const body = await request.json();
    const action = body?.action;
    const result = await handleGlobalUserAction(
      ctx.userId,
      id,
      action,
      getClientIp(request)
    );
    return NextResponse.json({ result });
  } catch (error: any) {
    return superErrorResponse(error, "Không thể thực hiện thao tác tài khoản");
  }
}
