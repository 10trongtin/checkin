import { and, eq, gt, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { now, parseBillingDate } from "./clock";
import { PAYOS_MIN_AMOUNT_VND } from "./payos";

export type PromoErrorCode =
  | "PROMO_NOT_FOUND"
  | "PROMO_EXPIRED"
  | "PROMO_EXHAUSTED"
  | "PROMO_NOT_APPLICABLE"
  | "PROMO_BELOW_MINIMUM";

export interface PromoValidationInput {
  code: string;
  tenantId: string;
  kind: "SUBSCRIPTION" | "EVENT";
  plan?: "STANDARD" | "PREMIUM" | null;
  cycle?: "MONTHLY" | "YEARLY" | null;
  baseAmountVnd: number;
  excludeOrderId?: string;
}

export interface PromoValidationSuccess {
  valid: true;
  promoCodeId: string;
  code: string;
  discountType: "PERCENT" | "FIXED_VND";
  discountValue: number;
  baseAmountVnd: number;
  discountAmountVnd: number;
  finalAmountVnd: number;
  freeOrder: boolean;
}

export interface PromoValidationFailure {
  valid: false;
  errorCode: PromoErrorCode;
  statusCode: number;
  message: string;
}

export type PromoValidationResult = PromoValidationSuccess | PromoValidationFailure;

export class PromoValidationError extends Error {
  statusCode: number;
  code: PromoErrorCode;

  constructor(message: string, statusCode: number, code: PromoErrorCode) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

type DbOrTx = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];

export function computePromoDiscount(params: {
  discountType: string;
  discountValue: number;
  baseAmountVnd: number;
}): { discountAmountVnd: number; finalAmountVnd: number } {
  const safeBase = Math.max(0, Math.round(params.baseAmountVnd));
  if (safeBase === 0) {
    return { discountAmountVnd: 0, finalAmountVnd: 0 };
  }

  let discount = 0;
  if (params.discountType === "PERCENT") {
    const pct = Math.min(100, Math.max(0, params.discountValue));
    discount = Math.round((safeBase * pct) / 100);
  } else {
    discount = Math.min(safeBase, Math.max(0, Math.round(params.discountValue)));
  }

  discount = Math.min(safeBase, Math.max(0, discount));
  const finalAmountVnd = Math.max(0, safeBase - discount);
  return { discountAmountVnd: discount, finalAmountVnd };
}

/**
 * Validates and calculates a promo code for a specific tenant + order target (§2.5, §7.5, B2-17).
 * Usage caps (`maxUses`, `maxUsesPerTenant`) are enforced HERE (validation/order creation)
 * and include active unexpired PENDING/PARTIALLY_PAID order holds + completed `promo_redemptions` (P2-52).
 * NEVER re-checked in `activateOrder`.
 */
export async function validatePromoCode(
  input: PromoValidationInput,
  executor: DbOrTx = db,
  options?: { lockPromoRow?: boolean }
): Promise<PromoValidationResult> {
  const normalizedCode = String(input.code || "")
    .trim()
    .toUpperCase();

  if (!normalizedCode || normalizedCode.length < 4 || normalizedCode.length > 20 || !/^[A-Z0-9]+$/.test(normalizedCode)) {
    return {
      valid: false,
      errorCode: "PROMO_NOT_FOUND",
      statusCode: 404,
      message: "Mã khuyến mãi không tồn tại.",
    };
  }

  const baseQuery = executor
    .select()
    .from(schema.promoCodes)
    .where(eq(schema.promoCodes.code, normalizedCode))
    .limit(1);

  const [promo] = options?.lockPromoRow ? await baseQuery.for("update") : await baseQuery;

  if (!promo) {
    return {
      valid: false,
      errorCode: "PROMO_NOT_FOUND",
      statusCode: 404,
      message: "Mã khuyến mãi không tồn tại.",
    };
  }

  const currentNow = now();
  const currentIso = currentNow.toISOString();

  if (!promo.isActive) {
    return {
      valid: false,
      errorCode: "PROMO_EXPIRED",
      statusCode: 422,
      message: "Mã khuyến mãi đã ngừng áp dụng.",
    };
  }

  const validFrom = parseBillingDate(promo.validFrom);
  if (validFrom && currentNow.getTime() < validFrom.getTime()) {
    return {
      valid: false,
      errorCode: "PROMO_NOT_APPLICABLE",
      statusCode: 422,
      message: "Mã khuyến mãi chưa tới thời gian áp dụng.",
    };
  }

  const validTo = parseBillingDate(promo.validTo);
  if (validTo && currentNow.getTime() > validTo.getTime()) {
    return {
      valid: false,
      errorCode: "PROMO_EXPIRED",
      statusCode: 422,
      message: "Mã khuyến mãi đã hết hạn sử dụng.",
    };
  }

  // Check plan applicability
  if (promo.appliesToPlan !== "ALL") {
    if (input.kind === "EVENT" && promo.appliesToPlan !== "EVENT") {
      return {
        valid: false,
        errorCode: "PROMO_NOT_APPLICABLE",
        statusCode: 422,
        message: "Mã khuyến mãi không áp dụng cho gói lẻ theo sự kiện.",
      };
    }
    if (input.kind === "SUBSCRIPTION" && promo.appliesToPlan !== input.plan) {
      return {
        valid: false,
        errorCode: "PROMO_NOT_APPLICABLE",
        statusCode: 422,
        message: "Mã khuyến mãi không áp dụng cho gói đã chọn.",
      };
    }
  }

  // Check cycle applicability
  if (promo.appliesToCycle !== "ALL") {
    if (input.kind === "EVENT" || promo.appliesToCycle !== input.cycle) {
      return {
        valid: false,
        errorCode: "PROMO_NOT_APPLICABLE",
        statusCode: 422,
        message: "Mã khuyến mãi không áp dụng cho chu kỳ thanh toán này.",
      };
    }
  }

  // Check global & per-tenant usage caps (completed redemptions + active unexpired order holds)
  const [redemptionCounts, heldOrderRows] = await Promise.all([
    executor
      .select({
        tenantId: schema.promoRedemptions.tenantId,
      })
      .from(schema.promoRedemptions)
      .where(eq(schema.promoRedemptions.promoCodeId, promo.id)),
    executor
      .select({
        id: schema.orders.id,
        tenantId: schema.orders.tenantId,
      })
      .from(schema.orders)
      .where(
        and(
          eq(schema.orders.promoCodeId, promo.id),
          inArray(schema.orders.status, ["PENDING", "PARTIALLY_PAID"]),
          gt(schema.orders.expiredAt, currentIso)
        )
      ),
  ]);

  let totalUsed = redemptionCounts.length;
  let tenantUsed = redemptionCounts.filter((r) => r.tenantId === input.tenantId).length;

  for (const held of heldOrderRows) {
    if (input.excludeOrderId && held.id === input.excludeOrderId) continue;
    totalUsed += 1;
    if (held.tenantId === input.tenantId) {
      tenantUsed += 1;
    }
  }

  if (promo.maxUses !== null && promo.maxUses !== undefined && totalUsed >= promo.maxUses) {
    return {
      valid: false,
      errorCode: "PROMO_EXHAUSTED",
      statusCode: 422,
      message: "Mã khuyến mãi đã hết lượt sử dụng.",
    };
  }

  if (tenantUsed >= promo.maxUsesPerTenant) {
    return {
      valid: false,
      errorCode: "PROMO_EXHAUSTED",
      statusCode: 422,
      message: "Tổ chức của bạn đã sử dụng tối đa số lượt của mã khuyến mãi này.",
    };
  }

  const { discountAmountVnd, finalAmountVnd } = computePromoDiscount({
    discountType: promo.discountType,
    discountValue: promo.discountValue,
    baseAmountVnd: input.baseAmountVnd,
  });

  if (finalAmountVnd > 0 && finalAmountVnd < PAYOS_MIN_AMOUNT_VND) {
    return {
      valid: false,
      errorCode: "PROMO_BELOW_MINIMUM",
      statusCode: 422,
      message: `Số tiền thanh toán còn lại sau giảm tối thiểu phải từ ${PAYOS_MIN_AMOUNT_VND.toLocaleString("vi-VN")}đ (hoặc 0đ).`,
    };
  }

  return {
    valid: true,
    promoCodeId: promo.id,
    code: promo.code,
    discountType: promo.discountType as "PERCENT" | "FIXED_VND",
    discountValue: promo.discountValue,
    baseAmountVnd: input.baseAmountVnd,
    discountAmountVnd,
    finalAmountVnd,
    freeOrder: finalAmountVnd === 0,
  };
}

export async function validatePromoCodeOrThrow(
  input: PromoValidationInput,
  executor: DbOrTx = db,
  options?: { lockPromoRow?: boolean }
): Promise<PromoValidationSuccess> {
  const res = await validatePromoCode(input, executor, options);
  if (!res.valid) {
    throw new PromoValidationError(res.message, res.statusCode, res.errorCode);
  }
  return res;
}
