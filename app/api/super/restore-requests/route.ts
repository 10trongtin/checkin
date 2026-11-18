import { NextRequest, NextResponse } from "next/server";
import { getSuperAdminContext } from "@/lib/auth/context";
import { superErrorResponse } from "@/lib/super/http";
import { listRestoreRequests } from "@/lib/super/snapshots";

export async function GET(request: NextRequest) {
  try {
    await getSuperAdminContext(request);
    const sp = request.nextUrl.searchParams;
    const data = await listRestoreRequests({
      tenantId: sp.get("tenantId") || undefined,
      status: sp.get("status") || undefined,
    });
    return NextResponse.json({ data });
  } catch (error) {
    return superErrorResponse(error, "Không thể tải danh sách yêu cầu khôi phục");
  }
}
