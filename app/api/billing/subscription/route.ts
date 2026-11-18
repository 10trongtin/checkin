import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq, gt, inArray, isNull, or } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { getAdminContext, requireRole } from "@/lib/auth/context";
import { addDays, now, parseBillingDate } from "@/lib/billing/clock";
import { isBillingEnabled } from "@/lib/billing/config";
import { safeDbQuery } from "@/lib/billing/safe-query";
import { can, loadCanContext } from "@/lib/billing/can";
import { resolvePoweredByBrandingSync } from "@/lib/billing/branding";
import {
  GRACE_PERIOD_DAYS,
  isSelfServeTenant,
  planDisplayName,
} from "@/lib/billing/plan-catalog";
import { getTenantPlanUsageSummary } from "@/lib/saas/limits";

/**
 * B2-07: GET /api/billing/subscription (§5.6, §7.4, Appendix E.7)
 * Returns current tenant plan status, effective limits & usage, paid period history,
 * active EVENT orders, recent billing orders with receipt links, branding info, and upgrade suggestions.
 * Buyer-facing: NEVER exposes internal plan codes (`STANDARD`/`PREMIUM`/`CUSTOM`/`INTERNAL`) or `LOCKED`,
 * and provides zero self-serve cancel/downgrade fields (§7.4).
 */
