"use client";

import React, { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";

function UnsubscribeContent() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token") || "";
  const [submitting, setSubmitting] = useState(false);
  const [doneMessage, setDoneMessage] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleConfirm() {
    if (!token) {
      setErrorMsg("Thiếu mã xác nhận trong liên kết.");
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/public/email-unsubscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error?.message || "Không thể xác nhận dừng nhận thư.");
      }
      setDoneMessage(data.message);
    } catch (err: any) {
      setErrorMsg(err?.message || "Đã xảy ra lỗi, vui lòng thử lại.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
        <div className="w-10 h-10 rounded-xl bg-[#0A2969] text-white font-bold flex items-center justify-center text-sm">
          Mail
        </div>
        <h1 className="text-lg font-bold text-slate-900">Dừng nhận thư thông báo sự kiện</h1>
        <p className="text-xs text-slate-600 leading-relaxed">
          Nếu bạn không đăng ký tham dự sự kiện này hoặc không muốn tiếp tục nhận thêm thư mời /
          nhắc lịch từ Ban tổ chức, hãy bấm nút bên dưới để xác nhận.
        </p>

        {errorMsg && (
          <div role="alert" className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800">
            {errorMsg}
          </div>
        )}

        {doneMessage ? (
          <div role="status" className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 text-xs text-emerald-900 font-semibold">
            ✓ {doneMessage}
          </div>
        ) : (
          <button
            type="button"
            disabled={submitting || !token}
            onClick={handleConfirm}
            className="w-full py-2.5 px-4 rounded-xl text-xs font-bold text-white cursor-pointer disabled:opacity-50"
            style={{ backgroundColor: "#0A2969" }}
          >
            {submitting ? "Đang xác nhận…" : "Xác nhận dừng nhận thư"}
          </button>
        )}
      </div>
    </div>
  );
}

export default function EmailUnsubscribePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4 text-xs text-slate-500">
          Đang tải…
        </div>
      }
    >
      <UnsubscribeContent />
    </Suspense>
  );
}
