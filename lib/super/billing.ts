import { and, desc, eq, gte, inArray, isNull, lte } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { addDays, addHours, now, parseBillingDate } from "@/lib/billing/clock";
import { safeDbQuery } from "@/lib/billing/safe-query";
import {
  activateOrderInTx,
  allocateOrderDisplayCode,
  computeEventEndOfDayIso,
  dispatchSystemEmailAndConversionAfterCommit,
} from "@/lib/billing/orders";
import { MONTHLY_CYCLE_DAYS, YEARLY_CYCLE_DAYS } from "@/lib/billing/orders";
import { planDisplayName, type PlanLimits, type TierLimitKey } from "@/lib/billing/plan-catalog";
import { sendSystemBillingNotification } from "@/lib/billing/system-email";
import {
  assessTrialSignupRisk,
  DEFAULT_DISPOSABLE_EMAIL_DOMAINS,
  normalizeCanonicalTrialEmail,
} from "@/lib/billing/trial-abuse";
import { getSystemSettings, updateSystemSettings } from "./system-settings";
import { logAudit } from "@/lib/audit/log";

export class SuperBillingError extends Error {
  statusCode: number;
  code: string;
  extra?: Record<string, unknown>;

  constructor(
    message: string,
    statusCode: number,
    code: string,
    extra?: Record<string, unknown>
  ) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.extra = extra;
  }
}

function getVietnamMonthStartIso(reference: Date): string {
  const vnMonth = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
  }).format(reference);
  return `${vnMonth}-01T00:00:00+07:00`;
}

export interface SuperBillingOrderFilters {
  status?: string | null;
  kind?: string | null;
  tenantId?: string | null;
  from?: string | null;
  to?: string | null;
  search?: string | null;
}

/**
 * B2-11: Lists orders, revenue KPIs, and unresolved billing queues for Super Admin Nhóm 11 (§7.3).
 */
export async function listSuperBillingOrders(filters: SuperBillingOrderFilters = {}) {
  const currentNow = now();
  const currentIso = currentNow.toISOString();
  const staleCutoffIso = addHours(currentNow, -24).toISOString();
  const monthStartMs = parseBillingDate(getVietnamMonthStartIso(currentNow))?.getTime() ?? 0;

  const [allOrders, tenantRows, eventRows, promoRows, refundRows, unmatchedRows] =
    await Promise.all([
      db.select().from(schema.orders).orderBy(desc(schema.orders.createdAt)).limit(500),
      db
        .select({
          id: schema.tenants.id,
          name: schema.tenants.name,
          slug: schema.tenants.slug,
          contactEmail: schema.tenants.contactEmail,
        })
        .from(schema.tenants),
      safeDbQuery(db.select({ id: schema.events.id, name: schema.events.name }).from(schema.events), [] as Array<{ id: string; name: string }>),
      safeDbQuery(db.select().from(schema.promoCodes), [] as Array<typeof schema.promoCodes.$inferSelect>),
      safeDbQuery(db.select().from(schema.refunds), [] as Array<typeof schema.refunds.$inferSelect>),
      safeDbQuery(db.select().from(schema.unmatchedPayments).orderBy(desc(schema.unmatchedPayments.receivedAt)).limit(200), [] as Array<typeof schema.unmatchedPayments.$inferSelect>),
    ]);

  const tenantMap = new Map(tenantRows.map((t) => [t.id, t]));
  const eventMap = new Map(eventRows.map((e) => [e.id, e]));
  const promoMap = new Map(promoRows.map((p) => [p.id, p]));

  const refundedByOrder = new Map<string, number>();
  for (const r of refundRows) {
    if (r.orderId && r.status === "COMPLETED") {
      refundedByOrder.set(r.orderId, (refundedByOrder.get(r.orderId) || 0) + r.amountVnd);
    }
  }

  let monthlyGrossRevenueVnd = 0;
  let monthlyRefundedVnd = 0;
  let paidOrdersCount = 0;
  let pendingOrdersCount = 0;
  let stalePendingOrdersCount = 0;

  for (const o of allOrders) {
    const isPaid = o.status === "PAID" || o.status === "PAID_MANUAL";
    if (isPaid) {
      paidOrdersCount += 1;
      const paidDate = parseBillingDate(o.paidAt || o.createdAt);
      if (paidDate && paidDate.getTime() >= monthStartMs) {
        monthlyGrossRevenueVnd += o.paidAmount || o.amountVnd;
      }
    }
    if (o.status === "PENDING" || o.status === "PARTIALLY_PAID") {
      pendingOrdersCount += 1;
      if (o.createdAt <= staleCutoffIso) {
        stalePendingOrdersCount += 1;
      }
    }
  }

  for (const r of refundRows) {
    if (r.status === "COMPLETED") {
      const doneDate = parseBillingDate(r.completedAt || r.createdAt);
      if (doneDate && doneDate.getTime() >= monthStartMs) {
        monthlyRefundedVnd += r.amountVnd;
      }
    }
  }

  const fromDate = filters.from ? parseBillingDate(`${filters.from.slice(0, 10)}T00:00:00+07:00`) : null;
  const toDate = filters.to ? parseBillingDate(`${filters.to.slice(0, 10)}T23:59:59+07:00`) : null;
  const searchLower = filters.search?.trim().toLowerCase() || "";

  const filtered = allOrders.filter((o) => {
    const refundedAmt = refundedByOrder.get(o.id) || 0;
    const isPaid = o.status === "PAID" || o.status === "PAID_MANUAL";
    const effectiveStatus = isPaid && refundedAmt >= (o.paidAmount || o.amountVnd) && (o.paidAmount || o.amountVnd) > 0
      ? "REFUNDED"
      : o.status;

    if (filters.status && filters.status !== "ALL" && effectiveStatus !== filters.status) {
      return false;
    }
    if (filters.kind && filters.kind !== "ALL" && o.kind !== filters.kind) {
      return false;
    }
    if (filters.tenantId && filters.tenantId !== "ALL" && o.tenantId !== filters.tenantId) {
      return false;
    }
    const createdMs = parseBillingDate(o.createdAt)?.getTime() ?? 0;
    if (fromDate && createdMs < fromDate.getTime()) return false;
    if (toDate && createdMs > toDate.getTime()) return false;
    if (searchLower) {
      const t = tenantMap.get(o.tenantId);
      const hay = `${o.orderDisplayCode} ${t?.name || ""} ${t?.slug || ""} ${t?.contactEmail || ""}`.toLowerCase();
      if (!hay.includes(searchLower)) return false;
    }
    return true;
  });

  const soonCutoffMs = addDays(currentNow, 3).getTime();
  const expiringPromosCount = promoRows.filter((p) => {
    if (!p.isActive || !p.validTo) return false;
    const vt = parseBillingDate(p.validTo);
    return Boolean(vt && vt.getTime() > currentNow.getTime() && vt.getTime() <= soonCutoffMs);
  }).length;

  const pendingRefundsCount = refundRows.filter(
    (r) => r.status === "REQUESTED" || r.status === "APPROVED"
  ).length;
  const unresolvedUnmatchedCount = unmatchedRows.filter((u) => u.status === "UNRESOLVED").length;

  return {
    orders: filtered.map((o) => {
      const t = tenantMap.get(o.tenantId);
      const ev = o.eventId ? eventMap.get(o.eventId) : null;
      const pr = o.promoCodeId ? promoMap.get(o.promoCodeId) : null;
      const refundedAmt = refundedByOrder.get(o.id) || 0;
      const isPaid = o.status === "PAID" || o.status === "PAID_MANUAL";
      const effectiveStatus =
        isPaid && refundedAmt >= (o.paidAmount || o.amountVnd) && (o.paidAmount || o.amountVnd) > 0
          ? "REFUNDED"
          : o.status;

      return {
        id: o.id,
        orderDisplayCode: o.orderDisplayCode,
        payosOrderCode: o.payosOrderCode,
        tenantId: o.tenantId,
        tenantName: t?.name || "Tổ chức",
        tenantSlug: t?.slug || "",
        tenantEmail: t?.contactEmail || null,
        kind: o.kind,
        plan: o.plan,
        planDisplayName: o.kind === "EVENT" ? planDisplayName("SINGLE") : planDisplayName(o.plan),
        cycle: o.cycle,
        eventId: o.eventId,
        eventName: ev?.name || null,
        validUntil: o.validUntil,
        originalAmountVnd: o.originalAmountVnd,
        discountAmountVnd: o.discountAmountVnd,
        upgradeCreditVnd: o.upgradeCreditVnd,
        amountVnd: o.amountVnd,
        paidAmount: o.paidAmount,
        refundedAmountVnd: refundedAmt,
        promoCode: pr?.code || null,
        status: effectiveStatus,
        rawStatus: o.status,
        expiredAt: o.expiredAt,
        paidAt: o.paidAt,
        createdAt: o.createdAt,
        utmSource: o.utmSource,
        utmMedium: o.utmMedium,
        utmCampaign: o.utmCampaign,
        metadata: o.metadata,
      };
    }),
    unmatchedPayments: unmatchedRows.map((u) => ({
      id: u.id,
      amountVnd: u.amountVnd,
      bankRef: u.bankRef,
      receivedAt: u.receivedAt,
      status: u.status,
      tenantId: u.tenantId,
      tenantName: u.tenantId ? tenantMap.get(u.tenantId)?.name || null : null,
      orderId: u.orderId,
      resolvedAt: u.resolvedAt,
      note: u.note,
      createdAt: u.createdAt,
    })),
    summary: {
      monthlyGrossRevenueVnd,
      monthlyRefundedVnd,
      monthlyNetRevenueVnd: Math.max(0, monthlyGrossRevenueVnd - monthlyRefundedVnd),
      paidOrdersCount,
      pendingOrdersCount,
      stalePendingOrdersCount,
      unresolvedUnmatchedCount,
      pendingRefundsCount,
      expiringPromosCount,
      totalOrdersCount: allOrders.length,
      conversionRatePct:
        allOrders.length > 0 ? Math.round((paidOrdersCount / allOrders.length) * 1000) / 10 : 0,
      generatedAt: currentIso,
    },
  };
}

