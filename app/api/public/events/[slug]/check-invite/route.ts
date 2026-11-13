import { NextRequest, NextResponse } from "next/server";
import { checkInvitePhone, getPublicEventData } from "@/lib/registration/service";
import { assertHostAllowsEvent } from "@/lib/saas/host";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const phone = request.nextUrl.searchParams.get("phone") || "";

    if (!slug) {
      return NextResponse.json(
        { error: { code: "SLUG_REQUIRED", message: "Mã sự kiện là bắt buộc" } },
        { status: 400 }
      );
    }

    if (!phone) {
      return NextResponse.json(
        { error: { code: "PHONE_REQUIRED", message: "Vui lòng cung cấp số điện thoại" } },
        { status: 400 }
      );
    }

    const ev = await getPublicEventData(slug);
    if (!ev) {
      return NextResponse.json(
        { error: { code: "EVENT_NOT_FOUND", message: "Sự kiện không tồn tại" } },
        { status: 404 }
      );
    }
    const host = request.headers.get("x-forwarded-host") || request.headers.get("host");
    const hostCheck = await assertHostAllowsEvent(host, ev.event.id, ev.event.slug, ev.tenantId || "");
    if (!hostCheck.allowed) {
      return NextResponse.json(
        { error: { code: "EVENT_NOT_FOUND", message: "Sự kiện không tồn tại" } },
        { status: 404 }
      );
    }
    if (hostCheck.suspended || ev.tenantStatus === "SUSPENDED") {
      return NextResponse.json(
        { error: { code: "TENANT_SUSPENDED", message: "Tạm dừng" } },
        { status: 403 }
      );
    }

    const result = await checkInvitePhone(slug, phone);

    return NextResponse.json(result, {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: "INTERNAL_SERVER_ERROR",
          message: error.message || "Lỗi xử lý hệ thống",
        },
      },
      { status: 500 }
    );
  }
}
