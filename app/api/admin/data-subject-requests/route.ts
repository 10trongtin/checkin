import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAdminContext, requireRole } from "@/lib/auth/context";
import { getClientIp } from "@/lib/security/rate-limit";
import {
  createDataSubjectRequest,
  listDataSubjectRequests,
} from "@/lib/super/data-subject-requests";

const AdminCreateDsrSchema = z.object({
  registrationId: z.string().uuid().optional().nullable(),
  requesterName: z.string().trim().min(2, "Vui lòng nhập tên người yêu cầu").max(200),
  requesterContact: z.string().trim().min(3, "Vui lòng nhập email/SĐT liên hệ").max(200),
  type: z.enum(["DELETE", "CORRECT", "EXPORT"]),
  detail: z.string().trim().max(2000).optional(),
});

export async function GET(request: NextRequest) {
  try {
    const ctx = await getAdminContext(request);
    requireRole(ctx, ["ADMIN"]);
    const status = request.nextUrl.searchParams.get("status") || undefined;
    const data = await listDataSubjectRequests({
      tenantId: ctx.tenantId,
      status,
    });
    return NextResponse.json({ data });
  } catch (error: any) {
    const status = error?.statusCode || 500;
    return NextResponse.json(
      { error: { code: error?.code || "INTERNAL_SERVER_ERROR", message: error?.message || "Lỗi tải DSR" } },
      { status }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const ctx = await getAdminContext(request);
    requireRole(ctx, ["ADMIN"]);
    const body = await request.json().catch(() => ({}));
    const parsed = AdminCreateDsrSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: { code: "VALIDATION_ERROR", message: parsed.error.issues[0]?.message || "Dữ liệu không hợp lệ" } },
        { status: 400 }
      );
    }

    const data = await createDataSubjectRequest({
      tenantId: ctx.tenantId,
      registrationId: parsed.data.registrationId ?? null,
      requesterName: parsed.data.requesterName,
      requesterContact: parsed.data.requesterContact,
      type: parsed.data.type,
      detail: parsed.data.detail,
      actorUserId: ctx.userId,
      ip: getClientIp(request),
    });

    return NextResponse.json({ data }, { status: 201 });
  } catch (error: any) {
    const status = error?.statusCode || 500;
    return NextResponse.json(
      { error: { code: error?.code || "INTERNAL_SERVER_ERROR", message: error?.message || "Lỗi tạo DSR" } },
      { status }
    );
  }
}
