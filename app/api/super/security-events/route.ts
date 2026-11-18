import { NextRequest, NextResponse } from "next/server";
import { getSuperAdminContext } from "@/lib/auth/context";
import { superErrorResponse } from "@/lib/super/http";
import {
  exportSecurityEventsExcelBuffer,
  listSecurityEvents,
} from "@/lib/super/security-events";

export async function GET(request: NextRequest) {
  try {
    await getSuperAdminContext(request);
    const sp = request.nextUrl.searchParams;
    const filters = {
      eventType: sp.get("eventType") || undefined,
      severity: sp.get("severity") || undefined,
      ip: sp.get("ip") || undefined,
      tenantId: sp.get("tenantId") || undefined,
      from: sp.get("from") || undefined,
      to: sp.get("to") || undefined,
      q: sp.get("q") || undefined,
      page: Number(sp.get("page") || 1),
      pageSize: Number(sp.get("pageSize") || 20),
    };

    if (sp.get("format") === "xlsx") {
      const buffer = await exportSecurityEventsExcelBuffer(filters);
      const now = new Date();
      const pad = (n: number) => String(n).padStart(2, "0");
      const ts = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;
      return new NextResponse(buffer as any, {
        status: 200,
        headers: {
          "Content-Type":
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="security-events-${ts}.xlsx"`,
        },
      });
    }

    const data = await listSecurityEvents(filters);
    return NextResponse.json({ data });
  } catch (error) {
    return superErrorResponse(error, "Không thể tải nhật ký sự kiện bảo mật");
  }
}
