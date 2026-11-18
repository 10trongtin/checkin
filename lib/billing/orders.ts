import { and, desc, eq, gt, inArray, isNull } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { addDays, addSeconds, now, nowIso, parseBillingDate } from "./clock";
import { isBillingEnabled } from "./config";
import { getBillingStatus, planDisplayName } from "./plan-catalog";
import {
  buildPayosDescription,
  createPayosPaymentLink,
  generatePayosOrderCode,
  getPaymentLinkInformation,
  PAYOS_MIN_AMOUNT_VND,
  PayosError,
  verifyPayosWebhookSignature,
} from "./payos";
import { validatePromoCodeOrThrow, PromoValidationError } from "./promo";
import { enqueueSystemBillingEmail, processSystemBillingJob } from "./system-email";
import { trackServerEvent } from "./tracking";
import { logAudit } from "@/lib/audit/log";

export const ORDER_EXPIRY_MINUTES = 15;
export const MONTHLY_CYCLE_DAYS = 30;
export const YEARLY_CYCLE_DAYS = 365;

export class BillingOrderError extends Error {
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

export interface CreateBillingOrderInput {
  tenantId: string;
  actorUserId: string;
  kind?: "SUBSCRIPTION" | "EVENT";
  plan?: string | null;
  cycle?: string | null;
  eventId?: string | null;
  promoCode?: string | null;
  utmSource?: string | null;
  utmMedium?: string | null;
  utmCampaign?: string | null;
  originBaseUrl: string;
}

export interface OrderSummaryResponse {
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

export function sanitizeUtmValue(raw?: string | null): string | null {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  return trimmed ? trimmed.slice(0, 100) : null;
}

export function getVietnamCalendarParts(date: Date): {
  year: string;
  month: string;
  day: string;
  isoDate: string;
  compactDate: string;
} {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);

  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== "literal") map[p.type] = p.value;
  }
  const year = map.year || "2026";
  const month = map.month || "01";
  const day = map.day || "01";
  return {
    year,
    month,
    day,
    isoDate: `${year}-${month}-${day}`,
    compactDate: `${year}${month}${day}`,
  };
}

/**
 * Returns 23:59:59+07:00 UTC ISO string for an event date (§2.6 EVENT order validity).
 */
export function computeEventEndOfDayIso(eventDateIso: string): string {
  const parsed = parseBillingDate(eventDateIso) || now();
  const { isoDate } = getVietnamCalendarParts(parsed);
  const eod = parseBillingDate(`${isoDate}T23:59:59+07:00`);
  return (eod || parsed).toISOString();
}

export function formatCycleLabel(cycle: string | null | undefined): string | null {
  if (cycle === "MONTHLY") return "1 tháng (30 ngày)";
  if (cycle === "YEARLY") return "1 năm (365 ngày)";
  return null;
}

function getConfiguredBankName(): string | null {
  const v = process.env.PAYMENT_BANK_NAME?.trim();
  return v ? v : null;
}

function serializeOrderSummary(params: {
  order: typeof schema.orders.$inferSelect;
  eventName?: string | null;
  reused?: boolean;
  currentNow?: Date;
}): OrderSummaryResponse {
  const { order } = params;
  const current = params.currentNow || now();
  const expiredAtDate = parseBillingDate(order.expiredAt);
  const isUnexpiredPending =
    (order.status === "PENDING" || order.status === "PARTIALLY_PAID") &&
    Boolean(expiredAtDate && expiredAtDate.getTime() > current.getTime());
  const isPaid = order.status === "PAID" || order.status === "PAID_MANUAL";

  return {
    id: order.id,
    orderDisplayCode: order.orderDisplayCode,
    kind: (order.kind === "EVENT" ? "EVENT" : "SUBSCRIPTION") as "SUBSCRIPTION" | "EVENT",
    planDisplayName:
      order.kind === "EVENT" ? planDisplayName("SINGLE") : planDisplayName(order.plan),
    cycle:
      order.cycle === "MONTHLY" || order.cycle === "YEARLY" ? order.cycle : null,
    cycleLabel: formatCycleLabel(order.cycle),
    originalAmountVnd: order.originalAmountVnd,
    upgradeCreditVnd: order.upgradeCreditVnd,
    discountAmountVnd: order.discountAmountVnd,
    amountVnd: order.amountVnd,
    paidAmount: order.paidAmount,
    remainingAmountVnd: Math.max(0, order.amountVnd - order.paidAmount),
    status: order.status,
    expiredAt: order.expiredAt,
    paidAt: order.paidAt || null,
    checkoutUrl: isUnexpiredPending ? order.payosCheckoutUrl || null : null,
    qrCode: isUnexpiredPending ? order.payosQrCode || null : null,
    receiptUrl: isPaid ? `/api/billing/receipts/${order.id}` : null,
    eventId: order.eventId || null,
    eventName: params.eventName || null,
    validUntil: order.validUntil || null,
    bankName: getConfiguredBankName(),
    ...(params.reused ? { reused: true } : {}),
    createdAt: order.createdAt,
  };
}

/**
 * Allocates sequential `PICITY-YYYYMMDD-NNNN` display code using locked `order_counters` row (§6.1, P2-53).
 */
export async function allocateOrderDisplayCode(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  currentNow: Date
): Promise<string> {
  const { isoDate, compactDate } = getVietnamCalendarParts(currentNow);
  const currentIso = currentNow.toISOString();

  await tx
    .insert(schema.orderCounters)
    .values({
      date: isoDate,
      nextSeq: 1,
      updatedAt: currentIso,
    })
    .onConflictDoNothing({ target: schema.orderCounters.date });

  const [counter] = await tx
    .select()
    .from(schema.orderCounters)
    .where(eq(schema.orderCounters.date, isoDate))
    .for("update")
    .limit(1);

  const seq = counter ? counter.nextSeq : 1;

  await tx
    .update(schema.orderCounters)
    .set({
      nextSeq: seq + 1,
      updatedAt: currentIso,
    })
    .where(eq(schema.orderCounters.date, isoDate));

  const padded = String(seq).padStart(4, "0");
  return `PICITY-${compactDate}-${padded}`;
}

/**
 * Transitions an expired PARTIALLY_PAID order to EXPIRED and logs held funds into `unmatched_payments` (§6.3, P2-31).
 */
