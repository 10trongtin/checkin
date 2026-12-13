import React from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { getPublicEventData } from "@/lib/registration/service";
import { assertHostAllowsEvent } from "@/lib/saas/host";
import { getSystemSettings } from "@/lib/super/system-settings";
import { SuspendedView } from "@/components/suspended-view";
import { RegistrationForm } from "@/components/registration-form";
import { EventCountdown } from "@/components/event-countdown";
import { formatVietnamLongDate, formatVietnamTime } from "@/lib/format/datetime";
import { sanitizePublicEventCopy } from "@/lib/format/public-copy";

interface PageProps {
  params: Promise<{ eventSlug: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { eventSlug } = await params;
  const data = await getPublicEventData(eventSlug);
  if (!data) {
    return {
      title: "Không tìm thấy sự kiện | Hệ thống",
      description: "Trang sự kiện không tồn tại hoặc đã bị gỡ.",
    };
  }

  const reqHeaders = await headers();
  const host = reqHeaders.get("x-forwarded-host") || reqHeaders.get("host");
  const hostCheck = await assertHostAllowsEvent(
    host,
    data.event.id,
    data.event.slug,
    data.tenantId || ""
  );
  if (!hostCheck.allowed) {
    return {
      title: "Không tìm thấy sự kiện | Hệ thống",
      description: "Trang sự kiện không tồn tại hoặc đã bị gỡ.",
    };
  }
  if (hostCheck.suspended || data.tenantStatus === "SUSPENDED") {
    return {
      title: "Tạm dừng | Check-in sự kiện",
      description: "Trang sự kiện hiện đang tạm dừng.",
    };
  }

  const { event, landingConfig } = data;
  const title = `${event.name} | Check-in sự kiện`;
  const description =
    sanitizePublicEventCopy(
      landingConfig.subtitle ||
        landingConfig.heroSubtitle ||
        event.description
    ) || `${event.name} - ${event.location}`;
  const ogImage =
    landingConfig.heroImageUrl ||
    event.coverImageUrl ||
    "/assets/branding/default-share.png";

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      images: ogImage ? [{ url: ogImage }] : [],
    },
    other: {
      "Content-Security-Policy": "frame-ancestors 'none';",
    },
  };
}

