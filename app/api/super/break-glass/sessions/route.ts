import { NextRequest, NextResponse } from "next/server";
import { getSuperAdminContext } from "@/lib/auth/context";
import { listBreakGlassSessions } from "@/lib/super/break-glass";
import { superErrorResponse } from "@/lib/super/http";

export async function GET(request: NextRequest) {
  try {
    await getSuperAdminContext(request);
    const limit = Number(request.nextUrl.searchParams.get("limit") || "30") || 30;
    const sessions = await listBreakGlassSessions(limit);
    return NextResponse.json({ sessions });
  } catch (error: any) {
    return superErrorResponse(error, "Lỗi tải danh sách phiên Break-glass");
  }
}
