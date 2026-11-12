import { NextRequest, NextResponse } from "next/server";
import { listPendingApprovals } from "@/lib/registration/approval";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    if (!id) {
      return NextResponse.json(
        { error: { code: "EVENT_ID_REQUIRED", message: "Mã sự kiện là bắt buộc" } },
        { status: 400 }
      );
    }

    const items = await listPendingApprovals(id);
    return NextResponse.json({ items, total: items.length });
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: "INTERNAL_SERVER_ERROR",
          message: error.message || "Lỗi khi lấy danh sách chờ duyệt",
        },
      },
      { status: 500 }
    );
  }
}
