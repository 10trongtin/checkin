import React from "react";
import Link from "next/link";

export default function NotFound() {
  return (
    <div
      className="min-h-screen bg-slate-50 flex items-center justify-center p-4 text-center"
      style={{
        fontFamily: "'Be Vietnam Pro', system-ui, -apple-system, sans-serif",
      }}
    >
      <div className="max-w-md w-full bg-white rounded-3xl p-8 sm:p-10 shadow-lg border border-slate-200/80 space-y-6">
        <div
          className="w-16 h-16 rounded-2xl mx-auto flex items-center justify-center font-bold text-2xl text-white shadow-md"
          style={{ backgroundColor: "#0A2969" }}
        >
          404
        </div>

        <div className="space-y-2">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
            Không tìm thấy trang yêu cầu
          </h1>
          <p className="text-sm text-slate-500 leading-relaxed">
            Đường dẫn bạn vừa truy cập không tồn tại hoặc đã được thay đổi. Vui lòng kiểm tra lại liên kết.
          </p>
        </div>

        <div className="pt-2">
          <Link
            href="/"
            className="inline-flex items-center justify-center w-full px-5 py-3 rounded-xl font-semibold text-white transition-opacity shadow-sm hover:opacity-95"
            style={{ backgroundColor: "#0A2969" }}
          >
            Quay về trang chủ
          </Link>
        </div>

        <div className="text-xs text-slate-400">
          Hệ thống quản lý check-in sự kiện Picity
        </div>
      </div>
    </div>
  );
}
