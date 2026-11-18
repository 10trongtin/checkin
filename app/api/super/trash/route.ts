import { NextRequest, NextResponse } from "next/server";
import { getSuperAdminContext } from "@/lib/auth/context";
import { listTrashItems, type TrashItemType } from "@/lib/super/trash";
import { superErrorResponse } from "@/lib/super/http";

/**
 * API #51: GET /api/super/trash (§28.5)
 */
export async function GET(request: NextRequest) {
  try {
    await getSuperAdminContext(request);
    const sp = request.nextUrl.searchParams;
    const tenantId = sp.get("tenantId") || undefined;
    const rawType = (sp.get("type") || "ALL").toUpperCase();
    const itemType: "ALL" | TrashItemType =
      rawType === "EVENT" || rawType === "REGISTRATION" ? rawType : "ALL";
    const q = sp.get("q") || undefined;

    const items = await listTrashItems({ tenantId, itemType, q });
    return NextResponse.json({ items });
  } catch (error: any) {
    return superErrorResponse(error, "Lỗi tải danh sách Thùng rác");
  }
}