/**
 * B2-12: Manually confirms payment for a PENDING / PARTIALLY_PAID / EXPIRED order (§7.3, P2-40).
 */
export async function confirmManualBillingOrder(params: {
  orderId: string;
  actorUserId: string;
  bankRef?: string | null;
  note?: string | null;
  ip?: string | null;
}) {
  const cleanNote = params.note?.trim() || "";
  const cleanBankRef = params.bankRef?.trim() || null;
  if (cleanNote.length < 3 && (!cleanBankRef || cleanBankRef.length < 3)) {
    throw new SuperBillingError(
      "Vui lòng nhập mã giao dịch ngân hàng hoặc ghi chú xác nhận (tối thiểu 3 ký tự).",
      422,
      "REASON_REQUIRED"
    );
  }

  const currentNow = now();
  const currentIso = currentNow.toISOString();

  const txOutcome = await db.transaction(async (tx) => {
    const [lockedOrder] = await tx
      .select()
      .from(schema.orders)
      .where(eq(schema.orders.id, params.orderId))
      .for("update")
      .limit(1);

    if (!lockedOrder) {
      throw new SuperBillingError("Không tìm thấy đơn hàng.", 404, "ORDER_NOT_FOUND");
    }
    if (lockedOrder.status === "PAID" || lockedOrder.status === "PAID_MANUAL") {
      throw new SuperBillingError("Đơn hàng này đã được thanh toán.", 409, "ORDER_ALREADY_PAID");
    }
    if (lockedOrder.status === "CANCELLED") {
      throw new SuperBillingError("Không thể xác nhận đơn hàng đã huỷ.", 422, "ORDER_CANCELLED");
    }

    const remaining = Math.max(0, lockedOrder.amountVnd - (lockedOrder.paidAmount || 0));
    const activation = await activateOrderInTx(tx, {
      order: lockedOrder,
      incrementPaidAmountVnd: remaining,
      bankRef: cleanBankRef,
      paymentKind: "MANUAL",
      paidAtIso: currentIso,
      currentNow,
      note: cleanNote || `Xác nhận thủ công bởi Super Admin`,
    });

    return activation;
  });

  await dispatchSystemEmailAndConversionAfterCommit({
    emailPayload: txOutcome.emailPayload,
    ga4Order: txOutcome.ga4Order,
  });

  await logAudit({
    tenantId: txOutcome.order.tenantId,
    actorUserId: params.actorUserId,
    action: "super.billing.order.confirm_manual",
    entityType: "order",
    entityId: txOutcome.order.id,
    detail: {
      orderDisplayCode: txOutcome.order.orderDisplayCode,
      bankRef: cleanBankRef,
      note: cleanNote,
      paidAmount: txOutcome.order.paidAmount,
    },
    ip: params.ip,
  });

  return txOutcome.order;
}

/**
 * Cancels an unpaid PENDING order with required reason (§7.3).
 */
