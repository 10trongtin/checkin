import React from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { getPublicEventData } from "@/lib/registration/service";
import { assertHostAllowsEvent } from "@/lib/saas/host";
import { isBillingEnabled } from "@/lib/billing/config";
import { can, loadCanContext } from "@/lib/billing/can";
import { SuspendedView } from "@/components/suspended-view";
import { RegistrationForm } from "@/components/registration-form";
import { formatVietnamCompactDateTime } from "@/lib/format/datetime";

interface PageProps {
  params: Promise<{ eventSlug: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { eventSlug } = await params;
  const eventData = await getPublicEventData(eventSlug);

  if (!eventData || !eventData.embedConfig.enabled || eventData.embedConfig.allowedOrigins.length === 0) {
    return {
      title: "Nhúng form đăng ký | Hệ thống",
    };
  }

  return {
    title: `${eventData.event.name} - Đăng ký`,
  };
}

export default async function EmbedFormPage({ params }: PageProps) {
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

  // Check if embed is allowed (§3.5, §26.1, §26.3)
  let embedFeatureAllowed = true;
  if (isBillingEnabled() && eventData.tenantId) {
    const canCtx = await loadCanContext(eventData.tenantId, eventData.event.id);
    const embedDecision = can(canCtx.tenant, canCtx.event, "use_embed", {
      configuredTierLimits: canCtx.configuredTierLimits,
      catalogLimits: canCtx.catalogLimits,
      activeGrants: canCtx.activeGrants,
      intent: "execute",
    });
    embedFeatureAllowed = embedDecision.allowed;
  }

  const isEmbedEnabled =
    embedFeatureAllowed &&
    eventData.embedConfig.enabled &&
    eventData.embedConfig.allowedOrigins.length > 0;

  if (!isEmbedEnabled) {
    return (
      <div
        className="min-h-[300px] flex items-center justify-center p-6 bg-slate-50 text-slate-800"
        style={{
          fontFamily: "'Be Vietnam Pro', system-ui, -apple-system, sans-serif",
        }}
      >
        <div className="text-center max-w-md p-6 bg-white rounded-2xl border border-slate-200 shadow-sm">
          <div className="w-12 h-12 mx-auto mb-3 rounded-full bg-slate-100 flex items-center justify-center text-slate-500 font-bold text-lg">
            🔒
          </div>
          <h2 className="text-base font-bold text-slate-900 mb-1">
            Form đăng ký này chưa được mở nhúng
          </h2>
          <p className="text-xs text-slate-500 leading-relaxed">
            Tính năng nhúng vào trang web bên ngoài chưa được kích hoạt cho sự kiện này hoặc chưa có
            tên miền được phê duyệt.
          </p>
        </div>
      </div>
    );
  }

  const { event, branding } = eventData;
  const formattedDateTime = formatVietnamCompactDateTime(event.startsAt);

  return (
    <div
      className="w-full bg-transparent min-h-screen text-slate-900"
      style={{
        fontFamily: "'Be Vietnam Pro', system-ui, -apple-system, sans-serif",
      }}
    >
      {/* Compact 1-line header (§26.4) */}
      <div className="max-w-xl mx-auto pt-2 pb-3 px-4 border-b border-slate-200/60 mb-4 flex items-center justify-between text-xs text-slate-600">
        <span className="font-semibold text-slate-900 truncate mr-2">{event.name}</span>
        <span className="flex-shrink-0 font-medium text-slate-500">{formattedDateTime}</span>
      </div>

      {/* Embed Form */}
      <RegistrationForm eventData={eventData} isEmbed={true} />
    </div>
  );
}
