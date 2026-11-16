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
    </div>
  );
}
