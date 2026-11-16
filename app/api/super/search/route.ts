import { NextRequest, NextResponse } from "next/server";
import { getSuperAdminContext } from "@/lib/auth/context";
import { searchSuperPlatform } from "@/lib/super/search";
import { superErrorResponse } from "@/lib/super/http";

export async function GET(request: NextRequest) {
  try {
    await getSuperAdminContext(request);
    const q = request.nextUrl.searchParams.get("q") || "";
    const results = await searchSuperPlatform(q);
    return NextResponse.json({ results });
  } catch (error: any) {
    return superErrorResponse(error, "Lỗi tìm kiếm toàn hệ thống");
  }
}
