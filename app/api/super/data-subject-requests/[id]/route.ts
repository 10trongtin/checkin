import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSuperAdminContext } from "@/lib/auth/context";
import { superErrorResponse } from "@/lib/super/http";
import { getClientIp } from "@/lib/security/rate-limit";
import { updateDataSubjectRequest } from "@/lib/super/data-subject-requests";

const PatchDsrSchema = z.object({
  status: z.enum(["PENDING", "IN_PROGRESS", "DONE", "REJECTED"]),
  note: z.string().trim().max(1000).optional(),
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await getSuperAdminContext(request);
    const { id } = await context.params;
    const body = await request.json().catch(() => ({}));
    const parsed = PatchDsrSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: { code: "VALIDATION_ERROR", message: parsed.error.issues[0]?.message || "Dữ liệu không hợp lệ" } },
        { status: 400 }
      );
    }

    const data = await updateDataSubjectRequest({
      id,
      status: parsed.data.status,
      note: parsed.data.note,
      actorUserId: ctx.userId,
      ip: getClientIp(request),
    });
    return NextResponse.json({ data });
  } catch (error) {
    return superErrorResponse(error, "Không thể cập nhật yêu cầu dữ liệu cá nhân");
  }
}
