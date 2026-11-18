import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSuperAdminContext } from "@/lib/auth/context";
import { superErrorResponse } from "@/lib/super/http";
import { getClientIp } from "@/lib/security/rate-limit";
import { resolveRestoreRequest } from "@/lib/super/snapshots";

const ResolveSchema = z.object({
  action: z.enum(["APPROVE", "REJECT"]),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await getSuperAdminContext(request);
    const { id } = await context.params;
    const body = await request.json().catch(() => ({}));
    const parsed = ResolveSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: { code: "VALIDATION_ERROR", message: parsed.error.issues[0]?.message || "Dữ liệu không hợp lệ" } },
        { status: 400 }
      );
    }

    const data = await resolveRestoreRequest({
      requestId: id,
      action: parsed.data.action,
      actorUserId: ctx.userId,
      ip: getClientIp(request),
    });
    return NextResponse.json({ data });
  } catch (error) {
    return superErrorResponse(error, "Không thể xử lý yêu cầu khôi phục");
  }
}
