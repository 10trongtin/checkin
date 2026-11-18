import { NextRequest, NextResponse } from "next/server";
import { getSuperAdminContext } from "@/lib/auth/context";
import { listSuperActionItems } from "@/lib/super/action-items";
import { superErrorResponse } from "@/lib/super/http";

/**
 * API #48: GET /api/super/action-items (§28.1)
 * Super Admin only: returns urgent/pending operational items (no guest PII).
 */
export async function GET(request: NextRequest) {
  try {
    await getSuperAdminContext(request);
    const data = await listSuperActionItems();
    return NextResponse.json(data);
  } catch (error: any) {
    return superErrorResponse(error, "Lỗi tải danh sách việc cần xử lý");
  }
}
