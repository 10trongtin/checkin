"use client";

import React, { useEffect, useState, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";

function VerifyEmailInner() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token") || "";
  const [status, setStatus] = useState<"loading" | "success" | "error">("loading");
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!token) {
      setStatus("error");
      setMessage("Thiếu mã xác minh email.");
      return;
    }

    fetch("/api/auth/verify-email-change", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    })
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) {
          throw new Error(json.error?.message || "Liên kết xác minh không hợp lệ.");
        }
        setStatus("success");
        setMessage(`Đã cập nhật email đăng nhập thành ${json.email}. Vui lòng đăng nhập lại bằng email mới.`);
      })
      .catch((err: any) => {
        setStatus("error");
        setMessage(err.message || "Không thể xác minh email.");
      });
  }, [token]);

  return (
    <div
      className="min-h-screen bg-slate-50 flex items-center justify-center p-4"
      style={{ fontFamily: "'Be Vietnam Pro', system-ui, -apple-system, sans-serif" }}
    >
      <div className="w-full max-w-md bg-white rounded-3xl p-8 shadow-lg border border-slate-200/80 space-y-5 text-center">
        <div
          className="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center text-white font-black text-lg"
          style={{ backgroundColor: "#0A2969" }}
        >
          P
        </div>
        <h1 className="text-xl font-bold text-slate-900">Xác minh thay đổi email</h1>
        {status === "loading" && <p className="text-sm text-slate-500">Đang xử lý xác minh…</p>}
        {status === "success" && (
          <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-medium">
            {message}
          </div>
        )}
        {status === "error" && (
          <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium">
            {message}
          </div>
        )}
        <Link
          href="/login"
          className="inline-flex items-center justify-center px-5 py-2.5 rounded-xl text-xs font-bold text-white"
          style={{ backgroundColor: "#0A2969" }}
        >
          Về trang đăng nhập
        </Link>
      </div>
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-slate-50" />}>
      <VerifyEmailInner />
    </Suspense>
  );
}
