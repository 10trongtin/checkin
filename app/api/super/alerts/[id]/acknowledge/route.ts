import { NextRequest, NextResponse } from "next/server";
import { getSuperAdminContext } from "@/lib/auth/context";
import { superErrorResponse } from "@/lib/super/http";
import { getClientIp } from "@/lib/security/rate-limit";
import { acknowledgeAlert } from "@/lib/super/proactive-alerts";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await getSuperAdminContext(request);
    const { id } = await context.params;
    const data = await acknowledgeAlert(id, ctx.userId, getClientIp(request));
    return NextResponse.json({ data });
  } catch (error) {
    return superErrorResponse(error, "Không thể xác nhận cảnh báo");
  }
}
