"use client";

import React, { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";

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
    cnameName: string;
    cnameTarget: string;
    txtName: string;
    txtValue: string;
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
  cnameTarget: string;
  txtPrefix: string;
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

  // 2-step confirmation modals/panels (§17.7, §18.12)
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

  // Auto-poll pending domains every 30s (§18.6)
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

  async function handleAddDomain(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = newHostname.trim();
    if (!cleaned) return;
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
        `Đã thêm tên miền ${json.hostname}. Hãy gửi 2 dòng cấu hình bên dưới cho bộ phận IT / quản trị tên miền.`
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
        `Đã chuyển link chính của sự kiện sang https://${domain.hostname}. Thư mời và mã QR mới sẽ dùng địa chỉ này.`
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

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Header + Breadcrumb */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2 text-xs text-slate-500 mb-1">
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
          <p className="text-xs text-slate-500 mt-1">
            Dùng địa chỉ website riêng của chủ đầu tư hoặc sự kiện cho trang đăng ký và mã vé QR.
          </p>
        </div>
        <Link
          href="/admin/settings/email"
          className="px-3.5 py-2 rounded-xl text-xs font-bold bg-slate-100 text-slate-800 hover:bg-slate-200"
        >
          ✉️ Tích hợp Email Mức 2
        </Link>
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

      {/* Effective URL First (§18.6, §18.7) */}
      <div className="bg-blue-50 border border-blue-200 rounded-2xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs font-bold text-blue-950">
              Link đăng ký đang hoạt động chính thức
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
        <p className="text-xs text-blue-900/80">
          <strong>Cam kết dự phòng:</strong> Link đăng ký dự phòng luôn hoạt động bình thường
          trong suốt thời gian chờ cài đặt tên miền riêng — bạn có thể gửi ngay cho sale hoặc
          đưa vào bài đăng mà không cần đợi IT.
        </p>
      </div>

      {/* Add Domain Form */}
      <form
        onSubmit={handleAddDomain}
        className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-3"
      >
        <h2 className="text-sm font-bold text-slate-900">Gắn tên miền riêng mới</h2>
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="flex-1">
            <label htmlFor="custom-domain-input" className="sr-only">
              Tên miền riêng
            </label>
            <input
              id="custom-domain-input"
              name="hostname"
              type="text"
              required
              autoComplete="off"
              spellCheck={false}
              placeholder="Ví dụ: checkin-skyview.chudautu.vn"
              value={newHostname}
              onChange={(e) => setNewHostname(e.target.value)}
              className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-slate-200 font-mono focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-900"
            />
            <span className="block text-[11px] text-slate-500 mt-1">
              Chỉ nhập tên miền con (ví dụ <code className="font-mono">checkin.tencongty.vn</code>),
              không nhập <code className="font-mono">https://</code> hay dấu <code className="font-mono">/</code>.
            </span>
          </div>
          <button
            type="submit"
            disabled={adding}
            className="px-5 py-2.5 rounded-xl text-xs font-bold text-white shrink-0 self-start cursor-pointer disabled:opacity-50"
            style={{ backgroundColor: "#0A2969" }}
          >
            {adding ? "Đang tạo…" : "+ Thêm tên miền riêng"}
          </button>
        </div>
      </form>

      {/* Domain List */}
      <div className="space-y-4">
        {data.domains.length === 0 ? (
          <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-8 text-center text-xs text-slate-500">
            Sự kiện chưa gắn tên miền riêng nào. Link mặc định ở trên vẫn đang hoạt động bình thường.
          </div>
        ) : (
          data.domains.map((dom) => {
            const techOpen = Boolean(techOpenIds[dom.id]);
            const itBundle = [
              `Nhờ anh/chị IT thêm giúp 2 dòng cấu hình tên miền dưới đây cho ${dom.hostname}:`,
              `1) Dòng 1 (Trỏ địa chỉ): Tên/Host: ${dom.dnsInstructions.cnameName} | Giá trị đích: ${dom.dnsInstructions.cnameTarget}`,
              `2) Dòng 2 (Mã xác minh): Tên/Host: ${dom.dnsInstructions.txtName} | Giá trị: ${dom.dnsInstructions.txtValue}`,
            ].join("\n");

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
                        className="px-3.5 py-2 rounded-xl text-xs font-bold text-white cursor-pointer"
                        style={{ backgroundColor: "#0A2969" }}
                      >
                        Đặt làm link chính
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setReplacementChoice(
                          otherActiveCustomDomains.length > 0 ? "SUBDOMAIN" : "SUBDOMAIN"
                        );
                        setConfirmDeleteDomain(dom);
                      }}
                      className="px-3 py-2 rounded-xl text-xs font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 cursor-pointer"
                    >
                      Gỡ tên miền riêng
                    </button>
                  </div>
                </div>

                {/* Copy-paste 2 dòng gửi IT (§18.6) */}
                {dom.status !== "ACTIVE" && (
                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900">
                        2 dòng cấu hình gửi cho bộ phận IT / quản trị tên miền:
                      </span>
                      <button
                        type="button"
                        onClick={() => copyValue(`bundle-${dom.id}`, itBundle)}
                        className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-[11px] font-bold text-slate-800 hover:bg-slate-100 cursor-pointer"
                      >
                        {copiedKey === `bundle-${dom.id}`
                          ? "Đã sao chép toàn bộ ✓"
                          : "Sao chép gửi IT"}
                      </button>
                    </div>

                    <div className="space-y-2 text-xs">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-white rounded-xl border border-slate-200 p-3">
                        <div className="space-y-0.5 min-w-0">
                          <div className="font-bold text-slate-800">Dòng 1 — Trỏ địa chỉ về hệ thống</div>
                          <div className="font-mono text-[11px] text-slate-700 break-all">
                            Tên/Host: <strong>{dom.dnsInstructions.cnameName}</strong> → Giá
                            trị đích: <strong>{dom.dnsInstructions.cnameTarget}</strong>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            copyValue(
                              `cname-${dom.id}`,
                              dom.dnsInstructions.cnameTarget
                            )
                          }
                          className="px-3 py-1.5 rounded-lg bg-slate-100 text-[11px] font-bold text-slate-800 hover:bg-slate-200 shrink-0 cursor-pointer"
                        >
                          {copiedKey === `cname-${dom.id}` ? "Đã sao chép ✓" : "Sao chép giá trị"}
                        </button>
                      </div>

                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-white rounded-xl border border-slate-200 p-3">
                        <div className="space-y-0.5 min-w-0">
                          <div className="font-bold text-slate-800">Dòng 2 — Mã xác minh quyền sở hữu</div>
                          <div className="font-mono text-[11px] text-slate-700 break-all">
                            Tên/Host: <strong>{dom.dnsInstructions.txtName}</strong> → Giá
                            trị: <strong>{dom.dnsInstructions.txtValue}</strong>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            copyValue(`txt-${dom.id}`, dom.dnsInstructions.txtValue)
                          }
                          className="px-3 py-1.5 rounded-lg bg-slate-100 text-[11px] font-bold text-slate-800 hover:bg-slate-200 shrink-0 cursor-pointer"
                        >
                          {copiedKey === `txt-${dom.id}` ? "Đã sao chép ✓" : "Sao chép giá trị"}
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* Collapsible Technical Details (Closed by default per §18.7) */}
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
                      <div>Kết nối an toàn: {dom.sslStatus === "ISSUED" ? "Đã kích hoạt" : "Đang cấp phát"}</div>
                      <div>
                        Kiểm tra gần nhất:{" "}
                        {dom.lastCheckedAt
                          ? new Date(dom.lastCheckedAt).toLocaleString("vi-VN", {
                              timeZone: "Asia/Ho_Chi_Minh",
                            })
                          : "chưa kiểm tra"}
                      </div>
                      {dom.lastError && <div>Ghi chú kỹ thuật gần nhất: {dom.lastError}</div>}
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* 2-Step Confirm Modal: Đặt làm link chính (§17.7, §18.12) */}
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
              . Link dự phòng mặc định trước đây vẫn hoạt động bình thường cho khách đã nhận vé.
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

      {/* 2-Step Confirm Modal: Gỡ tên miền riêng (§17.7, §18.12) */}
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
                Lưu ý vận hành: Mọi đường link và mã QR đã in theo tên miền này có thể không
                còn truy cập được sau khi gỡ.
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
