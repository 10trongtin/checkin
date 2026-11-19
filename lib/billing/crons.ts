import { and, eq, gt, inArray, lte, ne } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { addDays, now, parseBillingDate } from "./clock";
import { isBillingEnabled } from "./config";
import { safeDbQuery } from "./safe-query";
import {
  dispatchSystemEmailAndConversionAfterCommit,
  expireOrderAndHoldPartialFundsInTx,
} from "./orders";
import { getBillingStatus, isSelfServeTenant, planDisplayName, type PlanLimits } from "./plan-catalog";
import { processSystemBillingJob, sendSystemBillingNotification } from "./system-email";
import { getSystemSettings } from "@/lib/super/system-settings";

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

export function verifyCronSecret(request: Request): boolean {
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (!cronSecret) {
    // Fail closed in production runtime if CRON_SECRET is missing; allow unauthenticated only in local test/dev mocks when unset
    return process.env.NODE_ENV !== "production";
  }
  const authHeader = request.headers.get("authorization") || "";
  const url = new URL(request.url);
  const keyParam = url.searchParams.get("key") || "";
  const bearerMatch = authHeader.match(/^Bearer\s+(.+)$/i);
  const provided = bearerMatch ? bearerMatch[1].trim() : keyParam.trim();
  return provided === cronSecret;
}

async function mergeCronHealthSection(
  sectionKey: "billingMaintenance" | "billingReminders",
  sectionData: Record<string, unknown>,
  timestampIso: string
): Promise<void> {
  try {
    const [row] = await db
      .select({
        id: schema.platformSettings.id,
        cronHealth: schema.platformSettings.cronHealth,
      })
      .from(schema.platformSettings)
      .where(eq(schema.platformSettings.key, "default"))
      .limit(1);

    if (!row) return;
    const prevHealth =
      row.cronHealth && typeof row.cronHealth === "object"
        ? (row.cronHealth as Record<string, unknown>)
        : {};

    await db
      .update(schema.platformSettings)
      .set({
        cronHealth: {
          ...prevHealth,
          [sectionKey]: {
            ...sectionData,
            lastRunAt: timestampIso,
          },
        },
        updatedAt: timestampIso,
      })
      .where(eq(schema.platformSettings.id, row.id));
  } catch {
    // Non-fatal telemetry write
  }
}

export interface BillingMaintenanceResult {
  success: true;
  ranAt: string;
  expiredOrders: number;
  heldPartialOrders: number;
  expiredTrialSignups: number;
  retriedSystemJobs: number;
  retriedSucceeded: number;
  retriedFailed: number;
}

/**
 * B2-13: Maintenance cron (§7.2, §6.3, P2-31, P2-49).
 * - Expires overdue PENDING / PARTIALLY_PAID orders (moves partial funds into unmatched_payments + notifies).
 * - Expires overdue PENDING trial_signups.
 * - Retries failed/queued SYSTEM-scope billing email & GA4 jobs.
 * - Never writes `tenants.plan` or a stored `billingStatus` column on expiry (§3.1).
 */
