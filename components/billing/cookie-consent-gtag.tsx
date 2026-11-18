"use client";

import React, { useEffect, useState } from "react";

const COOKIE_CONSENT_KEY = "picity_cookie_consent";
const UTM_STORAGE_KEY = "picity_first_touch_utm";
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

export interface StoredUtmParams {
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  utmTerm?: string;
  utmContent?: string;
  capturedAt: number;
}

export function readStoredFirstTouchUtm(): StoredUtmParams | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(UTM_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredUtmParams;
    if (!parsed || typeof parsed.capturedAt !== "number") return null;
    if (Date.now() - parsed.capturedAt > THIRTY_DAYS_MS) {
      window.localStorage.removeItem(UTM_STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function persistFirstTouchUtmFromLocation(): void {
  if (typeof window === "undefined") return;
  try {
    const existing = readStoredFirstTouchUtm();
    if (existing) return;

    const sp = new URLSearchParams(window.location.search);
    const utmSource = sp.get("utm_source")?.trim().slice(0, 100);
    const utmMedium = sp.get("utm_medium")?.trim().slice(0, 100);
    const utmCampaign = sp.get("utm_campaign")?.trim().slice(0, 100);
    const utmTerm = sp.get("utm_term")?.trim().slice(0, 100);
    const utmContent = sp.get("utm_content")?.trim().slice(0, 100);

    if (!utmSource && !utmMedium && !utmCampaign && !utmTerm && !utmContent) {
      return;
    }

    const payload: StoredUtmParams = {
      ...(utmSource ? { utmSource } : {}),
      ...(utmMedium ? { utmMedium } : {}),
      ...(utmCampaign ? { utmCampaign } : {}),
      ...(utmTerm ? { utmTerm } : {}),
      ...(utmContent ? { utmContent } : {}),
      capturedAt: Date.now(),
    };
    window.localStorage.setItem(UTM_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

/**
 * Cookie consent banner + client GA4 (`view_pricing` only, §5.5).
 * Never injects `gtag.js` unless user explicitly accepts AND NEXT_PUBLIC_GA4_MEASUREMENT_ID is configured.
 * Strictly placed only on Sales Landing / Pricing surface.
 */
export function CookieConsentGtag({
  gaMeasurementId,
}: {
  gaMeasurementId: string | null;
}) {
  const [consent, setConsent] = useState<"pending" | "accepted" | "declined">("declined");

  useEffect(() => {
    persistFirstTouchUtmFromLocation();

    if (!gaMeasurementId) {
      setConsent("declined");
      return;
    }

    try {
      const saved = window.localStorage.getItem(COOKIE_CONSENT_KEY);
      if (saved === "accepted" || saved === "declined") {
        setConsent(saved);
      } else {
        setConsent("pending");
      }
    } catch {
      setConsent("pending");
    }
  }, [gaMeasurementId]);

  useEffect(() => {
    if (consent !== "accepted" || !gaMeasurementId) return;

    try {
      const scriptId = "picity-ga4-gtag";
      if (!document.getElementById(scriptId)) {
        const script = document.createElement("script");
        script.id = scriptId;
        script.async = true;
        script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(gaMeasurementId)}`;
        document.head.appendChild(script);
      }

      window.dataLayer = window.dataLayer || [];
      window.gtag = function gtag(...args: unknown[]) {
        window.dataLayer?.push(args);
      };
      window.gtag("js", new Date());
      window.gtag("config", gaMeasurementId, { anonymize_ip: true, send_page_view: false });
      window.gtag("event", "view_pricing", {
        page_location: window.location.href,
      });
    } catch {
      // Tracking error never interrupts user flow
    }
  }, [consent, gaMeasurementId]);

  if (!gaMeasurementId || consent !== "pending") {
    return null;
  }

  function handleDecision(choice: "accepted" | "declined") {
    try {
      window.localStorage.setItem(COOKIE_CONSENT_KEY, choice);
    } catch {
      // Ignore storage error
    }
    setConsent(choice);
  }

  return (
    <aside
      aria-label="Thông báo cookie đo lường"
      className="fixed bottom-4 right-4 left-4 sm:left-auto sm:max-w-md z-50 bg-white border border-slate-200 rounded-2xl p-4 shadow-xl flex flex-col gap-3"
    >
      <p className="text-xs text-slate-700 leading-relaxed">
        Trang này dùng cookie đo lường ẩn danh để cải thiện bảng giá. Dữ liệu chỉ được thu thập khi
        bạn đồng ý.
      </p>
      <div className="flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => handleDecision("declined")}
          className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
        >
          Từ chối
        </button>
        <button
          type="button"
          onClick={() => handleDecision("accepted")}
          className="px-4 py-2 rounded-xl text-xs font-bold text-white cursor-pointer"
          style={{ backgroundColor: "#0A2969" }}
        >
          Đồng ý
        </button>
      </div>
    </aside>
  );
}
