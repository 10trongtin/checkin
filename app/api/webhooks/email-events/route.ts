import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { desc, eq, ilike } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import {
  normalizeEmailAddress,
  recordEmailSuppression,
  type EmailSuppressionReason,
} from "@/lib/email/suppressions";

interface NormalizedEmailWebhookEvent {
  reason: EmailSuppressionReason | "SOFT_BOUNCE" | "IGNORED";
  email: string;
  providerMessageId: string | null;
  provider: string;
  rawCode: string | null;
  occurredAt: string;
}

function safeEqualText(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}

function verifyWebhookAuth(request: NextRequest, rawBody: string): boolean {
  const expectedSecret = process.env.EMAIL_WEBHOOK_SECRET?.trim();
  if (!expectedSecret) {
    return false;
  }

  const headerSecret = request.headers.get("x-webhook-secret")?.trim() || "";
  if (headerSecret && safeEqualText(headerSecret, expectedSecret)) {
    return true;
  }

  const authHeader = request.headers.get("authorization")?.trim() || "";
  const bearer = authHeader.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : "";
  if (bearer && safeEqualText(bearer, expectedSecret)) {
    return true;
  }

  const hmacHeader =
    request.headers.get("x-webhook-signature")?.trim() ||
    request.headers.get("x-email-signature")?.trim() ||
    "";
  if (hmacHeader) {
    const cleanSig = hmacHeader.replace(/^sha256=/i, "");
    const computedHex = crypto
      .createHmac("sha256", expectedSecret)
      .update(rawBody, "utf8")
      .digest("hex");
    if (safeEqualText(cleanSig.toLowerCase(), computedHex.toLowerCase())) {
      return true;
    }
  }

  return false;
}

function cleanMessageId(val: unknown): string | null {
  if (typeof val !== "string") return null;
  const trimmed = val.trim();
  return trimmed || null;
}

