import { NextRequest, NextResponse } from "next/server";
import { getSuperAdminContext } from "@/lib/auth/context";
import { searchSuperPlatform } from "@/lib/super/search";
import { superErrorResponse } from "@/lib/super/http";
import { checkRateLimit } from "@/lib/security/rate-limit";

export async function GET(request: NextRequest) {
  try {
    const ctx = await getSuperAdminContext(request);
    const rl = checkRateLimit(`search:super:${ctx.userId}`, 30, 60);
    if (!rl.allowed) {
      return NextResponse.json(
        {
          error: {
            code: "RATE_LIMITED",
            message: "Bạn tìm kiếm quá nhanh (tối đa 30 lần/phút). Vui lòng thử lại sau.",
          },
        },
        { status: 429 }
      );
    }

    const q = (request.nextUrl.searchParams.get("q") || "").trim();
    if (q.length < 3) {
      return NextResponse.json({ results: [], minLength: 3 });
    }
    const results = await searchSuperPlatform(q);
    return NextResponse.json({ results });
  } catch (error: any) {
    return superErrorResponse(error, "Lỗi tìm kiếm toàn hệ thống");
  }
}
