import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAdminContext, requireRole } from "@/lib/auth/context";
import { getClientIp } from "@/lib/security/rate-limit";
import { createRestoreRequest } from "@/lib/super/snapshots";

const RequestRestoreSchema = z.object({
  scope: z.enum(["TENANT", "EVENT"]).default("TENANT"),
  eventId: z.string().uuid().optional().nullable(),
  snapshotId: z.string().uuid().optional().nullable(),
  reason: z.string().trim().min(5, "Vui lòng nhập lý do tối thiểu 5 ký tự").max(500),
});

export async function POST(request: NextRequest) {
  try {
    const ctx = await getAdminContext(request);
    requireRole(ctx, ["ADMIN"]);
    const body = await request.json().catch(() => ({}));
    const parsed = RequestRestoreSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: parsed.error.issues[0]?.message || "Dữ liệu không hợp lệ",
          },
        },
        { status: 400 }
      );
    }

    const data = await createRestoreRequest({
      tenantId: ctx.tenantId,
      requestedBy: ctx.userId,
      scope: parsed.data.scope,
      eventId: parsed.data.eventId ?? null,
      snapshotId: parsed.data.snapshotId ?? null,
      reason: parsed.data.reason,
      ip: getClientIp(request),
    });

    return NextResponse.json({ data }, { status: 201 });
  } catch (error: any) {
    const status = error?.statusCode || 500;
    return NextResponse.json(
      { error: { code: error?.code || "INTERNAL_SERVER_ERROR", message: error?.message || "Lỗi tạo yêu cầu khôi phục" } },
      { status }
    );
  }
}
