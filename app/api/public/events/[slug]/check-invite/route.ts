import { NextRequest, NextResponse } from "next/server";
import { checkInvitePhone } from "@/lib/registration/service";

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
