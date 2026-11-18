"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { formatVietnamTimestamp } from "@/lib/format/datetime";

interface OverviewData {
  tenant: {
    id: string;
    name: string;
    slug: string;
    status: "ACTIVE" | "SUSPENDED";
    plan: "INTERNAL" | "STANDARD" | "PREMIUM" | "CUSTOM";
    planLimits: Record<string, number | null> | null;
    effectiveLimits: {
      maxOpenEvents: number | null;
      maxRegistrationsPerEvent: number | null;
      maxCustomDomainsPerEvent: number | null;
      maxUsers: number | null;
    };
    contactName: string | null;
    contactPhone: string | null;
    contactEmail: string | null;
    address: string | null;
    notes: string | null;
    registrationSource: string;
    planStartedAt: string | null;
    planExpiresAt: string | null;
    expiryAlert: { level: string; daysRemaining: number | null };
    allowCustomDomains: boolean;
    maxCustomDomainsPerEvent: number | null;
    suspendedAt: string | null;
    suspendedReason: string | null;
    hasOpenEvents: boolean;
    createdAt: string;
  };
  planHistory: Array<{
    id: string;
    createdAt: string;
    actorName: string | null;
    actorEmail: string | null;
    detail: Record<string, any>;
  }>;
  metrics: {
    events: { total: number; open: number; draft: number; closed: number; archived: number };
    registrations: {
      total: number;
      registered: number;
      checkedIn: number;
      thisMonth: number;
      attendanceRatePct: number | null;
    };
    emailThisMonth: { sent: number; failed: number };
    users: { total: number; active: number };
    domainsCount: number;
  };
  domains: Array<{
    id: string;
    hostname: string;
    type: string;
    status: string;
    sslStatus: string | null;
    isPrimary: boolean;
    lastError: string | null;
  }>;
  users: Array<{
    id: string;
    name: string;
    email: string;
    phone: string | null;
    role: string;
    isActive: boolean;
    inviteState: "PENDING" | "ACCEPTED" | "EXPIRED" | "FAILED";
    inviteExpiresAt: string | null;
    mustChangePassword: boolean;
    lockedUntilAt: string | null;
    lastLoginAt: string | null;
  }>;
  auditLogs: Array<{
    id: string;
    action: string;
    entityType: string;
    entityId: string | null;
    detail: Record<string, any>;
    ip: string | null;
    createdAt: string;
    actorName: string | null;
    actorEmail: string | null;
  }>;
}

function formatLimit(v: number | null) {
  return v === null ? "Không giới hạn" : String(v);
}

