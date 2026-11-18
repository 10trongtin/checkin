"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { formatVietnamTimestamp } from "@/lib/format/datetime";
import { buildSuperBellAlerts } from "@/lib/super/bell-alerts";

export type SuperTabKey =
  | "overview"
  | "tenants"
  | "plans"
  | "accounts"
  | "sales"
  | "settings"
  | "ops"
  | "compliance"
  | "support"
  | "break-glass"
  | "events";

interface ActionItem {
  id: string;
  sourceType: string;
  priority: "KHAN" | "CAN_LAM";
  tenantId: string | null;
  tenantName: string | null;
  description: string;
  createdAt: string;
  actionLabel: string;
  targetTab?: string;
  targetHref?: string;
}

interface OverviewSectionProps {
  overview: any;
  loading: boolean;
  onRefresh: () => void;
  onNavigateTab: (tab: SuperTabKey) => void;
  onOpenCreateTenant?: () => void;
  onActionItemsCount?: (count: number) => void;
}

export function OverviewSection({
  overview,
  loading,
  onRefresh,
  onNavigateTab,
  onOpenCreateTenant,
  onActionItemsCount,
}: OverviewSectionProps) {
  const m = overview?.metrics || {};
  const a = overview?.alerts || {};
  const cron = a.cronHealth || {};
  const bellAlerts = buildSuperBellAlerts(overview);
  const [actionItems, setActionItems] = useState<ActionItem[]>([]);
  const [actionTotal, setActionTotal] = useState(0);
  const [actionLoading, setActionLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetch("/api/super/action-items")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !data) return;
        setActionItems(data.items || []);
        setActionTotal(Number(data.totalCount || 0));
        onActionItemsCount?.(Number(data.totalCount || 0));
      })
      .catch(() => {})
      .finally(() => {
        if (active) setActionLoading(false);
      });
    return () => {
      active = false;
    };
  }, [overview, onActionItemsCount]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">1. Tổng quan vận hành nền tảng</h2>
          <p className="text-xs text-slate-500">
            6 chỉ số trọng tâm và cảnh báo cần xử lý ngay (múi giờ Asia/Ho_Chi_Minh).
          </p>
        </div>
        {/* Max 3 quick action buttons on Dashboard (§18.17) */}
        <div className="flex flex-wrap items-center gap-2">
          {onOpenCreateTenant && (
            <button
              type="button"
              onClick={onOpenCreateTenant}
              className="px-3.5 py-2 rounded-xl text-xs font-bold text-white cursor-pointer"
              style={{ backgroundColor: "#0A2969" }}
            >
              + Tạo khách thuê
            </button>
          )}
          <a
            href="#super-alerts-panel"
            className="px-3.5 py-2 rounded-xl border border-amber-300 bg-amber-50 text-xs font-bold text-amber-900 hover:bg-amber-100"
          >
            Xem cảnh báo
          </a>
          <button
            type="button"
            onClick={() => onNavigateTab("ops")}
            className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Mở giám sát
          </button>
        </div>
      </div>

      {/* U6-1: Cần xử lý ngay (API #48) — Khối đầu tiên trên Dashboard */}
      <div
        data-testid="super-action-items-panel"
        className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-bold text-slate-900">Cần xử lý ngay</h3>
            <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-100 text-rose-800">
              {actionTotal} việc
            </span>
          </div>
          <div className="flex flex-wrap gap-2 text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => onNavigateTab("ops")}
              className="text-blue-900 hover:underline cursor-pointer"
            >
              Xem job lỗi →
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab("support")}
              className="text-blue-900 hover:underline cursor-pointer"
            >
              Xem ticket →
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab("compliance")}
              className="text-blue-900 hover:underline cursor-pointer"
            >
              Xem yêu cầu dữ liệu →
            </button>
          </div>
        </div>

        {actionLoading ? (
          <div className="text-xs text-slate-500 py-2">Đang kiểm tra các việc chờ xử lý…</div>
        ) : actionItems.length === 0 ? (
          <div className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3 font-medium">
            ✓ Không có việc khẩn hoặc tồn đọng cần xử lý ngay.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {actionItems.map((item) => (
              <div
                key={item.id}
                className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div className="flex items-start sm:items-center gap-2.5 min-w-0">
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold shrink-0 ${
                      item.priority === "KHAN"
                        ? "bg-rose-600 text-white"
                        : "bg-amber-100 text-amber-900"
                    }`}
                  >
                    {item.priority === "KHAN" ? "KHẨN" : "CẦN LÀM"}
                  </span>
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 truncate">
                      {item.tenantName ? `[${item.tenantName}] ` : ""}
                      {item.description}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {formatVietnamTimestamp(item.createdAt)}
                    </div>
                  </div>
                </div>
                {item.targetHref ? (
                  <Link
                    href={item.targetHref}
                    className="px-3 py-1.5 rounded-lg bg-blue-50 text-blue-900 font-bold hover:bg-blue-100 shrink-0 self-start sm:self-auto"
                  >
                    {item.actionLabel} →
                  </Link>
                ) : (
                  <button
                    type="button"
                    onClick={() => onNavigateTab((item.targetTab as SuperTabKey) || "overview")}
                    className="px-3 py-1.5 rounded-lg bg-blue-50 text-blue-900 font-bold hover:bg-blue-100 shrink-0 self-start sm:self-auto cursor-pointer"
                  >
                    {item.actionLabel} →
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 6 Big Clickable Metrics (§10.8 Group 1) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <button
          type="button"
          onClick={() => onNavigateTab("tenants")}
          className="text-left bg-white rounded-2xl border border-slate-200 p-5 shadow-xs hover:border-blue-500 transition-colors cursor-pointer"
        >
          <span className="text-[11px] font-bold uppercase text-slate-500">
            1. Tổng tổ chức (Active / Tạm khoá)
          </span>
          <div className="text-3xl font-black text-slate-900 mt-1.5">
            {m.tenantsTotal ?? 0}
          </div>
          <div className="text-xs text-slate-600 mt-1">
            <span className="text-emerald-700 font-bold">{m.tenantsActive ?? 0} hoạt động</span>
            {" · "}
            <span className="text-rose-600 font-bold">{m.tenantsSuspended ?? 0} tạm khoá</span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab("events")}
          className="text-left bg-white rounded-2xl border border-slate-200 p-5 shadow-xs hover:border-blue-500 transition-colors cursor-pointer"
        >
          <span className="text-[11px] font-bold uppercase text-slate-500">
            2. Sự kiện đang mở (OPEN)
          </span>
          <div className="text-3xl font-black text-blue-900 mt-1.5">{m.eventsOpen ?? 0}</div>
          <div className="text-xs text-slate-500 mt-1">
            Trên tổng {m.eventsTotal ?? 0} sự kiện toàn nền tảng
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab("tenants")}
          className="text-left bg-white rounded-2xl border border-slate-200 p-5 shadow-xs hover:border-blue-500 transition-colors cursor-pointer"
        >
          <span className="text-[11px] font-bold uppercase text-slate-500">
            3. Lượt đăng ký tháng này (VN)
          </span>
          <div className="text-3xl font-black text-indigo-900 mt-1.5">
            {(m.registrationsThisMonth ?? 0).toLocaleString("vi-VN")}
          </div>
          <div className="text-xs text-slate-500 mt-1">Tính từ 00:00 ngày 1 theo Asia/Ho_Chi_Minh</div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab("ops")}
          className="text-left bg-white rounded-2xl border border-slate-200 p-5 shadow-xs hover:border-emerald-500 transition-colors cursor-pointer"
        >
          <span className="text-[11px] font-bold uppercase text-slate-500">
            4. Lượt check-in hôm nay (VN)
          </span>
          <div className="text-3xl font-black text-emerald-700 mt-1.5">
            {(m.checkedInToday ?? 0).toLocaleString("vi-VN")}
          </div>
          <div className="text-xs text-slate-500 mt-1">Khách đã check-in từ 00:00 hôm nay</div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab("ops")}
          className="text-left bg-white rounded-2xl border border-slate-200 p-5 shadow-xs hover:border-rose-500 transition-colors cursor-pointer"
        >
          <span className="text-[11px] font-bold uppercase text-slate-500">
            5. Lỗi gửi Email 24h qua
          </span>
          <div
            className={`text-3xl font-black mt-1.5 ${
              (m.emailErrors24h ?? 0) > 0 ? "text-rose-600" : "text-slate-900"
            }`}
          >
            {m.emailErrors24h ?? 0}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            Đã gửi thành công 24h: {(m.emailSent24h ?? 0).toLocaleString("vi-VN")}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab("ops")}
          className="text-left bg-white rounded-2xl border border-slate-200 p-5 shadow-xs hover:border-amber-500 transition-colors cursor-pointer"
        >
          <span className="text-[11px] font-bold uppercase text-slate-500">
            6. Hàng đợi jobs (Chờ / Lỗi / Quá hạn)
          </span>
          <div className="text-3xl font-black text-amber-700 mt-1.5">
            {m.queuePending ?? 0} / {m.queueFailed ?? 0} / {m.queueOverdue ?? 0}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {cron?.lastRunAt
              ? `Cron gần nhất: ${formatVietnamTimestamp(cron.lastRunAt)} (${cron.lastStatus || "OK"})`
              : "Chưa ghi nhận lượt chạy cron"}
          </div>
        </button>
      </div>

      {/* Actionable Alerts Panel */}
      <div id="super-alerts-panel" className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-bold text-slate-900">Cảnh báo cần xử lý</h3>
            <span
              className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                loading && !overview
                  ? "bg-slate-100 text-slate-600 border border-slate-200"
                  : bellAlerts.length === 0
                  ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                  : "bg-rose-50 text-rose-700 border border-rose-200"
              }`}
            >
              {loading && !overview
                ? "Đang tải số liệu cảnh báo…"
                : bellAlerts.length === 0
                ? "0 cảnh báo · Mọi hệ thống đang hoạt động tốt"
                : `${bellAlerts.length} cảnh báo cần xử lý`}
            </span>
          </div>
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="text-xs font-bold text-blue-900 hover:underline cursor-pointer disabled:opacity-50"
          >
            {loading ? "Đang tải…" : "Cập nhật số liệu"}
          </button>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          {/* Expiring plans */}
          <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-800">
                Gói sắp hết hạn / Quá hạn ({a.expiringTenantsCount ?? 0})
              </span>
              <button
                type="button"
                onClick={() => onNavigateTab("tenants")}
                className="text-blue-800 font-bold hover:underline cursor-pointer"
              >
                Mở danh sách →
              </button>
            </div>
            {(a.expiringTenants || []).length === 0 ? (
              <p className="text-slate-500">Không có tổ chức nào sắp hết hạn trong 30 ngày tới.</p>
            ) : (
              <ul className="space-y-1.5">
                {a.expiringTenants.map((t: any) => (
                  <li key={t.id} className="flex items-center justify-between gap-2 bg-white px-2.5 py-1.5 rounded-lg border border-slate-200">
                    <span className="font-medium text-slate-800 truncate">{t.name}</span>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-rose-700 font-bold">
                        {t.level === "EXPIRED" ? "Quá hạn" : `Còn ${t.daysRemaining}d`}
                      </span>
                      <Link
                        href={`/super/tenants/${t.id}`}
                        className="text-blue-900 font-bold underline"
                      >
                        Gia hạn
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Quota alerts */}
          <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-800">
                Tổ chức chạm / vượt hạn mức ({a.quotaAlertTenantsCount ?? 0})
              </span>
              <button
                type="button"
                onClick={() => onNavigateTab("plans")}
                className="text-blue-800 font-bold hover:underline cursor-pointer"
              >
                Xem gói dịch vụ →
              </button>
            </div>
            {(a.quotaAlertTenants || []).length === 0 ? (
              <p className="text-slate-500">Chưa có tổ chức nào chạm hạn mức gói.</p>
            ) : (
              <ul className="space-y-1.5">
                {a.quotaAlertTenants.map((t: any) => (
                  <li key={t.id} className="flex items-center justify-between gap-2 bg-white px-2.5 py-1.5 rounded-lg border border-slate-200">
                    <div className="min-w-0">
                      <div className="font-medium text-slate-800 truncate">{t.name}</div>
                      <div className="text-[11px] text-amber-700">{t.reason}</div>
                    </div>
                    <Link
                      href={`/super/tenants/${t.id}`}
                      className="text-blue-900 font-bold underline shrink-0"
                    >
                      Nâng gói
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Queue & Email */}
          <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
            <div>
              <div className="font-bold text-slate-800">
                Lỗi Email 24h: {a.emailErrors24h ?? 0} · Jobs lỗi/quá hạn: {a.queueIssueCount ?? 0}
              </div>
              <div className="text-slate-500 mt-0.5">
                Xem chi tiết lỗi provider hoặc Retry các job thất bại.
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab("ops")}
              className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 font-bold text-slate-800 hover:bg-slate-100 shrink-0 cursor-pointer"
            >
              Mở Giám sát
            </button>
          </div>

          {/* Security & Account alerts */}
          <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
            <div>
              <div className="font-bold text-slate-800">
                Đang khoá tạm: {a.tempLockedUsersCount ?? 0} · Brute-force 24h:{" "}
                {a.loginLockedEvents24h ?? 0}
              </div>
              <div className="text-slate-500 mt-0.5">
                Chưa đặt MK từ lời mời: {a.pendingInvitesCount ?? 0} tài khoản.
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab("accounts")}
              className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 font-bold text-slate-800 hover:bg-slate-100 shrink-0 cursor-pointer"
            >
              Mở Tài khoản
            </button>
          </div>

          {cron?.lastStatus === "ERROR" && (
            <div className="md:col-span-2 p-4 rounded-xl border border-rose-200 bg-rose-50 flex items-center justify-between gap-3">
              <div>
                <div className="font-bold text-rose-900">
                  [ERROR] Cron job hệ thống thất bại
                  {cron.lastRunAt ? ` (${formatVietnamTimestamp(cron.lastRunAt)})` : ""}
                </div>
                <div className="text-rose-700 mt-0.5">
                  {cron.lastError || "Kiểm tra nhật ký tại mục Giám sát."}
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab("ops")}
                className="px-3 py-1.5 rounded-lg bg-white border border-rose-300 font-bold text-rose-800 hover:bg-rose-100 shrink-0 cursor-pointer"
              >
                Mở Giám sát
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
