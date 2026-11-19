import { formatVietnamTimestamp } from "@/lib/format/datetime";
import type { SuperTabKey } from "@/components/super/overview-section";

export interface SuperBellAlertItem {
  id: string;
  severity: "error" | "warning";
  title: string;
  timeLabel: string;
  action:
    | { kind: "link"; href: string }
    | { kind: "tab"; tab: SuperTabKey };
}

export const SUPER_READ_ALERTS_STORAGE_KEY = "picity_super_read_alerts";

function resolveCronLatestTime(cronHealth: Record<string, any> | null | undefined): string | null {
  if (!cronHealth || typeof cronHealth !== "object") return null;
  let latestMs = 0;
  let latestIso: string | null = null;
  for (const val of Object.values(cronHealth)) {
    const candidate =
      val && typeof val === "object"
        ? (val as any).lastRunAt || (val as any).updatedAt || (val as any).lastSuccessAt
        : null;
    if (typeof candidate === "string") {
      const ms = Date.parse(candidate);
      if (Number.isFinite(ms) && ms > latestMs) {
        latestMs = ms;
        latestIso = candidate;
      }
    }
  }
  return latestIso ? formatVietnamTimestamp(latestIso) : null;
}

/**
 * Builds the exact notification bell dropdown items from `/api/super/overview` data
 * (1-to-1 with "Cảnh báo cần xử lý" on Overview, no extra API required).
 */
export function buildSuperBellAlerts(overview: any): SuperBellAlertItem[] {
  const a = overview?.alerts;
  if (!a || typeof a !== "object") return [];

  const fallbackTimeLabel = overview?.generatedAt
    ? formatVietnamTimestamp(overview.generatedAt)
    : "Vừa cập nhật";

  const items: SuperBellAlertItem[] = [];

  // 1. Gói sắp hết hạn / Quá hạn -> chi tiết tenant (/super/tenants/[id])
  const expiringList = Array.isArray(a.expiringTenants) ? a.expiringTenants : [];
  for (const t of expiringList) {
    if (!t?.id) continue;
    const isExpired = t.level === "EXPIRED";
    items.push({
      id: `expiring:${t.id}:${t.level}:${t.daysRemaining ?? "expired"}`,
      severity: isExpired ? "error" : "warning",
      title: isExpired
        ? `Gói đã quá hạn: ${t.name}`
        : `Gói sắp hết hạn (còn ${t.daysRemaining ?? 0}d): ${t.name}`,
      timeLabel: t.planExpiresAt ? formatVietnamTimestamp(t.planExpiresAt) : fallbackTimeLabel,
      action: { kind: "link", href: `/super/tenants/${t.id}` },
    });
  }

  // 2. Tổ chức chạm / vượt hạn mức -> chi tiết tenant (/super/tenants/[id])
  const quotaList = Array.isArray(a.quotaAlertTenants) ? a.quotaAlertTenants : [];
  for (const t of quotaList) {
    if (!t?.id) continue;
    items.push({
      id: `quota:${t.id}:${t.reason || "limit"}`,
      severity: "warning",
      title: `Chạm hạn mức (${t.reason || "gói"}): ${t.name}`,
      timeLabel: fallbackTimeLabel,
      action: { kind: "link", href: `/super/tenants/${t.id}` },
    });
  }

  // 3. Jobs lỗi/quá hạn -> mục Giám sát (tab "ops")
  const queueIssueCount = Number(a.queueIssueCount ?? 0);
  if (queueIssueCount > 0) {
    const cronTime = resolveCronLatestTime(a.cronHealth);
    items.push({
      id: `queue-issues:${queueIssueCount}`,
      severity: "error",
      title: `Jobs lỗi/quá hạn: ${queueIssueCount}`,
      timeLabel: cronTime || fallbackTimeLabel,
      action: { kind: "tab", tab: "ops" },
    });
  }

  // 4. Lỗi Email 24h -> mục Giám sát (tab "ops")
  const emailErrors24h = Number(a.emailErrors24h ?? 0);
  if (emailErrors24h > 0) {
    items.push({
      id: `email-errors-24h:${emailErrors24h}`,
      severity: "error",
      title: `Lỗi Email 24h: ${emailErrors24h}`,
      timeLabel: `24 giờ qua · ${fallbackTimeLabel}`,
      action: { kind: "tab", tab: "ops" },
    });
  }

  // 5. Tài khoản đang khoá tạm -> mục Tài khoản (tab "accounts")
  const tempLockedUsersCount = Number(a.tempLockedUsersCount ?? 0);
  if (tempLockedUsersCount > 0) {
    items.push({
      id: `temp-locked:${tempLockedUsersCount}`,
      severity: "error",
      title: `Đang khoá tạm: ${tempLockedUsersCount} tài khoản`,
      timeLabel: fallbackTimeLabel,
      action: { kind: "tab", tab: "accounts" },
    });
  }

  // 6. Brute-force 24h -> mục Tài khoản (tab "accounts")
  const loginLockedEvents24h = Number(a.loginLockedEvents24h ?? 0);
  if (loginLockedEvents24h > 0) {
    items.push({
      id: `login-locked-24h:${loginLockedEvents24h}`,
      severity: "warning",
      title: `Brute-force 24h: ${loginLockedEvents24h} lượt khoá`,
      timeLabel: `24 giờ qua · ${fallbackTimeLabel}`,
      action: { kind: "tab", tab: "accounts" },
    });
  }

  // 7. Chưa đặt MK từ lời mời -> mục Tài khoản (tab "accounts")
  const pendingInvitesCount = Number(a.pendingInvitesCount ?? 0);
  if (pendingInvitesCount > 0) {
    items.push({
      id: `pending-invites:${pendingInvitesCount}`,
      severity: "warning",
      title: `Chưa đặt MK từ lời mời: ${pendingInvitesCount} tài khoản`,
      timeLabel: fallbackTimeLabel,
      action: { kind: "tab", tab: "accounts" },
    });
  }

  // 8. Cron health ERROR -> mục Giám sát (tab "ops") (BT-73)
  if (a.cronHealth && typeof a.cronHealth === "object" && a.cronHealth.lastStatus === "ERROR") {
    const cronTime = a.cronHealth.lastRunAt
      ? formatVietnamTimestamp(a.cronHealth.lastRunAt)
      : fallbackTimeLabel;
    items.push({
      id: `cron-error:${a.cronHealth.lastRunAt || "latest"}`,
      severity: "error",
      title: `Cron job lỗi: ${a.cronHealth.lastError || "Thất bại khi chạy định kỳ"}`,
      timeLabel: cronTime,
      action: { kind: "tab", tab: "ops" },
    });
  }

  // 9. System email missing/localhost/healthcheck failure -> mục Cấu hình (tab "settings") (C.11 / E-22)
  if (typeof a.systemEmailHealthError === "string" && a.systemEmailHealthError.trim()) {
    const checkedAt =
      a.cronHealth?.systemEmailHealth?.checkedAt
        ? formatVietnamTimestamp(a.cronHealth.systemEmailHealth.checkedAt)
        : fallbackTimeLabel;
    items.push({
      id: `system-email-health:${a.systemEmailHealthError.slice(0, 48)}`,
      severity: "error",
      title: `Lỗi cấu hình Email hệ thống: ${a.systemEmailHealthError}`,
      timeLabel: checkedAt,
      action: { kind: "tab", tab: "settings" },
    });
  }

  return items;
}

