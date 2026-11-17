import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  buildSuperBellAlerts,
  computeSuperSidebarAlertCounts,
  markAlertAsRead,
  markAllAlertsAsRead,
} from "@/lib/super/bell-alerts";

describe("Super Admin Notification Bell Alerts", () => {
  it("builds alert items from overview.alerts with severity colors, timestamps, and exact target destinations", () => {
    const sampleOverview = {
      generatedAt: "2026-11-16T09:30:00.000Z",
      alerts: {
        expiringTenantsCount: 2,
        expiringTenants: [
          {
            id: "tenant-expiring-1",
            name: "Pi Land Alpha",
            level: "WARNING",
            daysRemaining: 5,
            planExpiresAt: "2026-11-21T16:59:59.000Z",
          },
          {
            id: "tenant-expired-2",
            name: "Pi Land Beta",
            level: "EXPIRED",
            daysRemaining: -2,
            planExpiresAt: "2026-11-14T16:59:59.000Z",
          },
        ],
        quotaAlertTenantsCount: 1,
        quotaAlertTenants: [
          {
            id: "tenant-quota-3",
            name: "Pi Land Gamma",
            reason: "Sự kiện OPEN 5/5",
          },
        ],
        emailErrors24h: 3,
        queueIssueCount: 10,
        tempLockedUsersCount: 2,
        pendingInvitesCount: 4,
        loginLockedEvents24h: 1,
        cronHealth: {
          jobs: { lastRunAt: "2026-11-16T09:28:00.000Z" },
        },
      },
    };

    const items = buildSuperBellAlerts(sampleOverview);
    expect(items).toHaveLength(8);

    const expiringWarn = items.find((i) => i.title.includes("Gói sắp hết hạn"));
    expect(expiringWarn).toBeDefined();
    expect(expiringWarn?.severity).toBe("warning");
    expect(expiringWarn?.timeLabel).toContain("21/11/2026");
    expect(expiringWarn?.action).toEqual({
      kind: "link",
      href: "/super/tenants/tenant-expiring-1",
    });

    const expiredErr = items.find((i) => i.title.includes("Gói đã quá hạn"));
    expect(expiredErr?.severity).toBe("error");
    expect(expiredErr?.action).toEqual({
      kind: "link",
      href: "/super/tenants/tenant-expired-2",
    });

    const quotaItem = items.find((i) => i.title.includes("Chạm hạn mức"));
    expect(quotaItem?.severity).toBe("warning");
    expect(quotaItem?.action).toEqual({
      kind: "link",
      href: "/super/tenants/tenant-quota-3",
    });

    const queueItem = items.find((i) => i.title === "Jobs lỗi/quá hạn: 10");
    expect(queueItem).toBeDefined();
    expect(queueItem?.severity).toBe("error");
    expect(queueItem?.timeLabel).toBeTruthy();
    expect(queueItem?.action).toEqual({ kind: "tab", tab: "ops" });

    const emailErrItem = items.find((i) => i.title === "Lỗi Email 24h: 3");
    expect(emailErrItem?.severity).toBe("error");
    expect(emailErrItem?.action).toEqual({ kind: "tab", tab: "ops" });

    const inviteItem = items.find((i) =>
      i.title.includes("Chưa đặt MK từ lời mời: 4")
    );
    expect(inviteItem?.severity).toBe("warning");
    expect(inviteItem?.action).toEqual({ kind: "tab", tab: "accounts" });

    const lockedItem = items.find((i) => i.title.includes("Đang khoá tạm: 2"));
    expect(lockedItem?.severity).toBe("error");
    expect(lockedItem?.action).toEqual({ kind: "tab", tab: "accounts" });
  });

  it("tracks read/unread alert IDs accurately and clears all when marking all as read", () => {
    const items = buildSuperBellAlerts({
      generatedAt: "2026-11-16T09:30:00.000Z",
      alerts: {
        expiringTenants: [],
        quotaAlertTenants: [],
        queueIssueCount: 10,
        pendingInvitesCount: 2,
      },
    });
    expect(items).toHaveLength(2);

    let readIds: string[] = [];
    expect(items.filter((i) => !readIds.includes(i.id))).toHaveLength(2);

    readIds = markAlertAsRead(readIds, items[0].id);
    expect(items.filter((i) => !readIds.includes(i.id))).toHaveLength(1);

    readIds = markAllAlertsAsRead(readIds, items);
    expect(items.filter((i) => !readIds.includes(i.id))).toHaveLength(0);

    expect(
      buildSuperBellAlerts({
        generatedAt: "2026-11-16T09:30:00.000Z",
        alerts: {
          expiringTenants: [],
          quotaAlertTenants: [],
          emailErrors24h: 0,
          queueIssueCount: 0,
          tempLockedUsersCount: 0,
          pendingInvitesCount: 0,
          loginLockedEvents24h: 0,
        },
      })
    ).toEqual([]);
  });

  it("wires notification bell dropdown, unread counter, empty state, and footer links in SuperConsole", () => {
    const src = fs.readFileSync(
      path.join(process.cwd(), "components", "super", "super-console.tsx"),
      "utf8"
    );
    expect(src).toContain("alertsDropdownOpen");
    expect(src).toContain("unreadBellCount");
    expect(src).toContain("Đánh dấu đã đọc tất cả");
    expect(src).toContain("Xem tất cả cảnh báo");
    expect(src).toContain("Không có cảnh báo nào");
    expect(src).toContain('getElementById("super-alerts-panel")');
    expect(src).toContain("computeSuperSidebarAlertCounts(bellAlerts)");
  });

  it("BT-73: counts sidebar 'Hệ thống' badge as alert count (1), never raw job count (10)", () => {
    const items = buildSuperBellAlerts({
      generatedAt: "2026-11-17T09:00:00.000Z",
      alerts: {
        expiringTenants: [],
        quotaAlertTenants: [],
        emailErrors24h: 0,
        queueIssueCount: 10, // 7 FAILED + 3 overdue jobs inside 1 alert item
        tempLockedUsersCount: 0,
        pendingInvitesCount: 0,
        loginLockedEvents24h: 0,
        cronHealth: { lastStatus: "OK", lastRunAt: "2026-11-17T08:53:57.738Z" },
      },
    });

    const counts = computeSuperSidebarAlertCounts(items);
    expect(items).toHaveLength(1);
    expect(counts.system).toBe(1);
    expect(counts.tenants).toBe(0);
    expect(counts.accounts).toBe(0);
    expect(counts.tenants + counts.accounts + counts.system).toBe(items.length);
  });
});
