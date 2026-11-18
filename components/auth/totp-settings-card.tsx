"use client";

import React, { useState } from "react";

interface TotpSettingsCardProps {
  role: string;
  initialEnabled: boolean;
  requiresSetupImmediately?: boolean;
  inGracePeriod?: boolean;
  graceEndsAt?: string | null;
  onStatusChanged?: (enabled: boolean) => void;
}

export function TotpSettingsCard({
  role,
  initialEnabled,
  requiresSetupImmediately,
  inGracePeriod,
  graceEndsAt,
  onStatusChanged,
}: TotpSettingsCardProps) {
  const [enabled, setEnabled] = useState(initialEnabled);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [setupData, setSetupData] = useState<{
    qrDataUrl: string;
    manualSecret: string;
    backupCodes: string[];
  } | null>(null);
  const [verifyCode, setVerifyCode] = useState("");

  const [showDisable, setShowDisable] = useState(false);
  const [disablePassword, setDisablePassword] = useState("");
  const [disableCode, setDisableCode] = useState("");

  async function handleStartSetup() {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/auth/totp/setup", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || "Không khởi tạo được 2FA");
      setSetupData({
        qrDataUrl: data.qrDataUrl,
        manualSecret: data.manualSecret,
        backupCodes: data.backupCodes || [],
      });
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleVerifySetup(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/totp/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: verifyCode.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || "Mã xác thực không đúng");
      setEnabled(true);
      setSetupData(null);
      setVerifyCode("");
      setNotice("Đã bật xác thực 2 lớp (2FA) thành công. Mã dự phòng chỉ hiển thị 1 lần lúc cài đặt.");
      onStatusChanged?.(true);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleDisable(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/auth/totp/disable", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          password: disablePassword,
          code: disableCode.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || "Không tắt được 2FA");
      setEnabled(false);
      setShowDisable(false);
      setDisablePassword("");
      setDisableCode("");
      setNotice(
        role === "SUPER_ADMIN"
          ? "Đã tắt 2FA. Lưu ý: Super Admin bắt buộc phải bật lại 2FA trước khi tiếp tục sử dụng console."
          : "Đã tắt xác thực 2 lớp (2FA)."
      );
      onStatusChanged?.(false);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      data-testid="totp-settings-card"
      className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            Xác thực 2 lớp (2FA — App Authenticator)
          </h2>
          <p className="text-xs text-slate-500">
            {role === "SUPER_ADMIN"
              ? "Bắt buộc đối với tài khoản Super Admin để bảo vệ dữ liệu toàn nền tảng."
              : "Tuỳ chọn nâng cao bảo mật khi đăng nhập bằng Google Authenticator / Microsoft Authenticator."}
          </p>
        </div>
        <span
          className={`px-2.5 py-1 rounded-full text-xs font-bold ${
            enabled ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"
          }`}
        >
          {enabled ? "Đã bật 2FA" : "Chưa bật 2FA"}
        </span>
      </div>

      {!enabled && role === "SUPER_ADMIN" && (requiresSetupImmediately || inGracePeriod) && (
        <div
          role="alert"
          className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-xs font-medium"
        >
          {requiresSetupImmediately
            ? "Bắt buộc bật 2FA ngay: Bạn cần quét mã QR và xác minh mã 6 số bên dưới trước khi vào Super Admin Console."
            : `Tài khoản Super Admin cần bật 2FA trước ${graceEndsAt ? new Date(graceEndsAt).toLocaleDateString("vi-VN") : "7 ngày"} (ân hạn).`}
        </div>
      )}

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium">
          {error}
        </div>
      )}
      {notice && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-medium">
          {notice}
        </div>
      )}

      {!enabled && !setupData && (
        <button
          type="button"
          disabled={busy}
          onClick={handleStartSetup}
          className="px-4 py-2.5 rounded-xl text-xs font-bold text-white cursor-pointer disabled:opacity-50"
          style={{ backgroundColor: "#0A2969" }}
        >
          {busy ? "Đang tạo mã QR…" : "Bật xác thực 2 lớp (2FA)"}
        </button>
      )}

      {!enabled && setupData && (
        <div className="space-y-4 p-4 rounded-xl bg-slate-50 border border-slate-200">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
            <div className="flex flex-col items-center gap-2 bg-white p-4 rounded-xl border border-slate-200">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={setupData.qrDataUrl} alt="QR Code 2FA" className="w-44 h-44" />
              <div className="text-[11px] text-slate-500 text-center">
                Quét mã bằng Google Authenticator hoặc Microsoft Authenticator
              </div>
              <div className="text-[11px] font-mono bg-slate-100 px-2.5 py-1 rounded text-slate-800 break-all">
                {setupData.manualSecret}
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-bold text-slate-900">
                10 mã dự phòng (chỉ hiển thị 1 lần duy nhất):
              </div>
              <p className="text-[11px] text-slate-600">
                Lưu lại các mã này ở nơi an toàn để đăng nhập nếu mất điện thoại. Mỗi mã chỉ dùng 1 lần.
              </p>
              <div className="grid grid-cols-2 gap-1.5 font-mono text-xs bg-white p-3 rounded-xl border border-slate-200">
                {setupData.backupCodes.map((c) => (
                  <div key={c} className="px-2 py-1 rounded bg-slate-50 text-slate-800 text-center">
                    {c}
                  </div>
                ))}
              </div>
            </div>
          </div>

          <form onSubmit={handleVerifySetup} className="flex flex-wrap items-end gap-3 pt-2 border-t border-slate-200">
            <div className="flex-1 min-w-[200px]">
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Nhập mã 6 số từ app Authenticator để xác nhận *
              </label>
              <input
                type="text"
                inputMode="numeric"
                required
                value={verifyCode}
                onChange={(e) => setVerifyCode(e.target.value)}
                placeholder="VD: 123456"
                className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm font-mono bg-white"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="h-10 px-5 rounded-xl text-xs font-bold text-white cursor-pointer disabled:opacity-50"
              style={{ backgroundColor: "#0A2969" }}
            >
              {busy ? "Đang xác minh…" : "Xác minh & Kích hoạt 2FA"}
            </button>
          </form>
        </div>
      )}

      {enabled && (
        <div className="space-y-3">
          {!showDisable ? (
            <button
              type="button"
              onClick={() => setShowDisable(true)}
              className="px-3.5 py-2 rounded-xl border border-rose-200 text-xs font-semibold text-rose-700 hover:bg-rose-50 cursor-pointer"
            >
              Tắt 2FA (dùng khi đổi điện thoại)
            </button>
          ) : (
            <form
              onSubmit={handleDisable}
              className="p-4 rounded-xl bg-rose-50/50 border border-rose-200 space-y-3"
            >
              <div className="text-xs font-bold text-rose-900">
                Xác nhận tắt 2FA — nhập mật khẩu hiện tại và mã 2FA đang dùng
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="password"
                  required
                  value={disablePassword}
                  onChange={(e) => setDisablePassword(e.target.value)}
                  placeholder="Mật khẩu hiện tại"
                  className="h-9 px-3 rounded-lg border border-slate-300 text-xs bg-white"
                />
                <input
                  type="text"
                  required
                  value={disableCode}
                  onChange={(e) => setDisableCode(e.target.value)}
                  placeholder="Mã 6 số 2FA hoặc mã dự phòng"
                  className="h-9 px-3 rounded-lg border border-slate-300 text-xs font-mono bg-white"
                />
              </div>
              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-1.5 rounded-lg text-xs font-bold bg-rose-600 text-white cursor-pointer disabled:opacity-50"
                >
                  {busy ? "Đang tắt…" : "Xác nhận tắt 2FA"}
                </button>
                <button
                  type="button"
                  onClick={() => setShowDisable(false)}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-white border border-slate-200 cursor-pointer"
                >
                  Huỷ
                </button>
              </div>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
