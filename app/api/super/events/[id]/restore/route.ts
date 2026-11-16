import { NextRequest, NextResponse } from "next/server";
import { getSuperAdminContext } from "@/lib/auth/context";
import { restoreSuperEvent } from "@/lib/super/events";
import { getClientIp } from "@/lib/security/rate-limit";
import { superErrorResponse } from "@/lib/super/http";

/**
 * §9.3 #47: POST /api/super/events/[id]/restore
 * Dedicated REST endpoint for Super Admin event restoration within 30 days (shares logic with /action).
 */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await getSuperAdminContext(request);
    const { id } = await context.params;
    let reason: string | undefined;
    try {
      const body = await request.json();
      if (typeof body?.reason === "string") {
        reason = body.reason;
      }
    } catch {
      // Optional request body on /restore
    }

    const res = await restoreSuperEvent(ctx.userId, id, reason, getClientIp(request));
    return NextResponse.json(res);
  } catch (error: any) {
    return superErrorResponse(error, "Không thể khôi phục sự kiện");
  }
}
