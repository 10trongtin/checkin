import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSuperAdminContext } from "@/lib/auth/context";
import { superErrorResponse } from "@/lib/super/http";
import { previewTenantRestore } from "@/lib/super/snapshots";

const PreviewSchema = z.object({
  eventId: z.string().uuid("eventId phải là UUID hợp lệ").optional(),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await getSuperAdminContext(request);
    const { id } = await context.params;
    const body = await request.json().catch(() => ({}));
    const parsed = PreviewSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: { code: "VALIDATION_ERROR", message: parsed.error.issues[0]?.message || "Dữ liệu không hợp lệ" } },
        { status: 400 }
      );
    }

    const data = await previewTenantRestore({
      snapshotId: id,
      eventId: parsed.data.eventId,
    });
    return NextResponse.json({ data });
  } catch (error) {
    return superErrorResponse(error, "Không thể xem trước dữ liệu khôi phục");
  }
}
