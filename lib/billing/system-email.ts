import { and, desc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { nowIso } from "./clock";
import { planDisplayName } from "./plan-catalog";
import { formatVnd, formatVietnamDateTime, buildOrderReceiptPdfFromRecords } from "./receipt";
import { trackServerEvent } from "./tracking";
import { escapeHtml } from "@/lib/email/composer";
import { resolveEmailRoute, sendEmailWithProvider } from "@/lib/email/service";
import { checkEmailSuppressed } from "@/lib/email/suppressions";
import { enqueueJob } from "@/lib/jobs/queue";
import {
  JOB_PRIORITY_EVENT,
  JOB_PRIORITY_SYSTEM_CRITICAL,
  JOB_PRIORITY_SYSTEM_NOTICE,
} from "@/lib/jobs/priorities";
import { logAudit } from "@/lib/audit/log";
import type { EmailAttachment, EmailDeliveryKind, EmailSettingsResolved, SendEmailOptions, SendEmailResult } from "@/lib/email/types";

export function classifySystemBillingTemplateKind(template: SystemBillingEmailTemplate): EmailDeliveryKind {
  switch (template) {
    case "PAYMENT_RECEIPT":
    case "HELD_FUNDS_NOTICE":
    case "LATE_PAYMENT_NOTICE":
    case "REFUND_COMPLETED":
      return "SYSTEM_CRITICAL";
    default:
      return "SYSTEM_NOTICE";
  }
}

export type SystemBillingEmailTemplate =
  | "PAYMENT_RECEIPT"
  | "HELD_FUNDS_NOTICE"
  | "LATE_PAYMENT_NOTICE"
  | "TRIAL_REMINDER_4D"
  | "TRIAL_REMINDER_1D"
  | "TRIAL_REMINDER_LAST"
  | "TRIAL_EXPIRED_FREE"
  | "PLAN_EXPIRY_7D"
  | "PLAN_EXPIRY_1D"
  | "GRACE_DAY_0"
  | "GRACE_DAY_5"
  | "GRACE_DAY_7"
  | "EVENT_REMINDER_3D"
  | "EVENT_SHORT_REPORT"
  | "REFUND_COMPLETED"
  | "FEATURE_GRANT_REVOKED";

export interface SystemEmailSenderAdapter {
  sendEmail(settings: EmailSettingsResolved, options: SendEmailOptions): Promise<SendEmailResult>;
}

let systemEmailAdapterOverride: SystemEmailSenderAdapter | null = null;

export function setSystemEmailAdapterForTests(adapter: SystemEmailSenderAdapter | null): void {
  systemEmailAdapterOverride = adapter;
}

export interface EnqueueSystemEmailPayload {
  scope: "SYSTEM";
  jobKind?: "EMAIL" | "GA4_CONVERSION";
  template?: SystemBillingEmailTemplate;
  tenantId: string;
  orderId: string;
  toEmail: string;
  idempotencyKey: string;
  bankRef?: string | null;
  paidAmountVnd?: number;
  ga4Params?: Record<string, string | number | null | undefined>;
}

function buildPaymentReceiptHtml(params: {
  tenantName: string;
  orderDisplayCode: string;
  serviceLabel: string;
  amountVnd: number;
  paidAmount: number;
  paidAt: string;
}): { subject: string; html: string; text: string } {
  const safeTenant = escapeHtml(params.tenantName);
  const safeCode = escapeHtml(params.orderDisplayCode);
  const safeService = escapeHtml(params.serviceLabel);
  const paidDateLabel = escapeHtml(formatVietnamDateTime(params.paidAt));
  const amountLabel = escapeHtml(formatVnd(params.paidAmount));

  const subject = `[Check-in sự kiện] Xác nhận thanh toán đơn ${params.orderDisplayCode}`;
  const html = `
    <div style="font-family:'Be Vietnam Pro',Arial,sans-serif;max-width:600px;margin:0 auto;color:#0f172a;line-height:1.6;">
      <div style="background:#0A2969;color:#ffffff;padding:20px 24px;border-radius:12px 12px 0 0;">
        <h2 style="margin:0;font-size:18px;">Xác nhận thanh toán thành công</h2>
      </div>
      <div style="border:1px solid #e2e8f0;border-top:none;padding:24px;border-radius:0 0 12px 12px;background:#ffffff;">
        <p>Kính gửi <strong>${safeTenant}</strong>,</p>
        <p>Hệ thống đã ghi nhận thanh toán thành công cho đơn <strong>${safeCode}</strong>:</p>
        <ul style="padding-left:18px;">
          <li>Dịch vụ: <strong>${safeService}</strong></li>
          <li>Số tiền đã thanh toán: <strong>${amountLabel}</strong></li>
          <li>Thời điểm ghi nhận: ${paidDateLabel}</li>
        </ul>
        <p>Biên nhận thanh toán bản PDF được đính kèm trong email này để Quý khách lưu trữ. (Đây là biên nhận xác nhận thanh toán dịch vụ — không phải hoá đơn giá trị gia tăng.)</p>
        <p style="margin-top:20px;color:#475569;font-size:13px;">Trân trọng,<br/>Đội ngũ Check-in sự kiện</p>
      </div>
    </div>
  `.trim();
  const text = `Xác nhận thanh toán thành công đơn ${params.orderDisplayCode}. Dịch vụ: ${params.serviceLabel}. Số tiền: ${formatVnd(params.paidAmount)}. Thời điểm: ${formatVietnamDateTime(params.paidAt)}.`;

  return { subject, html, text };
}

function buildHeldOrLateFundsHtml(params: {
  template: "HELD_FUNDS_NOTICE" | "LATE_PAYMENT_NOTICE";
  tenantName: string;
  orderDisplayCode: string;
  receivedAmountVnd: number;
  bankRef?: string | null;
}): { subject: string; html: string; text: string } {
  const safeTenant = escapeHtml(params.tenantName);
  const safeCode = escapeHtml(params.orderDisplayCode);
  const amountLabel = escapeHtml(formatVnd(params.receivedAmountVnd));
  const refLabel = params.bankRef ? escapeHtml(params.bankRef) : "Đang cập nhật";
  const isLate = params.template === "LATE_PAYMENT_NOTICE";

  const subject = isLate
    ? `[Check-in sự kiện] Đã nhận khoản chuyển khoản sau khi đơn ${params.orderDisplayCode} hết hạn`
    : `[Check-in sự kiện] Thông báo tạm giữ khoản thanh toán một phần cho đơn ${params.orderDisplayCode}`;

  const intro = isLate
    ? `Hệ thống ghi nhận khoản chuyển khoản <strong>${amountLabel}</strong> (mã tham chiếu: <strong>${refLabel}</strong>) gửi tới sau khi đơn <strong>${safeCode}</strong> đã hết hạn thanh toán 15 phút.`
    : `Đơn <strong>${safeCode}</strong> đã hết thời hạn thanh toán nhưng chưa đủ tổng số tiền, hiện hệ thống đang tạm giữ khoản tiền <strong>${amountLabel}</strong> đã nhận.`;

  const html = `
    <div style="font-family:'Be Vietnam Pro',Arial,sans-serif;max-width:600px;margin:0 auto;color:#0f172a;line-height:1.6;">
      <div style="background:#0A2969;color:#ffffff;padding:20px 24px;border-radius:12px 12px 0 0;">
        <h2 style="margin:0;font-size:18px;">Thông báo đối soát khoản thanh toán</h2>
      </div>
      <div style="border:1px solid #e2e8f0;border-top:none;padding:24px;border-radius:0 0 12px 12px;background:#ffffff;">
        <p>Kính gửi <strong>${safeTenant}</strong>,</p>
        <p>${intro}</p>
        <p>Số tiền này đã được ghi nhận an toàn vào danh sách chờ đối soát của hệ thống. Bộ phận quản trị sẽ kiểm tra và hỗ trợ áp dụng vào đơn mới hoặc hoàn trả theo yêu cầu của Quý khách trong thời gian sớm nhất.</p>
        <p>Quý khách vui lòng phản hồi email này hoặc liên hệ bộ phận hỗ trợ nếu cần xử lý gấp kèm mã đơn <strong>${safeCode}</strong>.</p>
        <p style="margin-top:20px;color:#475569;font-size:13px;">Trân trọng,<br/>Đội ngũ Check-in sự kiện</p>
      </div>
    </div>
  `.trim();

  const text = `${isLate ? "Đã nhận chuyển khoản muộn" : "Đang tạm giữ thanh toán một phần"} ${formatVnd(params.receivedAmountVnd)} cho đơn ${params.orderDisplayCode}. Bộ phận hỗ trợ sẽ đối soát để áp dụng đơn mới hoặc hoàn trả.`;
  return { subject, html, text };
}

/**
 * Enqueues a SYSTEM-scope billing email or GA4 retry into `jobs` (§11, P2-24, P2-31).
 * Never throws out to caller — failures stay isolated from core order activation.
 */
export async function enqueueSystemBillingEmail(
  payload: EnqueueSystemEmailPayload
): Promise<{ jobId: string | null; isDuplicate: boolean }> {
  try {
    const priority =
      payload.jobKind === "GA4_CONVERSION"
        ? JOB_PRIORITY_EVENT
        : payload.template &&
            classifySystemBillingTemplateKind(payload.template) === "SYSTEM_CRITICAL"
          ? JOB_PRIORITY_SYSTEM_CRITICAL
          : JOB_PRIORITY_SYSTEM_NOTICE;

    const res = await enqueueJob({
      tenantId: payload.tenantId,
      type: "SEND_EMAIL",
      priority,
      payload,
      dedupeKey: payload.idempotencyKey,
    });
    return { jobId: res.jobId, isDuplicate: res.isDuplicate };
  } catch {
    return { jobId: null, isDuplicate: false };
  }
}

/**
 * Processes a `SEND_EMAIL` job whose payload has `scope === "SYSTEM"`.
 * Logs status strictly into `system_email_logs` (never into event `email_logs`, §11).
 */
export async function processSystemBillingJob(rawPayload: Record<string, any>): Promise<{
  status: "SUCCEEDED" | "FAILED";
  error?: string;
}> {
  if (rawPayload.jobKind === "GA4_CONVERSION") {
    const orderId = String(rawPayload.orderId || "");
    const tenantId = String(rawPayload.tenantId || "");
    if (!orderId || !tenantId) {
      return { status: "FAILED", error: "Missing orderId/tenantId for GA4 conversion" };
    }
    const [orderRow] = await db
      .select({
        id: schema.orders.id,
        conversionSent: schema.orders.conversionSent,
      })
      .from(schema.orders)
      .where(eq(schema.orders.id, orderId))
      .limit(1);

    if (orderRow?.conversionSent) {
      return { status: "SUCCEEDED" };
    }

    const res = await trackServerEvent({
      name: "payment_success",
      clientId: tenantId,
      params: rawPayload.ga4Params || undefined,
    });
    if (!res.sent) {
      return { status: "FAILED", error: "GA4 Measurement Protocol delivery failed" };
    }

    await db
      .update(schema.orders)
      .set({ conversionSent: true, updatedAt: nowIso() })
      .where(eq(schema.orders.id, orderId));
    return { status: "SUCCEEDED" };
  }

  const template = rawPayload.template as SystemBillingEmailTemplate;
  const orderId = String(rawPayload.orderId || "");
  const tenantId = String(rawPayload.tenantId || "");
  const toEmail = String(rawPayload.toEmail || "").trim();
  const idempotencyKey = String(rawPayload.idempotencyKey || `${template}:${orderId}`);

  if (!template || !orderId || !toEmail) {
    return { status: "FAILED", error: "Missing required system email fields" };
  }

  // Dedupe guard against system_email_logs
  const [existingLog] = await db
    .select({ id: schema.systemEmailLogs.id, status: schema.systemEmailLogs.status })
    .from(schema.systemEmailLogs)
    .where(eq(schema.systemEmailLogs.idempotencyKey, idempotencyKey))
    .limit(1);

  if (existingLog && existingLog.status === "SENT") {
    return { status: "SUCCEEDED" };
  }

  const [tenant] = await db
    .select({
      id: schema.tenants.id,
      name: schema.tenants.name,
      contactEmail: schema.tenants.contactEmail,
      planStartedAt: schema.tenants.planStartedAt,
      planExpiresAt: schema.tenants.planExpiresAt,
    })
    .from(schema.tenants)
    .where(eq(schema.tenants.id, tenantId))
    .limit(1);

  if (
    template !== "PAYMENT_RECEIPT" &&
    template !== "HELD_FUNDS_NOTICE" &&
    template !== "LATE_PAYMENT_NOTICE"
  ) {
    if (!tenant) {
      return { status: "FAILED", error: "Tenant not found for system email" };
    }
    return await sendSystemBillingNotification({
      template,
      tenantId,
      toEmail,
      tenantName: tenant.name,
      idempotencyKey,
      orderDisplayCode: rawPayload.orderDisplayCode,
      daysRemaining: rawPayload.daysRemaining,
      planDisplayLabel: rawPayload.planDisplayLabel,
      expiresAtIso: rawPayload.expiresAtIso,
      eventName: rawPayload.eventName,
      amountVnd: rawPayload.amountVnd,
      refundRef: rawPayload.refundRef,
      featureLabel: rawPayload.featureLabel,
      revokeReason: rawPayload.revokeReason,
    });
  }

  const [order] = await db
    .select()
    .from(schema.orders)
    .where(and(eq(schema.orders.id, orderId), eq(schema.orders.tenantId, tenantId)))
    .limit(1);

  if (!order || !tenant) {
    return { status: "FAILED", error: "Order or tenant not found for system email" };
  }

  let subject = "";
  let html = "";
  let text = "";
  const attachments: EmailAttachment[] = [];

  if (template === "PAYMENT_RECEIPT") {
    let eventName: string | null = null;
    if (order.kind === "EVENT" && order.eventId) {
      const [ev] = await db
        .select({ name: schema.events.name })
        .from(schema.events)
        .where(eq(schema.events.id, order.eventId))
        .limit(1);
      eventName = ev?.name || null;
    }

    const [latestPayment] = await db
      .select()
      .from(schema.payments)
      .where(eq(schema.payments.orderId, order.id))
      .orderBy(desc(schema.payments.paidAt))
      .limit(1);

    const [subRow] =
      order.kind === "SUBSCRIPTION"
        ? await db
            .select()
            .from(schema.subscriptions)
            .where(eq(schema.subscriptions.orderId, order.id))
            .limit(1)
        : [undefined];

    const serviceLabel =
      order.kind === "EVENT"
        ? `Gói lẻ 1 sự kiện${eventName ? ` — ${eventName}` : ""}`
        : `Gói ${planDisplayName(order.plan)} (${order.cycle === "YEARLY" ? "1 năm" : "1 tháng"})`;

    const receiptPdf = await buildOrderReceiptPdfFromRecords({
      order,
      tenant,
      eventName,
      latestPayment,
      subscription: subRow || null,
      toEmail,
      bankRefOverride: rawPayload.bankRef || latestPayment?.bankRef || null,
    });
    const paidAtIso = receiptPdf.paidAtIso;

    attachments.push({
      filename: receiptPdf.filename,
      content: receiptPdf.buffer,
      contentType: "application/pdf",
      disposition: "attachment",
    });

    const content = buildPaymentReceiptHtml({
      tenantName: tenant.name,
      orderDisplayCode: order.orderDisplayCode,
      serviceLabel,
      amountVnd: order.amountVnd,
      paidAmount: order.paidAmount,
      paidAt: paidAtIso,
    });
    subject = content.subject;
    html = content.html;
    text = content.text;
  } else {
    const content = buildHeldOrLateFundsHtml({
      template: template as "HELD_FUNDS_NOTICE" | "LATE_PAYMENT_NOTICE",
      tenantName: tenant.name,
      orderDisplayCode: order.orderDisplayCode,
      receivedAmountVnd: Number(rawPayload.paidAmountVnd ?? order.paidAmount ?? 0),
      bankRef: rawPayload.bankRef || null,
    });
    subject = content.subject;
    html = content.html;
    text = content.text;
  }

  return await deliverAndLogSystemEmail({
    template,
    tenantId,
    entityType: "order",
    entityId: orderId,
    toEmail,
    subject,
    html,
    text,
    attachments,
    idempotencyKey,
  });
}

async function deliverAndLogSystemEmail(params: {
  template: SystemBillingEmailTemplate;
  tenantId: string | null;
  entityType: string;
  entityId: string;
  toEmail: string;
  subject: string;
  html: string;
  text: string;
  attachments?: EmailAttachment[];
  idempotencyKey: string;
}): Promise<{ status: "SUCCEEDED" | "FAILED"; skipped?: boolean; error?: string }> {
  const [existingLog] = await db
    .select({ id: schema.systemEmailLogs.id, status: schema.systemEmailLogs.status })
    .from(schema.systemEmailLogs)
    .where(eq(schema.systemEmailLogs.idempotencyKey, params.idempotencyKey))
    .limit(1);

  if (existingLog && existingLog.status === "SENT") {
    return { status: "SUCCEEDED", skipped: true };
  }

  const semanticKind = classifySystemBillingTemplateKind(params.template);
  const logKind: "CRITICAL" | "NOTICE" =
    semanticKind === "SYSTEM_CRITICAL" ? "CRITICAL" : "NOTICE";

  const suppressed = await checkEmailSuppressed(params.toEmail, params.tenantId, {
    deliveryKind: semanticKind,
  });
  if (suppressed.suppressed) {
    const supMsg = `Địa chỉ nằm trong danh sách loại trừ (${suppressed.reason || "SUPPRESSED"})`;
    const ts = nowIso();
    await db
      .insert(schema.systemEmailLogs)
      .values({
        scope: "SYSTEM",
        kind: logKind,
        route: "SYSTEM",
        tenantId: params.tenantId,
        template: params.template,
        toEmail: params.toEmail,
        status: "FAILED",
        sentAt: null,
        error: supMsg,
        idempotencyKey: params.idempotencyKey,
        createdAt: ts,
      })
      .onConflictDoUpdate({
        target: schema.systemEmailLogs.idempotencyKey,
        set: { status: "FAILED", error: supMsg },
      });
    return { status: "FAILED", error: supMsg };
  }

  // Always route through single resolveEmailRoute (SYSTEM identity, ignoring tenant custom email, E-01)
  const routed = await resolveEmailRoute(semanticKind, null, null);
  const settings = routed.credentials;
  const sendOpts: SendEmailOptions = {
    to: params.toEmail,
    fromName: routed.from.name,
    fromEmail: routed.from.email,
    replyTo: routed.from.replyTo || undefined,
    subject: params.subject,
    html: params.html,
    text: params.text,
    attachments: params.attachments && params.attachments.length > 0 ? params.attachments : undefined,
  };

  let sendResult: SendEmailResult;
  if (routed.misconfiguredError && !systemEmailAdapterOverride) {
    sendResult = {
      success: false,
      errorMessage: routed.misconfiguredError,
      errorCategory: "INVALID_CONFIG",
      provider: settings.providerType,
      fromDomain: settings.fromDomain,
    };
  } else {
    try {
      sendResult = systemEmailAdapterOverride
        ? await systemEmailAdapterOverride.sendEmail(settings, sendOpts)
        : await sendEmailWithProvider(sendOpts, settings);
    } catch (err: any) {
      sendResult = {
        success: false,
        errorMessage: err?.message || "Lỗi gửi email hệ thống",
        provider: settings.providerType,
        fromDomain: settings.fromDomain,
      };
    }
  }

  const timestampIso = nowIso();
  const status = sendResult.success ? "SENT" : "FAILED";

  await db
    .insert(schema.systemEmailLogs)
    .values({
      scope: "SYSTEM",
      kind: logKind,
      route: "SYSTEM",
      tenantId: params.tenantId,
      template: params.template,
      toEmail: params.toEmail,
      status,
      providerMessageId: sendResult.messageId ?? null,
      sentAt: sendResult.success ? timestampIso : null,
      error: sendResult.success ? null : sendResult.errorMessage || "Lỗi gửi email",
      idempotencyKey: params.idempotencyKey,
      createdAt: timestampIso,
    })
    .onConflictDoUpdate({
      target: schema.systemEmailLogs.idempotencyKey,
      set: {
        status,
        providerMessageId: sendResult.messageId ?? null,
        sentAt: sendResult.success ? timestampIso : null,
        error: sendResult.success ? null : sendResult.errorMessage || "Lỗi gửi email",
      },
    });

  if (!sendResult.success) {
    await logAudit({
      tenantId: params.tenantId,
      action: "billing.system_email_failed",
      entityType: params.entityType,
      entityId: params.entityId,
      detail: {
        template: params.template,
        idempotencyKey: params.idempotencyKey,
        error: sendResult.errorMessage || "Send failed",
      },
    });
    return { status: "FAILED", error: sendResult.errorMessage || "Lỗi gửi email hệ thống" };
  }

  return { status: "SUCCEEDED" };
}

function wrapSystemEmailShell(title: string, bodyHtml: string): string {
  return `
    <div style="font-family:'Be Vietnam Pro',Arial,sans-serif;max-width:600px;margin:0 auto;color:#0f172a;line-height:1.6;">
      <div style="background:#0A2969;color:#ffffff;padding:20px 24px;border-radius:12px 12px 0 0;">
        <h2 style="margin:0;font-size:18px;">${escapeHtml(title)}</h2>
      </div>
      <div style="border:1px solid #e2e8f0;border-top:none;padding:24px;border-radius:0 0 12px 12px;background:#ffffff;">
        ${bodyHtml}
        <p style="margin-top:20px;color:#475569;font-size:13px;">Trân trọng,<br/>Đội ngũ Check-in sự kiện</p>
      </div>
    </div>
  `.trim();
}

export interface SendSystemBillingNotificationInput {
  template: Exclude<
    SystemBillingEmailTemplate,
    "PAYMENT_RECEIPT" | "HELD_FUNDS_NOTICE" | "LATE_PAYMENT_NOTICE"
  >;
  tenantId: string;
  toEmail: string;
  tenantName: string;
  idempotencyKey: string;
  entityType?: string;
  entityId?: string;
  daysRemaining?: number;
  planDisplayLabel?: string;
  expiresAtIso?: string | null;
  eventName?: string | null;
  registeredCount?: number;
  checkedInCount?: number;
  attendanceRatePct?: number | null;
  orderDisplayCode?: string | null;
  amountVnd?: number;
  refundRef?: string | null;
  completedAtIso?: string | null;
  featureLabel?: string | null;
  revokeReason?: string | null;
  upgradeUrl?: string;
}

/**
 * Renders and sends SYSTEM-scope lifecycle, reminder, post-event report, refund, or grant-revoke notifications (§5.6, §7.2, §7.6, §11).
 * Logged strictly to `system_email_logs` with idempotency dedupe.
 */
export async function sendSystemBillingNotification(
  input: SendSystemBillingNotificationInput
): Promise<{ status: "SUCCEEDED" | "FAILED"; skipped?: boolean; error?: string }> {
  const safeTenant = escapeHtml(input.tenantName);
  const safePlan = escapeHtml(input.planDisplayLabel || "Gói dịch vụ");
  const safeUpgradeUrl = escapeHtml(input.upgradeUrl || "/checkout");
  const days = Math.max(0, Math.round(input.daysRemaining ?? 0));
  const expLabel = escapeHtml(formatVietnamDateTime(input.expiresAtIso));

  let subject = "[Check-in sự kiện] Thông báo tài khoản";
  let title = "Thông báo từ Check-in sự kiện";
  let bodyHtml = "";
  let text = "";

  switch (input.template) {
    case "TRIAL_REMINDER_4D":
    case "TRIAL_REMINDER_1D":
    case "TRIAL_REMINDER_LAST": {
      const timeDesc =
        input.template === "TRIAL_REMINDER_LAST"
          ? "hôm nay là ngày cuối cùng"
          : `còn ${days} ngày`;
      subject = `[Check-in sự kiện] Gói dùng thử của bạn ${timeDesc}`;
      title = "Nhắc gia hạn dùng thử";
      bodyHtml = `
        <p>Kính gửi <strong>${safeTenant}</strong>,</p>
        <p>Thời gian dùng thử miễn phí của tổ chức <strong>${safeTenant}</strong> ${escapeHtml(timeDesc)} (hết hạn lúc ${expLabel}).</p>
        <p>Khi hết dùng thử, tài khoản sẽ chuyển về gói <strong>Miễn phí</strong> (dữ liệu sự kiện đã tạo vẫn được giữ nguyên). Bạn có thể nâng cấp gói tháng hoặc gói lẻ sự kiện bất kỳ lúc nào tại <a href="${safeUpgradeUrl}">trang thanh toán</a>.</p>
      `;
      text = `Gói dùng thử của ${input.tenantName} ${timeDesc} (${formatVietnamDateTime(input.expiresAtIso)}).`;
      break;
    }
    case "TRIAL_EXPIRED_FREE": {
      subject = "[Check-in sự kiện] Tài khoản của bạn đã chuyển sang gói Miễn phí";
      title = "Thông báo kết thúc thời gian dùng thử";
      bodyHtml = `
        <p>Kính gửi <strong>${safeTenant}</strong>,</p>
        <p>Gói dùng thử miễn phí đã kết thúc và tài khoản đã tự động chuyển về gói <strong>Miễn phí</strong>.</p>
        <p>Toàn bộ dữ liệu sự kiện và danh sách khách của bạn vẫn an toàn. Nâng cấp ngay khi bạn cần tổ chức thêm sự kiện lớn hoặc mở rộng số lượng khách.</p>
      `;
      text = `Gói dùng thử của ${input.tenantName} đã chuyển về gói Miễn phí.`;
      break;
    }
    case "PLAN_EXPIRY_7D":
    case "PLAN_EXPIRY_1D": {
      subject = `[Check-in sự kiện] ${input.planDisplayLabel || "Gói dịch vụ"} sắp hết hạn (còn ${days} ngày)`;
      title = "Nhắc gia hạn gói dịch vụ";
      bodyHtml = `
        <p>Kính gửi <strong>${safeTenant}</strong>,</p>
        <p><strong>${safePlan}</strong> của Quý khách sẽ hết hạn vào lúc ${expLabel} (còn ${days} ngày).</p>
        <p>Quý khách có thể gia hạn sớm ngay bây giờ — toàn bộ số ngày còn lại của kỳ hiện tại sẽ được cộng dồn vào chu kỳ mới.</p>
      `;
      text = `${input.planDisplayLabel || "Gói dịch vụ"} của ${input.tenantName} hết hạn sau ${days} ngày (${formatVietnamDateTime(input.expiresAtIso)}).`;
      break;
    }
    case "GRACE_DAY_0":
    case "GRACE_DAY_5": {
      const graceNote =
        input.template === "GRACE_DAY_5"
          ? "chỉ còn khoảng 2 ngày gia hạn thêm"
          : "đã bước vào thời gian ân hạn 7 ngày";
      subject = `[Check-in sự kiện] Gói dịch vụ đã hết hạn — ${input.template === "GRACE_DAY_5" ? "sắp kết thúc ân hạn" : "đang trong thời gian ân hạn"}`;
      title = "Thông báo gia hạn gói dịch vụ";
      bodyHtml = `
        <p>Kính gửi <strong>${safeTenant}</strong>,</p>
        <p><strong>${safePlan}</strong> đã hết hạn (${expLabel}) và hiện ${escapeHtml(graceNote)}.</p>
        <p>Các sự kiện đang mở và hoạt động check-in vẫn diễn ra bình thường. Quý khách vui lòng gia hạn để không gián đoạn việc tạo mới sự kiện khi hết ân hạn.</p>
      `;
      text = `${input.planDisplayLabel || "Gói dịch vụ"} của ${input.tenantName} ${graceNote}.`;
      break;
    }
    case "GRACE_DAY_7": {
      subject = "[Check-in sự kiện] Tài khoản đã chuyển sang gói Miễn phí";
      title = "Kết thúc thời gian ân hạn gói dịch vụ";
      bodyHtml = `
        <p>Kính gửi <strong>${safeTenant}</strong>,</p>
        <p>Thời gian ân hạn 7 ngày của <strong>${safePlan}</strong> đã kết thúc. Tài khoản hiện chuyển sang gói <strong>Miễn phí</strong>.</p>
        <p>Toàn bộ dữ liệu sự kiện, khách mời và cấu hình cũ vẫn được lưu trữ nguyên vẹn. Quý khách có thể nâng cấp lại bất kỳ lúc nào để mở lại đầy đủ quyền.</p>
      `;
      text = `Tài khoản ${input.tenantName} đã chuyển sang gói Miễn phí sau 7 ngày ân hạn.`;
      break;
    }
    case "EVENT_REMINDER_3D": {
      const safeEv = escapeHtml(input.eventName || "Sự kiện");
      subject = `[Check-in sự kiện] Gói lẻ sự kiện "${input.eventName || "Sự kiện"}" sắp hết hiệu lực`;
      title = "Nhắc hiệu lực gói lẻ sự kiện";
      bodyHtml = `
        <p>Kính gửi <strong>${safeTenant}</strong>,</p>
        <p>Hiệu lực mở rộng của gói lẻ cho sự kiện <strong>${safeEv}</strong> sẽ kết thúc lúc ${expLabel}.</p>
        <p>Dữ liệu khách và báo cáo vẫn có thể xem và xuất file bình thường sau ngày này.</p>
      `;
      text = `Gói lẻ cho sự kiện ${input.eventName || "Sự kiện"} hết hiệu lực lúc ${formatVietnamDateTime(input.expiresAtIso)}.`;
      break;
    }
    case "EVENT_SHORT_REPORT": {
      const safeEv = escapeHtml(input.eventName || "Sự kiện");
      const reg = input.registeredCount ?? 0;
      const checked = input.checkedInCount ?? 0;
      const pct = input.attendanceRatePct != null ? `${input.attendanceRatePct}%` : "—";
      subject = `[Check-in sự kiện] Tổng kết nhanh sự kiện "${input.eventName || "Sự kiện"}"`;
      title = "Báo cáo tổng kết nhanh sau sự kiện";
      bodyHtml = `
        <p>Kính gửi <strong>${safeTenant}</strong>,</p>
        <p>Sự kiện <strong>${safeEv}</strong> vừa kết thúc với các số liệu nổi bật:</p>
        <ul style="padding-left:18px;">
          <li>Khách đã đăng ký: <strong>${reg}</strong></li>
          <li>Khách đã check-in thực tế: <strong>${checked}</strong></li>
          <li>Tỉ lệ tham dự: <strong>${escapeHtml(pct)}</strong></li>
        </ul>
        <p>Nâng cấp để quản lý nhiều sự kiện hơn, nhận thêm khách và tùy chỉnh thương hiệu riêng cho doanh nghiệp.</p>
      `;
      text = `Tổng kết ${input.eventName || "Sự kiện"}: ${reg} đăng ký, ${checked} check-in (${pct}).`;
      break;
    }
    case "REFUND_COMPLETED": {
      const safeCode = escapeHtml(input.orderDisplayCode || "Giao dịch");
      const safeAmt = escapeHtml(formatVnd(input.amountVnd || 0));
      const safeRef = escapeHtml(input.refundRef || "—");
      const doneAt = escapeHtml(formatVietnamDateTime(input.completedAtIso || nowIso()));
      subject = `[Check-in sự kiện] Đã hoàn tất hoàn tiền cho ${input.orderDisplayCode || "giao dịch"}`;
      title = "Xác nhận đã hoàn tiền";
      bodyHtml = `
        <p>Kính gửi <strong>${safeTenant}</strong>,</p>
        <p>Chúng tôi đã hoàn tất chuyển hoàn khoản tiền cho yêu cầu liên quan tới <strong>${safeCode}</strong>:</p>
        <ul style="padding-left:18px;">
          <li>Số tiền đã hoàn: <strong>${safeAmt}</strong></li>
          <li>Mã tham chiếu giao dịch hoàn: <strong>${safeRef}</strong></li>
          <li>Thời điểm hoàn tất: ${doneAt}</li>
        </ul>
      `;
      text = `Đã hoàn tất hoàn tiền ${formatVnd(input.amountVnd || 0)} (${input.refundRef || "—"}).`;
      break;
    }
    case "FEATURE_GRANT_REVOKED": {
      const safeFeat = escapeHtml(input.featureLabel || "Tính năng nâng cao");
      const safeWhy = escapeHtml(input.revokeReason || "Hết thời hạn cấp bổ sung");
      subject = `[Check-in sự kiện] Thông báo thu hồi quyền dùng bổ sung: ${input.featureLabel || "Tính năng"}`;
      title = "Cập nhật quyền tính năng tài khoản";
      bodyHtml = `
        <p>Kính gửi <strong>${safeTenant}</strong>,</p>
        <p>Quyền sử dụng bổ sung tính năng <strong>${safeFeat}</strong> cho tài khoản đã được thu hồi (lý do: ${safeWhy}).</p>
        <p>Các cấu hình đã tạo vẫn được lưu giữ; Quý khách có thể nâng cấp gói dịch vụ phù hợp để tiếp tục bật tính năng này.</p>
      `;
      text = `Quyền bổ sung tính năng ${input.featureLabel || "Tính năng"} đã thu hồi: ${input.revokeReason || ""}`;
      break;
    }
  }

  return await deliverAndLogSystemEmail({
    template: input.template,
    tenantId: input.tenantId,
    entityType: input.entityType || "tenant",
    entityId: input.entityId || input.tenantId,
    toEmail: input.toEmail,
    subject,
    html: wrapSystemEmailShell(title, bodyHtml),
    text,
    idempotencyKey: input.idempotencyKey,
  });
}
