import { NextRequest, NextResponse } from "next/server";
import { getSuperAdminContext } from "@/lib/auth/context";
import { listSuperEvents } from "@/lib/super/events";
import { superErrorResponse } from "@/lib/super/http";

export async function GET(request: NextRequest) {
  try {
    await getSuperAdminContext(request);
    const sp = request.nextUrl.searchParams;
    const data = await listSuperEvents({
      search: sp.get("search") || undefined,
      tenantId: sp.get("tenantId") || undefined,
      status: sp.get("status") || "ALL",
      sortBy: sp.get("sortBy") === "startsAt" ? "startsAt" : "createdAt",
      sortDir: sp.get("sortDir") === "asc" ? "asc" : "desc",
      page: sp.get("page") ? parseInt(sp.get("page")!, 10) : 1,
      pageSize: sp.get("pageSize") ? parseInt(sp.get("pageSize")!, 10) : 20,
    });
    return NextResponse.json(data);
  } catch (error: any) {
    return superErrorResponse(error, "Lỗi tải danh sách sự kiện toàn hệ thống");
  }
}
