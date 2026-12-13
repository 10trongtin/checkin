"use client";

import React, { useEffect, useState } from "react";

const FONT_OPTIONS = [
  { key: "be-vietnam-pro", label: "Be Vietnam Pro (Mặc định)" },
  { key: "inter", label: "Inter" },
  { key: "montserrat", label: "Montserrat" },
  { key: "playfair-display", label: "Playfair Display" },
] as const;

const SYSTEM_DEFAULT_BRAND = {
  logoUrl: "",
  primaryColor: "#0A2969",
  secondaryColor: "#00D2D3",
  fontKey: "be-vietnam-pro",
};

export default function AdminBrandSettingsPage() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [tenantName, setTenantName] = useState("");

  const [logoUrl, setLogoUrl] = useState("");
  const [primaryColor, setPrimaryColor] = useState("#0A2969");
  const [secondaryColor, setSecondaryColor] = useState("#00D2D3");
  const [fontKey, setFontKey] = useState("be-vietnam-pro");

  async function loadBrand() {
    try {
      setLoading(true);
      setError(null);
      const res = await fetch("/api/admin/settings/brand");
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error?.message || "Không thể tải cấu hình thương hiệu");
      }

      setTenantName(data.tenantName || "");
      const bc = data.brandConfig || {};
      const resolved = data.resolvedBranding || {};
      setLogoUrl(bc.logoUrl || "");
      setPrimaryColor(bc.primaryColor || resolved.primaryColor || "#0A2969");
      setSecondaryColor(bc.secondaryColor || resolved.secondaryColor || "#00D2D3");
      setFontKey(bc.fontKey || resolved.fontKey || "be-vietnam-pro");
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadBrand();
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    try {
      setSaving(true);
      setError(null);
      setSuccess(null);

      const res = await fetch("/api/admin/settings/brand", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          logoUrl: logoUrl.trim() || null,
          primaryColor: primaryColor.trim() || null,
          secondaryColor: secondaryColor.trim() || null,
          fontKey,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error?.message || "Lỗi lưu cấu hình thương hiệu");
      }

      setSuccess("Đã lưu cấu hình thương hiệu mặc định cho toàn tổ chức.");
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  function handleResetDefault() {
    setLogoUrl(SYSTEM_DEFAULT_BRAND.logoUrl);
    setPrimaryColor(SYSTEM_DEFAULT_BRAND.primaryColor);
    setSecondaryColor(SYSTEM_DEFAULT_BRAND.secondaryColor);
    setFontKey(SYSTEM_DEFAULT_BRAND.fontKey);
  }

  if (loading) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-slate-500 text-xs">
        Đang tải cấu hình thương hiệu...
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="pb-6 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Thương hiệu tổ chức
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Thiết lập logo, bảng màu và font chữ mặc định cho{" "}
            <strong className="text-slate-700">{tenantName || "tổ chức"}</strong>. Từng sự kiện có thể
            ghi đè riêng ở Bước 1 của Wizard.
          </p>
        </div>
        <button
          type="button"
          onClick={handleResetDefault}
          className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-slate-100 text-slate-700 hover:bg-slate-200 cursor-pointer"
        >
          Khôi phục mặc định hệ thống
        </button>
      </div>

      {error && (
        <div
          role="alert"
          aria-live="polite"
          className="bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl p-4 text-xs font-medium"
        >
          {error}
        </div>
      )}

      {success && (
        <div
          role="status"
          aria-live="polite"
          className="bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-2xl p-4 text-xs font-bold"
        >
          ✓ {success}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <form
          onSubmit={handleSave}
          className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-5"
        >
          <div>
            <label htmlFor="brand-logo-url" className="block text-xs font-bold text-slate-700 mb-1">
              Đường dẫn Logo (URL HTTPS hoặc /assets/...)
            </label>
            <input
              id="brand-logo-url"
              type="text"
              placeholder="https://cdn.example.com/logo.png hoặc để trống"
              value={logoUrl}
              onChange={(e) => setLogoUrl(e.target.value)}
              className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-slate-200 font-mono"
            />
            <span className="block text-[11px] text-slate-400 mt-1">
              Logo hiển thị trên Hero trang đăng ký, trang vé QR và màn hình chào LCD.
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="brand-primary-color"
                className="block text-xs font-bold text-slate-700 mb-1"
              >
                Màu chính (Primary — Navy mặc định #0A2969)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  aria-label="Chọn màu chính"
                  value={/^#[0-9A-Fa-f]{6}$/.test(primaryColor) ? primaryColor : "#0A2969"}
                  onChange={(e) => setPrimaryColor(e.target.value.toUpperCase())}
                  className="w-11 h-10 rounded-lg border border-slate-200 cursor-pointer shrink-0"
                />
                <input
                  id="brand-primary-color"
                  type="text"
                  maxLength={7}
                  value={primaryColor}
                  onChange={(e) => setPrimaryColor(e.target.value.toUpperCase())}
                  placeholder="#0A2969"
                  className="flex-1 px-3 py-2.5 text-xs rounded-xl border border-slate-200 font-mono uppercase"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="brand-secondary-color"
                className="block text-xs font-bold text-slate-700 mb-1"
              >
                Màu điểm nhấn (Secondary — Cyan mặc định #00D2D3)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  aria-label="Chọn màu phụ"
                  value={/^#[0-9A-Fa-f]{6}$/.test(secondaryColor) ? secondaryColor : "#00D2D3"}
                  onChange={(e) => setSecondaryColor(e.target.value.toUpperCase())}
                  className="w-11 h-10 rounded-lg border border-slate-200 cursor-pointer shrink-0"
                />
                <input
                  id="brand-secondary-color"
                  type="text"
                  maxLength={7}
                  value={secondaryColor}
                  onChange={(e) => setSecondaryColor(e.target.value.toUpperCase())}
                  placeholder="#00D2D3"
                  className="flex-1 px-3 py-2.5 text-xs rounded-xl border border-slate-200 font-mono uppercase"
                />
              </div>
            </div>
          </div>

          <div>
            <label htmlFor="brand-font-key" className="block text-xs font-bold text-slate-700 mb-1">
              Bộ font chữ hiển thị trang công khai
            </label>
            <select
              id="brand-font-key"
              value={fontKey}
              onChange={(e) => setFontKey(e.target.value)}
              className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-slate-200 bg-white"
            >
              {FONT_OPTIONS.map((f) => (
                <option key={f.key} value={f.key}>
                  {f.label}
                </option>
              ))}
            </select>
          </div>

          <div className="pt-4 border-t border-slate-100 flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="px-6 py-2.5 rounded-xl text-xs font-bold text-white shadow-xs cursor-pointer disabled:opacity-50"
              style={{ backgroundColor: "#0A2969" }}
            >
              {saving ? "Đang lưu..." : "Lưu cấu hình thương hiệu"}
            </button>
          </div>
        </form>

        {/* Live Preview */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
          <div className="text-xs font-bold text-slate-800">Xem trước giao diện khách</div>
          <div
            className="rounded-xl p-5 text-white text-center space-y-3"
            style={{
              backgroundColor: /^#[0-9A-Fa-f]{6}$/.test(primaryColor) ? primaryColor : "#0A2969",
            }}
          >
            {logoUrl ? (
              <div className="flex justify-center">
                <img
                  src={logoUrl}
                  alt="Xem trước logo"
                  className="h-9 w-auto object-contain bg-white/90 px-2 py-1 rounded-lg"
                />
              </div>
            ) : (
              <div className="text-[11px] font-bold tracking-widest uppercase opacity-80">
                LOGO TỔ CHỨC
              </div>
            )}
            <div className="text-sm font-extrabold leading-snug">
              Sự kiện mẫu của {tenantName || "ban tổ chức"}
            </div>
            <div className="text-[11px] opacity-85">09:00 • Trung tâm Hội nghị</div>
            <span
              className="inline-block px-4 py-2 rounded-lg text-[11px] font-bold text-slate-900 shadow-xs"
              style={{
                backgroundColor: /^#[0-9A-Fa-f]{6}$/.test(secondaryColor)
                  ? secondaryColor
                  : "#00D2D3",
              }}
            >
              Đăng ký tham dự ngay
            </span>
          </div>
          <p className="text-[11px] text-slate-500 leading-relaxed">
            Font chữ: <span className="font-mono font-semibold text-slate-700">{fontKey}</span>. Các
            sự kiện không thiết lập ghi đè sẽ tự động sử dụng bộ thương hiệu này.
          </p>
        </div>
      </div>
    </div>
  );
}
