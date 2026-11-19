import { and, eq, inArray, isNull, or } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import type { EmailDeliveryKind } from "./types";

export type EmailSuppressionReason = "HARD_BOUNCE" | "COMPLAINT" | "UNSUBSCRIBED";

export function normalizeEmailAddress(email: string | null | undefined): string {
  return String(email || "").trim().toLowerCase();
}

export interface RecordEmailSuppressionParams {
  tenantId?: string | null;
  email: string;
  reason: EmailSuppressionReason;
  provider?: string | null;
  rawCode?: string | null;
  occurredAt?: string | null;
}

/**
 * Records or updates an email address in `email_suppressions` (C.8).
 * - COMPLAINT (spam report) always stores `tenantId = NULL` to block globally across all tenants.
 * - HARD_BOUNCE and UNSUBSCRIBED scope by `tenantId` (or global if no tenant resolved).
 */
export async function recordEmailSuppression(
  params: RecordEmailSuppressionParams
): Promise<{ id: string; tenantId: string | null; emailNormalized: string; reason: EmailSuppressionReason }> {
  const emailNormalized = normalizeEmailAddress(params.email);
  if (!emailNormalized || !emailNormalized.includes("@")) {
    throw new Error("Địa chỉ email không hợp lệ để thêm vào danh sách loại trừ");
  }

  const effectiveTenantId = params.reason === "COMPLAINT" ? null : params.tenantId ?? null;
  const nowIso = params.occurredAt || new Date().toISOString();

  const existing = await db
    .select({ id: schema.emailSuppressions.id })
    .from(schema.emailSuppressions)
    .where(
      and(
        eq(schema.emailSuppressions.emailNormalized, emailNormalized),
        eq(schema.emailSuppressions.reason, params.reason),
        effectiveTenantId
          ? eq(schema.emailSuppressions.tenantId, effectiveTenantId)
          : isNull(schema.emailSuppressions.tenantId)
      )
    )
    .limit(1);

  if (existing.length > 0) {
    await db
      .update(schema.emailSuppressions)
      .set({
        provider: params.provider ?? undefined,
        rawCode: params.rawCode ?? undefined,
        lastEventAt: nowIso,
      })
      .where(eq(schema.emailSuppressions.id, existing[0].id));

    return {
      id: existing[0].id,
      tenantId: effectiveTenantId,
      emailNormalized,
      reason: params.reason,
    };
  }

  const [created] = await db
    .insert(schema.emailSuppressions)
    .values({
      tenantId: effectiveTenantId,
      emailNormalized,
      reason: params.reason,
      provider: params.provider ?? null,
      rawCode: params.rawCode ?? null,
      lastEventAt: nowIso,
    })
    .returning({ id: schema.emailSuppressions.id });

  return {
    id: created.id,
    tenantId: effectiveTenantId,
    emailNormalized,
    reason: params.reason,
  };
}

/**
 * Checks whether an email address is blocked for `tenantId` (or globally with tenantId IS NULL) (E-18).
 */
export async function checkEmailSuppressed(
  email: string | null | undefined,
  tenantId?: string | null,
  options?: { deliveryKind?: EmailDeliveryKind }
): Promise<{ suppressed: boolean; reason?: EmailSuppressionReason }> {
  const emailNormalized = normalizeEmailAddress(email);
  if (!emailNormalized) return { suppressed: false };

  try {
    const rows = await db
      .select({
        reason: schema.emailSuppressions.reason,
        tenantId: schema.emailSuppressions.tenantId,
      })
      .from(schema.emailSuppressions)
      .where(
        and(
          eq(schema.emailSuppressions.emailNormalized, emailNormalized),
          tenantId
            ? or(
                isNull(schema.emailSuppressions.tenantId),
                eq(schema.emailSuppressions.tenantId, tenantId)
              )
            : isNull(schema.emailSuppressions.tenantId)
        )
      );

    const activeRows =
      options?.deliveryKind === "SYSTEM_CRITICAL"
        ? rows.filter((r) => r.reason !== "UNSUBSCRIBED")
        : rows;

    if (activeRows.length > 0) {
      return {
        suppressed: true,
        reason: activeRows[0].reason as EmailSuppressionReason,
      };
    }
    return { suppressed: false };
  } catch {
    return { suppressed: false };
  }
}

/**
 * Batch lookup for `emailSuppressed: boolean` on registration lists (API #11).
 */
export async function getSuppressedEmailSetForTenant(
  tenantId: string,
  emails: Array<string | null | undefined>
): Promise<Set<string>> {
  const uniqueEmails = Array.from(
    new Set(emails.map(normalizeEmailAddress).filter((e) => e.includes("@")))
  );
  if (uniqueEmails.length === 0) return new Set();

  try {
    const rows = await db
      .select({ emailNormalized: schema.emailSuppressions.emailNormalized })
      .from(schema.emailSuppressions)
      .where(
        and(
          inArray(schema.emailSuppressions.emailNormalized, uniqueEmails),
          or(
            isNull(schema.emailSuppressions.tenantId),
            eq(schema.emailSuppressions.tenantId, tenantId)
          )
        )
      );
    return new Set(rows.map((r) => normalizeEmailAddress(r.emailNormalized)));
  } catch {
    return new Set();
  }
}
