"use client";

import React, { useCallback, useEffect, useState } from "react";
import { formatVietnamTimestamp } from "@/lib/format/datetime";
import { SalesSubTabKey } from "@/lib/super/sales-alerts";

interface BillingSalesSectionProps {
  initialSubTab?: SalesSubTabKey;
  tenants: Array<{ id: string; name: string; slug: string }>;
  onFeedback: (fb: { type: "ok" | "err"; message: string } | null) => void;
  onRefreshOverview?: () => void;
}

function fmtVnd(amount: number | null | undefined): string {
  if (amount == null || !Number.isFinite(amount)) return "0 đ";
  return `${Math.round(amount).toLocaleString("vi-VN")} đ`;
}

function statusPill(status: string): string {
  switch (status) {
    case "PAID":
    case "PAID_MANUAL":
    case "COMPLETED":
    case "VERIFIED":
    case "RESOLVED_APPLIED":
      return "bg-emerald-100 text-emerald-800 border-emerald-200";
    case "APPROVED":
      return "bg-blue-100 text-blue-900 border-blue-200";
    case "PARTIALLY_PAID":
    case "REQUESTED":
    case "UNRESOLVED":
    case "PENDING":
      return "bg-amber-100 text-amber-900 border-amber-200";
    case "EXPIRED":
    case "CANCELLED":
    case "REJECTED":
    case "REFUNDED":
    case "RESOLVED_REFUNDED":
      return "bg-rose-100 text-rose-800 border-rose-200";
    default:
      return "bg-slate-100 text-slate-700 border-slate-200";
  }
}