export async function cancelPendingBillingOrder(params: {
  orderId: string;
  actorUserId: string;
  reason: string;
  ip?: string | null;
}) {
  const cleanReason = params.reason?.trim() || "";
  if (cleanReason.length < 3) {
    throw new SuperBillingError(
      "Vui lòng nhập lý do huỷ đơn (tối thiểu 3 ký tự).",
      422,
      "REASON_REQUIRED"
    );
  }

  const currentIso = now().toISOString();
  const updated = await db.transaction(async (tx) => {
    const [order] = await tx
      .select()
      .from(schema.orders)
      .where(eq(schema.orders.id, params.orderId))
      .for("update")
      .limit(1);

    if (!order) {
      throw new SuperBillingError("Không tìm thấy đơn hàng.", 404, "ORDER_NOT_FOUND");
    }
    if (order.status !== "PENDING" || (order.paidAmount || 0) > 0) {
      throw new SuperBillingError(
        "Chỉ có thể huỷ đơn đang chờ thanh toán và chưa ghi nhận tiền vào.",
        422,
        "ORDER_CANNOT_CANCEL"
      );
    }

    const prevMeta = (order.metadata && typeof order.metadata === "object"
      ? order.metadata
      : {}) as Record<string, unknown>;

    const [saved] = await tx
      .update(schema.orders)
      .set({
        status: "CANCELLED",
        metadata: {
          ...prevMeta,
          cancelledAt: currentIso,
          cancelledBy: params.actorUserId,
          cancelReason: cleanReason,
        },
        updatedAt: currentIso,
      })
      .where(eq(schema.orders.id, order.id))
      .returning();

    return saved;
  });

  await logAudit({
    tenantId: updated.tenantId,
    actorUserId: params.actorUserId,
    action: "super.billing.order.cancel",
    entityType: "order",
    entityId: updated.id,
    detail: { orderDisplayCode: updated.orderDisplayCode, reason: cleanReason },
    ip: params.ip,
  });

  return updated;
}

/**
 * B2-15: Resolves an UNRESOLVED row in `unmatched_payments` (§6.3, §7.3, P2-50).
 * Never deletes the row; transitions to RESOLVED_APPLIED or RESOLVED_REFUNDED.
 */
export async function resolveUnmatchedPayment(params: {
  unmatchedId: string;
  actorUserId: string;
  action: "APPLY_TO_NEW_ORDER" | "MARK_REFUNDED";
  note: string;
  tenantId?: string | null;
  targetOrderId?: string | null;
  kind?: "SUBSCRIPTION" | "EVENT";
  plan?: "STANDARD" | "PREMIUM";
  cycle?: "MONTHLY" | "YEARLY";
  eventId?: string | null;
  ip?: string | null;
}) {
  const cleanNote = params.note?.trim() || "";
  if (cleanNote.length < 3) {
    throw new SuperBillingError(
      "Vui lòng nhập ghi chú xử lý giao dịch chưa khớp (tối thiểu 3 ký tự).",
      422,
      "REASON_REQUIRED"
    );
  }

  const currentNow = now();
  const currentIso = currentNow.toISOString();

  let postEmailPayload: Parameters<typeof dispatchSystemEmailAndConversionAfterCommit>[0]["emailPayload"] =
    null;
  let postGa4Order: Parameters<typeof dispatchSystemEmailAndConversionAfterCommit>[0]["ga4Order"] =
    null;

  const resolved = await db.transaction(async (tx) => {
    const [unmatched] = await tx
      .select()
      .from(schema.unmatchedPayments)
      .where(eq(schema.unmatchedPayments.id, params.unmatchedId))
      .for("update")
      .limit(1);

    if (!unmatched) {
      throw new SuperBillingError("Không tìm thấy khoản tiền chưa khớp.", 404, "UNMATCHED_NOT_FOUND");
    }
    if (unmatched.status !== "UNRESOLVED") {
      throw new SuperBillingError("Khoản tiền này đã được xử lý trước đó.", 409, "ALREADY_RESOLVED");
    }

    if (params.action === "MARK_REFUNDED") {
      const [updated] = await tx
        .update(schema.unmatchedPayments)
        .set({
          status: "RESOLVED_REFUNDED",
          resolvedBy: params.actorUserId,
          resolvedAt: currentIso,
          note: `${unmatched.note ? `${unmatched.note} | ` : ""}${cleanNote}`,
        })
        .where(eq(schema.unmatchedPayments.id, unmatched.id))
        .returning();
      return { unmatched: updated, order: null };
    }

    // APPLY_TO_NEW_ORDER
    const resolvedTenantId = params.tenantId?.trim() || unmatched.tenantId;
    if (!resolvedTenantId) {
      throw new SuperBillingError(
        "Cần chọn khách thuê để áp dụng khoản tiền vào đơn hàng.",
        422,
        "TENANT_REQUIRED"
      );
    }

    const [tenant] = await tx
      .select({ id: schema.tenants.id })
      .from(schema.tenants)
      .where(eq(schema.tenants.id, resolvedTenantId))
      .limit(1);
    if (!tenant) {
      throw new SuperBillingError("Khách thuê không tồn tại.", 404, "TENANT_NOT_FOUND");
    }

    let orderRow: typeof schema.orders.$inferSelect;
    if (params.targetOrderId) {
      const [existing] = await tx
        .select()
        .from(schema.orders)
        .where(
          and(
            eq(schema.orders.id, params.targetOrderId),
            eq(schema.orders.tenantId, resolvedTenantId)
          )
        )
        .for("update")
        .limit(1);
      if (!existing) {
        throw new SuperBillingError("Không tìm thấy đơn hàng đích.", 404, "ORDER_NOT_FOUND");
      }
      if (existing.status === "PAID" || existing.status === "PAID_MANUAL") {
        throw new SuperBillingError("Đơn hàng đích đã thanh toán rồi.", 409, "ORDER_ALREADY_PAID");
      }
      orderRow = existing;
    } else {
      const targetKind = params.kind === "EVENT" ? "EVENT" : "SUBSCRIPTION";
      let targetValidUntil: string | null = null;
      let targetPlan: "STANDARD" | "PREMIUM" | null =
        targetKind === "SUBSCRIPTION"
          ? params.plan === "PREMIUM"
            ? "PREMIUM"
            : "STANDARD"
          : null;
      let targetCycle: "MONTHLY" | "YEARLY" | null =
        targetKind === "SUBSCRIPTION"
          ? params.cycle === "YEARLY"
            ? "YEARLY"
            : "MONTHLY"
          : null;

      if (targetKind === "EVENT") {
        if (!params.eventId) {
          throw new SuperBillingError("Cần chọn sự kiện để cấp gói lẻ.", 422, "EVENT_REQUIRED");
        }
        const [ev] = await tx
          .select()
          .from(schema.events)
          .where(and(eq(schema.events.id, params.eventId), eq(schema.events.tenantId, resolvedTenantId)))
          .limit(1);
        if (!ev) {
          throw new SuperBillingError("Không tìm thấy sự kiện của khách thuê.", 404, "EVENT_NOT_FOUND");
        }
        targetValidUntil = computeEventEndOfDayIso(ev.endsAt);
      }

      const displayCode = await allocateOrderDisplayCode(tx, currentNow);
      const uniquePayosCode = Number(
        `${Math.floor(currentNow.getTime() / 1000)}${Math.floor(Math.random() * 90 + 10)}`
      );

      const [createdOrder] = await tx
        .insert(schema.orders)
        .values({
          tenantId: resolvedTenantId,
          createdBy: params.actorUserId,
          kind: targetKind,
          eventId: targetKind === "EVENT" ? params.eventId! : null,
          tier: targetKind === "EVENT" ? "SINGLE" : null,
          validUntil: targetValidUntil,
          payosOrderCode: uniquePayosCode,
          orderDisplayCode: displayCode,
          plan: targetPlan,
          cycle: targetCycle,
          originalAmountVnd: unmatched.amountVnd,
          discountAmountVnd: 0,
          upgradeCreditVnd: 0,
          amountVnd: unmatched.amountVnd,
          paidAmount: 0,
          status: "PENDING",
          expiredAt: addHours(currentNow, 1).toISOString(),
          metadata: { createdFromUnmatchedId: unmatched.id },
          createdAt: currentIso,
          updatedAt: currentIso,
        })
        .returning();
      orderRow = createdOrder;
    }

    const activation = await activateOrderInTx(tx, {
      order: orderRow,
      incrementPaidAmountVnd: unmatched.amountVnd,
      bankRef: unmatched.bankRef,
      paymentKind: "MANUAL",
      paidAtIso: currentIso,
      currentNow,
      note: `Áp dụng từ khoản tiền chưa khớp (${cleanNote})`,
    });

    postEmailPayload = activation.emailPayload;
    postGa4Order = activation.ga4Order;

    const [updatedUnmatched] = await tx
      .update(schema.unmatchedPayments)
      .set({
        status: "RESOLVED_APPLIED",
        tenantId: resolvedTenantId,
        orderId: activation.order.id,
        resolvedBy: params.actorUserId,
        resolvedAt: currentIso,
        note: `${unmatched.note ? `${unmatched.note} | ` : ""}${cleanNote}`,
      })
      .where(eq(schema.unmatchedPayments.id, unmatched.id))
      .returning();

    return { unmatched: updatedUnmatched, order: activation.order };
  });

  if (postEmailPayload || postGa4Order) {
    await dispatchSystemEmailAndConversionAfterCommit({
      emailPayload: postEmailPayload,
      ga4Order: postGa4Order,
    });
  }

  await logAudit({
    tenantId: resolved.unmatched.tenantId || null,
    actorUserId: params.actorUserId,
    action:
      params.action === "APPLY_TO_NEW_ORDER"
        ? "super.billing.unmatched.apply_to_order"
        : "super.billing.unmatched.mark_refunded",
    entityType: "unmatched_payment",
    entityId: resolved.unmatched.id,
    detail: {
      action: params.action,
      amountVnd: resolved.unmatched.amountVnd,
      orderId: resolved.order?.id || null,
      note: cleanNote,
    },
    ip: params.ip,
  });

  return resolved;
}