export async function GET(request: NextRequest) {
  try {
    const ctx = await getAdminContext(request);
    requireRole(ctx, ["ADMIN", "EVENT_MANAGER", "VIEWER"]);

    const billingEnabled = isBillingEnabled();
    const currentNow = now();
    const currentIso = currentNow.toISOString();

    const [
      canCtx,
      usageSummary,
      subscriptionRows,
      orderRows,
      grantRows,
      priceRows,
      refundRows,
      pendingInviteRows,
    ] = await Promise.all([
      loadCanContext(ctx.tenantId),
      getTenantPlanUsageSummary(ctx.tenantId),
      safeDbQuery(
        db
          .select()
          .from(schema.subscriptions)
          .where(eq(schema.subscriptions.tenantId, ctx.tenantId))
          .orderBy(desc(schema.subscriptions.startedAt))
          .limit(30),
        [] as Array<typeof schema.subscriptions.$inferSelect>
      ),
      safeDbQuery(
        db
          .select()
          .from(schema.orders)
          .where(eq(schema.orders.tenantId, ctx.tenantId))
          .orderBy(desc(schema.orders.createdAt))
          .limit(40),
        [] as Array<typeof schema.orders.$inferSelect>
      ),
      safeDbQuery(
        db
          .select({
            id: schema.tenantFeatureGrants.id,
            feature: schema.tenantFeatureGrants.feature,
            grantedAt: schema.tenantFeatureGrants.grantedAt,
            reason: schema.tenantFeatureGrants.reason,
          })
          .from(schema.tenantFeatureGrants)
          .where(
            and(
              eq(schema.tenantFeatureGrants.tenantId, ctx.tenantId),
              isNull(schema.tenantFeatureGrants.revokedAt)
            )
          ),
        [] as Array<{ id: string; feature: string; grantedAt: string; reason: string }>
      ),
      safeDbQuery(
        db
          .select()
          .from(schema.planPrices)
          .where(eq(schema.planPrices.isActive, true)),
        [] as Array<typeof schema.planPrices.$inferSelect>
      ),
      safeDbQuery(
        db
          .select({
            orderId: schema.refunds.orderId,
            amountVnd: schema.refunds.amountVnd,
          })
          .from(schema.refunds)
          .where(eq(schema.refunds.status, "COMPLETED")),
        [] as Array<{ orderId: string | null; amountVnd: number }>
      ),
      safeDbQuery(
        db
          .select({ id: schema.users.id })
          .from(schema.users)
          .where(
            and(
              eq(schema.users.tenantId, ctx.tenantId),
              eq(schema.users.inviteState, "PENDING"),
              or(
                isNull(schema.users.inviteExpiresAt),
                gt(schema.users.inviteExpiresAt, currentIso)
              )
            )
          ),
        [] as Array<{ id: string }>
      ),
    ]);

    const refundedByOrder = new Map<string, number>();
    for (const r of refundRows) {
      if (r.orderId) {
        refundedByOrder.set(r.orderId, (refundedByOrder.get(r.orderId) || 0) + r.amountVnd);
      }
    }

    const eventIds = Array.from(
      new Set(orderRows.map((o) => o.eventId).filter((v): v is string => Boolean(v)))
    );
    const eventNameMap = new Map<string, string>();
    if (eventIds.length > 0) {
      const evRows = await safeDbQuery(
        db
          .select({ id: schema.events.id, name: schema.events.name })
          .from(schema.events)
          .where(and(eq(schema.events.tenantId, ctx.tenantId), inArray(schema.events.id, eventIds))),
        [] as Array<{ id: string; name: string }>
      );
      for (const e of evRows) eventNameMap.set(e.id, e.name);
    }

    const poweredBy = resolvePoweredByBrandingSync({
      tenant: canCtx.tenant,
      poweredByText: canCtx.poweredByText,
      billingEnabled,
      currentNow,
    });

    const billingStatus = usageSummary.billingStatus;
    const isSelfServe = isSelfServeTenant(canCtx.tenant);
    const currentPlanLabel =
      !isSelfServe
        ? planDisplayName(canCtx.tenant.plan)
        : billingStatus === "TRIAL"
          ? planDisplayName("TRIAL")
          : billingStatus === "FREE"
            ? planDisplayName("FREE")
            : planDisplayName(canCtx.tenant.plan);

    const expDate = parseBillingDate(canCtx.tenant.planExpiresAt);
    const graceEndsAt =
      billingStatus === "GRACE" && expDate
        ? addDays(expDate, GRACE_PERIOD_DAYS).toISOString()
        : null;

    // Active EVENT orders & 60-day spend upgrade suggestion (§5.6, §7.4)
    const activeEventOrdersList = orderRows.filter((o) => {
      if (o.kind !== "EVENT" || (o.status !== "PAID" && o.status !== "PAID_MANUAL")) return false;
      const validDate = parseBillingDate(o.validUntil);
      const refunded = refundedByOrder.get(o.id) || 0;
      return (
        refunded < (o.paidAmount || o.amountVnd) &&
        Boolean(validDate && validDate.getTime() > currentNow.getTime())
      );
    });

    const cutoff60dMs = addDays(currentNow, -60).getTime();
    let spend60dVnd = 0;
    let eventOrders60d = 0;
    for (const o of orderRows) {
      if (o.status !== "PAID" && o.status !== "PAID_MANUAL") continue;
      const paidDate = parseBillingDate(o.paidAt || o.createdAt);
      if (!paidDate || paidDate.getTime() < cutoff60dMs) continue;
      const netPaid = Math.max(0, (o.paidAmount || o.amountVnd) - (refundedByOrder.get(o.id) || 0));
      spend60dVnd += netPaid;
      if (o.kind === "EVENT" && netPaid > 0) {
        eventOrders60d += 1;
      }
    }

    const monthlyPrices = priceRows
      .filter((p) => p.cycle === "MONTHLY" && p.priceVnd > 0)
      .sort((a, b) => a.priceVnd - b.priceVnd);
    const cheapestMonthly = monthlyPrices[0] || null;
    const shouldSuggestMonthly =
      billingEnabled &&
      billingStatus !== "ACTIVE" &&
      cheapestMonthly !== null &&
      (eventOrders60d >= 2 || spend60dVnd >= cheapestMonthly.priceVnd);

    const webhookDecision = can(canCtx.tenant, null, "use_data_push", {
      billingEnabled,
      currentNow,
      systemDataPushEnabled: canCtx.systemDataPushEnabled,
      configuredTierLimits: canCtx.configuredTierLimits,
      catalogLimits: canCtx.catalogLimits,
      activeGrants: canCtx.activeGrants,
      intent: "configure",
    });
    const embedDecision = can(canCtx.tenant, null, "use_embed", {
      billingEnabled,
      currentNow,
      systemDataPushEnabled: canCtx.systemDataPushEnabled,
      configuredTierLimits: canCtx.configuredTierLimits,
      catalogLimits: canCtx.catalogLimits,
      activeGrants: canCtx.activeGrants,
      intent: "configure",
    });

    return NextResponse.json({
      billingEnabled,
      isSelfServe,
      planDisplayName: currentPlanLabel,
      billingStatus,
      planExpiresAt: canCtx.tenant.planExpiresAt || null,
      graceEndsAt,
      limits: {
        maxOpenEvents: usageSummary.limits.maxOpenEvents,
        maxRegistrationsPerEvent: usageSummary.limits.maxRegistrationsPerEvent,
        maxCustomDomainsPerEvent: usageSummary.limits.maxCustomDomainsPerEvent,
        maxUsers: usageSummary.limits.maxUsers,
      },
      usage: {
        openEvents: usageSummary.usage.openEvents,
        usersCount: usageSummary.usage.activeUsers,
        pendingInvites: pendingInviteRows.length,
        eventCoveredOpenEvents: activeEventOrdersList.length,
      },
      features: {
        customDomain:
          usageSummary.limits.maxCustomDomainsPerEvent === null ||
          usageSummary.limits.maxCustomDomainsPerEvent > 0,
        dataPush: webhookDecision.allowed,
        websiteForm: embedDecision.allowed,
      },
      poweredBy,
      activeGrants: grantRows.map((g) => ({
        id: g.id,
        feature: g.feature,
        featureLabel: g.feature === "WEBHOOK" ? "Đẩy dữ liệu Webhooks" : "Nhúng form website",
        grantedAt: g.grantedAt,
        reason: g.reason,
      })),
      subscriptions: subscriptionRows.map((s) => ({
        id: s.id,
        planDisplayName: planDisplayName(s.plan),
        cycle: s.cycle,
        cycleLabel: s.cycle === "YEARLY" ? "1 năm" : "1 tháng",
        startedAt: s.startedAt,
        expiresAt: s.expiresAt,
        status: s.status,
        orderId: s.orderId,
      })),
      eventOrders: orderRows
        .filter((o) => o.kind === "EVENT" && (o.status === "PAID" || o.status === "PAID_MANUAL"))
        .map((o) => {
          const validDate = parseBillingDate(o.validUntil);
          const refunded = refundedByOrder.get(o.id) || 0;
          const active =
            refunded < (o.paidAmount || o.amountVnd) &&
            Boolean(validDate && validDate.getTime() > currentNow.getTime());
          return {
            orderId: o.id,
            orderDisplayCode: o.orderDisplayCode,
            eventId: o.eventId,
            eventName: o.eventId ? eventNameMap.get(o.eventId) || null : null,
            tierDisplayName: planDisplayName("SINGLE"),
            validUntil: o.validUntil,
            active,
            receiptUrl: `/api/billing/receipts/${o.id}`,
          };
        }),
      orders: orderRows.map((o) => {
        const isPaid = o.status === "PAID" || o.status === "PAID_MANUAL";
        const refundedAmountVnd = refundedByOrder.get(o.id) || 0;
        return {
          id: o.id,
          orderDisplayCode: o.orderDisplayCode,
          kind: o.kind,
          serviceName:
            o.kind === "EVENT"
              ? `${planDisplayName("SINGLE")}${o.eventId && eventNameMap.get(o.eventId) ? ` — ${eventNameMap.get(o.eventId)}` : ""}`
              : `Gói ${planDisplayName(o.plan)}`,
          cycle: o.cycle,
          cycleLabel: o.kind === "EVENT" ? "Theo sự kiện" : o.cycle === "YEARLY" ? "1 năm" : "1 tháng",
          originalAmountVnd: o.originalAmountVnd,
          upgradeCreditVnd: o.upgradeCreditVnd,
          discountAmountVnd: o.discountAmountVnd,
          amountVnd: o.amountVnd,
          paidAmount: o.paidAmount,
          refundedAmountVnd,
          status: refundedAmountVnd >= (o.paidAmount || o.amountVnd) && isPaid ? "REFUNDED" : o.status,
          paidAt: o.paidAt,
          expiredAt: o.expiredAt,
          createdAt: o.createdAt,
          receiptUrl: isPaid ? `/api/billing/receipts/${o.id}` : null,
        };
      }),
      upgradeSuggestion: shouldSuggestMonthly && cheapestMonthly
        ? {
            show: true,
            reason: eventOrders60d >= 2 ? "MULTIPLE_EVENT_ORDERS" : "SPEND_THRESHOLD",
            eventOrders60d,
            spend60dVnd,
            suggestedPlanDisplayName: planDisplayName(cheapestMonthly.plan),
            suggestedMonthlyVnd: cheapestMonthly.priceVnd,
            message:
              eventOrders60d >= 2
                ? `Bạn đã mua ${eventOrders60d} gói lẻ sự kiện trong 60 ngày qua — nâng cấp gói ${planDisplayName(cheapestMonthly.plan)} (${cheapestMonthly.priceVnd.toLocaleString("vi-VN")} đ/tháng) sẽ tiết kiệm và mở nhiều sự kiện hơn.`
                : `Tổng chi tiêu 60 ngày đạt ${spend60dVnd.toLocaleString("vi-VN")} đ — chuyển sang gói ${planDisplayName(cheapestMonthly.plan)} sẽ tối ưu chi phí hơn.`,
            ctaHref: "/checkout",
          }
        : {
            show: false,
            eventOrders60d,
            spend60dVnd,
          },
    });
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: error.message || "Không thể tải thông tin gói dịch vụ.",
        },
      },
      { status: error.statusCode || 500 }
    );
  }
}
