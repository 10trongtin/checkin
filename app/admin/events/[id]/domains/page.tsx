"use client";

import React, { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  formatEventDomainOptionLabel,
  resolveDomainAddFormState,
} from "@/lib/admin/mail-domain-ui";

interface DomainItem {
  id: string;
  hostname: string;
  type: string;
  isPrimary: boolean;
  status: string;
  sslStatus: string | null;
  lastCheckedAt: string | null;
  lastError: string | null;
  verifiedAt: string | null;
  createdAt: string;
  dnsInstructions: {
    cnameType?: string;
    cnameName: string;
    cnameShortName?: string;
    cnameTarget: string;
    txtType?: string;
    txtName: string;
    txtShortName?: string;
    txtValue: string;
    rootDomain?: string;
    itBundle?: string;
  };
  buyerStatus: {
    label: string;
    tone: "success" | "info" | "warning" | "pending" | "neutral";
    summary: string;
    actionRequired: boolean;
    canServeTraffic: boolean;
  };
}

interface DomainsResponse {
  event: {
    id: string;
    slug: string;
    name: string;
    status: string;
  };
  effective: {
    baseUrl: string;
    landingUrl: string;
    pathLandingUrl: string;
    usesSubdomain: boolean;
    usesCustomDomain: boolean;
    activePrimaryHostname: string | null;
  };
  saasEnabled?: boolean;
  usingFreeVercelPlatform?: boolean;
  cnameTarget: string;
  txtPrefix: string;
  limits?: {
    customDomainsEnabled: boolean;
    disabledBySuperAdmin?: boolean;
    maxCustomDomainsPerEvent: number | null;
    currentCount: number;
  };
  tenantEvents?: Array<{
    id: string;
    name: string;
    status: string;
    domainCount?: number;
  }>;
  domains: DomainItem[];
}

const TONE_BADGE_CLASS: Record<string, string> = {
  success: "bg-emerald-100 text-emerald-800 border-emerald-200",
  info: "bg-sky-100 text-sky-800 border-sky-200",
  warning: "bg-amber-100 text-amber-900 border-amber-200",
  pending: "bg-blue-100 text-blue-900 border-blue-200",
  neutral: "bg-slate-100 text-slate-700 border-slate-200",
};

