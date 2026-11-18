import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSuperAdminContext } from "@/lib/auth/context";
import { superErrorResponse } from "@/lib/super/http";
import { getClientIp } from "@/lib/security/rate-limit";
import { executeTenantRestore } from "@/lib/super/snapshots";

const RestoreSchema = z.object({
  eventId: z.string().uuid("eventId phải là UUID hợp lệ").optional(),
  reason: z.string().trim().max(500).optional(),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await getSuperAdminContext(request);
    const { id } = await context.params;
    const body = await request.json().catch(() => ({}));
    const parsed = RestoreSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: { code: "VALIDATION_ERROR", message: parsed.error.issues[0]?.message || "Dữ liệu không hợp lệ" } },
        { status: 400 }
      );
    }

    const data = await executeTenantRestore({
      snapshotId: id,
      eventId: parsed.data.eventId,
      actorUserId: ctx.userId,
      ip: getClientIp(request),
      reason: parsed.data.reason,
    });
    return NextResponse.json({ data });
  } catch (error) {
    return superErrorResponse(error, "Không thể khôi phục dữ liệu từ snapshot");
  }
}
