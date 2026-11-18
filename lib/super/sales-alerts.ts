import type { SuperBellAlertItem } from "./bell-alerts";

export type SalesSubTabKey = "orders" | "unmatched" | "promos" | "refunds" | "trials" | "settings";

export interface SuperSalesAlertItem extends SuperBellAlertItem {
  salesSubTab?: SalesSubTabKey;
  description?: string;
}

/**
 * Generates Nhóm 11 billing/sales bell alerts from `overview.alerts.billingAlerts` (§7.3, §7.6).
 * Kept separate from `buildSuperBellAlerts` so existing Phase 1 alert unit tests keep their exact 8-item baseline.
 */
export function buildSuperSalesBellAlerts(overview: any): SuperSalesAlertItem[] {
  const b = overview?.alerts?.billingAlerts;
  if (!b || typeof b !== "object") return [];

  const items: SuperSalesAlertItem[] = [];

  if (Number(b.unmatchedCount || 0) > 0) {
    items.push({
      id: `sales-unmatched-${b.unmatchedCount}`,
      severity: "error",
      title: `${b.unmatchedCount} giao dịch chuyển khoản chưa khớp / giữ tạm`,
      timeLabel: "Xử lý tại Chờ đối soát",
      description: "Cần Super Admin kiểm tra để áp dụng vào đơn mới hoặc hoàn lại khách.",
      salesSubTab: "unmatched",
      action: { kind: "tab", tab: "sales" },
    });
  }

  if (Number(b.pendingRefundsCount || 0) > 0) {
    items.push({
      id: `sales-refunds-${b.pendingRefundsCount}`,
      severity: "warning",
      title: `${b.pendingRefundsCount} yêu cầu hoàn tiền đang chờ duyệt/hoàn tất`,
      timeLabel: "Mở tab Hoàn tiền 4 bước",
      description: "Kiểm tra phê duyệt (2 người nếu đạt ngưỡng) và đính kèm chứng từ chuyển hoàn.",
      salesSubTab: "refunds",
      action: { kind: "tab", tab: "sales" },
    });
  }

  if (Number(b.staleOrdersCount || 0) > 0) {
    items.push({
      id: `sales-stale-orders-${b.staleOrdersCount}`,
      severity: "warning",
      title: `${b.staleOrdersCount} đơn hàng chưa thanh toán tồn quá 24 giờ`,
      timeLabel: "Xem tab Đơn hàng",
      description: "Kiểm tra xem khách đã chuyển khoản nhầm nội dung hay huỷ đơn chờ.",
      salesSubTab: "orders",
      action: { kind: "tab", tab: "sales" },
    });
  }

  if (Number(b.expiringPromosCount || 0) > 0) {
    items.push({
      id: `sales-expiring-promos-${b.expiringPromosCount}`,
      severity: "warning",
      title: `${b.expiringPromosCount} mã khuyến mãi sắp hết hạn trong 3 ngày tới`,
      timeLabel: "Xem tab Khuyến mãi",
      description: "Gia hạn thêm nếu chiến dịch vẫn đang chạy.",
      salesSubTab: "promos",
      action: { kind: "tab", tab: "sales" },
    });
  }

  return items;
}
