"use client";

import React, { useState } from "react";
import Link from "next/link";

interface SurfaceItem {
  id: string;
  role: string;
  title: string;
  summary: string;
  highlights: string[];
  imageSrc: string;
  imageAlt: string;
}

const SURFACES: SurfaceItem[] = [
  {
    id: "organizer",
    role: "Ban tổ chức",
    title: "Thiết lập sự kiện 5 bước, kiểm soát hạn mức và duyệt khách",
    summary:
      "Cấu hình chế độ đăng ký (mở tự do, cần duyệt hoặc theo danh sách mời), khung giờ, người đi cùng và nhóm phân phối trên một quy trình thống nhất.",
    highlights: [
      "Chọn mẫu cấu hình nhanh hoặc tùy chỉnh chi tiết từng mục",
      "Chạy thử một lượt trước giờ mở cổng để rà lỗi biểu mẫu và email",
      "Theo dõi số lượng đăng ký, tỉ lệ đã đến và xuất báo cáo Excel 2 trang",
    ],
    imageSrc: "/images/screenshots/admin-wizard.png",
    imageAlt: "Giao diện trình cấu hình sự kiện 5 bước dành cho ban tổ chức",
  },
  {
    id: "attendee",
    role: "Khách tham dự",
    title: "Đăng ký nhanh trên điện thoại và nhận thiệp mời QR riêng",
    summary:
      "Biểu mẫu tối ưu cho thao tác một chạm, tự động phát hành vé QR bảo mật và thiệp mời hình ảnh gửi qua email xác nhận.",
    highlights: [
      "Hỗ trợ trang đăng ký riêng hoặc nhúng trực tiếp vào website có sẵn",
      "Tải ảnh thiệp mời PNG hoặc mở vé điện tử mọi lúc qua đường dẫn riêng",
      "Tự động gửi email nhắc lịch trước giờ diễn ra sự kiện",
    ],
    imageSrc: "/images/screenshots/ticket-qr.png",
    imageAlt: "Giao diện thiệp mời điện tử và mã QR check-in của khách tham dự",
  },
  {
    id: "reception",
    role: "Lễ tân tại cổng",
    title: "Quét QR bằng camera trình duyệt, phản hồi tức thì",
    summary:
      "Không cần cài ứng dụng riêng. Lễ tân mở trình duyệt trên điện thoại hoặc máy tính bảng để soát vé, tra cứu nhanh và ghi nhận khách vãng lai.",
    highlights: [
      "Cảnh báo rõ ràng khi vé hợp lệ, đã sử dụng hoặc chưa đến khung giờ",
      "Hỗ trợ tra cứu theo họ tên, số điện thoại hoặc mã vé khi khách quên mã",
      "Ghi nhận lịch sử check-in theo thời gian thực cho từng cổng đón tiếp",
    ],
    imageSrc: "/images/screenshots/reception-checkin.png",
    imageAlt: "Giao diện quét mã QR tại quầy lễ tân",
  },
  {
    id: "lcd",
    role: "Màn hình chào LCD",
    title: "Hiển thị lời chào trang trọng ngay khoảnh khắc khách qua cổng",
    summary:
      "Kết nối trực tiếp với thao tác quét vé tại lễ tân để hiển thị tên khách mời, ảnh đại diện và thông tin nhóm khách trên màn hình lớn tại sảnh.",
    highlights: [
      "Cập nhật tức thì qua kết nối thời gian thực và cơ chế dự phòng ổn định",
      "Tùy chỉnh câu chào, màu sắc và logo theo nhận diện từng sự kiện",
      "Chạy độc lập qua đường dẫn bảo mật mà không cần đăng nhập tài khoản quản trị",
    ],
    imageSrc: "/images/screenshots/welcome-screen.png",
    imageAlt: "Giao diện màn hình chào LCD hiển thị thông tin khách mời tại sự kiện",
  },
];

