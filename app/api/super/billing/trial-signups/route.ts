import { NextRequest, NextResponse } from "next/server";
import { getSuperAdminContext } from "@/lib/auth/context";
import { listSuperTrialSignups } from "@/lib/super/billing";
import { superErrorResponse } from "@/lib/super/http";

/**
 * Super Admin Nhóm 11: GET /api/super/billing/trial-signups (§5.5, §12)
 */
export async function GET(request: NextRequest) {
  try {
    await getSuperAdminContext(request);
    const data = await listSuperTrialSignups();
    return NextResponse.json(data);
  } catch (error: any) {
    return superErrorResponse(error, "Lỗi tải danh sách đăng ký dùng thử");
  }
}
