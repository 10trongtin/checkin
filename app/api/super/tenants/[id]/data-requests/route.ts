import { NextRequest, NextResponse } from "next/server";
import { getSuperAdminContext } from "@/lib/auth/context";
import { createTenantDataRequest, listTenantDataRequests } from "@/lib/super/compliance";
import { getClientIp } from "@/lib/security/rate-limit";
import { superErrorResponse } from "@/lib/super/http";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await getSuperAdminContext(request);
    const { id } = await context.params;
    const requests = await listTenantDataRequests(id);
    return NextResponse.json({ requests });
  } catch (error: any) {
    return superErrorResponse(error, "Lỗi tải yêu cầu dữ liệu tổ chức");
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
    const dataRequest = await createTenantDataRequest(ctx.userId, id, body, getClientIp(request));
    return NextResponse.json({ dataRequest }, { status: 201 });
  } catch (error: any) {
    return superErrorResponse(error, "Lỗi tạo yêu cầu xuất/xoá dữ liệu tổ chức");
  }
}
