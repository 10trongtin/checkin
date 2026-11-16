"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";

/**
 * Trang trung tâm Cài đặt (§10.9, §18.17) — gom Thương hiệu, Tích hợp Email,
 * Nhật ký hoạt động, Hướng dẫn nhanh và cấu hình Tên miền / Nhúng của sự kiện.
 */
export default function AdminSettingsHubPage() {
  const [latestEventId, setLatestEventId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/admin/overview")
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (active && json?.quickLinks?.latestEventId) {
          setLatestEventId(json.quickLinks.latestEventId);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const cards = [
    {
      title: "Thương hiệu",
      desc: "Logo, màu chủ đạo và chữ ký nhận diện mặc định trên landing và thiệp mời.",
      href: "/admin/settings/brand",
      cta: "Cấu hình thương hiệu",
    },
    {
      title: "Tích hợp Email",
      desc: "Địa chỉ gửi thư, nhà cung cấp email của tổ chức và gửi email kiểm tra.",
      href: "/admin/settings/email",
      cta: "Cấu hình Email",
    },
    {
      title: "Nhật ký hoạt động",
      desc: "Theo dõi các thay đổi quan trọng, thao tác duyệt vé và xuất dữ liệu.",
      href: "/admin/audit-logs",
      cta: "Xem nhật ký",
    },
    {
      title: "Hướng dẫn nhanh",
      desc: "6 bước ngắn gọn từ tạo sự kiện tới quét QR và xuất báo cáo Excel.",
      href: "/admin/guide",
      cta: "Mở hướng dẫn",
    },
    {
      title: "Tên miền riêng",
      desc: "Gắn link sự kiện bằng tên miền riêng của sàn hoặc chủ đầu tư.",
      href: latestEventId
        ? `/admin/events/${latestEventId}/domains`
        : "/admin/events",
      cta: latestEventId ? "Mở cấu hình tên miền" : "Chọn sự kiện",
    },
    {
      title: "Nhúng vào website",
      desc: "Lấy mã nhúng form đăng ký sự kiện an toàn vào trang web bên ngoài.",
      href: latestEventId
        ? `/admin/events/${latestEventId}/embed`
        : "/admin/events",
      cta: latestEventId ? "Mở mã nhúng" : "Chọn sự kiện",
    },
  ];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Cài đặt hệ thống</h1>
        <p className="text-xs text-slate-600 mt-1">
          Thương hiệu mặc định, tích hợp email, nhật ký hoạt động và hướng dẫn nhanh.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {cards.map((c) => (
          <Link
            key={c.title}
            href={c.href}
            className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs hover:border-blue-900 transition-colors flex flex-col justify-between gap-4"
          >
            <div>
              <h2 className="text-sm font-bold text-slate-900">{c.title}</h2>
              <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                {c.desc}
              </p>
            </div>
            <span className="text-xs font-bold text-blue-900">{c.cta} →</span>
          </Link>
        ))}
      </div>
    </div>
  );
}
