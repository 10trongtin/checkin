"use client";

import React, { useEffect, useState, Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";

function ResetPasswordForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get("token") || "";
  const modeParam = searchParams.get("mode") === "invite" ? "invite" : "reset";
  const isTrial = searchParams.get("trial") === "1";

  const [checking, setChecking] = useState(true);
  const [tokenValid, setTokenValid] = useState(false);
  const [resolvedMode, setResolvedMode] = useState<"invite" | "reset">(modeParam);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!token) {
      setTokenValid(false);
      setChecking(false);
      return;
    }

    fetch(`/api/auth/reset-password?token=${encodeURIComponent(token)}`)
      .then((res) => res.json())
      .then((json) => {
        setTokenValid(Boolean(json?.valid));
        if (json?.mode === "invite" || json?.mode === "reset") {
          setResolvedMode(json.mode);
        }
      })
      .catch(() => setTokenValid(false))
      .finally(() => setChecking(false));
  }, [token]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (newPassword !== confirmPassword) {
      setError("Hai lần nhập mật khẩu mới không khớp.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, newPassword, mode: resolvedMode }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error?.message || "Không thể đặt mật khẩu.");
        if (json.error?.code === "RESET_TOKEN_INVALID") {
          setTokenValid(false);
        }
        return;
      }

      setDone(true);
      setTimeout(() => {
        router.push(isTrial ? "/login?redirect=%2Fadmin%2Fguide" : "/login");
      }, 1500);
    } catch {
      setError("Không thể kết nối máy chủ.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="min-h-screen bg-slate-50 flex items-center justify-center p-4"
      style={{ fontFamily: "'Be Vietnam Pro', system-ui, -apple-system, sans-serif" }}
    >
      <div className="w-full max-w-md bg-white rounded-3xl p-8 shadow-lg border border-slate-200/80 space-y-6">
        <div className="text-center space-y-2">
          <div
            className="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center text-white font-black text-lg shadow-sm"
            style={{ backgroundColor: "#0A2969" }}
          >
            P
          </div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">
            {resolvedMode === "invite" ? "Đặt mật khẩu kích hoạt" : "Đặt lại mật khẩu mới"}
          </h1>
          <p className="text-xs text-slate-500">
            {isTrial
              ? "Đặt mật khẩu cho tài khoản dùng thử để mở Hướng dẫn nhanh và sự kiện mẫu."
              : "Tối thiểu 10 ký tự, gồm ít nhất 1 chữ hoa, 1 chữ thường và 1 chữ số."}
          </p>
        </div>

        {checking ? (
          <div className="py-8 text-center text-sm text-slate-500">
            Đang kiểm tra liên kết…
          </div>
        ) : !tokenValid && !done ? (
          <div className="space-y-4">
            <div
              role="alert"
              className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium leading-relaxed"
            >
              Link đã hết hạn hoặc đã được sử dụng, hãy yêu cầu link mới.
            </div>
            <div className="flex flex-col gap-2 text-center">
              <Link
                href="/forgot-password"
                className="w-full py-2.5 rounded-xl text-xs font-bold text-white"
                style={{ backgroundColor: "#0A2969" }}
              >
                Yêu cầu link đặt lại mật khẩu mới
              </Link>
              <Link href="/login" className="text-xs font-semibold text-slate-600 hover:underline">
                Về trang đăng nhập
              </Link>
            </div>
          </div>
        ) : done ? (
          <div className="space-y-4 text-center">
            <div
              role="status"
              className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold"
            >
              {resolvedMode === "invite"
                ? "Kích hoạt tài khoản và đặt mật khẩu thành công! Đang chuyển sang trang đăng nhập…"
                : "Đặt lại mật khẩu thành công! Tất cả phiên cũ đã được đăng xuất."}
            </div>
            <Link
              href={isTrial ? "/login?redirect=%2Fadmin%2Fguide" : "/login"}
              className="inline-block text-xs font-bold text-blue-900 underline"
            >
              Đăng nhập ngay
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div
                role="alert"
                className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium"
              >
                {error}
              </div>
            )}

            <div>
              <label htmlFor="new-pw" className="block text-xs font-bold text-slate-700 mb-1">
                Mật khẩu mới
              </label>
              <input
                id="new-pw"
                type="password"
                required
                minLength={10}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Ít nhất 10 ký tự (Hoa, thường, số)"
                className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-blue-900"
              />
            </div>

            <div>
              <label htmlFor="confirm-pw" className="block text-xs font-bold text-slate-700 mb-1">
                Nhập lại mật khẩu mới
              </label>
              <input
                id="confirm-pw"
                type="password"
                required
                minLength={10}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Nhập lại mật khẩu mới"
                className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-blue-900"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full h-11 rounded-xl font-bold text-sm text-white shadow-sm transition-opacity hover:opacity-95 disabled:opacity-50 cursor-pointer"
              style={{ backgroundColor: "#0A2969" }}
            >
              {submitting ? "Đang lưu mật khẩu…" : "Xác nhận đặt mật khẩu"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-slate-50" />}>
      <ResetPasswordForm />
    </Suspense>
  );
}
