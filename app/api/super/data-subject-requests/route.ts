import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSuperAdminContext } from "@/lib/auth/context";
import { superErrorResponse } from "@/lib/super/http";
import { getClientIp } from "@/lib/security/rate-limit";
import {
  createDataSubjectRequest,
  listDataSubjectRequests,
} from "@/lib/super/data-subject-requests";

const CreateDsrSchema = z.object({
  tenantId: z.string().uuid("tenantId phải là UUID hợp lệ"),
  registrationId: z.string().uuid().optional().nullable(),
  requesterName: z.string().trim().min(2, "Vui lòng nhập tên người yêu cầu").max(200),
  requesterContact: z.string().trim().min(3, "Vui lòng nhập email/SĐT liên hệ").max(200),
  type: z.enum(["DELETE", "CORRECT", "EXPORT"]),
  detail: z.string().trim().max(2000).optional(),
});

export async function GET(request: NextRequest) {
  try {
    await getSuperAdminContext(request);
    const sp = request.nextUrl.searchParams;
    const data = await listDataSubjectRequests({
      tenantId: sp.get("tenantId") || undefined,
      status: sp.get("status") || undefined,
    });
    return NextResponse.json({ data });
  } catch (error) {
    return superErrorResponse(error, "Không thể tải danh sách yêu cầu dữ liệu cá nhân");
  }
}

export async function POST(request: NextRequest) {
  try {
    const ctx = await getSuperAdminContext(request);
    const body = await request.json().catch(() => ({}));
    const parsed = CreateDsrSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: { code: "VALIDATION_ERROR", message: parsed.error.issues[0]?.message || "Dữ liệu không hợp lệ" } },
        { status: 400 }
      );
    }

    const data = await createDataSubjectRequest({
      ...parsed.data,
      actorUserId: ctx.userId,
      ip: getClientIp(request),
    });
    return NextResponse.json({ data }, { status: 201 });
  } catch (error) {
    return superErrorResponse(error, "Không thể tạo yêu cầu dữ liệu cá nhân");
  }
}
