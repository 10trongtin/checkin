import { NextRequest, NextResponse } from "next/server";
import { getSuperAdminContext } from "@/lib/auth/context";
import {
  createSuperAnnouncement,
  listSuperAnnouncements,
  toggleSuperAnnouncement,
  updateSuperAnnouncement,
} from "@/lib/super/support";
import { getClientIp } from "@/lib/security/rate-limit";
import { superErrorResponse } from "@/lib/super/http";

export async function GET(request: NextRequest) {
  try {
    await getSuperAdminContext(request);
    const announcements = await listSuperAnnouncements();
    return NextResponse.json({ announcements });
  } catch (error: any) {
    return superErrorResponse(error, "Lỗi tải danh sách thông báo tenant");
  }
}

export async function POST(request: NextRequest) {
  try {
    const ctx = await getSuperAdminContext(request);
    const body = await request.json();
    const announcement = await createSuperAnnouncement(ctx.userId, body, getClientIp(request));
    return NextResponse.json({ announcement }, { status: 201 });
  } catch (error: any) {
    return superErrorResponse(error, "Lỗi tạo thông báo tenant");
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const ctx = await getSuperAdminContext(request);
    const body = await request.json();
    if (!body?.id) {
      return NextResponse.json(
        { error: { code: "VALIDATION_ERROR", message: "Thiếu id thông báo." } },
        { status: 422 }
      );
    }
    const announcement = await updateSuperAnnouncement(ctx.userId, body.id, body, getClientIp(request));
    return NextResponse.json({ announcement });
  } catch (error: any) {
    return superErrorResponse(error, "Lỗi cập nhật thông báo tenant");
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const ctx = await getSuperAdminContext(request);
    const body = await request.json().catch(() => ({}));
    const id = body?.id || request.nextUrl.searchParams.get("id");
    if (!id) {
      return NextResponse.json(
        { error: { code: "VALIDATION_ERROR", message: "Thiếu id thông báo cần tắt." } },
        { status: 422 }
      );
    }
    const announcement = await toggleSuperAnnouncement(ctx.userId, id, false, getClientIp(request));
    return NextResponse.json({ announcement });
  } catch (error: any) {
    return superErrorResponse(error, "Lỗi tắt thông báo tenant");
  }
}
