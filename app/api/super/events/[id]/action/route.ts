import { NextRequest, NextResponse } from "next/server";
import { getSuperAdminContext } from "@/lib/auth/context";
import {
  closeOrCancelSuperEvent,
  restoreSuperEvent,
} from "@/lib/super/events";
import { getClientIp } from "@/lib/security/rate-limit";
import { superErrorResponse } from "@/lib/super/http";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await getSuperAdminContext(request);
    const { id } = await context.params;
    const body = await request.json();
    const ip = getClientIp(request);

    if (body?.action === "CLOSE" || body?.action === "CANCEL") {
      const res = await closeOrCancelSuperEvent(
        ctx.userId,
        id,
        body.action,
        body.reason || "",
        ip
      );
      return NextResponse.json(res);
    }

    if (body?.action === "RESTORE") {
      const res = await restoreSuperEvent(ctx.userId, id, body.reason, ip);
      return NextResponse.json(res);
    }

    return NextResponse.json(
      { error: { code: "INVALID_ACTION", message: "Hành động sự kiện không hợp lệ" } },
      { status: 422 }
    );
  } catch (error: any) {
    return superErrorResponse(error, "Không thể thực hiện thao tác sự kiện");
  }
}
