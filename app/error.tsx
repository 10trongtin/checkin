"use client";

import React, { useEffect } from "react";
import Link from "next/link";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Log error to console without leaking to user interface (§18.2)
    console.error("[APPLICATION_ERROR]", error);
  }, [error]);

  return (
    <div
      className="min-h-screen bg-slate-50 flex items-center justify-center p-4 text-center"
      style={{
        fontFamily: "'Be Vietnam Pro', system-ui, -apple-system, sans-serif",
      }}
    >
      <div className="max-w-md w-full bg-white rounded-3xl p-8 sm:p-10 shadow-lg border border-slate-200/80 space-y-6">
        <div className="w-16 h-16 rounded-2xl mx-auto flex items-center justify-center font-bold text-2xl text-white bg-rose-600 shadow-md">
          !
        </div>

        <div className="space-y-2">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
            Đã xảy ra sự cố ngoài ý muốn
          </h1>
          <p className="text-sm text-slate-500 leading-relaxed">
            Hệ thống đang gặp sự cố tạm thời khi xử lý yêu cầu của bạn. Vui lòng thử tải lại trang hoặc quay về trang chủ.
          </p>
        </div>

        <div className="pt-2 space-y-3">
          <button
            type="button"
            onClick={() => reset()}
            className="inline-flex items-center justify-center w-full px-5 py-3 rounded-xl font-semibold text-white transition-opacity shadow-sm hover:opacity-95 cursor-pointer"
            style={{ backgroundColor: "#0A2969" }}
          >
            Thử lại thao tác
          </button>

          <Link
            href="/"
            className="inline-flex items-center justify-center w-full px-5 py-2.5 rounded-xl text-sm font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 transition-colors"
          >
            Quay về trang chủ
          </Link>
        </div>

        <div className="text-xs text-slate-400">
          Nếu sự cố vẫn tiếp diễn, vui lòng liên hệ Ban tổ chức để được hỗ trợ.
        </div>
      </div>
    </div>
  );
}
