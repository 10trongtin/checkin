import { NextRequest, NextResponse } from "next/server";
import { getSuperAdminContext } from "@/lib/auth/context";
import { createPlanCatalogEntry, listPlanCatalog } from "@/lib/super/plans";
import { getClientIp } from "@/lib/security/rate-limit";
import { superErrorResponse } from "@/lib/super/http";

export async function GET(request: NextRequest) {
  try {
    await getSuperAdminContext(request);
    const plans = await listPlanCatalog();
    return NextResponse.json({ plans });
  } catch (error: any) {
    return superErrorResponse(error, "Lỗi tải danh mục gói dịch vụ");
  }
}

export async function POST(request: NextRequest) {
  try {
    const ctx = await getSuperAdminContext(request);
    const body = await request.json();
    const plan = await createPlanCatalogEntry(ctx.userId, body, getClientIp(request));
    return NextResponse.json({ plan }, { status: 201 });
  } catch (error: any) {
    return superErrorResponse(error, "Lỗi tạo gói dịch vụ");
  }
}
