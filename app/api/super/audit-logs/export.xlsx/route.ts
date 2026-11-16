import { NextRequest, NextResponse } from "next/server";
import { getSuperAdminContext } from "@/lib/auth/context";
import { exportAuditLogsExcelBuffer } from "@/lib/super/compliance";
import { superErrorResponse } from "@/lib/super/http";

export async function GET(request: NextRequest) {
  try {
    await getSuperAdminContext(request);
    const sp = request.nextUrl.searchParams;
    const buffer = await exportAuditLogsExcelBuffer({
      tenantId: sp.get("tenantId") || undefined,
      action: sp.get("action") || undefined,
      breakGlassOnly: sp.get("breakGlassOnly") === "true",
    });

    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, "0");
    const ts = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;

    return new NextResponse(buffer as any, {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="audit-logs-${ts}.xlsx"`,
      },
    });
  } catch (error: any) {
    return superErrorResponse(error, "Lỗi xuất Excel Nhật ký hệ thống");
  }
}