/**
 * B2-18 (GET/POST) & B2-19 (GET/PATCH): Promo codes CRUD with post-redemption lock (§2.5, §7.5).
 */
export async function listPromoCodes() {
  const [promos, redemptions] = await Promise.all([
    db.select().from(schema.promoCodes).orderBy(desc(schema.promoCodes.createdAt)),
    safeDbQuery(db.select({ promoCodeId: schema.promoRedemptions.promoCodeId, discountAmountVnd: schema.promoRedemptions.discountAmountVnd }).from(schema.promoRedemptions), [] as Array<{ promoCodeId: string; discountAmountVnd: number }>),
  ]);

  const counts = new Map<string, { redeemedCount: number; totalDiscountVnd: number }>();
  for (const r of redemptions) {
    const prev = counts.get(r.promoCodeId) || { redeemedCount: 0, totalDiscountVnd: 0 };
    counts.set(r.promoCodeId, {
      redeemedCount: prev.redeemedCount + 1,
      totalDiscountVnd: prev.totalDiscountVnd + r.discountAmountVnd,
    });
  }

  return promos.map((p) => {
    const stats = counts.get(p.id) || { redeemedCount: 0, totalDiscountVnd: 0 };
    return {
      ...p,
      redeemedCount: stats.redeemedCount,
      totalDiscountVnd: stats.totalDiscountVnd,
      lockedCoreFields: stats.redeemedCount > 0,
    };
  });
}

export async function createPromoCode(params: {
  actorUserId: string;
  code: string;
  discountType: string;
  discountValue: number;
  appliesToPlan?: string;
  appliesToCycle?: string;
  validFrom?: string | null;
  validTo?: string | null;
  maxUses?: number | null;
  maxUsesPerTenant?: number;
  isActive?: boolean;
  note?: string | null;
  ip?: string | null;
}) {
  const normalizedCode = String(params.code || "").trim().toUpperCase();
  if (!/^[A-Z0-9]{4,20}$/.test(normalizedCode)) {
    throw new SuperBillingError(
      "Mã khuyến mãi phải gồm 4–20 ký tự chữ hoa hoặc số (A-Z, 0-9), không dấu/khoảng trắng.",
      422,
      "INVALID_PROMO_CODE"
    );
  }
  const discountType = params.discountType === "FIXED_VND" ? "FIXED_VND" : "PERCENT";
  const discountValue = Math.round(Number(params.discountValue || 0));
  if (discountType === "PERCENT" && (discountValue < 1 || discountValue > 100)) {
    throw new SuperBillingError("Phần trăm giảm phải từ 1 đến 100.", 422, "INVALID_DISCOUNT_VALUE");
  }
  if (discountType === "FIXED_VND" && discountValue < 1000) {
    throw new SuperBillingError("Số tiền giảm cố định tối thiểu 1.000đ.", 422, "INVALID_DISCOUNT_VALUE");
  }

  const appliesToPlan = ["STANDARD", "PREMIUM", "EVENT", "ALL"].includes(String(params.appliesToPlan || "ALL").toUpperCase())
    ? String(params.appliesToPlan || "ALL").toUpperCase()
    : "ALL";
  const appliesToCycle = ["MONTHLY", "YEARLY", "ALL"].includes(String(params.appliesToCycle || "ALL").toUpperCase())
    ? String(params.appliesToCycle || "ALL").toUpperCase()
    : "ALL";

  const [existing] = await db
    .select({ id: schema.promoCodes.id })
    .from(schema.promoCodes)
    .where(eq(schema.promoCodes.code, normalizedCode))
    .limit(1);
  if (existing) {
    throw new SuperBillingError("Mã khuyến mãi này đã tồn tại.", 409, "PROMO_CODE_EXISTS");
  }

  const currentIso = now().toISOString();
  const validFrom = params.validFrom ? parseBillingDate(params.validFrom)?.toISOString() || currentIso : currentIso;
  const validTo = params.validTo ? parseBillingDate(params.validTo)?.toISOString() || null : null;
  if (validTo && parseBillingDate(validTo)!.getTime() <= parseBillingDate(validFrom)!.getTime()) {
    throw new SuperBillingError("Ngày kết thúc phải sau ngày bắt đầu.", 422, "INVALID_VALID_DATES");
  }

  const maxUses = params.maxUses != null && params.maxUses !== ("" as any) ? Math.max(1, Math.round(Number(params.maxUses))) : null;
  const maxUsesPerTenant = Math.max(1, Math.round(Number(params.maxUsesPerTenant ?? 1)));

  const [created] = await db
    .insert(schema.promoCodes)
    .values({
      code: normalizedCode,
      discountType,
      discountValue,
      appliesToPlan,
      appliesToCycle,
      validFrom,
      validTo,
      maxUses,
      maxUsesPerTenant,
      isActive: params.isActive !== false,
      createdBy: params.actorUserId,
      note: params.note?.trim() || null,
      createdAt: currentIso,
      updatedAt: currentIso,
    })
    .returning();

  await logAudit({
    tenantId: null,
    actorUserId: params.actorUserId,
    action: "super.billing.promo.create",
    entityType: "promo_code",
    entityId: created.id,
    detail: { code: created.code, discountType: created.discountType, discountValue: created.discountValue },
    ip: params.ip,
  });

  return { ...created, redeemedCount: 0, lockedCoreFields: false };
}

