"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import { readStoredFirstTouchUtm } from "./cookie-consent-gtag";

export interface CheckoutOrderPayload {
  id: string;
  orderDisplayCode: string;
  kind: "SUBSCRIPTION" | "EVENT";
  planDisplayName: string;
  cycle: "MONTHLY" | "YEARLY" | null;
  cycleLabel: string | null;
  originalAmountVnd: number;
  upgradeCreditVnd: number;
  discountAmountVnd: number;
  amountVnd: number;
  paidAmount: number;
  remainingAmountVnd: number;
  status: string;
  expiredAt: string;
  paidAt: string | null;
  checkoutUrl: string | null;
  qrCode: string | null;
  receiptUrl: string | null;
  eventId: string | null;
  eventName: string | null;
  validUntil: string | null;
  bankName: string | null;
  reused?: boolean;
  createdAt: string;
}

export interface CheckoutPlanChoice {
  choiceKey: "basic" | "pro";
  name: string;
  monthlyVnd: number;
  yearlyVnd: number;
  yearlySavingsVnd: number;
  maxOpenEvents: number;
  maxRegsPerEvent: number;
  maxAccounts: number;
  maxCustomDomains: number;
  popular: boolean;
}

export interface CheckoutEventTierChoice {
  displayName: string;
  priceVnd: number;
  guestCap: number;
}

export interface CheckoutEligibleEvent {
  id: string;
  name: string;
  startsAt: string;
  status: string;
}

export interface CheckoutViewProps {
  mode: "create" | "order";
  tenantName: string;
  currentPlanName: string;
  billingStatusLabel: string;
  initialOrder?: CheckoutOrderPayload | null;
  plans?: CheckoutPlanChoice[];
  eventTier?: CheckoutEventTierChoice | null;
  eligibleEvents?: CheckoutEligibleEvent[];
  upgradeCreditVnd?: number;
  initialChoiceKey?: "basic" | "pro";
  initialCycle?: "MONTHLY" | "YEARLY";
  initialKind?: "SUBSCRIPTION" | "EVENT";
  initialEventId?: string | null;
  initialPromoCode?: string | null;
  canManageBilling: boolean;
}

export const ORDER_EXPIRED_NOTICE =
  "Đơn đã hết hạn — vui lòng tạo đơn mới. Nếu bạn đã chuyển khoản, hệ thống sẽ đối soát và thông báo qua email.";

function formatCurrency(vnd: number): string {
  return `${Math.round(vnd).toLocaleString("vi-VN")} đ`;
}

