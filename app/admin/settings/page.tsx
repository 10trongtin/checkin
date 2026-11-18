"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";

/**
 * Trang trung tâm Cài đặt (§10.9, §18.17) — tách rõ cài đặt chung của tổ chức
 * (Thương hiệu, Tích hợp Email, Nhật ký, Hướng dẫn) và cấu hình gắn với từng sự kiện.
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

  const orgCards = [
    {
      title: "Thương hiệu",
      desc: "Logo, màu chủ đạo và chữ ký nhận diện mặc định trên landing và thiệp mời của tổ chức.",
      href: "/admin/settings/brand",
      cta: "Cấu hình thương hiệu",
    },
    {
      title: "Tích hợp Email",
      desc: "Địa chỉ gửi thư, máy chủ email dùng chung cho mọi sự kiện của tổ chức (mặc định dùng hệ thống; tùy chọn cấu hình riêng) và mẫu thư.",
      href: "/admin/settings/email",
      cta: "Cấu hình Email",
    },
    {
      title: "Nhật ký hoạt động",
      desc: "Theo dõi các thay đổi quan trọng, thao tác duyệt vé và xuất dữ liệu của tổ chức.",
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
      title: "Dữ liệu của tôi & Khôi phục",
      desc: "Xem bản sao lưu gần nhất, khôi phục mục trong thùng rác và gửi yêu cầu khôi phục dữ liệu.",
      href: "/admin/settings/data",
      cta: "Mở Dữ liệu của tôi",
    },
  ];

  const eventCards = [
    {
      title: "Tên miền riêng",
      desc: "Gắn tên miền riêng cho trang đăng ký và địa chỉ gửi email theo từng sự kiện cụ thể.",
      href: latestEventId
        ? `/admin/events/${latestEventId}/domains`
        : "/admin/events",
      cta: latestEventId ? "Mở cấu hình tên miền" : "Chọn sự kiện",
    },
    {
      title: "Nhúng vào website",
      desc: "Lấy mã nhúng form đăng ký của từng sự kiện an toàn vào trang web bên ngoài.",
      href: latestEventId
        ? `/admin/events/${latestEventId}/embed`
        : "/admin/events",
      cta: latestEventId ? "Mở mã nhúng" : "Chọn sự kiện",
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Cài đặt tổ chức &amp; Sự kiện</h1>
        <p className="text-xs text-slate-600 mt-1">
          Phân rõ cấu hình áp dụng chung cho mọi sự kiện của tổ chức và cấu hình riêng của từng sự kiện.
        </p>
      </div>

      <section className="space-y-3">
        <div>
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Cài đặt chung cho cả tổ chức
          </h2>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Áp dụng mặc định cho tất cả sự kiện thuộc tổ chức của bạn.
          </p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {orgCards.map((c) => (
            <Link
              key={c.title}
              href={c.href}
              className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs hover:border-blue-900 transition-colors flex flex-col justify-between gap-4"
            >
              <div>
                <h3 className="text-sm font-bold text-slate-900">{c.title}</h3>
                <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                  {c.desc}
                </p>
              </div>
              <span className="text-xs font-bold text-blue-900">{c.cta} →</span>
            </Link>
          ))}
          <Link
            href="/admin/billing"
            className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs hover:border-blue-900 transition-colors flex flex-col justify-between gap-4"
          >
            <div>
              <h3 className="text-sm font-bold text-slate-900">Gói &amp; Nâng cấp</h3>
              <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                Xem gói dịch vụ hiện tại, hạn mức đang dùng, lịch sử đơn hàng và tải biên nhận PDF.
              </p>
            </div>
            <span className="text-xs font-bold text-blue-900">Quản lý gói →</span>
          </Link>
        </div>
      </section>

      <section className="space-y-3">
        <div>
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Cấu hình gắn với từng sự kiện
          </h2>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Thiết lập riêng theo từng sự kiện (mở nhanh sự kiện gần nhất hoặc chọn sự kiện cần cấu hình).
          </p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {eventCards.map((c) => (
            <Link
              key={c.title}
              href={c.href}
              className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs hover:border-blue-900 transition-colors flex flex-col justify-between gap-4"
            >
              <div>
                <h3 className="text-sm font-bold text-slate-900">{c.title}</h3>
                <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                  {c.desc}
                </p>
              </div>
              <span className="text-xs font-bold text-blue-900">{c.cta} →</span>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
