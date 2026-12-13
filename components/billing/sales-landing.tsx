"use client";

import React, { useState } from "react";
import Link from "next/link";
import type { PublicPricingResponse } from "@/lib/billing/pricing";

function formatVnd(amount: number): string {
  return `${new Intl.NumberFormat("vi-VN").format(amount)}đ`;
}

function formatCap(value: number): string {
  if (!Number.isFinite(value)) return "Theo nhu cầu";
  return new Intl.NumberFormat("vi-VN").format(value);
}

const PRODUCT_BENEFITS = [
  {
    title: "Tạo sự kiện trong 15 phút",
    desc: "Chọn mẫu sự kiện có sẵn, thiết lập Sàn phân phối và khung giờ tham dự ngay trên trình duyệt.",
  },
  {
    title: "Vé QR & thiệp mời PNG tự động",
    desc: "Mỗi khách đăng ký hợp lệ nhận vé QR riêng và thiệp mời hình ảnh đính kèm qua email.",
  },
  {
    title: "Quét QR lễ tân không cần cài app",
    desc: "Mở camera trên điện thoại hoặc máy tính bảng để soát vé; màn hình báo xanh hoặc đỏ tức thì.",
  },
  {
    title: "Màn chào sự kiện trực tiếp",
    desc: "Hiển thị trang trọng họ tên, ảnh đại diện và Sàn phân phối ngay khoảnh khắc khách qua cổng.",
  },
  {
    title: "Báo cáo theo Sàn & tỉ lệ đến",
    desc: "Tổng hợp số khách đăng ký, số đã đến theo từng Sàn và xuất bảng tính Excel 2 trang.",
  },
] as const;

const TARGET_AUDIENCES = [
  {
    group: "Chủ đầu tư & Sàn bất động sản",
    detail: "Kiểm soát danh sách khách theo từng Sàn, chọn khung giờ tham quan nhà mẫu và đón tiếp tại sự kiện mở bán.",
  },
  {
    group: "Doanh nghiệp tổ chức sự kiện nội bộ",
    detail: "Tổ chức hội nghị khách hàng, tổng kết năm, đào tạo với mã vé riêng và điểm danh nhanh tại cổng.",
  },
  {
    group: "Đơn vị tổ chức sự kiện",
    detail: "Chủ động mở trang đăng ký, phát hành thiệp mời mang dấu ấn riêng và bàn giao báo cáo sau chương trình.",
  },
] as const;

const REAL_SCREENSHOTS = [
  {
    src: "/images/screenshots/landing-form.png",
    caption: "Trang giới thiệu và biểu mẫu đăng ký tối ưu trên điện thoại",
    alt: "Giao diện trang đăng ký sự kiện thực tế trên điện thoại",
  },
  {
    src: "/images/screenshots/admin-wizard.png",
    caption: "Trình tạo sự kiện 5 bước dành cho ban tổ chức",
    alt: "Giao diện tạo sự kiện 5 bước thực tế",
  },
  {
    src: "/images/screenshots/ticket-qr.png",
    caption: "Thiệp mời điện tử kèm mã QR và nút tải ảnh trực tiếp",
    alt: "Giao diện thiệp mời điện tử kèm mã QR thực tế",
  },
  {
    src: "/images/screenshots/reception-checkin.png",
    caption: "Màn hình quầy lễ tân xác nhận check-in trong tích tắc",
    alt: "Giao diện quét QR lễ tân báo thành công",
  },
  {
    src: "/images/screenshots/welcome-screen.png",
    caption: "Màn chào sự kiện hiển thị tên và ảnh khách mời tại sảnh",
    alt: "Giao diện màn chào sự kiện thực tế",
  },
] as const;

/**
 * Public Sales & Pricing Landing Page (§5.2, §5.4, Appendix D.1).
 * Reads all prices, limits, trialDays, eventTier, and enterprise contacts from B2-01 payload.
 */
