import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSuperAdminContext } from "@/lib/auth/context";
import { superErrorResponse } from "@/lib/super/http";
import { getClientIp } from "@/lib/security/rate-limit";
import { createTenantSnapshot, listSnapshots } from "@/lib/super/snapshots";

const CreateSnapshotSchema = z.object({
  tenantId: z.string().uuid("tenantId phải là UUID hợp lệ"),
});

export async function GET(request: NextRequest) {
  try {
    await getSuperAdminContext(request);
    const sp = request.nextUrl.searchParams;
    const data = await listSnapshots({
      tenantId: sp.get("tenantId") || undefined,
      limit: Number(sp.get("limit") || 50),
    });
    return NextResponse.json({ data });
  } catch (error) {
    return superErrorResponse(error, "Không thể tải danh sách snapshot");
  }
}

export async function POST(request: NextRequest) {
  try {
    const ctx = await getSuperAdminContext(request);
    const body = await request.json().catch(() => ({}));
    const parsed = CreateSnapshotSchema.safeParse(body);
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

    const snapshot = await createTenantSnapshot({
      tenantId: parsed.data.tenantId,
      type: "MANUAL",
      actorUserId: ctx.userId,
      ip: getClientIp(request),
    });
    return NextResponse.json({ data: snapshot }, { status: 201 });
  } catch (error) {
    return superErrorResponse(error, "Không thể chụp snapshot ngay");
  }
}
