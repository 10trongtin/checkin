import { NextRequest, NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { getAdminContext, requireEventAccess, requireRole } from "@/lib/auth/context";
import { getOfflineFallbackList } from "@/lib/checkin/service";
import { formatVietnamTimestamp } from "@/lib/format/datetime";
import { logAudit } from "@/lib/audit/log";

/**
 * API #31: GET /api/admin/events/[id]/fallback-list (§9.3, §25.10)
 * Offline backup list for paper check-in and local reference when network fails.
 */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await getAdminContext(request);
    requireRole(ctx, ["ADMIN", "EVENT_MANAGER", "RECEPTIONIST"]);

    const { id } = await context.params;
    if (!id) {
      return NextResponse.json(
        { error: { code: "EVENT_ID_REQUIRED", message: "Mã sự kiện là bắt buộc" } },
        { status: 400 }
      );
    }

    await requireEventAccess(ctx, id, ["ADMIN", "EVENT_MANAGER", "RECEPTIONIST"]);

    const { searchParams } = new URL(request.url);
    const groupByParam = searchParams.get("groupBy") || "agency";
    const formatParam = searchParams.get("format") || "json";

    const validGroupBy = (["agency", "slot", "type"].includes(groupByParam)
      ? groupByParam
      : "agency") as "agency" | "slot" | "type";

    const data = await getOfflineFallbackList(id, validGroupBy, ctx.tenantId);
    if (!data) {
      return NextResponse.json(
        { error: { code: "EVENT_NOT_FOUND", message: "Sự kiện không tồn tại" } },
        { status: 404 }
      );
    }

    if (formatParam === "print") {
      await logAudit({
        tenantId: ctx.tenantId,
        actorUserId: ctx.userId,
        action: "event.fallback_list.download",
        entityType: "event",
        entityId: id,
        detail: { format: "print", groupBy: validGroupBy },
      }).catch(() => {});
      const html = generatePrintableHtml(data);
      return new NextResponse(html, {
        status: 200,
        headers: { "Content-Type": "text/html; charset=utf-8" },
      });
    }

    if (formatParam === "xlsx") {
      await logAudit({
        tenantId: ctx.tenantId,
        actorUserId: ctx.userId,
        action: "event.fallback_list.download",
        entityType: "event",
        entityId: id,
        detail: { format: "xlsx", groupBy: validGroupBy },
      }).catch(() => {});
      const buffer = generateFallbackXlsx(data);
      const safeName = data.eventId.slice(0, 8);
      return new NextResponse(buffer as any, {
        status: 200,
        headers: {
          "Content-Type":
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="fallback-list-${safeName}.xlsx"`,
        },
      });
    }

    return NextResponse.json(data, { status: 200 });
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: error.message || "Lỗi tạo danh sách dự phòng",
        },
      },
      { status: error.statusCode || 500 }
    );
  }
}

function generatePrintableHtml(data: any): string {
  const groupsHtml = data.groups
    .map(
      (g: any) => `
    <div class="group-section" style="margin-bottom: 28px; page-break-inside: avoid;">
      <h2 style="font-size: 16px; border-bottom: 2px solid #0A2969; padding-bottom: 6px; margin-bottom: 12px; color: #0A2969;">
        ${escapeXml(g.groupTitle)} (${g.attendees.length} khách)
      </h2>
      <table style="width: 100%; border-collapse: collapse; font-size: 12px; text-align: left;">
        <thead>
          <tr style="background-color: #f1f5f9; border-bottom: 1px solid #cbd5e1;">
            <th style="padding: 6px 8px; border: 1px solid #cbd5e1; width: 40px; text-align: center;">STT</th>
            <th style="padding: 6px 8px; border: 1px solid #cbd5e1; width: 110px;">Mã vé</th>
            <th style="padding: 6px 8px; border: 1px solid #cbd5e1;">Họ và tên</th>
            <th style="padding: 6px 8px; border: 1px solid #cbd5e1; width: 100px;">Số điện thoại</th>
            <th style="padding: 6px 8px; border: 1px solid #cbd5e1; width: 120px;">Sàn / Đại lý</th>
            <th style="padding: 6px 8px; border: 1px solid #cbd5e1; width: 90px;">Loại khách</th>
            <th style="padding: 6px 8px; border: 1px solid #cbd5e1; width: 50px; text-align: center;">Đi cùng</th>
            <th style="padding: 6px 8px; border: 1px solid #cbd5e1; width: 80px; text-align: center;">Ký tên / Xác nhận</th>
          </tr>
        </thead>
        <tbody>
          ${g.attendees
            .map(
              (att: any, idx: number) => `
            <tr style="border-bottom: 1px solid #e2e8f0; height: 32px;">
              <td style="padding: 4px 8px; border: 1px solid #cbd5e1; text-align: center;">${idx + 1}</td>
              <td style="padding: 4px 8px; border: 1px solid #cbd5e1; font-weight: bold; font-family: monospace;">${escapeXml(att.ticketCode)}</td>
              <td style="padding: 4px 8px; border: 1px solid #cbd5e1; font-weight: 500;">${escapeXml(att.fullName)}</td>
              <td style="padding: 4px 8px; border: 1px solid #cbd5e1; font-family: monospace;">${escapeXml(att.phoneMasked)}</td>
              <td style="padding: 4px 8px; border: 1px solid #cbd5e1;">${escapeXml(att.agencyName)}</td>
              <td style="padding: 4px 8px; border: 1px solid #cbd5e1;">${escapeXml(att.attendeeTypeName)}</td>
              <td style="padding: 4px 8px; border: 1px solid #cbd5e1; text-align: center;">${att.plannedGuestCount > 0 ? att.plannedGuestCount : "—"}</td>
              <td style="padding: 4px 8px; border: 1px solid #cbd5e1; text-align: center;">
                <div style="width: 16px; height: 16px; border: 1px solid #94a3b8; display: inline-block;"></div>
              </td>
            </tr>
          `
            )
            .join("")}
        </tbody>
      </table>
    </div>
  `
    )
    .join("");

  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="utf-8">
  <title>Danh sách dự phòng check-in: ${escapeXml(data.eventName)}</title>
  <style>
    @media print {
      body { margin: 0; padding: 15mm; }
      @page { size: A4 landscape; margin: 10mm; }
      .no-print { display: none; }
    }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; color: #1e293b; background: #fff; margin: 20px auto; max-width: 1100px; padding: 20px; }
  </style>
</head>
<body>
  <div class="no-print" style="margin-bottom: 20px; padding: 12px; background: #e0f2fe; border: 1px solid #bae6fd; border-radius: 8px; display: flex; justify-content: space-between; align-items: center;">
    <div>
      <strong>Chế độ in ấn dự phòng mất mạng (§25.10):</strong> Nhấn nút để in tài liệu ra giấy.
    </div>
    <button onclick="window.print()" style="padding: 8px 18px; background: #0A2969; color: #fff; border: none; border-radius: 6px; cursor: pointer; font-weight: bold;">
      In danh sách (Ctrl+P)
    </button>
  </div>

  <header style="margin-bottom: 24px; border-bottom: 2px solid #0A2969; padding-bottom: 12px;">
    <div style="display: flex; justify-content: space-between; align-items: flex-start;">
      <div>
        <h1 style="font-size: 22px; margin: 0 0 6px 0; color: #0A2969;">DANH SÁCH ĐỐI CHIẾU DỰ PHÒNG CHECK-IN</h1>
        <div style="font-size: 15px; font-weight: 600; color: #334155;">Sự kiện: ${escapeXml(data.eventName)}</div>
        <div style="font-size: 13px; color: #64748b; margin-top: 4px;">Thời gian: ${escapeXml(data.eventDate)} | Địa điểm: ${escapeXml(data.location)}</div>
      </div>
      <div style="text-align: right;">
        <div style="font-size: 13px; font-weight: bold; color: #dc2626;">DỰ PHÒNG MẤT MẠNG HOÀN TOÀN</div>
        <div style="font-size: 12px; color: #64748b; margin-top: 4px;">Tổng số người: <strong>${data.totalAttendees}</strong></div>
        <div style="font-size: 11px; color: #94a3b8; margin-top: 2px;">Thời điểm chốt: ${escapeXml(formatVietnamTimestamp(data.snapshotAt))}</div>
      </div>
    </div>
    <div style="margin-top: 10px; font-size: 12px; color: #b91c1c; background: #fef2f2; padding: 6px 10px; border-radius: 4px;">
      * Lưu ý: Dữ liệu chốt tại thời điểm xuất trên. Khi khôi phục mạng, đối chiếu các ô đánh dấu giấy để cập nhật vào hệ thống.
    </div>
  </header>

  <main>
    ${groupsHtml}
  </main>
</body>
</html>`;
}

function escapeXml(unsafe?: string): string {
  if (!unsafe) return "";
  return unsafe
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function generateFallbackXlsx(data: any): Buffer {
  const statusLabels: Record<string, string> = {
    REGISTERED: "Đã có vé",
    CHECKED_IN: "Đã check-in",
    PENDING_APPROVAL: "Chờ duyệt",
  };

  const rows: Array<Array<string | number>> = [
    [
      "STT",
      "Nhóm",
      "Mã vé",
      "Họ và tên",
      "Số điện thoại",
      "Sàn / Đại lý",
      "Loại khách",
      "Khung giờ",
      "Đi cùng dự kiến",
      "Trạng thái",
      "Ký tên / Xác nhận",
    ],
  ];

  let stt = 1;
  for (const g of data.groups || []) {
    for (const att of g.attendees || []) {
      rows.push([
        stt++,
        g.groupKey || "",
        att.ticketCode || "",
        att.fullName || "",
        att.phoneMasked || "",
        att.agencyName || "",
        att.attendeeTypeName || "",
        att.slotLabel || "—",
        att.plannedGuestCount ?? 0,
        statusLabels[att.status] || att.status || "",
        "",
      ]);
    }
  }

  const workbook = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(rows);
  XLSX.utils.book_append_sheet(workbook, ws, "Danh sách dự phòng");
  return XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }) as Buffer;
}
