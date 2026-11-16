import { NextRequest, NextResponse } from "next/server";
import { getSuperAdminContext } from "@/lib/auth/context";
import {
  eraseTenantOperationalData,
  getSuperComplianceOverview,
} from "@/lib/super/compliance";
import { getClientIp } from "@/lib/security/rate-limit";
import { superErrorResponse } from "@/lib/super/http";

export async function GET(request: NextRequest) {
  try {
    await getSuperAdminContext(request);
    const overview = await getSuperComplianceOverview();
    return NextResponse.json(overview);
  } catch (error: any) {
    return superErrorResponse(error, "Lỗi tải dữ liệu bảo mật & tuân thủ");
  }
}

export async function POST(request: NextRequest) {
  try {
    const ctx = await getSuperAdminContext(request);
    const body = await request.json();
    if (body?.action === "erase-tenant-data") {
      const stats = await eraseTenantOperationalData(
        ctx.userId,
        body.tenantId,
        body.confirmSlug || "",
        body.reason || "",
        getClientIp(request)
      );
      return NextResponse.json({ erased: true, stats });
    }

    return NextResponse.json(
      { error: { code: "INVALID_ACTION", message: "Thao tác không hợp lệ" } },
      { status: 422 }
    );
  } catch (error: any) {
    return superErrorResponse(error, "Không thể xử lý yêu cầu tuân thủ");
  }
}
