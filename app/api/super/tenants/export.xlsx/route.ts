import { NextRequest, NextResponse } from "next/server";
import { getSuperAdminContext } from "@/lib/auth/context";
import { exportTenantsExcelBuffer } from "@/lib/super/tenants";
import { superErrorResponse } from "@/lib/super/http";

export async function GET(request: NextRequest) {
  try {
    await getSuperAdminContext(request);
    const sp = request.nextUrl.searchParams;
    const buffer = await exportTenantsExcelBuffer({
      search: sp.get("search") || undefined,
      plan: sp.get("plan") || undefined,
      status: sp.get("status") || undefined,
    });

    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, "0");
    const ts = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;

    return new NextResponse(buffer as any, {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="tenants-${ts}.xlsx"`,
      },
    });
  } catch (error: any) {
    return superErrorResponse(error, "Lỗi xuất Excel danh sách tổ chức");
  }
}