export default function SuperTenantDetailPage() {
  const params = useParams();
  const tenantId = params.id as string;

  const [data, setData] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; message: string } | null>(null);

  // Editable Block 1 form state
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [contactName, setContactName] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [address, setAddress] = useState("");
  const [notes, setNotes] = useState("");
  const [plan, setPlan] = useState<"INTERNAL" | "STANDARD" | "PREMIUM" | "CUSTOM">("STANDARD");
  const [planExpiresAt, setPlanExpiresAt] = useState("");
  const [allowCustomDomains, setAllowCustomDomains] = useState(true);
  const [maxOpenEvents, setMaxOpenEvents] = useState("");
  const [maxRegsPerEvent, setMaxRegsPerEvent] = useState("");
  const [maxDomainsPerEvent, setMaxDomainsPerEvent] = useState("");
  const [maxUsers, setMaxUsers] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);

  // Suspend modal
  const [suspendModalOpen, setSuspendModalOpen] = useState(false);
  const [suspendReason, setSuspendReason] = useState("");
  const [suspending, setSuspending] = useState(false);

  const [userBusyId, setUserBusyId] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setError(null);
    try {
      const res = await fetch(`/api/super/tenants/${tenantId}/overview`);
      const json = await res.json();
      if (!res.ok) {
        if (res.status === 404 && json.error?.code === "NOT_FOUND") {
          throw new Error(
            "Phiên Super Admin không còn hiệu lực hoặc bạn đang đăng nhập bằng tài khoản tổ chức. Vui lòng đăng nhập lại bằng tài khoản SUPER_ADMIN."
          );
        }
        throw new Error(json.error?.message || "Không thể tải chi tiết tổ chức");
      }
      setData(json);
      const t = json.tenant;
      setName(t.name || "");
      setSlug(t.slug || "");
      setContactName(t.contactName || "");
      setContactPhone(t.contactPhone || "");
      setContactEmail(t.contactEmail || "");
      setAddress(t.address || "");
      setNotes(t.notes || "");
      setPlan(t.plan);
      setPlanExpiresAt(t.planExpiresAt ? t.planExpiresAt.slice(0, 10) : "");
      setAllowCustomDomains(Boolean(t.allowCustomDomains));
      const ov = (t.planLimits || {}) as Record<string, number | null>;
      setMaxOpenEvents(ov.maxOpenEvents != null ? String(ov.maxOpenEvents) : "");
      setMaxRegsPerEvent(ov.maxRegistrationsPerEvent != null ? String(ov.maxRegistrationsPerEvent) : "");
      setMaxDomainsPerEvent(
        t.maxCustomDomainsPerEvent != null
          ? String(t.maxCustomDomainsPerEvent)
          : ov.maxCustomDomainsPerEvent != null
            ? String(ov.maxCustomDomainsPerEvent)
            : ""
      );
      setMaxUsers(ov.maxUsers != null ? String(ov.maxUsers) : "");
    } catch (err: any) {
      setError(err.message || "Lỗi tải dữ liệu");
    } finally {
      setLoading(false);
    }
  }, [tenantId]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  async function handleSaveTenant(e: React.FormEvent) {
    e.preventDefault();
    if (!data) return;
    setSavingProfile(true);
    setNotice(null);

    const parsedLimits: Record<string, number> = {};
    if (maxOpenEvents.trim() !== "") parsedLimits.maxOpenEvents = Math.max(0, parseInt(maxOpenEvents, 10));
    if (maxRegsPerEvent.trim() !== "") {
      parsedLimits.maxRegistrationsPerEvent = Math.max(0, parseInt(maxRegsPerEvent, 10));
    }
    if (maxDomainsPerEvent.trim() !== "") {
      parsedLimits.maxCustomDomainsPerEvent = Math.max(0, parseInt(maxDomainsPerEvent, 10));
    }
    if (maxUsers.trim() !== "") parsedLimits.maxUsers = Math.max(0, parseInt(maxUsers, 10));

    try {
      const res = await fetch(`/api/super/tenants/${tenantId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          slug: data.tenant.hasOpenEvents ? undefined : slug.trim(),
          contactName: contactName.trim(),
          contactPhone: contactPhone.trim(),
          contactEmail: contactEmail.trim(),
          address: address.trim() || null,
          notes: notes.trim() || null,
          plan,
          planExpiresAt: planExpiresAt.trim() ? `${planExpiresAt.trim()}T23:59:59+07:00` : null,
          allowCustomDomains,
          maxCustomDomainsPerEvent:
            maxDomainsPerEvent.trim() === "" ? null : Math.max(0, parseInt(maxDomainsPerEvent, 10)),
          planLimits: Object.keys(parsedLimits).length > 0 ? parsedLimits : null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error?.message || "Không thể lưu cập nhật tổ chức");
      }
      setNotice({ ok: true, message: "Đã lưu thông tin & cấu hình gói của tổ chức." });
      await loadOverview();
    } catch (err: any) {
      setNotice({ ok: false, message: err.message || "Lỗi cập nhật" });
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleStatusToggle(nextStatus: "ACTIVE" | "SUSPENDED") {
    setSuspending(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/super/tenants/${tenantId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          nextStatus === "SUSPENDED"
            ? { status: "SUSPENDED", suspendedReason: suspendReason.trim() }
            : { status: "ACTIVE" }
        ),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error?.message || "Không thể đổi trạng thái tổ chức");
      }
      setSuspendModalOpen(false);
      setSuspendReason("");
      setNotice({
        ok: true,
        message:
          nextStatus === "SUSPENDED"
            ? "Đã tạm khoá tổ chức và thu hồi ngay toàn bộ phiên đăng nhập."
            : "Đã mở lại tổ chức.",
      });
      await loadOverview();
    } catch (err: any) {
      setNotice({ ok: false, message: err.message || "Lỗi thao tác" });
    } finally {
      setSuspending(false);
    }
  }

  async function handleUserAction(
    userId: string,
    action: "resend-invite" | "reset-password" | "unlock" | "lock" | "activate"
  ) {
    setUserBusyId(userId);
    setNotice(null);
    try {
      const res = await fetch(`/api/super/tenants/${tenantId}/users/${userId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error?.message || "Không thể xử lý tài khoản");
      }
      const msg =
        json.result?.message ||
        (action === "unlock"
          ? "Đã mở khoá tạm tài khoản."
          : action === "lock"
            ? "Đã khoá tài khoản và thu hồi mọi phiên."
            : action === "activate"
              ? "Đã mở lại tài khoản."
              : "Thao tác thành công.");
      setNotice({ ok: json.result?.sent !== false, message: msg });
      await loadOverview();
    } catch (err: any) {
      setNotice({ ok: false, message: err.message || "Lỗi thao tác" });
    } finally {
      setUserBusyId(null);
    }
  }

  if (loading) {
    return (
      <div className="p-12 text-center text-sm text-slate-500">
        Đang tải chi tiết tổ chức…
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="space-y-4">
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm">
          {error || "Không tìm thấy tổ chức."}
        </div>
        <Link href="/super" className="text-xs font-semibold text-blue-900 underline">
          ← Quay lại Super Admin Console
        </Link>
      </div>
    );
  }

  const { tenant, metrics, domains, users, planHistory, auditLogs } = data;

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <Link href="/super" className="text-xs font-semibold text-blue-900 hover:underline">
            ← Danh sách tổ chức
          </Link>
          <div className="flex items-center gap-2.5 mt-1">
            <h1 className="text-2xl font-bold text-slate-900">{tenant.name}</h1>
            <span
              className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                tenant.status === "ACTIVE"
                  ? "bg-emerald-100 text-emerald-800"
                  : "bg-rose-100 text-rose-800"
              }`}
            >
              {tenant.status === "ACTIVE" ? "Đang hoạt động" : "Đang tạm khoá"}
            </span>
          </div>
          <div className="text-xs text-slate-500 mt-0.5">
            Slug: <code className="bg-slate-100 px-1.5 py-0.5 rounded">{tenant.slug}</code> • Nguồn:{" "}
            {tenant.registrationSource} • Tạo lúc {formatVietnamTimestamp(tenant.createdAt)}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {tenant.status === "ACTIVE" ? (
            <button
              type="button"
              onClick={() => setSuspendModalOpen(true)}
              className="px-4 py-2 rounded-xl text-xs font-bold bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 cursor-pointer"
            >
              Tạm khoá tổ chức
            </button>
          ) : (
            <button
              type="button"
              disabled={suspending}
              onClick={() => handleStatusToggle("ACTIVE")}
              className="px-4 py-2 rounded-xl text-xs font-bold bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer"
            >
              {suspending ? "Đang mở…" : "Mở lại tổ chức"}
            </button>
          )}
        </div>
      </div>

      {notice && (
        <div
          role={notice.ok ? "status" : "alert"}
          className={`p-4 rounded-xl border text-sm font-medium ${
            notice.ok
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          {notice.message}
        </div>
      )}

      {tenant.expiryAlert.level !== "NONE" && (
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-300 text-amber-950 text-xs font-medium">
          {tenant.expiryAlert.level === "EXPIRED"
            ? `Gói dịch vụ đã quá hạn (${tenant.planExpiresAt ? formatVietnamTimestamp(tenant.planExpiresAt) : ""}). Hệ thống không tự khoá — Super Admin chủ động tạm khoá nếu cần.`
            : `Cảnh báo hết hạn gói: còn ${tenant.expiryAlert.daysRemaining} ngày (${tenant.planExpiresAt ? formatVietnamTimestamp(tenant.planExpiresAt) : ""}).`}
        </div>
      )}

      {tenant.suspendedReason && (
        <div className="p-4 rounded-2xl bg-slate-100 border border-slate-300 text-slate-800 text-xs">
          <strong>Lịch sử tạm khoá gần nhất:</strong> {tenant.suspendedReason}{" "}
          {tenant.suspendedAt ? `(${formatVietnamTimestamp(tenant.suspendedAt)})` : ""}
        </div>
      )}

      {/* BLOCK 1: Thông tin đăng ký gói & Lịch sử đổi gói (§10.6, §17.11) */}
      <section className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-5">
        <div className="border-b border-slate-100 pb-3">
          <h2 className="text-base font-bold text-slate-900">1. Thông tin đăng ký gói &amp; Liên hệ</h2>
          <p className="text-xs text-slate-500">
            Người liên hệ dùng cho vận hành (hết hạn, domain), tách biệt với tài khoản đăng nhập của Admin.
          </p>
        </div>

        <form onSubmit={handleSaveTenant} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Tên tổ chức *</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Slug {tenant.hasOpenEvents && "(đã khoá vì có sự kiện OPEN)"}
              </label>
              <input
                type="text"
                disabled={tenant.hasOpenEvents}
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm disabled:bg-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Gói dịch vụ</label>
              <select
                value={plan}
                onChange={(e) => setPlan(e.target.value as any)}
                className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm bg-white"
              >
                <option value="INTERNAL">INTERNAL</option>
                <option value="STANDARD">STANDARD</option>
                <option value="PREMIUM">PREMIUM</option>
                <option value="CUSTOM">CUSTOM</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Người liên hệ chính *</label>
              <input
                type="text"
                required
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">SĐT liên hệ *</label>
              <input
                type="tel"
                required
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Email liên hệ *</label>
              <input
                type="email"
                required
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Ngày hết hạn gói</label>
              <input
                type="date"
                value={planExpiresAt}
                onChange={(e) => setPlanExpiresAt(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Địa chỉ tổ chức</label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 pt-2 border-t border-slate-100">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Max sự kiện OPEN (Mặc định: {formatLimit(tenant.effectiveLimits.maxOpenEvents)})
              </label>
              <input
                type="number"
                min={0}
                placeholder="Theo gói"
                value={maxOpenEvents}
                onChange={(e) => setMaxOpenEvents(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Max đăng ký / sự kiện
              </label>
              <input
                type="number"
                min={0}
                placeholder="Theo gói"
                value={maxRegsPerEvent}
                onChange={(e) => setMaxRegsPerEvent(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Max custom domain / sự kiện
              </label>
              <input
                type="number"
                min={0}
                placeholder="Theo gói"
                value={maxDomainsPerEvent}
                onChange={(e) => setMaxDomainsPerEvent(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Max tài khoản nội bộ
              </label>
              <input
                type="number"
                min={0}
                placeholder="Theo gói"
                value={maxUsers}
                onChange={(e) => setMaxUsers(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Ghi chú nội bộ (chỉ Super Admin thấy)
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>
            <div className="pt-5">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowCustomDomains}
                  onChange={(e) => setAllowCustomDomains(e.target.checked)}
                />
                Cho phép tổ chức tự thêm Tên miền riêng (Custom Domain)
              </label>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingProfile}
              className="px-5 py-2.5 rounded-xl text-xs font-bold text-white cursor-pointer disabled:opacity-50"
              style={{ backgroundColor: "#0A2969" }}
            >
              {savingProfile ? "Đang lưu…" : "Lưu hồ sơ & hạn mức gói"}
            </button>
          </div>
        </form>

        {planHistory.length > 0 && (
          <div className="pt-4 border-t border-slate-100 space-y-2">
            <h3 className="text-xs font-bold text-slate-700 uppercase">Lịch sử thay đổi gói</h3>
            <div className="space-y-1.5 text-xs text-slate-600">
              {planHistory.map((h) => (
                <div key={h.id} className="flex flex-wrap gap-2 bg-slate-50 px-3 py-2 rounded-lg">
                  <span className="font-semibold text-slate-800">
                    {formatVietnamTimestamp(h.createdAt)}
                  </span>
                  <span>
                    {h.detail?.previousPlan} → {h.detail?.newPlan}
                  </span>
                  <span className="text-slate-500">
                    (bởi {h.actorName || h.actorEmail || "Super Admin"})
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* BLOCK 2: Chỉ số tổng hợp & truy cập nhanh sự kiện (§10.6, §10.8 nhóm 10) */}
      <section className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-4">
        <div>
          <h2 className="text-base font-bold text-slate-900">2. Chỉ số tổng hợp (Bấm số để mở danh sách)</h2>
          <p className="text-xs text-slate-500">
            Mọi chỉ số bấm được tới danh sách sự kiện / tài khoản / giám sát tương ứng của tổ chức.
          </p>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-5 gap-3 text-center">
          <Link
            href={`/super?tab=events&tenantId=${tenantId}`}
            className="p-3 rounded-xl bg-slate-50 border border-slate-200 hover:border-blue-500 transition-colors block"
          >
            <div className="text-[11px] font-semibold text-slate-500 whitespace-nowrap">Sự kiện OPEN</div>
            <div className="text-2xl font-black text-blue-900 mt-1">
              {metrics.events.open} / {metrics.events.total}
            </div>
            <div className="text-[11px] text-slate-500">
              Nháp: {metrics.events.draft} • Đóng: {metrics.events.closed}
            </div>
          </Link>

          <Link
            href={`/super?tab=events&tenantId=${tenantId}&status=OPEN`}
            className="p-3 rounded-xl bg-slate-50 border border-slate-200 hover:border-blue-500 transition-colors block"
          >
            <div className="text-[11px] font-semibold text-slate-500 whitespace-nowrap">ĐK tháng này</div>
            <div className="text-2xl font-black text-slate-900 mt-1">
              {metrics.registrations.thisMonth}
            </div>
            <div className="text-[11px] text-slate-500">Tổng: {metrics.registrations.total}</div>
          </Link>

          <Link
            href={`/super?tab=events&tenantId=${tenantId}`}
            className="p-3 rounded-xl bg-slate-50 border border-slate-200 hover:border-emerald-500 transition-colors block"
          >
            <div className="text-[11px] font-semibold text-slate-500 whitespace-nowrap">Đã đến</div>
            <div className="text-2xl font-black text-emerald-700 mt-1">
              {metrics.registrations.checkedIn}
            </div>
            <div className="text-[11px] text-slate-500">
              {metrics.registrations.attendanceRatePct !== null
                ? `${metrics.registrations.attendanceRatePct}%`
                : "—"}
            </div>
          </Link>

          <Link
            href="/super?tab=ops"
            className="p-3 rounded-xl bg-slate-50 border border-slate-200 hover:border-blue-500 transition-colors block"
          >
            <div className="text-[11px] font-semibold text-slate-500 whitespace-nowrap">Email tháng</div>
            <div className="text-2xl font-black text-slate-900 mt-1">
              {metrics.emailThisMonth.sent}
            </div>
            <div className="text-[11px] text-rose-600">
              Lỗi/Bounce: {metrics.emailThisMonth.failed}
            </div>
          </Link>

          <a
            href="#tenant-users-block"
            className="p-3 rounded-xl bg-slate-50 border border-slate-200 hover:border-blue-500 transition-colors block"
          >
            <div className="text-[11px] font-semibold text-slate-500 whitespace-nowrap">Tài khoản</div>
            <div className="text-2xl font-black text-slate-900 mt-1">
              {metrics.users.active} / {metrics.users.total}
            </div>
            <div className="text-[11px] text-slate-500">
              Max: {formatLimit(tenant.effectiveLimits.maxUsers)}
            </div>
          </a>
        </div>

        {domains.length > 0 && (
          <div className="pt-2">
            <h3 className="text-xs font-bold text-slate-700 uppercase mb-2">
              Tên miền riêng ({domains.length})
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
              {domains.map((d) => (
                <div
                  key={d.id}
                  className="flex items-center justify-between px-3 py-2 rounded-xl border border-slate-200 bg-slate-50"
                >
                  <div>
                    <span className="font-semibold text-slate-900">{d.hostname}</span>
                    {d.isPrimary && (
                      <span className="ml-2 px-1.5 py-0.5 rounded bg-blue-100 text-blue-800 text-[10px] font-bold">
                        Chính
                      </span>
                    )}
                    {d.lastError && <div className="text-[11px] text-rose-600">{d.lastError}</div>}
                  </div>
                  <div className="text-right">
                    <span className="font-semibold text-slate-700">{d.status}</span>
                    {d.sslStatus && (
                      <div className="text-[11px] text-slate-500">SSL: {d.sslStatus}</div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* BLOCK 3: Tài khoản nội bộ của tổ chức */}
      <section id="tenant-users-block" className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h2 className="text-base font-bold text-slate-900">
            3. Tài khoản nội bộ của tổ chức ({users.length})
          </h2>
          <p className="text-xs text-slate-500">
            Bấm vào từng tài khoản để xem nhật ký hoạt động của người đó.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase">
                <th className="py-3 px-5">Tài khoản</th>
                <th className="py-3 px-4">Vai trò</th>
                <th className="py-3 px-4">Lời mời / Trạng thái</th>
                <th className="py-3 px-4">Đăng nhập cuối</th>
                <th className="py-3 px-5 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 px-5 text-center text-xs text-slate-500">
                    Chưa có tài khoản nội bộ
                  </td>
                </tr>
              ) : (
                users.map((u) => (
                <tr key={u.id} className="hover:bg-slate-50/50">
                  <td className="py-3 px-5">
                    <Link
                      href={`/super/tenants/${tenantId}/users/${u.id}`}
                      className="font-semibold text-blue-900 hover:underline block"
                    >
                      {u.name}
                    </Link>
                    <div className="text-slate-500">{u.email}</div>
                  </td>
                  <td className="py-3 px-4 font-medium text-slate-800">{u.role}</td>
                  <td className="py-3 px-4">
                    <span className="font-semibold">{u.inviteState}</span> •{" "}
                    {u.isActive ? "Đang mở" : "Khoá"}
                    {u.lockedUntilAt && (
                      <span className="ml-1 text-orange-700 font-semibold">(Khoá tạm)</span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-slate-500">
                    {u.lastLoginAt ? formatVietnamTimestamp(u.lastLoginAt) : "Chưa đăng nhập"}
                  </td>
                  <td className="py-3 px-5 text-right space-x-1.5 whitespace-nowrap">
                    {u.inviteState !== "ACCEPTED" ? (
                      <button
                        type="button"
                        disabled={userBusyId === u.id}
                        onClick={() => handleUserAction(u.id, "resend-invite")}
                        className="px-2.5 py-1 rounded-lg bg-sky-50 text-sky-800 font-semibold hover:bg-sky-100 cursor-pointer"
                      >
                        Gửi lại mời
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={userBusyId === u.id}
                        onClick={() => handleUserAction(u.id, "reset-password")}
                        className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-800 font-semibold hover:bg-indigo-100 cursor-pointer"
                      >
                        Đặt lại MK
                      </button>
                    )}
                    {u.lockedUntilAt && (
                      <button
                        type="button"
                        disabled={userBusyId === u.id}
                        onClick={() => handleUserAction(u.id, "unlock")}
                        className="px-2.5 py-1 rounded-lg bg-orange-50 text-orange-800 font-semibold hover:bg-orange-100 cursor-pointer"
                      >
                        Mở khoá tạm
                      </button>
                    )}
                    {u.inviteState === "ACCEPTED" && (
                      <button
                        type="button"
                        disabled={userBusyId === u.id}
                        onClick={() => handleUserAction(u.id, u.isActive ? "lock" : "activate")}
                        className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-semibold hover:bg-slate-200 cursor-pointer"
                      >
                        {u.isActive ? "Khoá" : "Mở"}
                      </button>
                    )}
                  </td>
                </tr>
              ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* BLOCK 4: Lịch sử hoạt động của tổ chức */}
      <section className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h2 className="text-base font-bold text-slate-900">
            4. Nhật ký hệ thống của tổ chức ({auditLogs.length})
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase">
                <th className="py-3 px-5">Thời gian</th>
                <th className="py-3 px-4">Người thực hiện</th>
                <th className="py-3 px-4">Hành động</th>
                <th className="py-3 px-5">Chi tiết</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {auditLogs.map((log) => (
                <tr key={log.id}>
                  <td className="py-3 px-5 whitespace-nowrap text-slate-600">
                    {formatVietnamTimestamp(log.createdAt)}
                  </td>
                  <td className="py-3 px-4 text-slate-800">
                    {log.actorName || log.actorEmail || "Hệ thống"}
                  </td>
                  <td className="py-3 px-4 font-semibold text-slate-900">{log.action}</td>
                  <td className="py-3 px-5 text-slate-600 max-w-xl">
                    <pre className="whitespace-pre-wrap break-words font-mono text-[11px]">
                      {JSON.stringify(log.detail || {}, null, 2)}
                    </pre>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Suspend Reason Modal (§17.8) */}
      {suspendModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-slate-200 space-y-4">
            <h3 className="text-base font-bold text-slate-900">Tạm khoá tổ chức {tenant.name}</h3>
            <p className="text-xs text-slate-600">
              Toàn bộ form công khai và phiên đăng nhập hiện có của tổ chức sẽ bị ngắt ngay lập tức. Lý do khoá là thông tin nội bộ (khách không thấy).
            </p>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Lý do tạm khoá <span className="text-rose-500">*</span>
              </label>
              <textarea
                rows={3}
                required
                value={suspendReason}
                onChange={(e) => setSuspendReason(e.target.value)}
                placeholder="Ví dụ: Quá hạn thanh toán gói theo hợp đồng…"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSuspendModalOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                Huỷ
              </button>
              <button
                type="button"
                disabled={suspending || !suspendReason.trim()}
                onClick={() => handleStatusToggle("SUSPENDED")}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
              >
                {suspending ? "Đang khoá…" : "Xác nhận tạm khoá"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
