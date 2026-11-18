"use client";

import React, { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";

interface EmbedResponse {
  event: {
    id: string;
    slug: string;
    name: string;
  };
  canEdit: boolean;
  embedFormEnabled?: boolean;
  featureLocked?: boolean;
  upgradeUrl?: string | null;
  embedConfig: {
    enabled: boolean;
    allowedOrigins: string[];
  };
  embedUrl: string;
  embedOrigin: string;
  iframeSnippet: string;
  scriptSnippet: string;
  listenerSnippet: string;
  usesSubdomain: boolean;
  usesCustomDomain: boolean;
}

const MAX_ORIGINS = 10;

export default function EventEmbedPage() {
  const params = useParams();
  const eventId = params.id as string;

  const [data, setData] = useState<EmbedResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [enabled, setEnabled] = useState(false);
  const [originsText, setOriginsText] = useState("");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [previewDevice, setPreviewDevice] = useState<"desktop" | "mobile">("desktop");
  const [previewVersion, setPreviewVersion] = useState(0);
  const [lastPreviewSignal, setLastPreviewSignal] = useState<string | null>(null);
  const [showPartnerGuide, setShowPartnerGuide] = useState(false);

  const loadConfig = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await fetch(`/api/admin/events/${eventId}/embed`);
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error?.message || "Không thể tải cấu hình nhúng form");
      }
      setData(json);
      setEnabled(Boolean(json.embedConfig?.enabled));
      setOriginsText(
        Array.isArray(json.embedConfig?.allowedOrigins)
          ? json.embedConfig.allowedOrigins.join("\n")
          : ""
      );
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [eventId]);

  useEffect(() => {
    loadConfig();
  }, [loadConfig]);

  // Listen to signals from the Preview frame so Admin can observe live height & conversion notifications
  useEffect(() => {
    if (!data?.embedOrigin) return;
    const handler = (event: MessageEvent) => {
      if (event.origin !== window.location.origin && event.origin !== data.embedOrigin) {
        return;
      }
      const d = event.data;
      if (!d || typeof d.type !== "string" || !d.type.startsWith("picity:")) return;
      if (d.type === "picity:embed:ready") {
        setLastPreviewSignal("Form xem trước đã sẵn sàng.");
      } else if (d.type === "picity:embed:height" && typeof d.height === "number") {
        setLastPreviewSignal(`Chiều cao nội dung hiện tại: ${Math.round(d.height)}px`);
      } else if (d.type === "picity:registration:submitted") {
        setLastPreviewSignal(
          `Đã ghi nhận thông báo hoàn tất đăng ký (${d.outcome || "REGISTERED"}) — không kèm dữ liệu cá nhân.`
        );
      }
    };
    window.addEventListener("message", handler);
    return () => window.removeEventListener("message", handler);
  }, [data?.embedOrigin]);

  const parsedLines = originsText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!data?.canEdit) return;
    setError(null);
    setNotice(null);

    if (parsedLines.length > MAX_ORIGINS) {
      setError(`Tối đa ${MAX_ORIGINS} trang web được phép nhúng cho mỗi sự kiện.`);
      return;
    }

    if (enabled && parsedLines.length === 0) {
      setError("Vui lòng nhập ít nhất 1 trang web được phép nhúng trước khi bật tính năng này.");
      return;
    }

    try {
      setSaving(true);
      const res = await fetch(`/api/admin/events/${eventId}/embed`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enabled,
          allowedOrigins: parsedLines,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error?.message || "Không thể lưu cấu hình nhúng form");
      }

      setData(json);
      setEnabled(Boolean(json.embedConfig?.enabled));
      setOriginsText(
        Array.isArray(json.embedConfig?.allowedOrigins)
          ? json.embedConfig.allowedOrigins.join("\n")
          : ""
      );
      setPreviewVersion((v) => v + 1);
      setNotice("Đã lưu cấu hình nhúng form. Thay đổi có hiệu lực ngay lập tức.");
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleCopy(key: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      setCopiedKey(null);
    }
  }

  if (loading) {
    return (
      <div className="p-8 text-center text-sm text-slate-500">
        Đang tải cấu hình nhúng form...
      </div>
    );
  }

  if (!data) {
    return (
      <div className="p-8 max-w-2xl mx-auto">
        <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl p-6 text-sm">
          {error || "Không tìm thấy thông tin cấu hình nhúng của sự kiện."}
        </div>
      </div>
    );
  }

  const savedEnabled = Boolean(data.embedConfig.enabled && data.embedConfig.allowedOrigins.length > 0);

  return (
    <div className="max-w-5xl mx-auto space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200 shadow-xs">
        <div>
          <div className="flex items-center space-x-2 text-xs text-slate-500 mb-1">
            <Link href={`/admin/events/${eventId}/dashboard`} className="hover:text-slate-900 font-medium">
              ← Bảng điều khiển sự kiện
            </Link>
            <span>/</span>
            <span className="font-semibold text-slate-800">Nhúng form</span>
          </div>
          <h1 className="text-xl font-bold text-slate-900">
            Nhúng form vào trang web khác — {data.event.name}
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Cho phép khách hàng đăng ký trực tiếp ngay trên landing page hoặc trang web dự án của bạn.
          </p>
        </div>

        <span
          className={`inline-flex items-center px-3 py-1.5 rounded-full text-xs font-bold border self-start ${
            savedEnabled
              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
              : "bg-slate-100 text-slate-600 border-slate-200"
          }`}
        >
          <span
            className={`w-2 h-2 rounded-full mr-2 ${
              savedEnabled ? "bg-emerald-500" : "bg-slate-400"
            }`}
          />
          {savedEnabled ? "Đang bật nhúng" : "Đang tắt nhúng"}
        </span>
      </div>

      {data.featureLocked && (
        <div
          data-testid="embed-plan-locked-banner"
          role="alert"
          className="bg-amber-50 border border-amber-300 text-amber-950 px-5 py-4 rounded-2xl text-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
        >
          <div className="space-y-1">
            <div className="font-bold">
              Tính năng Nhúng form vào website dành cho gói Nâng cao
            </div>
            <p className="text-[11px] text-amber-900">
              Cấu hình đã lưu (nếu có) vẫn được giữ nguyên. Nâng cấp gói để bật hoặc chỉnh sửa danh sách website được phép nhúng.
            </p>
          </div>
          <Link
            href={data.upgradeUrl || "/checkout"}
            className="inline-flex items-center justify-center px-4 py-2 rounded-xl text-xs font-bold text-white shrink-0"
            style={{ backgroundColor: "#0A2969" }}
          >
            Nâng cấp để dùng →
          </Link>
        </div>
      )}

      {data.embedFormEnabled === false && (
        <div
          data-testid="embed-feature-disabled-banner"
          role="alert"
          className="bg-amber-50 border border-amber-300 text-amber-950 px-5 py-4 rounded-2xl text-xs space-y-1"
        >
          <div className="font-bold">
            Tính năng Nhúng biểu mẫu đang tắt cho tổ chức này bởi Quản trị nền tảng
          </div>
          <p className="text-[11px] text-amber-900">
            Cấu hình nhúng hiện tại được giữ nguyên nhưng khung nhúng trên website ngoài đang tạm khoá. Vui lòng liên hệ Quản trị viên nền tảng (Super Admin) để bật lại cờ <code>embedFormEnabled</code>.
          </p>
        </div>
      )}

      {error && (
        <div
          role="alert"
          aria-live="polite"
          className="bg-rose-50 border border-rose-200 text-rose-800 px-4 py-3 rounded-xl text-xs font-medium"
        >
          {error}
        </div>
      )}

      {notice && (
        <div
          role="status"
          aria-live="polite"
          className="bg-emerald-50 border border-emerald-200 text-emerald-800 px-4 py-3 rounded-xl text-xs font-medium"
        >
          {notice}
        </div>
      )}

      {/* Configuration Form (§26.1, §26.7) */}
      <form
        onSubmit={handleSave}
        className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-5"
      >
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <label htmlFor="embed-enabled-toggle" className="text-sm font-bold text-slate-900 block">
              Cho phép nhúng vào trang web khác
            </label>
            <p className="text-xs text-slate-500 mt-1">
              Mỗi sự kiện bật/tắt độc lập. Khi tắt, mọi trang bên ngoài sẽ không hiển thị được form đăng ký.
            </p>
          </div>

          <button
            id="embed-enabled-toggle"
            type="button"
            role="switch"
            aria-label="Bật hoặc tắt nhúng form vào trang ngoài"
            aria-checked={enabled}
            disabled={!data.canEdit}
            onClick={() => setEnabled((prev) => !prev)}
            className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0A2969] focus-visible:ring-offset-2 ${
              enabled ? "bg-emerald-600" : "bg-slate-300"
            } ${!data.canEdit ? "opacity-60 cursor-not-allowed" : ""}`}
          >
            <span
              className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow-sm transition duration-200 ${
                enabled ? "translate-x-5" : "translate-x-0"
              }`}
            />
          </button>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label htmlFor="embed-allowed-origins" className="text-sm font-bold text-slate-900">
              Các trang được phép nhúng
            </label>
            <span
              className={`text-xs font-semibold ${
                parsedLines.length > MAX_ORIGINS ? "text-rose-600" : "text-slate-500"
              }`}
            >
              {parsedLines.length} / {MAX_ORIGINS} trang
            </span>
          </div>

          <textarea
            id="embed-allowed-origins"
            rows={4}
            disabled={!data.canEdit}
            value={originsText}
            onChange={(e) => setOriginsText(e.target.value)}
            placeholder={"skyzen.vn\nwww.skyzen.vn\nsukien.picity.vn"}
            className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900 disabled:bg-slate-50"
          />

          <p className="text-xs text-slate-500 mt-2 leading-relaxed">
            Nhập mỗi trang một dòng (tối đa {MAX_ORIGINS} trang). Bạn chỉ cần gõ tên miền như{" "}
            <code className="bg-slate-100 px-1.5 py-0.5 rounded text-slate-700">skyzen.vn</code>, hệ thống sẽ
            tự chuẩn hoá đường dẫn an toàn khi lưu. Nếu trang có cả{" "}
            <code className="bg-slate-100 px-1.5 py-0.5 rounded text-slate-700">www.skyzen.vn</code> hoặc tên
            miền phụ khác, vui lòng ghi thêm từng dòng riêng.
          </p>
        </div>

        {data.canEdit ? (
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="px-6 py-2.5 rounded-xl text-xs font-bold text-white shadow-xs transition-opacity disabled:opacity-60"
              style={{ backgroundColor: "#0A2969" }}
            >
              {saving ? "Đang lưu…" : "Lưu cấu hình nhúng"}
            </button>
          </div>
        ) : (
          <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2.5">
            Bạn đang xem với quyền Quản lý sự kiện. Chỉ Quản trị viên mới có thể bật/tắt hoặc sửa danh sách trang được phép nhúng.
          </p>
        )}
      </form>

      {/* Two Copyable Embed Snippets (§26.2, §26.7) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {/* Option 2 (Recommended): 1-line script */}
        <div className="bg-white rounded-2xl border-2 border-blue-900/20 p-5 shadow-xs flex flex-col justify-between space-y-4">
          <div>
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-blue-50 text-blue-900 border border-blue-200">
                Khuyên dùng
              </span>
              <button
                type="button"
                onClick={() => handleCopy("script", data.scriptSnippet)}
                className="px-3.5 py-1.5 rounded-lg text-xs font-bold text-white shrink-0"
                style={{ backgroundColor: "#0A2969" }}
              >
                {copiedKey === "script" ? "Đã sao chép ✓" : "Sao chép"}
              </button>
            </div>
            <h2 className="text-sm font-bold text-slate-900">
              Đoạn mã 1 dòng — tự co giãn chiều cao
            </h2>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
              Dán đúng 1 dòng này vào vị trí muốn hiện form trên trang web của bạn. Khung form tự động điều chỉnh chiều cao theo nội dung và không hiện thanh cuộn riêng.
            </p>
          </div>

          <pre className="bg-slate-900 text-slate-100 rounded-xl p-3 text-[11px] font-mono overflow-x-auto whitespace-pre-wrap break-all select-all">
            {data.scriptSnippet}
          </pre>
        </div>

        {/* Option 1: Frame embed */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs flex flex-col justify-between space-y-4">
          <div>
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-600">
                Tuỳ chọn thay thế
              </span>
              <button
                type="button"
                onClick={() => handleCopy("iframe", data.iframeSnippet)}
                className="px-3.5 py-1.5 rounded-lg text-xs font-bold bg-slate-900 text-white hover:bg-slate-800 shrink-0"
              >
                {copiedKey === "iframe" ? "Đã sao chép ✓" : "Sao chép"}
              </button>
            </div>
            <h2 className="text-sm font-bold text-slate-900">
              Đoạn mã nhúng khung — dán vào trang của bạn, form hiện ngay
            </h2>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
              Phù hợp với trình dựng trang không nhận thẻ script. Nếu trang không gắn đoạn mã lắng nghe bên dưới, vui lòng đặt chiều cao cố định (ví dụ 860px) để đủ hiển thị form.
            </p>
          </div>

          <pre className="bg-slate-900 text-slate-100 rounded-xl p-3 text-[11px] font-mono overflow-x-auto whitespace-pre-wrap break-all select-all">
            {data.iframeSnippet}
          </pre>
        </div>
      </div>

      {/* Technical Partner Notes & Optional Conversion Listener (§26.6, §26.7) */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Hướng dẫn bàn giao cho đối tác dựng trang
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              3 lưu ý quan trọng khi đưa form lên trang đích ngoài hệ thống
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowPartnerGuide((prev) => !prev)}
            className="text-xs font-bold text-blue-900 hover:underline"
          >
            {showPartnerGuide ? "Thu gọn" : "Xem mã lắng nghe chuyển đổi"}
          </button>
        </div>

        <ul className="list-disc pl-5 space-y-1.5 text-xs text-slate-700 leading-relaxed">
          <li>
            Chỉ những địa chỉ trang web đã khai báo trong danh sách phía trên mới hiển thị được form; các trang ngoài danh sách sẽ bị trình duyệt chặn tự động.
          </li>
          <li>
            Khi cần đưa form lên trang web hoặc tên miền phụ mới, vui lòng thêm địa chỉ trang đó tại đây và lưu trước khi nhúng.
          </li>
          <li>
            Sau khi khách đăng ký thành công ngay trong khung, nút <strong>“Tải thiệp về”</strong> sẽ mở trang thiệp ở tab mới để tránh bị trình duyệt trên iPhone chặn tải xuống.
          </li>
        </ul>

        {showPartnerGuide && (
          <div className="pt-3 border-t border-slate-100 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-800">
                Đoạn mã lắng nghe chuyển đổi mẫu (chỉ gửi mã sự kiện &amp; kết quả, không kèm họ tên/SĐT/Email):
              </span>
              <button
                type="button"
                onClick={() => handleCopy("listener", data.listenerSnippet)}
                className="px-3 py-1 rounded-lg text-xs font-bold bg-slate-100 text-slate-800 hover:bg-slate-200"
              >
                {copiedKey === "listener" ? "Đã sao chép ✓" : "Sao chép mẫu"}
              </button>
            </div>
            <pre className="bg-slate-900 text-slate-100 rounded-xl p-3 text-[11px] font-mono overflow-x-auto whitespace-pre">
              {data.listenerSnippet}
            </pre>
          </div>
        )}
      </div>

      {/* Live Preview Panel */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Xem trước</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {savedEnabled
                ? "Hiển thị giao diện gọn thực tế mà khách hàng sẽ thấy trong khung nhúng trên trang của bạn."
                : "Hiện tại tính năng nhúng đang tắt — bản xem trước dưới đây hiển thị đúng phản hồi từ chối nhúng (HTTP 403)."}
            </p>
          </div>

          <div className="flex items-center space-x-2">
            <button
              type="button"
              onClick={() => setPreviewDevice("desktop")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold border ${
                previewDevice === "desktop"
                  ? "bg-slate-900 text-white border-slate-900"
                  : "bg-white text-slate-700 border-slate-200"
              }`}
            >
              Máy tính
            </button>
            <button
              type="button"
              onClick={() => setPreviewDevice("mobile")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold border ${
                previewDevice === "mobile"
                  ? "bg-slate-900 text-white border-slate-900"
                  : "bg-white text-slate-700 border-slate-200"
              }`}
            >
              Điện thoại
            </button>
            <button
              type="button"
              onClick={() => setPreviewVersion((v) => v + 1)}
              className="px-3 py-1.5 rounded-lg text-xs font-bold bg-slate-100 text-slate-700 hover:bg-slate-200"
            >
              Tải lại
            </button>
          </div>
        </div>

        {lastPreviewSignal && (
          <div className="text-xs text-blue-900 bg-blue-50 border border-blue-200 rounded-xl px-3.5 py-2">
            Tín hiệu từ khung xem trước: {lastPreviewSignal}
          </div>
        )}

        <div className="bg-slate-50 border border-dashed border-slate-300 rounded-2xl p-4 flex justify-center">
          <div
            className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden transition-all duration-200"
            style={{
              width: previewDevice === "mobile" ? "390px" : "100%",
              maxWidth: "100%",
            }}
          >
            <iframe
              key={`${data.event.slug}-${previewVersion}`}
              src={`/e/${data.event.slug}/embed?preview=${previewVersion}`}
              title={`Xem trước form đăng ký ${data.event.name}`}
              style={{
                width: "100%",
                height: savedEnabled ? "760px" : "340px",
                border: 0,
                display: "block",
              }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
