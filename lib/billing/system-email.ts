import { and, desc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { nowIso } from "./clock";
import { planDisplayName } from "./plan-catalog";
import { formatVnd, formatVietnamDateTime, renderOrderReceiptPdfBuffer } from "./receipt";
import { trackServerEvent } from "./tracking";
import { escapeHtml } from "@/lib/email/composer";
import { resolveEmailSettings, sendEmailWithProvider } from "@/lib/email/service";
import { enqueueJob } from "@/lib/jobs/queue";
import { logAudit } from "@/lib/audit/log";
import type { EmailAttachment, EmailSettingsResolved, SendEmailOptions, SendEmailResult } from "@/lib/email/types";

export type SystemBillingEmailTemplate =
  | "PAYMENT_RECEIPT"
  | "HELD_FUNDS_NOTICE"
  | "LATE_PAYMENT_NOTICE";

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

  const subject = `[Picity Check-in] Xác nhận thanh toán đơn ${params.orderDisplayCode}`;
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
        <p style="margin-top:20px;color:#475569;font-size:13px;">Trân trọng,<br/>Đội ngũ Picity Check-in</p>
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
    ? `[Picity Check-in] Đã nhận khoản chuyển khoản sau khi đơn ${params.orderDisplayCode} hết hạn`
    : `[Picity Check-in] Thông báo tạm giữ khoản thanh toán một phần cho đơn ${params.orderDisplayCode}`;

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
        <p style="margin-top:20px;color:#475569;font-size:13px;">Trân trọng,<br/>Đội ngũ Picity Check-in</p>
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
    const res = await enqueueJob({
      tenantId: payload.tenantId,
      type: "SEND_EMAIL",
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

  const [order] = await db
    .select()
    .from(schema.orders)
    .where(and(eq(schema.orders.id, orderId), eq(schema.orders.tenantId, tenantId)))
    .limit(1);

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

    const methodLabel =
      latestPayment?.kind === "PROMO_FREE"
        ? "Miễn phí 100% (mã khuyến mãi)"
        : order.status === "PAID_MANUAL"
          ? "Xác nhận thanh toán thủ công"
          : "payOS — Chuyển khoản QR";

    const paidAtIso = order.paidAt || latestPayment?.paidAt || nowIso();
    const pdfBuffer = await renderOrderReceiptPdfBuffer({
      orderDisplayCode: order.orderDisplayCode,
      kind: order.kind as "SUBSCRIPTION" | "EVENT",
      plan: order.plan,
      cycle: order.cycle,
      eventName,
      validFrom: subRow?.startedAt || tenant.planStartedAt || paidAtIso,
      validUntil:
        order.kind === "EVENT"
          ? order.validUntil
          : subRow?.expiresAt || tenant.planExpiresAt || paidAtIso,
      tenantName: tenant.name,
      tenantEmail: toEmail || tenant.contactEmail,
      originalAmountVnd: order.originalAmountVnd,
      upgradeCreditVnd: order.upgradeCreditVnd,
      discountAmountVnd: order.discountAmountVnd,
      amountVnd: order.amountVnd,
      paidAmount: order.paidAmount,
      paidAt: paidAtIso,
      paymentMethodLabel: methodLabel,
      bankRef: rawPayload.bankRef || latestPayment?.bankRef || null,
    });

    attachments.push({
      filename: `bien-nhan-${order.orderDisplayCode}.pdf`,
      content: pdfBuffer,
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
      template,
      tenantName: tenant.name,
      orderDisplayCode: order.orderDisplayCode,
      receivedAmountVnd: Number(rawPayload.paidAmountVnd ?? order.paidAmount ?? 0),
      bankRef: rawPayload.bankRef || null,
    });
    subject = content.subject;
    html = content.html;
    text = content.text;
  }

  // Always resolve SYSTEM SMTP/transport (never tenant SMTP, §11)
  const settings = await resolveEmailSettings(null);
  const sendOpts: SendEmailOptions = {
    to: toEmail,
    fromName: settings.fromName,
    fromEmail: settings.fromEmail,
    replyTo: settings.replyTo || undefined,
    subject,
    html,
    text,
    attachments: attachments.length > 0 ? attachments : undefined,
  };

  let sendResult: SendEmailResult;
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

  const timestampIso = nowIso();
  const status = sendResult.success ? "SENT" : "FAILED";

  await db
    .insert(schema.systemEmailLogs)
    .values({
      scope: "SYSTEM",
      template,
      toEmail,
      status,
      sentAt: sendResult.success ? timestampIso : null,
      error: sendResult.success ? null : sendResult.errorMessage || "Lỗi gửi email",
      idempotencyKey,
      createdAt: timestampIso,
    })
    .onConflictDoUpdate({
      target: schema.systemEmailLogs.idempotencyKey,
      set: {
        status,
        sentAt: sendResult.success ? timestampIso : null,
        error: sendResult.success ? null : sendResult.errorMessage || "Lỗi gửi email",
      },
    });

  if (!sendResult.success) {
    await logAudit({
      tenantId,
      action: "billing.system_email_failed",
      entityType: "order",
      entityId: orderId,
      detail: {
        template,
        idempotencyKey,
        error: sendResult.errorMessage || "Send failed",
      },
    });
    return { status: "FAILED", error: sendResult.errorMessage || "Lỗi gửi email hệ thống" };
  }

  return { status: "SUCCEEDED" };
}