export async function getPromoCodeDetail(promoId: string) {
  const [promo] = await db
    .select()
    .from(schema.promoCodes)
    .where(eq(schema.promoCodes.id, promoId))
    .limit(1);
  if (!promo) {
    throw new SuperBillingError("Không tìm thấy mã khuyến mãi.", 404, "PROMO_NOT_FOUND");
  }

  const redemptions = await db
    .select()
    .from(schema.promoRedemptions)
    .where(eq(schema.promoRedemptions.promoCodeId, promoId))
    .orderBy(desc(schema.promoRedemptions.redeemedAt))
    .limit(50);

  return {
    ...promo,
    redeemedCount: redemptions.length,
    lockedCoreFields: redemptions.length > 0,
    redemptions,
  };
}

export async function updatePromoCode(params: {
  promoId: string;
  actorUserId: string;
  body: Record<string, any>;
  ip?: string | null;
}) {
  const [promo] = await db
    .select()
    .from(schema.promoCodes)
    .where(eq(schema.promoCodes.id, params.promoId))
    .limit(1);
  if (!promo) {
    throw new SuperBillingError("Không tìm thấy mã khuyến mãi.", 404, "PROMO_NOT_FOUND");
  }

  const redemptions = await db
    .select({ id: schema.promoRedemptions.id })
    .from(schema.promoRedemptions)
    .where(eq(schema.promoRedemptions.promoCodeId, promo.id));
  const redeemedCount = redemptions.length;

  const { body } = params;
  // Lock rule (§2.5): once redeemed, core financial/identity fields cannot be altered
  if (redeemedCount > 0) {
    const coreChanges: string[] = [];
    if (body.code !== undefined && String(body.code).trim().toUpperCase() !== promo.code) {
      coreChanges.push("code");
    }
    if (body.discountType !== undefined && body.discountType !== promo.discountType) {
      coreChanges.push("discountType");
    }
    if (
      body.discountValue !== undefined &&
      Math.round(Number(body.discountValue)) !== promo.discountValue
    ) {
      coreChanges.push("discountValue");
    }
    if (
      body.appliesToPlan !== undefined &&
      String(body.appliesToPlan).toUpperCase() !== promo.appliesToPlan
    ) {
      coreChanges.push("appliesToPlan");
    }
    if (
      body.appliesToCycle !== undefined &&
      String(body.appliesToCycle).toUpperCase() !== promo.appliesToCycle
    ) {
      coreChanges.push("appliesToCycle");
    }
    if (coreChanges.length > 0) {
      throw new SuperBillingError(
        "Mã khuyến mãi đã có lượt sử dụng nên không thể sửa mã, loại giảm giá, mức giảm hoặc phạm vi áp dụng. Bạn chỉ có thể gia hạn ngày kết thúc, tăng số lượt hoặc bật/tắt.",
        422,
        "PROMO_LOCKED_AFTER_REDEMPTION",
        { lockedFields: coreChanges }
      );
    }
  }

  const nextUpdates: Record<string, unknown> = {
    updatedAt: now().toISOString(),
  };
  if (redeemedCount === 0) {
    if (body.code !== undefined) {
      const norm = String(body.code).trim().toUpperCase();
      if (!/^[A-Z0-9]{4,20}$/.test(norm)) {
        throw new SuperBillingError("Mã khuyến mãi không hợp lệ.", 422, "INVALID_PROMO_CODE");
      }
      nextUpdates.code = norm;
    }
    if (body.discountType !== undefined) {
      nextUpdates.discountType = body.discountType === "FIXED_VND" ? "FIXED_VND" : "PERCENT";
    }
    if (body.discountValue !== undefined) {
      const val = Math.round(Number(body.discountValue));
      const t = (nextUpdates.discountType || promo.discountType) as string;
      if ((t === "PERCENT" && (val < 1 || val > 100)) || (t === "FIXED_VND" && val < 1000)) {
        throw new SuperBillingError("Mức giảm giá không hợp lệ.", 422, "INVALID_DISCOUNT_VALUE");
      }
      nextUpdates.discountValue = val;
    }
    if (body.appliesToPlan !== undefined) {
      nextUpdates.appliesToPlan = String(body.appliesToPlan).toUpperCase();
    }
    if (body.appliesToCycle !== undefined) {
      nextUpdates.appliesToCycle = String(body.appliesToCycle).toUpperCase();
    }
    if (body.validFrom !== undefined && body.validFrom) {
      const d = parseBillingDate(body.validFrom);
      if (d) nextUpdates.validFrom = d.toISOString();
    }
  }

  if (body.validTo !== undefined) {
    nextUpdates.validTo = body.validTo ? parseBillingDate(body.validTo)?.toISOString() || null : null;
  }
  if (body.maxUses !== undefined) {
    if (body.maxUses === null || body.maxUses === "") {
      nextUpdates.maxUses = null;
    } else {
      const nextMax = Math.round(Number(body.maxUses));
      if (nextMax < Math.max(1, redeemedCount)) {
        throw new SuperBillingError(
          `Số lượt tối đa không được nhỏ hơn số lượt đã dùng (${redeemedCount}).`,
          422,
          "INVALID_MAX_USES"
        );
      }
      nextUpdates.maxUses = nextMax;
    }
  }
  if (body.maxUsesPerTenant !== undefined) {
    nextUpdates.maxUsesPerTenant = Math.max(1, Math.round(Number(body.maxUsesPerTenant)));
  }
  if (body.isActive !== undefined) {
    nextUpdates.isActive = Boolean(body.isActive);
  }
  if (body.note !== undefined) {
    nextUpdates.note = body.note ? String(body.note).trim() : null;
  }

  const [updated] = await db
    .update(schema.promoCodes)
    .set(nextUpdates)
    .where(eq(schema.promoCodes.id, promo.id))
    .returning();

  await logAudit({
    tenantId: null,
    actorUserId: params.actorUserId,
    action: "super.billing.promo.update",
    entityType: "promo_code",
    entityId: promo.id,
    detail: { code: updated.code, redeemedCount, fields: Object.keys(nextUpdates) },
    ip: params.ip,
  });

  return { ...updated, redeemedCount, lockedCoreFields: redeemedCount > 0 };
}

