"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";

interface QuickGuideTargetIds {
  latestEventId: string | null;
  latestCheckinEventId: string | null;
}

/**
 * Trang "Hướng dẫn nhanh" (§18.16):
 * Đúng 6 việc theo thứ tự, mỗi việc 1 dòng + 1 nút mở thẳng màn hình đó.
 * Không có mục 7, không link ra tài liệu dài.
 */
export default function AdminQuickGuidePage() {
  const [targets, setTargets] = useState<QuickGuideTargetIds>({
    latestEventId: null,
    latestCheckinEventId: null,
  });

  useEffect(() => {
    let active = true;
    fetch("/api/admin/overview")
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!active || !json?.quickLinks) return;
        setTargets({
          latestEventId: json.quickLinks.latestEventId || null,
          latestCheckinEventId: json.quickLinks.latestCheckinEventId || null,
        });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const eventId = targets.latestEventId;
  const checkinEventId = targets.latestCheckinEventId || targets.latestEventId;

  const steps = [
    {
      num: 1,
      text: "Tạo sự kiện mới",
      buttonLabel: "Mở Wizard",
      href: "/admin/events/new",
    },
    {
      num: 2,
      text: "Xem sự kiện đã mở",
      buttonLabel: "Mở danh sách sự kiện",
      href: "/admin/events",
    },
    {
      num: 3,
      text: "Duyệt đăng ký chờ duyệt",
      buttonLabel: "Mở danh sách chờ duyệt",
      href: eventId ? `/admin/events/${eventId}/approvals` : "/admin/events",
    },
    {
      num: 4,
      text: "Gửi link cho sale",
      buttonLabel: "Mở sự kiện → Sao chép link",
      href: eventId ? `/admin/events/${eventId}/dashboard` : "/admin/events",
    },
    {
      num: 5,
      text: "Ngày sự kiện: quét QR và xem màn chào",
      buttonLabel: "Mở trang lễ tân",
      href: checkinEventId ? `/checkin/${checkinEventId}` : "/admin/events",
    },
    {
      num: 6,
      text: "Sau sự kiện: xem 3 số và xuất Excel",
      buttonLabel: "Mở Dashboard",
      href: eventId ? `/admin/events/${eventId}/dashboard` : "/admin/events",
    },
  ] as const;

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Hướng dẫn nhanh</h1>
        <p className="text-xs text-slate-600 mt-1">
          6 bước thao tác chính để tạo sự kiện, đón khách và xem báo cáo.
        </p>
      </div>

      <ol className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100 shadow-xs">
        {steps.map((item) => (
          <li
            key={item.num}
            className="p-4 sm:px-6 flex flex-wrap items-center justify-between gap-3"
          >
            <div className="flex items-center gap-3 text-sm font-semibold text-slate-900">
              <span
                className="w-7 h-7 rounded-full text-xs font-bold text-white flex items-center justify-center shrink-0"
                style={{ backgroundColor: "#0A2969" }}
              >
                {item.num}
              </span>
              <span>{item.text}</span>
            </div>

            <Link
              href={item.href}
              className="px-4 py-2 rounded-xl text-xs font-bold text-white shadow-xs hover:opacity-95 transition-opacity shrink-0"
              style={{ backgroundColor: "#0A2969" }}
            >
              {item.buttonLabel}
            </Link>
          </li>
        ))}
      </ol>

      <section
        data-testid="guide-reception-troubleshooting"
        className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4"
      >
        <div>
          <h2 className="text-sm font-bold text-slate-900">
            Xử lý nhanh sự cố tại quầy lễ tân (tại sự kiện)
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Hướng dẫn ứng phó 3 tình huống phổ biến để không làm ùn tắc khách ở cổng check-in.
          </p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-1.5">
            <div className="font-bold text-slate-900">1. QR mờ hoặc không quét được</div>
            <p className="text-slate-600 leading-relaxed">
              Chuyển sang tab <span className="font-semibold">Tìm kiếm</span> trên màn hình lễ tân, gõ tên hoặc 4 số cuối điện thoại để xác nhận check-in thủ công ngay lập tức.
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-1.5">
            <div className="font-bold text-slate-900">2. Mất mạng Wi-Fi / 4G đột xuất</div>
            <p className="text-slate-600 leading-relaxed">
              Mở <span className="font-semibold">Danh sách dự phòng đã in / PDF</span> đã tải trước sự kiện để đối chiếu tay và đánh dấu lại lên hệ thống ngay khi có mạng.
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-1.5">
            <div className="font-bold text-slate-900">3. Lỗi máy quét / hết pin thiết bị</div>
            <p className="text-slate-600 leading-relaxed">
              Đăng nhập cùng tài khoản lễ tân trên điện thoại dự phòng và dùng camera web check-in trực tiếp mà không cần cài ứng dụng.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
