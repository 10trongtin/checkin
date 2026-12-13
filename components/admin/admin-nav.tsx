"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { TenantOverviewAlert } from "@/lib/admin/overview";
import type { TenantSearchResultItem } from "@/lib/admin/search";

interface NavSubItem {
  href: string;
  label: string;
}

interface NavMainItem {
  key: "overview" | "events" | "users" | "settings" | "profile";
  href: string;
  label: string;
  children?: NavSubItem[];
}

/**
 * Đúng 5 mục menu chính (§10.9 + §18.17), tối đa 3 từ/nhãn, tối đa 2 tầng.
 */
export const ADMIN_NAV_ITEMS: readonly NavMainItem[] = [
  { key: "overview", href: "/admin", label: "Tổng quan" },
  {
    key: "events",
    href: "/admin/events",
    label: "Sự kiện",
    children: [
      { href: "/admin/events", label: "Danh sách" },
      { href: "/admin/events/new", label: "Tạo mới" },
    ],
  },
  { key: "users", href: "/admin/users", label: "Người dùng" },
  {
    key: "settings",
    href: "/admin/settings",
    label: "Cài đặt",
    children: [
      { href: "/admin/settings/brand", label: "Thương hiệu" },
      { href: "/admin/settings/email", label: "Tích hợp Email" },
      { href: "/admin/billing", label: "Gói & Nâng cấp" },
      { href: "/admin/audit-logs", label: "Nhật ký hoạt động" },
      { href: "/admin/guide", label: "Hướng dẫn nhanh" },
      { href: "/admin/settings/domains", label: "Tên miền riêng" },
      { href: "/admin/settings#embed", label: "Nhúng vào website" },
    ],
  },
  { key: "profile", href: "/admin/profile", label: "Tài khoản" },
] as const;

const MOBILE_BOTTOM_KEYS = ["overview", "events", "users", "settings"] as const;

const ROLE_DISPLAY: Record<string, string> = {
  ADMIN: "Quản trị viên",
  EVENT_MANAGER: "Quản lý sự kiện",
  RECEPTIONIST: "Lễ tân",
  VIEWER: "Xem báo cáo",
  SUPER_ADMIN: "Super Admin",
};

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "AD";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function NavIcon({ itemKey, active }: { itemKey: NavMainItem["key"]; active: boolean }) {
  const cls = `w-5 h-5 shrink-0 ${active ? "text-white" : "text-slate-500"}`;
  switch (itemKey) {
    case "overview":
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M3 13h8V3H3v10Zm10 8h8V11h-8v10ZM3 21h8v-6H3v6Zm10-18v6h8V3h-8Z" />
        </svg>
      );
    case "events":
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2Z" />
        </svg>
      );
    case "users":
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m7-10a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm13 10v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
        </svg>
      );
    case "settings":
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm7.4-1.5-.9-.6a7.8 7.8 0 0 0 0-1.8l.9-.6a1 1 0 0 0 .3-1.3l-1-1.7a1 1 0 0 0-1.3-.4l-1 .4a7.5 7.5 0 0 0-1.5-.9l-.2-1.1a1 1 0 0 0-1-.8h-2a1 1 0 0 0-1 .8l-.2 1.1a7.5 7.5 0 0 0-1.5.9l-1-.4a1 1 0 0 0-1.3.4l-1 1.7a1 1 0 0 0 .3 1.3l.9.6a7.8 7.8 0 0 0 0 1.8l-.9.6a1 1 0 0 0-.3 1.3l1 1.7a1 1 0 0 0 1.3.4l1-.4c.5.4 1 .7 1.5.9l.2 1.1a1 1 0 0 0 1 .8h2a1 1 0 0 0 1-.8l.2-1.1c.5-.2 1-.5 1.5-.9l1 .4a1 1 0 0 0 1.3-.4l1-1.7a1 1 0 0 0-.3-1.3Z" />
        </svg>
      );
    case "profile":
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2m8-10a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z" />
        </svg>
      );
  }
}

/**
 * Admin Shell (§10.9 + §18.17):
 * - Sidebar thu gọn được (220px <-> 64px) gồm đúng 5 mục menu chính + tối đa 2 tầng
 * - Huy hiệu số chờ duyệt trên "Sự kiện"
 * - Header gồm: tìm kiếm toàn hệ thống (Ctrl+K), nút "?" mở Hướng dẫn nhanh,
 *   chuông cảnh báo vận hành, menu avatar (trang cá nhân / đổi mật khẩu / phiên / đăng xuất)
 * - Thanh dưới mobile 4 mục + nút "Thêm"
 */
