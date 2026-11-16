import { NextRequest, NextResponse } from "next/server";
import { getSuperAdminContext } from "@/lib/auth/context";
import { listLoginHistory } from "@/lib/super/compliance";
import { superErrorResponse } from "@/lib/super/http";

export async function GET(request: NextRequest) {
  try {
    await getSuperAdminContext(request);
    const sp = request.nextUrl.searchParams;
    const successParam = sp.get("success");
    const success =
      successParam === "true" ? true : successParam === "false" ? false : null;

    const result = await listLoginHistory({
      userId: sp.get("userId") || undefined,
      tenantId: sp.get("tenantId") || undefined,
      success,
      page: Number(sp.get("page") || "1") || 1,
      pageSize: Number(sp.get("pageSize") || "20") || 20,
    });

    return NextResponse.json(result);
  } catch (error: any) {
    return superErrorResponse(error, "Lỗi tải lịch sử đăng nhập");
  }
}