const WORKFLOW_STAGES = [
  {
    step: "1",
    title: "Khởi tạo sự kiện",
    detail:
      "Thiết lập thời gian, địa điểm, loại khách, khung giờ và mẫu thiệp mời trong trình cấu hình 5 bước.",
  },
  {
    step: "2",
    title: "Mở cổng đăng ký",
    detail:
      "Chia sẻ đường dẫn công khai, tên miền riêng hoặc nhúng biểu mẫu lên website đối tác.",
  },
  {
    step: "3",
    title: "Phát hành vé & nhắc lịch",
    detail:
      "Hệ thống gửi email kèm thiệp mời PNG và mã QR xác thực điện tử cho từng khách hợp lệ.",
  },
  {
    step: "4",
    title: "Đón khách & tổng kết",
    detail:
      "Lễ tân quét QR tại cổng, màn hình LCD chào khách trực tiếp và ban tổ chức xuất báo cáo.",
  },
];

const CAPABILITIES = [
  {
    title: "Đa chế độ đăng ký & kiểm soát sức chứa",
    body: "Hỗ trợ đăng ký mở tự do, duyệt thủ công theo từng hồ sơ hoặc giới hạn theo danh sách mời; tự động khóa khi chạm hạn mức sự kiện hoặc từng khung giờ.",
  },
  {
    title: "Thiệp mời hình ảnh & mã QR chống giả mạo",
    body: "Mỗi vé được ký xác thực riêng ở phía máy chủ, tạo ảnh thiệp mời đồng nhất trên mọi thiết bị thay vì phụ thuộc trình duyệt người dùng.",
  },
  {
    title: "Tên miền riêng & nhúng biểu mẫu an toàn",
    body: "Cho phép gắn tên miền sự kiện riêng và nhúng form vào website bên thứ ba theo danh sách tên miền được phép, không rò rỉ dữ liệu cá nhân ra trang ngoài.",
  },
  {
    title: "Hàng đợi email & đồng bộ dữ liệu ngoài",
    body: "Xử lý gửi email xác nhận, nhắc lịch qua hàng đợi có thử lại tự động, kèm mẫu đẩy dữ liệu sang Google Sheets hoặc webhook đối tác.",
  },
];