export function formatCountdownMmSs(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function formatViDateTime(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

export function CheckoutOrderPanel({
  initialOrder,
}: {
  initialOrder: CheckoutOrderPayload;
}) {
  const [order, setOrder] = useState<CheckoutOrderPayload>(initialOrder);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const expiredAtMs = useMemo(() => {
    const t = new Date(order.expiredAt).getTime();
    return Number.isNaN(t) ? 0 : t;
  }, [order.expiredAt]);

  const remainingSeconds = Math.max(0, Math.ceil((expiredAtMs - nowMs) / 1000));
  const isPaid = order.status === "PAID" || order.status === "PAID_MANUAL";
  const isCancelled = order.status === "CANCELLED";
  const isWaiting =
    (order.status === "PENDING" || order.status === "PARTIALLY_PAID") && remainingSeconds > 0;
  const isExpired =
    order.status === "EXPIRED" ||
    ((order.status === "PENDING" || order.status === "PARTIALLY_PAID") && remainingSeconds <= 0);

  // Live 1s countdown clock
  useEffect(() => {
    if (!isWaiting) return;
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isWaiting]);

  // Render QR PNG locally from payOS qrCode string
  useEffect(() => {
    let cancelled = false;
    if (!isWaiting || !order.qrCode) {
      setQrDataUrl(null);
      return;
    }
    QRCode.toDataURL(order.qrCode, { width: 240, margin: 2 })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [isWaiting, order.qrCode]);

  // Poll order status while waiting (and sync once when countdown hits 0)
  useEffect(() => {
    if (isPaid || isCancelled) return;
    if (order.status === "EXPIRED") return;

    let stopped = false;
    const fetchLatest = async () => {
      try {
        const res = await fetch(`/api/billing/orders/${order.id}`, { cache: "no-store" });
        if (!res.ok) return;
        const fresh = (await res.json()) as CheckoutOrderPayload;
        if (!stopped && fresh?.id) {
          setOrder(fresh);
          setNowMs(Date.now());
        }
      } catch {
        // Ignore transient poll failure
      }
    };

    if (remainingSeconds <= 0) {
      void fetchLatest();
      return () => {
        stopped = true;
      };
    }

    const poll = window.setInterval(() => {
      void fetchLatest();
    }, 4000);

    return () => {
      stopped = true;
      window.clearInterval(poll);
    };
  }, [order.id, order.status, isPaid, isCancelled, remainingSeconds]);

  async function handleManualRefresh() {
    setRefreshing(true);
    try {
      const res = await fetch(`/api/billing/orders/${order.id}`, { cache: "no-store" });
      if (res.ok) {
        const fresh = (await res.json()) as CheckoutOrderPayload;
        if (fresh?.id) {
          setOrder(fresh);
          setNowMs(Date.now());
        }
      }
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
      <div className="bg-[#0A2969] text-white px-6 py-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-wider text-blue-100 font-semibold">
            Đơn thanh toán
          </p>
          <h1 className="text-xl font-bold mt-0.5">{order.orderDisplayCode}</h1>
        </div>
        <span
          className={`px-3 py-1 rounded-full text-xs font-bold ${
            isPaid
              ? "bg-emerald-500 text-white"
              : isExpired || isCancelled
                ? "bg-rose-500 text-white"
                : "bg-amber-400 text-slate-900"
          }`}
        >
          {isPaid
            ? "Đã thanh toán"
            : order.status === "PARTIALLY_PAID" && !isExpired
              ? "Đã nhận một phần"
              : isExpired
                ? "Đã hết hạn"
                : isCancelled
                  ? "Đã huỷ"
                  : "Chờ thanh toán"}
        </span>
      </div>

      <div className="p-6 md:p-8 space-y-6">
        {isWaiting && (
          <div className="rounded-2xl bg-amber-50 border border-amber-200 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-semibold text-amber-900">
              Link thanh toán hết hạn sau {formatCountdownMmSs(remainingSeconds)}
            </span>
            <button
              type="button"
              onClick={handleManualRefresh}
              disabled={refreshing}
              className="text-xs font-semibold text-[#0A2969] hover:underline disabled:opacity-50"
            >
              {refreshing ? "Đang kiểm tra..." : "Kiểm tra trạng thái"}
            </button>
          </div>
        )}

        {isExpired && (
          <div
            role="alert"
            className="rounded-2xl bg-rose-50 border border-rose-200 p-5 space-y-3"
          >
            <p className="text-sm font-semibold text-rose-900">{ORDER_EXPIRED_NOTICE}</p>
            <Link
              href="/checkout"
              className="inline-flex items-center justify-center rounded-xl bg-[#0A2969] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#082052]"
            >
              Tạo đơn mới
            </Link>
          </div>
        )}

        {isCancelled && (
          <div
            role="alert"
            className="rounded-2xl bg-slate-100 border border-slate-200 p-5 space-y-3"
          >
            <p className="text-sm font-semibold text-slate-800">
              Đơn thanh toán này đã được huỷ. Vui lòng tạo đơn mới nếu bạn vẫn cần nâng cấp.
            </p>
            <Link
              href="/checkout"
              className="inline-flex items-center justify-center rounded-xl bg-[#0A2969] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#082052]"
            >
              Tạo đơn mới
            </Link>
          </div>
        )}

        {isPaid && (
          <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-5 space-y-3">
            <p className="text-base font-bold text-emerald-900">
              Thanh toán thành công! Dịch vụ của bạn đã được kích hoạt.
            </p>
            <p className="text-sm text-emerald-800 leading-relaxed">
              Biên nhận thanh toán bản PDF đã được đưa vào hàng đợi gửi tới email quản trị tổ chức.
              {order.kind === "EVENT" && order.validUntil
                ? ` Gói lẻ sự kiện có hiệu lực tới hết ${formatViDateTime(order.validUntil)}.`
                : ""}
            </p>
            <div className="flex flex-wrap gap-3 pt-1">
              <Link
                href="/admin"
                className="inline-flex items-center justify-center rounded-xl bg-[#0A2969] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#082052]"
              >
                Vào bảng điều khiển
              </Link>
              <Link
                href="/checkout"
                className="inline-flex items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Xem bảng giá & gói dịch vụ
              </Link>
            </div>
          </div>
        )}

        <div className="grid gap-6 md:grid-cols-2">
          <div className="space-y-4 rounded-2xl bg-slate-50 border border-slate-200 p-5">
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-500">
              Thông tin đơn hàng
            </h2>
            <dl className="space-y-2.5 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-slate-600">Gói dịch vụ</dt>
                <dd className="font-semibold text-slate-900 text-right">
                  {order.planDisplayName}
                </dd>
              </div>
              {order.cycleLabel && (
                <div className="flex justify-between gap-3">
                  <dt className="text-slate-600">Chu kỳ</dt>
                  <dd className="font-semibold text-slate-900 text-right">{order.cycleLabel}</dd>
                </div>
              )}
              {order.kind === "EVENT" && order.eventName && (
                <div className="flex justify-between gap-3">
                  <dt className="text-slate-600">Sự kiện áp dụng</dt>
                  <dd className="font-semibold text-slate-900 text-right">{order.eventName}</dd>
                </div>
              )}
              {order.kind === "EVENT" && order.validUntil && (
                <div className="flex justify-between gap-3">
                  <dt className="text-slate-600">Hiệu lực tới</dt>
                  <dd className="font-semibold text-slate-900 text-right">
                    {formatViDateTime(order.validUntil)}
                  </dd>
                </div>
              )}
              <div className="flex justify-between gap-3 pt-2 border-t border-slate-200">
                <dt className="text-slate-600">Giá niêm yết</dt>
                <dd className="font-medium text-slate-900">{formatCurrency(order.originalAmountVnd)}</dd>
              </div>
              {order.upgradeCreditVnd > 0 && (
                <div className="flex justify-between gap-3 text-emerald-700">
                  <dt>Khấu trừ từ gói lẻ sự kiện</dt>
                  <dd className="font-semibold">-{formatCurrency(order.upgradeCreditVnd)}</dd>
                </div>
              )}
              {order.discountAmountVnd > 0 && (
                <div className="flex justify-between gap-3 text-emerald-700">
                  <dt>Mã khuyến mãi</dt>
                  <dd className="font-semibold">-{formatCurrency(order.discountAmountVnd)}</dd>
                </div>
              )}
              <div className="flex justify-between gap-3 pt-2 border-t border-slate-200 text-base">
                <dt className="font-bold text-slate-900">Tổng thanh toán</dt>
                <dd className="font-extrabold text-[#0A2969]">{formatCurrency(order.amountVnd)}</dd>
              </div>
              {order.paidAmount > 0 && !isPaid && (
                <>
                  <div className="flex justify-between gap-3 text-emerald-700">
                    <dt>Đã nhận</dt>
                    <dd className="font-semibold">{formatCurrency(order.paidAmount)}</dd>
                  </div>
                  <div className="flex justify-between gap-3 text-amber-800">
                    <dt className="font-semibold">Còn thiếu</dt>
                    <dd className="font-bold">{formatCurrency(order.remainingAmountVnd)}</dd>
                  </div>
                </>
              )}
            </dl>
          </div>

          {isWaiting && (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white p-5 text-center space-y-4">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt="Mã QR chuyển khoản thanh toán"
                  className="w-56 h-56 rounded-xl border border-slate-100"
                />
              ) : (
                <div className="w-56 h-56 rounded-xl bg-slate-100 flex items-center justify-center text-xs text-slate-500 px-4">
                  Quét mã hoặc mở trang thanh toán trực tuyến bên dưới
                </div>
              )}

              <div className="space-y-1 text-xs text-slate-600 leading-relaxed">
                {order.bankName ? (
                  <p>
                    Ngân hàng thụ hưởng: <strong className="text-slate-900">{order.bankName}</strong>
                  </p>
                ) : (
                  <p>Quét mã QR bằng ứng dụng ngân hàng bất kỳ hoặc mở trang thanh toán</p>
                )}
                <p>Hệ thống tự động kích hoạt ngay sau khi nhận đủ số tiền.</p>
              </div>

              {order.checkoutUrl && (
                <a
                  href={order.checkoutUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full inline-flex items-center justify-center rounded-xl bg-[#0A2969] px-4 py-3 text-sm font-bold text-white hover:bg-[#082052]"
                >
                  Mở trang thanh toán payOS
                </a>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function CheckoutView(props: CheckoutViewProps) {
  const router = useRouter();
  const plans = props.plans || [];
  const eligibleEvents = props.eligibleEvents || [];

  const [kind, setKind] = useState<"SUBSCRIPTION" | "EVENT">(props.initialKind || "SUBSCRIPTION");
  const [choiceKey, setChoiceKey] = useState<"basic" | "pro">(
    props.initialChoiceKey || (plans[1]?.choiceKey ?? plans[0]?.choiceKey ?? "pro")
  );
  const [cycle, setCycle] = useState<"MONTHLY" | "YEARLY">(props.initialCycle || "MONTHLY");
  const [selectedEventId, setSelectedEventId] = useState<string>(
    props.initialEventId || eligibleEvents[0]?.id || ""
  );
  const [promoInput, setPromoInput] = useState<string>(props.initialPromoCode || "");
  const [promoApplied, setPromoApplied] = useState<{
    code: string;
    discountAmountVnd: number;
    finalAmountVnd: number;
    freeOrder: boolean;
  } | null>(null);
  const [promoError, setPromoError] = useState<string | null>(null);
  const [checkingPromo, setCheckingPromo] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [createdOrder, setCreatedOrder] = useState<CheckoutOrderPayload | null>(
    props.initialOrder || null
  );

  const selectedPlan =
    plans.find((p) => p.choiceKey === choiceKey) || plans[0] || null;

  const originalAmountVnd = useMemo(() => {
    if (kind === "EVENT") return props.eventTier?.priceVnd ?? 0;
    if (!selectedPlan) return 0;
    return cycle === "YEARLY" ? selectedPlan.yearlyVnd : selectedPlan.monthlyVnd;
  }, [kind, props.eventTier, selectedPlan, cycle]);

  const applicableUpgradeCredit = useMemo(() => {
    if (kind === "EVENT") return 0;
    return Math.min(originalAmountVnd, props.upgradeCreditVnd || 0);
  }, [kind, originalAmountVnd, props.upgradeCreditVnd]);

  const basePayable = Math.max(0, originalAmountVnd - applicableUpgradeCredit);
  const discountVnd = promoApplied ? promoApplied.discountAmountVnd : 0;
  const finalPayable = Math.max(0, basePayable - discountVnd);

  // Clear applied promo summary whenever target changes
  useEffect(() => {
    setPromoApplied(null);
    setPromoError(null);
  }, [kind, choiceKey, cycle, selectedEventId]);

  if (props.mode === "order" && createdOrder) {
    return (
      <div className="max-w-3xl mx-auto space-y-5">
        <div className="flex items-center justify-between text-sm">
          <Link href="/admin" className="font-semibold text-[#0A2969] hover:underline">
            ← Quay lại bảng điều khiển
          </Link>
          <span className="text-slate-500">{props.tenantName}</span>
        </div>
        <CheckoutOrderPanel initialOrder={createdOrder} />
      </div>
    );
  }

  async function handleValidatePromo() {
    setPromoError(null);
    const trimmed = promoInput.trim().toUpperCase();
    if (!trimmed) {
      setPromoApplied(null);
      return;
    }
    setCheckingPromo(true);
    try {
      const res = await fetch("/api/billing/promo-validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: trimmed,
          kind,
          planChoice: kind === "SUBSCRIPTION" ? choiceKey : undefined,
          cycle: kind === "SUBSCRIPTION" ? cycle : undefined,
          eventId: kind === "EVENT" ? selectedEventId : undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.valid) {
        setPromoApplied(null);
        setPromoError(data?.error?.message || data?.message || "Mã khuyến mãi không hợp lệ.");
      } else {
        setPromoApplied({
          code: data.code,
          discountAmountVnd: data.discountAmountVnd,
          finalAmountVnd: data.finalAmountVnd,
          freeOrder: Boolean(data.freeOrder),
        });
      }
    } catch {
      setPromoError("Không thể kiểm tra mã khuyến mãi lúc này.");
    } finally {
      setCheckingPromo(false);
    }
  }

  async function handleCreateOrder() {
    setSubmitError(null);
    if (kind === "EVENT" && !selectedEventId) {
      setSubmitError("Vui lòng chọn sự kiện cần mua gói lẻ.");
      return;
    }
    setSubmitting(true);
    try {
      const utm = readStoredFirstTouchUtm();
      const res = await fetch("/api/billing/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind,
          planChoice: kind === "SUBSCRIPTION" ? choiceKey : undefined,
          cycle: kind === "SUBSCRIPTION" ? cycle : undefined,
          eventId: kind === "EVENT" ? selectedEventId : undefined,
          promoCode: promoApplied?.code || promoInput.trim() || undefined,
          ...(utm?.utmSource ? { utmSource: utm.utmSource } : {}),
          ...(utm?.utmMedium ? { utmMedium: utm.utmMedium } : {}),
          ...(utm?.utmCampaign ? { utmCampaign: utm.utmCampaign } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.id) {
        setSubmitError(data?.error?.message || "Không thể khởi tạo đơn thanh toán.");
        return;
      }
      setCreatedOrder(data as CheckoutOrderPayload);
      router.push(`/checkout/${data.id}`);
    } catch {
      setSubmitError("Có lỗi kết nối khi khởi tạo thanh toán. Vui lòng thử lại.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link href="/admin" className="text-sm font-semibold text-[#0A2969] hover:underline">
            ← Bảng điều khiển tổ chức
          </Link>
          <h1 className="text-2xl font-bold text-slate-900 mt-1">
            Nâng cấp & Thanh toán dịch vụ
          </h1>
          <p className="text-sm text-slate-600">
            Tổ chức: <strong className="text-slate-900">{props.tenantName}</strong> — Gói hiện tại:{" "}
            <strong className="text-[#0A2969]">
              {props.currentPlanName} ({props.billingStatusLabel})
            </strong>
          </p>
        </div>
      </div>

      {!props.canManageBilling && (
        <div className="rounded-2xl bg-amber-50 border border-amber-200 p-5 text-sm text-amber-900">
          Chỉ tài khoản Quản trị viên của tổ chức mới có quyền tạo đơn nâng cấp và thanh toán gói
          dịch vụ.
        </div>
      )}

      {createdOrder && (createdOrder.status === "PENDING" || createdOrder.status === "PARTIALLY_PAID") && (
        <div className="space-y-3">
          <div className="rounded-2xl bg-blue-50 border border-blue-200 px-4 py-3 text-sm text-blue-950 font-medium">
            Bạn đang có đơn thanh toán chưa hoàn tất còn hiệu lực bên dưới:
          </div>
          <CheckoutOrderPanel initialOrder={createdOrder} />
        </div>
      )}

      {props.canManageBilling && !createdOrder && (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2 space-y-6 bg-white rounded-3xl border border-slate-200 p-6 shadow-sm">
            {/* Kind Switch */}
            {props.eventTier && (
              <div className="flex rounded-2xl bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => setKind("SUBSCRIPTION")}
                  className={`flex-1 rounded-xl py-2.5 text-sm font-bold transition ${
                    kind === "SUBSCRIPTION"
                      ? "bg-white text-[#0A2969] shadow-sm"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Nâng cấp gói định kỳ
                </button>
                <button
                  type="button"
                  onClick={() => setKind("EVENT")}
                  className={`flex-1 rounded-xl py-2.5 text-sm font-bold transition ${
                    kind === "EVENT"
                      ? "bg-white text-[#0A2969] shadow-sm"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {props.eventTier.displayName}
                </button>
              </div>
            )}

            {kind === "SUBSCRIPTION" ? (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-base font-bold text-slate-900">Chọn gói dịch vụ</h2>
                  <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-bold">
                    <button
                      type="button"
                      onClick={() => setCycle("MONTHLY")}
                      className={`px-3 py-1.5 rounded-lg transition ${
                        cycle === "MONTHLY" ? "bg-[#0A2969] text-white" : "text-slate-600"
                      }`}
                    >
                      Theo tháng
                    </button>
                    <button
                      type="button"
                      onClick={() => setCycle("YEARLY")}
                      className={`px-3 py-1.5 rounded-lg transition ${
                        cycle === "YEARLY" ? "bg-[#0A2969] text-white" : "text-slate-600"
                      }`}
                    >
                      Theo năm (tiết kiệm)
                    </button>
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  {plans.map((p) => {
                    const price = cycle === "YEARLY" ? p.yearlyVnd : p.monthlyVnd;
                    const active = choiceKey === p.choiceKey;
                    return (
                      <button
                        key={p.choiceKey}
                        type="button"
                        onClick={() => setChoiceKey(p.choiceKey)}
                        className={`text-left rounded-2xl border-2 p-5 transition space-y-2 ${
                          active
                            ? "border-[#0A2969] bg-blue-50/40"
                            : "border-slate-200 hover:border-slate-300 bg-white"
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-lg font-bold text-slate-900">{p.name}</span>
                          {p.popular && (
                            <span className="rounded-full bg-[#0A2969] px-2.5 py-0.5 text-[11px] font-bold text-white">
                              Phổ biến
                            </span>
                          )}
                        </div>
                        <p className="text-2xl font-extrabold text-[#0A2969]">
                          {formatCurrency(price)}
                          <span className="text-xs font-normal text-slate-500">
                            /{cycle === "YEARLY" ? "năm" : "tháng"}
                          </span>
                        </p>
                        {cycle === "YEARLY" && p.yearlySavingsVnd > 0 && (
                          <p className="text-xs font-semibold text-emerald-700">
                            Tiết kiệm {formatCurrency(p.yearlySavingsVnd)}/năm
                          </p>
                        )}
                        <ul className="text-xs text-slate-600 space-y-1 pt-2 border-t border-slate-100">
                          <li>• Tối đa {p.maxOpenEvents} sự kiện đang mở</li>
                          <li>• {p.maxRegsPerEvent.toLocaleString("vi-VN")} khách / sự kiện</li>
                          <li>• {p.maxAccounts} tài khoản quản trị</li>
                        </ul>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <h2 className="text-base font-bold text-slate-900">
                  Chọn sự kiện cần mua gói lẻ
                </h2>
                {props.eventTier && (
                  <p className="text-sm text-slate-600">
                    Mở tối đa{" "}
                    <strong className="text-slate-900">
                      {props.eventTier.guestCap.toLocaleString("vi-VN")} khách
                    </strong>{" "}
                    cho sự kiện đã chọn tới hết ngày diễn ra — giá{" "}
                    <strong className="text-[#0A2969]">
                      {formatCurrency(props.eventTier.priceVnd)}
                    </strong>
                    .
                  </p>
                )}
                {eligibleEvents.length === 0 ? (
                  <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 text-sm text-slate-600">
                    Chưa có sự kiện nào sắp diễn ra. Vui lòng tạo sự kiện trong bảng điều khiển trước
                    khi mua gói lẻ.
                  </div>
                ) : (
                  <select
                    value={selectedEventId}
                    onChange={(e) => setSelectedEventId(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900"
                  >
                    {eligibleEvents.map((ev) => (
                      <option key={ev.id} value={ev.id}>
                        {ev.name} — {formatViDateTime(ev.startsAt)}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}

            {/* Promo input */}
            <div className="pt-4 border-t border-slate-200 space-y-2">
              <label
                htmlFor="promo-code-input"
                className="block text-sm font-semibold text-slate-800"
              >
                Mã khuyến mãi (nếu có)
              </label>
              <div className="flex gap-2">
                <input
                  id="promo-code-input"
                  type="text"
                  value={promoInput}
                  onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
                  placeholder="Nhập mã khuyến mãi"
                  className="flex-1 rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm uppercase text-slate-900 focus:outline-none focus:border-[#0A2969]"
                />
                <button
                  type="button"
                  onClick={handleValidatePromo}
                  disabled={checkingPromo || !promoInput.trim()}
                  className="rounded-xl border border-[#0A2969] px-4 py-2.5 text-sm font-bold text-[#0A2969] hover:bg-blue-50 disabled:opacity-50"
                >
                  {checkingPromo ? "Đang kiểm tra..." : "Áp dụng"}
                </button>
              </div>
              {promoError && <p className="text-xs font-medium text-rose-600">{promoError}</p>}
              {promoApplied && (
                <p className="text-xs font-semibold text-emerald-700">
                  Đã áp dụng mã {promoApplied.code}: giảm {formatCurrency(promoApplied.discountAmountVnd)}
                </p>
              )}
            </div>
          </div>

          {/* Summary sidebar */}
          <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm flex flex-col justify-between space-y-6 h-fit">
            <div className="space-y-4">
              <h2 className="text-base font-bold text-slate-900">Tóm tắt đơn hàng</h2>
              <dl className="space-y-2.5 text-sm">
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-600">Lựa chọn</dt>
                  <dd className="font-semibold text-slate-900 text-right">
                    {kind === "EVENT"
                      ? props.eventTier?.displayName || "Lẻ 1 sự kiện"
                      : `${selectedPlan?.name || ""} (${cycle === "YEARLY" ? "1 năm" : "1 tháng"})`}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-600">Giá gốc</dt>
                  <dd className="font-medium text-slate-900">{formatCurrency(originalAmountVnd)}</dd>
                </div>
                {applicableUpgradeCredit > 0 && (
                  <div className="flex justify-between gap-2 text-emerald-700">
                    <dt>Khấu trừ gói lẻ</dt>
                    <dd className="font-semibold">-{formatCurrency(applicableUpgradeCredit)}</dd>
                  </div>
                )}
                {discountVnd > 0 && (
                  <div className="flex justify-between gap-2 text-emerald-700">
                    <dt>Khuyến mãi</dt>
                    <dd className="font-semibold">-{formatCurrency(discountVnd)}</dd>
                  </div>
                )}
                <div className="flex justify-between gap-2 pt-3 border-t border-slate-200 text-base">
                  <dt className="font-bold text-slate-900">Thanh toán</dt>
                  <dd className="font-extrabold text-[#0A2969]">{formatCurrency(finalPayable)}</dd>
                </div>
              </dl>

              {submitError && (
                <div
                  role="alert"
                  className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-medium text-rose-700"
                >
                  {submitError}
                </div>
              )}
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={handleCreateOrder}
                disabled={submitting || (kind === "EVENT" && eligibleEvents.length === 0)}
                className="w-full rounded-xl bg-[#0A2969] px-4 py-3 text-sm font-bold text-white hover:bg-[#082052] disabled:opacity-50"
              >
                {submitting
                  ? "Đang khởi tạo..."
                  : finalPayable === 0 && (promoApplied?.freeOrder || applicableUpgradeCredit >= originalAmountVnd)
                    ? "Kích hoạt ngay (0 đ)"
                    : "Tạo đơn & Lấy mã QR thanh toán"}
              </button>
              <p className="text-[11px] text-slate-500 text-center leading-relaxed">
                Không phí khởi tạo. Không tự động trừ tiền.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
