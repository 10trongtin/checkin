import crypto from "node:crypto";
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { resolveEmailRoute, sendEmailWithProvider } from "./service";
import type { EmailDeliveryKind, SendEmailOptions, SendEmailResult } from "./types";

function toSystemLogKind(kind: EmailDeliveryKind): "CRITICAL" | "NOTICE" {
  return kind === "SYSTEM_CRITICAL" ? "CRITICAL" : "NOTICE";
}

function sleep(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function writeSystemEmailLog(params: {
  kind: "CRITICAL" | "NOTICE";
  tenantId: string | null;
  template: string;
  toEmail: string;
  status: "SENT" | "FAILED";
  providerMessageId?: string | null;
  sentAt: string | null;
  error: string | null;
  idempotencyKey: string;
  createdAt: string;
}): Promise<void> {
  try {
    await db
      .insert(schema.systemEmailLogs)
      .values({
        scope: "SYSTEM",
        kind: params.kind,
        route: "SYSTEM",
        tenantId: params.tenantId,
        template: params.template,
        toEmail: params.toEmail,
        status: params.status,
        providerMessageId: params.providerMessageId ?? null,
        sentAt: params.sentAt,
        error: params.error,
        idempotencyKey: params.idempotencyKey,
        createdAt: params.createdAt,
      })
      .onConflictDoUpdate({
        target: schema.systemEmailLogs.idempotencyKey,
        set: {
          status: params.status,
          providerMessageId: params.providerMessageId ?? null,
          sentAt: params.sentAt,
          error: params.error,
        },
      });
  } catch {
    // Non-fatal: system dispatch must never crash after delivery decision if log table/constraint differs
  }
}

export interface DispatchSystemEmailParams {
  kind: "SYSTEM_CRITICAL" | "SYSTEM_NOTICE";
  template: string;
  tenantId?: string | null;
  toEmail: string;
  subject: string;
  html: string;
  text: string;
  attachments?: SendEmailOptions["attachments"];
  idempotencyKey?: string;
  retryDelaysMs?: number[];
  strictSystemConfig?: boolean;
  customSenderOverride?: (
    mailOptions: SendEmailOptions,
    creds: Awaited<ReturnType<typeof resolveEmailRoute>>["credentials"]
  ) => Promise<SendEmailResult>;
}

/**
 * Shared dispatch + retry + immutable `system_email_logs` writer for ALL SYSTEM_* emails (C.1 / §11).
 * - Resolves strictly through `resolveEmailRoute` (`route = SYSTEM`), bypassing all tenant/domain config.
 * - Retries transient failures immediately for SYSTEM_CRITICAL (e.g. trial verify / password reset / receipts).
 */
export async function dispatchSystemEmail(params: DispatchSystemEmailParams): Promise<{
  success: boolean;
  result: SendEmailResult;
  misconfiguredError?: string | null;
}> {
  const cleanTo = params.toEmail.trim().toLowerCase();
  const strictCheck = params.strictSystemConfig ?? process.env.NODE_ENV !== "test";
  const routed = await resolveEmailRoute(params.kind, null, null, {
    strictSystemConfig: strictCheck,
  });

  if (routed.misconfiguredError || routed.credentials.misconfiguredError) {
    const errMsg =
      routed.misconfiguredError ||
      routed.credentials.misconfiguredError ||
      "Chưa cấu hình máy chủ gửi email hệ thống.";
    const logKey =
      params.idempotencyKey || `${params.template}:${cleanTo}:${crypto.randomUUID()}`;
    const nowIso = new Date().toISOString();
    await writeSystemEmailLog({
      kind: toSystemLogKind(params.kind),
      tenantId: params.tenantId ?? null,
      template: params.template,
      toEmail: cleanTo,
      status: "FAILED",
      sentAt: null,
      error: errMsg,
      idempotencyKey: logKey,
      createdAt: nowIso,
    });

    return {
      success: false,
      misconfiguredError: errMsg,
      result: {
        success: false,
        errorMessage: errMsg,
        errorCategory: "INVALID_CONFIG",
        provider: routed.credentials.providerType,
        fromDomain: routed.credentials.fromDomain,
      },
    };
  }

  const mailOptions: SendEmailOptions = {
    to: cleanTo,
    fromName: routed.from.name,
    fromEmail: routed.from.email,
    replyTo: routed.from.replyTo || undefined,
    subject: params.subject,
    html: params.html,
    text: params.text,
    attachments: params.attachments,
  };

  const defaultDelays =
    params.kind === "SYSTEM_CRITICAL"
      ? process.env.NODE_ENV === "test"
        ? [0, 0, 0]
        : [0, 1000, 3000]
      : [0];
  const delays = params.retryDelaysMs && params.retryDelaysMs.length > 0
    ? params.retryDelaysMs
    : defaultDelays;

  let lastResult: SendEmailResult = {
    success: false,
    errorMessage: "Chưa thực hiện gửi email",
    provider: routed.credentials.providerType,
    fromDomain: routed.credentials.fromDomain,
  };

  for (let idx = 0; idx < delays.length; idx++) {
    if (delays[idx] > 0) {
      await sleep(delays[idx]);
    }
    try {
      lastResult = params.customSenderOverride
        ? await params.customSenderOverride(mailOptions, routed.credentials)
        : await sendEmailWithProvider(mailOptions, routed.credentials);
    } catch (err: any) {
      lastResult = {
        success: false,
        errorMessage: err?.message || "Lỗi gửi email hệ thống",
        provider: routed.credentials.providerType,
        fromDomain: routed.credentials.fromDomain,
      };
    }

    if (lastResult.success) break;

    if (
      lastResult.errorCategory === "INVALID_CONFIG" ||
      lastResult.errorCategory === "SSRF_BLOCKED" ||
      lastResult.errorCategory === "TLS_REQUIRED"
    ) {
      break;
    }
  }

  const nowIso = new Date().toISOString();
  const status = lastResult.success ? "SENT" : "FAILED";
  const logKey =
    params.idempotencyKey || `${params.template}:${cleanTo}:${crypto.randomUUID()}`;

  await writeSystemEmailLog({
    kind: toSystemLogKind(params.kind),
    tenantId: params.tenantId ?? null,
    template: params.template,
    toEmail: cleanTo,
    status,
    providerMessageId: lastResult.messageId ?? null,
    sentAt: lastResult.success ? nowIso : null,
    error: lastResult.success ? null : lastResult.errorMessage || "Lỗi gửi email hệ thống",
    idempotencyKey: logKey,
    createdAt: nowIso,
  });

  return {
    success: lastResult.success,
    result: lastResult,
  };
}

/**
 * Sends a SYSTEM_NOTICE alert strictly via Identity 1 (`SYSTEM`) to all active ADMIN users
 * of a tenant, honoring an optional dedupe prefix so fallback/degraded alerts never spam (E-11..E-13).
 */
export async function dispatchTenantAdminsNotice(params: {
  tenantId: string;
  template: string;
  subject: string;
  html: string;
  text: string;
  dedupeKeyPrefix?: string;
}): Promise<number> {
  let admins: Array<{ id: string; email: string }> = [];
  try {
    admins = await db
      .select({ id: schema.users.id, email: schema.users.email })
      .from(schema.users)
      .where(
        and(
          eq(schema.users.tenantId, params.tenantId),
          eq(schema.users.role, "ADMIN"),
          eq(schema.users.isActive, true)
        )
      );
  } catch {
    return 0;
  }

  let notified = 0;
  for (const admin of admins) {
    if (!admin.email || !admin.email.includes("@")) continue;
    const cleanEmail = admin.email.trim().toLowerCase();
    const idempotencyKey = params.dedupeKeyPrefix
      ? `${params.dedupeKeyPrefix}:${admin.id}`
      : `${params.template}:${params.tenantId}:${admin.id}:${crypto.randomUUID()}`;

    if (params.dedupeKeyPrefix) {
      const existing = await db
        .select({ id: schema.systemEmailLogs.id })
        .from(schema.systemEmailLogs)
        .where(eq(schema.systemEmailLogs.idempotencyKey, idempotencyKey))
        .limit(1)
        .catch(() => []);
      if (existing.length > 0) continue;
    }

    await dispatchSystemEmail({
      kind: "SYSTEM_NOTICE",
      template: params.template,
      tenantId: params.tenantId,
      toEmail: cleanEmail,
      subject: params.subject,
      html: params.html,
      text: params.text,
      idempotencyKey,
    }).catch(() => {});
    notified += 1;
  }
  return notified;
}
