import { NextRequest, NextResponse } from "next/server";
import { and, asc, eq, inArray } from "drizzle-orm";
import { randomUUID } from "crypto";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { getAdminContext, requireEventAccess, requireRole } from "@/lib/auth/context";
import { enqueueJob } from "@/lib/jobs/queue";
import { JOB_PRIORITY_EVENT } from "@/lib/jobs/priorities";
import { triggerBackgroundJobDrain } from "@/lib/jobs/trigger";
import { logAudit } from "@/lib/audit/log";
import { getTenantPlanLimits } from "@/lib/saas/limits";
import { getSuppressedEmailSetForTenant, normalizeEmailAddress } from "@/lib/email/suppressions";

/**
 * API #17: POST /api/admin/events/[id]/send-reminders (§9.3, §25.7, §25.9)
 * Enqueues manual bulk REMINDER (un-checked-in REGISTERED) or THANK_YOU emails.
 * Allowed: ADMIN, EVENT_MANAGER (assigned)
 */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const ctx = await getAdminContext(request);
    requireRole(ctx, ["ADMIN", "EVENT_MANAGER"]);
    await requireEventAccess(ctx, id, ["ADMIN", "EVENT_MANAGER"]);

    let type: "REMINDER" | "THANK_YOU" = "REMINDER";
    let offsetHours: number | undefined;
    try {
      const body = await request.json();
      if (body?.type !== undefined) {
        if (body.type !== "REMINDER" && body.type !== "THANK_YOU") {
          return NextResponse.json(
            {
              error: {
                code: "INVALID_EMAIL_TYPE",
                message: "Loại email chỉ hỗ trợ REMINDER hoặc THANK_YOU",
              },
            },
            { status: 422 }
          );
        }
        type = body.type;
      }
      if (typeof body?.offsetHours === "number" && Number.isFinite(body.offsetHours)) {
        offsetHours = body.offsetHours;
      }
    } catch {
      // Default to REMINDER when body is empty
    }

    const { featureFlags } = await getTenantPlanLimits(ctx.tenantId);
    if (!featureFlags.emailSendingEnabled) {
      return NextResponse.json(
        {
          error: {
            code: "EMAIL_SENDING_PAUSED",
            message:
              "Việc gửi email sự kiện của tổ chức hiện đang được Quản trị nền tảng tạm dừng.",
          },
        },
        { status: 403 }
      );
    }

    if (type === "REMINDER" && !featureFlags.bulkRemindersEnabled) {
      return NextResponse.json(
        {
          error: {
            code: "FEATURE_DISABLED",
            message:
              "Tính năng gửi nhắc lịch đang tắt cho tổ chức này bởi Quản trị nền tảng.",
          },
        },
        { status: 403 }
      );
    }

    const [event] = await db
      .select({ id: schema.events.id, name: schema.events.name })
      .from(schema.events)
      .where(and(eq(schema.events.id, id), eq(schema.events.tenantId, ctx.tenantId)))
      .limit(1);

    if (!event) {
      return NextResponse.json(
        { error: { code: "EVENT_NOT_FOUND", message: "Sự kiện không tồn tại" } },
        { status: 404 }
      );
    }

    const targetStatuses: Array<"REGISTERED" | "CHECKED_IN"> =
      type === "REMINDER" ? ["REGISTERED"] : ["CHECKED_IN", "REGISTERED"];

    const registrations = await db
      .select({
        id: schema.registrations.id,
        email: schema.registrations.email,
      })
      .from(schema.registrations)
      .where(
        and(
          eq(schema.registrations.tenantId, ctx.tenantId),
          eq(schema.registrations.eventId, id),
          inArray(schema.registrations.status, targetStatuses)
        )
      );

    // Respect §25.9 PRIVACY_POLICY consent for THANK_YOU emails (skip if explicitly withdrawn)
    const privacyConsentMap = new Map<string, boolean>();
    if (type === "THANK_YOU" && registrations.length > 0) {
      const regIds = registrations.map((r) => r.id);
      const consentRows = await db
        .select({
          registrationId: schema.registrationConsents.registrationId,
          granted: schema.registrationConsents.granted,
          createdAt: schema.registrationConsents.createdAt,
        })
        .from(schema.registrationConsents)
        .where(
          and(
            eq(schema.registrationConsents.tenantId, ctx.tenantId),
            eq(schema.registrationConsents.purposeKey, "PRIVACY_POLICY"),
            inArray(schema.registrationConsents.registrationId, regIds)
          )
        )
        .orderBy(asc(schema.registrationConsents.createdAt));

      for (const c of consentRows) {
        if (c.registrationId) {
          privacyConsentMap.set(c.registrationId, Boolean(c.granted));
        }
      }
    }

    const suppressedSet = await getSuppressedEmailSetForTenant(
      ctx.tenantId,
      registrations.map((r) => r.email)
    ).catch(() => new Set<string>());

    let queuedCount = 0;
    let skippedNoEmail = 0;
    let skippedConsent = 0;
    let skippedSuppressed = 0;

    for (const reg of registrations) {
      const email = reg.email?.trim() || "";
      if (!email) {
        skippedNoEmail++;
        continue;
      }

      if (suppressedSet.has(normalizeEmailAddress(email))) {
        skippedSuppressed++;
        continue;
      }

      if (type === "THANK_YOU" && privacyConsentMap.get(reg.id) === false) {
        skippedConsent++;
        continue;
      }

      const emailLogId = randomUUID();
      await db.insert(schema.emailLogs).values({
        id: emailLogId,
        tenantId: ctx.tenantId,
        registrationId: reg.id,
        eventId: id,
        type,
        toEmail: email,
        subject:
          type === "REMINDER"
            ? `Nhắc lịch tham dự sự kiện: ${event.name}`
            : `Cảm ơn Quý khách đã tham dự ${event.name}`,
        status: "QUEUED",
        sentBy: "ADMIN",
        reminderOffsetHours: offsetHours ?? null,
      });

      await enqueueJob({
        tenantId: ctx.tenantId,
        type: "SEND_EMAIL",
        priority: JOB_PRIORITY_EVENT,
        payload: {
          registrationId: reg.id,
          type,
          sentBy: "ADMIN",
          reminderOffsetHours: offsetHours,
          emailLogId,
        },
      });

      queuedCount++;
    }

    if (queuedCount > 0) {
      triggerBackgroundJobDrain(Math.min(queuedCount, 20), ctx.tenantId);
    }

    await logAudit({
      tenantId: ctx.tenantId,
      actorUserId: ctx.userId,
      action: "event.send_reminders",
      entityType: "event",
      entityId: id,
      detail: {
        type,
        queuedCount,
        skippedNoEmail,
        skippedConsent,
        skippedSuppressed,
      },
    });

    return NextResponse.json({
      message:
        queuedCount > 0
          ? `Đã xếp hàng gửi ${queuedCount} email ${type === "REMINDER" ? "nhắc lịch" : "cảm ơn"}`
          : "Không có khách tham dự hợp lệ cần gửi email",
      type,
      queuedCount,
      skippedNoEmail,
      skippedConsent,
      skippedSuppressed,
    });
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: error.message || "Lỗi gửi email hàng loạt",
        },
      },
      { status: error.statusCode || 500 }
    );
  }
}