export function BillingSalesSection({
  initialSubTab = "orders",
  tenants,
  onFeedback,
  onRefreshOverview,
}: BillingSalesSectionProps) {
  const [subTab, setSubTab] = useState<SalesSubTabKey>(initialSubTab);

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  // Orders & Unmatched
  const [orders, setOrders] = useState<any[]>([]);
  const [unmatchedPayments, setUnmatchedPayments] = useState<any[]>([]);
  const [orderSummary, setOrderSummary] = useState<any>(null);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [orderStatusFilter, setOrderStatusFilter] = useState("ALL");
  const [orderKindFilter, setOrderKindFilter] = useState("ALL");
  const [orderTenantFilter, setOrderTenantFilter] = useState("ALL");
  const [orderFrom, setOrderFrom] = useState("");
  const [orderTo, setOrderTo] = useState("");
  const [orderSearch, setOrderSearch] = useState("");

  // Manual Confirm & Cancel Modals
  const [confirmTarget, setConfirmTarget] = useState<any | null>(null);
  const [confirmBankRef, setConfirmBankRef] = useState("");
  const [confirmNote, setConfirmNote] = useState("");
  const [confirmBusy, setConfirmBusy] = useState(false);

  const [cancelTarget, setCancelTarget] = useState<any | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelBusy, setCancelBusy] = useState(false);

  // Unmatched Resolve Modal
  const [resolveTarget, setResolveTarget] = useState<any | null>(null);
  const [resolveAction, setResolveAction] = useState<"APPLY_TO_NEW_ORDER" | "MARK_REFUNDED">(
    "APPLY_TO_NEW_ORDER"
  );
  const [resolveTenantId, setResolveTenantId] = useState("");
  const [resolvePlan, setResolvePlan] = useState<"STANDARD" | "PREMIUM">("STANDARD");
  const [resolveCycle, setResolveCycle] = useState<"MONTHLY" | "YEARLY">("MONTHLY");
  const [resolveNote, setResolveNote] = useState("");
  const [resolveBusy, setResolveBusy] = useState(false);

  // Promos
  const [promos, setPromos] = useState<any[]>([]);
  const [promosLoading, setPromosLoading] = useState(false);
  const [newPromoCode, setNewPromoCode] = useState("");
  const [newPromoType, setNewPromoType] = useState<"PERCENT" | "FIXED_VND">("PERCENT");
  const [newPromoValue, setNewPromoValue] = useState("20");
  const [newPromoPlan, setNewPromoPlan] = useState("ALL");
  const [newPromoCycle, setNewPromoCycle] = useState("ALL");
  const [newPromoValidTo, setNewPromoValidTo] = useState("");
  const [newPromoMaxUses, setNewPromoMaxUses] = useState("");
  const [newPromoMaxPerTenant, setNewPromoMaxPerTenant] = useState("1");
  const [newPromoNote, setNewPromoNote] = useState("");
  const [creatingPromo, setCreatingPromo] = useState(false);
  const [editPromo, setEditPromo] = useState<any | null>(null);
  const [savingPromo, setSavingPromo] = useState(false);

  // Refunds 4-Step
  const [refunds, setRefunds] = useState<any[]>([]);
  const [refundThreshold, setRefundThreshold] = useState(0);
  const [activeSuperAdminCount, setActiveSuperAdminCount] = useState(1);
  const [singleAdminWarning, setSingleAdminWarning] = useState(false);
  const [refundsLoading, setRefundsLoading] = useState(false);
  const [refundStatusFilter, setRefundStatusFilter] = useState("ALL");
  const [createRefundModal, setCreateRefundModal] = useState<{
    orderId?: string;
    unmatchedPaymentId?: string;
    label: string;
    maxAmountVnd: number;
  } | null>(null);
  const [refundAmount, setRefundAmount] = useState("");
  const [refundReason, setRefundReason] = useState("");
  const [creatingRefund, setCreatingRefund] = useState(false);
  const [completeModal, setCompleteModal] = useState<any | null>(null);
  const [completeRef, setCompleteRef] = useState("");
  const [completeAt, setCompleteAt] = useState("");
  const [completeFile, setCompleteFile] = useState<File | null>(null);
  const [completingRefund, setCompletingRefund] = useState(false);

  // Trials & Grants
  const [trialSignups, setTrialSignups] = useState<any[]>([]);
  const [utmFunnel, setUtmFunnel] = useState<any[]>([]);
  const [grants, setGrants] = useState<any[]>([]);
  const [trialsLoading, setTrialsLoading] = useState(false);
  const [grantTenantId, setGrantTenantId] = useState("");
  const [grantFeature, setGrantFeature] = useState<"WEBHOOK" | "EMBED" | "CUSTOM_EMAIL">("WEBHOOK");
  const [grantReason, setGrantReason] = useState("");
  const [grantBusy, setGrantBusy] = useState(false);

  // Settings
  const [settingsLoading, setSettingsLoading] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [billingSettings, setBillingSettings] = useState<any | null>(null);
  const [disposableText, setDisposableText] = useState("");

  const loadOrders = useCallback(async () => {
    setOrdersLoading(true);
    try {
      const qs = new URLSearchParams();
      if (orderStatusFilter !== "ALL") qs.set("status", orderStatusFilter);
      if (orderKindFilter !== "ALL") qs.set("kind", orderKindFilter);
      if (orderTenantFilter !== "ALL") qs.set("tenantId", orderTenantFilter);
      if (orderFrom) qs.set("from", orderFrom);
      if (orderTo) qs.set("to", orderTo);
      if (orderSearch.trim()) qs.set("search", orderSearch.trim());
      const res = await fetch(`/api/super/billing/orders?${qs.toString()}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || "Lỗi tải danh sách đơn");
      setOrders(json.orders || []);
      setUnmatchedPayments(json.unmatchedPayments || []);
      setOrderSummary(json.summary || null);
    } catch (err: any) {
      onFeedback({ type: "err", message: err.message });
    } finally {
      setOrdersLoading(false);
    }
  }, [orderStatusFilter, orderKindFilter, orderTenantFilter, orderFrom, orderTo, orderSearch, onFeedback]);

  const loadPromos = useCallback(async () => {
    setPromosLoading(true);
    try {
      const res = await fetch("/api/super/billing/promo-codes");
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || "Lỗi tải mã khuyến mãi");
      setPromos(json.promoCodes || []);
    } catch (err: any) {
      onFeedback({ type: "err", message: err.message });
    } finally {
      setPromosLoading(false);
    }
  }, [onFeedback]);

  const loadRefunds = useCallback(async () => {
    setRefundsLoading(true);
    try {
      const qs = refundStatusFilter !== "ALL" ? `?status=${encodeURIComponent(refundStatusFilter)}` : "";
      const res = await fetch(`/api/super/billing/refunds${qs}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || "Lỗi tải hoàn tiền");
      setRefunds(json.refunds || []);
      setRefundThreshold(Number(json.approvalThreshold || 0));
      setActiveSuperAdminCount(Number(json.activeSuperAdminCount || 1));
      setSingleAdminWarning(Boolean(json.singleAdminWarning));
    } catch (err: any) {
      onFeedback({ type: "err", message: err.message });
    } finally {
      setRefundsLoading(false);
    }
  }, [refundStatusFilter, onFeedback]);

  const loadTrialsAndGrants = useCallback(async () => {
    setTrialsLoading(true);
    try {
      const [trRes, grRes] = await Promise.all([
        fetch("/api/super/billing/trial-signups"),
        fetch("/api/super/billing/grants"),
      ]);
      const [trJson, grJson] = await Promise.all([trRes.json(), grRes.json()]);
      if (!trRes.ok) throw new Error(trJson.error?.message || "Lỗi tải danh sách dùng thử");
      if (!grRes.ok) throw new Error(grJson.error?.message || "Lỗi tải quyền tính năng");
      setTrialSignups(trJson.signups || []);
      setUtmFunnel(trJson.utmFunnel || []);
      setGrants(grJson.grants || []);
    } catch (err: any) {
      onFeedback({ type: "err", message: err.message });
    } finally {
      setTrialsLoading(false);
    }
  }, [onFeedback]);

  const loadBillingSettings = useCallback(async () => {
    setSettingsLoading(true);
    try {
      const res = await fetch("/api/super/billing/settings");
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || "Lỗi tải cấu hình bán hàng");
      setBillingSettings(json);
      setDisposableText(
        Array.isArray(json.disposableEmailDomains) ? json.disposableEmailDomains.join("\n") : ""
      );
    } catch (err: any) {
      onFeedback({ type: "err", message: err.message });
    } finally {
      setSettingsLoading(false);
    }
  }, [onFeedback]);

  useEffect(() => {
    if (subTab === "orders" || subTab === "unmatched") void loadOrders();
    if (subTab === "promos") void loadPromos();
    if (subTab === "refunds") void loadRefunds();
    if (subTab === "trials") void loadTrialsAndGrants();
    if (subTab === "settings") void loadBillingSettings();
  }, [subTab, loadOrders, loadPromos, loadRefunds, loadTrialsAndGrants, loadBillingSettings]);

  async function handleConfirmManualSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!confirmTarget) return;
    setConfirmBusy(true);
    onFeedback(null);
    try {
      const res = await fetch(`/api/super/billing/orders/${confirmTarget.id}/confirm-manual`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bankRef: confirmBankRef, note: confirmNote }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || "Xác nhận thất bại");
      onFeedback({ type: "ok", message: json.message || "Đã xác nhận thanh toán." });
      setConfirmTarget(null);
      setConfirmBankRef("");
      setConfirmNote("");
      await loadOrders();
      onRefreshOverview?.();
    } catch (err: any) {
      onFeedback({ type: "err", message: err.message });
    } finally {
      setConfirmBusy(false);
    }
  }

  async function handleCancelOrderSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!cancelTarget) return;
    setCancelBusy(true);
    onFeedback(null);
    try {
      const res = await fetch(`/api/super/billing/orders/${cancelTarget.id}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: cancelReason }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || "Huỷ đơn thất bại");
      onFeedback({ type: "ok", message: json.message || "Đã huỷ đơn." });
      setCancelTarget(null);
      setCancelReason("");
      await loadOrders();
      onRefreshOverview?.();
    } catch (err: any) {
      onFeedback({ type: "err", message: err.message });
    } finally {
      setCancelBusy(false);
    }
  }

  async function handleResolveUnmatchedSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!resolveTarget) return;
    setResolveBusy(true);
    onFeedback(null);
    try {
      const res = await fetch(`/api/super/billing/unmatched/${resolveTarget.id}/resolve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: resolveAction,
          note: resolveNote,
          ...(resolveAction === "APPLY_TO_NEW_ORDER"
            ? {
                tenantId: resolveTenantId || resolveTarget.tenantId,
                kind: "SUBSCRIPTION",
                plan: resolvePlan,
                cycle: resolveCycle,
              }
            : {}),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || "Xử lý thất bại");
      onFeedback({ type: "ok", message: json.message || "Đã xử lý khoản chưa khớp." });
      setResolveTarget(null);
      setResolveNote("");
      await loadOrders();
      onRefreshOverview?.();
    } catch (err: any) {
      onFeedback({ type: "err", message: err.message });
    } finally {
      setResolveBusy(false);
    }
  }

  async function handleCreatePromoSubmit(e: React.FormEvent) {
    e.preventDefault();
    setCreatingPromo(true);
    onFeedback(null);
    try {
      const res = await fetch("/api/super/billing/promo-codes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: newPromoCode,
          discountType: newPromoType,
          discountValue: Number(newPromoValue),
          appliesToPlan: newPromoPlan,
          appliesToCycle: newPromoCycle,
          validTo: newPromoValidTo || null,
          maxUses: newPromoMaxUses ? Number(newPromoMaxUses) : null,
          maxUsesPerTenant: Number(newPromoMaxPerTenant || 1),
          note: newPromoNote || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || "Tạo mã khuyến mãi thất bại");
      onFeedback({ type: "ok", message: `Đã tạo mã ${json.promoCode?.code}.` });
      setNewPromoCode("");
      setNewPromoNote("");
      await loadPromos();
    } catch (err: any) {
      onFeedback({ type: "err", message: err.message });
    } finally {
      setCreatingPromo(false);
    }
  }

  async function handleSavePromoEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editPromo) return;
    setSavingPromo(true);
    onFeedback(null);
    try {
      const payload: Record<string, unknown> = {
        validTo: editPromo.validTo || null,
        maxUses: editPromo.maxUses === "" || editPromo.maxUses == null ? null : Number(editPromo.maxUses),
        maxUsesPerTenant: Number(editPromo.maxUsesPerTenant || 1),
        isActive: Boolean(editPromo.isActive),
        note: editPromo.note || null,
      };
      if (!editPromo.lockedCoreFields) {
        payload.code = editPromo.code;
        payload.discountType = editPromo.discountType;
        payload.discountValue = Number(editPromo.discountValue);
        payload.appliesToPlan = editPromo.appliesToPlan;
        payload.appliesToCycle = editPromo.appliesToCycle;
      }
      const res = await fetch(`/api/super/billing/promo-codes/${editPromo.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || "Cập nhật mã thất bại");
      onFeedback({ type: "ok", message: `Đã cập nhật mã ${json.promoCode?.code}.` });
      setEditPromo(null);
      await loadPromos();
    } catch (err: any) {
      onFeedback({ type: "err", message: err.message });
    } finally {
      setSavingPromo(false);
    }
  }

  async function handleCreateRefundSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!createRefundModal) return;
    setCreatingRefund(true);
    onFeedback(null);
    try {
      const res = await fetch("/api/super/billing/refunds", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderId: createRefundModal.orderId || null,
          unmatchedPaymentId: createRefundModal.unmatchedPaymentId || null,
          amountVnd: Number(refundAmount || createRefundModal.maxAmountVnd),
          reason: refundReason,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || "Tạo yêu cầu hoàn tiền thất bại");
      onFeedback({ type: "ok", message: "Đã tạo yêu cầu hoàn tiền (Bước 1/4)." });
      setCreateRefundModal(null);
      setRefundAmount("");
      setRefundReason("");
      setSubTab("refunds");
      await loadRefunds();
      onRefreshOverview?.();
    } catch (err: any) {
      onFeedback({ type: "err", message: err.message });
    } finally {
      setCreatingRefund(false);
    }
  }

  async function handleRefundDecision(refundId: string, decision: "APPROVE" | "REJECT") {
    let rejectedReason = "";
    if (decision === "REJECT") {
      const promptRes = window.prompt("Nhập lý do từ chối yêu cầu hoàn tiền (tối thiểu 3 ký tự):");
      if (promptRes === null) return;
      rejectedReason = promptRes.trim();
    }
    onFeedback(null);
    try {
      const res = await fetch(`/api/super/billing/refunds/${refundId}/decision`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision, rejectedReason }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || "Phê duyệt thất bại");
      onFeedback({
        type: "ok",
        message: decision === "APPROVE" ? "Đã phê duyệt hoàn tiền (Bước 2/4)." : "Đã từ chối hoàn tiền.",
      });
      await loadRefunds();
      onRefreshOverview?.();
    } catch (err: any) {
      onFeedback({ type: "err", message: err.message });
    }
  }

  async function handleCompleteRefundSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!completeModal) return;
    if (!completeFile) {
      onFeedback({ type: "err", message: "Vui lòng chọn tệp ảnh/PDF chứng từ hoàn tiền." });
      return;
    }
    setCompletingRefund(true);
    onFeedback(null);
    try {
      const fd = new FormData();
      fd.append("refundRef", completeRef);
      fd.append("completedAt", new Date(completeAt).toISOString());
      fd.append("file", completeFile);
      const res = await fetch(`/api/super/billing/refunds/${completeModal.id}/complete`, {
        method: "POST",
        body: fd,
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || "Hoàn tất hoàn tiền thất bại");
      onFeedback({ type: "ok", message: json.message || "Đã hoàn tất hoàn tiền (Bước 4/4)." });
      setCompleteModal(null);
      setCompleteRef("");
      setCompleteFile(null);
      await loadRefunds();
      onRefreshOverview?.();
    } catch (err: any) {
      onFeedback({ type: "err", message: err.message });
    } finally {
      setCompletingRefund(false);
    }
  }

  async function handleGrantCreate(e: React.FormEvent) {
    e.preventDefault();
    setGrantBusy(true);
    onFeedback(null);
    try {
      const res = await fetch("/api/super/billing/grants", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenantId: grantTenantId,
          feature: grantFeature,
          reason: grantReason,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || "Cấp quyền thất bại");
      onFeedback({ type: "ok", message: "Đã cấp quyền tính năng cho khách thuê." });
      setGrantReason("");
      await loadTrialsAndGrants();
    } catch (err: any) {
      onFeedback({ type: "err", message: err.message });
    } finally {
      setGrantBusy(false);
    }
  }

  async function handleGrantRevoke(grantId: string) {
    const reason = window.prompt("Nhập lý do thu hồi quyền (tối thiểu 3 ký tự):");
    if (reason === null) return;
    onFeedback(null);
    try {
      const res = await fetch("/api/super/billing/grants", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ grantId, revokeReason: reason }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || "Thu hồi quyền thất bại");
      onFeedback({ type: "ok", message: "Đã thu hồi quyền và gửi email thông báo." });
      await loadTrialsAndGrants();
    } catch (err: any) {
      onFeedback({ type: "err", message: err.message });
    }
  }

  async function handleSaveBillingSettings(e: React.FormEvent) {
    e.preventDefault();
    if (!billingSettings) return;
    setSavingSettings(true);
    onFeedback(null);
    try {
      const disposableDomains = disposableText
        .split(/\r?\n/)
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean);
      const res = await fetch("/api/super/billing/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          planPrices: billingSettings.planPrices,
          eventTier: billingSettings.eventTier,
          trialDays: billingSettings.trialDays,
          tierLimits: billingSettings.tierLimits,
          refundApprovalThreshold: billingSettings.refundApprovalThreshold,
          poweredByText: billingSettings.poweredByText,
          sellerInfo: billingSettings.sellerInfo,
          disposableEmailDomains: disposableDomains,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || "Lưu cấu hình thất bại");
      setBillingSettings(json);
      onFeedback({ type: "ok", message: "Đã lưu cấu hình giá, hạn mức và chính sách bán hàng." });
    } catch (err: any) {
      onFeedback({ type: "err", message: err.message });
    } finally {
      setSavingSettings(false);
    }
  }

  const SUB_TABS: Array<{ key: SalesSubTabKey; label: string; badge?: number }> = [
    { key: "orders", label: "Đơn hàng & Doanh thu", badge: orderSummary?.stalePendingOrdersCount || 0 },
    { key: "unmatched", label: "Chờ đối soát", badge: orderSummary?.unresolvedUnmatchedCount || 0 },
    { key: "refunds", label: "Hoàn tiền 4 bước", badge: orderSummary?.pendingRefundsCount || 0 },
    { key: "promos", label: "Khuyến mãi", badge: orderSummary?.expiringPromosCount || 0 },
    { key: "trials", label: "Dùng thử & Quyền" },
    { key: "settings", label: "Cấu hình giá & Chính sách" },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">11. Bán hàng &amp; Thu tiền</h2>
          <p className="text-xs text-slate-500">
            Quản lý đơn hàng, đối soát payOS/chuyển khoản tay, hoàn tiền 4 bước, mã khuyến mãi và cấu hình giá SaaS.
          </p>
        </div>
      </div>

      {/* Sub-navigation bar */}
      <div className="flex flex-wrap gap-1.5 bg-white p-1.5 rounded-2xl border border-slate-200">
        {SUB_TABS.map((t) => {
          const active = subTab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setSubTab(t.key)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                active ? "text-white" : "text-slate-600 hover:bg-slate-100"
              }`}
              style={active ? { backgroundColor: "#0A2969" } : undefined}
            >
              <span>{t.label}</span>
              {Boolean(t.badge && t.badge > 0) && (
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${
                    active ? "bg-white/20 text-white" : "bg-rose-100 text-rose-800"
                  }`}
                >
                  {t.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* TAB 1: ORDERS & REVENUE */}
      {subTab === "orders" && (
        <div className="space-y-4">
          {orderSummary && (
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
              <div className="bg-white p-4 rounded-2xl border border-slate-200">
                <div className="text-[11px] font-semibold text-slate-500">Doanh thu gộp tháng này</div>
                <div className="text-lg font-extrabold text-[#0A2969] mt-1 tabular-nums">
                  {fmtVnd(orderSummary.monthlyGrossRevenueVnd)}
                </div>
              </div>
              <div className="bg-white p-4 rounded-2xl border border-slate-200">
                <div className="text-[11px] font-semibold text-slate-500">Đã hoàn tháng này</div>
                <div className="text-lg font-extrabold text-rose-700 mt-1 tabular-nums">
                  {fmtVnd(orderSummary.monthlyRefundedVnd)}
                </div>
              </div>
              <div className="bg-white p-4 rounded-2xl border border-slate-200">
                <div className="text-[11px] font-semibold text-slate-500">Thực thu tháng này</div>
                <div className="text-lg font-extrabold text-emerald-700 mt-1 tabular-nums">
                  {fmtVnd(orderSummary.monthlyNetRevenueVnd)}
                </div>
              </div>
              <div className="bg-white p-4 rounded-2xl border border-slate-200">
                <div className="text-[11px] font-semibold text-slate-500">Chờ đối soát</div>
                <div className="text-lg font-extrabold text-amber-700 mt-1 tabular-nums">
                  {orderSummary.unresolvedUnmatchedCount} khoản
                </div>
              </div>
              <div className="bg-white p-4 rounded-2xl border border-slate-200">
                <div className="text-[11px] font-semibold text-slate-500">Hoàn tiền chờ duyệt</div>
                <div className="text-lg font-extrabold text-slate-900 mt-1 tabular-nums">
                  {orderSummary.pendingRefundsCount} yêu cầu
                </div>
              </div>
            </div>
          )}

          {/* Filters */}
          <div className="bg-white p-4 rounded-2xl border border-slate-200 flex flex-wrap items-end gap-3 text-xs">
            <div>
              <label className="block font-semibold text-slate-600 mb-1">Tìm kiếm</label>
              <input
                type="text"
                value={orderSearch}
                onChange={(e) => setOrderSearch(e.target.value)}
                placeholder="Mã đơn, tên tổ chức..."
                className="border border-slate-300 rounded-xl px-3 py-1.5 text-xs w-44"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">Trạng thái</label>
              <select
                value={orderStatusFilter}
                onChange={(e) => setOrderStatusFilter(e.target.value)}
                className="border border-slate-300 rounded-xl px-2.5 py-1.5 text-xs"
              >
                <option value="ALL">Tất cả</option>
                <option value="PENDING">Chờ thanh toán</option>
                <option value="PARTIALLY_PAID">Thanh toán thiếu</option>
                <option value="PAID">Đã thanh toán (payOS)</option>
                <option value="PAID_MANUAL">Đã xác nhận tay</option>
                <option value="EXPIRED">Quá hạn</option>
                <option value="CANCELLED">Đã huỷ</option>
                <option value="REFUNDED">Đã hoàn tiền</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">Loại đơn</label>
              <select
                value={orderKindFilter}
                onChange={(e) => setOrderKindFilter(e.target.value)}
                className="border border-slate-300 rounded-xl px-2.5 py-1.5 text-xs"
              >
                <option value="ALL">Tất cả</option>
                <option value="SUBSCRIPTION">Gói tháng / năm</option>
                <option value="EVENT">Gói lẻ 1 sự kiện</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">Khách thuê</label>
              <select
                value={orderTenantFilter}
                onChange={(e) => setOrderTenantFilter(e.target.value)}
                className="border border-slate-300 rounded-xl px-2.5 py-1.5 text-xs max-w-[160px]"
              >
                <option value="ALL">Tất cả</option>
                {tenants.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">Từ ngày</label>
              <input
                type="date"
                value={orderFrom}
                onChange={(e) => setOrderFrom(e.target.value)}
                className="border border-slate-300 rounded-xl px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">Đến ngày</label>
              <input
                type="date"
                value={orderTo}
                onChange={(e) => setOrderTo(e.target.value)}
                className="border border-slate-300 rounded-xl px-2.5 py-1.5 text-xs"
              />
            </div>
            <button
              type="button"
              onClick={() => void loadOrders()}
              className="px-3.5 py-1.5 rounded-xl bg-slate-900 text-white font-bold text-xs cursor-pointer"
            >
              Làm mới
            </button>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-bold">Mã đơn</th>
                  <th className="px-4 py-3 font-bold">Khách thuê</th>
                  <th className="px-4 py-3 font-bold">Gói / Mức</th>
                  <th className="px-4 py-3 font-bold text-right">Cần thu / Đã thu</th>
                  <th className="px-4 py-3 font-bold">Trạng thái</th>
                  <th className="px-4 py-3 font-bold">Ngày tạo</th>
                  <th className="px-4 py-3 font-bold text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {ordersLoading ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                      Đang tải đơn hàng...
                    </td>
                  </tr>
                ) : orders.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                      Chưa có đơn hàng phù hợp bộ lọc.
                    </td>
                  </tr>
                ) : (
                  orders.map((o) => (
                    <tr key={o.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-mono font-bold text-slate-900">
                        <div>{o.orderDisplayCode}</div>
                        {o.promoCode && (
                          <div className="text-[10px] font-sans text-emerald-700">
                            Mã: {o.promoCode} (-{fmtVnd(o.discountAmountVnd)})
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{o.tenantName}</div>
                        <div className="text-[11px] text-slate-500">{o.tenantEmail || o.tenantSlug}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-800">{o.planDisplayName}</div>
                        <div className="text-[11px] text-slate-500">
                          {o.kind === "EVENT"
                            ? o.eventName || "Gói lẻ 1 sự kiện"
                            : o.cycle === "YEARLY"
                              ? "Chu kỳ 1 năm"
                              : "Chu kỳ 1 tháng"}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        <div className="font-bold text-slate-900">{fmtVnd(o.amountVnd)}</div>
                        <div className="text-[11px] text-slate-500">Đã thu: {fmtVnd(o.paidAmount)}</div>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold border ${statusPill(
                            o.status
                          )}`}
                        >
                          {o.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-[11px] text-slate-600 tabular-nums">
                        {formatVietnamTimestamp(o.createdAt)}
                      </td>
                      <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                        {(o.rawStatus === "PENDING" ||
                          o.rawStatus === "PARTIALLY_PAID" ||
                          o.rawStatus === "EXPIRED") && (
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmTarget(o);
                              setConfirmBankRef("");
                              setConfirmNote("");
                            }}
                            className="px-2.5 py-1 rounded-lg bg-[#0A2969] text-white font-bold text-[11px] cursor-pointer"
                          >
                            Xác nhận đã thu
                          </button>
                        )}
                        {o.rawStatus === "PENDING" && (o.paidAmount || 0) === 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setCancelTarget(o);
                              setCancelReason("");
                            }}
                            className="px-2.5 py-1 rounded-lg border border-rose-200 text-rose-700 font-bold text-[11px] cursor-pointer hover:bg-rose-50"
                          >
                            Huỷ đơn
                          </button>
                        )}
                        {(o.rawStatus === "PAID" || o.rawStatus === "PAID_MANUAL") &&
                          (o.paidAmount || o.amountVnd) > (o.refundedAmountVnd || 0) && (
                            <button
                              type="button"
                              onClick={() => {
                                const maxRef = Math.max(
                                  0,
                                  (o.paidAmount || o.amountVnd) - (o.refundedAmountVnd || 0)
                                );
                                setCreateRefundModal({
                                  orderId: o.id,
                                  label: `Đơn ${o.orderDisplayCode} — ${o.tenantName}`,
                                  maxAmountVnd: maxRef,
                                });
                                setRefundAmount(String(maxRef));
                                setRefundReason("");
                              }}
                              className="px-2.5 py-1 rounded-lg border border-slate-300 text-slate-700 font-bold text-[11px] cursor-pointer hover:bg-slate-100"
                            >
                              Yêu cầu hoàn tiền
                            </button>
                          )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: UNMATCHED PAYMENTS */}
      {subTab === "unmatched" && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-4 py-3 font-bold">Số tiền nhận</th>
                <th className="px-4 py-3 font-bold">Mã tham chiếu bankRef</th>
                <th className="px-4 py-3 font-bold">Khách thuê liên quan</th>
                <th className="px-4 py-3 font-bold">Ghi chú</th>
                <th className="px-4 py-3 font-bold">Trạng thái</th>
                <th className="px-4 py-3 font-bold">Thời điểm</th>
                <th className="px-4 py-3 font-bold text-right">Xử lý</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {unmatchedPayments.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                    Không có khoản tiền chưa khớp.
                  </td>
                </tr>
              ) : (
                unmatchedPayments.map((u) => (
                  <tr key={u.id}>
                    <td className="px-4 py-3 font-bold text-slate-900 tabular-nums">
                      {fmtVnd(u.amountVnd)}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-700">{u.bankRef || "—"}</td>
                    <td className="px-4 py-3">{u.tenantName || "Chưa xác định"}</td>
                    <td className="px-4 py-3 text-slate-600 max-w-xs">{u.note || "—"}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold border ${statusPill(
                          u.status
                        )}`}
                      >
                        {u.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-[11px] text-slate-600">
                      {formatVietnamTimestamp(u.receivedAt)}
                    </td>
                    <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                      {u.status === "UNRESOLVED" && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setResolveTarget(u);
                              setResolveAction("APPLY_TO_NEW_ORDER");
                              setResolveTenantId(u.tenantId || (tenants[0]?.id ?? ""));
                              setResolveNote("");
                            }}
                            className="px-2.5 py-1 rounded-lg bg-[#0A2969] text-white font-bold text-[11px] cursor-pointer"
                          >
                            Áp dụng đơn mới
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setCreateRefundModal({
                                unmatchedPaymentId: u.id,
                                label: `Khoản chưa khớp ${fmtVnd(u.amountVnd)} (${u.bankRef || "không rõ ref"})`,
                                maxAmountVnd: u.amountVnd,
                              });
                              setRefundAmount(String(u.amountVnd));
                              setRefundReason("");
                            }}
                            className="px-2.5 py-1 rounded-lg border border-slate-300 text-slate-700 font-bold text-[11px] cursor-pointer"
                          >
                            Tạo hoàn tiền 4 bước
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB 3: REFUNDS 4-STEP */}
      {subTab === "refunds" && (
        <div className="space-y-4">
          {singleAdminWarning && (
            <div
              data-testid="single-super-admin-refund-warning"
              role="alert"
              className="rounded-2xl border border-amber-300 bg-amber-50 px-5 py-3.5 text-xs text-amber-950"
            >
              <strong>Lưu ý kiểm soát kép ({activeSuperAdminCount} Super Admin hoạt động):</strong>{" "}
              Các yêu cầu hoàn tiền từ ngưỡng{" "}
              <strong className="font-bold">{fmtVnd(refundThreshold)}</strong> trở lên cần một Super Admin khác
              phê duyệt (người tạo không thể tự duyệt). Hãy tạo thêm Super Admin thứ 2 trong{" "}
              <strong>Khách thuê → Tài khoản Super Admin</strong> nếu bạn cần duyệt khoản hoàn từ ngưỡng này.
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-slate-200 text-xs">
            <div>
              Ngưỡng cần 2 người phê duyệt hiện hành:{" "}
              <strong className="text-[#0A2969] font-extrabold tabular-nums">
                {fmtVnd(refundThreshold)}
              </strong>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={refundStatusFilter}
                onChange={(e) => setRefundStatusFilter(e.target.value)}
                className="border border-slate-300 rounded-xl px-2.5 py-1.5 text-xs"
              >
                <option value="ALL">Tất cả trạng thái</option>
                <option value="REQUESTED">Chờ phê duyệt (Bước 2)</option>
                <option value="APPROVED">Đã duyệt — chờ chứng từ (Bước 3)</option>
                <option value="COMPLETED">Đã hoàn tất (Bước 4)</option>
                <option value="REJECTED">Đã từ chối</option>
              </select>
              <button
                type="button"
                onClick={() => void loadRefunds()}
                className="px-3 py-1.5 rounded-xl bg-slate-900 text-white font-bold text-xs cursor-pointer"
              >
                Làm mới
              </button>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-bold">Đối tượng hoàn</th>
                  <th className="px-4 py-3 font-bold text-right">Số tiền hoàn</th>
                  <th className="px-4 py-3 font-bold">Lý do &amp; Quy trình</th>
                  <th className="px-4 py-3 font-bold">Trạng thái</th>
                  <th className="px-4 py-3 font-bold text-right">Hành động</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {refundsLoading ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                      Đang tải danh sách hoàn tiền...
                    </td>
                  </tr>
                ) : refunds.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                      Chưa có yêu cầu hoàn tiền nào.
                    </td>
                  </tr>
                ) : (
                  refunds.map((r) => (
                    <tr key={r.id}>
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900">
                          {r.orderDisplayCode ? `Đơn ${r.orderDisplayCode}` : `Tiền chưa khớp (${r.unmatchedBankRef || "—"})`}
                        </div>
                        <div className="text-[11px] text-slate-500">{r.tenantName || "—"}</div>
                      </td>
                      <td className="px-4 py-3 text-right font-bold tabular-nums text-slate-900">
                        <div>{fmtVnd(r.amountVnd)}</div>
                        {r.requiresDualApproval && (
                          <div className="text-[10px] font-semibold text-amber-700">Cần 2 người duyệt</div>
                        )}
                      </td>
                      <td className="px-4 py-3 space-y-1 max-w-xs">
                        <div className="text-slate-800">{r.reason}</div>
                        <div className="text-[11px] text-slate-500">
                          Tạo: {r.requestedByName || "Super Admin"}
                          {r.approvedByName ? ` • Duyệt: ${r.approvedByName}` : ""}
                          {r.refundRef ? ` • Mã hoàn: ${r.refundRef}` : ""}
                        </div>
                        {r.rejectedReason && (
                          <div className="text-[11px] text-rose-700">Từ chối: {r.rejectedReason}</div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold border ${statusPill(
                            r.status
                          )}`}
                        >
                          {r.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                        {r.status === "REQUESTED" && (
                          <>
                            <button
                              type="button"
                              onClick={() => void handleRefundDecision(r.id, "APPROVE")}
                              className="px-2.5 py-1 rounded-lg bg-[#0A2969] text-white font-bold text-[11px] cursor-pointer"
                            >
                              Phê duyệt
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleRefundDecision(r.id, "REJECT")}
                              className="px-2.5 py-1 rounded-lg border border-rose-200 text-rose-700 font-bold text-[11px] cursor-pointer"
                            >
                              Từ chối
                            </button>
                          </>
                        )}
                        {r.status === "APPROVED" && (
                          <button
                            type="button"
                            onClick={() => {
                              setCompleteModal(r);
                              setCompleteRef("");
                              setCompleteAt(new Date().toISOString().slice(0, 16));
                              setCompleteFile(null);
                            }}
                            className="px-2.5 py-1 rounded-lg bg-emerald-700 text-white font-bold text-[11px] cursor-pointer"
                          >
                            Tải chứng từ &amp; hoàn tất
                          </button>
                        )}
                        {r.status === "COMPLETED" && r.evidenceSignedUrl && (
                          <a
                            href={r.evidenceSignedUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex px-2.5 py-1 rounded-lg border border-slate-300 text-slate-700 font-bold text-[11px] hover:bg-slate-50"
                          >
                            Xem bằng chứng
                          </a>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: PROMO CODES */}
      {subTab === "promos" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <form
            onSubmit={handleCreatePromoSubmit}
            className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 text-xs h-fit"
          >
            <h3 className="text-sm font-bold text-slate-900">Tạo mã khuyến mãi mới</h3>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Mã (4–20 ký tự A-Z, 0-9)</label>
              <input
                required
                value={newPromoCode}
                onChange={(e) => setNewPromoCode(e.target.value.toUpperCase())}
                placeholder="CHAOMUNG50"
                className="w-full border border-slate-300 rounded-xl px-3 py-2 font-mono uppercase"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Loại giảm</label>
                <select
                  value={newPromoType}
                  onChange={(e) => setNewPromoType(e.target.value as any)}
                  className="w-full border border-slate-300 rounded-xl px-2.5 py-2"
                >
                  <option value="PERCENT">Phần trăm (%)</option>
                  <option value="FIXED_VND">Số tiền (đ)</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Mức giảm</label>
                <input
                  required
                  type="number"
                  min={1}
                  value={newPromoValue}
                  onChange={(e) => setNewPromoValue(e.target.value)}
                  className="w-full border border-slate-300 rounded-xl px-3 py-2 tabular-nums"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Áp dụng gói</label>
                <select
                  value={newPromoPlan}
                  onChange={(e) => setNewPromoPlan(e.target.value)}
                  className="w-full border border-slate-300 rounded-xl px-2.5 py-2"
                >
                  <option value="ALL">Tất cả gói</option>
                  <option value="STANDARD">Cơ bản</option>
                  <option value="PREMIUM">Nâng cao</option>
                  <option value="EVENT">Lẻ 1 sự kiện</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Chu kỳ</label>
                <select
                  value={newPromoCycle}
                  onChange={(e) => setNewPromoCycle(e.target.value)}
                  className="w-full border border-slate-300 rounded-xl px-2.5 py-2"
                >
                  <option value="ALL">Tất cả</option>
                  <option value="MONTHLY">Tháng</option>
                  <option value="YEARLY">Năm</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Tổng lượt tối đa</label>
                <input
                  type="number"
                  min={1}
                  value={newPromoMaxUses}
                  onChange={(e) => setNewPromoMaxUses(e.target.value)}
                  placeholder="Không giới hạn"
                  className="w-full border border-slate-300 rounded-xl px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Mỗi khách thuê</label>
                <input
                  type="number"
                  min={1}
                  value={newPromoMaxPerTenant}
                  onChange={(e) => setNewPromoMaxPerTenant(e.target.value)}
                  className="w-full border border-slate-300 rounded-xl px-3 py-2"
                />
              </div>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Hạn sử dụng (tuỳ chọn)</label>
              <input
                type="datetime-local"
                value={newPromoValidTo}
                onChange={(e) => setNewPromoValidTo(e.target.value)}
                className="w-full border border-slate-300 rounded-xl px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Ghi chú nội bộ</label>
              <input
                value={newPromoNote}
                onChange={(e) => setNewPromoNote(e.target.value)}
                placeholder="Chiến dịch ra mắt..."
                className="w-full border border-slate-300 rounded-xl px-3 py-2"
              />
            </div>
            <button
              type="submit"
              disabled={creatingPromo}
              className="w-full py-2.5 rounded-xl text-white font-bold cursor-pointer disabled:opacity-50"
              style={{ backgroundColor: "#0A2969" }}
            >
              {creatingPromo ? "Đang tạo..." : "Tạo mã khuyến mãi"}
            </button>
          </form>

          <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 overflow-x-auto h-fit">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-bold">Mã</th>
                  <th className="px-4 py-3 font-bold">Mức giảm &amp; Phạm vi</th>
                  <th className="px-4 py-3 font-bold text-right">Đã dùng</th>
                  <th className="px-4 py-3 font-bold">Trạng thái</th>
                  <th className="px-4 py-3 font-bold text-right">Sửa</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {promosLoading ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                      Đang tải mã khuyến mãi...
                    </td>
                  </tr>
                ) : promos.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                      Chưa có mã khuyến mãi.
                    </td>
                  </tr>
                ) : (
                  promos.map((p) => (
                    <tr key={p.id}>
                      <td className="px-4 py-3 font-mono font-bold text-slate-900">
                        <div>{p.code}</div>
                        {p.lockedCoreFields && (
                          <div className="text-[10px] font-sans text-amber-700">Khoá mức giảm (đã có lượt dùng)</div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-800">
                          {p.discountType === "PERCENT" ? `-${p.discountValue}%` : `-${fmtVnd(p.discountValue)}`}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Gói: {p.appliesToPlan} • Chu kỳ: {p.appliesToCycle}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        {p.redeemedCount} / {p.maxUses ?? "∞"}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                            p.isActive
                              ? "bg-emerald-100 text-emerald-800 border-emerald-200"
                              : "bg-slate-100 text-slate-600 border-slate-200"
                          }`}
                        >
                          {p.isActive ? "Đang bật" : "Đã tắt"}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => setEditPromo({ ...p })}
                          className="px-2.5 py-1 rounded-lg border border-slate-300 font-bold text-[11px] text-slate-700 cursor-pointer"
                        >
                          Chỉnh sửa
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 5: TRIAL SIGNUPS, UTM FUNNEL & FEATURE GRANTS */}
      {subTab === "trials" && (
        <div className="space-y-5">
          {/* UTM Funnel */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 text-xs">
            <h3 className="text-sm font-bold text-slate-900">Chuyển đổi theo nguồn chiến dịch (UTM)</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-3 py-2 font-bold">Nguồn (utm_source)</th>
                    <th className="px-3 py-2 font-bold text-right">Đăng ký thử</th>
                    <th className="px-3 py-2 font-bold text-right">Đã xác thực email</th>
                    <th className="px-3 py-2 font-bold text-right">Đã trả phí</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {utmFunnel.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-3 py-4 text-center text-slate-500">
                        Chưa có dữ liệu phễu.
                      </td>
                    </tr>
                  ) : (
                    utmFunnel.map((u) => (
                      <tr key={u.utmSource}>
                        <td className="px-3 py-2 font-semibold">{u.utmSource}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{u.signups}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{u.verified}</td>
                        <td className="px-3 py-2 text-right tabular-nums font-bold text-emerald-700">
                          {u.paidTenants}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Trial signups + Anti-abuse risk */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                Danh sách đăng ký dùng thử &amp; điểm rủi ro lạm dụng
              </h3>
              <button
                type="button"
                onClick={() => void loadTrialsAndGrants()}
                className="px-3 py-1 rounded-lg bg-slate-100 text-xs font-bold text-slate-700 cursor-pointer"
              >
                Làm mới
              </button>
            </div>
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-bold">Doanh nghiệp / Người liên hệ</th>
                  <th className="px-4 py-3 font-bold">UTM</th>
                  <th className="px-4 py-3 font-bold">Trạng thái</th>
                  <th className="px-4 py-3 font-bold">Điểm rủi ro (IP 24h)</th>
                  <th className="px-4 py-3 font-bold">Ngày đăng ký</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {trialsLoading ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                      Đang tải...
                    </td>
                  </tr>
                ) : trialSignups.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                      Chưa có đăng ký dùng thử nào.
                    </td>
                  </tr>
                ) : (
                  trialSignups.map((s) => (
                    <tr key={s.id}>
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900">{s.companyName}</div>
                        <div className="text-[11px] text-slate-500">
                          {s.contactName} • {s.email} • {s.phone}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-[11px] text-slate-600">
                        {s.utmSource}
                        {s.utmCampaign ? ` / ${s.utmCampaign}` : ""}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold border ${statusPill(
                            s.status
                          )}`}
                        >
                          {s.status}
                        </span>
                        {s.convertedToPaid && (
                          <span className="ml-1.5 text-[10px] font-bold text-emerald-700">Đã nâng cấp</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                            s.riskLevel === "HIGH"
                              ? "bg-rose-100 text-rose-800 border-rose-200"
                              : s.riskLevel === "MEDIUM"
                                ? "bg-amber-100 text-amber-900 border-amber-200"
                                : "bg-slate-100 text-slate-700 border-slate-200"
                          }`}
                        >
                          {s.riskLevel} ({s.riskScore}đ • {s.ipCount24h}/24h)
                        </span>
                        {s.riskFlags?.length > 0 && (
                          <div className="text-[10px] text-rose-700 mt-0.5">
                            {s.riskFlags.join(", ")}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-[11px] text-slate-600">
                        {formatVietnamTimestamp(s.createdAt)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Manual Feature Grants */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 text-xs">
            <h3 className="text-sm font-bold text-slate-900">
              Cấp quyền tính năng đặc biệt theo tổ chức (Webhook / Nhúng form)
            </h3>
            <form onSubmit={handleGrantCreate} className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Khách thuê</label>
                <select
                  required
                  value={grantTenantId}
                  onChange={(e) => setGrantTenantId(e.target.value)}
                  className="w-full border border-slate-300 rounded-xl px-3 py-2"
                >
                  <option value="">Chọn tổ chức...</option>
                  {tenants.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Tính năng</label>
                <select
                  value={grantFeature}
                  onChange={(e) => setGrantFeature(e.target.value as any)}
                  className="w-full border border-slate-300 rounded-xl px-3 py-2"
                >
                  <option value="WEBHOOK">Đẩy dữ liệu Webhook</option>
                  <option value="EMBED">Nhúng form website</option>
                  <option value="CUSTOM_EMAIL">Email riêng của tổ chức</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Lý do cấp</label>
                <input
                  required
                  value={grantReason}
                  onChange={(e) => setGrantReason(e.target.value)}
                  placeholder="Khách hàng Phase 1 / Ngoại lệ..."
                  className="w-full border border-slate-300 rounded-xl px-3 py-2"
                />
              </div>
              <button
                type="submit"
                disabled={grantBusy}
                className="px-4 py-2 rounded-xl text-white font-bold cursor-pointer disabled:opacity-50"
                style={{ backgroundColor: "#0A2969" }}
              >
                {grantBusy ? "Đang cấp..." : "Cấp quyền"}
              </button>
            </form>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-3 py-2 font-bold">Tổ chức</th>
                    <th className="px-3 py-2 font-bold">Tính năng</th>
                    <th className="px-3 py-2 font-bold">Lý do</th>
                    <th className="px-3 py-2 font-bold">Trạng thái</th>
                    <th className="px-3 py-2 font-bold text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {grants.map((g) => (
                    <tr key={g.id}>
                      <td className="px-3 py-2 font-semibold">{g.tenantName}</td>
                      <td className="px-3 py-2">{g.feature}</td>
                      <td className="px-3 py-2 text-slate-600">{g.reason}</td>
                      <td className="px-3 py-2">
                        {g.revokedAt ? (
                          <span className="text-rose-700">Đã thu hồi ({g.revokeReason})</span>
                        ) : (
                          <span className="text-emerald-700 font-bold">Đang hiệu lực</span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right">
                        {!g.revokedAt && (
                          <button
                            type="button"
                            onClick={() => void handleGrantRevoke(g.id)}
                            className="px-2.5 py-1 rounded-lg border border-rose-200 text-rose-700 font-bold text-[11px] cursor-pointer"
                          >
                            Thu hồi
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 6: DYNAMIC PRICING, LIMITS, BRANDING & SELLER INFO */}
      {subTab === "settings" && (
        <div className="space-y-5">
          {settingsLoading || !billingSettings ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-500">
              Đang tải cấu hình bán hàng...
            </div>
          ) : (
            <form onSubmit={handleSaveBillingSettings} className="space-y-5 text-xs">
              <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
                <h3 className="text-sm font-bold text-slate-900">Bảng giá gói tháng / năm &amp; Gói lẻ sự kiện</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {(billingSettings.planPrices || []).map((pp: any, idx: number) => (
                    <div key={pp.id || `${pp.plan}-${pp.cycle}`} className="p-3 rounded-xl border border-slate-200 flex items-center justify-between gap-3">
                      <div>
                        <div className="font-bold text-slate-900">
                          {pp.plan === "PREMIUM" ? "Nâng cao" : "Cơ bản"} —{" "}
                          {pp.cycle === "YEARLY" ? "1 năm" : "1 tháng"}
                        </div>
                        <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 mt-1">
                          <input
                            type="checkbox"
                            checked={Boolean(pp.isActive)}
                            onChange={(e) => {
                              const next = [...billingSettings.planPrices];
                              next[idx] = { ...next[idx], isActive: e.target.checked };
                              setBillingSettings({ ...billingSettings, planPrices: next });
                            }}
                          />
                          Đang mở bán
                        </label>
                      </div>
                      <input
                        type="number"
                        min={0}
                        value={pp.priceVnd}
                        onChange={(e) => {
                          const next = [...billingSettings.planPrices];
                          next[idx] = { ...next[idx], priceVnd: Number(e.target.value) };
                          setBillingSettings({ ...billingSettings, planPrices: next });
                        }}
                        className="w-32 border border-slate-300 rounded-xl px-3 py-1.5 text-right font-bold tabular-nums"
                      />
                    </div>
                  ))}
                </div>

                {billingSettings.eventTier && (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-slate-100">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Tên gói lẻ</label>
                      <input
                        value={billingSettings.eventTier.displayName}
                        onChange={(e) =>
                          setBillingSettings({
                            ...billingSettings,
                            eventTier: { ...billingSettings.eventTier, displayName: e.target.value },
                          })
                        }
                        className="w-full border border-slate-300 rounded-xl px-3 py-1.5"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Giá gói lẻ (VNĐ)</label>
                      <input
                        type="number"
                        value={billingSettings.eventTier.priceVnd}
                        onChange={(e) =>
                          setBillingSettings({
                            ...billingSettings,
                            eventTier: { ...billingSettings.eventTier, priceVnd: Number(e.target.value) },
                          })
                        }
                        className="w-full border border-slate-300 rounded-xl px-3 py-1.5 tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Số khách tối đa / sự kiện lẻ</label>
                      <input
                        type="number"
                        value={billingSettings.eventTier.guestCap}
                        onChange={(e) =>
                          setBillingSettings({
                            ...billingSettings,
                            eventTier: { ...billingSettings.eventTier, guestCap: Number(e.target.value) },
                          })
                        }
                        className="w-full border border-slate-300 rounded-xl px-3 py-1.5 tabular-nums"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
                <h3 className="text-sm font-bold text-slate-900">
                  Dùng thử, ngưỡng hoàn tiền, thương hiệu &amp; tên miền rác
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Số ngày dùng thử mặc định</label>
                    <input
                      type="number"
                      min={1}
                      max={90}
                      value={billingSettings.trialDays}
                      onChange={(e) =>
                        setBillingSettings({ ...billingSettings, trialDays: Number(e.target.value) })
                      }
                      className="w-full border border-slate-300 rounded-xl px-3 py-1.5 tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Ngưỡng hoàn tiền cần 2 người duyệt (VNĐ)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={billingSettings.refundApprovalThreshold}
                      onChange={(e) =>
                        setBillingSettings({
                          ...billingSettings,
                          refundApprovalThreshold: Number(e.target.value),
                        })
                      }
                      className="w-full border border-slate-300 rounded-xl px-3 py-1.5 tabular-nums"
                    />
                    <p className="text-[11px] text-slate-500 mt-1">
                      0 = 1 người duyệt mọi mức (mặc định). Nhập số &gt; 0 để bật quy trình 2 người duyệt từ mức đó trở lên.
                    </p>
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Dòng &ldquo;Check-in bởi …&rdquo; dùng chung
                    </label>
                    <input
                      value={billingSettings.poweredByText || ""}
                      onChange={(e) =>
                        setBillingSettings({ ...billingSettings, poweredByText: e.target.value })
                      }
                      className="w-full border border-slate-300 rounded-xl px-3 py-1.5"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Danh sách tên miền email rác bổ sung (mỗi dòng 1 domain)
                  </label>
                  <textarea
                    rows={3}
                    value={disposableText}
                    onChange={(e) => setDisposableText(e.target.value)}
                    placeholder={"spambox.org\nfakeinbox.net"}
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 font-mono text-[11px]"
                  />
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                <h3 className="text-sm font-bold text-slate-900">Thông tin người bán trên biên nhận PDF</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <input
                    value={billingSettings.sellerInfo?.legalName || ""}
                    onChange={(e) =>
                      setBillingSettings({
                        ...billingSettings,
                        sellerInfo: { ...billingSettings.sellerInfo, legalName: e.target.value },
                      })
                    }
                    placeholder="Tên pháp nhân đơn vị phát hành"
                    className="border border-slate-300 rounded-xl px-3 py-2"
                  />
                  <input
                    value={billingSettings.sellerInfo?.taxCode || ""}
                    onChange={(e) =>
                      setBillingSettings({
                        ...billingSettings,
                        sellerInfo: { ...billingSettings.sellerInfo, taxCode: e.target.value },
                      })
                    }
                    placeholder="Mã số thuế"
                    className="border border-slate-300 rounded-xl px-3 py-2"
                  />
                  <input
                    value={billingSettings.sellerInfo?.contactEmail || ""}
                    onChange={(e) =>
                      setBillingSettings({
                        ...billingSettings,
                        sellerInfo: { ...billingSettings.sellerInfo, contactEmail: e.target.value },
                      })
                    }
                    placeholder="Email hỗ trợ trên biên nhận"
                    className="border border-slate-300 rounded-xl px-3 py-2"
                  />
                  <input
                    value={billingSettings.sellerInfo?.contactPhone || ""}
                    onChange={(e) =>
                      setBillingSettings({
                        ...billingSettings,
                        sellerInfo: { ...billingSettings.sellerInfo, contactPhone: e.target.value },
                      })
                    }
                    placeholder="Số điện thoại hỗ trợ"
                    className="border border-slate-300 rounded-xl px-3 py-2"
                  />
                  <input
                    value={billingSettings.sellerInfo?.address || ""}
                    onChange={(e) =>
                      setBillingSettings({
                        ...billingSettings,
                        sellerInfo: { ...billingSettings.sellerInfo, address: e.target.value },
                      })
                    }
                    placeholder="Địa chỉ đơn vị phát hành"
                    className="md:col-span-2 border border-slate-300 rounded-xl px-3 py-2"
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={savingSettings}
                  className="px-6 py-2.5 rounded-xl text-white font-bold cursor-pointer disabled:opacity-50"
                  style={{ backgroundColor: "#0A2969" }}
                >
                  {savingSettings ? "Đang lưu..." : "Lưu cấu hình bán hàng"}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* MODALS */}
      {confirmTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmManualSubmit}
            className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 text-xs shadow-xl"
          >
            <h3 className="text-base font-bold text-slate-900">
              Xác nhận đã thu — {confirmTarget.orderDisplayCode}
            </h3>
            <p className="text-slate-600">
              Kích hoạt ngay <strong>{confirmTarget.planDisplayName}</strong> cho{" "}
              <strong>{confirmTarget.tenantName}</strong> ({fmtVnd(confirmTarget.amountVnd)}).
            </p>
            <input
              value={confirmBankRef}
              onChange={(e) => setConfirmBankRef(e.target.value)}
              placeholder="Mã tham chiếu ngân hàng (bankRef)"
              className="w-full border border-slate-300 rounded-xl px-3 py-2"
            />
            <textarea
              required
              rows={3}
              value={confirmNote}
              onChange={(e) => setConfirmNote(e.target.value)}
              placeholder="Ghi chú đối soát (bắt buộc)"
              className="w-full border border-slate-300 rounded-xl px-3 py-2"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmTarget(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 font-semibold"
              >
                Đóng
              </button>
              <button
                type="submit"
                disabled={confirmBusy}
                className="px-4 py-2 rounded-xl text-white font-bold"
                style={{ backgroundColor: "#0A2969" }}
              >
                {confirmBusy ? "Đang xử lý..." : "Xác nhận kích hoạt"}
              </button>
            </div>
          </form>
        </div>
      )}

      {cancelTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleCancelOrderSubmit}
            className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 text-xs shadow-xl"
          >
            <h3 className="text-base font-bold text-slate-900">
              Huỷ đơn chờ thanh toán — {cancelTarget.orderDisplayCode}
            </h3>
            <textarea
              required
              rows={3}
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Lý do huỷ đơn..."
              className="w-full border border-slate-300 rounded-xl px-3 py-2"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCancelTarget(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 font-semibold"
              >
                Đóng
              </button>
              <button
                type="submit"
                disabled={cancelBusy}
                className="px-4 py-2 rounded-xl bg-rose-700 text-white font-bold"
              >
                {cancelBusy ? "Đang huỷ..." : "Xác nhận huỷ đơn"}
              </button>
            </div>
          </form>
        </div>
      )}

      {resolveTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleResolveUnmatchedSubmit}
            className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 text-xs shadow-xl"
          >
            <h3 className="text-base font-bold text-slate-900">
              Xử lý khoản tiền chưa khớp ({fmtVnd(resolveTarget.amountVnd)})
            </h3>
            <select
              value={resolveAction}
              onChange={(e) => setResolveAction(e.target.value as any)}
              className="w-full border border-slate-300 rounded-xl px-3 py-2"
            >
              <option value="APPLY_TO_NEW_ORDER">Áp dụng tạo &amp; kích hoạt đơn gói mới</option>
              <option value="MARK_REFUNDED">Đánh dấu đã hoàn tiền tay</option>
            </select>
            {resolveAction === "APPLY_TO_NEW_ORDER" && (
              <>
                <select
                  required
                  value={resolveTenantId}
                  onChange={(e) => setResolveTenantId(e.target.value)}
                  className="w-full border border-slate-300 rounded-xl px-3 py-2"
                >
                  <option value="">Chọn tổ chức nhận gói...</option>
                  {tenants.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={resolvePlan}
                    onChange={(e) => setResolvePlan(e.target.value as any)}
                    className="border border-slate-300 rounded-xl px-2.5 py-2"
                  >
                    <option value="STANDARD">Cơ bản</option>
                    <option value="PREMIUM">Nâng cao</option>
                  </select>
                  <select
                    value={resolveCycle}
                    onChange={(e) => setResolveCycle(e.target.value as any)}
                    className="border border-slate-300 rounded-xl px-2.5 py-2"
                  >
                    <option value="MONTHLY">1 tháng</option>
                    <option value="YEARLY">1 năm</option>
                  </select>
                </div>
              </>
            )}
            <textarea
              required
              rows={3}
              value={resolveNote}
              onChange={(e) => setResolveNote(e.target.value)}
              placeholder="Ghi chú đối soát (bắt buộc)"
              className="w-full border border-slate-300 rounded-xl px-3 py-2"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setResolveTarget(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 font-semibold"
              >
                Đóng
              </button>
              <button
                type="submit"
                disabled={resolveBusy}
                className="px-4 py-2 rounded-xl text-white font-bold"
                style={{ backgroundColor: "#0A2969" }}
              >
                {resolveBusy ? "Đang lưu..." : "Xác nhận"}
              </button>
            </div>
          </form>
        </div>
      )}

      {createRefundModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateRefundSubmit}
            className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 text-xs shadow-xl"
          >
            <h3 className="text-base font-bold text-slate-900">Tạo yêu cầu hoàn tiền (Bước 1/4)</h3>
            <p className="text-slate-600">{createRefundModal.label}</p>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Số tiền hoàn (tối đa {fmtVnd(createRefundModal.maxAmountVnd)})
              </label>
              <input
                required
                type="number"
                min={1}
                max={createRefundModal.maxAmountVnd}
                value={refundAmount}
                onChange={(e) => setRefundAmount(e.target.value)}
                className="w-full border border-slate-300 rounded-xl px-3 py-2 tabular-nums"
              />
            </div>
            <textarea
              required
              rows={3}
              value={refundReason}
              onChange={(e) => setRefundReason(e.target.value)}
              placeholder="Lý do hoàn tiền (tối thiểu 5 ký tự)..."
              className="w-full border border-slate-300 rounded-xl px-3 py-2"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCreateRefundModal(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 font-semibold"
              >
                Đóng
              </button>
              <button
                type="submit"
                disabled={creatingRefund}
                className="px-4 py-2 rounded-xl text-white font-bold"
                style={{ backgroundColor: "#0A2969" }}
              >
                {creatingRefund ? "Đang tạo..." : "Tạo yêu cầu hoàn tiền"}
              </button>
            </div>
          </form>
        </div>
      )}

      {completeModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleCompleteRefundSubmit}
            className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 text-xs shadow-xl"
          >
            <h3 className="text-base font-bold text-slate-900">Hoàn tất hoàn tiền (Bước 3 &amp; 4)</h3>
            <p className="text-slate-600">
              Số tiền: <strong>{fmtVnd(completeModal.amountVnd)}</strong>. Yêu cầu đủ 3 chứng từ bên dưới.
            </p>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">1. Mã giao dịch ngân hàng (refundRef)</label>
              <input
                required
                value={completeRef}
                onChange={(e) => setCompleteRef(e.target.value)}
                placeholder="VCB-REF-..."
                className="w-full border border-slate-300 rounded-xl px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">2. Thời điểm chuyển hoàn</label>
              <input
                required
                type="datetime-local"
                value={completeAt}
                onChange={(e) => setCompleteAt(e.target.value)}
                className="w-full border border-slate-300 rounded-xl px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                3. Ảnh chụp / PDF uỷ nhiệm chi (≤ 10 MB)
              </label>
              <input
                required
                type="file"
                accept="image/jpeg,image/png,application/pdf"
                onChange={(e) => setCompleteFile(e.target.files?.[0] || null)}
                className="w-full border border-slate-300 rounded-xl px-3 py-2"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCompleteModal(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 font-semibold"
              >
                Đóng
              </button>
              <button
                type="submit"
                disabled={completingRefund}
                className="px-4 py-2 rounded-xl bg-emerald-700 text-white font-bold"
              >
                {completingRefund ? "Đang tải..." : "Xác nhận đã hoàn tiền"}
              </button>
            </div>
          </form>
        </div>
      )}

      {editPromo && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleSavePromoEdit}
            className="bg-white rounded-2xl max-w-md w-full p-6 space-y-3 text-xs shadow-xl"
          >
            <h3 className="text-base font-bold text-slate-900">Sửa mã {editPromo.code}</h3>
            {editPromo.lockedCoreFields && (
              <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900">
                Mã đã có {editPromo.redeemedCount} lượt sử dụng — khoá mức giảm, loại giảm &amp; gói áp dụng.
              </div>
            )}
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Tổng lượt tối đa</label>
                <input
                  type="number"
                  min={Math.max(1, editPromo.redeemedCount || 1)}
                  value={editPromo.maxUses ?? ""}
                  onChange={(e) => setEditPromo({ ...editPromo, maxUses: e.target.value })}
                  placeholder="Không giới hạn"
                  className="w-full border border-slate-300 rounded-xl px-3 py-1.5"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Mỗi tổ chức</label>
                <input
                  type="number"
                  min={1}
                  value={editPromo.maxUsesPerTenant}
                  onChange={(e) =>
                    setEditPromo({ ...editPromo, maxUsesPerTenant: Number(e.target.value) })
                  }
                  className="w-full border border-slate-300 rounded-xl px-3 py-1.5"
                />
              </div>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Ngày hết hạn</label>
              <input
                type="datetime-local"
                value={editPromo.validTo ? String(editPromo.validTo).slice(0, 16) : ""}
                onChange={(e) => setEditPromo({ ...editPromo, validTo: e.target.value })}
                className="w-full border border-slate-300 rounded-xl px-3 py-1.5"
              />
            </div>
            <label className="inline-flex items-center gap-2 font-semibold text-slate-800">
              <input
                type="checkbox"
                checked={Boolean(editPromo.isActive)}
                onChange={(e) => setEditPromo({ ...editPromo, isActive: e.target.checked })}
              />
              Đang bật mã khuyến mãi
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditPromo(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 font-semibold"
              >
                Huỷ
              </button>
              <button
                type="submit"
                disabled={savingPromo}
                className="px-4 py-2 rounded-xl text-white font-bold"
                style={{ backgroundColor: "#0A2969" }}
              >
                {savingPromo ? "Đang lưu..." : "Lưu thay đổi"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