export function AdminNav({ children }: { children?: React.ReactNode }) {
  const pathname = usePathname() || "";
  const router = useRouter();

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [avatarMenuOpen, setAvatarMenuOpen] = useState(false);

  // Ctrl+K Global Search State
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<TenantSearchResultItem[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const [currentUser, setCurrentUser] = useState<{
    name: string;
    email: string;
    role: string;
    avatarUrl: string | null;
    mustChangePassword: boolean;
  } | null>(null);
  const [announcements, setAnnouncements] = useState<
    Array<{ id: string; title: string; content: string; severity: string }>
  >([]);
  const [dismissedIds, setDismissedIds] = useState<string[]>([]);
  const [pendingBadgeCount, setPendingBadgeCount] = useState(0);
  const [latestEventId, setLatestEventId] = useState<string | null>(null);
  const [alerts, setAlerts] = useState<TenantOverviewAlert[]>([]);
  const [trialBanner, setTrialBanner] = useState<{
    show: boolean;
    daysRemaining: number;
    planExpiresAt: string;
  } | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);

  // Restore sidebar collapse preference & auto-collapse on tablet screens (<1024px)
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("picity_admin_sidebar_collapsed");
      if (saved === "1") {
        setSidebarCollapsed(true);
      } else if (window.innerWidth < 1024) {
        setSidebarCollapsed(true);
      }
    } catch {
      // ignore storage failure
    }
  }, []);

  const toggleSidebar = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem("picity_admin_sidebar_collapsed", next ? "1" : "0");
      } catch {
        // ignore
      }
      return next;
    });
  };

  // Close menus on route change
  useEffect(() => {
    setMobileMoreOpen(false);
    setAlertsOpen(false);
    setAvatarMenuOpen(false);
    setSearchOpen(false);
  }, [pathname]);

  // Keyboard Ctrl+K / Cmd+K shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen(true);
      } else if (e.key === "Escape") {
        setSearchOpen(false);
        setAlertsOpen(false);
        setAvatarMenuOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (searchOpen) {
      setTimeout(() => searchInputRef.current?.focus(), 30);
    }
  }, [searchOpen]);

  // Debounced search fetch
  useEffect(() => {
    if (!searchOpen) return;
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      setSearchResults([]);
      return;
    }
    let active = true;
    const timer = setTimeout(() => {
      setSearchLoading(true);
      fetch(`/api/admin/search?q=${encodeURIComponent(trimmed)}`)
        .then((res) => (res.ok ? res.json() : null))
        .then((json) => {
          if (active && Array.isArray(json?.results)) {
            setSearchResults(json.results.slice(0, 8));
          }
        })
        .catch(() => {})
        .finally(() => {
          if (active) setSearchLoading(false);
        });
    }, 160);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [searchQuery, searchOpen]);

  // Load current user + announcements ONCE on mount (avoids redundant calls & header shifts on route clicks)
  useEffect(() => {
    let active = true;
    fetch("/api/auth/me")
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!active || !json?.user) return;
        const u = json.user;
        setCurrentUser({
          name: u.name,
          email: u.email,
          role: u.role,
          avatarUrl: u.avatarUrl ?? null,
          mustChangePassword: Boolean(u.mustChangePassword),
        });
        if (u.mustChangePassword && pathname !== "/admin/profile") {
          router.replace("/admin/profile?forceChangePassword=1");
        }
      })
      .catch(() => {});

    fetch("/api/admin/announcements")
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (active && Array.isArray(json?.announcements)) {
          setAnnouncements(json.announcements);
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Load overview badges/alerts on pathname changes cleanly
  useEffect(() => {
    let active = true;
    fetch("/api/admin/overview")
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!active || !json) return;
        if (typeof json.badges?.pendingApprovalsCount === "number") {
          setPendingBadgeCount(json.badges.pendingApprovalsCount);
        }
        if (json.quickLinks?.latestEventId) {
          setLatestEventId(String(json.quickLinks.latestEventId));
        }
        if (Array.isArray(json.alerts)) {
          setAlerts(json.alerts);
        }
        if (json.trialBanner?.show) {
          setTrialBanner(json.trialBanner);
        } else {
          setTrialBanner(null);
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [pathname]);

  async function handleLogout() {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      router.push("/login");
      router.refresh();
    } catch {
      setLoggingOut(false);
    }
  }

  const isMainActive = (item: NavMainItem) => {
    if (item.key === "overview") return pathname === "/admin";
    if (item.key === "settings") {
      return (
        pathname.startsWith("/admin/settings") ||
        pathname.startsWith("/admin/billing") ||
        pathname.startsWith("/admin/audit-logs") ||
        pathname.startsWith("/admin/guide") ||
        pathname.includes("/domains") ||
        pathname.includes("/embed")
      );
    }
    if (item.key === "events") {
      return (
        (pathname === "/admin/events" || pathname.startsWith("/admin/events/")) &&
        !pathname.includes("/domains") &&
        !pathname.includes("/embed")
      );
    }
    return pathname === item.href || pathname.startsWith(`${item.href}/`);
  };

  const resolveSubHref = (rawHref: string): string => {
    if (rawHref === "/admin/settings#embed") {
      return latestEventId ? `/admin/events/${latestEventId}/embed` : "/admin/settings";
    }
    return rawHref;
  };

  const buildBreadcrumbs = (): Array<{ label: string; href: string }> => {
    const items: Array<{ label: string; href: string }> = [{ label: "Tổng quan", href: "/admin" }];
    if (pathname === "/admin" || pathname === "/admin/") return items;
    if (pathname === "/admin/events") {
      items.push({ label: "Sự kiện", href: "/admin/events" });
      return items;
    }
    if (pathname === "/admin/events/new") {
      items.push({ label: "Sự kiện", href: "/admin/events" });
      items.push({ label: "Tạo mới", href: "/admin/events/new" });
      return items;
    }
    const eventMatch = pathname.match(/^\/admin\/events\/([^/]+)\/([^/]+)/);
    if (eventMatch) {
      const evId = eventMatch[1];
      const section = eventMatch[2];
      items.push({ label: "Sự kiện", href: "/admin/events" });
      items.push({ label: "Tổng quan sự kiện", href: `/admin/events/${evId}/dashboard` });
      if (section === "registrations") {
        items.push({ label: "Đăng ký", href: `/admin/events/${evId}/registrations` });
      } else if (section === "approvals") {
        items.push({ label: "Đăng ký", href: `/admin/events/${evId}/registrations` });
        items.push({ label: "Chờ duyệt", href: `/admin/events/${evId}/approvals` });
      } else if (section === "wizard") {
        items.push({ label: "Cấu hình sự kiện", href: `/admin/events/${evId}/wizard` });
      } else if (section === "domains") {
        items.push({ label: "Tên miền riêng", href: `/admin/events/${evId}/domains` });
      } else if (section === "embed") {
        items.push({ label: "Nhúng vào website", href: `/admin/events/${evId}/embed` });
      }
      return items;
    }
    if (pathname.startsWith("/admin/users")) {
      items.push({ label: "Người dùng", href: "/admin/users" });
      return items;
    }
    if (pathname === "/admin/settings") {
      items.push({ label: "Cài đặt", href: "/admin/settings" });
      return items;
    }
    if (pathname.startsWith("/admin/settings/brand")) {
      items.push({ label: "Cài đặt", href: "/admin/settings" });
      items.push({ label: "Thương hiệu", href: "/admin/settings/brand" });
      return items;
    }
    if (pathname.startsWith("/admin/settings/email")) {
      items.push({ label: "Cài đặt", href: "/admin/settings" });
      items.push({ label: "Tích hợp Email", href: "/admin/settings/email" });
      return items;
    }
    if (pathname.startsWith("/admin/settings/domains")) {
      items.push({ label: "Cài đặt", href: "/admin/settings" });
      items.push({ label: "Tên miền riêng", href: "/admin/settings/domains" });
      return items;
    }
    if (pathname.startsWith("/admin/billing")) {
      items.push({ label: "Cài đặt", href: "/admin/settings" });
      items.push({ label: "Gói & Nâng cấp", href: "/admin/billing" });
      return items;
    }
    if (pathname.startsWith("/admin/audit-logs")) {
      items.push({ label: "Cài đặt", href: "/admin/settings" });
      items.push({ label: "Nhật ký hoạt động", href: "/admin/audit-logs" });
      return items;
    }
    if (pathname.startsWith("/admin/guide")) {
      items.push({ label: "Cài đặt", href: "/admin/settings" });
      items.push({ label: "Hướng dẫn nhanh", href: "/admin/guide" });
      return items;
    }
    if (pathname.startsWith("/admin/profile")) {
      items.push({ label: "Tài khoản", href: "/admin/profile" });
      return items;
    }
    return items;
  };
  const breadcrumbs = buildBreadcrumbs();

  const displayName = currentUser?.name || "Tài khoản quản trị";
  const displayRole = currentUser?.role
    ? ROLE_DISPLAY[currentUser.role] || currentUser.role
    : "Đang tải…";

  const visibleAnnouncements = announcements.filter(
    (a) => !dismissedIds.includes(a.id)
  );

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {/* Desktop Collapsible Sidebar (§18.17: 220px <-> 64px, đúng 5 mục chính) */}
      <aside
        aria-label="Thanh bên quản trị"
        className={`hidden md:flex flex-col shrink-0 bg-white border-r border-slate-200 sticky top-0 h-screen transition-all duration-200 z-20 ${
          sidebarCollapsed ? "w-[64px]" : "w-[220px]"
        }`}
      >
        <div className="h-16 px-3 flex items-center justify-between border-b border-slate-200">
          <Link
            href="/admin"
            className="flex items-center space-x-2.5 overflow-hidden"
          >
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center text-white font-bold text-base shadow-sm shrink-0"
              style={{ backgroundColor: "#0A2969" }}
            >
              P
            </div>
            {!sidebarCollapsed && (
              <div className="flex flex-col truncate">
                <span
                  className="font-bold text-sm tracking-tight leading-none"
                  style={{ color: "#0A2969" }}
                >
                  HỆ THỐNG
                </span>
                <span
                  className="text-[10px] uppercase font-bold tracking-wider leading-none mt-1"
                  style={{ color: "#00D2D3" }}
                >
                  Check-in
                </span>
              </div>
            )}
          </Link>
        </div>

        <nav
          aria-label="Điều hướng quản trị"
          className="flex-1 p-2.5 space-y-1 overflow-y-auto"
        >
          {ADMIN_NAV_ITEMS.map((item) => {
            const active = isMainActive(item);
            const showBadge = item.key === "events" && pendingBadgeCount > 0;

            return (
              <div key={item.key} className="space-y-0.5">
                <Link
                  href={item.href}
                  prefetch={false}
                  title={sidebarCollapsed ? item.label : undefined}
                  className={`relative flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs transition-colors ${
                    sidebarCollapsed ? "justify-center px-2" : "justify-between"
                  } ${
                    active
                      ? "font-bold text-white shadow-xs"
                      : "font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-100"
                  }`}
                  style={active ? { backgroundColor: "#0A2969" } : undefined}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <NavIcon itemKey={item.key} active={active} />
                    {!sidebarCollapsed && (
                      <span className="truncate">{item.label}</span>
                    )}
                  </span>
                  {showBadge && (
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-600 text-white shrink-0 ${
                        sidebarCollapsed ? "absolute top-1 right-1 px-1 py-0 text-[9px]" : ""
                      }`}
                    >
                      {pendingBadgeCount}
                    </span>
                  )}
                </Link>

                {/* Tầng 2: luôn hiển thị rõ ràng khi thanh bên mở rộng (không bị ẩn khi rời trang) */}
                {!sidebarCollapsed && item.children && (
                  <div className="ml-8 pl-2 border-l border-slate-200 space-y-0.5 py-0.5">
                    {item.children.map((sub) => {
                      const targetHref = resolveSubHref(sub.href);
                      const subActive =
                        pathname === targetHref ||
                        (sub.href === "/admin/settings/domains" && pathname.includes("/domains")) ||
                        (sub.href === "/admin/settings#embed" && pathname.includes("/embed"));
                      return (
                        <Link
                          key={sub.href}
                          href={targetHref}
                          prefetch={false}
                          className={`block px-2.5 py-1.5 rounded-lg text-[11px] transition-colors ${
                            subActive
                              ? "font-bold text-blue-900 bg-blue-50"
                              : "font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100"
                          }`}
                        >
                          {sub.label}
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        <div className="p-2.5 border-t border-slate-200 space-y-1.5">
          <button
            type="button"
            disabled={loggingOut}
            onClick={handleLogout}
            data-testid="admin-sidebar-logout"
            title={sidebarCollapsed ? "Đăng xuất" : undefined}
            aria-label="Đăng xuất"
            className="w-full flex items-center justify-center gap-2 px-2.5 py-2 rounded-xl text-xs font-bold text-rose-600 hover:bg-rose-50 border border-rose-100 cursor-pointer disabled:opacity-50"
          >
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4m7 14 5-5-5-5m5 5H9" />
            </svg>
            {!sidebarCollapsed && <span>{loggingOut ? "Đang thoát..." : "Đăng xuất"}</span>}
          </button>
          <button
            type="button"
            onClick={toggleSidebar}
            title={sidebarCollapsed ? "Mở rộng menu" : "Thu gọn menu"}
            aria-label={sidebarCollapsed ? "Mở rộng thanh bên" : "Thu gọn thanh bên"}
            className="w-full flex items-center justify-center gap-2 px-2.5 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
          >
            <svg
              className={`w-4 h-4 transition-transform ${sidebarCollapsed ? "rotate-180" : ""}`}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="m15 18-6-6 6-6" />
            </svg>
            {!sidebarCollapsed && <span>Thu gọn</span>}
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Sticky Top Header (§18.17) */}
        <header className="bg-white border-b border-slate-200 sticky top-0 z-30 shadow-xs">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
            {/* Mobile Brand */}
            <Link href="/admin" className="md:hidden flex items-center gap-2 shrink-0">
              <div
                className="w-8 h-8 rounded-xl flex items-center justify-center text-white font-bold text-sm"
                style={{ backgroundColor: "#0A2969" }}
              >
                P
              </div>
              <span className="font-bold text-sm" style={{ color: "#0A2969" }}>
                HỆ THỐNG
              </span>
            </Link>

            {/* Global Search Trigger (Ctrl+K) */}
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="flex-1 max-w-md flex items-center justify-between gap-2 px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs text-slate-500 cursor-pointer transition-colors"
            >
              <span className="flex items-center gap-2 truncate">
                <svg className="w-4 h-4 text-slate-400 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="m21 21-4.35-4.35M17 11a6 6 0 1 1-12 0 6 6 0 0 1 12 0Z" />
                </svg>
                <span className="truncate">Tìm sự kiện, tên khách, mã vé, người dùng...</span>
              </span>
              <kbd className="hidden sm:inline-block px-1.5 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-bold text-slate-500 shrink-0">
                Ctrl+K
              </kbd>
            </button>

            {/* Header Right Icons: "?" Hướng dẫn nhanh + Chuông thông báo + Avatar menu */}
            <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
              <Link
                href="/admin/guide"
                title="Hướng dẫn nhanh"
                aria-label="Hướng dẫn nhanh"
                className={`w-9 h-9 rounded-xl border flex items-center justify-center text-sm font-bold transition-colors ${
                  pathname === "/admin/guide"
                    ? "border-blue-900 bg-blue-50 text-blue-900"
                    : "border-slate-200 text-slate-700 hover:bg-slate-100"
                }`}
              >
                ?
              </Link>

              {/* Alerts Bell */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setAlertsOpen((prev) => !prev);
                    setAvatarMenuOpen(false);
                  }}
                  aria-label="Thông báo cảnh báo vận hành"
                  title="Thông báo vận hành"
                  className="relative w-9 h-9 rounded-xl border border-slate-200 flex items-center justify-center text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15 17h5l-1.4-1.4A2 2 0 0 1 18 14.2V11a6 6 0 1 0-12 0v3.2a2 2 0 0 1-.6 1.4L4 17h5m6 0v1a3 3 0 1 1-6 0v-1m6 0H9" />
                  </svg>
                  {alerts.length > 0 && (
                    <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center">
                      {alerts.length}
                    </span>
                  )}
                </button>

                {alertsOpen && (
                  <div className="absolute right-0 mt-2 w-80 max-w-[90vw] bg-white border border-slate-200 rounded-2xl shadow-lg p-3 space-y-2 z-50">
                    <div className="text-xs font-bold text-slate-900 px-1">
                      Cảnh báo vận hành ({alerts.length})
                    </div>
                    {alerts.length === 0 ? (
                      <div className="text-xs text-slate-500 px-1 py-2">
                        Hiện chưa có cảnh báo nào cần xử lý.
                      </div>
                    ) : (
                      <div className="space-y-1.5 max-h-64 overflow-y-auto">
                        {alerts.map((al) => (
                          <Link
                            key={al.id}
                            href={al.href}
                            className="block p-2.5 rounded-xl bg-slate-50 hover:bg-slate-100 transition-colors"
                          >
                            <div className="text-xs font-bold text-slate-900">{al.title}</div>
                            <div className="text-[11px] text-slate-600 mt-0.5">
                              {al.description}
                            </div>
                          </Link>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Direct Account Link + Quick Submenu + Standalone Visible Logout Button (§10.9, BT-68) */}
              <div className="relative flex items-center gap-1">
                <Link
                  href="/admin/profile"
                  prefetch={false}
                  data-testid="admin-header-profile-link"
                  title="Tài khoản cá nhân & Đổi mật khẩu"
                  className="flex items-center gap-2 rounded-xl px-2 py-1 hover:bg-slate-100 transition-colors"
                >
                  <div className="hidden sm:flex flex-col text-right">
                    <span className="text-xs font-semibold text-slate-900">{displayName}</span>
                    <span className="text-[11px] text-slate-500 font-medium">{displayRole}</span>
                  </div>
                  {currentUser?.avatarUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={currentUser.avatarUrl}
                      alt={displayName}
                      className="w-8 h-8 rounded-full object-cover border border-slate-200"
                    />
                  ) : (
                    <div
                      className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold text-white shadow-xs"
                      style={{ backgroundColor: "#0A2969" }}
                    >
                      {getInitials(displayName)}
                    </div>
                  )}
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setAvatarMenuOpen((prev) => !prev);
                    setAlertsOpen(false);
                  }}
                  aria-label="Mở menu tài khoản"
                  title="Tài khoản & Bảo mật"
                  className="w-7 h-8 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 flex items-center justify-center text-[10px] cursor-pointer"
                >
                  ▾
                </button>
                {avatarMenuOpen && (
                  <div className="absolute right-0 top-full mt-2 w-52 bg-white border border-slate-200 rounded-2xl shadow-lg p-1.5 space-y-0.5 z-50 text-xs">
                    <Link
                      href="/admin/profile"
                      prefetch={false}
                      className="block px-3 py-2 rounded-xl font-medium text-slate-700 hover:bg-slate-100"
                    >
                      Trang cá nhân
                    </Link>
                    <Link
                      href="/admin/profile#password"
                      prefetch={false}
                      className="block px-3 py-2 rounded-xl font-medium text-slate-700 hover:bg-slate-100"
                    >
                      Đổi mật khẩu
                    </Link>
                    <Link
                      href="/admin/profile#sessions"
                      prefetch={false}
                      className="block px-3 py-2 rounded-xl font-medium text-slate-700 hover:bg-slate-100"
                    >
                      Phiên đăng nhập
                    </Link>
                  </div>
                )}
              </div>
              <button
                type="button"
                disabled={loggingOut}
                onClick={handleLogout}
                data-testid="admin-header-logout"
                title="Đăng xuất"
                className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-rose-600 hover:bg-rose-50 hover:border-rose-200 transition-colors cursor-pointer disabled:opacity-50"
              >
                <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4m7 14 5-5-5-5m5 5H9" />
                </svg>
                <span className="hidden sm:inline">{loggingOut ? "Đang thoát..." : "Đăng xuất"}</span>
              </button>
            </div>
          </div>
        </header>

        {/* Page Content */}
        <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 pb-24 md:pb-8 min-w-0">
          {trialBanner?.show && (
            <div
              data-testid="tenant-billing-banner"
              className={`mb-4 rounded-xl border px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs ${
                (trialBanner as any).status === "GRACE"
                  ? "border-amber-300 bg-amber-50 text-amber-950"
                  : (trialBanner as any).status === "FREE"
                    ? "border-slate-300 bg-slate-100 text-slate-800"
                    : "border-blue-200 bg-blue-50 text-blue-950"
              }`}
            >
              <span className="font-semibold">
                {(trialBanner as any).status === "GRACE" ? (
                  <>
                    Gói dịch vụ đã hết hạn — Đang trong thời gian ân hạn (còn{" "}
                    <strong className="font-extrabold">{trialBanner.daysRemaining} ngày</strong>)
                  </>
                ) : (trialBanner as any).status === "FREE" ? (
                  <>Đang sử dụng gói Miễn phí — Nâng cấp để mở thêm sự kiện và tính năng nâng cao</>
                ) : (
                  <>
                    Đang dùng thử miễn phí — Còn{" "}
                    <strong className="font-extrabold">{trialBanner.daysRemaining} ngày</strong>
                  </>
                )}
              </span>
              <Link
                href={(trialBanner as any).status === "TRIAL" ? "/checkout" : "/admin/billing"}
                className="px-3 py-1.5 rounded-lg font-bold text-white shrink-0"
                style={{ backgroundColor: "#0A2969" }}
              >
                {(trialBanner as any).status === "GRACE" ? "Gia hạn ngay" : "Nâng cấp"}
              </Link>
            </div>
          )}
          {/* System / Tenant Announcements Banner (kept outside sticky header to avoid layout shift — BT-48) */}
          {visibleAnnouncements.length > 0 && (
            <div className="mb-4 space-y-1.5">
              {visibleAnnouncements.map((a) => (
                <div
                  key={a.id}
                  className={`rounded-lg px-3 py-2 text-xs flex items-center justify-between gap-3 ${
                    a.severity === "URGENT"
                      ? "bg-rose-50 text-rose-800 border border-rose-200"
                      : a.severity === "WARNING"
                      ? "bg-amber-50 text-amber-800 border border-amber-200"
                      : "bg-blue-50 text-blue-900 border border-blue-200"
                  }`}
                >
                  <div>
                    <span className="font-bold">{a.title}: </span>
                    <span>{a.content}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDismissedIds((prev) => [...prev, a.id])}
                    className="text-[11px] font-bold underline shrink-0 cursor-pointer"
                  >
                    Ẩn
                  </button>
                </div>
              ))}
            </div>
          )}
          {breadcrumbs.length > 1 && (
            <nav
              aria-label="Breadcrumb"
              className="mb-4 flex flex-wrap items-center gap-1.5 text-xs text-slate-500"
            >
              {breadcrumbs.map((crumb, idx) => {
                const isLast = idx === breadcrumbs.length - 1;
                return (
                  <React.Fragment key={`${crumb.href}-${crumb.label}`}>
                    {idx > 0 && <span className="text-slate-300">/</span>}
                    {isLast ? (
                      <span className="font-semibold text-slate-800">{crumb.label}</span>
                    ) : (
                      <Link href={crumb.href} className="hover:text-slate-900 hover:underline">
                        {crumb.label}
                      </Link>
                    )}
                  </React.Fragment>
                );
              })}
            </nav>
          )}
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar: 4 mục + nút "Thêm" (§18.17) */}
      <nav
        aria-label="Thanh điều hướng di động"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-slate-200 grid grid-cols-5 h-16 px-1"
      >
        {ADMIN_NAV_ITEMS.filter((i) =>
          (MOBILE_BOTTOM_KEYS as readonly string[]).includes(i.key)
        ).map((item) => {
          const active = isMainActive(item);
          const showBadge = item.key === "events" && pendingBadgeCount > 0;
          return (
            <Link
              key={item.key}
              href={item.href}
              className={`relative flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold ${
                active ? "text-blue-900" : "text-slate-500"
              }`}
            >
              <div className="relative">
                <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9}>
                  {item.key === "overview" && (
                    <path strokeLinecap="round" strokeLinejoin="round" d="M3 13h8V3H3v10Zm10 8h8V11h-8v10ZM3 21h8v-6H3v6Zm10-18v6h8V3h-8Z" />
                  )}
                  {item.key === "events" && (
                    <path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2Z" />
                  )}
                  {item.key === "users" && (
                    <path strokeLinecap="round" strokeLinejoin="round" d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m7-10a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z" />
                  )}
                  {item.key === "settings" && (
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm7.4-1.5-.9-.6a7.8 7.8 0 0 0 0-1.8l.9-.6a1 1 0 0 0 .3-1.3l-1-1.7a1 1 0 0 0-1.3-.4l-1 .4a7.5 7.5 0 0 0-1.5-.9l-.2-1.1a1 1 0 0 0-1-.8h-2a1 1 0 0 0-1 .8l-.2 1.1a7.5 7.5 0 0 0-1.5.9l-1-.4a1 1 0 0 0-1.3.4l-1 1.7a1 1 0 0 0 .3 1.3l.9.6a7.8 7.8 0 0 0 0 1.8l-.9.6a1 1 0 0 0-.3 1.3l1 1.7a1 1 0 0 0 1.3.4l1-.4c.5.4 1 .7 1.5.9l.2 1.1a1 1 0 0 0 1 .8h2a1 1 0 0 0 1-.8l.2-1.1c.5-.2 1-.5 1.5-.9l1 .4a1 1 0 0 0 1.3-.4l1-1.7a1 1 0 0 0-.3-1.3Z" />
                  )}
                </svg>
                {showBadge && (
                  <span className="absolute -top-1 -right-2 px-1 rounded-full bg-rose-600 text-white text-[9px] font-bold">
                    {pendingBadgeCount}
                  </span>
                )}
              </div>
              <span className="truncate max-w-[68px]">{item.label}</span>
            </Link>
          );
        })}

        <button
          type="button"
          onClick={() => setMobileMoreOpen(true)}
          className="flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold text-slate-600 cursor-pointer"
        >
          <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
          </svg>
          <span>Thêm</span>
        </button>
      </nav>

      {/* Mobile Full Menu Sheet ("Thêm") */}
      {mobileMoreOpen && (
        <div className="md:hidden fixed inset-0 z-50 bg-slate-900/50 flex flex-col justify-end">
          <div
            id="admin-mobile-nav"
            className="bg-white rounded-t-3xl p-5 space-y-3 max-h-[82vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <span className="text-sm font-bold text-slate-900">Tất cả mục quản trị</span>
              <button
                type="button"
                onClick={() => setMobileMoreOpen(false)}
                className="px-3 py-1 rounded-lg text-xs font-bold bg-slate-100 text-slate-700"
              >
                Đóng
              </button>
            </div>
            <div className="space-y-1">
              {ADMIN_NAV_ITEMS.map((item) => (
                <div key={item.key} className="space-y-1">
                  <Link
                    href={item.href}
                    className="flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-bold text-slate-900 hover:bg-slate-100"
                  >
                    <span>{item.label}</span>
                    {item.key === "events" && pendingBadgeCount > 0 && (
                      <span className="px-2 py-0.5 rounded-full bg-rose-600 text-white text-xs">
                        {pendingBadgeCount}
                      </span>
                    )}
                  </Link>
                  {item.children && (
                    <div className="pl-5 space-y-0.5">
                      {item.children.map((sub) => (
                        <Link
                          key={sub.href}
                          href={sub.href}
                          className="block px-3 py-2 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-100"
                        >
                          {sub.label}
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              ))}
              <button
                type="button"
                onClick={handleLogout}
                className="w-full text-left px-3 py-2.5 rounded-xl text-sm font-bold text-rose-600 hover:bg-rose-50"
              >
                Đăng xuất
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Ctrl+K Global Search Modal (tối đa 8 kết quả, mỗi kết quả 1 dòng) */}
      {searchOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-start justify-center pt-16 px-4"
          onClick={() => setSearchOpen(false)}
        >
          <div
            className="w-full max-w-xl bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2.5 px-4 py-3 border-b border-slate-200">
              <svg className="w-4 h-4 text-slate-400 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="m21 21-4.35-4.35M17 11a6 6 0 1 1-12 0 6 6 0 0 1 12 0Z" />
              </svg>
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Gõ tên sự kiện, tên khách, mã vé, SĐT hoặc email người dùng..."
                className="flex-1 text-sm text-slate-900 focus:outline-hidden"
              />
              <button
                type="button"
                onClick={() => setSearchOpen(false)}
                className="px-2 py-1 rounded text-[11px] font-bold bg-slate-100 text-slate-600 cursor-pointer"
              >
                Esc
              </button>
            </div>

            <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
              {!searchQuery.trim() ? (
                <div className="px-4 py-6 text-center text-xs text-slate-500">
                  Nhập từ khoá để nhảy thẳng tới sự kiện, khách đăng ký hoặc người dùng.
                </div>
              ) : searchLoading ? (
                <div className="px-4 py-6 text-center text-xs text-slate-500">
                  Đang tìm kiếm...
                </div>
              ) : searchResults.length === 0 ? (
                <div className="px-4 py-6 text-center text-xs text-slate-500">
                  Không tìm thấy kết quả phù hợp.
                </div>
              ) : (
                searchResults.map((res) => (
                  <Link
                    key={`${res.type}-${res.id}`}
                    href={res.href}
                    onClick={() => setSearchOpen(false)}
                    className="px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-slate-50 transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-blue-50 text-blue-900 shrink-0">
                        {res.typeLabel}
                      </span>
                      <span className="text-xs font-bold text-slate-900 truncate">
                        {res.label}
                      </span>
                      <span className="text-[11px] text-slate-500 truncate">
                        {res.subtitle}
                      </span>
                    </div>
                    <span className="text-[10px] font-mono text-slate-400 shrink-0">
                      {res.href}
                    </span>
                  </Link>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
