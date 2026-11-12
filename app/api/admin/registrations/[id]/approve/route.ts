import { NextRequest, NextResponse } from "next/server";
import { approveRegistration } from "@/lib/registration/approval";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    if (!id) {
      return NextResponse.json(
        { error: { code: "REGISTRATION_ID_REQUIRED", message: "ID đăng ký là bắt buộc" } },
        { status: 400 }
      );
    }

    const result = await approveRegistration(id);

    if (!result.success) {
      return NextResponse.json(
        { error: { code: result.code, message: result.message } },
        { status: result.statusCode }
      );
    }

    return NextResponse.json(
      {
        message: "Hồ sơ đăng ký đã được duyệt thành công",
        registration: result.registration,
      },
      { status: result.statusCode }
    );
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: "INTERNAL_SERVER_ERROR",
          message: error.message || "Lỗi xử lý duyệt đăng ký",
        },
      },
      { status: 500 }
    );
  }
}
