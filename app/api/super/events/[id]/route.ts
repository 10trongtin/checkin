import { NextRequest, NextResponse } from "next/server";
import { getSuperAdminContext } from "@/lib/auth/context";
import {
  getSuperEventDetail,
  softDeleteSuperEvent,
  updateSuperEvent,
} from "@/lib/super/events";
import { getClientIp } from "@/lib/security/rate-limit";
import { superErrorResponse } from "@/lib/super/http";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await getSuperAdminContext(request);
    const { id } = await context.params;
    const sp = request.nextUrl.searchParams;
    const detail = await getSuperEventDetail(
      ctx.userId,
      id,
      {
        regSearch: sp.get("regSearch") || undefined,
        regStatus: sp.get("regStatus") || undefined,
        agencyId: sp.get("agencyId") || undefined,
      },
      getClientIp(request)
    );
    return NextResponse.json(detail);
  } catch (error: any) {
    return superErrorResponse(error, "Lỗi tải chi tiết sự kiện");
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await getSuperAdminContext(request);
    const { id } = await context.params;
    const body = await request.json();
    const res = await updateSuperEvent(ctx.userId, id, body, getClientIp(request));
    return NextResponse.json(res);
  } catch (error: any) {
    return superErrorResponse(error, "Lỗi cập nhật sự kiện");
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await getSuperAdminContext(request);
    const { id } = await context.params;
    const body = await request.json().catch(() => ({}));
    const res = await softDeleteSuperEvent(
      ctx.userId,
      id,
      {
        reason: body?.reason || "",
        confirmName: body?.confirmName || "",
      },
      getClientIp(request)
    );
    return NextResponse.json(res);
  } catch (error: any) {
    return superErrorResponse(error, "Không thể xoá sự kiện");
  }
}
