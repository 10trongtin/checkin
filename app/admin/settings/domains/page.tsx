"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

interface EventPickerItem {
  id: string;
  name: string;
  status: string;
  customDomainCount?: number;
}

const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  OPEN: {
    label: "OPEN · Đang mở",
    cls: "bg-emerald-100 text-emerald-800 border-emerald-200",
  },
  DRAFT: {
    label: "DRAFT · Nháp",
    cls: "bg-slate-100 text-slate-700 border-slate-200",
  },
  CLOSED: {
    label: "CLOSED · Đã đóng",
    cls: "bg-amber-100 text-amber-900 border-amber-200",
  },
  ARCHIVED: {
    label: "ARCHIVED · Lưu trữ",
    cls: "bg-slate-100 text-slate-500 border-slate-200",
  },
};

/**
 * Trang chọn sự kiện cho mục "Tên miền riêng" (M2, §17.7):
 * - Nếu tổ chức chỉ có 1 sự kiện -> tự mở thẳng trang tên miền riêng của sự kiện đó.
 * - Nếu có nhiều sự kiện -> liệt kê rõ từng sự kiện (tên, trạng thái OPEN/DRAFT, số tên miền đã gắn)
 *   để người dùng chọn đúng sự kiện, không tự nhảy vào sự kiện mẫu mới nhất.
 */
export default function AdminDomainsEventPickerPage() {
  const router = useRouter();
  const [events, setEvents] = useState<EventPickerItem[]>([]);
  const [maxDomains, setMaxDomains] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetch("/api/admin/events")
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) {
          throw new Error(json.error?.message || "Không tải được danh sách sự kiện");
        }
        return json;
      })
      .then((json) => {
        if (!active) return;
        const list: EventPickerItem[] = Array.isArray(json.events) ? json.events : [];
        const limitMax = json.planUsage?.limits?.maxCustomDomainsPerEvent;
        setMaxDomains(typeof limitMax === "number" ? limitMax : null);

        if (list.length === 1) {
          router.replace(`/admin/events/${list[0].id}/domains`);
          return;
        }
        setEvents(list);
        setLoading(false);
      })
      .catch((err: any) => {
        if (!active) return;
        setError(err?.message || "Lỗi tải danh sách sự kiện");
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [router]);

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto bg-white rounded-2xl border border-slate-200 p-12 text-center text-xs text-slate-500">
        Đang tải danh sách sự kiện để cấu hình Tên miền riêng…
      </div>
    );
  }

  if (error) {
    return (
      <div className="max-w-4xl mx-auto bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl p-6 text-xs">
        {error}
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-200">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Tên miền riêng — Chọn sự kiện
          </h1>
          <p className="text-xs text-slate-600 leading-relaxed">
            Tên miền riêng được gắn riêng theo từng sự kiện. Chọn đúng sự kiện bạn muốn cấu hình bên dưới
            để tránh gắn nhầm vào sự kiện mẫu.
          </p>
        </div>

        <Link
          href="/admin/settings/email#custom-domain-email"
          className="px-3.5 py-2 rounded-xl text-xs font-bold bg-slate-100 text-slate-800 hover:bg-slate-200 whitespace-nowrap"
        >
          ✉️ Email tên miền riêng
        </Link>
      </div>

      {events.length === 0 ? (
        <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-10 text-center space-y-3">
          <p className="text-sm font-semibold text-slate-800">
            Tổ chức chưa có sự kiện nào để gắn tên miền riêng.
          </p>
          <p className="text-xs text-slate-500">
            Hãy tạo sự kiện đầu tiên trước, sau đó quay lại đây để cấu hình tên miền riêng.
          </p>
          <div>
            <Link
              href="/admin/events/new"
              className="inline-flex items-center px-4 py-2 rounded-xl text-xs font-bold text-white"
              style={{ backgroundColor: "#0A2969" }}
            >
              + Tạo sự kiện mới
            </Link>
          </div>
        </div>
      ) : (
        <div data-testid="domains-event-picker-list" className="space-y-3">
          {events.map((ev) => {
            const st = STATUS_BADGE[ev.status] || {
              label: ev.status,
              cls: "bg-slate-100 text-slate-700 border-slate-200",
            };
            const count = ev.customDomainCount ?? 0;
            const quotaLabel =
              maxDomains !== null ? `${count}/${maxDomains}` : `${count} (Không giới hạn)`;

            return (
              <div
                key={ev.id}
                className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs hover:border-[#0A2969] transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-slate-900 break-words">
                      {ev.name}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${st.cls}`}
                    >
                      {st.label}
                    </span>
                  </div>
                  <div className="text-xs text-slate-600">
                    Tên miền riêng đã gắn:{" "}
                    <strong className="text-slate-900 tabular-nums">{quotaLabel}</strong>
                  </div>
                </div>

                <Link
                  href={`/admin/events/${ev.id}/domains`}
                  className="inline-flex items-center justify-center px-4 py-2 rounded-xl text-xs font-bold text-white shrink-0"
                  style={{ backgroundColor: "#0A2969" }}
                >
                  Cấu hình tên miền →
                </Link>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
