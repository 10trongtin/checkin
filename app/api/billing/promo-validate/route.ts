import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { getAdminContext, requireRole } from "@/lib/auth/context";
import { isBillingEnabled } from "@/lib/billing/config";
import { PAYOS_MIN_AMOUNT_VND } from "@/lib/billing/payos";
import { validatePromoCode } from "@/lib/billing/promo";
import {
  billingErrorResponse,
  getUncreditedEventUpgradeCreditVnd,
  normalizePlanChoiceInput,
} from "../_shared";

/**
 * B2-17: POST /api/billing/promo-validate (§2.5, §7.5, P2-29, P2-52).
 * Validates a promo code against authoritative DB prices for the authenticated tenant.
 */
export async function POST(request: NextRequest) {
  if (!isBillingEnabled()) {
    return NextResponse.json(
      { error: { code: "NOT_FOUND", message: "Tính năng khuyến mãi chưa được bật." } },
      { status: 404 }
    );
  }

  try {
    const ctx = await getAdminContext(request);
    requireRole(ctx, ["ADMIN"]);

    const body = await request.json().catch(() => ({}));
    const rawCode = typeof body?.code === "string" ? body.code : "";
    const kind: "SUBSCRIPTION" | "EVENT" =
      typeof body?.kind === "string" && body.kind.trim().toUpperCase() === "EVENT"
        ? "EVENT"
        : "SUBSCRIPTION";

    let plan: "STANDARD" | "PREMIUM" | null = null;
    let cycle: "MONTHLY" | "YEARLY" | null = null;
    let originalAmountVnd = 0;
    let upgradeCreditVnd = 0;

    if (kind === "EVENT") {
      const [tierPrice] = await db
        .select()
        .from(schema.eventTierPrices)
        .where(and(eq(schema.eventTierPrices.tier, "SINGLE"), eq(schema.eventTierPrices.isActive, true)))
        .limit(1);

      if (!tierPrice) {
        return NextResponse.json(
          { error: { code: "EVENT_TIER_UNAVAILABLE", message: "Gói lẻ sự kiện hiện chưa mở bán." } },
          { status: 422 }
        );
      }
      originalAmountVnd = tierPrice.priceVnd;
    } else {
      plan = normalizePlanChoiceInput(body?.plan ?? body?.planChoice);
      const rawCycle = typeof body?.cycle === "string" ? body.cycle.trim().toUpperCase() : "";
      if (!plan) {
        return NextResponse.json(
          { error: { code: "INVALID_PLAN", message: "Gói dịch vụ không hợp lệ." } },
          { status: 400 }
        );
      }
      if (rawCycle !== "MONTHLY" && rawCycle !== "YEARLY") {
        return NextResponse.json(
          { error: { code: "INVALID_CYCLE", message: "Chu kỳ thanh toán không hợp lệ." } },
          { status: 400 }
        );
      }
      const resolvedPlan = plan;
      const resolvedCycle = rawCycle;
      cycle = resolvedCycle;

      const [planPrice] = await db
        .select()
        .from(schema.planPrices)
        .where(
          and(
            eq(schema.planPrices.plan, resolvedPlan),
            eq(schema.planPrices.cycle, resolvedCycle),
            eq(schema.planPrices.isActive, true)
          )
        )
        .limit(1);

      if (!planPrice) {
        return NextResponse.json(
          {
            error: {
              code: "PLAN_PRICE_NOT_CONFIGURED",
              message: "Bảng giá của gói đã chọn chưa được cấu hình.",
            },
          },
          { status: 422 }
        );
      }
      originalAmountVnd = planPrice.priceVnd;
      upgradeCreditVnd = Math.min(
        originalAmountVnd,
        await getUncreditedEventUpgradeCreditVnd(ctx.tenantId)
      );
    }

    const baseAmountVnd = Math.max(0, originalAmountVnd - upgradeCreditVnd);
    const result = await validatePromoCode({
      code: rawCode,
      tenantId: ctx.tenantId,
      kind,
      plan,
      cycle,
      baseAmountVnd,
    });

    if (!result.valid) {
      return NextResponse.json(
        {
          valid: false,
          code: result.errorCode,
          message: result.message,
          error: {
            code: result.errorCode,
            message: result.message,
          },
        },
        { status: result.statusCode }
      );
    }

    return NextResponse.json(
      {
        valid: true,
        code: result.code,
        discountType: result.discountType,
        discountValue: result.discountValue,
        originalAmountVnd,
        upgradeCreditVnd,
        discountAmountVnd: result.discountAmountVnd,
        finalAmountVnd: result.finalAmountVnd,
        freeOrder: result.freeOrder,
        minimumPayableVnd: PAYOS_MIN_AMOUNT_VND,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error: any) {
    return billingErrorResponse(error, "Không kiểm tra được mã khuyến mãi.");
  }
}
