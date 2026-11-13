"use client";

import React, { useState, useEffect } from "react";

export default function AdminEmailSettingsPage() {
  const [settings, setSettings] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Form Fields
  const [fromName, setFromName] = useState("");
  const [fromEmail, setFromEmail] = useState("");
  const [replyTo, setReplyTo] = useState("");
  const [providerType, setProviderType] = useState("SMTP");
  const [smtpHost, setSmtpHost] = useState("");
  const [smtpPort, setSmtpPort] = useState(587);
  const [smtpUser, setSmtpUser] = useState("");
  const [smtpPass, setSmtpPass] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [invitationSubject, setInvitationSubject] = useState("");
  const [invitationBodyHtml, setInvitationBodyHtml] = useState("");
  const [reminderSubject, setReminderSubject] = useState("");
  const [reminderBodyHtml, setReminderBodyHtml] = useState("");

  // Advanced toggles
  const [showAdvanced, setShowAdvanced] = useState(false);

  // Test email state
  const [testEmail, setTestEmail] = useState("");
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(
    null
  );

  async function loadSettings() {
    try {
      setLoading(true);
      setError(null);
      const res = await fetch("/api/admin/settings/email");
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || "Lỗi tải cấu hình email");

      const s = data.settings;
      setSettings(s);
      setFromName(s.fromName || "");
      setFromEmail(s.fromEmail || "");
      setReplyTo(s.replyTo || "");
      setProviderType(s.providerType || "SMTP");
      setSmtpHost(s.smtpHost || "");
      setSmtpPort(s.smtpPort || 587);
      setSmtpUser(s.smtpUser || "");
      setInvitationSubject(s.invitationSubject || "");
      setInvitationBodyHtml(s.invitationBodyHtml || "");
      setReminderSubject(s.reminderSubject || "");
      setReminderBodyHtml(s.reminderBodyHtml || "");
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadSettings();
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    try {
      setSaving(true);
      setError(null);
      setSuccess(null);

      const payload: any = {
        fromName,
        replyTo: replyTo.trim() || null,
        invitationSubject,
        invitationBodyHtml,
        reminderSubject,
        reminderBodyHtml,
      };

      if (showAdvanced) {
        payload.providerType = providerType;
        payload.smtpHost = smtpHost.trim() || null;
        payload.smtpPort = Number(smtpPort) || null;
        payload.smtpUser = smtpUser.trim() || null;
        if (smtpPass) payload.smtpPass = smtpPass;
        if (apiKey) payload.apiKey = apiKey;
      }

      const res = await fetch("/api/admin/settings/email", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || "Lỗi lưu cấu hình");

      setSuccess("Cấu hình gửi email đã được lưu thành công");
      setSmtpPass("");
      setApiKey("");
      await loadSettings();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleTestEmail() {
    if (!testEmail || !testEmail.includes("@")) {
      alert("Vui lòng nhập địa chỉ email nhận thư thử nghiệm hợp lệ");
      return;
    }

    try {
      setTesting(true);
      setTestResult(null);

      const res = await fetch("/api/admin/settings/email/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ toEmail: testEmail.trim() }),
      });

      const data = await res.json();
      setTestResult(data);
    } catch (err: any) {
      setTestResult({
        success: false,
        message: `Lỗi kết nối gửi thử: ${err.message}`,
      });
    } finally {
      setTesting(false);
    }
  }

  if (loading && !settings) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-slate-500 text-xs">
        Đang nạp cấu hình tích hợp email...
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="pb-6 border-b border-slate-200">
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Tích hợp Email</h1>
        <p className="text-xs text-slate-500 mt-1">
          Quản lý người gửi, cấp độ gửi và mẫu thư mời điện tử cho toàn bộ hệ thống (§10.5)
        </p>
      </div>

      {error && (
        <div role="alert" aria-live="polite" className="bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl p-4 text-xs">
          {error}
        </div>
      )}

      {success && (
        <div role="status" aria-live="polite" className="bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-2xl p-4 text-xs font-bold">
          ✓ {success}
        </div>
      )}

      {/* Sending Level Badge (§10.5) */}
      <div className="bg-blue-50 border border-blue-200 rounded-2xl p-5 flex items-start space-x-3.5">
        <div className="w-8 h-8 rounded-xl bg-blue-900 text-white font-bold flex items-center justify-center shrink-0 text-sm">
          M1
        </div>
        <div className="flex-1">
          <div className="flex items-center space-x-2">
            <span className="text-xs font-bold text-blue-950">
              Mức 1 — Gửi từ hạ tầng mặc định của hệ thống
            </span>
            <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold bg-blue-100 text-blue-800">
              Mặc định sẵn sàng
            </span>
          </div>
          <p className="text-xs text-blue-800/80 mt-1 leading-relaxed">
            Email gửi từ hạ tầng tối ưu của hệ thống Picity. Các bản ghi chống thư rác đã được cấu hình
            sẵn sàng, đảm bảo tỷ lệ vào hộp thư chính cao nhất.
          </p>
        </div>
      </div>

      <form onSubmit={handleSave} className="space-y-6">
        {/* SECTION: 3 Ô RIÊNG BIỆT NGƯỜI GỬI (§10.5) */}
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
          <h2 className="text-sm font-bold text-slate-900">Thông tin người gửi thư</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* 1. Tên hiển thị (fromName) */}
            <div>
              <label htmlFor="email-from-name" className="block text-xs font-bold text-slate-700 mb-1">
                Tên hiển thị <span className="text-rose-500">*</span>
              </label>
              <input
                id="email-from-name"
                type="text"
                required
                placeholder="Ví dụ: Picity Events"
                value={fromName}
                onChange={(e) => setFromName(e.target.value)}
                className="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-900"
              />
              <span className="block text-[10px] text-slate-400 mt-1">
                Tên khách nhìn thấy khi mở hộp thư
              </span>
            </div>

            {/* 2. Địa chỉ gửi (fromEmail) - Chỉ đọc ở Mức 1 */}
            <div>
              <label htmlFor="email-from-address" className="block text-xs font-bold text-slate-700 mb-1">
                Địa chỉ gửi (chỉ đọc ở Mức 1)
              </label>
              <input
                id="email-from-address"
                type="email"
                readOnly
                disabled
                value={fromEmail}
                className="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-200 bg-slate-100 font-mono text-slate-600 cursor-not-allowed"
              />
              <span className="block text-[10px] text-slate-400 mt-1">
                Do hệ thống cấp để đảm bảo chống spam
              </span>
            </div>

            {/* 3. Địa chỉ nhận trả lời (replyTo) */}
            <div>
              <label htmlFor="email-reply-to" className="block text-xs font-bold text-slate-700 mb-1">
                Địa chỉ nhận trả lời
              </label>
              <input
                id="email-reply-to"
                type="email"
                autoComplete="email"
                spellCheck={false}
                placeholder="Ví dụ: hotro@picity.vn"
                value={replyTo}
                onChange={(e) => setReplyTo(e.target.value)}
                className="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-900 font-mono"
              />
              <span className="block text-[10px] text-slate-400 mt-1">
                Hộp thư nhận phản hồi khi khách bấm Reply
              </span>
            </div>
          </div>
        </div>

        {/* SECTION: MẪU NỘI DUNG EMAIL */}
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
          <h2 className="text-sm font-bold text-slate-900">Mẫu tiêu đề & nội dung email</h2>

          <div className="space-y-4">
            <div>
              <label htmlFor="email-inv-subject" className="block text-xs font-bold text-slate-700 mb-1">
                Tiêu đề email gửi vé mời tham dự
              </label>
              <input
                id="email-inv-subject"
                type="text"
                required
                value={invitationSubject}
                onChange={(e) => setInvitationSubject(e.target.value)}
                className="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-900"
              />
            </div>

            <div>
              <label htmlFor="email-inv-body" className="block text-xs font-bold text-slate-700 mb-1">
                Lời nhắn kèm theo trong email vé mời (HTML)
              </label>
              <textarea
                id="email-inv-body"
                rows={3}
                value={invitationBodyHtml}
                onChange={(e) => setInvitationBodyHtml(e.target.value)}
                className="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-200 font-mono focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-900"
              />
              <span className="block text-[10px] text-slate-400 mt-1">
                Vé mời định dạng PNG và mã QR sẽ tự động được đính kèm vào email gửi đi (§19.1).
              </span>
            </div>

            <div>
              <label htmlFor="email-rem-subject" className="block text-xs font-bold text-slate-700 mb-1">
                Tiêu đề email nhắc lịch
              </label>
              <input
                id="email-rem-subject"
                type="text"
                required
                value={reminderSubject}
                onChange={(e) => setReminderSubject(e.target.value)}
                className="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-900"
              />
            </div>
          </div>
        </div>

        {/* SECTION: THIẾT LẬP NÂNG CAO (THU GỌN MẶC ĐỊNH §10.5) */}
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Cấu hình kết nối nâng cao</h2>
              <p className="text-[11px] text-slate-500">
                Chỉ dành cho người phụ trách kỹ thuật cấu hình máy chủ SMTP riêng (§10.5)
              </p>
            </div>
            <button
              type="button"
              aria-expanded={showAdvanced}
              onClick={() => setShowAdvanced(!showAdvanced)}
              className="text-xs font-bold text-blue-900 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-900 rounded px-1.5 py-1 cursor-pointer"
            >
              {showAdvanced ? "Thu gọn ▲" : "Mở rộng ▼"}
            </button>
          </div>

          {showAdvanced && (
            <div className="pt-4 mt-4 border-t border-slate-100 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="email-provider-type" className="block text-xs font-bold text-slate-700 mb-1">
                    Nhà cung cấp gửi email
                  </label>
                  <select
                    id="email-provider-type"
                    value={providerType}
                    onChange={(e) => setProviderType(e.target.value)}
                    className="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-200 bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-900"
                  >
                    <option value="SMTP">Máy chủ SMTP</option>
                    <option value="BREVO">Brevo API</option>
                    <option value="RESEND">Resend API</option>
                    <option value="SENDGRID">SendGrid API</option>
                    <option value="SES">Amazon SES</option>
                  </select>
                </div>

                {providerType === "SMTP" ? (
                  <>
                    <div>
                      <label htmlFor="email-smtp-host" className="block text-xs font-bold text-slate-700 mb-1">
                        Máy chủ SMTP (Host)
                      </label>
                      <input
                        id="email-smtp-host"
                        type="text"
                        placeholder="smtp.example.com"
                        value={smtpHost}
                        onChange={(e) => setSmtpHost(e.target.value)}
                        className="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-900"
                      />
                    </div>
                    <div>
                      <label htmlFor="email-smtp-port" className="block text-xs font-bold text-slate-700 mb-1">
                        Cổng SMTP (Port)
                      </label>
                      <input
                        id="email-smtp-port"
                        type="number"
                        value={smtpPort}
                        onChange={(e) => setSmtpPort(Number(e.target.value))}
                        className="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-900"
                      />
                    </div>
                    <div>
                      <label htmlFor="email-smtp-user" className="block text-xs font-bold text-slate-700 mb-1">
                        Tài khoản SMTP (Username)
                      </label>
                      <input
                        id="email-smtp-user"
                        type="text"
                        value={smtpUser}
                        onChange={(e) => setSmtpUser(e.target.value)}
                        className="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-900"
                      />
                    </div>
                    <div>
                      <label htmlFor="email-smtp-pass" className="block text-xs font-bold text-slate-700 mb-1">
                        Mật khẩu SMTP {settings.hasSmtpPass ? "(Đã lưu: ••••••)" : ""}
                      </label>
                      <input
                        id="email-smtp-pass"
                        type="password"
                        placeholder={settings.hasSmtpPass ? "Nhập để thay đổi..." : ""}
                        value={smtpPass}
                        onChange={(e) => setSmtpPass(e.target.value)}
                        className="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-900"
                      />
                    </div>
                  </>
                ) : (
                  <div>
                    <label htmlFor="email-api-key" className="block text-xs font-bold text-slate-700 mb-1">
                      API Key {settings.hasApiKey ? "(Đã lưu: ••••••)" : ""}
                    </label>
                    <input
                      id="email-api-key"
                      type="password"
                      placeholder={settings.hasApiKey ? "Nhập để thay đổi..." : ""}
                      value={apiKey}
                      onChange={(e) => setApiKey(e.target.value)}
                      className="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-900"
                    />
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="px-6 py-2.5 rounded-xl font-bold text-xs text-white shadow-xs transition-opacity hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0A2969] focus-visible:ring-offset-2 disabled:opacity-50 cursor-pointer"
            style={{ backgroundColor: "#0A2969" }}
          >
            {saving ? "Đang lưu cấu hình..." : "Lưu thay đổi"}
          </button>
        </div>
      </form>

      {/* SECTION: TEST EMAIL SENDING */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
        <div>
          <h2 className="text-sm font-bold text-slate-900">Gửi thư kiểm tra</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Gửi một thư thử nghiệm tới hòm thư cá nhân để xác minh cấu hình kết nối thực tế (§10.5)
          </p>
        </div>

        <div className="flex items-center space-x-3 max-w-md">
          <input
            type="email"
            name="testEmail"
            autoComplete="email"
            spellCheck={false}
            aria-label="Địa chỉ email nhận thư kiểm tra"
            placeholder="nhan-vien@picity.vn"
            value={testEmail}
            onChange={(e) => setTestEmail(e.target.value)}
            className="flex-1 px-3.5 py-2 text-xs rounded-xl border border-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-900"
          />
          <button
            type="button"
            onClick={handleTestEmail}
            disabled={testing}
            className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-900 text-white shrink-0 shadow-xs transition-opacity hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2 disabled:opacity-50 cursor-pointer"
          >
            {testing ? "Đang gửi…" : "Gửi thư kiểm tra"}
          </button>
        </div>

        {testResult && (
          <div
            role="status"
            aria-live="polite"
            className={`p-3.5 rounded-xl border text-xs max-w-md ${
              testResult.success
                ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                : "bg-rose-50 border-rose-200 text-rose-800"
            }`}
          >
            {testResult.message}
          </div>
        )}
      </div>
    </div>
  );
}
