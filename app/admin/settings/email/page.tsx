"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { EmailProviderQuotaWarning } from "@/components/email/provider-quota-warning";
import {
  buildEmailDnsItBundle,
  getEmailDnsRecordExplanation,
  resolveFromEmailFieldState,
  shouldAutoExpandCustomDomainEmail,
} from "@/lib/admin/mail-domain-ui";

export default function AdminEmailSettingsPage() {
  const [settings, setSettings] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Form Fields
  const [fromName, setFromName] = useState("");
  const [fromEmail, setFromEmail] = useState("");
  const [customServerFromEmail, setCustomServerFromEmail] = useState("");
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
  const [activatingCustom, setActivatingCustom] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(
    null
  );

  // Sync E1 state (presets, fallback, re-auth, self-email lock)
  const [presets, setPresets] = useState<any[]>([]);
  const [selectedPresetKey, setSelectedPresetKey] = useState("");
  const [fallbackToSystem, setFallbackToSystem] = useState(true);
  const [currentPassword, setCurrentPassword] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const [meEmail, setMeEmail] = useState("");
  const [meTotpEnabled, setMeTotpEnabled] = useState(false);

  // Level-2 Custom Domain Email State (§10.6, §17.9, §18.6, §18.7)
  const [showLevel2, setShowLevel2] = useState(false);
  const [selectedDomainId, setSelectedDomainId] = useState("");
  const [domainFromEmail, setDomainFromEmail] = useState("");
  const [savingDomainEmail, setSavingDomainEmail] = useState(false);
  const [verifyingDomainDns, setVerifyingDomainDns] = useState(false);
  const [domainDnsResult, setDomainDnsResult] = useState<any>(null);
  const [showDnsTech, setShowDnsTech] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  async function loadSettings(withDns = false) {
    try {
      setLoading(true);
      setError(null);
      const [res, meRes] = await Promise.all([
        fetch(withDns ? "/api/admin/settings/email?checkDns=1" : "/api/admin/settings/email"),
        fetch("/api/auth/me").catch(() => null),
      ]);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || "Lỗi tải cấu hình email");

      if (meRes?.ok) {
        const meData = await meRes.json().catch(() => null);
        if (meData?.email) {
          setMeEmail(meData.email);
          setTestEmail(meData.email);
        }
        setMeTotpEnabled(Boolean(meData?.totpEnabled));
      }

      const s = data.settings;
      const configs: any[] = s.domainEmailConfigs || [];
      const activeLevel2Config = configs.find((c) => c.level2Ready) || null;

      setPresets(Array.isArray(data.presets) ? data.presets : []);
      setSettings(s);
      setFallbackToSystem(s.fallbackToSystem !== false);
      setFromName(s.fromName || "");
      setFromEmail(
        s.level === 2 && activeLevel2Config?.fromEmail
          ? activeLevel2Config.fromEmail
          : s.effectiveFromEmail || s.fromEmail || ""
      );
      setCustomServerFromEmail(s.fromEmail || "");
      setReplyTo(s.replyTo || "");
      setProviderType(s.providerType || "SMTP");
      setSmtpHost(s.smtpHost || "");
      setSmtpPort(s.smtpPort || 587);
      setSmtpUser(s.smtpUser || "");
      setInvitationSubject(s.invitationSubject || "");
      setInvitationBodyHtml(s.invitationBodyHtml || "");
      setReminderSubject(s.reminderSubject || "");
      setReminderBodyHtml(s.reminderBodyHtml || "");

      if (configs.length > 0) {
        const chosen =
          configs.find((c) => c.eventDomainId === selectedDomainId) ||
          configs.find((c) => c.domainStatus === "ACTIVE") ||
          configs[0];
        setSelectedDomainId(chosen.eventDomainId);
        setDomainFromEmail(chosen.fromEmail || `ve-moi@${chosen.senderDomain}`);
      }

      const currentHash = typeof window !== "undefined" ? window.location.hash : "";
      if (shouldAutoExpandCustomDomainEmail(configs, currentHash)) {
        setShowLevel2(true);
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadSettings(true);
  }, []);

  // M7: Auto-expand and smooth-scroll to #custom-domain-email once settings finish loading
  useEffect(() => {
    if (loading || !settings) return;
    if (typeof window !== "undefined" && window.location.hash === "#custom-domain-email") {
      setShowLevel2(true);
      const timer = setTimeout(() => {
        document
          .getElementById("custom-domain-email")
          ?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 60);
      return () => clearTimeout(timer);
    }
  }, [loading, settings]);

  const selectedDomainConfig =
    (settings?.domainEmailConfigs || []).find(
      (c: any) => c.eventDomainId === selectedDomainId
    ) || null;

  async function handleVerifyDomainDns(silent = false) {
    if (!selectedDomainId) return;
    try {
      if (!silent) setVerifyingDomainDns(true);
      const res = await fetch("/api/admin/settings/email/verify-domain", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ eventDomainId: selectedDomainId }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (!silent) setError(data.error?.message || "Không thể kiểm tra cấu hình tên miền gửi email");
        return;
      }
      setDomainDnsResult(data);
    } catch {
      // keep silent polling non-disruptive
    } finally {
      if (!silent) setVerifyingDomainDns(false);
    }
  }

  // Auto-poll every 30s when a custom domain email is configured & still waiting for SPF/DKIM/DMARC (§18.6)
  useEffect(() => {
    if (!showLevel2 || !selectedDomainConfig?.configured) return;
    const isReady = domainDnsResult
      ? Boolean(domainDnsResult.level2Ready)
      : Boolean(selectedDomainConfig.level2Ready);
    if (isReady) return;

    const timer = setInterval(() => {
      handleVerifyDomainDns(true);
    }, 30000);
    return () => clearInterval(timer);
  }, [showLevel2, selectedDomainId, selectedDomainConfig?.configured, selectedDomainConfig?.level2Ready, domainDnsResult]);

  async function handleSaveDomainEmail() {
    if (!selectedDomainId || !domainFromEmail.includes("@")) {
      setError("Vui lòng nhập địa chỉ email gửi hợp lệ thuộc tên miền sự kiện.");
      return;
    }
    try {
      setSavingDomainEmail(true);
      setError(null);
      setSuccess(null);
      const res = await fetch("/api/admin/settings/email", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventDomainId: selectedDomainId,
          fromName,
          fromEmail: domainFromEmail.trim().toLowerCase(),
          replyTo: replyTo.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || "Lỗi lưu địa chỉ email tên miền riêng");
      setSuccess("Đã lưu địa chỉ email tên miền riêng. Hãy gửi 3 dòng cấu hình dưới đây cho kỹ thuật.");
      await loadSettings(true);
      await handleVerifyDomainDns(true);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSavingDomainEmail(false);
    }
  }

  async function handleDisableDomainEmail() {
    if (!selectedDomainId) return;
    try {
      setSavingDomainEmail(true);
      setError(null);
      const res = await fetch("/api/admin/settings/email", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ removeDomainEmailId: selectedDomainId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || "Không thể chuyển về Mức 1");
      setDomainDnsResult(null);
      setSuccess("Đã chuyển sự kiện về gửi email mặc định (Mức 1).");
      await loadSettings(true);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSavingDomainEmail(false);
    }
  }

  function copyLine(key: string, text: string) {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  }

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

      const activeLevel2Config = (settings?.domainEmailConfigs || []).find(
        (c: any) => c.level2Ready
      );

      // M3: Saving fromEmail follows the actual sending mode, never the collapsed/expanded UI toggle
      if (
        settings?.level !== 2 &&
        settings?.systemFallbackActive === false &&
        settings?.customEmailServerEnabled &&
        fromEmail.trim()
      ) {
        payload.fromEmail = fromEmail.trim().toLowerCase();
      }

      if (settings?.customEmailServerEnabled && showAdvanced) {
        if (!currentPassword.trim()) {
          throw new Error(
            "Vui lòng nhập mật khẩu hiện tại trong mục Xác nhận bảo mật bên dưới để lưu thay đổi máy chủ gửi thư riêng."
          );
        }
        if (settings?.systemFallbackActive && customServerFromEmail.trim()) {
          payload.fromEmail = customServerFromEmail.trim().toLowerCase();
        }
        payload.providerType = providerType;
        payload.smtpHost = smtpHost.trim() || null;
        payload.smtpPort = Number(smtpPort) || null;
        payload.smtpUser = smtpUser.trim() || null;
        payload.fallbackToSystem = fallbackToSystem;
        payload.currentPassword = currentPassword;
        if (totpCode.trim()) payload.totpCode = totpCode.trim();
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

      if (
        settings?.level === 2 &&
        activeLevel2Config &&
        fromEmail.trim() &&
        fromEmail.trim().toLowerCase() !== activeLevel2Config.fromEmail
      ) {
        const domainRes = await fetch("/api/admin/settings/email", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            eventDomainId: activeLevel2Config.eventDomainId,
            fromName,
            fromEmail: fromEmail.trim().toLowerCase(),
            replyTo: replyTo.trim() || null,
          }),
        });
        const domainData = await domainRes.json();
        if (!domainRes.ok) {
          throw new Error(
            domainData.error?.message || "Lỗi cập nhật địa chỉ gửi trên tên miền riêng"
          );
        }
      }

      setSuccess("Cấu hình gửi email đã được lưu thành công");
      setSmtpPass("");
      setApiKey("");
      setCurrentPassword("");
      setTotpCode("");
      await loadSettings();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleDisableCustomServer() {
    if (!currentPassword.trim()) {
      setError("Vui lòng nhập mật khẩu hiện tại ở mục Xác nhận bảo mật trước khi tắt máy chủ gửi thư riêng.");
      return;
    }
    try {
      setSaving(true);
      setError(null);
      setSuccess(null);
      const res = await fetch("/api/admin/settings/email", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customEmailModeEnabled: false,
          currentPassword,
          totpCode: totpCode.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || "Không thể tắt máy chủ gửi thư riêng");
      setSuccess("Đã tắt máy chủ gửi thư riêng và chuyển về email mặc định của hệ thống.");
      setCurrentPassword("");
      setTotpCode("");
      await loadSettings();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleTestEmail(activateCustomOnSuccess = false) {
    const targetEmail = (meEmail || testEmail).trim();
    if (!targetEmail || !targetEmail.includes("@")) {
      alert("Không xác định được địa chỉ email đăng nhập để gửi thư kiểm tra");
      return;
    }

    try {
      if (activateCustomOnSuccess) setActivatingCustom(true);
      else setTesting(true);
      setTestResult(null);

      const res = await fetch("/api/admin/settings/email/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          toEmail: targetEmail,
          activateCustomOnSuccess,
        }),
      });

      const data = await res.json();
      if (!res.ok && data?.error?.message) {
        setTestResult({ success: false, message: data.error.message });
        return;
      }
      setTestResult(data);
      if (activateCustomOnSuccess && data?.success) {
        await loadSettings();
      }
    } catch (err: any) {
      setTestResult({
        success: false,
        message: `Lỗi kết nối gửi thử: ${err.message}`,
      });
    } finally {
      setTesting(false);
      setActivatingCustom(false);
    }
  }

  if (loading && !settings) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-slate-500 text-xs">
        Đang nạp cấu hình tích hợp email...
      </div>
    );
  }

  const fromEmailField = resolveFromEmailFieldState(settings);
  const activeDnsRecords: any[] =
    domainDnsResult?.dnsRecords || selectedDomainConfig?.dnsRecords || [];
  const previewDnsRecords: any[] = settings?.previewDnsRecords || [];
  const activeSenderDomain =
    domainDnsResult?.senderDomain || selectedDomainConfig?.senderDomain || "";
  const activeItBundle = buildEmailDnsItBundle(activeSenderDomain, activeDnsRecords);
  const previewItBundle = buildEmailDnsItBundle("", previewDnsRecords);

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="pb-6 border-b border-slate-200">
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Tích hợp Email</h1>
        <p className="text-xs text-slate-500 mt-1">
          Áp dụng chung cho mọi sự kiện thuộc tổ chức của bạn (mặc định dùng hạ tầng hệ thống; trừ sự kiện đã bật địa chỉ gửi từ tên miền riêng)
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

      {/* Sending Level & Sync E1 Status Card (§10.5, C.11) */}
      <div
        data-testid="email-status-banner"
        className={`border rounded-2xl p-5 flex items-start space-x-3.5 ${
          settings?.customEmailStatus === "DEGRADED"
            ? "bg-amber-50 border-amber-200"
            : settings?.level === 2 || settings?.customEmailStatus === "ACTIVE"
            ? "bg-emerald-50 border-emerald-200"
            : "bg-blue-50 border-blue-200"
        }`}
      >
        <div
          className={`w-8 h-8 rounded-xl text-white font-bold flex items-center justify-center shrink-0 text-sm ${
            settings?.customEmailStatus === "DEGRADED"
              ? "bg-amber-600"
              : settings?.level === 2 || settings?.customEmailStatus === "ACTIVE"
              ? "bg-emerald-700"
              : "bg-blue-900"
          }`}
        >
          {settings?.level === 2 || settings?.customEmailStatus === "ACTIVE" ? "Riêng" : "Chung"}
        </div>
        <div className="flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-slate-900" data-testid="custom-email-status-label">
              {settings?.customEmailStatusLabel ||
                (settings?.level === 2
                  ? "Đang ưu tiên gửi từ địa chỉ email tên miền riêng"
                  : settings?.systemFallbackActive
                  ? "Đang dùng hạ tầng gửi Email mặc định của hệ thống"
                  : "Đang dùng máy chủ Email riêng của tổ chức")}
            </span>
            <span
              className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold ${
                settings?.customEmailStatus === "DEGRADED"
                  ? "bg-amber-100 text-amber-900"
                  : settings?.level === 2 || settings?.customEmailStatus === "ACTIVE"
                  ? "bg-emerald-100 text-emerald-800"
                  : "bg-blue-100 text-blue-800"
              }`}
            >
              {settings?.level === 2
                ? "Mức 2 · Tên miền riêng sẵn sàng"
                : settings?.systemFallbackActive
                ? "Mức 1 · Mặc định hệ thống"
                : `Máy chủ gửi thư riêng (${settings?.providerType || "SMTP"})`}
            </span>
          </div>
          <p className="text-xs text-slate-700 mt-1 leading-relaxed">
            {settings?.level === 2
              ? "Email gửi từ tên miền riêng cho sự kiện đã hoàn tất xác thực tên miền gửi email. Nếu có trục trặc kết nối, hệ thống tự động quay về cấu hình mặc định chung để khách luôn nhận được vé."
              : settings?.customEmailStatus === "UNVERIFIED"
              ? "Thông tin kết nối gửi thư riêng vừa lưu chưa hoàn tất kiểm tra. Hãy bấm nút 'Kiểm tra & bật email riêng' bên dưới; trong lúc chờ, thư sự kiện vẫn gửi bình thường qua hệ thống."
              : settings?.customEmailStatus === "DEGRADED"
              ? `Máy chủ gửi thư riêng vừa gặp lỗi kết nối liên tiếp (${settings?.customEmailFailStreak || 0} lần). Hệ thống đang tạm gửi qua hạ tầng mặc định (nếu đã bật tự động dự phòng). Hãy kiểm tra lại kết nối và bấm 'Kiểm tra & bật email riêng' để khôi phục.`
              : settings?.systemFallbackActive
              ? "Tổ chức đang sử dụng hạ tầng gửi email mặc định của hệ thống (địa chỉ gửi: " +
                (settings?.effectiveFromEmail || fromEmail) +
                "). Các sự kiện thuộc tổ chức đều dùng chung cấu hình này."
              : "Tổ chức đang gửi email qua máy chủ gửi thư riêng đã cấu hình (dịch vụ gửi email ngoài " +
                (settings?.providerType || "SMTP") +
                " · " +
                (settings?.effectiveFromEmail || fromEmail) +
                ") áp dụng chung cho mọi sự kiện của tổ chức."}
          </p>
        </div>
      </div>

      {settings?.emailSendingEnabled === false && (
        <div
          data-testid="email-paused-banner"
          role="alert"
          className="bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl p-4 text-xs"
        >
          <strong>Tạm dừng gửi email sự kiện:</strong> Quản trị nền tảng đang tạm dừng gửi thư sự kiện của tổ chức (tài khoản và check-in vẫn hoạt động bình thường). Vui lòng liên hệ hỗ trợ để kiểm tra và mở lại.
        </div>
      )}

      {Number(settings?.quotaDeferredCount || 0) > 0 && (
        <div
          data-testid="email-quota-deferred-banner"
          className="bg-amber-50 border border-amber-200 text-amber-900 rounded-2xl p-4 text-xs flex flex-wrap items-center justify-between gap-3"
        >
          <div>
            <strong>
              Còn {settings.quotaDeferredCount} thư chờ — nâng cấp hoặc dùng email riêng để gửi ngay
            </strong>
            {typeof settings.dailyEventQuotaLimit === "number" && (
              <div className="text-[11px] text-amber-800 mt-0.5">
                Hạn mức gửi qua email hệ thống hôm nay: {settings.dailyEventQuotaUsed ?? 0} /{" "}
                {settings.dailyEventQuotaLimit} thư/ngày.
              </div>
            )}
          </div>
          <Link
            href="/admin/settings/billing"
            className="px-3 py-1.5 rounded-lg bg-amber-900 text-white font-bold shrink-0"
          >
            Xem gói nâng cấp
          </Link>
        </div>
      )}

      {Number(settings?.queuedFallbackPendingCount || 0) > 0 && (
        <div
          data-testid="email-fallback-disabled-banner"
          className="bg-slate-50 border border-slate-200 text-slate-800 rounded-2xl p-4 text-xs"
        >
          <strong>Đang giữ ở hàng đợi:</strong> Có {settings.queuedFallbackPendingCount} thư chưa gửi được qua máy chủ riêng và không tự chuyển sang email hệ thống theo cấu hình hiện tại.
        </div>
      )}

      {/* SECTION: TÊN MIỀN EMAIL RIÊNG (M4, M6, M7, M10) */}
      <div
        id="custom-domain-email"
        data-testid="custom-domain-email-section"
        className="scroll-mt-24 bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4"
      >
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Gửi bằng địa chỉ email tên miền riêng (Tùy chọn)
            </h2>
            <p className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">
              Chỉ dùng được sau khi bạn gắn tên miền riêng cho sự kiện và xác thực xong 3 dòng
              SPF/DKIM/DMARC (3 dòng này chứng minh email gửi từ tên miền của bạn là thật, không
              phải thư rác).
            </p>
          </div>
          <button
            type="button"
            data-testid="toggle-custom-domain-email"
            aria-expanded={showLevel2}
            onClick={() => setShowLevel2(!showLevel2)}
            className="text-xs font-bold text-[#0A2969] hover:underline shrink-0 cursor-pointer"
          >
            {showLevel2 ? "Thu gọn ▲" : "Thiết lập ▼"}
          </button>
        </div>

        {showLevel2 && (
          <div className="pt-4 border-t border-slate-100 space-y-4">
            {(settings?.domainEmailConfigs || []).length === 0 ? (
              <div className="space-y-4">
                {/* M4: Exact path instruction + direct CTA button to M2 event-picker */}
                <div
                  data-testid="no-domain-email-notice"
                  className="rounded-xl bg-slate-50 border border-slate-200 p-4 text-xs text-slate-700 space-y-3"
                >
                  <p className="leading-relaxed">
                    Bạn chưa gắn tên miền riêng cho sự kiện nào. Vào{" "}
                    <span className="font-bold text-slate-900">Cài đặt → Tên miền riêng</span>{" "}
                    (hoặc mở tab <span className="font-bold text-slate-900">Tên miền riêng</span>{" "}
                    trong trang chi tiết sự kiện) để gắn tên miền trước, sau đó quay lại đây cấu
                    hình địa chỉ email riêng.
                  </p>
                  <div className="flex flex-wrap items-center gap-3">
                    <Link
                      href="/admin/settings/domains"
                      data-testid="goto-domains-from-email"
                      className="inline-flex items-center px-4 py-2 rounded-xl text-xs font-bold text-white shadow-xs"
                      style={{ backgroundColor: "#0A2969" }}
                    >
                      Đi tới trang Tên miền riêng →
                    </Link>
                    <span className="text-[11px] text-slate-500">
                      Trong lúc chưa cấu hình tên miền riêng, email vẫn gửi bình thường ở Mức 1 từ
                      địa chỉ mặc định.
                    </span>
                  </div>
                </div>

                {/* M6 + M10: Always list the 3 SPF/DKIM/DMARC lines clearly & distinguish from the 2 web domain lines */}
                {previewDnsRecords.length > 0 && (
                  <div className="rounded-xl bg-white border border-slate-200 p-4 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-1">
                        <p className="text-xs font-bold text-slate-900">
                          Copy {previewDnsRecords.length} dòng này gửi cho IT / bên quản lý tên miền
                          (sau khi gắn tên miền):
                        </p>
                        <p className="text-[11px] text-slate-600 leading-relaxed">
                          3 dòng này khác với 2 dòng trỏ tên miền web ở trang Tên miền riêng — cần
                          làm đủ cả hai.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => copyLine("preview-email-bundle", previewItBundle)}
                        className="px-3.5 py-2 rounded-xl bg-slate-100 text-slate-800 border border-slate-200 text-[11px] font-bold hover:bg-slate-200 cursor-pointer shrink-0"
                      >
                        {copiedKey === "preview-email-bundle"
                          ? "Đã sao chép 3 dòng ✓"
                          : "📋 Copy 3 dòng mẫu gửi IT"}
                      </button>
                    </div>

                    <div className="space-y-2">
                      {previewDnsRecords.map((rec: any, recIdx: number) => {
                        const copyText = `${rec.key} (Loại ${rec.type}) | Tên/Host: ${rec.host} | Giá trị: ${rec.recommendedValue}`;
                        return (
                          <div
                            key={rec.key}
                            className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs"
                          >
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-bold text-slate-900">
                                  Dòng {recIdx + 1} · {rec.key}
                                </span>
                                <span className="px-2 py-0.5 rounded bg-white border border-slate-300 font-mono text-[10px] font-bold text-slate-700">
                                  Loại: {rec.type}
                                </span>
                                <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-900">
                                  Chưa đạt
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-600">
                                {getEmailDnsRecordExplanation(rec.key)}
                              </div>
                              <div className="font-mono text-[11px] text-slate-800 break-all">
                                Tên/Host: <strong>{rec.host}</strong> → Giá trị:{" "}
                                <strong>{rec.recommendedValue}</strong>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => copyLine(`preview-${rec.key}`, copyText)}
                              className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-[11px] font-bold text-slate-800 hover:bg-slate-100 shrink-0 cursor-pointer"
                            >
                              {copiedKey === `preview-${rec.key}` ? "Đã sao chép ✓" : "Sao chép"}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="level2-domain-select"
                      className="block text-xs font-bold text-slate-700 mb-1"
                    >
                      Chọn tên miền sự kiện
                    </label>
                    <select
                      id="level2-domain-select"
                      value={selectedDomainId}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        setSelectedDomainId(nextId);
                        setDomainDnsResult(null);
                        const match = (settings?.domainEmailConfigs || []).find(
                          (c: any) => c.eventDomainId === nextId
                        );
                        if (match) {
                          setDomainFromEmail(match.fromEmail || `ve-moi@${match.senderDomain}`);
                        }
                      }}
                      className="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-200 bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-900"
                    >
                      {(settings?.domainEmailConfigs || []).map((c: any) => (
                        <option key={c.eventDomainId} value={c.eventDomainId}>
                          {c.hostname} — {c.eventName} ({c.domainStatus === "ACTIVE" ? "Đã sẵn sàng" : "Đang chờ tên miền cập nhật"})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="level2-from-email"
                      className="block text-xs font-bold text-slate-700 mb-1"
                    >
                      Địa chỉ gửi email riêng
                    </label>
                    <input
                      id="level2-from-email"
                      type="email"
                      placeholder={
                        selectedDomainConfig
                          ? `Ví dụ: ve-moi@${selectedDomainConfig.senderDomain}`
                          : "ve-moi@ten-mien-cua-ban.vn"
                      }
                      value={domainFromEmail}
                      onChange={(e) => setDomainFromEmail(e.target.value)}
                      className="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-200 font-mono focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-900"
                    />
                  </div>
                </div>

                {selectedDomainConfig && (
                  <>
                    <div
                      className={`rounded-xl p-3.5 text-xs border ${
                        (domainDnsResult?.level2Ready ?? selectedDomainConfig.level2Ready)
                          ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                          : "bg-amber-50 border-amber-200 text-amber-900"
                      }`}
                    >
                      <div className="font-bold">
                        {domainDnsResult?.statusMessage || selectedDomainConfig.statusMessage}
                      </div>
                      {!(domainDnsResult?.level2Ready ?? selectedDomainConfig.level2Ready) && (
                        <div className="mt-1 text-[11px] opacity-90 leading-relaxed">
                          {selectedDomainConfig.domainStatus !== "ACTIVE"
                            ? "Tên miền web của sự kiện chưa hoàn tất trỏ web và kết nối an toàn (HTTPS) nên email vẫn đang gửi bình thường ở Mức 1 từ địa chỉ mặc định."
                            : "Chưa đủ cả 3 dòng xác thực chống thư rác (SPF, DKIM, DMARC) hoặc chưa bấm Kiểm tra. Trong lúc chờ, email vẫn gửi bình thường ở Mức 1 từ địa chỉ mặc định để không bị gián đoạn hoặc rơi vào thư rác."}
                        </div>
                      )}
                    </div>

                    <div className="space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="space-y-1">
                          <p className="text-xs font-bold text-slate-900">
                            Copy {activeDnsRecords.length} dòng này gửi cho IT / bên quản lý tên miền:
                          </p>
                          <p className="text-[11px] text-slate-600 leading-relaxed">
                            3 dòng này khác với 2 dòng trỏ tên miền web ở trang{" "}
                            <Link
                              href="/admin/settings/domains"
                              className="font-bold text-[#0A2969] underline"
                            >
                              Tên miền riêng
                            </Link>{" "}
                            — cần làm đủ cả hai.
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => copyLine("active-email-bundle", activeItBundle)}
                            className="px-3.5 py-2 rounded-xl text-[11px] font-bold text-white cursor-pointer"
                            style={{ backgroundColor: "#0A2969" }}
                          >
                            {copiedKey === "active-email-bundle"
                              ? "Đã sao chép 3 dòng ✓"
                              : "📋 Copy 3 dòng gửi IT"}
                          </button>
                          <button
                            type="button"
                            onClick={() => setShowDnsTech(!showDnsTech)}
                            className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
                          >
                            {showDnsTech ? "Ẩn chi tiết kỹ thuật" : "Chi tiết kỹ thuật"}
                          </button>
                        </div>
                      </div>

                      <div className="space-y-2">
                        {activeDnsRecords.map((rec: any, recIdx: number) => {
                          const copyText = `${rec.key} (Loại ${rec.type}) | Tên/Host: ${rec.host} | Giá trị: ${rec.recommendedValue}`;
                          return (
                            <div
                              key={rec.key}
                              data-testid={`email-dns-record-${rec.key}`}
                              className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs"
                            >
                              <div className="min-w-0 space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-bold text-slate-900">
                                    Dòng {recIdx + 1} · {rec.key}
                                  </span>
                                  <span className="px-2 py-0.5 rounded bg-white border border-slate-300 font-mono text-[10px] font-bold text-slate-700">
                                    Loại: {rec.type}
                                  </span>
                                  <span
                                    className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                      rec.verified
                                        ? "bg-emerald-100 text-emerald-800"
                                        : "bg-amber-100 text-amber-900"
                                    }`}
                                  >
                                    {rec.verified ? "Đạt" : "Chưa đạt"}
                                  </span>
                                </div>
                                <div className="text-[11px] text-slate-600">
                                  {getEmailDnsRecordExplanation(rec.key)}
                                </div>
                                <div className="font-mono text-[11px] text-slate-800 break-all">
                                  Tên/Host: <strong>{rec.host}</strong> → Giá trị:{" "}
                                  <strong>{rec.recommendedValue}</strong>
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => copyLine(rec.key, copyText)}
                                className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-[11px] font-bold text-slate-800 hover:bg-slate-100 shrink-0 cursor-pointer"
                              >
                                {copiedKey === rec.key ? "Đã sao chép ✓" : "Sao chép"}
                              </button>
                            </div>
                          );
                        })}
                      </div>

                      {showDnsTech && domainDnsResult && (
                        <div className="rounded-xl bg-slate-900 text-slate-100 p-3 text-[11px] space-y-1">
                          <div>
                            Tên miền gửi email:{" "}
                            <span className="font-mono">{domainDnsResult.senderDomain}</span>
                          </div>
                          <div>
                            SPF (cho phép máy chủ gửi):{" "}
                            <strong>{domainDnsResult.spfOk ? "Đạt" : "Chưa đạt"}</strong> | DKIM
                            (chữ ký chống giả mạo):{" "}
                            <strong>{domainDnsResult.dkimOk ? "Đạt" : "Chưa đạt"}</strong> | DMARC
                            (bảo vệ tên miền):{" "}
                            <strong>{domainDnsResult.dmarcOk ? "Đạt" : "Chưa đạt"}</strong>
                          </div>
                          <div>
                            Trạng thái tổng hợp:{" "}
                            {domainDnsResult.level2Ready
                              ? "Đã sẵn sàng gửi từ tên miền riêng (Mức 2)"
                              : "Chưa hoàn tất — đang dùng địa chỉ mặc định (Mức 1)"}
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={handleSaveDomainEmail}
                        disabled={savingDomainEmail}
                        className="px-4 py-2 rounded-xl text-xs font-bold text-white cursor-pointer disabled:opacity-50"
                        style={{ backgroundColor: "#0A2969" }}
                      >
                        {savingDomainEmail ? "Đang lưu…" : "Lưu địa chỉ gửi riêng"}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleVerifyDomainDns(false)}
                        disabled={verifyingDomainDns}
                        className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-100 text-slate-800 border border-slate-200 hover:bg-slate-200 cursor-pointer disabled:opacity-50"
                      >
                        {verifyingDomainDns ? "Đang kiểm tra…" : "Kiểm tra lại ngay"}
                      </button>
                      {selectedDomainConfig.configured && (
                        <button
                          type="button"
                          onClick={handleDisableDomainEmail}
                          disabled={savingDomainEmail}
                          className="px-3 py-2 rounded-xl text-xs font-semibold text-rose-700 hover:bg-rose-50 cursor-pointer"
                        >
                          Quay về địa chỉ mặc định
                        </button>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500">
                      Thời gian mạng cập nhật thường mất 15 phút tới 24 giờ. Khi bạn mở mục này sau
                      khi lưu địa chỉ gửi riêng, hệ thống tự kiểm tra lại mỗi 30 giây hoặc bạn có
                      thể bấm &ldquo;Kiểm tra lại ngay&rdquo;.
                    </p>
                  </>
                )}
              </>
            )}
          </div>
        )}
      </div>

      <form onSubmit={handleSave} className="space-y-6">
        {/* SECTION: 3 Ô RIÊNG BIỆT NGƯỜI GỬI (§10.5, M3) */}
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

            {/* 2. Địa chỉ gửi (fromEmail) — M3: 1 nhãn cố định theo mức gửi thực tế, KHÔNG đổi khi thu gọn/mở rộng mục kỹ thuật */}
            <div>
              <label
                htmlFor="email-from-address"
                data-testid="email-from-address-label"
                className="block text-xs font-bold text-slate-700 mb-1"
              >
                {fromEmailField.label}
              </label>
              <input
                id="email-from-address"
                data-testid="email-from-address-input"
                type="email"
                readOnly={fromEmailField.readOnly}
                disabled={fromEmailField.readOnly}
                value={fromEmail}
                onChange={(e) => setFromEmail(e.target.value)}
                className={`w-full px-3.5 py-2 text-xs rounded-xl border border-slate-200 font-mono ${
                  fromEmailField.readOnly
                    ? "bg-slate-100 text-slate-600 cursor-not-allowed"
                    : "bg-white text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-900"
                }`}
              />
              <span className="block text-[10px] text-slate-400 mt-1">
                {fromEmailField.helperText}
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
                Hộp thư nhận phản hồi khi khách bấm Trả lời (Reply) trên email vé mời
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
                Lời nhắn kèm theo trong email vé mời (hỗ trợ định dạng chữ cơ bản HTML)
              </label>
              <textarea
                id="email-inv-body"
                rows={3}
                value={invitationBodyHtml}
                onChange={(e) => setInvitationBodyHtml(e.target.value)}
                className="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-200 font-mono focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-900"
              />
              <span className="block text-[10px] text-slate-400 mt-1">
                Khối bảng “Thông tin sự kiện” và file thiệp PNG kèm mã QR luôn được tự động đính kèm vào email. Các mã trong dấu ngoặc nhọn sẽ tự điền thông tin thật của từng khách: {"{{fullName}}"} (tên khách), {"{{eventName}}"} (tên sự kiện), {"{{eventDateTime}}"} (ngày giờ), {"{{eventLocation}}"} (địa điểm), {"{{ticketCode}}"} (mã vé), {"{{ticketUrl}}"} (link xem vé).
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
        {!settings?.customEmailServerEnabled ? (
          <div className="bg-slate-50 rounded-2xl border border-slate-200 p-5 text-xs text-slate-600 space-y-1">
            <div className="font-bold text-slate-900">Máy chủ gửi Email riêng (SMTP / ESP) đang tắt</div>
            <p className="text-[11px] leading-relaxed">
              SMTP / ESP là dịch vụ máy chủ gửi email riêng do tổ chức tự kết nối. Bạn không cần
              cài đặt mục này vì hệ thống đã lo sẵn việc gửi thư mặc định. Nếu bộ phận kỹ thuật cần
              tự kết nối tài khoản gửi thư riêng (Brevo / SMTP / Resend), vui lòng liên hệ Quản trị
              hệ thống nền tảng để bật quyền.
            </p>
          </div>
        ) : (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Chỉ dành cho người phụ trách kỹ thuật</h2>
              <p className="text-[11px] text-slate-500">
                Cấu hình máy chủ gửi thư riêng của tổ chức khi cần thay đổi kết nối mặc định của hệ thống
              </p>
            </div>
            <button
              type="button"
              data-testid="toggle-email-advanced"
              aria-expanded={showAdvanced}
              onClick={() => setShowAdvanced(!showAdvanced)}
              className="text-xs font-bold text-blue-900 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-900 rounded px-1.5 py-1 cursor-pointer"
            >
              {showAdvanced ? "Thu gọn ▲" : "Mở rộng ▼"}
            </button>
          </div>

          {showAdvanced && (
            <div className="pt-4 mt-4 border-t border-slate-100 space-y-4">
              {presets.length > 0 && (
                <div>
                  <label htmlFor="email-preset-select" className="block text-xs font-bold text-slate-700 mb-1">
                    Chọn nhanh theo nhà cung cấp phổ biến (tự điền máy chủ & cổng bảo mật)
                  </label>
                  <select
                    id="email-preset-select"
                    value={selectedPresetKey}
                    onChange={(e) => {
                      const key = e.target.value;
                      setSelectedPresetKey(key);
                      const chosen = presets.find((p) => p.key === key);
                      if (chosen) {
                        setProviderType(chosen.providerType);
                        if (chosen.smtpHost) setSmtpHost(chosen.smtpHost);
                        if (chosen.smtpPort) setSmtpPort(chosen.smtpPort);
                      }
                    }}
                    className="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-200 bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-900"
                  >
                    <option value="">— Chọn mẫu cấu hình sẵn (tuỳ chọn) —</option>
                    {presets.map((p) => (
                      <option key={p.key} value={p.key}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                  {selectedPresetKey && (
                    <p className="text-[11px] text-slate-500 mt-1">
                      {presets.find((p) => p.key === selectedPresetKey)?.hint}
                    </p>
                  )}
                </div>
              )}

              {settings?.systemFallbackActive && (
                <div>
                  <label
                    htmlFor="email-custom-server-from"
                    className="block text-xs font-bold text-slate-700 mb-1"
                  >
                    Địa chỉ gửi khi chuyển sang dùng máy chủ riêng (tùy chọn)
                  </label>
                  <input
                    id="email-custom-server-from"
                    type="email"
                    placeholder="Ví dụ: sukien@congty.vn"
                    value={customServerFromEmail}
                    onChange={(e) => setCustomServerFromEmail(e.target.value)}
                    className="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-200 font-mono focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-900"
                  />
                  <span className="block text-[10px] text-slate-400 mt-1">
                    Sau khi lưu, hãy bấm &ldquo;Kiểm tra &amp; bật email riêng&rdquo; để kích hoạt chính thức.
                  </span>
                </div>
              )}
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
                    <option value="SMTP">Máy chủ gửi thư (SMTP)</option>
                    <option value="BREVO">Brevo</option>
                    <option value="RESEND">Resend</option>
                    <option value="SENDGRID">SendGrid</option>
                    <option value="SES">Amazon SES</option>
                  </select>
                </div>

                {providerType === "SMTP" || providerType === "SES" ? (
                  <>
                    <div>
                      <label htmlFor="email-smtp-host" className="block text-xs font-bold text-slate-700 mb-1">
                        Địa chỉ máy chủ gửi thư (Host)
                      </label>
                      <input
                        id="email-smtp-host"
                        type="text"
                        placeholder={
                          providerType === "SES"
                            ? "email-smtp.ap-southeast-1.amazonaws.com"
                            : "smtp.gmail.com"
                        }
                        value={smtpHost}
                        onChange={(e) => setSmtpHost(e.target.value)}
                        className="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-900"
                      />
                    </div>
                    <div>
                      <label htmlFor="email-smtp-port" className="block text-xs font-bold text-slate-700 mb-1">
                        Cổng kết nối bảo mật (465, 587 hoặc 2525)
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
                        Tên đăng nhập máy chủ gửi thư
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
                        Mật khẩu / Mật khẩu ứng dụng {settings.hasSmtpPass ? "(Đã lưu: ••••••)" : ""}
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
                      Khóa kết nối nhà cung cấp {settings.hasApiKey ? "(Đã lưu: ••••••)" : ""}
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

              <label className="flex items-start gap-2.5 p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={fallbackToSystem}
                  onChange={(e) => setFallbackToSystem(e.target.checked)}
                  className="mt-0.5"
                />
                <div>
                  <span className="font-bold text-slate-900">
                    Tự động dùng email hệ thống nếu email riêng lỗi
                  </span>
                  <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
                    Khuyên bật: khi máy chủ riêng gặp sự cố, thư mời và thư nhắc lịch vẫn tự chuyển
                    sang hạ tầng hệ thống để khách không bị lỡ vé. Thư tài khoản và bảo mật luôn
                    dùng hạ tầng hệ thống.
                  </p>
                </div>
              </label>

              {/* C.7 Security confirmation before changing custom mail server */}
              <div className="p-4 rounded-xl bg-amber-50/70 border border-amber-200 space-y-3">
                <div className="text-xs font-bold text-amber-950">
                  Xác nhận bảo mật khi thay đổi máy chủ gửi thư riêng
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="email-reauth-password" className="block text-[11px] font-bold text-slate-700 mb-1">
                      Mật khẩu đăng nhập hiện tại <span className="text-rose-500">*</span>
                    </label>
                    <input
                      id="email-reauth-password"
                      type="password"
                      autoComplete="current-password"
                      placeholder="Nhập mật khẩu để xác nhận thay đổi"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      className="w-full px-3.5 py-2 text-xs rounded-xl border border-amber-300 bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0A2969]"
                    />
                  </div>
                  {meTotpEnabled && (
                    <div>
                      <label htmlFor="email-reauth-totp" className="block text-[11px] font-bold text-slate-700 mb-1">
                        Mã xác thực 2 lớp (6 chữ số) <span className="text-rose-500">*</span>
                      </label>
                      <input
                        id="email-reauth-totp"
                        type="text"
                        inputMode="numeric"
                        maxLength={8}
                        placeholder="Ví dụ: 123456"
                        value={totpCode}
                        onChange={(e) => setTotpCode(e.target.value)}
                        className="w-full px-3.5 py-2 text-xs rounded-xl border border-amber-300 bg-white font-mono focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0A2969]"
                      />
                    </div>
                  )}
                </div>
                <p className="text-[11px] text-amber-900">
                  Sau khi lưu, hệ thống sẽ gửi thông báo bảo mật tới toàn bộ Quản trị viên của tổ chức.
                </p>
              </div>

              {settings?.hasTenantCredentials && settings?.customEmailStatus !== "OFF" && (
                <div className="flex justify-start">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleDisableCustomServer}
                    className="px-3.5 py-2 rounded-xl text-xs font-bold text-rose-700 border border-rose-200 bg-rose-50 hover:bg-rose-100 cursor-pointer disabled:opacity-50"
                  >
                    Tắt máy chủ gửi thư riêng (quay về mặc định)
                  </button>
                </div>
              )}

              <EmailProviderQuotaWarning providerType={providerType} />
            </div>
          )}
        </div>
        )}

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

      {/* SECTION: TEST EMAIL SENDING (C.6 Self-Only + Rate Limit) */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
        <div>
          <h2 className="text-sm font-bold text-slate-900">Gửi thư kiểm tra</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Chỉ gửi tới chính địa chỉ email đang đăng nhập của bạn để xác minh cấu hình thực tế
            (giới hạn tối đa theo cấu hình mỗi giờ).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <input
            type="email"
            name="testEmail"
            autoComplete="email"
            spellCheck={false}
            readOnly={Boolean(meEmail)}
            disabled={Boolean(meEmail)}
            aria-label="Địa chỉ email nhận thư kiểm tra"
            placeholder="Đang tải email tài khoản của bạn..."
            value={meEmail || testEmail}
            onChange={(e) => {
              if (!meEmail) setTestEmail(e.target.value);
            }}
            className={`w-full max-w-xs px-3.5 py-2 text-xs rounded-xl border border-slate-200 font-mono ${
              meEmail
                ? "bg-slate-100 text-slate-700 cursor-not-allowed"
                : "bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-900"
            }`}
          />
          <button
            type="button"
            onClick={() => handleTestEmail(false)}
            disabled={testing || activatingCustom}
            className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-900 text-white shrink-0 shadow-xs transition-opacity hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2 disabled:opacity-50 cursor-pointer"
          >
            {testing ? "Đang gửi…" : "Gửi thư kiểm tra"}
          </button>
          {settings?.customEmailServerEnabled && settings?.hasTenantCredentials && (
            <button
              type="button"
              data-testid="activate-custom-email-btn"
              onClick={() => handleTestEmail(true)}
              disabled={testing || activatingCustom}
              className="px-4 py-2 rounded-xl text-xs font-bold text-white shrink-0 shadow-xs transition-opacity hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0A2969] focus-visible:ring-offset-2 disabled:opacity-50 cursor-pointer"
              style={{ backgroundColor: "#0A2969" }}
            >
              {activatingCustom ? "Đang kiểm tra…" : "Kiểm tra & bật email riêng"}
            </button>
          )}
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