export function SalesLanding({
  pricing,
  hasDemoVideo,
}: {
  pricing: PublicPricingResponse;
  hasDemoVideo: boolean;
}) {
  const [cycle, setCycle] = useState<"MONTHLY" | "YEARLY">("MONTHLY");

  const basicPlan = pricing.plans[0] || null;
  const proPlan = pricing.plans[1] || null;
  const enterpriseContactText =
    pricing.enterprise.contactEmail || pricing.enterprise.contactPhone
      ? [pricing.enterprise.contactEmail, pricing.enterprise.contactPhone]
          .filter(Boolean)
          .join(" • ")
      : "Liên hệ đội ngũ tư vấn để nhận báo giá theo hợp đồng";

  const faqs = [
    {
      q: "Dùng thử có cần thẻ ngân hàng không?",
      a: `Không. Bạn dùng thử đầy đủ tính năng trong ${pricing.trialDays} ngày chỉ bằng email công việc và không cần nhập thẻ.`,
    },
    {
      q: "Hết thời gian dùng thử thì dữ liệu có bị xoá không?",
      a: "Không bao giờ xoá. Tài khoản tự chuyển về bậc Miễn phí để bạn tiếp tục xem, xuất Excel và vận hành 1 sự kiện giới hạn khách.",
    },
    {
      q: "Hệ thống có tự động trừ tiền khi hết hạn không?",
      a: "Không. Chúng tôi không lưu thẻ và không gia hạn tự động; khi cần tiếp tục hoặc nâng cấp, bạn chủ động tạo đơn mới.",
    },
    {
      q: "Tôi chỉ tổ chức một sự kiện nhỏ thì mua gói nào?",
      a: pricing.eventTier
        ? `Bạn có thể chọn ${pricing.eventTier.displayName} (${formatVnd(
            pricing.eventTier.priceVnd
          )}, tối đa ${pricing.eventTier.guestCap} khách) có hiệu lực tới hết ngày diễn ra sự kiện.`
        : "Bạn có thể bắt đầu ngay với bậc dùng thử hoặc nâng lên gói Cơ bản khi tổ chức sự kiện nhiều khách hơn.",
    },
    {
      q: "Thanh toán bằng cách nào và mất bao lâu để kích hoạt?",
      a: "Quét mã VietQR chuyển khoản trực tiếp từ hơn 50 ứng dụng ngân hàng tại Việt Nam. Gói dịch vụ kích hoạt ngay khi giao dịch hoàn tất.",
    },
    {
      q: "Tôi cần xuất hoá đơn giá trị gia tăng (VAT) thì làm sao?",
      a: "Mọi mức giá niêm yết là giá cuối cùng. Sau khi thanh toán thành công, bạn liên hệ bộ phận hỗ trợ kèm mã đơn hiển thị để nhận hoá đơn.",
    },
    {
      q: "Cần hỗ trợ kỹ thuật trong ngày sự kiện thì liên hệ qua đâu?",
      a: pricing.enterprise.contactEmail
        ? `Quý đơn vị liên hệ trực tiếp qua email ${pricing.enterprise.contactEmail}${
            pricing.enterprise.contactPhone ? ` hoặc SĐT ${pricing.enterprise.contactPhone}` : ""
          } cùng hướng dẫn xử lý nhanh tích hợp sẵn trong trang quản trị.`
        : "Ban tổ chức sử dụng hướng dẫn xử lý sự cố 1 trang tích hợp sẵn trong trang quản trị và kênh email hỗ trợ.",
    },
  ];

  return (
    <div
      className="min-h-screen bg-white text-slate-900"
      style={{ fontFamily: "'Be Vietnam Pro', system-ui, -apple-system, sans-serif" }}
    >
      {/* Navigation */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <Link href="/pricing" className="flex items-center gap-2.5 shrink-0">
            <img
              src="/images/picity-logo.png"
              alt="Check-in sự kiện"
              className="w-8 h-8 rounded-lg object-contain"
            />
            <span className="font-extrabold tracking-tight text-base" style={{ color: "#0A2969" }}>
              Check-in sự kiện
            </span>
          </Link>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <a href="#loi-ich" className="hover:text-slate-950 transition-colors">
              Sản phẩm
            </a>
            <a href="#giao-dien" className="hover:text-slate-950 transition-colors">
              Giao diện thật
            </a>
            <a href="#bang-gia" className="hover:text-slate-950 transition-colors">
              Bảng giá
            </a>
            <a href="#hoi-dap" className="hover:text-slate-950 transition-colors">
              Câu hỏi thường gặp
            </a>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <Link
              href="/login"
              className="px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-100 transition-colors"
            >
              Đăng nhập
            </Link>
            <Link
              href="/trial"
              className="px-4 py-2 rounded-xl text-xs sm:text-sm font-bold text-white shadow-xs hover:opacity-95 transition-opacity"
              style={{ backgroundColor: "#0A2969" }}
            >
              Dùng thử {pricing.trialDays} ngày
            </Link>
          </div>
        </div>
      </header>

      <main>
        {/* Block 1: Hero */}
        <section className="bg-slate-50 border-b border-slate-200">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-12 sm:py-16 grid lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-7 space-y-6">
              <h1
                className="text-3xl sm:text-5xl font-extrabold tracking-tight leading-[1.15]"
                style={{ color: "#0A2969" }}
              >
                Check-in sự kiện chuyên nghiệp — Không giấy tờ, không xếp hàng
              </h1>
              <p className="text-base sm:text-lg text-slate-600 leading-relaxed max-w-2xl">
                Khách đăng ký trực tuyến, nhận thiệp mời QR riêng qua email và quét vé tại cổng; tên
                cùng ảnh đại diện hiển thị ngay trên màn chào sự kiện.
              </p>

              <div className="flex flex-col sm:flex-row sm:items-center gap-3 pt-1">
                <Link
                  href="/trial"
                  className="inline-flex items-center justify-center px-6 py-3.5 rounded-xl text-sm sm:text-base font-bold text-white shadow-sm hover:opacity-95 transition-opacity"
                  style={{ backgroundColor: "#0A2969" }}
                >
                  Dùng thử miễn phí {pricing.trialDays} ngày
                </Link>
                <a
                  href="#bang-gia"
                  className="inline-flex items-center justify-center px-6 py-3.5 rounded-xl text-sm sm:text-base font-semibold border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 transition-colors"
                >
                  Xem bảng giá
                </a>
              </div>

              <p className="text-xs sm:text-sm font-medium text-slate-600">
                Dùng thử {pricing.trialDays} ngày — không cần thẻ. Không phí khởi tạo. Không tự động
                trừ tiền.
              </p>
            </div>

            <div className="lg:col-span-5">
              <div className="rounded-2xl overflow-hidden border border-slate-200 bg-slate-950 shadow-lg">
                <img
                  src="/images/screenshots/welcome-screen.png"
                  alt="Màn chào Check-in sự kiện khi khách quét vé QR"
                  className="w-full h-auto block"
                />
                <div className="px-4 py-2.5 bg-white border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
                  <span>Màn chào sự kiện thực tế</span>
                  <span className="font-semibold" style={{ color: "#0A2969" }}>
                    Hiển thị ngay khi quét QR
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Block 2: Lợi ích (5 thẻ) */}
        <section id="loi-ich" className="max-w-6xl mx-auto px-4 sm:px-6 py-14 sm:py-16">
          <div className="max-w-2xl mb-10 space-y-2">
            <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
              Vận hành gọn nhẹ từ lúc mời khách tới khi tổng kết
            </h2>
            <p className="text-sm sm:text-base text-slate-600">
              Tập trung vào đúng quy trình check-in sự kiện, loại bỏ thao tác đối chiếu danh sách giấy.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {PRODUCT_BENEFITS.map((item) => (
              <div
                key={item.title}
                className="rounded-2xl border border-slate-200 bg-white p-6 space-y-2"
              >
                <div
                  className="w-2.5 h-2.5 rounded-full"
                  style={{ backgroundColor: "#00D2D3" }}
                />
                <h3 className="text-base font-bold text-slate-900">{item.title}</h3>
                <p className="text-sm text-slate-600 leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Block 3: Đối tượng khách hàng (3 nhóm) */}
        <section className="bg-slate-50 border-y border-slate-200">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-14 sm:py-16">
            <div className="max-w-2xl mb-8 space-y-2">
              <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
                Thiết kế cho từng mô hình tổ chức sự kiện
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {TARGET_AUDIENCES.map((aud) => (
                <div
                  key={aud.group}
                  className="rounded-2xl bg-white border border-slate-200 p-6 space-y-2"
                >
                  <h3 className="text-base font-bold" style={{ color: "#0A2969" }}>
                    {aud.group}
                  </h3>
                  <p className="text-sm text-slate-600 leading-relaxed">{aud.detail}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Block 4: Giao diện thật */}
        <section id="giao-dien" className="max-w-6xl mx-auto px-4 sm:px-6 py-14 sm:py-16">
          <div className="max-w-2xl mb-10 space-y-2">
            <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
              Giao diện thật từ hệ thống đang chạy
            </h2>
            <p className="text-sm sm:text-base text-slate-600">
              Hình chụp trực tiếp các màn hình chính của người đăng ký, ban tổ chức và quầy lễ tân.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {REAL_SCREENSHOTS.map((shot) => (
              <figure
                key={shot.src}
                className="rounded-2xl overflow-hidden border border-slate-200 bg-slate-50 flex flex-col"
              >
                <div className="aspect-[16/10] bg-slate-900 flex items-center justify-center overflow-hidden">
                  <img
                    src={shot.src}
                    alt={shot.alt}
                    className="w-full h-full object-cover object-top"
                    loading="lazy"
                  />
                </div>
                <figcaption className="p-4 text-xs sm:text-sm font-medium text-slate-700 bg-white border-t border-slate-200">
                  {shot.caption}
                </figcaption>
              </figure>
            ))}
          </div>
        </section>

        {/* Block 5: Video demo */}
        <section className="bg-slate-50 border-y border-slate-200">
          <div className="max-w-4xl mx-auto px-4 sm:px-6 py-14 sm:py-16 space-y-5">
            <div className="text-center space-y-2">
              <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
                Xem trọn quy trình trong một lượt
              </h2>
              <p className="text-sm sm:text-base text-slate-600">
                Tạo sự kiện → Mở đăng ký → Khách nhận vé QR → Quét tại lễ tân → Màn chào sự kiện.
              </p>
            </div>

            {hasDemoVideo ? (
              <div className="rounded-2xl overflow-hidden border border-slate-200 bg-slate-950 shadow-md">
                <video
                  controls
                  playsInline
                  muted
                  preload="metadata"
                  poster="/images/screenshots/welcome-screen.png"
                  className="w-full aspect-video block"
                >
                  <source src="/videos/demo.mp4" type="video/mp4" />
                </video>
              </div>
            ) : (
              <div className="rounded-2xl overflow-hidden border border-slate-200 bg-white shadow-sm">
                <div className="relative aspect-video bg-slate-950 overflow-hidden">
                  <img
                    src="/images/screenshots/welcome-screen.png"
                    alt="Khung xem trước video quy trình Check-in sự kiện"
                    className="w-full h-full object-cover opacity-90"
                  />
                  <div className="absolute inset-0 bg-slate-950/35 flex items-center justify-center p-4">
                    <div className="bg-white/95 rounded-2xl px-5 py-3 text-center max-w-md shadow-md">
                      <div className="text-xs font-bold" style={{ color: "#0A2969" }}>
                        Video hướng dẫn trực quan (≤ 2 phút)
                      </div>
                      <div className="text-xs text-slate-600 mt-1">
                        Khung phát video đã sẵn sàng; bản quay thực tế sẽ hiển thị ngay khi phát hành.
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Block 6: Bảng giá */}
        <section id="bang-gia" className="max-w-6xl mx-auto px-4 sm:px-6 py-14 sm:py-16 space-y-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="space-y-2">
              <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
                Bảng giá minh bạch theo quy mô sự kiện
              </h2>
              <p className="text-sm sm:text-base text-slate-600">
                Không phí khởi tạo. Không tự động trừ tiền.
              </p>
            </div>

            <div
              role="group"
              aria-label="Chọn chu kỳ thanh toán"
              className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1 self-start"
            >
              <button
                type="button"
                onClick={() => setCycle("MONTHLY")}
                className={`px-4 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  cycle === "MONTHLY" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"
                }`}
              >
                Theo tháng
              </button>
              <button
                type="button"
                onClick={() => setCycle("YEARLY")}
                className={`px-4 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  cycle === "YEARLY" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"
                }`}
              >
                Theo năm (10 tháng)
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5 items-stretch">
            {/* Trial */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 flex flex-col justify-between gap-6">
              <div className="space-y-4">
                <div>
                  <h3 className="text-base font-bold text-slate-900">{pricing.trial.name}</h3>
                  <div className="mt-2 flex items-baseline gap-1">
                    <span className="text-2xl font-extrabold text-slate-900">
                      {formatVnd(0)}
                    </span>
                    <span className="text-xs text-slate-500">/ {pricing.trialDays} ngày</span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1">Trải nghiệm đủ tính năng, không cần thẻ</p>
                </div>

                <ul className="space-y-2 text-xs text-slate-700">
                  <li>{pricing.trial.maxOpenEvents} sự kiện đang mở</li>
                  <li>Tối đa {formatCap(pricing.trial.maxRegsPerEvent)} đăng ký / sự kiện</li>
                  <li>{pricing.trial.maxAccounts} tài khoản nội bộ</li>
                  <li>{pricing.trial.maxCustomDomains} tên miền riêng</li>
                  <li>Đẩy dữ liệu &amp; nhúng form vào website</li>
                  <li>Hiện dòng Check-in bởi hệ thống</li>
                </ul>
              </div>

              <Link
                href="/trial"
                className="w-full py-2.5 rounded-xl border text-center text-xs font-bold hover:bg-slate-50 transition-colors"
                style={{ borderColor: "#0A2969", color: "#0A2969" }}
              >
                Dùng thử {pricing.trialDays} ngày
              </Link>
            </div>

            {/* Free */}
            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-6 flex flex-col justify-between gap-6">
              <div className="space-y-4">
                <div>
                  <h3 className="text-base font-bold text-slate-900">{pricing.free.name}</h3>
                  <div className="mt-2 flex items-baseline gap-1">
                    <span className="text-2xl font-extrabold text-slate-900">
                      {formatVnd(0)}
                    </span>
                    <span className="text-xs text-slate-500">/ vĩnh viễn</span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1">Giữ toàn bộ dữ liệu sau khi hết thử</p>
                </div>

                <ul className="space-y-2 text-xs text-slate-700">
                  <li>{pricing.free.maxOpenEvents} sự kiện đang mở</li>
                  <li>Tối đa {formatCap(pricing.free.maxRegsPerEvent)} đăng ký / sự kiện</li>
                  <li>{pricing.free.maxAccounts} tài khoản nội bộ</li>
                  <li>{pricing.free.maxCustomDomains} tên miền riêng</li>
                  <li>Vé QR, thiệp PNG, lễ tân, báo cáo cơ bản</li>
                  <li>Hiện dòng Check-in bởi hệ thống</li>
                </ul>
              </div>

              <Link
                href="/trial"
                className="w-full py-2.5 rounded-xl border border-slate-300 bg-white text-center text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
              >
                Bắt đầu dùng thử trước
              </Link>
            </div>

            {/* Standard & Premium from B2-01 */}
            {[basicPlan, proPlan].filter(Boolean).map((plan) => {
              if (!plan) return null;
              const priceShown = cycle === "MONTHLY" ? plan.monthlyVnd : plan.yearlyVnd;
              return (
                <div
                  key={plan.name}
                  className={`rounded-2xl p-6 flex flex-col justify-between gap-6 bg-white ${
                    plan.popular
                      ? "border-2 shadow-md relative"
                      : "border border-slate-200"
                  }`}
                  style={plan.popular ? { borderColor: "#0A2969" } : undefined}
                >
                  {plan.popular && (
                    <span
                      className="inline-block self-start px-2.5 py-0.5 rounded-full text-[11px] font-bold text-slate-950"
                      style={{ backgroundColor: "#E8A33D" }}
                    >
                      Phổ biến nhất
                    </span>
                  )}

                  <div className="space-y-4">
                    <div>
                      <h3 className="text-base font-bold text-slate-900">{plan.name}</h3>
                      <div className="mt-2 flex items-baseline gap-1">
                        <span className="text-2xl font-extrabold" style={{ color: "#0A2969" }}>
                          {formatVnd(priceShown)}
                        </span>
                        <span className="text-xs text-slate-500">
                          {cycle === "MONTHLY" ? "/ tháng" : "/ năm"}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-1">
                        {cycle === "MONTHLY"
                          ? `≈ ${formatVnd(plan.perEventVnd)} / sự kiện`
                          : `Tiết kiệm ${formatVnd(plan.yearlySavingsVnd)} so với trả tháng`}
                      </p>
                    </div>

                    <ul className="space-y-2 text-xs text-slate-700">
                      <li>{plan.maxOpenEvents} sự kiện đang mở</li>
                      <li>Tối đa {formatCap(plan.maxRegsPerEvent)} đăng ký / sự kiện</li>
                      <li>{plan.maxAccounts} tài khoản nội bộ</li>
                      <li>{plan.maxCustomDomains} tên miền riêng / sự kiện</li>
                      <li>
                        {plan.features.dataPush
                          ? "Đẩy dữ liệu đăng ký sang bảng tính / hệ thống khác"
                          : "Báo cáo theo Sàn & xuất Excel 2 trang"}
                      </li>
                      <li>
                        {plan.features.websiteForm
                          ? "Nhúng form vào website của bạn"
                          : "Trang đăng ký công khai chuẩn di động"}
                      </li>
                      <li>Gỡ dòng Check-in bởi hệ thống</li>
                    </ul>
                  </div>

                  <Link
                    href={`/checkout?plan=${plan.popular ? "pro" : "basic"}&cycle=${cycle}`}
                    className={`w-full py-2.5 rounded-xl text-center text-xs font-bold transition-opacity hover:opacity-95 ${
                      plan.popular ? "text-white" : "border text-slate-900 hover:bg-slate-50"
                    }`}
                    style={
                      plan.popular
                        ? { backgroundColor: "#0A2969" }
                        : { borderColor: "#0A2969", color: "#0A2969" }
                    }
                  >
                    Mua ngay
                  </Link>
                </div>
              );
            })}
          </div>

          {/* Single event tier (§2.6) + Enterprise */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {pricing.eventTier && (
              <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-slate-50 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="text-sm font-bold text-slate-900">
                    Chỉ cần 1 sự kiện? — {pricing.eventTier.displayName}
                  </div>
                  <p className="text-xs sm:text-sm text-slate-600">
                    Tối đa {formatCap(pricing.eventTier.guestCap)} khách •{" "}
                    <strong className="text-slate-900">{formatVnd(pricing.eventTier.priceVnd)}</strong>{" "}
                    / sự kiện • Hiệu lực tới hết ngày diễn ra sự kiện.
                  </p>
                </div>
                <Link
                  href="/trial"
                  className="px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-900 hover:bg-slate-100 shrink-0 text-center"
                >
                  Mua lẻ cho 1 sự kiện
                </Link>
              </div>
            )}

            <div
              className={`${
                pricing.eventTier ? "lg:col-span-5" : "lg:col-span-12"
              } rounded-2xl border border-slate-200 bg-white p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4`}
            >
              <div className="space-y-1">
                <div className="text-sm font-bold text-slate-900">
                  {pricing.enterprise.name} — Trên 20 sự kiện hoặc cần SLA riêng
                </div>
                <p className="text-xs text-slate-600">{enterpriseContactText}</p>
              </div>
              {pricing.enterprise.contactEmail ? (
                <a
                  href={`mailto:${pricing.enterprise.contactEmail}`}
                  className="px-4 py-2.5 rounded-xl text-xs font-bold text-white shrink-0 text-center"
                  style={{ backgroundColor: "#0A2969" }}
                >
                  Liên hệ
                </a>
              ) : (
                <span className="px-4 py-2.5 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 shrink-0 text-center">
                  Liên hệ
                </span>
              )}
            </div>
          </div>
        </section>

        {/* Block 7: FAQ */}
        <section id="hoi-dap" className="bg-slate-50 border-y border-slate-200">
          <div className="max-w-4xl mx-auto px-4 sm:px-6 py-14 sm:py-16 space-y-8">
            <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
              Câu hỏi thường gặp
            </h2>
            <div className="divide-y divide-slate-200 bg-white rounded-2xl border border-slate-200">
              {faqs.map((item) => (
                <div key={item.q} className="p-5 sm:p-6 space-y-1.5">
                  <h3 className="text-sm sm:text-base font-bold text-slate-900">{item.q}</h3>
                  <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">{item.a}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Block 8: Final CTA */}
        <section className="max-w-5xl mx-auto px-4 sm:px-6 py-14 sm:py-16 text-center space-y-5">
          <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight" style={{ color: "#0A2969" }}>
            Sẵn sàng chạy thử cho sự kiện sắp tới của bạn
          </h2>
          <p className="text-sm sm:text-base text-slate-600 max-w-xl mx-auto">
            Dùng thử {pricing.trialDays} ngày — không cần thẻ. Không tự động trừ tiền, không lưu thẻ.
            Gia hạn là khách chủ động tạo đơn mới.
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-1">
            <Link
              href="/trial"
              className="px-7 py-3.5 rounded-xl text-sm sm:text-base font-bold text-white shadow-sm hover:opacity-95 transition-opacity"
              style={{ backgroundColor: "#0A2969" }}
            >
              Dùng thử {pricing.trialDays} ngày miễn phí
            </Link>
            {(pricing.enterprise.contactEmail || pricing.enterprise.contactPhone) && (
              <span className="text-xs text-slate-600">
                Doanh nghiệp: {enterpriseContactText}
              </span>
            )}
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
          <span>© 2026 Check-in sự kiện</span>
          <div className="flex items-center gap-4">
            <Link href="/terms" className="hover:text-slate-800">
              Điều khoản sử dụng
            </Link>
            <Link href="/privacy" className="hover:text-slate-800">
              Chính sách bảo mật
            </Link>
            <Link href="/login" className="hover:text-slate-800">
              Đăng nhập
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
