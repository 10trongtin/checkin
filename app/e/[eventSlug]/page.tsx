import React from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { getPublicEventData } from "@/lib/registration/service";
import { assertHostAllowsEvent } from "@/lib/saas/host";
import { SuspendedView } from "@/components/suspended-view";
import { RegistrationForm } from "@/components/registration-form";
import { EventCountdown } from "@/components/event-countdown";
import { formatVietnamLongDate, formatVietnamTime } from "@/lib/format/datetime";

interface PageProps {
  params: Promise<{ eventSlug: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { eventSlug } = await params;
  const data = await getPublicEventData(eventSlug);
  if (!data) {
    return {
      title: "Không tìm thấy sự kiện | Picity",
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
      title: "Không tìm thấy sự kiện | Picity",
      description: "Trang sự kiện không tồn tại hoặc đã bị gỡ.",
    };
  }
  if (hostCheck.suspended || data.tenantStatus === "SUSPENDED") {
    return {
      title: "Tạm dừng | Picity Check-in",
      description: "Trang sự kiện hiện đang tạm dừng.",
    };
  }

  const { event, landingConfig, branding } = data;
  const title = `${event.name} | Picity Check-in`;
  const description =
    landingConfig.subtitle ||
    event.description ||
    `${event.name} - ${event.location}`;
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

  const { event, branding, landingConfig } = eventData;
  const primaryColor = branding.primaryColor || "#0A2969";
  const secondaryColor = branding.secondaryColor || "#00D2D3";

  const formattedDate = formatVietnamLongDate(event.startsAt);
  const formattedTime = formatVietnamTime(event.startsAt);

  const heroImage = landingConfig.heroImageUrl || event.coverImageUrl;
  const heroSubtitle = landingConfig.subtitle || landingConfig.heroSubtitle;
  const showIntro = landingConfig.hideIntro !== true;
  const agendaList: Array<{ time: string; title: string; description?: string }> =
    Array.isArray(landingConfig.agenda) ? landingConfig.agenda : [];

  const fontStackMap: Record<string, string> = {
    "be-vietnam-pro": "'Be Vietnam Pro', system-ui, -apple-system, sans-serif",
    inter: "'Inter', system-ui, -apple-system, sans-serif",
    montserrat: "'Montserrat', system-ui, -apple-system, sans-serif",
    "playfair-display": "'Playfair Display', Georgia, serif",
  };
  const resolvedFontFamily =
    fontStackMap[branding.fontKey || "be-vietnam-pro"] || fontStackMap["be-vietnam-pro"];

  // Condensed landing view for DRAFT events (§19.4.1, #14)
  if (event.status === "DRAFT") {
    return (
      <div
        className="min-h-screen flex flex-col items-center justify-center px-4 text-center text-white"
        style={{
          backgroundColor: primaryColor,
          fontFamily: resolvedFontFamily,
        }}
      >
        <div className="max-w-xl mx-auto space-y-6 py-16">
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
            className="inline-block px-4 py-1.5 rounded-full text-xs font-bold uppercase tracking-wider"
            style={{
              backgroundColor: "rgba(0, 210, 211, 0.2)",
              color: secondaryColor,
            }}
          >
            Sắp mở đăng ký
          </span>
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight leading-tight">
            {event.name}
          </h1>
          <div className="inline-flex items-center space-x-2 bg-white/10 px-4 py-2 rounded-xl text-sm text-slate-100">
            <span>📅</span>
            <span className="font-medium">{formattedDate}</span>
          </div>
          <p className="text-xs text-slate-200/80">
            Trang đăng ký tham dự sự kiện sẽ sớm được kích hoạt. Quý khách vui lòng quay lại sau.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      className="min-h-screen bg-slate-50 text-slate-900"
      style={{
        fontFamily: resolvedFontFamily,
      }}
    >
      {/* 1. HERO SECTION (§19.4.2) */}
      <header
        className="relative overflow-hidden text-white py-16 md:py-24 px-4 sm:px-6 lg:px-8"
        style={{
          backgroundColor: primaryColor,
          backgroundImage: heroImage
            ? `linear-gradient(rgba(10, 41, 105, 0.85), rgba(10, 41, 105, 0.95)), url(${heroImage})`
            : undefined,
          backgroundSize: "cover",
          backgroundPosition: "center",
        }}
      >
        <div className="max-w-4xl mx-auto text-center relative z-10">
          {branding.logoUrl && (
            <div className="mb-6 flex justify-center">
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
            className="inline-block px-3 py-1 rounded-full text-xs font-semibold tracking-wider uppercase mb-4"
            style={{
              backgroundColor: "rgba(0, 210, 211, 0.2)",
              color: secondaryColor,
            }}
          >
            Sự kiện chính thức
          </span>
          <h1 className="text-3xl sm:text-4xl md:text-5xl font-extrabold tracking-tight mb-4 leading-tight">
            {event.name}
          </h1>
          {heroSubtitle && (
            <p className="text-lg md:text-xl text-slate-200 mb-6 max-w-2xl mx-auto font-normal">
              {heroSubtitle}
            </p>
          )}

          <div className="flex flex-wrap justify-center gap-4 text-sm text-slate-200 mb-8">
            <div className="flex items-center space-x-2 bg-white/10 px-4 py-2 rounded-xl backdrop-blur-sm">
              <span>📅</span>
              <span className="font-medium">
                {formattedTime}, {formattedDate}
              </span>
            </div>
            <div className="flex items-center space-x-2 bg-white/10 px-4 py-2 rounded-xl backdrop-blur-sm">
              <span>📍</span>
              <span className="font-medium">{event.location}</span>
            </div>
          </div>

          <div>
            <a
              href="#dang-ky"
              className="inline-flex items-center justify-center px-8 py-4 rounded-xl text-slate-900 font-bold text-base shadow-xl transition-[transform,opacity] hover:scale-105 hover:opacity-95"
              style={{ backgroundColor: secondaryColor }}
            >
              Đăng ký tham dự ngay ↓
            </a>
          </div>
        </div>
      </header>

      {/* 2. COUNTDOWN SECTION (§19.4.2, #14) */}
      <section className="py-8 bg-white border-y border-slate-200">
        <div className="max-w-4xl mx-auto px-4 text-center space-y-4">
          <p className="text-xs uppercase tracking-widest font-bold text-slate-500">
            Đếm ngược tới giờ khai mạc • {formattedTime}, {formattedDate}
          </p>
          <EventCountdown
            startsAt={event.startsAt}
            primaryColor={primaryColor}
            secondaryColor={secondaryColor}
          />
        </div>
      </section>

      {/* 3. INTRO & AGENDA SECTION (§19.4.2) */}
      {showIntro && (
        <section className="py-12 md:py-16 px-4 sm:px-6 lg:px-8 max-w-4xl mx-auto">
          {event.description && (
            <div className="mb-10 text-center">
              <h2 className="text-2xl font-bold text-slate-900 mb-4">Về sự kiện</h2>
              <p className="text-slate-600 leading-relaxed max-w-2xl mx-auto text-base">
                {event.description}
              </p>
            </div>
          )}

          {agendaList.length > 0 && (
            <div className="mt-8">
              <h3 className="text-xl font-bold text-slate-900 mb-6 text-center">
                Lịch trình chương trình
              </h3>
              <div className="space-y-4 max-w-2xl mx-auto">
                {agendaList.map((item, index) => (
                  <div
                    key={index}
                    className="flex items-start space-x-4 p-4 rounded-xl bg-white border border-slate-200 shadow-sm"
                  >
                    <div
                      className="font-mono font-bold text-sm px-3 py-1 rounded-lg text-white flex-shrink-0"
                      style={{ backgroundColor: primaryColor }}
                    >
                      {item.time}
                    </div>
                    <div>
                      <h4 className="font-semibold text-slate-900 text-base">{item.title}</h4>
                      {item.description && (
                        <p className="text-sm text-slate-600 mt-1">{item.description}</p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* 4. LOCATION & MAP SECTION (§19.4.2) */}
      <section className="py-12 bg-slate-100 border-y border-slate-200 px-4 sm:px-6 lg:px-8">
        <div className="max-w-4xl mx-auto">
          <div className="text-center mb-6">
            <h2 className="text-2xl font-bold text-slate-900 mb-2">Địa điểm tổ chức</h2>
            <p className="text-slate-600 font-medium">{event.location}</p>
          </div>

          {landingConfig.mapEmbedUrl && (
            <div className="w-full h-72 sm:h-96 rounded-2xl overflow-hidden shadow-md border border-slate-300">
              <iframe
                src={landingConfig.mapEmbedUrl}
                width="100%"
                height="100%"
                style={{ border: 0 }}
                loading="lazy"
                title={`Bản đồ địa điểm ${event.location}`}
              />
            </div>
          )}
        </div>
      </section>

      {/* 5. EMBEDDED REGISTRATION FORM SECTION (§19.4.2) */}
      <section id="dang-ky" className="py-16 md:py-20 px-4 sm:px-6 lg:px-8">
        <div className="max-w-4xl mx-auto">
          <div className="text-center mb-8">
            <h2 className="text-3xl font-extrabold text-slate-900 mb-2">
              Đăng ký tham dự
            </h2>
            <p className="text-slate-600 text-sm">
              Vui lòng điền đầy đủ thông tin bên dưới để nhận thiệp mời điện tử có mã QR check-in.
            </p>
          </div>

          <RegistrationForm eventData={eventData} isEmbed={false} />
        </div>
      </section>

      {/* 6. FOOTER SECTION (§19.4.2) */}
      <footer className="bg-slate-900 text-slate-400 py-12 px-4 sm:px-6 lg:px-8 border-t border-slate-800 text-xs">
        <div className="max-w-4xl mx-auto text-center space-y-4">
          <div className="text-slate-200 font-semibold text-sm">
            {event.name} — Hệ thống Website Check-in Picity
          </div>
          {landingConfig.footerContact && (
            <p className="text-slate-400">{landingConfig.footerContact}</p>
          )}
          <p className="text-slate-500 max-w-xl mx-auto leading-relaxed">
            Dữ liệu cá nhân thu thập tại trang này được sử dụng nghiêm ngặt cho mục đích tổ chức sự
            kiện và bảo vệ theo quy định pháp luật về bảo vệ dữ liệu cá nhân.
          </p>
          <div className="pt-4 border-t border-slate-800 text-slate-600">
            © {new Date().getFullYear()} Picity. All rights reserved.
          </div>
        </div>
      </footer>
    </div>
  );
}