export async function expireOrderAndHoldPartialFundsInTx(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  order: typeof schema.orders.$inferSelect,
  currentIso: string
): Promise<{ heldFundsEmailPayload: Parameters<typeof enqueueSystemBillingEmail>[0] | null }> {
  await tx
    .update(schema.orders)
    .set({
      status: "EXPIRED",
      updatedAt: currentIso,
    })
    .where(eq(schema.orders.id, order.id));

  order.status = "EXPIRED";

  if (order.paidAmount > 0) {
    const [existingUnmatched] = await tx
      .select({ id: schema.unmatchedPayments.id })
      .from(schema.unmatchedPayments)
      .where(
        and(
          eq(schema.unmatchedPayments.orderId, order.id),
          eq(schema.unmatchedPayments.status, "UNRESOLVED")
        )
      )
      .limit(1);

    const [lastPartial] = await tx
      .select({ bankRef: schema.payments.bankRef })
      .from(schema.payments)
      .where(eq(schema.payments.orderId, order.id))
      .orderBy(desc(schema.payments.paidAt))
      .limit(1);

    if (!existingUnmatched) {
      await tx.insert(schema.unmatchedPayments).values({
        amountVnd: order.paidAmount,
        bankRef: lastPartial?.bankRef || null,
        receivedAt: currentIso,
        status: "UNRESOLVED",
        tenantId: order.tenantId,
        orderId: order.id,
        note: `Đơn ${order.orderDisplayCode} thanh toán một phần đã hết hạn (giữ tiền tạm).`,
        createdAt: currentIso,
      });
    }

    const toEmail = await resolveOrderRecipientEmailInTx(tx, order.tenantId, order.createdBy);
    if (toEmail) {
      return {
        heldFundsEmailPayload: {
          scope: "SYSTEM",
          template: "HELD_FUNDS_NOTICE",
          tenantId: order.tenantId,
          orderId: order.id,
          toEmail,
          paidAmountVnd: order.paidAmount,
          bankRef: lastPartial?.bankRef || null,
          idempotencyKey: `HELD_FUNDS_NOTICE:${order.id}`,
        },
      };
    }
  }

  return { heldFundsEmailPayload: null };
}

export async function resolveOrderRecipientEmailInTx(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  tenantId: string,
  preferredUserId?: string | null
): Promise<string | null> {
  const [tenant] = await tx
    .select({ contactEmail: schema.tenants.contactEmail })
    .from(schema.tenants)
    .where(eq(schema.tenants.id, tenantId))
    .limit(1);

  if (tenant?.contactEmail?.trim()) {
    return tenant.contactEmail.trim();
  }

  if (preferredUserId) {
    const [creator] = await tx
      .select({ email: schema.users.email })
      .from(schema.users)
      .where(eq(schema.users.id, preferredUserId))
      .limit(1);
    if (creator?.email?.trim()) return creator.email.trim();
  }

  const [adminUser] = await tx
    .select({ email: schema.users.email })
    .from(schema.users)
    .where(and(eq(schema.users.tenantId, tenantId), eq(schema.users.role, "ADMIN")))
    .limit(1);

  return adminUser?.email?.trim() || null;
}

export async function dispatchSystemEmailAndConversionAfterCommit(params: {
  emailPayload?: Parameters<typeof enqueueSystemBillingEmail>[0] | null;
  ga4Order?: {
    orderId: string;
    tenantId: string;
    orderDisplayCode: string;
    kind: string;
    plan: string | null;
    amountVnd: number;
    utmSource: string | null;
    utmMedium: string | null;
    utmCampaign: string | null;
    conversionSent: boolean;
  } | null;
}): Promise<void> {
  if (params.emailPayload) {
    try {
      const enq = await enqueueSystemBillingEmail(params.emailPayload);
      // Deliver synchronously as best-effort so buyer gets immediate receipt even on daily cron plans;
      // failures never roll back order activation and remain queued in `jobs` / logged in `system_email_logs`.
      const sysRes = await processSystemBillingJob(
        params.emailPayload as unknown as Record<string, any>
      );
      if (enq.jobId) {
        await db
          .update(schema.jobs)
          .set({
            status: sysRes.status === "SUCCEEDED" ? "SUCCEEDED" : "QUEUED",
            attempts: 1,
            lastError: sysRes.status === "FAILED" ? sysRes.error || "Send failed" : null,
            updatedAt: nowIso(),
          })
          .where(eq(schema.jobs.id, enq.jobId));
      }
    } catch {
      // Never propagate email errors to payment activation or checkout response
    }
  }

  if (params.ga4Order && !params.ga4Order.conversionSent) {
    try {
      const g = params.ga4Order;
      const ga4Params: Record<string, string | number | null> = {
        currency: "VND",
        value: g.amountVnd,
        order_display_code: g.orderDisplayCode,
        kind: g.kind,
        plan_name: g.kind === "EVENT" ? planDisplayName("SINGLE") : planDisplayName(g.plan),
        utm_source: g.utmSource,
        utm_medium: g.utmMedium,
        utm_campaign: g.utmCampaign,
      };
      const tracked = await trackServerEvent({
        name: "payment_success",
        clientId: g.tenantId,
        params: ga4Params,
      });
      if (tracked.sent) {
        await db
          .update(schema.orders)
          .set({ conversionSent: true, updatedAt: nowIso() })
          .where(and(eq(schema.orders.id, g.orderId), eq(schema.orders.conversionSent, false)));
      } else if (
        process.env.NEXT_PUBLIC_GA4_MEASUREMENT_ID?.trim() &&
        process.env.GA4_API_SECRET?.trim()
      ) {
        await enqueueSystemBillingEmail({
          scope: "SYSTEM",
          jobKind: "GA4_CONVERSION",
          tenantId: g.tenantId,
          orderId: g.orderId,
          toEmail: "",
          idempotencyKey: `GA4_CONVERSION:${g.orderId}`,
          ga4Params,
        });
      }
    } catch {
      // Non-blocking analytics
    }
  }
}

export interface ActivateOrderTxInput {
  order: typeof schema.orders.$inferSelect;
  incrementPaidAmountVnd: number;
  bankRef: string | null;
  paymentKind: "FULL" | "MANUAL" | "PROMO_FREE";
  paidAtIso: string;
  currentNow: Date;
  note?: string | null;
}

export interface ActivateOrderTxResult {
  activated: boolean;
  alreadyPaid: boolean;
  order: typeof schema.orders.$inferSelect;
  overpaidAmountVnd: number;
  emailPayload: Parameters<typeof enqueueSystemBillingEmail>[0] | null;
  ga4Order: {
    orderId: string;
    tenantId: string;
    orderDisplayCode: string;
    kind: string;
    plan: string | null;
    amountVnd: number;
    utmSource: string | null;
    utmMedium: string | null;
    utmCampaign: string | null;
    conversionSent: boolean;
  } | null;
}

