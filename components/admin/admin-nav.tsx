"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { LogoutButton } from "./logout-button";

const ADMIN_NAV_ITEMS = [
  { href: "/admin/events", label: "Sự kiện" },
  { href: "/admin/users", label: "Người dùng" },
  { href: "/admin/audit-logs", label: "Nhật ký hoạt động" },
  { href: "/admin/settings/brand", label: "Thương hiệu" },
  { href: "/admin/settings/email", label: "Tích hợp Email" },
] as const;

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

/**
 * Responsive Admin Portal header & navigation bar with real signed-in profile & mobile drawer (§10.3–§10.5, §11.1).
 */
export function AdminNav() {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [currentUser, setCurrentUser] = useState<{
    name: string;
    role: string;
    avatarUrl: string | null;
    mustChangePassword: boolean;
  } | null>(null);
  const [announcements, setAnnouncements] = useState<
    Array<{ id: string; title: string; content: string; severity: string }>
  >([]);
  const [dismissedIds, setDismissedIds] = useState<string[]>([]);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    let active = true;
    fetch("/api/auth/me")
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!active || !json?.user) return;
        const u = json.user;
        setCurrentUser({
          name: u.name,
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
  }, [pathname, router]);

  const isActive = (href: string) =>
    pathname === href || pathname?.startsWith(`${href}/`);

  const displayName = currentUser?.name || "Tài khoản quản trị";
  const displayRole = currentUser?.role
    ? ROLE_DISPLAY[currentUser.role] || currentUser.role
    : "Đang tải…";

  return (
    <header className="bg-white border-b border-slate-200 sticky top-0 z-30 shadow-xs">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-2">
        <div className="flex items-center space-x-3 md:space-x-8 min-w-0">
          <button
            type="button"
            aria-label={mobileOpen ? "Đóng menu điều hướng" : "Mở menu điều hướng"}
            aria-expanded={mobileOpen}
            aria-controls="admin-mobile-nav"
            onClick={() => setMobileOpen((prev) => !prev)}
            className="md:hidden inline-flex items-center justify-center min-h-11 min-w-11 px-2 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
          >
            <svg
              aria-hidden="true"
              className="w-5 h-5"
              fill="none"
              viewBox="0 0 24 24"
              strokeWidth={2}
              stroke="currentColor"
            >
              {mobileOpen ? (
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
              ) : (
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25h16.5"
                />
              )}
            </svg>
          </button>

          <Link href="/admin/events" className="flex items-center space-x-2.5 shrink-0">
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center text-white font-bold text-base shadow-sm"
              style={{ backgroundColor: "#0A2969" }}
            >
              P
            </div>
            <div className="flex flex-col">
              <span
                className="font-bold text-base tracking-tight leading-none"
                style={{ color: "#0A2969" }}
              >
                PICITY
              </span>
              <span
                className="text-[10px] uppercase font-bold tracking-widest leading-none mt-1"
                style={{ color: "#00D2D3" }}
              >
                Check-in Portal
              </span>
            </div>
          </Link>

          <nav aria-label="Điều hướng quản trị" className="hidden md:flex items-center space-x-1">
            {ADMIN_NAV_ITEMS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className={`px-3.5 py-2 rounded-lg text-sm transition-colors ${
                  isActive(item.href)
                    ? "font-semibold text-slate-900 bg-slate-100"
                    : "font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100"
                }`}
              >
                {item.label}
              </Link>
            ))}
          </nav>
        </div>

        <div className="flex items-center space-x-2 sm:space-x-3 shrink-0">
          <Link
            href="/admin/profile"
            title="Hồ sơ cá nhân & bảo mật"
            className="flex items-center space-x-2.5 rounded-xl px-2 py-1 hover:bg-slate-100 transition-colors"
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
          <LogoutButton />
        </div>
      </div>

      {mobileOpen && (
        <nav
          id="admin-mobile-nav"
          aria-label="Menu quản trị trên di động"
          className="md:hidden border-t border-slate-200 bg-white px-4 py-3 space-y-1 shadow-sm"
        >
          {ADMIN_NAV_ITEMS.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={`flex items-center min-h-11 px-3.5 py-2.5 rounded-xl text-sm transition-colors ${
                isActive(item.href)
                  ? "font-bold text-white"
                  : "font-medium text-slate-700 hover:bg-slate-100"
              }`}
              style={isActive(item.href) ? { backgroundColor: "#0A2969" } : undefined}
            >
              {item.label}
            </Link>
          ))}
          <Link
            href="/admin/profile"
            className={`flex items-center min-h-11 px-3.5 py-2.5 rounded-xl text-sm transition-colors ${
              isActive("/admin/profile")
                ? "font-bold text-white"
                : "font-medium text-slate-700 hover:bg-slate-100"
            }`}
            style={isActive("/admin/profile") ? { backgroundColor: "#0A2969" } : undefined}
          >
            Tài khoản cá nhân
          </Link>
        </nav>
      )}

      {announcements.filter((a) => !dismissedIds.includes(a.id)).length > 0 && (
        <div className="border-t border-slate-200 bg-slate-50 px-4 py-2 space-y-1.5">
          {announcements
            .filter((a) => !dismissedIds.includes(a.id))
            .map((a) => (
              <div
                key={a.id}
                className={`max-w-7xl mx-auto rounded-lg px-3 py-2 text-xs flex items-center justify-between gap-3 ${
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
    </header>
  );
}
