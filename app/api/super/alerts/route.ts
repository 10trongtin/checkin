import { NextRequest, NextResponse } from "next/server";
import { getSuperAdminContext } from "@/lib/auth/context";
import { superErrorResponse } from "@/lib/super/http";
import { evaluateProactiveAlerts } from "@/lib/super/proactive-alerts";

export async function GET(request: NextRequest) {
  try {
    await getSuperAdminContext(request);
    const data = await evaluateProactiveAlerts();
    return NextResponse.json({ data });
  } catch (error) {
    return superErrorResponse(error, "Không thể tải danh sách cảnh báo chủ động");
  }
}
