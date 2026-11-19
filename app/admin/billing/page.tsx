"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { formatVietnamTimestamp } from "@/lib/format/datetime";

function fmtVnd(amount: number): string {
  return `${Math.round(amount).toLocaleString("vi-VN")} đ`;
}

function statusMeta(status: string): { label: string; cls: string } {
  switch (status) {
    case "ACTIVE":
      return { label: "Đang hoạt động", cls: "bg-emerald-100 text-emerald-800 border-emerald-200" };
    case "TRIAL":
      return { label: "Dùng thử", cls: "bg-blue-100 text-blue-900 border-blue-200" };
    case "GRACE":
      return { label: "Ân hạn", cls: "bg-amber-100 text-amber-900 border-amber-200" };
    default:
      return { label: "Miễn phí", cls: "bg-slate-100 text-slate-700 border-slate-200" };
  }
}

export default function TenantBillingPage() {
  const [sub, setSub] = useState<any | null>(null);
  const [pricing, setPricing] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [subRes, prRes] = await Promise.all([
        fetch("/api/billing/subscription"),
        fetch("/api/public/pricing"),
      ]);
      const [subJson, prJson] = await Promise.all([subRes.json(), prRes.json()]);
      if (!subRes.ok) {
        throw new Error(subJson.error?.message || "Không tải được thông tin gói dịch vụ");
      }
      setSub(subJson);
      if (prRes.ok) setPricing(prJson);
    } catch (err: any) {
      setError(err.message || "Lỗi tải dữ liệu");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  if (loading) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-xs text-slate-500">
        Đang tải thông tin gói dịch vụ &amp; hạn mức...
      </div>
    );
  }

  if (error || !sub) {
    return (
      <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl p-6 text-xs">
        {error || "Không có dữ liệu gói dịch vụ."}
      </div>
    );
  }

  const badge = statusMeta(sub.billingStatus);
  const openEventsPct =
    sub.limits?.maxOpenEvents && sub.limits.maxOpenEvents > 0
      ? Math.min(100, Math.round((sub.usage.openEvents / sub.limits.maxOpenEvents) * 100))
      : 0;
  const usersPct =
    sub.limits?.maxUsers && sub.limits.maxUsers > 0
      ? Math.min(100, Math.round((sub.usage.usersCount / sub.limits.maxUsers) * 100))
      : 0;

  return (
    <div className="space-y-6 pb-10">
      {/* Header Summary Card */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl font-bold text-slate-900">
              Gói hiện tại: {sub.planDisplayName}
            </h1>
            <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${badge.cls}`}>
              {badge.label}
            </span>
          </div>
          <p className="text-xs text-slate-600">
            {sub.billingStatus === "GRACE" && sub.graceEndsAt
              ? `Gói đã hết hạn và đang trong thời gian ân hạn tới ${formatVietnamTimestamp(sub.graceEndsAt)}. Hãy gia hạn để không gián đoạn việc tạo sự kiện mới.`
              : sub.planExpiresAt && (sub.billingStatus === "ACTIVE" || sub.billingStatus === "TRIAL")
                ? `Hiệu lực đến: ${formatVietnamTimestamp(sub.planExpiresAt)}`
                : "Đang áp dụng quyền hạn mức gói hiện hành."}
          </p>
          {sub.poweredBy && (
            <p data-testid="billing-powered-by-benefit" className="text-xs text-slate-600">
              {sub.poweredBy.visible ? (
                <>
                  Thiệp, vé và màn chào sự kiện đang hiển thị{" "}
                  <strong className="text-slate-900">&ldquo;{sub.poweredBy.text}&rdquo;</strong> —{" "}
                  <span className="font-semibold text-[#0A2969]">
                    Nâng cấp gói tháng/năm để {sub.poweredBy.removalBenefitLabel.toLowerCase()}.
                  </span>
                </>
              ) : (
                <span className="text-emerald-700 font-semibold">
                  ✓ Đã {sub.poweredBy.removalBenefitLabel.toLowerCase()} trên thiệp mời, trang vé và màn chào sự kiện.
                </span>
              )}
            </p>
          )}
        </div>

        <Link
          href="/checkout"
          className="inline-flex items-center justify-center px-5 py-2.5 rounded-xl text-xs font-bold text-white shadow-xs shrink-0"
          style={{ backgroundColor: "#0A2969" }}
        >
          {sub.billingStatus === "ACTIVE" ? "Gia hạn / Nâng cấp gói" : "Nâng cấp gói ngay"}
        </Link>
      </div>

      {/* Non-blocking 60-day / 2+ EVENT upgrade recommendation (§5.6, §7.4) */}
      {sub.upgradeSuggestion?.show && (
        <div
          data-testid="billing-upgrade-suggestion"
          className="bg-blue-50 border border-blue-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs text-blue-950"
        >
          <div>
            <div className="font-bold">Gợi ý tối ưu chi phí theo tần suất sự kiện</div>
            <p className="mt-1 text-blue-900">{sub.upgradeSuggestion.message}</p>
          </div>
          <Link
            href={sub.upgradeSuggestion.ctaHref || "/checkout"}
            className="px-4 py-2 rounded-xl text-white font-bold shrink-0 text-center"
            style={{ backgroundColor: "#0A2969" }}
          >
            Xem gói tháng
          </Link>
        </div>
      )}

      {/* Usage vs Limits */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2">
          <div className="text-slate-500 font-semibold">Sự kiện đang mở</div>
          <div className="text-lg font-extrabold text-slate-900 tabular-nums">
            {sub.usage.openEvents} / {sub.limits.maxOpenEvents ?? "Không giới hạn"}
          </div>
          {sub.limits.maxOpenEvents != null && (
            <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
              <div className="h-full bg-[#0A2969]" style={{ width: `${openEventsPct}%` }} />
            </div>
          )}
          {sub.usage.eventCoveredOpenEvents > 0 && (
            <div className="text-[11px] text-emerald-700">
              (+{sub.usage.eventCoveredOpenEvents} sự kiện đang chạy bằng gói lẻ)
            </div>
          )}
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2">
          <div className="text-slate-500 font-semibold">Thành viên quản trị &amp; lễ tân</div>
          <div className="text-lg font-extrabold text-slate-900 tabular-nums">
            {sub.usage.usersCount} / {sub.limits.maxUsers ?? "Không giới hạn"}
          </div>
          {sub.limits.maxUsers != null && (
            <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
              <div className="h-full bg-[#0A2969]" style={{ width: `${usersPct}%` }} />
            </div>
          )}
          {sub.usage.pendingInvites > 0 && (
            <div className="text-[11px] text-slate-500">
              Gồm {sub.usage.pendingInvites} lời mời đang chờ nhận
            </div>
          )}
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2">
          <div className="text-slate-500 font-semibold">Khách tối đa / sự kiện</div>
          <div className="text-lg font-extrabold text-slate-900 tabular-nums">
            {sub.limits.maxRegistrationsPerEvent != null
              ? `${sub.limits.maxRegistrationsPerEvent.toLocaleString("vi-VN")} khách`
              : "Không giới hạn"}
          </div>
          <div className="text-[11px] text-slate-500">
            Tính theo tổng số người (gồm người đi kèm).
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2">
          <div className="text-slate-500 font-semibold">Quyền tính năng nâng cao</div>
          <ul className="space-y-1.5 text-[11px] text-slate-700">
            {sub.limits.maxCustomDomainsPerEvent === 0 ? (
              <li data-testid="billing-custom-domain-locked" className="space-y-1.5">
                <div className="text-slate-600 leading-snug">
                  <span aria-hidden="true">🔒</span>{" "}
                  Tên miền riêng: <strong>0 / sự kiện</strong> — Gói hiện tại chưa hỗ trợ gắn tên miền riêng cho sự kiện.
                </div>
                <Link
                  href={pricing?.plans?.length > 0 ? "#upgrade-plans" : "/checkout"}
                  data-testid="billing-custom-domain-upgrade-cta"
                  className="inline-flex items-center px-2.5 py-1 rounded-lg text-[11px] font-bold text-white"
                  style={{ backgroundColor: "#0A2969" }}
                >
                  Nâng cấp để dùng
                </Link>
              </li>
            ) : (
              <li data-testid="billing-custom-domain-quota">
                • Tên miền riêng: {sub.limits.maxCustomDomainsPerEvent ?? "Không giới hạn"} / sự kiện
              </li>
            )}
            <li>
              • Nhúng form vào website của bạn:{" "}
              {sub.features.websiteForm ? (
                "Có"
              ) : (
                <span className="text-slate-500">🔒 Theo gói Nâng cao</span>
              )}
            </li>
            <li>
              • Đẩy dữ liệu đăng ký sang bảng tính / hệ thống khác:{" "}
              {sub.features.dataPush ? (
                "Có"
              ) : (
                <span className="text-slate-500">🔒 Theo gói Nâng cao</span>
              )}
            </li>
          </ul>
        </div>
      </div>

      {/* Paid Plan Comparison Strip (no cancel/downgrade button §7.4) */}
      {pricing?.plans?.length > 0 && (
        <div
          id="upgrade-plans"
          className="scroll-mt-24 bg-white rounded-2xl border border-slate-200 p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">Nâng cấp gói dịch vụ</h2>
            <span className="text-[11px] text-slate-500">
              {sub.poweredBy?.removalBenefitLabel || "Gỡ dòng nhận diện mặc định"} • Cộng dồn ngày còn lại khi gia hạn
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            {pricing.plans.map((p: any, idx: number) => (
              <div
                key={p.name}
                className={`rounded-2xl border p-4 flex flex-col justify-between gap-3 ${
                  p.popular ? "border-[#0A2969] bg-blue-50/30" : "border-slate-200"
                }`}
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold text-slate-900">Gói {p.name}</span>
                    {p.popular && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#0A2969] text-white">
                        Phổ biến
                      </span>
                    )}
                  </div>
                  <div className="text-base font-extrabold text-[#0A2969] tabular-nums">
                    {fmtVnd(p.monthlyVnd)} / tháng{" "}
                    <span className="text-xs font-medium text-slate-500">
                      (hoặc {fmtVnd(p.yearlyVnd)} / năm)
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-600">
                    {p.maxOpenEvents} sự kiện đang mở • {p.maxRegsPerEvent.toLocaleString("vi-VN")} khách/sự kiện •{" "}
                    {p.maxAccounts} thành viên • {sub.poweredBy?.removalBenefitLabel}
                  </div>
                  <div
                    data-testid={`plan-card-custom-domains-${idx}`}
                    className="text-[11px] font-semibold text-slate-700"
                  >
                    Tên miền riêng:{" "}
                    <span
                      className={
                        p.maxCustomDomains > 0
                          ? "text-emerald-700 font-bold"
                          : "text-slate-600"
                      }
                    >
                      {p.maxCustomDomains != null
                        ? `${p.maxCustomDomains} / sự kiện`
                        : "Không giới hạn"}
                    </span>
                  </div>
                </div>
                <div className="flex gap-2">
                  <Link
                    href={`/checkout?plan=${idx === 0 ? "STANDARD" : "PREMIUM"}&cycle=MONTHLY`}
                    className="flex-1 text-center py-2 rounded-xl text-white font-bold"
                    style={{ backgroundColor: "#0A2969" }}
                  >
                    Chọn gói tháng
                  </Link>
                  <Link
                    href={`/checkout?plan=${idx === 0 ? "STANDARD" : "PREMIUM"}&cycle=YEARLY`}
                    className="flex-1 text-center py-2 rounded-xl border border-slate-300 text-slate-800 font-bold hover:bg-slate-50"
                  >
                    Chọn gói năm
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Event Orders (Single Event packages) */}
      {sub.eventOrders?.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 text-xs">
          <h2 className="text-sm font-bold text-slate-900">Gói lẻ từng sự kiện đã kích hoạt</h2>
          <div className="divide-y divide-slate-100">
            {sub.eventOrders.map((eo: any) => (
              <div key={eo.orderId} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-bold text-slate-900">{eo.eventName || "Sự kiện"}</span>
                  <span className="ml-2 text-slate-500">
                    ({eo.tierDisplayName} • Hiệu lực đến {formatVietnamTimestamp(eo.validUntil)})
                  </span>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                    eo.active
                      ? "bg-emerald-100 text-emerald-800 border-emerald-200"
                      : "bg-slate-100 text-slate-600 border-slate-200"
                  }`}
                >
                  {eo.active ? "Đang hiệu lực" : "Hết hiệu lực"}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Orders & Receipts History */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto text-xs">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-900">Lịch sử đơn hàng &amp; biên nhận</h2>
          <span className="text-[11px] text-slate-500">Biên nhận PDF tải cho đơn đã thanh toán</span>
        </div>
        <table className="w-full text-left">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
            <tr>
              <th className="px-4 py-3 font-bold">Mã đơn</th>
              <th className="px-4 py-3 font-bold">Dịch vụ</th>
              <th className="px-4 py-3 font-bold text-right">Số tiền</th>
              <th className="px-4 py-3 font-bold">Trạng thái</th>
              <th className="px-4 py-3 font-bold">Ngày tạo</th>
              <th className="px-4 py-3 font-bold text-right">Biên nhận</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {sub.orders?.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                  Chưa có đơn hàng nào.
                </td>
              </tr>
            ) : (
              sub.orders.map((o: any) => (
                <tr key={o.id}>
                  <td className="px-4 py-3 font-mono font-bold text-slate-900">{o.orderDisplayCode}</td>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-800">{o.serviceName}</div>
                    <div className="text-[11px] text-slate-500">{o.cycleLabel}</div>
                  </td>
                  <td className="px-4 py-3 text-right font-bold tabular-nums">{fmtVnd(o.amountVnd)}</td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                        o.status === "PAID" || o.status === "PAID_MANUAL"
                          ? "bg-emerald-100 text-emerald-800 border-emerald-200"
                          : o.status === "PENDING" || o.status === "PARTIALLY_PAID"
                            ? "bg-amber-100 text-amber-900 border-amber-200"
                            : "bg-slate-100 text-slate-700 border-slate-200"
                      }`}
                    >
                      {o.status === "PAID" || o.status === "PAID_MANUAL"
                        ? "Đã thanh toán"
                        : o.status === "PENDING"
                          ? "Chờ thanh toán"
                          : o.status === "PARTIALLY_PAID"
                            ? "Thanh toán thiếu"
                            : o.status === "REFUNDED"
                              ? "Đã hoàn tiền"
                              : o.status === "CANCELLED"
                                ? "Đã huỷ"
                                : "Quá hạn"}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-[11px] text-slate-600 tabular-nums">
                    {formatVietnamTimestamp(o.createdAt)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {o.receiptUrl ? (
                      <a
                        href={o.receiptUrl}
                        className="inline-flex px-3 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-[#0A2969] font-bold text-[11px]"
                      >
                        Tải biên nhận (PDF)
                      </a>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