/**
 * Atomically activates a locked `orders` row within an open DB transaction (§6.4).
 * - Requires caller to hold `SELECT ... FOR UPDATE` on `orders`.
 * - NEVER re-checks promo usage limits (`maxUses`, `maxUsesPerTenant`, §2.5, P2-52).
 * - For `EVENT` orders (§2.6, P2-34): NEVER modifies `tenants.plan`, `planExpiresAt`, or `subscriptions`.
 * - For `SUBSCRIPTION` orders (§6.4, P2-44): computes 30d/365d expiry preserving remaining days only on active same-plan renewal.
 * - For overpaid transfers (P2-51): inserts both `FULL` + `OVERPAID` payments (sharing `bankRef`) and 1 `unmatched_payments` row.
 */
export async function activateOrderInTx(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  input: ActivateOrderTxInput
): Promise<ActivateOrderTxResult> {
  const { order, currentNow, paidAtIso, bankRef, paymentKind } = input;
  const currentIso = currentNow.toISOString();

  if (order.status === "PAID" || order.status === "PAID_MANUAL") {
    return {
      activated: false,
      alreadyPaid: true,
      order,
      overpaidAmountVnd: 0,
      emailPayload: null,
      ga4Order: null,
    };
  }

  const [tenant] = await tx
    .select()
    .from(schema.tenants)
    .where(eq(schema.tenants.id, order.tenantId))
    .for("update")
    .limit(1);

  if (!tenant) {
    throw new BillingOrderError("Không tìm thấy tổ chức của đơn hàng.", 404, "TENANT_NOT_FOUND");
  }

  const priorPaid = order.paidAmount || 0;
  const added = Math.max(0, Math.round(input.incrementPaidAmountVnd));
  const totalPaid = priorPaid + added;

  let overpaidAmountVnd = 0;
  if (paymentKind === "PROMO_FREE") {
    await tx.insert(schema.payments).values({
      orderId: order.id,
      amountVnd: 0,
      bankRef: null,
      paidAt: paidAtIso,
      kind: "PROMO_FREE",
      note: input.note || "Đơn miễn phí 100% qua mã khuyến mãi",
      createdAt: currentIso,
    });
  } else {
    const neededToFinish = Math.max(0, order.amountVnd - priorPaid);
    const completionAmount = Math.min(added, neededToFinish);
    overpaidAmountVnd = Math.max(0, totalPaid - order.amountVnd);

    await tx.insert(schema.payments).values({
      orderId: order.id,
      amountVnd: completionAmount,
      bankRef,
      paidAt: paidAtIso,
      kind: paymentKind,
      note: input.note || null,
      createdAt: currentIso,
    });

    if (overpaidAmountVnd > 0) {
      await tx.insert(schema.payments).values({
        orderId: order.id,
        amountVnd: overpaidAmountVnd,
        bankRef,
        paidAt: paidAtIso,
        kind: "OVERPAID",
        note: `Thanh toán thừa cho đơn ${order.orderDisplayCode}`,
        createdAt: currentIso,
      });

      await tx.insert(schema.unmatchedPayments).values({
        amountVnd: overpaidAmountVnd,
        bankRef,
        receivedAt: paidAtIso,
        status: "UNRESOLVED",
        tenantId: order.tenantId,
        orderId: order.id,
        note: `Khoản chuyển thừa từ đơn ${order.orderDisplayCode}`,
        createdAt: currentIso,
      });
    }
  }

  const finalStatus = paymentKind === "MANUAL" ? "PAID_MANUAL" : "PAID";

  const [updatedOrder] = await tx
    .update(schema.orders)
    .set({
      status: finalStatus,
      paidAmount: totalPaid,
      paidAt: paidAtIso,
      updatedAt: currentIso,
    })
    .where(eq(schema.orders.id, order.id))
    .returning();

  // Record promo redemption at PAID time (cap was reserved at order creation, §2.5, P2-52)
  if (order.promoCodeId) {
    await tx
      .insert(schema.promoRedemptions)
      .values({
        promoCodeId: order.promoCodeId,
        tenantId: order.tenantId,
        orderId: order.id,
        discountAmountVnd: order.discountAmountVnd,
        redeemedAt: paidAtIso,
      })
      .onConflictDoNothing({ target: schema.promoRedemptions.orderId });
  }

  if (order.kind === "SUBSCRIPTION") {
    const targetPlan = order.plan || "STANDARD";
    const targetCycle = order.cycle === "YEARLY" ? "YEARLY" : "MONTHLY";
    const cycleDays = targetCycle === "YEARLY" ? YEARLY_CYCLE_DAYS : MONTHLY_CYCLE_DAYS;
    const paymentDate = parseBillingDate(paidAtIso) || currentNow;

    const existingActiveSubs = await tx
      .select({ id: schema.subscriptions.id })
      .from(schema.subscriptions)
      .where(
        and(
          eq(schema.subscriptions.tenantId, order.tenantId),
          eq(schema.subscriptions.status, "ACTIVE")
        )
      );

    const hasPaidBefore =
      existingActiveSubs.length > 0 ||
      String(tenant.registrationSource || "").toUpperCase() === "MANUAL";

    const currentBillingStatus = getBillingStatus(
      {
        plan: tenant.plan,
        planExpiresAt: tenant.planExpiresAt,
        registrationSource: tenant.registrationSource,
        hasPaidSubscription: hasPaidBefore,
      },
      paymentDate
    );

    const existingExpires = parseBillingDate(tenant.planExpiresAt);
    const isSamePlanActiveRenewal =
      currentBillingStatus === "ACTIVE" &&
      String(tenant.plan).toUpperCase() === String(targetPlan).toUpperCase() &&
      Boolean(existingExpires && existingExpires.getTime() > paymentDate.getTime());

    const subStartedAt = paymentDate;
    const subExpiresAt =
      isSamePlanActiveRenewal && existingExpires
        ? addDays(existingExpires, cycleDays)
        : addDays(paymentDate, cycleDays);

    if (existingActiveSubs.length > 0) {
      await tx
        .update(schema.subscriptions)
        .set({ status: "ENDED" })
        .where(
          and(
            eq(schema.subscriptions.tenantId, order.tenantId),
            eq(schema.subscriptions.status, "ACTIVE")
          )
        );
    }

    await tx
      .insert(schema.subscriptions)
      .values({
        tenantId: order.tenantId,
        plan: targetPlan,
        cycle: targetCycle,
        startedAt: subStartedAt.toISOString(),
        expiresAt: subExpiresAt.toISOString(),
        orderId: order.id,
        status: "ACTIVE",
        createdAt: currentIso,
      })
      .onConflictDoNothing({ target: schema.subscriptions.orderId });

    await tx
      .update(schema.tenants)
      .set({
        plan: targetPlan,
        planKey: targetPlan,
        planStartedAt: subStartedAt.toISOString(),
        planExpiresAt: subExpiresAt.toISOString(),
        maxCustomDomainsPerEvent: null,
        updatedAt: currentIso,
      })
      .where(eq(schema.tenants.id, order.tenantId));
  }

  const recipientEmail = await resolveOrderRecipientEmailInTx(
    tx,
    order.tenantId,
    order.createdBy
  );

  const emailPayload: Parameters<typeof enqueueSystemBillingEmail>[0] | null = recipientEmail
    ? {
        scope: "SYSTEM",
        template: "PAYMENT_RECEIPT",
        tenantId: order.tenantId,
        orderId: order.id,
        toEmail: recipientEmail,
        bankRef,
        paidAmountVnd: totalPaid,
        idempotencyKey: `PAYMENT_RECEIPT:${order.id}`,
      }
    : null;

  return {
    activated: true,
    alreadyPaid: false,
    order: updatedOrder,
    overpaidAmountVnd,
    emailPayload,
    ga4Order: {
      orderId: updatedOrder.id,
      tenantId: updatedOrder.tenantId,
      orderDisplayCode: updatedOrder.orderDisplayCode,
      kind: updatedOrder.kind,
      plan: updatedOrder.plan,
      amountVnd: updatedOrder.amountVnd,
      utmSource: updatedOrder.utmSource,
      utmMedium: updatedOrder.utmMedium,
      utmCampaign: updatedOrder.utmCampaign,
      conversionSent: updatedOrder.conversionSent,
    },
  };
}

