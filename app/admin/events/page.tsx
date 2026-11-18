"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { formatVietnamCompactDateTime } from "@/lib/format/datetime";

interface EventItem {
  id: string;
  name: string;
  slug: string;
  location: string;
  startsAt: string;
  endsAt: string;
  capacity?: number | null;
  status: "DRAFT" | "OPEN" | "CLOSED" | "ARCHIVED";
  presetKey: string | null;
  registrationMode: string;
  effectiveUrls?: {
    landingUrl: string;
    usesSubdomain: boolean;
  };
  stats: {
    total: number;
    registered: number;
    checkedIn: number;
    pendingApproval: number;
  };
}

interface PlanUsageSummary {
  plan: string;
  limits: {
    maxOpenEvents: number | null;
    maxRegistrationsPerEvent: number | null;
    maxUsers: number | null;
  };
  usage: {
    openEvents: number;
    activeUsers: number;
  };
}

export default function AdminEventsPage() {
  const router = useRouter();
  const [events, setEvents] = useState<EventItem[]>([]);
  const [planUsage, setPlanUsage] = useState<PlanUsageSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [search, setSearch] = useState("");
  const [cloneModalOpen, setCloneModalOpen] = useState(false);
  const [cloningEvent, setCloningEvent] = useState<EventItem | null>(null);
  const [cloneName, setCloneName] = useState("");
  const [cloneStartsAt, setCloneStartsAt] = useState("");
  const [cloneEndsAt, setCloneEndsAt] = useState("");
  const [cloneLoading, setCloneLoading] = useState(false);
  const [copiedEventId, setCopiedEventId] = useState<string | null>(null);
  const [copiedToast, setCopiedToast] = useState<string | null>(null);

  async function handleCopyEventLink(eventId: string, rawPathOrUrl: string) {
    const fullUrl =
      typeof window !== "undefined" && rawPathOrUrl.startsWith("/")
        ? `${window.location.origin}${rawPathOrUrl}`
        : rawPathOrUrl;
    try {
      await navigator.clipboard?.writeText(fullUrl);
    } catch {
      // Clipboard API fallback omitted intentionally if denied in headless browsers
    }
    setCopiedEventId(eventId);
    setCopiedToast("Đã sao chép link");
    setTimeout(() => {
      setCopiedEventId((prev) => (prev === eventId ? null : prev));
      setCopiedToast(null);
    }, 2500);
  }

  async function loadEvents() {
    try {
      setLoading(true);
      setError(null);
      let url = "/api/admin/events";
      const params = new URLSearchParams();
      if (statusFilter !== "ALL") params.append("status", statusFilter);
      if (search.trim()) params.append("search", search.trim());
      if (params.toString()) url += `?${params.toString()}`;

      const res = await fetch(url);
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error?.message || "Không thể tải danh sách sự kiện");
      }
      setEvents(data.events || []);
      if (data.planUsage) {
        setPlanUsage(data.planUsage);
      }
    } catch (err: any) {
      setError(err.message || "Lỗi nạp dữ liệu");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadEvents();
  }, [statusFilter]);

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    loadEvents();
  }

  function openCloneModal(ev: EventItem) {
    setCloningEvent(ev);
    setCloneName(`${ev.name} (Bản sao)`);
    const tomorrow = new Date(Date.now() + 86400000);
    const tomorrowEnd = new Date(Date.now() + 86400000 + 7200000);
    setCloneStartsAt(tomorrow.toISOString().slice(0, 16));
    setCloneEndsAt(tomorrowEnd.toISOString().slice(0, 16));
    setCloneModalOpen(true);
  }

  async function handleCloneSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!cloningEvent) return;

    try {
      setCloneLoading(true);
      const res = await fetch(`/api/admin/events/${cloningEvent.id}/clone`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: cloneName,
          startsAt: cloneStartsAt,
          endsAt: cloneEndsAt,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error?.message || "Nhân bản sự kiện không thành công");
      }

      setCloneModalOpen(false);
      setCloningEvent(null);
      await loadEvents();
      router.push(`/admin/events/${data.event.id}/wizard`);
    } catch (err: any) {
      alert(err.message);
    } finally {
      setCloneLoading(false);
    }
  }

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "OPEN":
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 mr-1.5"></span>
            Đang mở
          </span>
        );
      case "DRAFT":
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-800">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-500 mr-1.5"></span>
            Bản nháp
          </span>
        );
      case "CLOSED":
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-200 text-slate-700">
            Đã đóng
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-600">
            {status}
          </span>
        );
    }
  };

  const getPresetLabel = (presetKey: string | null) => {
    switch (presetKey) {
      case "LE_MO_BAN":
        return "Lễ mở bán";
      case "THAM_QUAN_NHA_MAU":
        return "Tham quan nhà mẫu";
      case "SU_KIEN_MO":
        return "Sự kiện mở";
      default:
        return "Sự kiện tiêu chuẩn";
    }
  };

  return (
    <div>
      {copiedToast && (
        <div
          data-testid="events-copy-toast"
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-bold shadow-lg flex items-center gap-2"
        >
          <span>✓</span>
          <span>{copiedToast}</span>
        </div>
      )}
      {/* Top Banner & Action */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between pb-6 border-b border-slate-200 gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Danh sách sự kiện</h1>
          <p className="text-sm text-slate-500 mt-1">
            Quản lý các chương trình mở bán, tham quan và check-in khách mời
          </p>
          {planUsage && (
            <div className="mt-2 inline-flex flex-wrap items-center gap-2 text-[11px] bg-white border border-slate-200 rounded-lg px-2.5 py-1 text-slate-600">
              <span className="font-bold text-slate-800">
                Gói {planUsage.plan === "FREE" ? "Free" : planUsage.plan}
              </span>
              <span>•</span>
              <span>
                Sự kiện mở: <strong>{planUsage.usage.openEvents}</strong>/
                {planUsage.limits.maxOpenEvents ?? "∞"}
              </span>
              <span>•</span>
              <span>
                Tài khoản: <strong>{planUsage.usage.activeUsers}</strong>/
                {planUsage.limits.maxUsers ?? "∞"}
              </span>
            </div>
          )}
        </div>
        <Link
          href="/admin/events/new"
          className="inline-flex items-center justify-center min-h-11 px-5 py-2.5 rounded-xl font-bold text-sm text-white shadow-sm hover:opacity-95 transition-opacity w-full sm:w-auto"
          style={{ backgroundColor: "#0A2969" }}
        >
          <span className="mr-1.5 text-base leading-none">+</span> Tạo sự kiện mới
        </Link>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 mt-6">
        <div className="flex flex-wrap items-center gap-1 bg-white p-1 rounded-xl border border-slate-200 w-full sm:w-auto">
          {[
            { id: "ALL", label: "Tất cả" },
            { id: "OPEN", label: "Đang mở" },
            { id: "DRAFT", label: "Bản nháp" },
            { id: "CLOSED", label: "Đã đóng" },
          ].map((tab) => (
            <button
              type="button"
              key={tab.id}
              onClick={() => setStatusFilter(tab.id)}
              className={`min-h-[38px] px-3 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                statusFilter === tab.id
                  ? "bg-slate-900 text-white shadow-xs"
                  : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <form onSubmit={handleSearchSubmit} className="flex items-center w-full sm:w-72">
          <input
            type="text"
            aria-label="Tìm theo tên hoặc địa điểm"
            placeholder="Tìm theo tên hoặc địa điểm…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full px-3.5 py-2 text-xs bg-white rounded-xl border border-slate-200 focus:outline-hidden focus:ring-2 focus:ring-navy-600 shadow-xs"
          />
        </form>
      </div>

      {/* Events List */}
      <div className="mt-6">
        {loading ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-slate-500 text-sm">
            Đang tải dữ liệu sự kiện...
          </div>
        ) : error ? (
          <div className="bg-rose-50 border border-rose-200 rounded-2xl p-6 text-center text-rose-800 text-sm">
            {error}
          </div>
        ) : events.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center">
            <div className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center mx-auto text-slate-400 text-xl font-bold mb-3">
              📅
            </div>
            <h3 className="text-base font-bold text-slate-900">Chưa có sự kiện nào</h3>
            <p className="text-xs text-slate-500 max-w-sm mx-auto mt-1 mb-5">
              Bắt đầu tạo sự kiện đầu tiên bằng trình hướng dẫn 5 bước nhanh chóng.
            </p>
            <Link
              href="/admin/events/new"
              className="inline-flex items-center px-4 py-2 rounded-xl text-xs font-bold text-white shadow-sm"
              style={{ backgroundColor: "#0A2969" }}
            >
              Tạo sự kiện ngay
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4">
            {events.map((ev) => {
              const formattedDate = formatVietnamCompactDateTime(ev.startsAt);

              return (
                <div
                  key={ev.id}
                  className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs hover:border-slate-300 transition-colors flex flex-col md:flex-row items-start md:items-center justify-between gap-5 overflow-hidden"
                >
                  <div className="w-full md:flex-1 min-w-0">
                    <div className="flex items-center space-x-2.5 mb-1.5 flex-wrap gap-y-1">
                      {getStatusBadge(ev.status)}
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-600">
                        {getPresetLabel(ev.presetKey)}
                      </span>
                      {ev.stats.pendingApproval > 0 && (
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-amber-50 text-amber-700 border border-amber-200">
                          {ev.stats.pendingApproval} chờ duyệt
                        </span>
                      )}
                    </div>
                    <Link
                      href={`/admin/events/${ev.id}/dashboard`}
                      prefetch={false}
                      className="text-base font-bold text-slate-900 hover:text-blue-800 transition-colors block w-full break-words"
                    >
                      {ev.name}
                    </Link>
                    <div className="flex items-center text-xs text-slate-500 mt-1 gap-x-3 flex-wrap gap-y-1 min-w-0">
                      <span>⏰ {formattedDate}</span>
                      <span className="break-words">📍 {ev.location}</span>
                      <div className="inline-flex items-center gap-1.5 max-w-full min-w-0">
                        <a
                          href={ev.effectiveUrls?.landingUrl || `/e/${ev.slug}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-mono text-[11px] text-blue-700 hover:underline truncate max-w-full sm:max-w-xs"
                        >
                          {ev.effectiveUrls?.landingUrl || `/e/${ev.slug}`}
                        </a>
                        <button
                          type="button"
                          data-testid={`copy-public-link-${ev.id}`}
                          onClick={() =>
                            void handleCopyEventLink(
                              ev.id,
                              ev.effectiveUrls?.landingUrl || `/e/${ev.slug}`
                            )
                          }
                          title="Sao chép link công khai"
                          className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 border border-slate-200 text-slate-700 hover:bg-slate-200 cursor-pointer shrink-0"
                        >
                          {copiedEventId === ev.id ? "✓ Đã sao chép" : "📋 Sao chép"}
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Summary Numbers & Capacity Progress Bar (U4.7) */}
                  <div className="flex flex-col gap-2 border-y md:border-y-0 md:border-x border-slate-100 py-3 md:py-0 md:px-6 w-full md:w-auto shrink-0 min-w-[190px]">
                    <div className="flex items-center space-x-6 justify-around">
                      <div className="text-center">
                        <div className="text-lg font-black text-slate-900 leading-none">
                          {ev.stats.registered}
                        </div>
                        <div className="text-[11px] font-medium text-slate-500 mt-1">Đã đăng ký</div>
                      </div>
                      <div className="text-center">
                        <div
                          className="text-lg font-black leading-none"
                          style={{ color: "#00D2D3" }}
                        >
                          {ev.stats.checkedIn}
                        </div>
                        <div className="text-[11px] font-medium text-slate-500 mt-1">Đã check-in</div>
                      </div>
                    </div>
                    {typeof ev.capacity === "number" && ev.capacity > 0 && (() => {
                      const ratio = Math.min(100, Math.round((ev.stats.registered / ev.capacity) * 100));
                      return (
                        <div
                          data-testid={`capacity-progress-${ev.id}`}
                          className="space-y-1 pt-0.5"
                        >
                          <div className="flex items-center justify-between text-[10px] text-slate-500">
                            <span>Sức chứa</span>
                            <span className="font-mono font-bold text-slate-700">
                              {ev.stats.registered}/{ev.capacity}
                            </span>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all"
                              style={{
                                width: `${ratio}%`,
                                backgroundColor:
                                  ratio >= 100 ? "#E11D48" : ratio >= 85 ? "#D97706" : "#0A2969",
                              }}
                            />
                          </div>
                        </div>
                      );
                    })()}
                  </div>

                  {/* Action buttons */}
                  <div className="flex flex-wrap items-center gap-2 w-full md:w-auto justify-start sm:justify-end shrink-0">
                    <Link
                      href={`/admin/events/${ev.id}/dashboard`}
                      prefetch={false}
                      className="inline-flex items-center justify-center min-h-[38px] px-3.5 py-2 rounded-xl text-xs font-bold text-white shadow-xs"
                      style={{ backgroundColor: "#0A2969" }}
                    >
                      Bảng điều khiển
                    </Link>
                    <Link
                      href={`/admin/events/${ev.id}/wizard`}
                      prefetch={false}
                      className="inline-flex items-center justify-center min-h-[38px] px-3.5 py-2 rounded-xl text-xs font-bold bg-slate-100 text-slate-700 hover:bg-slate-200 transition-colors"
                    >
                      Cấu hình
                    </Link>
                    <button
                      type="button"
                      onClick={() => openCloneModal(ev)}
                      className="inline-flex items-center justify-center min-h-[38px] px-3 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
                      title="Nhân bản cấu hình sự kiện"
                    >
                      Nhân bản
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Clone Modal */}
      {cloneModalOpen && cloningEvent && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-slate-200">
            <h3 className="text-base font-bold text-slate-900 mb-1">
              Nhân bản sự kiện: {cloningEvent.name}
            </h3>
            <p className="text-xs text-slate-500 mb-4 leading-relaxed">
              Hệ thống sẽ sao chép toàn bộ cài đặt mẫu thiệp, danh sách sàn, loại khách và khung giờ.
              Danh sách đăng ký cũ sẽ <strong>không</strong> bị sao chép sang sự kiện mới.
            </p>

            <form onSubmit={handleCloneSubmit} className="space-y-4">
              <div>
                <label htmlFor="clone-event-name" className="block text-xs font-bold text-slate-700 mb-1">
                  Tên sự kiện mới
                </label>
                <input
                  id="clone-event-name"
                  type="text"
                  required
                  value={cloneName}
                  onChange={(e) => setCloneName(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-hidden focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label htmlFor="clone-starts-at" className="block text-xs font-bold text-slate-700 mb-1">
                  Thời gian bắt đầu
                </label>
                <input
                  id="clone-starts-at"
                  type="datetime-local"
                  required
                  value={cloneStartsAt}
                  onChange={(e) => setCloneStartsAt(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-hidden focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label htmlFor="clone-ends-at" className="block text-xs font-bold text-slate-700 mb-1">
                  Thời gian kết thúc
                </label>
                <input
                  id="clone-ends-at"
                  type="datetime-local"
                  required
                  value={cloneEndsAt}
                  onChange={(e) => setCloneEndsAt(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-hidden focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="flex items-center justify-end space-x-3 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setCloneModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100"
                >
                  Huỷ
                </button>
                <button
                  type="submit"
                  disabled={cloneLoading}
                  className="px-5 py-2 rounded-xl text-xs font-bold text-white shadow-xs"
                  style={{ backgroundColor: "#0A2969" }}
                >
                  {cloneLoading ? "Đang nhân bản..." : "Tạo sự kiện bản sao"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