export default function EventDomainsPage() {
  const params = useParams();
  const router = useRouter();
  const eventId = params.id as string;

  const [data, setData] = useState<DomainsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [newHostname, setNewHostname] = useState("");
  const [adding, setAdding] = useState(false);

  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [techOpenIds, setTechOpenIds] = useState<Record<string, boolean>>({});

  // 2-step confirmation modals
  const [confirmPrimaryDomain, setConfirmPrimaryDomain] = useState<DomainItem | null>(null);
  const [confirmDeleteDomain, setConfirmDeleteDomain] = useState<DomainItem | null>(null);
  const [replacementChoice, setReplacementChoice] = useState<string>("SUBDOMAIN");
  const [mutatingId, setMutatingId] = useState<string | null>(null);

  const loadDomains = useCallback(
    async (silent = false) => {
      try {
        if (!silent) setLoading(true);
        setError(null);
        const res = await fetch(`/api/admin/events/${eventId}/domains`);
        const json = await res.json();
        if (!res.ok) {
          throw new Error(json.error?.message || "Không thể tải danh sách tên miền");
        }
        setData(json);
      } catch (err: any) {
        if (!silent) setError(err.message);
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [eventId]
  );

  useEffect(() => {
    loadDomains();
  }, [loadDomains]);

  // Auto-poll pending domains every 30s
  useEffect(() => {
    if (!data) return;
    const pendingDomains = data.domains.filter(
      (d) =>
        d.status === "PENDING_DNS" ||
        d.status === "PENDING_VERIFY" ||
        d.status === "SSL_PENDING"
    );
    if (pendingDomains.length === 0) return;

    const timer = setInterval(async () => {
      try {
        await Promise.all(
          pendingDomains.map((d) =>
            fetch(`/api/admin/events/${eventId}/domains/${d.id}/status`)
          )
        );
        await loadDomains(true);
      } catch {
        // non-disruptive polling
      }
    }, 30000);

    return () => clearInterval(timer);
  }, [data, eventId, loadDomains]);

  function copyValue(key: string, val: string) {
    navigator.clipboard.writeText(val);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  }

  function openDeleteModal(dom: DomainItem) {
    const others = (data?.domains || []).filter(
      (d) => d.id !== dom.id && d.status === "ACTIVE"
    );
    setReplacementChoice(others.length > 0 ? others[0].id : "SUBDOMAIN");
    setConfirmDeleteDomain(dom);
  }

  async function handleAddDomain(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = newHostname.trim();
    if (!cleaned || addFormState.formDisabled) return;
    try {
      setAdding(true);
      setError(null);
      setNotice(null);
      const res = await fetch(`/api/admin/events/${eventId}/domains`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ hostname: cleaned }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error?.message || "Không thể thêm tên miền riêng");
      }
      setNewHostname("");
      setNotice(
        `Đã thêm tên miền ${json.hostname}. Bấm "Sao chép gửi IT" ở khung bên dưới để gửi cho người quản lý tên miền.`
      );
      await loadDomains(true);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setAdding(false);
    }
  }

  async function handleVerifyNow(domainId: string) {
    try {
      setVerifyingId(domainId);
      setError(null);
      setNotice(null);
      const res = await fetch(`/api/admin/events/${eventId}/domains/${domainId}/verify`, {
        method: "POST",
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error?.message || "Không thể kiểm tra cấu hình tên miền");
      }
      setNotice(json.buyerStatus?.summary || "Đã cập nhật trạng thái tên miền.");
      await loadDomains(true);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setVerifyingId(null);
    }
  }

  async function executeSetPrimary(domain: DomainItem) {
    try {
      setMutatingId(domain.id);
      setError(null);
      setNotice(null);
      const res = await fetch(
        `/api/admin/events/${eventId}/domains/${domain.id}/set-primary`,
        { method: "POST" }
      );
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error?.message || "Không thể đặt làm link chính");
      }
      setConfirmPrimaryDomain(null);
      setNotice(
        `Đã chuyển link chính của sự kiện sang https://${domain.hostname}. Thư mời và mã QR tạo mới sẽ dùng địa chỉ này.`
      );
      await loadDomains(true);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setMutatingId(null);
    }
  }

  async function executeDeleteDomain(domain: DomainItem) {
    try {
      setMutatingId(domain.id);
      setError(null);
      setNotice(null);
      const payload =
        domain.isPrimary && data?.event.status === "OPEN"
          ? { replacementPrimary: replacementChoice || "SUBDOMAIN" }
          : {};
      const res = await fetch(`/api/admin/events/${eventId}/domains/${domain.id}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error?.message || "Không thể gỡ tên miền riêng");
      }
      setConfirmDeleteDomain(null);
      setNotice(`Đã gỡ tên miền ${domain.hostname}.`);
      await loadDomains(true);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setMutatingId(null);
    }
  }

  if (loading && !data) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-xs text-slate-500">
        Đang tải cấu hình tên miền sự kiện…
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl p-6 text-xs text-center">
        {error}
      </div>
    );
  }

  if (!data) return null;

  const otherActiveCustomDomains = data.domains.filter(
    (d) =>
      confirmDeleteDomain &&
      d.id !== confirmDeleteDomain.id &&
      d.status === "ACTIVE"
  );

  const saasEnabled = data.saasEnabled !== false;
  const customDomainsEnabled = data.limits?.customDomainsEnabled !== false;
  const disabledBySuperAdmin = Boolean(data.limits?.disabledBySuperAdmin);
  const maxDomains = data.limits?.maxCustomDomainsPerEvent ?? null;
  const currentCount = data.limits?.currentCount ?? data.domains.length;
  const addFormState = resolveDomainAddFormState({
    saasEnabled,
    customDomainsEnabled,
    disabledBySuperAdmin,
    maxDomains,
    currentCount,
  });

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* M2: Event Selector Bar right at the top so user always knows which event is being configured */}
      <div
        data-testid="domain-event-selector"
        className="bg-white rounded-2xl border border-slate-200 px-4 py-3.5 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-3"
      >
        <div className="min-w-0 space-y-0.5">
          <div className="text-[11px] font-semibold text-slate-500">
            Sự kiện đang cấu hình tên miền riêng
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-bold text-slate-900 break-words">
              {data.event.name}
            </span>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold border bg-slate-100 text-slate-700 border-slate-200">
              {data.event.status}
            </span>
            {maxDomains !== null && (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold border bg-blue-50 text-[#0A2969] border-blue-200 tabular-nums">
                {currentCount}/{maxDomains} tên miền
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {data.tenantEvents && data.tenantEvents.length > 0 && (
            <div className="flex items-center gap-2">
              <label
                htmlFor="domain-event-switcher"
                className="text-[11px] font-semibold text-slate-600 whitespace-nowrap"
              >
                Đổi sự kiện:
              </label>
              <select
                id="domain-event-switcher"
                aria-label="Chọn sự kiện cần cấu hình tên miền"
                value={eventId}
                disabled={data.tenantEvents.length <= 1}
                onChange={(e) => {
                  if (e.target.value && e.target.value !== eventId) {
                    router.push(`/admin/events/${e.target.value}/domains`);
                  }
                }}
                className="px-3 py-2 rounded-xl text-xs font-semibold border border-slate-200 bg-white text-slate-800 max-w-[280px] disabled:bg-slate-50 disabled:text-slate-500"
              >
                {data.tenantEvents.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {formatEventDomainOptionLabel(ev, maxDomains)}
                  </option>
                ))}
              </select>
            </div>
          )}
          {data.tenantEvents && data.tenantEvents.length > 1 && (
            <Link
              href="/admin/settings/domains"
              className="px-3 py-2 rounded-xl text-[11px] font-bold border border-slate-200 text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              Tất cả sự kiện
            </Link>
          )}
        </div>
      </div>

      {/* Header + Breadcrumb */}
      <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-200">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <Link
              href={`/admin/events/${eventId}/dashboard`}
              className="hover:underline font-semibold text-slate-700"
            >
              ← Bảng điều khiển sự kiện
            </Link>
            <span>/</span>
            <span>Tên miền riêng</span>
          </div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Tên miền riêng — {data.event.name}
          </h1>
          <p className="text-xs text-slate-500">
            Dùng tên miền của công ty hoặc dự án (ví dụ{" "}
            <code className="font-mono">checkin.tencongty.vn</code>) cho link trang đăng ký,
            thiệp mời và mã QR.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/admin/settings/email#custom-domain-email"
            data-testid="domain-email-shortcut"
            className="px-3.5 py-2 rounded-xl text-xs font-bold bg-slate-100 text-slate-800 hover:bg-slate-200 whitespace-nowrap"
          >
            ✉️ Email tên miền riêng
          </Link>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          aria-live="polite"
          className="bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl p-4 text-xs"
        >
          {error}
        </div>
      )}

      {notice && (
        <div
          role="status"
          aria-live="polite"
          className="bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-2xl p-4 text-xs font-semibold"
        >
          ✓ {notice}
        </div>
      )}

      {/* Effective URL First */}
      <div className="bg-blue-50 border border-blue-200 rounded-2xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs font-bold text-blue-950">
              {data.effective.usesCustomDomain
                ? "Link đăng ký chính thức hiện tại (tên miền riêng)"
                : "Link đăng ký đang dùng hiện tại (mặc định của hệ thống)"}
            </div>
            <div className="font-mono text-sm font-bold text-[#0A2969] mt-1 break-all">
              {data.effective.landingUrl}
            </div>
          </div>
          <button
            type="button"
            onClick={() => copyValue("effective", data.effective.landingUrl)}
            className="px-4 py-2 rounded-xl text-xs font-bold text-white shrink-0 cursor-pointer"
            style={{ backgroundColor: "#0A2969" }}
          >
            {copiedKey === "effective" ? "Đã sao chép ✓" : "Sao chép link"}
          </button>
        </div>
        <p className="text-xs text-blue-900/85 leading-relaxed">
          {data.effective.usesCustomDomain ? (
            <>
              <strong>Hoạt động song song:</strong> Link mặc định trước đó của hệ thống vẫn mở
              được bình thường — khách hàng đã nhận vé hoặc đường dẫn cũ không bị ảnh hưởng.
            </>
          ) : (
            <>
              <strong>Không cần chờ đợi:</strong> Link mặc định này luôn hoạt động ổn định trong
              suốt thời gian cài đặt tên miền riêng — bạn có thể gửi ngay cho sale hoặc đưa vào
              bài đăng ngay bây giờ.
            </>
          )}
        </p>
        {data.usingFreeVercelPlatform && (
          <p className="text-[11px] text-blue-900/75 bg-white/70 border border-blue-200/80 rounded-xl px-3 py-2 leading-relaxed">
            <strong>Lưu ý hạ tầng hiện tại:</strong> Nền tảng đang dùng tên miền tạm miễn phí của
            Vercel cho link mặc định. Bạn vẫn gắn được tên miền riêng cho từng sự kiện như bình
            thường; sau này khi nền tảng cập nhật tên miền chính thức, mọi sự kiện và tên miền đã
            gắn vẫn giữ nguyên hoạt động.
          </p>
        )}
      </div>

      {/* 4-Step Clear Onboarding Guide */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
        <h2 className="text-sm font-bold text-slate-900">
          Hướng dẫn 4 bước cài đặt đơn giản
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-1">
            <div className="font-bold text-[#0A2969]">Bước 1 · Bạn nhập tên miền</div>
            <p className="text-[11px] text-slate-600 leading-relaxed">
              Nhập tên miền phụ dành riêng cho sự kiện (VD:{" "}
              <code className="font-mono">checkin.tencongty.vn</code>) rồi bấm thêm.
            </p>
          </div>
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-1">
            <div className="font-bold text-[#0A2969]">Bước 2 · Gửi tin nhắn cho IT</div>
            <p className="text-[11px] text-slate-600 leading-relaxed">
              Bấm <strong>Sao chép gửi IT</strong> để gửi 2 dòng cấu hình trỏ tên miền web (dòng trỏ địa chỉ và dòng mã xác minh). Email gửi đi cần thêm 3 dòng xác thực riêng ở trang{" "}
              <Link
                href="/admin/settings/email#custom-domain-email"
                className="font-semibold text-[#0A2969] underline"
              >
                Tích hợp Email
              </Link>
              .
            </p>
          </div>
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-1">
            <div className="font-bold text-[#0A2969]">Bước 3 · Tự động kiểm tra</div>
            <p className="text-[11px] text-slate-600 leading-relaxed">
              Sau khi IT thêm xong (thường mất 15 phút tới 24 giờ để mạng cập nhật), hệ thống tự kiểm
              tra mỗi 30 giây khi bạn mở trang này (và tự kiểm tra định kỳ theo lịch hệ thống) cho tới
              khi xong bảo mật.
            </p>
          </div>
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-1">
            <div className="font-bold text-[#0A2969]">Bước 4 · Đặt làm link chính</div>
            <p className="text-[11px] text-slate-600 leading-relaxed">
              Khi thấy nhãn <strong>Đã sẵn sàng</strong>, bấm <strong>Đặt làm link chính</strong>{" "}
              (nghĩa là trang đăng ký, thiệp mời và mã QR tạo mới sẽ ưu tiên dùng tên miền này; link
              mặc định cũ vẫn mở được song song).
            </p>
          </div>
        </div>
      </div>

      {/* Add Domain Form (Guarded by SaaS / Plan Limits — M1 keeps form visible & disabled at limit) */}
      {addFormState.mode === "SAAS_DISABLED" ? (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-5 text-xs text-amber-950 space-y-1">
          <div className="font-bold">Tính năng tên miền riêng chưa bật trên môi trường này</div>
          <p className="text-[11px] leading-relaxed">
            Hệ thống đang chạy ở chế độ một địa chỉ cố định nên chưa cho phép gắn thêm tên miền
            riêng cho từng sự kiện. Liên hệ quản trị hệ thống nếu cần bật chế độ đa tên miền.
          </p>
        </div>
      ) : addFormState.mode === "DISABLED_BY_SUPER_ADMIN" ? (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-5 text-xs text-amber-950 space-y-1">
          <div className="font-bold">Quyền thêm tên miền riêng đang tạm tắt cho tổ chức này</div>
          <p className="text-[11px] leading-relaxed">
            Quản trị nền tảng đang tạm tắt quyền gắn tên miền riêng mới (các tên miền đã sẵn sàng bên
            dưới và link mặc định vẫn hoạt động bình thường). Vui lòng liên hệ quản trị nền tảng nếu
            cần mở lại.
          </p>
        </div>
      ) : addFormState.mode === "PLAN_LOCKED" ? (
        <div
          data-testid="domain-plan-locked-box"
          className="bg-amber-50 border border-amber-200 rounded-2xl p-5 text-xs text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="space-y-1">
            <div className="font-bold flex items-center gap-1.5">
              <span aria-hidden="true">🔒</span>
              <span>Gói dịch vụ hiện tại chưa hỗ trợ Tên miền riêng (0 / sự kiện)</span>
            </div>
            <p className="text-[11px] leading-relaxed">
              Nâng cấp gói để gắn tên miền riêng của công ty cho trang đăng ký và thiệp mời (link mặc
              định vẫn hoạt động bình thường).
            </p>
          </div>
          <Link
            href="/admin/billing"
            className="inline-flex items-center justify-center px-4 py-2 rounded-xl text-xs font-bold text-white shrink-0"
            style={{ backgroundColor: "#0A2969" }}
          >
            Nâng cấp để dùng
          </Link>
        </div>
      ) : (
        <form
          onSubmit={handleAddDomain}
          data-testid="add-domain-form"
          className={`bg-white rounded-2xl border p-6 shadow-xs space-y-3 ${
            addFormState.formDisabled ? "border-slate-200 bg-slate-50/60" : "border-slate-200"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900">Gắn tên miền riêng mới</h2>
            {maxDomains !== null && (
              <span data-testid="domain-usage-counter" className="text-[11px] text-slate-600">
                Đang dùng: <strong>{currentCount}/{maxDomains}</strong> tên miền cho sự kiện này
              </span>
            )}
          </div>
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="flex-1">
              <label htmlFor="custom-domain-input" className="sr-only">
                Tên miền riêng
              </label>
              <input
                id="custom-domain-input"
                data-testid="custom-domain-input"
                name="hostname"
                type="text"
                required
                disabled={adding || addFormState.formDisabled}
                autoComplete="off"
                spellCheck={false}
                placeholder="Ví dụ: checkin.tencongty.vn hoặc dangky.duan.com.vn"
                value={newHostname}
                onChange={(e) => setNewHostname(e.target.value)}
                className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-slate-200 font-mono focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-900 disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed"
              />
              {addFormState.atPlanLimit ? (
                <p
                  data-testid="domain-limit-reason"
                  className="text-[11px] text-amber-950 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 mt-2 leading-relaxed"
                >
                  Sự kiện này đã dùng hết {maxDomains} tên miền riêng. Gỡ tên miền cũ bên dưới để thêm
                  tên miền khác, hoặc{" "}
                  <Link
                    href="/admin/billing"
                    className="font-bold text-[#0A2969] underline hover:opacity-80"
                  >
                    nâng cấp gói
                  </Link>{" "}
                  để tăng hạn mức.
                </p>
              ) : (
                <span className="block text-[11px] text-slate-500 mt-1.5 leading-relaxed">
                  Nhập <strong>tên miền phụ</strong> dành riêng cho sự kiện (nên đặt dạng{" "}
                  <code className="font-mono">checkin.tencongty.vn</code> hoặc{" "}
                  <code className="font-mono">dangky.tencongty.vn</code> để không ảnh hưởng website
                  chính của công ty). Không cần gõ <code className="font-mono">https://</code> hay dấu{" "}
                  <code className="font-mono">/</code>.
                </span>
              )}
            </div>
            <button
              type="submit"
              data-testid="add-domain-submit"
              disabled={adding || addFormState.formDisabled}
              className="px-5 py-2.5 rounded-xl text-xs font-bold text-white shrink-0 self-start cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
              style={{ backgroundColor: "#0A2969" }}
            >
              {adding ? "Đang tạo…" : "+ Thêm tên miền riêng"}
            </button>
          </div>
        </form>
      )}

      {/* Domain List */}
      <div className="space-y-4">
        {data.domains.length === 0 ? (
          <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-8 text-center text-xs text-slate-500">
            Sự kiện chưa gắn tên miền riêng nào. Link mặc định ở trên vẫn đang hoạt động bình thường.
          </div>
        ) : (
          data.domains.map((dom) => {
            const techOpen = Boolean(techOpenIds[dom.id]);
            const ins = dom.dnsInstructions;
            const fallbackItBundle = [
              `Nhờ anh/chị IT thêm giúp 2 dòng cấu hình trỏ tên miền web dưới đây cho ${dom.hostname}:`,
              `1) Loại: ${ins.cnameType || "CNAME"} | Tên/Host: ${ins.cnameName} | Giá trị đích: ${ins.cnameTarget} (tắt Proxy nếu dùng Cloudflare)`,
              `2) Loại: ${ins.txtType || "TXT"} | Tên/Host: ${ins.txtName} | Giá trị: ${ins.txtValue}`,
            ].join("\n");
            const itBundle = ins.itBundle || fallbackItBundle;
            const isPendingCheck =
              dom.status === "PENDING_DNS" ||
              dom.status === "PENDING_VERIFY" ||
              dom.status === "SSL_PENDING";

            return (
              <div
                key={dom.id}
                className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-base font-bold text-slate-900">
                        {dom.hostname}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                          TONE_BADGE_CLASS[dom.buyerStatus.tone] || TONE_BADGE_CLASS.neutral
                        }`}
                      >
                        {dom.buyerStatus.label}
                      </span>
                      {dom.isPrimary && (
                        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#0A2969] text-white">
                          Link chính
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                      {dom.buyerStatus.summary}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-1">
                      {dom.lastCheckedAt
                        ? `Vừa kiểm tra lúc ${new Date(dom.lastCheckedAt).toLocaleString("vi-VN", {
                            timeZone: "Asia/Ho_Chi_Minh",
                          })}`
                        : "Chưa kiểm tra lần đầu"}
                      {isPendingCheck &&
                        " · Tự kiểm tra lại mỗi 30 giây khi bạn mở trang này (hoặc bấm \"Kiểm tra lại ngay\")."}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {dom.status !== "ACTIVE" && (
                      <button
                        type="button"
                        onClick={() => handleVerifyNow(dom.id)}
                        disabled={verifyingId === dom.id}
                        className="px-3.5 py-2 rounded-xl text-xs font-bold bg-slate-900 text-white hover:opacity-90 cursor-pointer disabled:opacity-50"
                      >
                        {verifyingId === dom.id ? "Đang kiểm tra..." : "Kiểm tra lại ngay"}
                      </button>
                    )}

                    {dom.status === "ACTIVE" && !dom.isPrimary && (
                      <button
                        type="button"
                        onClick={() => setConfirmPrimaryDomain(dom)}
                        title="Thiệp mời, trang đăng ký và mã QR tạo mới sẽ ưu tiên dùng tên miền này"
                        className="px-3.5 py-2 rounded-xl text-xs font-bold text-white cursor-pointer"
                        style={{ backgroundColor: "#0A2969" }}
                      >
                        Đặt làm link chính
                      </button>
                    )}

                    <button
                      type="button"
                      data-testid={`remove-domain-btn-${dom.id}`}
                      onClick={() => openDeleteModal(dom)}
                      className="px-3 py-2 rounded-xl text-xs font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 cursor-pointer"
                    >
                      Gỡ tên miền riêng
                    </button>
                  </div>
                </div>

                {/* M7: Suggestion to enable custom-domain email once web domain is ACTIVE */}
                {dom.status === "ACTIVE" && (
                  <div
                    data-testid={`domain-ready-email-hint-${dom.id}`}
                    className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs text-emerald-950 leading-relaxed"
                  >
                    Tên miền đã sẵn sàng — bạn có thể gửi email từ địa chỉ trên tên miền này. Vào{" "}
                    <Link
                      href="/admin/settings/email#custom-domain-email"
                      className="font-bold text-[#0A2969] underline hover:opacity-80"
                    >
                      Tích hợp Email → Gửi bằng địa chỉ email tên miền riêng
                    </Link>{" "}
                    để bật.
                  </div>
                )}

                {/* Copy-paste 2 dòng gửi IT (cho tên miền web — M6 & M10) */}
                {dom.status !== "ACTIVE" && (
                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-1">
                        <span className="text-xs font-bold text-slate-900 block">
                          2 dòng cấu hình gửi cho bộ phận IT / quản trị tên miền:
                        </span>
                        <p className="text-[11px] text-slate-600 leading-relaxed">
                          2 dòng này để trỏ <strong>tên miền web</strong> của sự kiện về hệ thống
                          (CNAME + mã xác minh TXT). Email gửi đi cần thêm{" "}
                          <strong>3 dòng xác thực riêng</strong> — xem ở{" "}
                          <Link
                            href="/admin/settings/email#custom-domain-email"
                            className="font-bold text-[#0A2969] underline hover:opacity-80"
                          >
                            trang Tích hợp Email
                          </Link>
                          .
                        </p>
                        <span className="text-[11px] text-slate-500 block">
                          Bạn chỉ cần bấm nút bên phải để sao chép sẵn toàn bộ tin nhắn gửi IT (không
                          cần tự nhập tay từng dòng kỹ thuật).
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => copyValue(`bundle-${dom.id}`, itBundle)}
                        className="px-3.5 py-2 rounded-xl bg-[#0A2969] text-white text-[11px] font-bold hover:opacity-95 cursor-pointer shrink-0"
                      >
                        {copiedKey === `bundle-${dom.id}`
                          ? "Đã sao chép gửi IT ✓"
                          : "📋 Sao chép gửi IT"}
                      </button>
                    </div>

                    <div className="space-y-2 text-xs">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-white rounded-xl border border-slate-200 p-3">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-bold text-slate-800">
                              Dòng 1 — Trỏ địa chỉ web về hệ thống
                            </span>
                            <span className="px-2 py-0.5 rounded bg-slate-100 border border-slate-300 font-mono text-[10px] font-bold text-slate-800">
                              Loại: {ins.cnameType || "CNAME"}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-600">
                            Dòng CNAME này bảo trình duyệt: tên miền này trỏ về hệ thống check-in. Giá
                            trị đích bên dưới là địa chỉ máy chủ của hệ thống để IT dán vào — bạn chỉ
                            cần sao chép.
                          </p>
                          <div className="font-mono text-[11px] text-slate-700 break-all">
                            Tên/Host: <strong>{ins.cnameName}</strong> → Giá trị đích:{" "}
                            <strong>{ins.cnameTarget}</strong>
                          </div>
                          {ins.cnameShortName && ins.cnameShortName !== ins.cnameName && (
                            <div className="text-[11px] text-slate-500">
                              Mẹo cho IT: Nếu trang quản lý tên miền (Tenten, Mắt Bão, Nhân Hòa…) tự
                              nối sẵn <code className="font-mono">.{ins.rootDomain}</code>, ô Tên/Host
                              chỉ cần nhập <strong className="font-mono">{ins.cnameShortName}</strong>.
                              Nếu dùng Cloudflare, nhờ IT <strong>tắt chế độ trung gian Proxy (chọn biểu tượng đám mây xám)</strong>{" "}
                              để hệ thống cấp bảo mật HTTPS trực tiếp.
                            </div>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => copyValue(`cname-${dom.id}`, ins.cnameTarget)}
                          className="px-3 py-1.5 rounded-lg bg-slate-100 text-[11px] font-bold text-slate-800 hover:bg-slate-200 shrink-0 cursor-pointer"
                        >
                          {copiedKey === `cname-${dom.id}` ? "Đã sao chép ✓" : "Sao chép giá trị"}
                        </button>
                      </div>

                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-white rounded-xl border border-slate-200 p-3">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-bold text-slate-800">
                              Dòng 2 — Mã xác minh quyền sở hữu
                            </span>
                            <span className="px-2 py-0.5 rounded bg-slate-100 border border-slate-300 font-mono text-[10px] font-bold text-slate-800">
                              Loại: {ins.txtType || "TXT"}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-600">
                            Dòng TXT (có tiền tố xác minh{" "}
                            <code className="font-mono">{data.txtPrefix}</code>) chứng minh bạn là chủ
                            tên miền — bạn chỉ cần sao chép gửi IT.
                          </p>
                          <div className="font-mono text-[11px] text-slate-700 break-all">
                            Tên/Host: <strong>{ins.txtName}</strong> → Giá trị:{" "}
                            <strong>{ins.txtValue}</strong>
                          </div>
                          {ins.txtShortName && ins.txtShortName !== ins.txtName && (
                            <div className="text-[11px] text-slate-500">
                              Mẹo cho IT: Nếu trang tên miền tự nối đuôi{" "}
                              <code className="font-mono">.{ins.rootDomain}</code>, ô Tên/Host nhập{" "}
                              <strong className="font-mono">{ins.txtShortName}</strong>.
                            </div>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => copyValue(`txt-${dom.id}`, ins.txtValue)}
                          className="px-3 py-1.5 rounded-lg bg-slate-100 text-[11px] font-bold text-slate-800 hover:bg-slate-200 shrink-0 cursor-pointer"
                        >
                          {copiedKey === `txt-${dom.id}` ? "Đã sao chép ✓" : "Sao chép giá trị"}
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* Collapsible Technical Details (Closed by default) */}
                <div>
                  <button
                    type="button"
                    onClick={() =>
                      setTechOpenIds((prev) => ({ ...prev, [dom.id]: !techOpen }))
                    }
                    className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
                  >
                    {techOpen
                      ? "Ẩn phần dành cho người phụ trách kỹ thuật ▲"
                      : "Chỉ dành cho người phụ trách kỹ thuật ▼"}
                  </button>

                  {techOpen && (
                    <div className="mt-2 rounded-xl bg-slate-900 text-slate-100 p-3.5 font-mono text-[11px] space-y-1">
                      <div>Trạng thái xử lý: {dom.buyerStatus.label}</div>
                      <div>
                        Kết nối an toàn (HTTPS — biểu tượng ổ khoá trên trình duyệt):{" "}
                        {dom.sslStatus === "ISSUED" ? "Đã kích hoạt" : "Đang cấp phát"}
                      </div>
                      <div>
                        Kiểm tra gần nhất:{" "}
                        {dom.lastCheckedAt
                          ? new Date(dom.lastCheckedAt).toLocaleString("vi-VN", {
                              timeZone: "Asia/Ho_Chi_Minh",
                            })
                          : "chưa kiểm tra"}
                      </div>
                      {dom.lastError && (
                        <div>Ghi chú kỹ thuật gần nhất: {dom.lastError}</div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* 2-Step Confirm Modal: Đặt làm link chính */}
      {confirmPrimaryDomain && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-6 space-y-4 shadow-xl">
            <h3 className="text-base font-bold text-slate-900">
              Xác nhận đổi link chính của sự kiện
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Thư mời điện tử mới, trang đăng ký và mã QR tạo sau thời điểm này sẽ dùng{" "}
              <strong className="font-mono text-slate-900">
                https://{confirmPrimaryDomain.hostname}
              </strong>
              . Link mặc định trước đây vẫn hoạt động song song cho khách đã nhận vé.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmPrimaryDomain(null)}
                disabled={mutatingId === confirmPrimaryDomain.id}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-100 text-slate-700 hover:bg-slate-200 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => executeSetPrimary(confirmPrimaryDomain)}
                disabled={mutatingId === confirmPrimaryDomain.id}
                className="px-4 py-2 rounded-xl text-xs font-bold text-white cursor-pointer disabled:opacity-50"
                style={{ backgroundColor: "#0A2969" }}
              >
                {mutatingId === confirmPrimaryDomain.id
                  ? "Đang áp dụng..."
                  : "Xác nhận đặt làm link chính"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 2-Step Confirm Modal: Gỡ tên miền riêng */}
      {confirmDeleteDomain && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-6 space-y-4 shadow-xl">
            <h3 className="text-base font-bold text-rose-900">
              Xác nhận gỡ tên miền riêng
            </h3>
            <p className="text-xs text-slate-700 leading-relaxed">
              Bạn chuẩn bị gỡ{" "}
              <strong className="font-mono text-slate-900">
                {confirmDeleteDomain.hostname}
              </strong>
              .{" "}
              <span className="text-rose-700 font-semibold">
                Lưu ý vận hành: Mọi đường link web đã gửi hoặc QR in theo địa chỉ tên miền này sẽ
                không mở được trên trình duyệt sau khi gỡ. Vé đã phát trong hệ thống vẫn giữ nguyên
                và vẫn quét check-in bình thường tại quầy.
              </span>
            </p>

            {confirmDeleteDomain.isPrimary && data.event.status === "OPEN" && (
              <div className="space-y-1.5 bg-amber-50 border border-amber-200 rounded-xl p-3">
                <label
                  htmlFor="replacement-primary-select"
                  className="block text-xs font-bold text-amber-950"
                >
                  Sự kiện đang mở — Chọn link chính thay thế ngay:
                </label>
                <select
                  id="replacement-primary-select"
                  value={replacementChoice}
                  onChange={(e) => setReplacementChoice(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-amber-300 bg-white"
                >
                  <option value="SUBDOMAIN">
                    Quay về link mặc định của hệ thống
                  </option>
                  {otherActiveCustomDomains.map((d) => (
                    <option key={d.id} value={d.id}>
                      Chuyển sang {d.hostname}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteDomain(null)}
                disabled={mutatingId === confirmDeleteDomain.id}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-100 text-slate-700 hover:bg-slate-200 cursor-pointer"
              >
                Quay lại
              </button>
              <button
                type="button"
                onClick={() => executeDeleteDomain(confirmDeleteDomain)}
                disabled={mutatingId === confirmDeleteDomain.id}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-rose-600 text-white hover:bg-rose-700 cursor-pointer disabled:opacity-50"
              >
                {mutatingId === confirmDeleteDomain.id ? "Đang gỡ..." : "Xác nhận gỡ"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
