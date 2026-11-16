import { NextRequest, NextResponse } from "next/server";
import { getSuperAdminContext } from "@/lib/auth/context";
import { listGlobalUsers } from "@/lib/super/global-users";
import { superErrorResponse } from "@/lib/super/http";

export async function GET(request: NextRequest) {
  try {
    await getSuperAdminContext(request);
    const sp = request.nextUrl.searchParams;
    const data = await listGlobalUsers({
      search: sp.get("search") || undefined,
      tenantId: sp.get("tenantId") || undefined,
      role: sp.get("role") || undefined,
      status: (sp.get("status") as any) || undefined,
      page: sp.get("page") ? parseInt(sp.get("page")!, 10) : 1,
      pageSize: sp.get("pageSize") ? parseInt(sp.get("pageSize")!, 10) : 20,
    });
    return NextResponse.json(data);
  } catch (error: any) {
    return superErrorResponse(error, "Lỗi tải danh sách tài khoản toàn hệ thống");
  }
}