export default async function PublicEventLandingPage({ params }: PageProps) {
  const { eventSlug } = await params;
  const eventData = await getPublicEventData(eventSlug);

  if (!eventData) {
    notFound();
  }

  const reqHeaders = await headers();
  const host = reqHeaders.get("x-forwarded-host") || reqHeaders.get("host");
  const hostCheck = await assertHostAllowsEvent(
    host,
    eventData.event.id,
    eventData.event.slug,
    eventData.tenantId || ""
  );
  if (!hostCheck.allowed) {
    notFound();
  }
  if (hostCheck.suspended || eventData.tenantStatus === "SUSPENDED") {
    return <SuspendedView />;
  }

  const sysSettings = await getSystemSettings();
  if (sysSettings.operational.maintenanceMode) {
    return (
      <main className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-3xl border border-slate-200 p-8 text-center shadow-sm space-y-3">
          <h1 className="text-xl font-bold text-slate-900">Hệ thống đang bảo trì</h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            Trang đăng ký sự kiện đang được nâng cấp định kỳ. Quý khách vui lòng quay lại sau ít phút.
          </p>
        </div>
      </main>
    );
  }

  const { event, branding, landingConfig, formConfig } = eventData;
  const primaryColor = branding.primaryColor || "#0A2969";
  const secondaryColor = branding.secondaryColor || "#00D2D3";
  const showCapacityLeft =
    formConfig?.showRemainingCapacity !== false && event.capacityLeft !== null;

  const formattedDate = formatVietnamLongDate(event.startsAt);
  const formattedTime = formatVietnamTime(event.startsAt);

  const heroImage = landingConfig.heroImageUrl || event.coverImageUrl;
  const heroTitle = landingConfig.heroTitle || event.name;
  const heroSubtitle = sanitizePublicEventCopy(landingConfig.subtitle || landingConfig.heroSubtitle);
  const eventDescription = sanitizePublicEventCopy(event.description);
  const locationDisplay = landingConfig.locationText || event.location;
  const countdownEnabled =
    landingConfig.countdownEnabled !== false && landingConfig.enableCountdown !== false;

  const agendaList: Array<{ time: string; title: string; description?: string }> = (
    Array.isArray(landingConfig.agenda) ? landingConfig.agenda : []
  ).map((item: { time: string; title: string; description?: string }) => ({
    ...item,
    title: sanitizePublicEventCopy(item.title),
    description: item.description ? sanitizePublicEventCopy(item.description) : undefined,
  }));
  const faqList: Array<{ question: string; answer: string }> = (
    Array.isArray(landingConfig.faq)
      ? landingConfig.faq
      : [
          {
            question: "Nhận thiệp mời tham dự bằng cách nào?",
            answer:
              "Sau khi điền biểu mẫu đăng ký, thiệp mời điện tử kèm mã QR hiển thị ngay trên màn hình và được gửi tự động vào địa chỉ Email của bạn.",
          },
          {
            question: "Khi đến sự kiện cần chuẩn bị gì?",
            answer:
              "Quý khách chỉ cần mở ảnh thiệp mời có mã QR trên điện thoại để quầy lễ tân quét xác nhận trong 2 giây.",
          },
        ]
  ).map((faq: { question: string; answer: string }) => ({
    question: sanitizePublicEventCopy(faq.question),
    answer: sanitizePublicEventCopy(faq.answer),
  }));

  const fontStackMap: Record<string, string> = {
    "be-vietnam-pro": "'Be Vietnam Pro', system-ui, -apple-system, sans-serif",
    inter: "'Inter', system-ui, -apple-system, sans-serif",
    montserrat: "'Montserrat', system-ui, -apple-system, sans-serif",
    "playfair-display": "'Playfair Display', Georgia, serif",
  };
  const resolvedFontFamily =
    fontStackMap[branding.fontKey || "be-vietnam-pro"] || fontStackMap["be-vietnam-pro"];

  // Condensed landing view for DRAFT events
  if (event.status === "DRAFT") {
    return (
      <div
        className="min-h-screen flex flex-col items-center justify-center px-4 text-center text-white"
        style={{
          backgroundColor: primaryColor,
          fontFamily: resolvedFontFamily,
        }}
      >
        <div className="max-w-xl mx-auto space-y-5 py-16">
          {branding.logoUrl && (
            <div className="flex justify-center">
              <img
                src={branding.logoUrl}
                alt="Logo thương hiệu"
                width={120}
                height={48}
                className="h-12 w-auto object-contain"
              />
            </div>
          )}
          <span
            className="inline-block px-4 py-1.5 rounded-full text-xs font-semibold"
            style={{
              backgroundColor: "rgba(0, 210, 211, 0.18)",
              color: secondaryColor,
            }}
          >
            Sắp mở đăng ký
          </span>
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight leading-tight">
            {event.name}
          </h1>
          <div className="inline-flex items-center gap-2 bg-white/10 px-4 py-2 rounded-xl text-sm text-slate-100">
            <span className="font-medium">{formattedDate}</span>
          </div>
          <p className="text-sm text-slate-200/80">
            Trang đăng ký tham dự sự kiện sẽ sớm được mở. Quý khách vui lòng quay lại sau.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      className="min-h-screen bg-slate-50 text-slate-900 pb-20 sm:pb-0"
      style={{
        fontFamily: resolvedFontFamily,
      }}
    >
      {/* 1. HERO + CTA "Đăng ký ngay" */}
      <header
        className="relative overflow-hidden text-white py-12 md:py-16 px-4 sm:px-6"
        style={{
          backgroundColor: primaryColor,
          backgroundImage: heroImage
            ? `linear-gradient(180deg, rgba(10, 41, 105, 0.88) 0%, rgba(10, 41, 105, 0.96) 100%), url(${heroImage})`
            : undefined,
          backgroundSize: "cover",
          backgroundPosition: "center",
        }}
      >
        <div className="max-w-2xl mx-auto text-center relative z-10 space-y-4">
          {branding.logoUrl && (
            <div className="flex justify-center mb-2">
              <img
                src={branding.logoUrl}
                alt="Logo thương hiệu"
                width={120}
                height={44}
                className="h-11 w-auto object-contain"
              />
            </div>
          )}

          <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight leading-tight text-balance">
            {heroTitle}
          </h1>

          {heroSubtitle && (
            <p className="text-sm sm:text-base text-slate-200 max-w-xl mx-auto leading-relaxed">
              {heroSubtitle}
            </p>
          )}

          <div className="flex flex-wrap justify-center gap-2.5 pt-1 text-xs sm:text-sm text-slate-100">
            <span className="inline-flex items-center gap-1.5 bg-white/10 px-3.5 py-1.5 rounded-lg backdrop-blur-sm font-medium tabular-nums">
              <span>🕒</span>
              <span>
                {formattedTime}, {formattedDate}
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5 bg-white/10 px-3.5 py-1.5 rounded-lg backdrop-blur-sm font-medium">
              <span>📍</span>
              <span>{locationDisplay}</span>
            </span>
            {showCapacityLeft && (
              <span
                data-testid="landing-capacity-left"
                className="inline-flex items-center gap-1.5 bg-white/10 px-3.5 py-1.5 rounded-lg backdrop-blur-sm font-semibold tabular-nums"
              >
                <span>🎟️</span>
                <span>
                  {event.capacityLeft! > 0
                    ? `Còn ${event.capacityLeft} chỗ`
                    : "Đã hết chỗ"}
                </span>
              </span>
            )}
          </div>

          <div className="pt-2">
            <a
              href="#dang-ky"
              className="inline-flex items-center justify-center h-12 px-7 rounded-xl text-slate-950 font-bold text-sm sm:text-base shadow-lg transition-opacity hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              style={{ backgroundColor: secondaryColor }}
            >
              Điền thông tin đăng ký ↓
            </a>
          </div>
        </div>
      </header>

      {/* 2. DYNAMIC COUNTDOWN + LOCATION/MAP + COLLAPSED "Xem thêm" */}
      <div className="max-w-xl mx-auto px-4 pt-6 space-y-4">
        {countdownEnabled && (
          <section
            aria-label="Đếm ngược thời gian sự kiện"
            className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm text-center space-y-2.5"
          >
            <p className="text-xs font-semibold text-slate-500">
              Thời gian còn lại đến giờ khai mạc
            </p>
            <EventCountdown
              startsAt={event.startsAt}
              primaryColor={primaryColor}
              secondaryColor={secondaryColor}
            />
          </section>
        )}

        {/* Location & Map */}
        <section
          aria-label="Địa điểm tổ chức"
          className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm space-y-3"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Địa điểm tổ chức</h2>
              <p className="text-sm text-slate-600 mt-0.5">{locationDisplay}</p>
            </div>
            {!landingConfig.mapEmbedUrl && (
              <a
                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                  locationDisplay
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="shrink-0 inline-flex items-center px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 text-slate-700 hover:bg-slate-50"
              >
                Bản đồ
              </a>
            )}
          </div>

          {landingConfig.mapEmbedUrl && (
            <div className="w-full h-48 sm:h-56 rounded-xl overflow-hidden border border-slate-200">
              <iframe
                src={landingConfig.mapEmbedUrl}
                width="100%"
                height="100%"
                style={{ border: 0 }}
                loading="lazy"
                title={`Bản đồ địa điểm ${locationDisplay}`}
              />
            </div>
          )}

          {/* Collapsible "Xem thêm" for Agenda / Intro / FAQ */}
          <details className="group pt-2 border-t border-slate-100">
            <summary className="list-none cursor-pointer flex items-center justify-between py-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 select-none">
              <span>
                {agendaList.length > 0
                  ? "Xem thêm (lịch trình & câu hỏi thường gặp)"
                  : "Xem thêm (giới thiệu & câu hỏi thường gặp)"}
              </span>
              <span className="transition-transform group-open:rotate-180 text-slate-400">▼</span>
            </summary>

            <div className="pt-3 space-y-4 text-sm text-slate-600">
              {eventDescription && (
                <div>
                  <h3 className="text-xs font-bold text-slate-800 mb-1">Giới thiệu sự kiện</h3>
                  <p className="text-xs leading-relaxed text-slate-600">{eventDescription}</p>
                </div>
              )}

              {agendaList.length > 0 && (
                <div>
                  <h3 className="text-xs font-bold text-slate-800 mb-2">Lịch trình chương trình</h3>
                  <div className="space-y-2">
                    {agendaList.map((item, index) => (
                      <div
                        key={index}
                        className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-50 border border-slate-100"
                      >
                        <span
                          className="font-mono font-bold text-xs px-2 py-0.5 rounded text-white shrink-0 tabular-nums"
                          style={{ backgroundColor: primaryColor }}
                        >
                          {item.time}
                        </span>
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900 text-xs">{item.title}</div>
                          {item.description && (
                            <p className="text-xs text-slate-500 mt-0.5">{item.description}</p>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <h3 className="text-xs font-bold text-slate-800 mb-2">Câu hỏi thường gặp</h3>
                <div className="space-y-2">
                  {faqList.map((faq, idx) => (
                    <div key={idx} className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                      <div className="font-semibold text-slate-800 text-xs">{faq.question}</div>
                      <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">{faq.answer}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </details>
        </section>
      </div>

      {/* 3. REGISTRATION FORM SECTION */}
      <main id="dang-ky" className="max-w-xl mx-auto px-4 pt-6 pb-10">
        <RegistrationForm eventData={eventData} isEmbed={false} />
      </main>

      {/* 4. MINIMAL FOOTER */}
      <footer className="max-w-xl mx-auto px-4 py-6 text-center text-xs text-slate-400 space-y-1.5">
        {landingConfig.footerContact && (
          <p className="text-slate-500 font-medium">{landingConfig.footerContact}</p>
        )}
        <p>
          © {new Date().getFullYear()} {event.name}. Bảo mật dữ liệu cá nhân theo quy định pháp luật.{" "}
          <a
            href="/privacy"
            target="_blank"
            rel="noopener noreferrer"
            data-testid="landing-privacy-footer-link"
            className="underline text-slate-500 hover:text-slate-700 font-medium"
          >
            Chính sách quyền riêng tư
          </a>
        </p>
      </footer>
    </div>
  );
}
