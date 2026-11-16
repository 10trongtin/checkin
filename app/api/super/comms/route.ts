import { NextRequest, NextResponse } from "next/server";
import { getSuperAdminContext } from "@/lib/auth/context";
import {
  createSuperAnnouncement,
  createSupportRequest,
  listSuperAnnouncements,
  listSupportRequests,
  toggleSuperAnnouncement,
  updateSupportRequest,
} from "@/lib/super/support";
import { getClientIp } from "@/lib/security/rate-limit";
import { superErrorResponse } from "@/lib/super/http";

export async function GET(request: NextRequest) {
  try {
    await getSuperAdminContext(request);
    const sp = request.nextUrl.searchParams;
    const [announcements, supportRequests] = await Promise.all([
      listSuperAnnouncements(),
      listSupportRequests(sp.get("status") || undefined),
    ]);
    return NextResponse.json({ announcements, supportRequests });
  } catch (error: any) {
    return superErrorResponse(error, "Lỗi tải hỗ trợ & thông báo");
  }
}

export async function POST(request: NextRequest) {
  try {
    const ctx = await getSuperAdminContext(request);
    const body = await request.json();
    const ip = getClientIp(request);

    if (body?.kind === "announcement") {
      const announcement = await createSuperAnnouncement(ctx.userId, body, ip);
      return NextResponse.json({ announcement }, { status: 201 });
    }
    if (body?.kind === "support") {
      const supportRequest = await createSupportRequest(ctx.userId, body, ip);
      return NextResponse.json({ supportRequest }, { status: 201 });
    }

    return NextResponse.json(
      { error: { code: "INVALID_KIND", message: "Loại dữ liệu không hợp lệ" } },
      { status: 422 }
    );
  } catch (error: any) {
    return superErrorResponse(error, "Lỗi tạo thông báo / yêu cầu hỗ trợ");
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const ctx = await getSuperAdminContext(request);
    const body = await request.json();
    const ip = getClientIp(request);

    if (body?.kind === "announcement" && body.id) {
      const announcement = await toggleSuperAnnouncement(
        ctx.userId,
        body.id,
        Boolean(body.isActive),
        ip
      );
      return NextResponse.json({ announcement });
    }
    if (body?.kind === "support" && body.id) {
      const supportRequest = await updateSupportRequest(
        ctx.userId,
        body.id,
        {
          status: body.status,
          priority: body.priority,
          internalNotes: body.internalNotes,
        },
        ip
      );
      return NextResponse.json({ supportRequest });
    }

    return NextResponse.json(
      { error: { code: "INVALID_KIND", message: "Loại dữ liệu không hợp lệ" } },
      { status: 422 }
    );
  } catch (error: any) {
    return superErrorResponse(error, "Lỗi cập nhật thông báo / yêu cầu hỗ trợ");
  }
}
