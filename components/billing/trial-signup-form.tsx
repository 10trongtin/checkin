"use client";

import React, { useState } from "react";
import Link from "next/link";
import { readStoredFirstTouchUtm } from "./cookie-consent-gtag";

/**
 * Public Trial Signup Form (§4.1, §4.3, Appendix E.2).
 * - No password field (password is set after email verification via Supabase Auth invite flow).
 * - Single unchecked consent checkbox (§4.3).
 * - Always displays neutral confirmation message on 200 to prevent email enumeration.
 */
export function TrialSignupForm({ trialDays }: { trialDays: number }) {
  const [companyName, setCompanyName] = useState("");
  const [contactName, setContactName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [consentAccepted, setConsentAccepted] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submittedMessage, setSubmittedMessage] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMessage(null);

    if (!consentAccepted) {
      setErrorMessage("Vui lòng đồng ý với Điều khoản sử dụng và Chính sách bảo mật trước khi tiếp tục.");
      return;
    }

    setSubmitting(true);
    try {
      const utm = readStoredFirstTouchUtm();
      const res = await fetch("/api/public/trial-signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyName: companyName.trim(),
          contactName: contactName.trim(),
          phone: phone.trim(),
          email: email.trim(),
          consentAccepted,
          ...(utm?.utmSource ? { utmSource: utm.utmSource } : {}),
          ...(utm?.utmMedium ? { utmMedium: utm.utmMedium } : {}),
          ...(utm?.utmCampaign ? { utmCampaign: utm.utmCampaign } : {}),
        }),
      });

      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMessage(
          json?.error?.message || "Không thể gửi yêu cầu đăng ký dùng thử lúc này. Vui lòng thử lại."
        );
        return;
      }

      setSubmittedMessage(
        json?.message || "Nếu email hợp lệ, bạn sẽ nhận được email xác thực trong vài phút."
      );
    } catch {
      setErrorMessage("Không thể kết nối máy chủ. Vui lòng kiểm tra mạng và thử lại.");
    } finally {
      setSubmitting(false);
    }
  }

  if (submittedMessage) {
    return (
      <div className="bg-white rounded-3xl border border-slate-200 p-8 shadow-sm space-y-5 text-center">
        <div
          className="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center text-white font-extrabold text-lg"
          style={{ backgroundColor: "#0A2969" }}
        >
          ✓
        </div>
        <h1 className="text-xl font-bold text-slate-900">Kiểm tra hộp thư của bạn</h1>
        <p className="text-sm text-slate-700 leading-relaxed">{submittedMessage}</p>
        <p className="text-xs text-slate-500">
          Liên kết xác thực có hiệu lực trong 24 giờ. Nếu chưa thấy email, hãy kiểm tra thư mục
          Quảng cáo hoặc Thư rác.
        </p>
        <div className="pt-2 flex justify-center gap-3">
          <Link
            href="/pricing"
            className="px-4 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Xem lại bảng giá
          </Link>
          <Link
            href="/login"
            className="px-4 py-2.5 rounded-xl text-xs font-bold text-white"
            style={{ backgroundColor: "#0A2969" }}
          >
            Đăng nhập
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-3xl border border-slate-200 p-6 sm:p-8 shadow-sm space-y-6">
      <div className="space-y-2 text-center">
        <div
          className="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center text-white font-black text-lg"
          style={{ backgroundColor: "#0A2969" }}
        >
          P
        </div>
        <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
          Dùng thử miễn phí {trialDays} ngày
        </h1>
        <p className="text-xs sm:text-sm text-slate-600">
          Không cần thẻ, không tự động trừ tiền. Tạo sự kiện mẫu sẵn sàng ngay sau khi xác thực email.
        </p>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium"
        >
          {errorMessage}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="trial-company" className="block text-xs font-bold text-slate-700 mb-1">
            Tên công ty / tổ chức *
          </label>
          <input
            id="trial-company"
            type="text"
            required
            minLength={2}
            maxLength={120}
            value={companyName}
            onChange={(e) => setCompanyName(e.target.value)}
            placeholder="Ví dụ: Công ty BĐS Minh Phát"
            className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-blue-900"
          />
        </div>

        <div>
          <label htmlFor="trial-contact" className="block text-xs font-bold text-slate-700 mb-1">
            Tên người liên hệ *
          </label>
          <input
            id="trial-contact"
            type="text"
            required
            minLength={2}
            maxLength={100}
            value={contactName}
            onChange={(e) => setContactName(e.target.value)}
            placeholder="Nguyễn Văn An"
            className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-blue-900"
          />
        </div>

        <div>
          <label htmlFor="trial-phone" className="block text-xs font-bold text-slate-700 mb-1">
            Số điện thoại *
          </label>
          <input
            id="trial-phone"
            type="tel"
            required
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="0901234567"
            className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-blue-900"
          />
        </div>

        <div>
          <label htmlFor="trial-email" className="block text-xs font-bold text-slate-700 mb-1">
            Email công việc *
          </label>
          <input
            id="trial-email"
            type="email"
            required
            maxLength={120}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="ten@congty.vn"
            className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-blue-900"
          />
        </div>

        <label className="flex items-start gap-2.5 text-xs text-slate-700 leading-relaxed cursor-pointer pt-1">
          <input
            type="checkbox"
            checked={consentAccepted}
            onChange={(e) => setConsentAccepted(e.target.checked)}
            className="mt-0.5 w-4 h-4 rounded border-slate-300 accent-[#0A2969]"
          />
          <span>
            Tôi đồng ý với{" "}
            <Link href="/terms" target="_blank" className="font-semibold underline text-blue-900">
              Điều khoản sử dụng
            </Link>{" "}
            và{" "}
            <Link href="/privacy" target="_blank" className="font-semibold underline text-blue-900">
              Chính sách bảo mật
            </Link>{" "}
            của dịch vụ.
          </span>
        </label>

        <button
          type="submit"
          disabled={submitting || !consentAccepted}
          className="w-full h-12 rounded-xl font-bold text-sm text-white shadow-sm transition-opacity hover:opacity-95 disabled:opacity-50 cursor-pointer"
          style={{ backgroundColor: "#0A2969" }}
        >
          {submitting ? "Đang gửi yêu cầu…" : `Dùng thử ${trialDays} ngày miễn phí`}
        </button>
      </form>

      <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
        <Link href="/pricing" className="hover:text-slate-800">
          Quay lại bảng giá
        </Link>
        <Link href="/login" className="font-semibold hover:text-slate-800">
          Đã có tài khoản? Đăng nhập
        </Link>
      </div>
    </div>
  );
}