/**
 * B2-04: Creates (or reuses unexpired PENDING/PARTIALLY_PAID) billing order (§6.2, §2.6, P2-49, P2-53).
 */
export async function createBillingOrder(
  input: CreateBillingOrderInput
): Promise<OrderSummaryResponse> {
  if (!isBillingEnabled()) {
    throw new BillingOrderError("Tính năng thanh toán chưa được bật.", 404, "NOT_FOUND");
  }

  const kind: "SUBSCRIPTION" | "EVENT" = input.kind === "EVENT" ? "EVENT" : "SUBSCRIPTION";
  const currentNow = now();
  const currentIso = currentNow.toISOString();

  let requestedPlan: "STANDARD" | "PREMIUM" | null = null;
  let requestedCycle: "MONTHLY" | "YEARLY" | null = null;

  if (kind === "SUBSCRIPTION") {
    const rawPlan = String(input.plan || "").trim().toUpperCase();
    const rawCycle = String(input.cycle || "").trim().toUpperCase();
    if (rawPlan !== "STANDARD" && rawPlan !== "PREMIUM") {
      throw new BillingOrderError("Gói đăng ký được chọn không hợp lệ.", 400, "INVALID_PLAN");
    }
    if (rawCycle !== "MONTHLY" && rawCycle !== "YEARLY") {
      throw new BillingOrderError("Chu kỳ thanh toán không hợp lệ.", 400, "INVALID_CYCLE");
    }
    requestedPlan = rawPlan;
    requestedCycle = rawCycle;
  } else if (!input.eventId || !input.eventId.trim()) {
    throw new BillingOrderError("Vui lòng chọn sự kiện cần mua gói lẻ.", 400, "MISSING_EVENT_ID");
  }

  let heldNoticePayload: Parameters<typeof enqueueSystemBillingEmail>[0] | null = null;
  let activationPostCommit: {
    emailPayload: Parameters<typeof enqueueSystemBillingEmail>[0] | null;
    ga4Order: ActivateOrderTxResult["ga4Order"];
  } | null = null;

  try {
    const txOut = await db.transaction(async (tx) => {
      // Lock tenant row to strictly serialize concurrent order creations for the same tenant
      const [tenant] = await tx
        .select()
        .from(schema.tenants)
        .where(eq(schema.tenants.id, input.tenantId))
        .for("update")
        .limit(1);

      if (!tenant) {
        throw new BillingOrderError("Không tìm thấy tổ chức.", 404, "TENANT_NOT_FOUND");
      }
      if (tenant.status === "SUSPENDED") {
        throw new BillingOrderError(
          "Tổ chức của bạn hiện đang tạm dừng hoạt động.",
          403,
          "TENANT_SUSPENDED"
        );
      }

      if (String(tenant.plan).toUpperCase() === "INTERNAL") {
        throw new BillingOrderError(
          "Tổ chức nội bộ không sử dụng cổng thanh toán tự phục vụ.",
          403,
          "INTERNAL_TENANT_CHECKOUT_DISABLED"
        );
      }

      // Check existing PENDING or PARTIALLY_PAID orders for this tenant
      const pendingOrders = await tx
        .select()
        .from(schema.orders)
        .where(
          and(
            eq(schema.orders.tenantId, input.tenantId),
            inArray(schema.orders.status, ["PENDING", "PARTIALLY_PAID"])
          )
        )
        .orderBy(desc(schema.orders.createdAt));

      let activePending: typeof schema.orders.$inferSelect | null = null;
      for (const existing of pendingOrders) {
        const exp = parseBillingDate(existing.expiredAt);
        if (!exp || exp.getTime() <= currentNow.getTime()) {
          const { heldFundsEmailPayload } = await expireOrderAndHoldPartialFundsInTx(
            tx,
            existing,
            currentIso
          );
          if (heldFundsEmailPayload) {
            heldNoticePayload = heldFundsEmailPayload;
          }
        } else if (!activePending) {
          activePending = existing;
        }
      }

      // 1 tenant only holds 1 unexpired PENDING/PARTIALLY_PAID order at a time (§6.2)
      if (activePending) {
        let pendingEventName: string | null = null;
        if (activePending.kind === "EVENT" && activePending.eventId) {
          const [ev] = await tx
            .select({ name: schema.events.name })
            .from(schema.events)
            .where(eq(schema.events.id, activePending.eventId))
            .limit(1);
          pendingEventName = ev?.name || null;
        }
        return {
          response: serializeOrderSummary({
            order: activePending,
            eventName: pendingEventName,
            reused: true,
            currentNow,
          }),
        };
      }

      let originalAmountVnd = 0;
      let upgradeCreditVnd = 0;
      let eventRow: typeof schema.events.$inferSelect | null = null;
      let validUntilIso: string | null = null;
      const creditedEventOrderIds: string[] = [];

      if (kind === "EVENT") {
        const targetEventId = input.eventId!.trim();
        const [ev] = await tx
          .select()
          .from(schema.events)
          .where(
            and(
              eq(schema.events.id, targetEventId),
              eq(schema.events.tenantId, input.tenantId),
              isNull(schema.events.deletedAt)
            )
          )
          .limit(1);

        if (!ev) {
          throw new BillingOrderError("Không tìm thấy sự kiện.", 404, "EVENT_NOT_FOUND");
        }
        if (ev.status === "CANCELLED") {
          throw new BillingOrderError("Sự kiện đã huỷ, không thể mua gói lẻ.", 422, "ORDER_EVENT_NOT_AVAILABLE");
        }
        eventRow = ev;

        validUntilIso = computeEventEndOfDayIso(ev.endsAt || ev.startsAt);
        const validUntilDate = parseBillingDate(validUntilIso);
        if (!validUntilDate || validUntilDate.getTime() <= currentNow.getTime()) {
          throw new BillingOrderError(
            "Sự kiện đã qua ngày diễn ra, không thể mua gói lẻ.",
            422,
            "ORDER_EVENT_PAST"
          );
        }

        // Reject if already covered by active subscription or already covered by active paid EVENT order (§2.6)
        const activePaidSubRows = await tx
          .select({ id: schema.subscriptions.id })
          .from(schema.subscriptions)
          .where(
            and(
              eq(schema.subscriptions.tenantId, input.tenantId),
              eq(schema.subscriptions.status, "ACTIVE")
            )
          )
          .limit(1);

        const tenantBillingStatus = getBillingStatus(
          {
            plan: tenant.plan,
            planExpiresAt: tenant.planExpiresAt,
            registrationSource: tenant.registrationSource,
            hasPaidSubscription:
              activePaidSubRows.length > 0 ||
              String(tenant.registrationSource || "").toUpperCase() === "MANUAL",
          },
          currentNow
        );

        const [existingEventOrder] = await tx
          .select({ id: schema.orders.id })
          .from(schema.orders)
          .where(
            and(
              eq(schema.orders.tenantId, input.tenantId),
              eq(schema.orders.kind, "EVENT"),
              eq(schema.orders.eventId, ev.id),
              inArray(schema.orders.status, ["PAID", "PAID_MANUAL"]),
              gt(schema.orders.validUntil, currentIso)
            )
          )
          .limit(1);

        if (tenantBillingStatus === "ACTIVE" || existingEventOrder) {
          throw new BillingOrderError(
            "Sự kiện này đã nằm trong phạm vi gói hiện tại hoặc đã được mua gói lẻ.",
            422,
            "ORDER_EVENT_COVERED"
          );
        }

        const [tierPrice] = await tx
          .select()
          .from(schema.eventTierPrices)
          .where(and(eq(schema.eventTierPrices.tier, "SINGLE"), eq(schema.eventTierPrices.isActive, true)))
          .limit(1);

        if (!tierPrice) {
          throw new BillingOrderError(
            "Gói lẻ theo sự kiện hiện chưa được mở bán.",
            422,
            "EVENT_TIER_UNAVAILABLE"
          );
        }

        originalAmountVnd = tierPrice.priceVnd;
      } else {
        const [planPrice] = await tx
          .select()
          .from(schema.planPrices)
          .where(
            and(
              eq(schema.planPrices.plan, requestedPlan!),
              eq(schema.planPrices.cycle, requestedCycle!),
              eq(schema.planPrices.isActive, true)
            )
          )
          .limit(1);

        if (!planPrice) {
          throw new BillingOrderError(
            "Bảng giá cho gói và chu kỳ đã chọn hiện chưa được cấu hình.",
            422,
            "PLAN_PRICE_NOT_CONFIGURED"
          );
        }
        originalAmountVnd = planPrice.priceVnd;

        // Upgrade credit from active paid EVENT orders: subtract exact snapshot `order.amountVnd` (§2.6, P2-49)
        const activeEventOrders = await tx
          .select({
            id: schema.orders.id,
            amountVnd: schema.orders.amountVnd,
          })
          .from(schema.orders)
          .where(
            and(
              eq(schema.orders.tenantId, input.tenantId),
              eq(schema.orders.kind, "EVENT"),
              inArray(schema.orders.status, ["PAID", "PAID_MANUAL"]),
              gt(schema.orders.validUntil, currentIso)
            )
          );

        if (activeEventOrders.length > 0) {
          const priorSubOrders = await tx
            .select({ metadata: schema.orders.metadata })
            .from(schema.orders)
            .where(
              and(
                eq(schema.orders.tenantId, input.tenantId),
                eq(schema.orders.kind, "SUBSCRIPTION"),
                inArray(schema.orders.status, ["PAID", "PAID_MANUAL"])
              )
            );
          const alreadyCredited = new Set<string>();
          for (const ps of priorSubOrders) {
            const ids = (ps.metadata as Record<string, any> | null)?.creditedEventOrderIds;
            if (Array.isArray(ids)) {
              for (const id of ids) alreadyCredited.add(String(id));
            }
          }

          let creditSum = 0;
          for (const evOrder of activeEventOrders) {
            if (alreadyCredited.has(evOrder.id)) continue;
            creditSum += Math.max(0, evOrder.amountVnd);
            creditedEventOrderIds.push(evOrder.id);
          }
          upgradeCreditVnd = Math.min(originalAmountVnd, creditSum);
        }
      }

      const payableBeforePromo = Math.max(0, originalAmountVnd - upgradeCreditVnd);
      let promoCodeId: string | null = null;
      let discountAmountVnd = 0;
      let finalAmountVnd = payableBeforePromo;

      if (input.promoCode && input.promoCode.trim()) {
        const promoRes = await validatePromoCodeOrThrow(
          {
            code: input.promoCode,
            tenantId: input.tenantId,
            kind,
            plan: requestedPlan,
            cycle: requestedCycle,
            baseAmountVnd: payableBeforePromo,
          },
          tx,
          { lockPromoRow: true }
        );
        promoCodeId = promoRes.promoCodeId;
        discountAmountVnd = promoRes.discountAmountVnd;
        finalAmountVnd = promoRes.finalAmountVnd;
      } else if (finalAmountVnd > 0 && finalAmountVnd < PAYOS_MIN_AMOUNT_VND) {
        throw new BillingOrderError(
          `Số tiền thanh toán tối thiểu qua cổng trực tuyến là ${PAYOS_MIN_AMOUNT_VND.toLocaleString("vi-VN")}đ.`,
          422,
          "AMOUNT_BELOW_MINIMUM"
        );
      }

      const orderDisplayCode = await allocateOrderDisplayCode(tx, currentNow);
      const payosOrderCode = generatePayosOrderCode();
      const expiredAtDate = addSeconds(currentNow, ORDER_EXPIRY_MINUTES * 60);
      const expiredAtIso = expiredAtDate.toISOString();

      const metadataPayload: Record<string, unknown> = {
        creditedEventOrderIds,
      };

      const [createdOrder] = await tx
        .insert(schema.orders)
        .values({
          tenantId: input.tenantId,
          createdBy: input.actorUserId,
          kind,
          eventId: kind === "EVENT" ? eventRow!.id : null,
          tier: kind === "EVENT" ? "SINGLE" : null,
          validUntil: kind === "EVENT" ? validUntilIso : null,
          payosOrderCode,
          orderDisplayCode,
          plan: requestedPlan,
          cycle: requestedCycle,
          originalAmountVnd,
          discountAmountVnd,
          upgradeCreditVnd,
          amountVnd: finalAmountVnd,
          paidAmount: 0,
          promoCodeId,
          status: "PENDING",
          expiredAt: expiredAtIso,
          utmSource: sanitizeUtmValue(input.utmSource),
          utmMedium: sanitizeUtmValue(input.utmMedium),
          utmCampaign: sanitizeUtmValue(input.utmCampaign),
          conversionSent: false,
          metadata: metadataPayload,
          createdAt: currentIso,
          updatedAt: currentIso,
        })
        .returning();

      if (finalAmountVnd === 0) {
        // 0đ order: activate immediately via PROMO_FREE without calling payOS (§2.5, P2-51)
        const actRes = await activateOrderInTx(tx, {
          order: createdOrder,
          incrementPaidAmountVnd: 0,
          bankRef: null,
          paymentKind: "PROMO_FREE",
          paidAtIso: currentIso,
          currentNow,
          note: promoCodeId ? "Đơn 0đ áp dụng mã khuyến mãi" : "Đơn 0đ sau khấu trừ gói lẻ",
        });

        activationPostCommit = {
          emailPayload: actRes.emailPayload,
          ga4Order: actRes.ga4Order,
        };

        return {
          response: serializeOrderSummary({
            order: actRes.order,
            eventName: eventRow?.name || null,
            currentNow,
          }),
          auditOrder: actRes.order,
        };
      }

      // Call payOS while inside TX so any provider error cleanly rolls back counter + order row
      const origin = input.originBaseUrl.replace(/\/+$/, "");
      const checkoutPageUrl = `${origin}/checkout/${createdOrder.id}`;
      const description = buildPayosDescription(orderDisplayCode);

      const link = await createPayosPaymentLink({
        orderCode: payosOrderCode,
        amount: finalAmountVnd,
        description,
        returnUrl: `${checkoutPageUrl}?result=success`,
        cancelUrl: `${checkoutPageUrl}?result=cancelled`,
        expiredAtUnix: Math.floor(expiredAtDate.getTime() / 1000),
        buyerName: tenant.contactName || tenant.name,
        buyerEmail: tenant.contactEmail || null,
        buyerPhone: tenant.contactPhone || null,
        items: [
          {
            name:
              kind === "EVENT"
                ? planDisplayName("SINGLE")
                : `${planDisplayName(requestedPlan)} (${requestedCycle === "YEARLY" ? "1 năm" : "1 tháng"})`,
            quantity: 1,
            price: finalAmountVnd,
          },
        ],
      });

      const [withLink] = await tx
        .update(schema.orders)
        .set({
          payosPaymentLinkId: link.paymentLinkId,
          payosCheckoutUrl: link.checkoutUrl,
          payosQrCode: link.qrCode,
          updatedAt: currentIso,
        })
        .where(eq(schema.orders.id, createdOrder.id))
        .returning();

      return {
        response: serializeOrderSummary({
          order: withLink,
          eventName: eventRow?.name || null,
          currentNow,
        }),
        auditOrder: withLink,
      };
    });

    if (heldNoticePayload) {
      await dispatchSystemEmailAndConversionAfterCommit({ emailPayload: heldNoticePayload });
    }
    if (activationPostCommit) {
      await dispatchSystemEmailAndConversionAfterCommit(activationPostCommit);
    }
    if (txOut.auditOrder) {
      await logAudit({
        tenantId: input.tenantId,
        actorUserId: input.actorUserId,
        action: activationPostCommit ? "billing.order.activated_free" : "billing.order.created",
        entityType: "order",
        entityId: txOut.auditOrder.id,
        detail: {
          orderDisplayCode: txOut.auditOrder.orderDisplayCode,
          kind: txOut.auditOrder.kind,
          amountVnd: txOut.auditOrder.amountVnd,
          upgradeCreditVnd: txOut.auditOrder.upgradeCreditVnd,
          discountAmountVnd: txOut.auditOrder.discountAmountVnd,
        },
      });
    }

    return txOut.response;
  } catch (err) {
    if (err instanceof PromoValidationError || err instanceof PayosError || err instanceof BillingOrderError) {
      throw err;
    }
    throw err;
  }
}