export async function runBillingMaintenanceCron(): Promise<BillingMaintenanceResult> {
  const currentNow = now();
  const currentIso = currentNow.toISOString();

  // 1. Overdue orders
  const overdueOrders = await db
    .select({ id: schema.orders.id })
    .from(schema.orders)
    .where(
      and(
        inArray(schema.orders.status, ["PENDING", "PARTIALLY_PAID"]),
        lte(schema.orders.expiredAt, currentIso)
      )
    )
    .limit(100);

  let expiredOrders = 0;
  let heldPartialOrders = 0;

  for (const row of overdueOrders) {
    let heldPayload: Parameters<typeof dispatchSystemEmailAndConversionAfterCommit>[0]["emailPayload"] =
      null;
    const txRes = await db.transaction(async (tx) => {
      const [lockedOrder] = await tx
        .select()
        .from(schema.orders)
        .where(eq(schema.orders.id, row.id))
        .for("update")
        .limit(1);

      if (
        !lockedOrder ||
        (lockedOrder.status !== "PENDING" && lockedOrder.status !== "PARTIALLY_PAID")
      ) {
        return { changed: false, hadPaidAmount: false };
      }

      const exp = parseBillingDate(lockedOrder.expiredAt);
      if (!exp || exp.getTime() > currentNow.getTime()) {
        return { changed: false, hadPaidAmount: false };
      }

      const held = await expireOrderAndHoldPartialFundsInTx(tx, lockedOrder, currentIso);
      heldPayload = held.heldFundsEmailPayload;
      return { changed: true, hadPaidAmount: (lockedOrder.paidAmount || 0) > 0 };
    });

    if (txRes.changed) {
      expiredOrders += 1;
      if (txRes.hadPaidAmount) heldPartialOrders += 1;
    }
    if (heldPayload) {
      await dispatchSystemEmailAndConversionAfterCommit({ emailPayload: heldPayload });
    }
  }

  // 2. Overdue PENDING trial_signups -> EXPIRED
  const expiredSignups = await safeDbQuery(
    db
      .update(schema.trialSignups)
      .set({ status: "EXPIRED", updatedAt: currentIso })
      .where(
        and(
          eq(schema.trialSignups.status, "PENDING"),
          lte(schema.trialSignups.tokenExpiresAt, currentIso)
        )
      )
      .returning({ id: schema.trialSignups.id }),
    [] as Array<{ id: string }>
  );

  // 3. Retry SYSTEM-scope jobs in `jobs` (emails + GA4 retries)
  const queuedSystemJobs = await safeDbQuery(
    db
      .select()
      .from(schema.jobs)
      .where(inArray(schema.jobs.status, ["QUEUED", "FAILED"]))
      .limit(50),
    [] as Array<typeof schema.jobs.$inferSelect>
  );

  let retriedSystemJobs = 0;
  let retriedSucceeded = 0;
  let retriedFailed = 0;

  for (const job of queuedSystemJobs) {
    const payload = (job.payload as Record<string, any> | null) || {};
    if (payload.scope !== "SYSTEM" || (job.attempts ?? 0) >= 3) continue;
    retriedSystemJobs += 1;
    const outcome = await processSystemBillingJob(payload);
    if (outcome.status === "SUCCEEDED") {
      retriedSucceeded += 1;
      await safeDbQuery(
        db
          .update(schema.jobs)
          .set({
            status: "SUCCEEDED",
            attempts: (job.attempts ?? 0) + 1,
            lastError: null,
            updatedAt: currentIso,
          })
          .where(eq(schema.jobs.id, job.id)),
        undefined
      );
    } else {
      retriedFailed += 1;
      await safeDbQuery(
        db
          .update(schema.jobs)
          .set({
            status: (job.attempts ?? 0) + 1 >= 3 ? "FAILED" : "QUEUED",
            attempts: (job.attempts ?? 0) + 1,
            lastError: outcome.error || "System billing retry failed",
            updatedAt: currentIso,
          })
          .where(eq(schema.jobs.id, job.id)),
        undefined
      );
    }
  }

  await mergeCronHealthSection(
    "billingMaintenance",
    {
      status: "OK",
      expiredOrders,
      heldPartialOrders,
      expiredTrialSignups: expiredSignups.length,
      retriedSystemJobs,
      retriedSucceeded,
      retriedFailed,
    },
    currentIso
  );

  return {
    success: true,
    ranAt: currentIso,
    expiredOrders,
    heldPartialOrders,
    expiredTrialSignups: expiredSignups.length,
    retriedSystemJobs,
    retriedSucceeded,
    retriedFailed,
  };
}

export interface BillingRemindersResult {
  success: true;
  skipped?: boolean;
  reason?: string;
  ranAt: string;
  trialDays: number;
  evaluatedTenants: number;
  sentCount: number;
  dedupedCount: number;
  failedCount: number;
  breakdown: Record<string, number>;
}

/**
 * B2-14: Billing reminders & post-event short report cron (§7.2, §5.6, P2-49).
 * - Targets strictly SELF_SERVE tenants (never touches Phase 1 MANUAL tenants).
 * - Trial schedule adapts dynamically to `platform_settings.trialDays` (`trialDays - 4`, `1d`, `last`, `expired`).
 * - Idempotency key stored in `system_email_logs` prevents duplicate sends across repeated runs.
 */
