import { NextRequest, NextResponse } from "next/server";
import { getAdminContext } from "@/lib/auth/context";
import { getActiveAnnouncementsForTenant } from "@/lib/super/support";

export async function GET(request: NextRequest) {
  try {
    const ctx = await getAdminContext(request);
    const announcements = await getActiveAnnouncementsForTenant(ctx.tenantId);
    return NextResponse.json({ announcements });
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error?.code || "UNAUTHORIZED",
          message: error?.message || "Không thể tải thông báo hệ thống",
        },
      },
      { status: error?.statusCode || 401 }
    );
  }
}