export interface SuperSidebarAlertCounts {
  tenants: number;
  accounts: number;
  system: number;
}

/**
 * Computes sidebar group alert badges from the exact `buildSuperBellAlerts(overview)` source
 * so sidebar badges, header bell count, and Overview panel count always agree 1-to-1 (BT-73).
 */
export function computeSuperSidebarAlertCounts(
  bellAlerts: SuperBellAlertItem[]
): SuperSidebarAlertCounts {
  let tenants = 0;
  let accounts = 0;
  let system = 0;

  for (const item of bellAlerts) {
    if (item.action.kind === "link") {
      tenants += 1;
    } else if (item.action.kind === "tab" && item.action.tab === "accounts") {
      accounts += 1;
    } else if (
      item.action.kind === "tab" &&
      (item.action.tab === "ops" || item.action.tab === "settings")
    ) {
      system += 1;
    }
  }

  return { tenants, accounts, system };
}

export function markAlertAsRead(currentReadIds: string[], alertId: string): string[] {
  if (!alertId || currentReadIds.includes(alertId)) return currentReadIds;
  return [...currentReadIds, alertId].slice(-200);
}

export function markAllAlertsAsRead(
  currentReadIds: string[],
  alerts: Pick<SuperBellAlertItem, "id">[]
): string[] {
  const merged = new Set(currentReadIds);
  for (const al of alerts) {
    if (al?.id) merged.add(al.id);
  }
  return Array.from(merged).slice(-200);
}
