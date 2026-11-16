import { NextRequest, NextResponse } from "next/server";
import { getSuperAdminContext } from "@/lib/auth/context";
import { getPlatformOverview } from "@/lib/super/overview";
import { superErrorResponse } from "@/lib/super/http";

export async function GET(request: NextRequest) {
  try {
    await getSuperAdminContext(request);
    const overview = await getPlatformOverview();
    return NextResponse.json(overview);
  } catch (error: any) {
    return superErrorResponse(error, "Lỗi tải tổng quan hệ thống");
  }
}