/**
 * B2-05: Reads an order owned by the tenant, auto-expiring on read if past `expiredAt` (§6.3, §9.2, P2-31).
 */
export async function getBillingOrderDetail(params: {
  orderId: string;
  tenantId: string;
}): Promise<OrderSummaryResponse> {
  if (!isBillingEnabled()) {
    throw new BillingOrderError("Tính năng thanh toán chưa được bật.", 404, "NOT_FOUND");
  }

  const currentNow = now();
  const currentIso = currentNow.toISOString();
  let heldNoticePayload: Parameters<typeof enqueueSystemBillingEmail>[0] | null = null;

  const result = await db.transaction(async (tx) => {
    const [order] = await tx
      .select()
      .from(schema.orders)
      .where(eq(schema.orders.id, params.orderId))
      .for("update")
      .limit(1);

    if (!order) {
      throw new BillingOrderError("Không tìm thấy đơn hàng.", 404, "ORDER_NOT_FOUND");
    }

    if (order.tenantId !== params.tenantId) {
      throw new BillingOrderError("Bạn không có quyền xem đơn hàng này.", 403, "ORDER_FORBIDDEN");
    }

    const exp = parseBillingDate(order.expiredAt);
    if (
      (order.status === "PENDING" || order.status === "PARTIALLY_PAID") &&
      exp &&
      exp.getTime() <= currentNow.getTime()
    ) {
      const held = await expireOrderAndHoldPartialFundsInTx(tx, order, currentIso);
      heldNoticePayload = held.heldFundsEmailPayload;
    }

    let eventName: string | null = null;
    if (order.kind === "EVENT" && order.eventId) {
      const [ev] = await tx
        .select({ name: schema.events.name })
        .from(schema.events)
        .where(eq(schema.events.id, order.eventId))
        .limit(1);
      eventName = ev?.name || null;
    }

    return serializeOrderSummary({ order, eventName, currentNow });
  });

  if (heldNoticePayload) {
    await dispatchSystemEmailAndConversionAfterCommit({ emailPayload: heldNoticePayload });
  }

  return result;
}

