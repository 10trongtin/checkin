import { NextRequest, NextResponse } from "next/server";
import { getPublicEventData } from "@/lib/registration/service";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    if (!slug) {
      return NextResponse.json(
        { error: { code: "SLUG_REQUIRED", message: "Mã sự kiện là bắt buộc" } },
        { status: 400 }
      );
    }

    const data = await getPublicEventData(slug);
    if (!data) {
      return NextResponse.json(
        { error: { code: "EVENT_NOT_FOUND", message: "Sự kiện không tồn tại" } },
        { status: 404 }
      );
    }

    return NextResponse.json(data, {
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