export function SystemLanding({ billingEnabled }: { billingEnabled: boolean }) {
  const [activeSurfaceId, setActiveSurfaceId] = useState<string>(SURFACES[0].id);
  const activeSurface =
    SURFACES.find((item) => item.id === activeSurfaceId) || SURFACES[0];

  return (
    <div
      className="min-h-screen bg-white text-slate-900 selection:bg-[#00D2D3]/25 selection:text-[#0A2969]"
      style={{ fontFamily: "'Be Vietnam Pro', system-ui, -apple-system, sans-serif" }}
    >
      {/* Top Navigation */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link
            href="/"
            className="flex items-center gap-3 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0A2969]"
          >
            <span
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-sm font-extrabold text-white"
              style={{ backgroundColor: "#0A2969" }}
              aria-hidden="true"
            >
              CK
            </span>
            <span className="text-sm font-bold tracking-tight text-slate-900 sm:text-base">
              Check-in sự kiện
            </span>
          </Link>

          <nav
            aria-label="Điều hướng chính"
            className="hidden items-center gap-7 text-sm font-medium text-slate-600 md:flex"
          >
            <a href="#quy-trinh" className="transition-colors hover:text-[#0A2969]">
              Quy trình
            </a>
            <a href="#be-mat" className="transition-colors hover:text-[#0A2969]">
              Giao diện hệ thống
            </a>
            <a href="#nang-luc" className="transition-colors hover:text-[#0A2969]">
              Tính năng cốt lõi
            </a>
          </nav>

          <div className="flex items-center gap-2.5">
            {billingEnabled && (
              <Link
                href="/pricing"
                className="hidden rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0A2969] sm:inline-flex"
              >
                Bảng giá
              </Link>
            )}
            <Link
              href="/login"
              className="inline-flex items-center justify-center rounded-xl px-4 py-2 text-xs font-bold text-white transition-opacity hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0A2969] focus-visible:ring-offset-2 sm:text-sm"
              style={{ backgroundColor: "#0A2969" }}
            >
              Đăng nhập quản trị
            </Link>
          </div>
        </div>
      </header>

      <main>
        {/* Hero */}
        <section className="border-b border-slate-200/80 bg-slate-50/70">
          <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-14 sm:px-6 lg:grid-cols-12 lg:py-20">
            <div className="space-y-6 lg:col-span-6">
              <h1 className="max-w-xl text-3xl font-extrabold leading-[1.15] tracking-tight text-slate-950 sm:text-4xl lg:text-[42px]">
                Hệ thống quản lý đăng ký và check-in sự kiện
              </h1>
              <p className="max-w-xl text-base leading-relaxed text-slate-600">
                Vận hành trọn vẹn từ lúc mở trang đăng ký, duyệt danh sách khách mời, phát hành
                thiệp QR qua email đến lúc quét vé tại cổng lễ tân và hiển thị màn hình chào LCD.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link
                  href="/login"
                  className="inline-flex items-center justify-center rounded-xl px-5 py-3 text-sm font-bold text-white shadow-sm transition-opacity hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0A2969] focus-visible:ring-offset-2"
                  style={{ backgroundColor: "#0A2969" }}
                >
                  Vào trang quản trị
                </Link>
                {billingEnabled ? (
                  <Link
                    href="/trial"
                    className="inline-flex items-center justify-center rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0A2969]"
                  >
                    Dùng thử miễn phí
                  </Link>
                ) : (
                  <a
                    href="#be-mat"
                    className="inline-flex items-center justify-center rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0A2969]"
                  >
                    Xem giao diện thực tế
                  </a>
                )}
              </div>

              <dl className="grid max-w-lg grid-cols-3 gap-6 border-t border-slate-200 pt-6">
                <div>
                  <dt className="text-xs font-medium text-slate-500">Soát vé tại cổng</dt>
                  <dd className="mt-1 text-lg font-extrabold text-[#0A2969]">Trình duyệt web</dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-slate-500">Thiệp mời điện tử</dt>
                  <dd className="mt-1 text-lg font-extrabold text-[#0A2969]">QR &amp; ảnh PNG</dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-slate-500">Màn hình sảnh</dt>
                  <dd className="mt-1 text-lg font-extrabold text-[#0A2969]">Chào trực tiếp</dd>
                </div>
              </dl>
            </div>

            <div className="lg:col-span-6">
              <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-lg">
                <div
                  className="flex items-center justify-between px-4 py-2.5 text-xs font-medium text-white"
                  style={{ backgroundColor: "#0A2969" }}
                >
                  <span>Màn hình chào sự kiện khi khách quét vé</span>
                  <span
                    className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold text-slate-950"
                    style={{ backgroundColor: "#00D2D3" }}
                  >
                    Trực tiếp
                  </span>
                </div>
                <img
                  src="/images/screenshots/welcome-screen.png"
                  alt="Màn hình chào sự kiện hiển thị tên và thông tin khách mời khi quét mã QR"
                  className="block h-auto w-full"
                />
              </div>
            </div>
          </div>
        </section>

        {/* 4-Step Event Lifecycle */}
        <section id="quy-trinh" className="border-b border-slate-200/80 py-16 sm:py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="max-w-2xl space-y-2">
              <h2 className="text-2xl font-extrabold tracking-tight text-slate-950 sm:text-3xl">
                Quy trình vận hành khép kín cho một sự kiện
              </h2>
              <p className="text-sm leading-relaxed text-slate-600 sm:text-base">
                Mọi vai trò từ ban tổ chức, khách tham dự đến lễ tân đều làm việc trên cùng một
                nguồn dữ liệu đồng bộ.
              </p>
            </div>

            <ol className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {WORKFLOW_STAGES.map((stage) => (
                <li
                  key={stage.step}
                  className="relative flex flex-col gap-3 border-t-2 border-[#0A2969] pt-5"
                >
                  <span
                    className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-xs font-extrabold text-white"
                    style={{ backgroundColor: "#0A2969" }}
                  >
                    {stage.step}
                  </span>
                  <h3 className="text-base font-bold text-slate-900">{stage.title}</h3>
                  <p className="text-sm leading-relaxed text-slate-600">{stage.detail}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Interactive Role & Surface Preview */}
        <section id="be-mat" className="border-b border-slate-200/80 bg-slate-50/60 py-16 sm:py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
              <div className="max-w-2xl space-y-2">
                <h2 className="text-2xl font-extrabold tracking-tight text-slate-950 sm:text-3xl">
                  Bốn bề mặt chuyên biệt theo từng vai trò
                </h2>
                <p className="text-sm leading-relaxed text-slate-600 sm:text-base">
                  Chọn từng vai trò để xem giao diện thực tế trong hệ thống.
                </p>
              </div>

              <div
                role="tablist"
                aria-label="Chọn bề mặt hệ thống"
                className="flex flex-wrap gap-2"
              >
                {SURFACES.map((surface) => {
                  const selected = surface.id === activeSurface.id;
                  return (
                    <button
                      key={surface.id}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      onClick={() => setActiveSurfaceId(surface.id)}
                      className={`cursor-pointer rounded-xl px-4 py-2 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0A2969] sm:text-sm ${
                        selected
                          ? "text-white shadow-xs"
                          : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
                      }`}
                      style={selected ? { backgroundColor: "#0A2969" } : undefined}
                    >
                      {surface.role}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mt-10 grid items-center gap-8 rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 lg:grid-cols-12">
              <div className="space-y-5 lg:col-span-5">
                <h3 className="text-xl font-extrabold leading-snug text-slate-950">
                  {activeSurface.title}
                </h3>
                <p className="text-sm leading-relaxed text-slate-600">{activeSurface.summary}</p>
                <ul className="space-y-2.5 border-t border-slate-200 pt-4 text-sm text-slate-700">
                  {activeSurface.highlights.map((item) => (
                    <li key={item} className="flex items-start gap-2.5">
                      <span
                        className="mt-1.5 h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: "#00D2D3" }}
                        aria-hidden="true"
                      />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="lg:col-span-7">
                <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
                  <img
                    src={activeSurface.imageSrc}
                    alt={activeSurface.imageAlt}
                    className="block h-auto w-full object-cover"
                  />
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Core Capabilities */}
        <section id="nang-luc" className="py-16 sm:py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="max-w-2xl space-y-2">
              <h2 className="text-2xl font-extrabold tracking-tight text-slate-950 sm:text-3xl">
                Thiết kế cho độ tin cậy trong ngày diễn ra sự kiện
              </h2>
              <p className="text-sm leading-relaxed text-slate-600 sm:text-base">
                Tách biệt rõ luồng khách mời, lễ tân, ban tổ chức và điều phối đa đơn vị.
              </p>
            </div>

            <div className="mt-10 grid gap-x-10 gap-y-8 md:grid-cols-2">
              {CAPABILITIES.map((cap) => (
                <div key={cap.title} className="border-l-2 border-[#00D2D3] pl-5">
                  <h3 className="text-base font-bold text-slate-900">{cap.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{cap.body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* CTA Banner */}
        <section className="px-4 pb-16 sm:px-6 sm:pb-20">
          <div
            className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 rounded-2xl px-6 py-10 text-white sm:px-10 md:flex-row md:items-center"
            style={{ backgroundColor: "#0A2969" }}
          >
            <div className="max-w-xl space-y-2">
              <h2 className="text-xl font-extrabold sm:text-2xl">
                Sẵn sàng cho sự kiện tiếp theo của bạn
              </h2>
              <p className="text-sm leading-relaxed text-slate-200">
                Đăng nhập vào cổng quản trị để tạo sự kiện mới, phát hành thiệp QR và mở màn hình
                đón khách ngay hôm nay.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Link
                href="/login"
                className="inline-flex items-center justify-center rounded-xl px-5 py-3 text-sm font-bold text-slate-950 transition-opacity hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                style={{ backgroundColor: "#00D2D3" }}
              >
                Đăng nhập hệ thống
              </Link>
              {billingEnabled && (
                <Link
                  href="/pricing"
                  className="inline-flex items-center justify-center rounded-xl border border-white/30 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                >
                  Xem bảng giá
                </Link>
              )}
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-6 text-xs text-slate-500 sm:px-6">
          <span>© 2026 Hệ thống quản lý đăng ký và check-in sự kiện</span>
          <div className="flex items-center gap-5">
            <Link href="/login" className="hover:text-slate-900">
              Đăng nhập
            </Link>
            <Link href="/terms" className="hover:text-slate-900">
              Điều khoản sử dụng
            </Link>
            <Link href="/privacy" className="hover:text-slate-900">
              Chính sách quyền riêng tư
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