/**
 * Super Admin Nhóm 11: Get & Update dynamic billing catalog, limits, refund threshold,
 * disposable domains, receipt seller info & unified powered-by branding (§7.2, §7.6, §5.6).
 */
export async function getSuperBillingSettings() {
  const [planPrices, eventTiers, sys] = await Promise.all([
    db.select().from(schema.planPrices),
    db.select().from(schema.eventTierPrices).where(eq(schema.eventTierPrices.tier, "SINGLE")).limit(1),
    getSystemSettings(),
  ]);

  const rawOps = (sys.operational || {}) as unknown as Record<string, any>;
  const refundApprovalThreshold = Number(
    rawOps?.refundApprovalThreshold ?? rawOps?.refundApprovalThresholdVnd ?? 0
  );

  return {
    planPrices,
    eventTier: eventTiers[0] || null,
    trialDays: Number(sys.operational.trialDays) || 14,
    tierLimits: rawOps?.tierLimits || null,
    refundApprovalThreshold,
    poweredByText: sys.systemBranding?.poweredByText || "Check-in bởi hệ thống",
    sellerInfo: rawOps?.sellerInfo || {},
    disposableEmailDomains: Array.isArray(rawOps?.disposableEmailDomains)
      ? rawOps.disposableEmailDomains
      : [],
    defaultDisposableDomainsCount: DEFAULT_DISPOSABLE_EMAIL_DOMAINS.length,
  };
}

export async function updateSuperBillingSettings(params: {
  actorUserId: string;
  body: Record<string, any>;
  ip?: string | null;
}) {
  const { body } = params;
  const currentIso = now().toISOString();

  // 1. Update plan_prices if sent
  if (Array.isArray(body.planPrices)) {
    for (const item of body.planPrices) {
      const plan = String(item.plan || "").toUpperCase();
      const cycle = String(item.cycle || "").toUpperCase();
      const priceVnd = Math.round(Number(item.priceVnd ?? -1));
      if (!["STANDARD", "PREMIUM"].includes(plan) || !["MONTHLY", "YEARLY"].includes(cycle)) {
        continue;
      }
      if (!Number.isFinite(priceVnd) || priceVnd < 0) {
        throw new SuperBillingError("Giá gói không hợp lệ.", 422, "INVALID_PLAN_PRICE");
      }
      await db
        .update(schema.planPrices)
        .set({
          priceVnd,
          isActive: item.isActive !== undefined ? Boolean(item.isActive) : true,
          updatedAt: currentIso,
        })
        .where(and(eq(schema.planPrices.plan, plan as any), eq(schema.planPrices.cycle, cycle)));
    }
  }

  // 2. Update single event tier price if sent
  if (body.eventTier && typeof body.eventTier === "object") {
    const et = body.eventTier;
    const priceVnd = Math.round(Number(et.priceVnd ?? 0));
    const guestCap = Math.round(Number(et.guestCap ?? 0));
    if (priceVnd < 1000 || guestCap < 1) {
      throw new SuperBillingError("Giá hoặc số khách gói lẻ sự kiện không hợp lệ.", 422, "INVALID_EVENT_TIER");
    }
    await db
      .update(schema.eventTierPrices)
      .set({
        displayName:
          typeof et.displayName === "string" && et.displayName.trim()
            ? et.displayName.trim()
            : "Lẻ 1 sự kiện",
        priceVnd,
        guestCap,
        isActive: et.isActive !== undefined ? Boolean(et.isActive) : true,
        updatedAt: currentIso,
      })
      .where(eq(schema.eventTierPrices.tier, "SINGLE"));
  }

  // 3. Update platform_settings operational & branding keys cleanly
  const opUpdates: Record<string, unknown> = {};
  if (body.trialDays !== undefined) {
    const td = Math.round(Number(body.trialDays));
    if (!Number.isFinite(td) || td < 1 || td > 90) {
      throw new SuperBillingError("Số ngày dùng thử phải từ 1 đến 90 ngày.", 422, "INVALID_TRIAL_DAYS");
    }
    opUpdates.trialDays = td;
  }
  if (body.refundApprovalThreshold !== undefined) {
    const thr = Math.round(Number(body.refundApprovalThreshold));
    if (!Number.isFinite(thr) || thr < 0) {
      throw new SuperBillingError("Ngưỡng duyệt hoàn tiền không hợp lệ.", 422, "INVALID_THRESHOLD");
    }
    opUpdates.refundApprovalThreshold = thr;
  }
  if (body.tierLimits && typeof body.tierLimits === "object") {
    const normalizedTierLimits: Partial<Record<TierLimitKey, Partial<PlanLimits>>> = {};
    for (const key of ["TRIAL", "FREE", "STANDARD", "PREMIUM"] as const) {
      const row = body.tierLimits[key];
      if (!row || typeof row !== "object") continue;
      normalizedTierLimits[key] = {
        ...(row.maxOpenEvents !== undefined ? { maxOpenEvents: Math.max(1, Math.round(Number(row.maxOpenEvents))) } : {}),
        ...(row.maxRegistrationsPerEvent !== undefined
          ? { maxRegistrationsPerEvent: Math.max(1, Math.round(Number(row.maxRegistrationsPerEvent))) }
          : {}),
        ...(row.maxUsers !== undefined ? { maxUsers: Math.max(1, Math.round(Number(row.maxUsers))) } : {}),
        ...(row.maxCustomDomainsPerEvent !== undefined
          ? { maxCustomDomainsPerEvent: Math.max(0, Math.round(Number(row.maxCustomDomainsPerEvent))) }
          : {}),
      };
    }
    opUpdates.tierLimits = normalizedTierLimits;
  }
  if (body.sellerInfo && typeof body.sellerInfo === "object") {
    opUpdates.sellerInfo = {
      legalName: typeof body.sellerInfo.legalName === "string" ? body.sellerInfo.legalName.trim() : "",
      taxCode: typeof body.sellerInfo.taxCode === "string" ? body.sellerInfo.taxCode.trim() : "",
      address: typeof body.sellerInfo.address === "string" ? body.sellerInfo.address.trim() : "",
      contactEmail:
        typeof body.sellerInfo.contactEmail === "string" ? body.sellerInfo.contactEmail.trim() : "",
      contactPhone:
        typeof body.sellerInfo.contactPhone === "string" ? body.sellerInfo.contactPhone.trim() : "",
      disclaimer:
        typeof body.sellerInfo.disclaimer === "string" ? body.sellerInfo.disclaimer.trim() : "",
    };
  }
  if (Array.isArray(body.disposableEmailDomains)) {
    opUpdates.disposableEmailDomains = Array.from(
      new Set(
        body.disposableEmailDomains
          .map((d: unknown) => String(d || "").trim().toLowerCase())
          .filter((d: string) => d.length >= 3 && d.includes("."))
      )
    );
  }

  const brandUpdates: Record<string, unknown> = {};
  if (body.poweredByText !== undefined) {
    const cleanText = String(body.poweredByText || "").trim();
    if (!cleanText || cleanText.length > 80) {
      throw new SuperBillingError(
        "Dòng 'Check-in bởi …' phải từ 1 đến 80 ký tự.",
        422,
        "INVALID_POWERED_BY_TEXT"
      );
    }
    brandUpdates.poweredByText = cleanText;
  }

  if (Object.keys(opUpdates).length > 0 || Object.keys(brandUpdates).length > 0) {
    await updateSystemSettings(
      params.actorUserId,
      {
        ...(Object.keys(opUpdates).length > 0 ? { operational: opUpdates as any } : {}),
        ...(Object.keys(brandUpdates).length > 0 ? { systemBranding: brandUpdates as any } : {}),
      },
      params.ip
    );
  }

  await logAudit({
    tenantId: null,
    actorUserId: params.actorUserId,
    action: "super.billing.settings.update",
    entityType: "platform_settings",
    entityId: "default",
    detail: { updatedSections: Object.keys(body) },
    ip: params.ip,
  });

  return await getSuperBillingSettings();
}

