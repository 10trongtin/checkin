import { NextRequest, NextResponse } from "next/server";
import { getSuperAdminContext } from "@/lib/auth/context";
import {
  createSupportRequest,
  listSupportRequests,
  updateSupportRequest,
} from "@/lib/super/support";
import { getClientIp } from "@/lib/security/rate-limit";
import { superErrorResponse } from "@/lib/super/http";

export async function GET(request: NextRequest) {
  try {
    await getSuperAdminContext(request);
    const status = request.nextUrl.searchParams.get("status") || undefined;
    const tickets = await listSupportRequests(status);
    return NextResponse.json({ tickets });
  } catch (error: any) {
    return superErrorResponse(error, "Lỗi tải danh sách yêu cầu hỗ trợ");
  }
}

export async function POST(request: NextRequest) {
  try {
    const ctx = await getSuperAdminContext(request);
    const body = await request.json();
    const ticket = await createSupportRequest(ctx.userId, body, getClientIp(request));
    return NextResponse.json({ ticket }, { status: 201 });
  } catch (error: any) {
    return superErrorResponse(error, "Lỗi tạo yêu cầu hỗ trợ");
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const ctx = await getSuperAdminContext(request);
    const body = await request.json();
    if (!body?.id) {
      return NextResponse.json(
        { error: { code: "VALIDATION_ERROR", message: "Thiếu id yêu cầu hỗ trợ." } },
        { status: 422 }
      );
    }
    const ticket = await updateSupportRequest(ctx.userId, body.id, body, getClientIp(request));
    return NextResponse.json({ ticket });
  } catch (error: any) {
    return superErrorResponse(error, "Lỗi cập nhật yêu cầu hỗ trợ");
  }
}