function parseSingleEvent(raw: Record<string, any>): NormalizedEmailWebhookEvent[] {
  if (!raw || typeof raw !== "object") return [];
  const nowIso = new Date().toISOString();

  // 1. AWS SES via SNS payload
  if (typeof raw.notificationType === "string" || typeof raw.eventType === "string") {
    const sesType = String(raw.notificationType || raw.eventType).toLowerCase();
    const messageId = cleanMessageId(raw.mail?.messageId);
    const occurredAt = String(raw.bounce?.timestamp || raw.complaint?.timestamp || nowIso);

    if (sesType === "bounce") {
      const bounceType = String(raw.bounce?.bounceType || "").toLowerCase();
      const reason: EmailSuppressionReason | "SOFT_BOUNCE" =
        bounceType === "transient" ? "SOFT_BOUNCE" : "HARD_BOUNCE";
      const recipients = Array.isArray(raw.bounce?.bouncedRecipients)
        ? raw.bounce.bouncedRecipients
        : [];
      return recipients
        .map((r: any) => ({
          reason,
          email: normalizeEmailAddress(r?.emailAddress),
          providerMessageId: messageId,
          provider: "SES",
          rawCode: String(r?.diagnosticCode || raw.bounce?.bounceSubType || "SES_BOUNCE"),
          occurredAt,
        }))
        .filter((e: NormalizedEmailWebhookEvent) => e.email.includes("@"));
    }

    if (sesType === "complaint") {
      const recipients = Array.isArray(raw.complaint?.complainedRecipients)
        ? raw.complaint.complainedRecipients
        : [];
      return recipients
        .map((r: any) => ({
          reason: "COMPLAINT" as const,
          email: normalizeEmailAddress(r?.emailAddress),
          providerMessageId: messageId,
          provider: "SES",
          rawCode: String(raw.complaint?.complaintFeedbackType || "SES_COMPLAINT"),
          occurredAt,
        }))
        .filter((e: NormalizedEmailWebhookEvent) => e.email.includes("@"));
    }
  }

  // 2. Resend webhook (`{ type: "email.bounced" | "email.complained", data: { ... } }`)
  if (typeof raw.type === "string" && raw.data && typeof raw.data === "object") {
    const t = raw.type.toLowerCase();
    const toList = Array.isArray(raw.data.to) ? raw.data.to : [raw.data.email || raw.data.to];
    const messageId = cleanMessageId(raw.data.email_id || raw.data.messageId);
    const occurredAt = String(raw.created_at || nowIso);
    const reason: EmailSuppressionReason | "IGNORED" =
      t === "email.bounced"
        ? "HARD_BOUNCE"
        : t === "email.complained"
          ? "COMPLAINT"
          : "IGNORED";
    if (reason === "IGNORED") return [];
    return toList
      .map((to: any) => ({
        reason,
        email: normalizeEmailAddress(to),
        providerMessageId: messageId,
        provider: "RESEND",
        rawCode: String(raw.data?.bounce?.message || raw.type),
        occurredAt,
      }))
      .filter((e: NormalizedEmailWebhookEvent) => e.email.includes("@"));
  }

  // 3. Brevo / SendGrid / Normalized generic event
  const evType = String(raw.event || raw.reason || raw.type || "").toLowerCase();
  const email = normalizeEmailAddress(raw.email || raw.recipient || raw.toEmail);
  if (!email.includes("@")) return [];

  const providerMessageId = cleanMessageId(
    raw.providerMessageId || raw.messageId || raw["message-id"] || raw.sg_message_id
  );
  const occurredAt = String(raw.occurredAt || raw.date || raw.timestamp || nowIso);
  const provider = String(raw.provider || (raw["message-id"] ? "BREVO" : raw.sg_message_id ? "SENDGRID" : "GENERIC")).toUpperCase();
  const rawCode = cleanMessageId(raw.rawCode || raw.code || raw.diagnostic || raw.reason || evType);

  let reason: EmailSuppressionReason | "SOFT_BOUNCE" | "IGNORED" = "IGNORED";
  if (
    evType === "hard_bounce" ||
    evType === "hard_bounced" ||
    evType === "hardbounce" ||
    evType === "bounced" ||
    evType === "bounce" ||
    evType === "blocked" ||
    evType === "invalid_email"
  ) {
    const bounceClass = String(raw.bounceType || raw.classification || "").toLowerCase();
    reason = bounceClass === "soft" || bounceClass === "transient" ? "SOFT_BOUNCE" : "HARD_BOUNCE";
  } else if (evType === "soft_bounce" || evType === "softbounce" || evType === "deferred") {
    reason = "SOFT_BOUNCE";
  } else if (
    evType === "spam" ||
    evType === "spamreport" ||
    evType === "complaint" ||
    evType === "complained"
  ) {
    reason = "COMPLAINT";
  } else if (evType === "unsubscribed" || evType === "unsubscribe") {
    reason = "UNSUBSCRIBED";
  }

  if (reason === "IGNORED") return [];
  return [
    {
      reason,
      email,
      providerMessageId,
      provider,
      rawCode,
      occurredAt,
    },
  ];
}

/**
 * Webhook endpoint receiving ESP delivery bounce / spam complaint events (C.8, E-18, E-19).
 * Public endpoint authenticated strictly via `EMAIL_WEBHOOK_SECRET` (shared secret or HMAC-SHA256).
 */