/**
 * Super Admin Nhóm 11: Feature grants (backward compatibility + manual exception grants/revokes §3.5).
 */
export async function listFeatureGrants(tenantId?: string | null) {
  const [grants, tenants] = await Promise.all([
    db
      .select()
      .from(schema.tenantFeatureGrants)
      .where(tenantId ? eq(schema.tenantFeatureGrants.tenantId, tenantId) : undefined)
      .orderBy(desc(schema.tenantFeatureGrants.grantedAt))
      .limit(200),
    db.select({ id: schema.tenants.id, name: schema.tenants.name, slug: schema.tenants.slug, plan: schema.tenants.plan }).from(schema.tenants),
  ]);
  const tenantMap = new Map(tenants.map((t) => [t.id, t]));
  return grants.map((g) => ({
    ...g,
    tenantName: tenantMap.get(g.tenantId)?.name || "Tổ chức",
    tenantSlug: tenantMap.get(g.tenantId)?.slug || "",
    tenantPlanDisplay: planDisplayName(tenantMap.get(g.tenantId)?.plan || "STANDARD"),
  }));
}

export async function createFeatureGrant(params: {
  actorUserId: string;
  tenantId: string;
  feature: string;
  reason: string;
  ip?: string | null;
}) {
  const feature = String(params.feature || "").toUpperCase();
  if (feature !== "WEBHOOK" && feature !== "EMBED" && feature !== "CUSTOM_EMAIL") {
    throw new SuperBillingError(
      "Chỉ hỗ trợ cấp tính năng WEBHOOK, EMBED hoặc CUSTOM_EMAIL.",
      422,
      "INVALID_FEATURE"
    );
  }
  const cleanReason = params.reason?.trim() || "";
  if (cleanReason.length < 3) {
    throw new SuperBillingError("Vui lòng nhập lý do cấp tính năng.", 422, "REASON_REQUIRED");
  }

  const [existing] = await db
    .select()
    .from(schema.tenantFeatureGrants)
    .where(
      and(
        eq(schema.tenantFeatureGrants.tenantId, params.tenantId),
        eq(schema.tenantFeatureGrants.feature, feature),
        isNull(schema.tenantFeatureGrants.revokedAt)
      )
    )
    .limit(1);

  if (existing) {
    return existing;
  }

  const [created] = await db
    .insert(schema.tenantFeatureGrants)
    .values({
      tenantId: params.tenantId,
      feature,
      grantedAt: now().toISOString(),
      grantedBy: params.actorUserId,
      reason: cleanReason,
    })
    .returning();

  await logAudit({
    tenantId: params.tenantId,
    actorUserId: params.actorUserId,
    action: "super.billing.grant.create",
    entityType: "tenant_feature_grant",
    entityId: created.id,
    detail: { feature, reason: cleanReason },
    ip: params.ip,
  });

  return created;
}

export async function revokeFeatureGrant(params: {
  actorUserId: string;
  grantId: string;
  revokeReason: string;
  ip?: string | null;
}) {
  const cleanReason = params.revokeReason?.trim() || "";
  if (cleanReason.length < 3) {
    throw new SuperBillingError("Vui lòng nhập lý do thu hồi tính năng.", 422, "REASON_REQUIRED");
  }

  const [grant] = await db
    .select()
    .from(schema.tenantFeatureGrants)
    .where(eq(schema.tenantFeatureGrants.id, params.grantId))
    .limit(1);
  if (!grant) {
    throw new SuperBillingError("Không tìm thấy quyền tính năng.", 404, "GRANT_NOT_FOUND");
  }
  if (grant.revokedAt) {
    return grant;
  }

  const currentIso = now().toISOString();
  const [updated] = await db
    .update(schema.tenantFeatureGrants)
    .set({
      revokedAt: currentIso,
      revokedBy: params.actorUserId,
      revokeReason: cleanReason,
    })
    .where(eq(schema.tenantFeatureGrants.id, grant.id))
    .returning();

  // Notify tenant admin via system email (§3.5)
  const [tenant] = await db
    .select({ name: schema.tenants.name, contactEmail: schema.tenants.contactEmail })
    .from(schema.tenants)
    .where(eq(schema.tenants.id, grant.tenantId))
    .limit(1);
  if (tenant?.contactEmail) {
    await sendSystemBillingNotification({
      template: "FEATURE_GRANT_REVOKED",
      tenantId: grant.tenantId,
      tenantName: tenant.name,
      toEmail: tenant.contactEmail,
      featureLabel:
        grant.feature === "WEBHOOK"
          ? "Đẩy dữ liệu qua Webhook"
          : grant.feature === "CUSTOM_EMAIL"
            ? "Email riêng của tổ chức"
            : "Nhúng form vào website khác",
      revokeReason: cleanReason,
      entityType: "tenant_feature_grant",
      entityId: grant.id,
      idempotencyKey: `FEATURE_GRANT_REVOKED:${grant.id}`,
    }).catch(() => {});
  }

  await logAudit({
    tenantId: grant.tenantId,
    actorUserId: params.actorUserId,
    action: "super.billing.grant.revoke",
    entityType: "tenant_feature_grant",
    entityId: grant.id,
    detail: { feature: grant.feature, revokeReason: cleanReason },
    ip: params.ip,
  });

  return updated;
}