export async function runBillingRemindersCron(options?: {
  force?: boolean;
}): Promise<BillingRemindersResult> {
  const currentNow = now();
  const currentIso = currentNow.toISOString();

  if (!isBillingEnabled() && !options?.force) {
    return {
      success: true,
      skipped: true,
      reason: "BILLING_DISABLED",
      ranAt: currentIso,
      trialDays: 14,
      evaluatedTenants: 0,
      sentCount: 0,
      dedupedCount: 0,
      failedCount: 0,
      breakdown: {},
    };
  }

  const sysSettings = await getSystemSettings().catch(() => null);
  const trialDays = Math.min(90, Math.max(1, Number(sysSettings?.operational?.trialDays) || 14));

  const [tenants, subRows, adminUsers] = await Promise.all([
    db
      .select()
      .from(schema.tenants)
      .where(ne(schema.tenants.plan, "INTERNAL")),
    safeDbQuery(
      db
        .select({ tenantId: schema.subscriptions.tenantId })
        .from(schema.subscriptions)
        .where(eq(schema.subscriptions.status, "ACTIVE")),
      [] as Array<{ tenantId: string }>
    ),
    safeDbQuery(
      db
        .select({
          tenantId: schema.users.tenantId,
          email: schema.users.email,
        })
        .from(schema.users)
        .where(eq(schema.users.role, "ADMIN")),
      [] as Array<{ tenantId: string | null; email: string }>
    ),
  ]);

  const paidTenantSet = new Set(subRows.map((s) => s.tenantId));
  const adminEmailByTenant = new Map<string, string>();
  for (const u of adminUsers) {
    if (u.tenantId && u.email?.trim() && !adminEmailByTenant.has(u.tenantId)) {
      adminEmailByTenant.set(u.tenantId, u.email.trim());
    }
  }

  let evaluatedTenants = 0;
  let sentCount = 0;
  let dedupedCount = 0;
  let failedCount = 0;
  const breakdown: Record<string, number> = {};
  const selfServeTenantMap = new Map<string, (typeof tenants)[number]>();

  const recordOutcome = (
    template: string,
    res: { status: "SUCCEEDED" | "FAILED"; skipped?: boolean }
  ) => {
    if (res.status === "FAILED") {
      failedCount += 1;
      return;
    }
    if (res.skipped) {
      dedupedCount += 1;
      return;
    }
    sentCount += 1;
    breakdown[template] = (breakdown[template] || 0) + 1;
  };

  for (const t of tenants) {
    const hasPaidSubscription = paidTenantSet.has(t.id);
    const tenantBillingInput = {
      plan: t.plan,
      planLimits: (t.planLimits as Partial<PlanLimits> | null) || null,
      planExpiresAt: t.planExpiresAt,
      registrationSource: t.registrationSource,
      hasPaidSubscription,
      allowCustomDomains: t.allowCustomDomains,
      maxCustomDomainsPerEvent: t.maxCustomDomainsPerEvent,
    };
    if (!isSelfServeTenant(tenantBillingInput)) continue;
    evaluatedTenants += 1;
    selfServeTenantMap.set(t.id, t);

    const toEmail = t.contactEmail?.trim() || adminEmailByTenant.get(t.id) || "";
    if (!toEmail) continue;

    const status = getBillingStatus(tenantBillingInput, currentNow);
    const expDate = parseBillingDate(t.planExpiresAt);
    if (!expDate || !t.planExpiresAt) continue;

    const msUntilExp = expDate.getTime() - currentNow.getTime();
    const hoursUntilExp = msUntilExp / HOUR_MS;
    const daysSinceExp = -msUntilExp / DAY_MS;

    if (!hasPaidSubscription && status === "TRIAL") {
      // Dynamic relative trigger (~ trialDays - 4 elapsed -> 4 days left, or earlier if trialDays <= 4)
      const fourDayWindowHours = Math.min(trialDays, 4) * 24;
      const daysRem = Math.max(1, Math.ceil(hoursUntilExp / 24));
      if (hoursUntilExp <= fourDayWindowHours && hoursUntilExp > 24) {
        const res = await sendSystemBillingNotification({
          template: "TRIAL_REMINDER_4D",
          tenantId: t.id,
          tenantName: t.name,
          toEmail,
          daysRemaining: daysRem,
          expiresAtIso: t.planExpiresAt,
          idempotencyKey: `TRIAL_REMINDER_4D:${t.id}:${t.planExpiresAt}`,
        });
        recordOutcome("TRIAL_REMINDER_4D", res);
      } else if (hoursUntilExp <= 24 && hoursUntilExp > 6) {
        const res = await sendSystemBillingNotification({
          template: "TRIAL_REMINDER_1D",
          tenantId: t.id,
          tenantName: t.name,
          toEmail,
          daysRemaining: 1,
          expiresAtIso: t.planExpiresAt,
          idempotencyKey: `TRIAL_REMINDER_1D:${t.id}:${t.planExpiresAt}`,
        });
        recordOutcome("TRIAL_REMINDER_1D", res);
      } else if (hoursUntilExp <= 6 && hoursUntilExp > 0) {
        const res = await sendSystemBillingNotification({
          template: "TRIAL_REMINDER_LAST",
          tenantId: t.id,
          tenantName: t.name,
          toEmail,
          daysRemaining: 0,
          expiresAtIso: t.planExpiresAt,
          idempotencyKey: `TRIAL_REMINDER_LAST:${t.id}:${t.planExpiresAt}`,
        });
        recordOutcome("TRIAL_REMINDER_LAST", res);
      }
    } else if (!hasPaidSubscription && status === "FREE" && daysSinceExp >= 0 && daysSinceExp <= 3) {
      const res = await sendSystemBillingNotification({
        template: "TRIAL_EXPIRED_FREE",
        tenantId: t.id,
        tenantName: t.name,
        toEmail,
        expiresAtIso: t.planExpiresAt,
        idempotencyKey: `TRIAL_EXPIRED_FREE:${t.id}:${t.planExpiresAt}`,
      });
      recordOutcome("TRIAL_EXPIRED_FREE", res);
    } else if (hasPaidSubscription && status === "ACTIVE") {
      const daysUntilExp = msUntilExp / DAY_MS;
      const planLabel = `Gói ${planDisplayName(t.plan)}`;
      if (daysUntilExp <= 7 && daysUntilExp > 1) {
        const res = await sendSystemBillingNotification({
          template: "PLAN_EXPIRY_7D",
          tenantId: t.id,
          tenantName: t.name,
          toEmail,
          planDisplayLabel: planLabel,
          daysRemaining: Math.ceil(daysUntilExp),
          expiresAtIso: t.planExpiresAt,
          idempotencyKey: `PLAN_EXPIRY_7D:${t.id}:${t.planExpiresAt}`,
        });
        recordOutcome("PLAN_EXPIRY_7D", res);
      } else if (daysUntilExp <= 1 && daysUntilExp > 0) {
        const res = await sendSystemBillingNotification({
          template: "PLAN_EXPIRY_1D",
          tenantId: t.id,
          tenantName: t.name,
          toEmail,
          planDisplayLabel: planLabel,
          daysRemaining: 1,
          expiresAtIso: t.planExpiresAt,
          idempotencyKey: `PLAN_EXPIRY_1D:${t.id}:${t.planExpiresAt}`,
        });
        recordOutcome("PLAN_EXPIRY_1D", res);
      }
    } else if (hasPaidSubscription && status === "GRACE") {
      const planLabel = `Gói ${planDisplayName(t.plan)}`;
      if (daysSinceExp >= 0 && daysSinceExp < 2) {
        const res = await sendSystemBillingNotification({
          template: "GRACE_DAY_0",
          tenantId: t.id,
          tenantName: t.name,
          toEmail,
          planDisplayLabel: planLabel,
          expiresAtIso: t.planExpiresAt,
          idempotencyKey: `GRACE_DAY_0:${t.id}:${t.planExpiresAt}`,
        });
        recordOutcome("GRACE_DAY_0", res);
      } else if (daysSinceExp >= 4.5 && daysSinceExp < 7) {
        const res = await sendSystemBillingNotification({
          template: "GRACE_DAY_5",
          tenantId: t.id,
          tenantName: t.name,
          toEmail,
          planDisplayLabel: planLabel,
          expiresAtIso: t.planExpiresAt,
          idempotencyKey: `GRACE_DAY_5:${t.id}:${t.planExpiresAt}`,
        });
        recordOutcome("GRACE_DAY_5", res);
      }
    } else if (hasPaidSubscription && status === "FREE" && daysSinceExp >= 7 && daysSinceExp <= 10) {
      const res = await sendSystemBillingNotification({
        template: "GRACE_DAY_7",
        tenantId: t.id,
        tenantName: t.name,
        toEmail,
        planDisplayLabel: `Gói ${planDisplayName(t.plan)}`,
        expiresAtIso: t.planExpiresAt,
        idempotencyKey: `GRACE_DAY_7:${t.id}:${t.planExpiresAt}`,
      });
      recordOutcome("GRACE_DAY_7", res);
    }
  }

  // Upcoming expiring paid EVENT orders (<= 3 days)
  const in3DaysIso = addDays(currentNow, 3).toISOString();
  const soonEventOrders = await safeDbQuery(
    db
      .select()
      .from(schema.orders)
      .where(
        and(
          eq(schema.orders.kind, "EVENT"),
          inArray(schema.orders.status, ["PAID", "PAID_MANUAL"]),
          gt(schema.orders.validUntil, currentIso),
          lte(schema.orders.validUntil, in3DaysIso)
        )
      )
      .limit(50),
    [] as Array<typeof schema.orders.$inferSelect>
  );

  for (const ord of soonEventOrders) {
    const t = selfServeTenantMap.get(ord.tenantId);
    const toEmail = t?.contactEmail?.trim() || adminEmailByTenant.get(ord.tenantId) || "";
    if (!toEmail || !ord.validUntil) continue;
    let eventName = "Sự kiện";
    if (ord.eventId) {
      const [ev] = await db
        .select({ name: schema.events.name })
        .from(schema.events)
        .where(eq(schema.events.id, ord.eventId))
        .limit(1);
      if (ev?.name) eventName = ev.name;
    }
    const res = await sendSystemBillingNotification({
      template: "EVENT_REMINDER_3D",
      tenantId: ord.tenantId,
      tenantName: t?.name || "Quý khách",
      toEmail,
      eventName,
      expiresAtIso: ord.validUntil,
      entityType: "order",
      entityId: ord.id,
      idempotencyKey: `EVENT_REMINDER_3D:${ord.id}:${ord.validUntil}`,
    });
    recordOutcome("EVENT_REMINDER_3D", res);
  }

  // Post-event short report for recently finished SELF_SERVE events (§5.6, P2-49)
  const past3DaysIso = addDays(currentNow, -3).toISOString();
  const recentEndedEvents = await safeDbQuery(
    db
      .select()
      .from(schema.events)
      .where(
        and(
          lte(schema.events.endsAt, currentIso),
          gt(schema.events.endsAt, past3DaysIso),
          inArray(schema.events.status, ["OPEN", "CLOSED"])
        )
      )
      .limit(50),
    [] as Array<typeof schema.events.$inferSelect>
  );

  for (const ev of recentEndedEvents) {
    const t = selfServeTenantMap.get(ev.tenantId);
    if (!t) continue;
    const toEmail = t.contactEmail?.trim() || adminEmailByTenant.get(ev.tenantId) || "";
    if (!toEmail) continue;

    const regs = await safeDbQuery(
      db
        .select({ status: schema.registrations.status })
        .from(schema.registrations)
        .where(
          and(eq(schema.registrations.tenantId, ev.tenantId), eq(schema.registrations.eventId, ev.id))
        ),
      [] as Array<{ status: string }>
    );

    const registeredCount = regs.filter(
      (r) => r.status === "REGISTERED" || r.status === "CHECKED_IN"
    ).length;
    const checkedInCount = regs.filter((r) => r.status === "CHECKED_IN").length;
    const attendanceRatePct =
      registeredCount > 0 ? Math.round((checkedInCount / registeredCount) * 1000) / 10 : null;

    const res = await sendSystemBillingNotification({
      template: "EVENT_SHORT_REPORT",
      tenantId: ev.tenantId,
      tenantName: t.name,
      toEmail,
      eventName: ev.name,
      registeredCount,
      checkedInCount,
      attendanceRatePct,
      entityType: "event",
      entityId: ev.id,
      idempotencyKey: `EVENT_SHORT_REPORT:${ev.id}`,
    });
    recordOutcome("EVENT_SHORT_REPORT", res);
  }

  await mergeCronHealthSection(
    "billingReminders",
    {
      status: "OK",
      trialDays,
      evaluatedTenants,
      sentCount,
      dedupedCount,
      failedCount,
    },
    currentIso
  );

  return {
    success: true,
    ranAt: currentIso,
    trialDays,
    evaluatedTenants,
    sentCount,
    dedupedCount,
    failedCount,
    breakdown,
  };
}
