import { NextRequest, NextResponse } from "next/server";
import { getSuperAdminContext } from "@/lib/auth/context";
import { executeTenantDataRequest, listTenantDataRequests } from "@/lib/super/compliance";
import { getClientIp } from "@/lib/security/rate-limit";
import { superErrorResponse } from "@/lib/super/http";

export async function GET(request: NextRequest) {
  try {
    await getSuperAdminContext(request);
    const tenantId = request.nextUrl.searchParams.get("tenantId") || undefined;
    const requests = await listTenantDataRequests(tenantId);
    return NextResponse.json({ requests });
  } catch (error: any) {
    return superErrorResponse(error, "Lỗi tải danh sách yêu cầu dữ liệu PDPL");
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const ctx = await getSuperAdminContext(request);
    const body = await request.json();
    if (!body?.id || !body?.action) {
      return NextResponse.json(
        { error: { code: "VALIDATION_ERROR", message: "Thiếu id hoặc action (APPROVE/REJECT/EXECUTE)." } },
        { status: 422 }
      );
    }
    const result = await executeTenantDataRequest(
      ctx.userId,
      body.id,
      { action: body.action, confirmSlug: body.confirmSlug },
      getClientIp(request)
    );
    return NextResponse.json(result);
  } catch (error: any) {
    return superErrorResponse(error, "Lỗi xử lý yêu cầu dữ liệu PDPL");
  }
}