/**
 * Super Admin Nhóm 11: List trial signups (redacted of tokenHash), anti-abuse risk scoring & UTM funnel (§12, §5.5).
 */
export async function getSuperBillingAlertCounts(): Promise<{
  unmatchedCount: number;
  staleOrdersCount: number;
  pendingRefundsCount: number;
  expiringPromosCount: number;
}> {
  try {
    const currentNow = now();
    const staleCutoffIso = addHours(currentNow, -24).toISOString();
    const soonCutoffMs = addDays(currentNow, 3).getTime();

    const [unmatchedRows, orderRows, refundRows, promoRows] = await Promise.all([
      safeDbQuery(db.select({ status: schema.unmatchedPayments.status }).from(schema.unmatchedPayments), [] as Array<{ status: string }>),
      safeDbQuery(db.select({ status: schema.orders.status, createdAt: schema.orders.createdAt }).from(schema.orders), [] as Array<{ status: string; createdAt: string }>),
      safeDbQuery(db.select({ status: schema.refunds.status }).from(schema.refunds), [] as Array<{ status: string }>),
      safeDbQuery(db.select({ isActive: schema.promoCodes.isActive, validTo: schema.promoCodes.validTo }).from(schema.promoCodes), [] as Array<{ isActive: boolean; validTo: string | null }>),
    ]);

    const unmatchedCount = unmatchedRows.filter((u) => u.status === "UNRESOLVED").length;
    const staleOrdersCount = orderRows.filter(
      (o) => (o.status === "PENDING" || o.status === "PARTIALLY_PAID") && o.createdAt <= staleCutoffIso
    ).length;
    const pendingRefundsCount = refundRows.filter(
      (r) => r.status === "REQUESTED" || r.status === "APPROVED"
    ).length;
    const expiringPromosCount = promoRows.filter((p) => {
      if (!p.isActive || !p.validTo) return false;
      const vt = parseBillingDate(p.validTo);
      return Boolean(vt && vt.getTime() > currentNow.getTime() && vt.getTime() <= soonCutoffMs);
    }).length;

    return {
      unmatchedCount,
      staleOrdersCount,
      pendingRefundsCount,
      expiringPromosCount,
    };
  } catch {
    return {
      unmatchedCount: 0,
      staleOrdersCount: 0,
      pendingRefundsCount: 0,
      expiringPromosCount: 0,
    };
  }
}

export async function listSuperTrialSignups() {
  const [signups, orders, tenants] = await Promise.all([
    db.select().from(schema.trialSignups).orderBy(desc(schema.trialSignups.createdAt)).limit(200),
    safeDbQuery(
      db
        .select({
          tenantId: schema.orders.tenantId,
          status: schema.orders.status,
          amountVnd: schema.orders.amountVnd,
          utmSource: schema.orders.utmSource,
        })
        .from(schema.orders),
      [] as Array<{ tenantId: string; status: string; amountVnd: number; utmSource: string | null }>
    ),
    safeDbQuery(
      db.select({ id: schema.tenants.id, name: schema.tenants.name, slug: schema.tenants.slug }).from(schema.tenants),
      [] as Array<{ id: string; name: string; slug: string }>
    ),
  ]);

  const paidTenantSet = new Set(
    orders.filter((o) => o.status === "PAID" || o.status === "PAID_MANUAL").map((o) => o.tenantId)
  );
  const tenantMap = new Map(tenants.map((t) => [t.id, t]));

  const items = await Promise.all(
    signups.map(async (s) => {
      const risk = await assessTrialSignupRisk({
        email: s.email,
        normalizedEmail: normalizeCanonicalTrialEmail(s.normalizedEmail || s.email),
        normalizedPhone: s.normalizedPhone,
        ipHash: s.ipHash || "",
      }).catch(() => ({
        score: 0,
        level: "LOW" as const,
        flags: [] as string[],
        ipCount24h: 0,
        needsIpReview: false,
        matchedAbuseRecord: false,
        isDisposableEmail: false,
      }));

      const t = s.tenantId ? tenantMap.get(s.tenantId) : null;
      return {
        id: s.id,
        email: s.email,
        companyName: s.companyName,
        contactName: s.contactName,
        phone: s.phone,
        status: s.status,
        tenantId: s.tenantId,
        tenantName: t?.name || null,
        tenantSlug: t?.slug || null,
        convertedToPaid: Boolean(s.tenantId && paidTenantSet.has(s.tenantId)),
        utmSource: s.utmSource || "(direct)",
        utmMedium: s.utmMedium,
        utmCampaign: s.utmCampaign,
        ipHashPrefix: s.ipHash ? s.ipHash.slice(0, 12) : null,
        riskScore: risk.score,
        riskLevel: risk.level,
        riskFlags: risk.flags,
        ipCount24h: risk.ipCount24h,
        needsIpReview: risk.needsIpReview,
        verifiedAt: s.verifiedAt,
        createdAt: s.createdAt,
      };
    })
  );

  // Aggregate UTM funnel conversion stats
  const funnelMap = new Map<
    string,
    { utmSource: string; signups: number; verified: number; paidTenants: number }
  >();
  for (const item of items) {
    const key = item.utmSource || "(direct)";
    const cur = funnelMap.get(key) || { utmSource: key, signups: 0, verified: 0, paidTenants: 0 };
    cur.signups += 1;
    if (item.status === "VERIFIED") cur.verified += 1;
    if (item.convertedToPaid) cur.paidTenants += 1;
    funnelMap.set(key, cur);
  }

  return {
    signups: items,
    utmFunnel: Array.from(funnelMap.values()).sort((a, b) => b.signups - a.signups),
  };
}
