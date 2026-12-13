import React from "react";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Tạm dừng | Check-in sự kiện",
  robots: { index: false, follow: false },
};

/**
 * Neutral suspended state page (§17.8).
 * Never discloses internal suspension reasons.
 */
export default function SuspendedPage() {
  return (
    <main
      className="min-h-screen bg-slate-50 flex items-center justify-center p-6 text-slate-900"
      style={{ fontFamily: "'Be Vietnam Pro', system-ui, -apple-system, sans-serif" }}
    >
      <div className="w-full max-w-md bg-white rounded-3xl border border-slate-200 shadow-sm p-8 text-center space-y-4">
        <div
          className="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center text-white font-bold text-lg"
          style={{ backgroundColor: "#0A2969" }}
        >
          P
        </div>
        <h1 className="text-xl font-bold text-slate-900">Tạm dừng</h1>
        <p className="text-sm text-slate-600 leading-relaxed">
          Trang sự kiện hiện đang tạm dừng tiếp nhận truy cập. Vui lòng liên hệ Ban Tổ Chức để được hỗ trợ thêm.
        </p>
      </div>
    </main>
  );
}