export interface HandlePayosWebhookResult {
  received: true;
  duplicate?: boolean;
  status: string;
  orderId?: string | null;
  ignoredReason?: string | null;
  paidAmount?: number;
  remainingAmountVnd?: number;
  overpaidAmountVnd?: number;
}

/**
 * B2-06: Handles payOS webhook notifications (§6.4).
 * - ALWAYS enabled even when BILLING_ENABLED = false (§0.5, P2-17).
 * - Never logs raw webhook payloads to console/stdout.
 * - Verifies HMAC-SHA256 signature, idempotency on `payosRef`, locks order row,
 *   and cross-checks `getPaymentLinkInformation` before activation.
 */
export async function handlePayosWebhook(rawBody: Record<string, any>): Promise<HandlePayosWebhookResult> {
  if (!rawBody || typeof rawBody !== "object" || !rawBody.data || typeof rawBody.data !== "object") {
    throw new BillingOrderError("Dữ liệu webhook không hợp lệ.", 400, "INVALID_WEBHOOK_PAYLOAD");
  }

  if (!verifyPayosWebhookSignature(rawBody)) {
    throw new BillingOrderError("Chữ ký thanh toán không hợp lệ.", 400, "PAYMENT_SIGNATURE_INVALID");
  }

  const data = rawBody.data as Record<string, any>;
  const orderCode = Number(data.orderCode);
  const amount = Math.round(Number(data.amount));
  const currency = data.currency ? String(data.currency).toUpperCase() : "VND";

  if (!Number.isSafeInteger(orderCode) || orderCode <= 0 || !Number.isFinite(amount) || amount < 0) {
    throw new BillingOrderError("Thông tin đơn thanh toán không hợp lệ.", 400, "INVALID_WEBHOOK_DATA");
  }
  if (currency !== "VND") {
    throw new BillingOrderError("Loại tiền tệ thanh toán không được hỗ trợ.", 400, "INVALID_CURRENCY");
  }

  const payosRef = String(
    data.reference ||
      `${data.paymentLinkId || orderCode}:${data.transactionDateTime || ""}:${amount}`
  ).trim();
  const bankRef = String(data.reference || payosRef).trim();
  const eventType = String(rawBody.code || data.code || "PAYMENT");
  const currentNow = now();
  const currentIso = currentNow.toISOString();
  const paidAtParsed = parseBillingDate(data.transactionDateTime);
  const paidAtIso = (paidAtParsed || currentNow).toISOString();

  // Fast idempotency check prior to external HTTP verification
  const [preExistingWebhook] = await db
    .select({
      id: schema.paymentWebhookEvents.id,
      orderId: schema.paymentWebhookEvents.orderId,
      ignoredReason: schema.paymentWebhookEvents.ignoredReason,
    })
    .from(schema.paymentWebhookEvents)
    .where(eq(schema.paymentWebhookEvents.payosRef, payosRef))
    .limit(1);

  if (preExistingWebhook) {
    return {
      received: true,
      duplicate: true,
      status: "DUPLICATE_IGNORED",
      orderId: preExistingWebhook.orderId,
      ignoredReason: preExistingWebhook.ignoredReason,
    };
  }

  // Locate order prior to TX to decide whether to run live getPaymentLinkInformation cross-check (§6.4 step 6)
  const [preOrder] = await db
    .select({
      id: schema.orders.id,
      status: schema.orders.status,
      expiredAt: schema.orders.expiredAt,
    })
    .from(schema.orders)
    .where(eq(schema.orders.payosOrderCode, orderCode))
    .limit(1);

  if (preOrder && (preOrder.status === "PENDING" || preOrder.status === "PARTIALLY_PAID")) {
    const verifiedInfo = await getPaymentLinkInformation(orderCode);
    if (!verifiedInfo || Number(verifiedInfo.orderCode) !== orderCode) {
      throw new BillingOrderError(
        "Đối chiếu đơn thanh toán thất bại.",
        400,
        "PAYMENT_VERIFICATION_FAILED"
      );
    }
    const confirmedTxMatch =
      Array.isArray(verifiedInfo.transactions) && verifiedInfo.transactions.length > 0
        ? verifiedInfo.transactions.some(
            (t) =>
              (t.reference && t.reference === bankRef && Number(t.amount) > 0) ||
              Number(verifiedInfo.amountPaid) >= amount
          )
        : Number(verifiedInfo.amountPaid) > 0 || verifiedInfo.status === "PAID";

    if (!confirmedTxMatch && verifiedInfo.amountPaid <= 0 && verifiedInfo.status !== "PAID") {
      throw new BillingOrderError(
        "Cổng thanh toán chưa xác nhận giao dịch hợp lệ.",
        400,
        "PAYMENT_NOT_CONFIRMED"
      );
    }
  }

  let postCommitEmail: Parameters<typeof enqueueSystemBillingEmail>[0] | null = null;
  let postCommitGa4: ActivateOrderTxResult["ga4Order"] = null;

  const txResult = await db.transaction(async (tx): Promise<HandlePayosWebhookResult> => {
    const [order] = await tx
      .select()
      .from(schema.orders)
      .where(eq(schema.orders.payosOrderCode, orderCode))
      .for("update")
      .limit(1);

    // Re-check payosRef inside the lock
    const [dupWebhook] = await tx
      .select({
        id: schema.paymentWebhookEvents.id,
        orderId: schema.paymentWebhookEvents.orderId,
        ignoredReason: schema.paymentWebhookEvents.ignoredReason,
      })
      .from(schema.paymentWebhookEvents)
      .where(eq(schema.paymentWebhookEvents.payosRef, payosRef))
      .limit(1);

    if (dupWebhook) {
      return {
        received: true,
        duplicate: true,
        status: "DUPLICATE_IGNORED",
        orderId: dupWebhook.orderId,
        ignoredReason: dupWebhook.ignoredReason,
      };
    }

    if (!order) {
      await tx.insert(schema.paymentWebhookEvents).values({
        payosRef,
        eventType,
        payload: rawBody,
        receivedAt: currentIso,
        processedAt: currentIso,
        orderId: null,
        ignoredReason: "UNKNOWN_ORDER",
      });

      if (amount > 0) {
        await tx.insert(schema.unmatchedPayments).values({
          amountVnd: amount,
          bankRef,
          receivedAt: paidAtIso,
          status: "UNRESOLVED",
          tenantId: null,
          orderId: null,
          note: `Webhook payOS không khớp đơn hệ thống (orderCode=${orderCode}).`,
          createdAt: currentIso,
        });
      }

      return {
        received: true,
        status: "IGNORED",
        orderId: null,
        ignoredReason: "UNKNOWN_ORDER",
      };
    }

    // Check bankRef idempotency on this order
    if (bankRef) {
      const [existingPaymentRef] = await tx
        .select({ id: schema.payments.id })
        .from(schema.payments)
        .where(and(eq(schema.payments.orderId, order.id), eq(schema.payments.bankRef, bankRef)))
        .limit(1);

      if (existingPaymentRef) {
        await tx.insert(schema.paymentWebhookEvents).values({
          payosRef,
          eventType,
          payload: rawBody,
          receivedAt: currentIso,
          processedAt: currentIso,
          orderId: order.id,
          ignoredReason: "ORDER_ALREADY_PAID",
        });
        return {
          received: true,
          duplicate: true,
          status: "DUPLICATE_IGNORED",
          orderId: order.id,
          ignoredReason: "ORDER_ALREADY_PAID",
        };
      }
    }

    if (order.status === "PAID" || order.status === "PAID_MANUAL") {
      await tx.insert(schema.paymentWebhookEvents).values({
        payosRef,
        eventType,
        payload: rawBody,
        receivedAt: currentIso,
        processedAt: currentIso,
        orderId: order.id,
        ignoredReason: "ORDER_ALREADY_PAID",
      });

      return {
        received: true,
        status: "IGNORED",
        orderId: order.id,
        ignoredReason: "ORDER_ALREADY_PAID",
      };
    }

    if (order.status === "CANCELLED") {
      await tx.insert(schema.paymentWebhookEvents).values({
        payosRef,
        eventType,
        payload: rawBody,
        receivedAt: currentIso,
        processedAt: currentIso,
        orderId: order.id,
        ignoredReason: "ORDER_CANCELLED",
      });

      if (amount > 0) {
        await tx.insert(schema.unmatchedPayments).values({
          amountVnd: amount,
          bankRef,
          receivedAt: paidAtIso,
          status: "UNRESOLVED",
          tenantId: order.tenantId,
          orderId: order.id,
          note: `Thanh toán vào đơn đã huỷ ${order.orderDisplayCode}.`,
          createdAt: currentIso,
        });
      }

      return {
        received: true,
        status: "IGNORED",
        orderId: order.id,
        ignoredReason: "ORDER_CANCELLED",
      };
    }

    const expDate = parseBillingDate(order.expiredAt);
    const isExpired = order.status === "EXPIRED" || Boolean(expDate && expDate.getTime() <= currentNow.getTime());

    if (isExpired) {
      if (order.status !== "EXPIRED") {
        await tx
          .update(schema.orders)
          .set({ status: "EXPIRED", updatedAt: currentIso })
          .where(eq(schema.orders.id, order.id));
      }

      await tx.insert(schema.paymentWebhookEvents).values({
        payosRef,
        eventType,
        payload: rawBody,
        receivedAt: currentIso,
        processedAt: currentIso,
        orderId: order.id,
        ignoredReason: "ORDER_EXPIRED",
      });

      if (amount > 0) {
        await tx.insert(schema.unmatchedPayments).values({
          amountVnd: amount,
          bankRef,
          receivedAt: paidAtIso,
          status: "UNRESOLVED",
          tenantId: order.tenantId,
          orderId: order.id,
          note: `Chuyển khoản muộn sau khi đơn ${order.orderDisplayCode} đã hết hạn.`,
          createdAt: currentIso,
        });

        const toEmail = await resolveOrderRecipientEmailInTx(tx, order.tenantId, order.createdBy);
        if (toEmail) {
          postCommitEmail = {
            scope: "SYSTEM",
            template: "LATE_PAYMENT_NOTICE",
            tenantId: order.tenantId,
            orderId: order.id,
            toEmail,
            bankRef,
            paidAmountVnd: amount,
            idempotencyKey: `LATE_PAYMENT_NOTICE:${order.id}:${payosRef}`,
          };
        }
      }

      return {
        received: true,
        status: "IGNORED",
        orderId: order.id,
        ignoredReason: "ORDER_EXPIRED",
      };
    }

    const totalPaid = (order.paidAmount || 0) + amount;

    if (totalPaid < order.amountVnd) {
      await tx.insert(schema.payments).values({
        orderId: order.id,
        amountVnd: amount,
        bankRef,
        paidAt: paidAtIso,
        kind: "PARTIAL",
        note: `Thanh toán một phần (${totalPaid}/${order.amountVnd}đ)`,
        createdAt: currentIso,
      });

      await tx
        .update(schema.orders)
        .set({
          status: "PARTIALLY_PAID",
          paidAmount: totalPaid,
          updatedAt: currentIso,
        })
        .where(eq(schema.orders.id, order.id));

      await tx.insert(schema.paymentWebhookEvents).values({
        payosRef,
        eventType,
        payload: rawBody,
        receivedAt: currentIso,
        processedAt: currentIso,
        orderId: order.id,
        ignoredReason: null,
      });

      return {
        received: true,
        status: "PARTIALLY_PAID",
        orderId: order.id,
        paidAmount: totalPaid,
        remainingAmountVnd: Math.max(0, order.amountVnd - totalPaid),
      };
    }

    // Full or overpaid -> lock + activate order atomically
    const actRes = await activateOrderInTx(tx, {
      order,
      incrementPaidAmountVnd: amount,
      bankRef,
      paymentKind: "FULL",
      paidAtIso,
      currentNow,
    });

    await tx.insert(schema.paymentWebhookEvents).values({
      payosRef,
      eventType,
      payload: rawBody,
      receivedAt: currentIso,
      processedAt: currentIso,
      orderId: order.id,
      ignoredReason: null,
    });

    postCommitEmail = actRes.emailPayload;
    postCommitGa4 = actRes.ga4Order;

    return {
      received: true,
      status: "PAID",
      orderId: order.id,
      paidAmount: actRes.order.paidAmount,
      overpaidAmountVnd: actRes.overpaidAmountVnd,
    };
  });

  if (postCommitEmail || postCommitGa4) {
    await dispatchSystemEmailAndConversionAfterCommit({
      emailPayload: postCommitEmail,
      ga4Order: postCommitGa4,
    });
  }

  if (txResult.orderId && (txResult.status === "PAID" || txResult.ignoredReason)) {
    await logAudit({
      action:
        txResult.status === "PAID"
          ? "billing.webhook.paid"
          : `billing.webhook.${String(txResult.ignoredReason).toLowerCase()}`,
      entityType: "order",
      entityId: txResult.orderId,
      detail: {
        status: txResult.status,
        ignoredReason: txResult.ignoredReason || null,
        paidAmount: txResult.paidAmount ?? null,
        overpaidAmountVnd: txResult.overpaidAmountVnd ?? 0,
      },
    });
  }

  return txResult;
}