export async function POST(request: NextRequest) {
  const rawBody = await request.text();
  if (!verifyWebhookAuth(request, rawBody)) {
    return NextResponse.json(
      {
        error: {
          code: "WEBHOOK_UNAUTHORIZED",
          message: "Thiếu hoặc sai bí mật xác thực điểm nhận sự kiện email.",
        },
      },
      { status: 401 }
    );
  }

  let parsedBody: any;
  try {
    parsedBody = rawBody ? JSON.parse(rawBody) : null;
  } catch {
    return NextResponse.json(
      { error: { code: "INVALID_JSON", message: "Nội dung webhook không phải JSON hợp lệ." } },
      { status: 400 }
    );
  }

  // Handle AWS SNS envelope where Message is JSON string
  if (parsedBody && typeof parsedBody.Message === "string") {
    try {
      parsedBody = JSON.parse(parsedBody.Message);
    } catch {
      // Keep original object
    }
  }

  const rawItems: Array<Record<string, any>> = Array.isArray(parsedBody)
    ? parsedBody
    : Array.isArray(parsedBody?.events)
      ? parsedBody.events
      : parsedBody
        ? [parsedBody]
        : [];

  const normalizedEvents = rawItems.flatMap(parseSingleEvent);
  const nowIso = new Date().toISOString();

  let updatedEmailLogs = 0;
  let updatedSystemLogs = 0;
  let suppressionsRecorded = 0;

  for (const ev of normalizedEvents) {
    if (ev.reason === "SOFT_BOUNCE" || ev.reason === "IGNORED") {
      // Soft bounce or non-suppression event: do not add permanent suppression
      continue;
    }

    let matchedTenantId: string | null = null;

    // 1. Update matching `email_logs` to BOUNCED (by providerMessageId first, else recent toEmail)
    let matchedEventLogs: Array<{ id: string; tenantId: string }> = [];
    if (ev.providerMessageId) {
      matchedEventLogs = await db
        .select({ id: schema.emailLogs.id, tenantId: schema.emailLogs.tenantId })
        .from(schema.emailLogs)
        .where(eq(schema.emailLogs.providerMessageId, ev.providerMessageId));
    }
    if (matchedEventLogs.length === 0) {
      matchedEventLogs = await db
        .select({ id: schema.emailLogs.id, tenantId: schema.emailLogs.tenantId })
        .from(schema.emailLogs)
        .where(ilike(schema.emailLogs.toEmail, ev.email))
        .orderBy(desc(schema.emailLogs.createdAt))
        .limit(1);
    }

    if (matchedEventLogs.length > 0) {
      matchedTenantId = matchedEventLogs[0].tenantId;
      for (const log of matchedEventLogs) {
        await db
          .update(schema.emailLogs)
          .set({
            status: "BOUNCED",
            errorMessage: ev.rawCode || `Email bị trả về (${ev.reason})`,
            updatedAt: nowIso,
          })
          .where(eq(schema.emailLogs.id, log.id));
        updatedEmailLogs += 1;
      }
    }

    // 2. Update matching `system_email_logs` to BOUNCED as well (E-18 / E.6)
    let matchedSysLogs: Array<{ id: string; tenantId: string | null }> = [];
    if (ev.providerMessageId) {
      matchedSysLogs = await db
        .select({ id: schema.systemEmailLogs.id, tenantId: schema.systemEmailLogs.tenantId })
        .from(schema.systemEmailLogs)
        .where(eq(schema.systemEmailLogs.providerMessageId, ev.providerMessageId));
    }
    if (matchedSysLogs.length === 0) {
      matchedSysLogs = await db
        .select({ id: schema.systemEmailLogs.id, tenantId: schema.systemEmailLogs.tenantId })
        .from(schema.systemEmailLogs)
        .where(ilike(schema.systemEmailLogs.toEmail, ev.email))
        .orderBy(desc(schema.systemEmailLogs.createdAt))
        .limit(1);
    }

    if (matchedSysLogs.length > 0) {
      if (!matchedTenantId) matchedTenantId = matchedSysLogs[0].tenantId;
      for (const sLog of matchedSysLogs) {
        await db
          .update(schema.systemEmailLogs)
          .set({
            status: "BOUNCED",
            error: ev.rawCode || `Email hệ thống bị trả về (${ev.reason})`,
          })
          .where(eq(schema.systemEmailLogs.id, sLog.id));
        updatedSystemLogs += 1;
      }
    }

    // 3. Persist suppression entry (COMPLAINT sets tenantId=NULL globally; HARD_BOUNCE/UNSUBSCRIBED per-tenant or global fallback)
    await recordEmailSuppression({
      tenantId: matchedTenantId,
      email: ev.email,
      reason: ev.reason,
      provider: ev.provider,
      rawCode: ev.rawCode,
      occurredAt: ev.occurredAt,
    });
    suppressionsRecorded += 1;
  }

  return NextResponse.json({
    ok: true,
    processed: normalizedEvents.length,
    updatedEmailLogs,
    updatedSystemLogs,
    suppressionsRecorded,
  });
}
