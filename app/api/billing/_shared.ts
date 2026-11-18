import { NextResponse } from "next/server";
import { and, eq, gt, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { nowIso } from "@/lib/billing/clock";

export function normalizePlanChoiceInput(raw: unknown): "STANDARD" | "PREMIUM" | null {
  if (typeof raw !== "string") return null;
  const normalized = raw.trim().toUpperCase();
  if (
    normalized === "STANDARD" ||
    normalized === "BASIC" ||
    normalized === "CƠ BẢN" ||
    normalized === "CO BAN"
  ) {
    return "STANDARD";
  }
  if (
    normalized === "PREMIUM" ||
    normalized === "PRO" ||
    normalized === "NÂNG CAO" ||
    normalized === "NANG CAO"
  ) {
    return "PREMIUM";
  }
  return null;
}

export function billingErrorResponse(error: any, fallbackMessage: string): NextResponse {
  const status =
    typeof error?.statusCode === "number" && error.statusCode >= 400 && error.statusCode < 600
      ? error.statusCode
      : 500;
  return NextResponse.json(
    {
      error: {
        code: error?.code || "INTERNAL_SERVER_ERROR",
        message: error?.message || fallbackMessage,
      },
    },
    { status }
  );
}

/**
 * Computes snapshot credit from active uncredited paid EVENT orders for upgrading to SUBSCRIPTION (§2.6, P2-49).
 */
export async function getUncreditedEventUpgradeCreditVnd(tenantId: string): Promise<number> {
  const currentIso = nowIso();
  const activeEventOrders = await db
    .select({
      id: schema.orders.id,
      amountVnd: schema.orders.amountVnd,
    })
    .from(schema.orders)
    .where(
      and(
        eq(schema.orders.tenantId, tenantId),
        eq(schema.orders.kind, "EVENT"),
        inArray(schema.orders.status, ["PAID", "PAID_MANUAL"]),
        gt(schema.orders.validUntil, currentIso)
      )
    );

  if (activeEventOrders.length === 0) return 0;

  const priorSubOrders = await db
    .select({ metadata: schema.orders.metadata })
    .from(schema.orders)
    .where(
      and(
        eq(schema.orders.tenantId, tenantId),
        eq(schema.orders.kind, "SUBSCRIPTION"),
        inArray(schema.orders.status, ["PAID", "PAID_MANUAL"])
      )
    );

  const creditedIds = new Set<string>();
  for (const row of priorSubOrders) {
    const ids = (row.metadata as Record<string, any> | null)?.creditedEventOrderIds;
    if (Array.isArray(ids)) {
      for (const id of ids) creditedIds.add(String(id));
    }
  }

  let total = 0;
  for (const evOrder of activeEventOrders) {
    if (!creditedIds.has(evOrder.id)) {
      total += Math.max(0, evOrder.amountVnd);
    }
  }
  return total;
}
