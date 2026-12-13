"use client";

import React, { useState, Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawRedirect = searchParams.get("redirect") || "/admin/events";
  // Prevent open redirect: allow only internal paths starting with single '/'
  const safeRedirect =
    rawRedirect.startsWith("/") && !rawRedirect.startsWith("//")
      ? rawRedirect
      : "/admin/events";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [totpStep, setTotpStep] = useState(false);
  const [totpCode, setTotpCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          password,
          ...(totpStep && totpCode.trim() ? { totpCode: totpCode.trim() } : {}),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error?.message || "Đăng nhập không thành công");
        return;
      }

      if (data.requiresTotp) {
        setTotpStep(true);
        return;
      }

      if (data.user?.role === "SUPER_ADMIN") {
        if (!data.saasEnabled) {
          setError(
            "Tài khoản SUPER_ADMIN hợp lệ nhưng chế độ SaaS Console (/super) hiện đang tắt (SAAS_ENABLED != true) trên môi trường này."
          );
          return;
        }
        if (data.user?.mustChangePassword) {
          router.push("/profile?forceChangePassword=1");
          router.refresh();
          return;
        }
        if (data.totpStatus?.requiresSetupImmediately) {
          router.push("/profile?setup2fa=1");
          router.refresh();
          return;
        }
        router.push(safeRedirect.startsWith("/admin") ? "/super" : safeRedirect);
      } else if (data.user?.mustChangePassword) {
        router.push("/admin/profile?forceChangePassword=1");
      } else if (data.user?.role === "RECEPTIONIST" && safeRedirect === "/admin/events") {
        router.push("/admin/events");
      } else {
        router.push(safeRedirect);
      }
      router.refresh();
    } catch {
      setError("Không thể kết nối máy chủ. Vui lòng thử lại.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      className="min-h-screen bg-slate-50 flex items-center justify-center p-4"
      style={{
        fontFamily: "'Be Vietnam Pro', system-ui, -apple-system, sans-serif",
      }}
    >
      <div className="w-full max-w-md bg-white rounded-3xl p-8 shadow-lg border border-slate-200/80 space-y-6">
        <div className="text-center space-y-2">
          <div
            className="w-14 h-14 rounded-2xl mx-auto flex items-center justify-center text-white font-black text-xl shadow-md"
            style={{ backgroundColor: "#0A2969" }}
          >
            P
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Đăng nhập hệ thống
          </h1>
          <p className="text-xs text-slate-500">
            Cổng quản trị sự kiện &amp; quầy lễ tân Check-in sự kiện
          </p>
        </div>

        {error && (
          <div
            role="alert"
            aria-live="polite"
            className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="login-email"
              className="block text-xs font-bold text-slate-700 mb-1"
            >
              Email đăng nhập
            </label>
            <input
              id="login-email"
              name="email"
              type="email"
              autoComplete="email"
              spellCheck={false}
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@picity.vn…"
              className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-blue-900"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label
                htmlFor="login-password"
                className="block text-xs font-bold text-slate-700"
              >
                Mật khẩu
              </label>
              <Link
                href="/forgot-password"
                className="text-xs font-semibold text-blue-900 hover:underline"
              >
                Quên mật khẩu?
              </Link>
            </div>
            <input
              id="login-password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Nhập mật khẩu…"
              className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-blue-900"
            />
          </div>

          {totpStep && (
            <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 space-y-2">
              <label
                htmlFor="login-totp"
                className="block text-xs font-bold text-blue-950"
              >
                Mã xác thực 2 lớp (6 số từ app Authenticator hoặc mã dự phòng)
              </label>
              <input
                id="login-totp"
                name="totpCode"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                required
                autoFocus
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value)}
                placeholder="VD: 123456 hoặc ABCD-1234"
                className="w-full h-11 px-3.5 rounded-xl border border-blue-300 text-sm text-slate-900 bg-white font-mono tracking-wider focus:outline-none focus:ring-2 focus:ring-blue-900"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full h-11 rounded-xl font-bold text-sm text-white shadow-sm transition-opacity hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0A2969] focus-visible:ring-offset-2 disabled:opacity-50 cursor-pointer"
            style={{ backgroundColor: "#0A2969" }}
          >
            {loading ? "Đang đăng nhập…" : "Đăng nhập"}
          </button>
        </form>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-50 flex items-center justify-center text-xs text-slate-500">
          Đang tải trang đăng nhập…
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
