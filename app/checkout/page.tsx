import type { Metadata } from "next";
import { and, desc, eq, gt, inArray, isNull, ne } from "drizzle-orm";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { getSessionPageUser } from "@/lib/auth/context";
import { now, parseBillingDate } from "@/lib/billing/clock";
import { isBillingEnabled } from "@/lib/billing/config";
import {
  computeEventEndOfDayIso,
  getBillingOrderDetail,
} from "@/lib/billing/orders";
import { getBillingStatus, planDisplayName } from "@/lib/billing/plan-catalog";
import { getPublicPricingData } from "@/lib/billing/pricing";
import { getUncreditedEventUpgradeCreditVnd, normalizePlanChoiceInput } from "@/app/api/billing/_shared";
import {
  CheckoutView,
  type CheckoutPlanChoice,
} from "@/components/billing/checkout-view";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Thanh toán & Nâng cấp gói | Check-in sự kiện",
  description: "Khởi tạo đơn hàng và thanh toán trực tuyến qua mã QR.",
};

function billingStatusVietnameseLabel(status: string): string {
  switch (status) {
    case "ACTIVE":
      return "Đang hoạt động";
    case "TRIAL":
      return "Đang dùng thử";
    case "GRACE":
      return "Gia hạn ân hạn";
    default:
      return "Miễn phí";
  }
}

export default async function CheckoutPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // Always read cookies first so Next marks route dynamic cleanly
  await cookies();
  if (!isBillingEnabled()) {
    notFound();
  }

  const session = await getSessionPageUser();
  if (!session || !session.tenantId || session.role === "SUPER_ADMIN") {
    redirect("/login?next=/checkout");
  }

  const qs = await searchParams;
  const currentNow = now();
  const currentIso = currentNow.toISOString();

  const [tenant] = await db
    .select({
      id: schema.tenants.id,
      name: schema.tenants.name,
      plan: schema.tenants.plan,
      planExpiresAt: schema.tenants.planExpiresAt,
      registrationSource: schema.tenants.registrationSource,
    })
    .from(schema.tenants)
    .where(eq(schema.tenants.id, session.tenantId))
    .limit(1);

  if (!tenant) {
    redirect("/login?next=/checkout");
  }

  const [pricing, activeSubs, pendingRows, eventRows, upgradeCreditVnd] = await Promise.all([
    getPublicPricingData(),
    db
      .select({ id: schema.subscriptions.id })
      .from(schema.subscriptions)
      .where(
        and(
          eq(schema.subscriptions.tenantId, tenant.id),
          eq(schema.subscriptions.status, "ACTIVE")
        )
      )
      .limit(1),
    db
      .select({ id: schema.orders.id })
      .from(schema.orders)
      .where(
        and(
          eq(schema.orders.tenantId, tenant.id),
          inArray(schema.orders.status, ["PENDING", "PARTIALLY_PAID"]),
          gt(schema.orders.expiredAt, currentIso)
        )
      )
      .orderBy(desc(schema.orders.createdAt))
      .limit(1),
    db
      .select({
        id: schema.events.id,
        name: schema.events.name,
        startsAt: schema.events.startsAt,
        endsAt: schema.events.endsAt,
        status: schema.events.status,
      })
      .from(schema.events)
      .where(
        and(
          eq(schema.events.tenantId, tenant.id),
          isNull(schema.events.deletedAt),
          ne(schema.events.status, "CANCELLED")
        )
      )
      .orderBy(desc(schema.events.startsAt)),
    getUncreditedEventUpgradeCreditVnd(tenant.id),
  ]);

  const initialOrder = pendingRows[0]
    ? await getBillingOrderDetail({
        orderId: pendingRows[0].id,
        tenantId: tenant.id,
      }).catch(() => null)
    : null;

  const billingStatus = getBillingStatus(
    {
      plan: tenant.plan,
      planExpiresAt: tenant.planExpiresAt,
      registrationSource: tenant.registrationSource,
      hasPaidSubscription:
        activeSubs.length > 0 ||
        String(tenant.registrationSource || "").toUpperCase() === "MANUAL",
    },
    currentNow
  );

  const plans: CheckoutPlanChoice[] = pricing.plans.map((p) => ({
    choiceKey: p.popular ? "pro" : "basic",
    name: p.name,
    monthlyVnd: p.monthlyVnd,
    yearlyVnd: p.yearlyVnd,
    yearlySavingsVnd: p.yearlySavingsVnd,
    maxOpenEvents: p.maxOpenEvents,
    maxRegsPerEvent: p.maxRegsPerEvent,
    maxAccounts: p.maxAccounts,
    maxCustomDomains: p.maxCustomDomains,
    popular: p.popular,
  }));

  const eligibleEvents = eventRows
    .filter((ev) => {
      const eod = parseBillingDate(computeEventEndOfDayIso(ev.endsAt || ev.startsAt));
      return Boolean(eod && eod.getTime() > currentNow.getTime());
    })
    .map((ev) => ({
      id: ev.id,
      name: ev.name,
      startsAt: ev.startsAt,
      status: ev.status,
    }));

  const rawPlanParam = typeof qs.plan === "string" ? qs.plan : "";
  const normalizedPlanParam = normalizePlanChoiceInput(rawPlanParam);
  const initialChoiceKey: "basic" | "pro" =
    normalizedPlanParam === "STANDARD" ? "basic" : "pro";

  const rawCycleParam = typeof qs.cycle === "string" ? qs.cycle.trim().toUpperCase() : "";
  const initialCycle: "MONTHLY" | "YEARLY" = rawCycleParam === "YEARLY" ? "YEARLY" : "MONTHLY";

  const rawKindParam = typeof qs.kind === "string" ? qs.kind.trim().toUpperCase() : "";
  const initialKind: "SUBSCRIPTION" | "EVENT" =
    rawKindParam === "EVENT" && pricing.eventTier ? "EVENT" : "SUBSCRIPTION";

  const initialEventId = typeof qs.eventId === "string" ? qs.eventId : null;
  const initialPromoCode = typeof qs.promo === "string" ? qs.promo.trim().toUpperCase() : null;

  return (
    <main
      className="min-h-screen bg-slate-50 px-4 py-8 md:py-12"
      style={{ fontFamily: "'Be Vietnam Pro', system-ui, -apple-system, sans-serif" }}
    >
      <CheckoutView
        mode="create"
        tenantName={tenant.name}
        currentPlanName={
          billingStatus === "TRIAL" || billingStatus === "FREE"
            ? planDisplayName(billingStatus)
            : planDisplayName(tenant.plan)
        }
        billingStatusLabel={billingStatusVietnameseLabel(billingStatus)}
        initialOrder={initialOrder}
        plans={plans}
        eventTier={
          pricing.eventTier
            ? {
                displayName: pricing.eventTier.displayName,
                priceVnd: pricing.eventTier.priceVnd,
                guestCap: pricing.eventTier.guestCap,
              }
            : null
        }
        eligibleEvents={eligibleEvents}
        upgradeCreditVnd={upgradeCreditVnd}
        initialChoiceKey={initialChoiceKey}
        initialCycle={initialCycle}
        initialKind={initialKind}
        initialEventId={initialEventId}
        initialPromoCode={initialPromoCode}
        canManageBilling={session.role === "ADMIN"}
      />
    </main>
  );
}
