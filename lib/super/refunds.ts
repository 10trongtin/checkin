import { and, desc, eq, inArray, ne } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { now, parseBillingDate } from "@/lib/billing/clock";
import { safeDbQuery } from "@/lib/billing/safe-query";
import { sendSystemBillingNotification } from "@/lib/billing/system-email";
import {
  getSignedRefundEvidenceUrl,
  uploadRefundEvidence,
  validateRefundEvidenceBuffer,
} from "@/lib/storage";
import { getSystemSettings } from "./system-settings";
import { SuperBillingError } from "./billing";
import { logAudit } from "@/lib/audit/log";

export async function getDynamicRefundThreshold(sysSettingsOverride?: Awaited<ReturnType<typeof getSystemSettings>>): Promise<number> {
  const sys = sysSettingsOverride || (await getSystemSettings());
  const rawOps = (sys.operational || {}) as unknown as Record<string, any>;
  const val = Number(rawOps?.refundApprovalThreshold ?? rawOps?.refundApprovalThresholdVnd ?? 0);
  return Number.isFinite(val) && val > 0 ? Math.round(val) : 0;
}

/**
 * B2-23: Lists 4-step refunds, active threshold, and active Super Admin count (§7.6).
 */
export async function listSuperRefunds(statusFilter?: string | null) {
  const [refundRows, orderRows, unmatchedRows, userRows, tenantRows, sys] = await Promise.all([
    db.select().from(schema.refunds).orderBy(desc(schema.refunds.createdAt)).limit(300),
    safeDbQuery(db.select().from(schema.orders), [] as Array<typeof schema.orders.$inferSelect>),
    safeDbQuery(db.select().from(schema.unmatchedPayments), [] as Array<typeof schema.unmatchedPayments.$inferSelect>),
    db
      .select({
        id: schema.users.id,
        name: schema.users.name,
        email: schema.users.email,
        role: schema.users.role,
        isActive: schema.users.isActive,
      })
      .from(schema.users),
    safeDbQuery(db.select({ id: schema.tenants.id, name: schema.tenants.name }).from(schema.tenants), [] as Array<{ id: string; name: string }>),
    getSystemSettings(),
  ]);

  const approvalThreshold = await getDynamicRefundThreshold(sys);
  const activeSuperAdminCount = userRows.filter(
    (u) => u.role === "SUPER_ADMIN" && u.isActive
  ).length;

  const orderMap = new Map(orderRows.map((o) => [o.id, o]));
  const unmatchedMap = new Map(unmatchedRows.map((u) => [u.id, u]));
  const userMap = new Map(userRows.map((u) => [u.id, u]));
  const tenantMap = new Map(tenantRows.map((t) => [t.id, t]));

  const filtered =
    statusFilter && statusFilter !== "ALL"
      ? refundRows.filter((r) => r.status === statusFilter)
      : refundRows;

  const items = await Promise.all(
    filtered.map(async (r) => {
      const ord = r.orderId ? orderMap.get(r.orderId) : null;
      const unm = r.unmatchedPaymentId ? unmatchedMap.get(r.unmatchedPaymentId) : null;
      const resolvedTenantId = ord?.tenantId || unm?.tenantId || null;
      const evidenceSignedUrl = r.evidenceUrl
        ? await getSignedRefundEvidenceUrl(r.evidenceUrl, 300).catch(() => null)
        : null;

      return {
        ...r,
        requiresDualApproval: approvalThreshold > 0 && r.amountVnd >= approvalThreshold,
        orderDisplayCode: ord?.orderDisplayCode || null,
        orderKind: ord?.kind || null,
        tenantId: resolvedTenantId,
        tenantName: resolvedTenantId ? tenantMap.get(resolvedTenantId)?.name || null : null,
        unmatchedAmountVnd: unm?.amountVnd || null,
        unmatchedBankRef: unm?.bankRef || null,
        requestedByName: userMap.get(r.requestedBy)?.name || userMap.get(r.requestedBy)?.email || null,
        approvedByName: r.approvedBy
          ? userMap.get(r.approvedBy)?.name || userMap.get(r.approvedBy)?.email || null
          : null,
        completedByName: r.completedBy
          ? userMap.get(r.completedBy)?.name || userMap.get(r.completedBy)?.email || null
          : null,
        evidenceSignedUrl,
      };
    })
  );

  return {
    refunds: items,
    approvalThreshold,
    activeSuperAdminCount,
    singleAdminWarning: activeSuperAdminCount <= 1,
  };
}

/**
 * B2-20 Step 1: Create refund request (`REQUESTED`) for either 1 paid order OR 1 unresolved unmatched payment (§7.6).
 */
export async function createRefundRequest(params: {
  actorUserId: string;
  orderId?: string | null;
  unmatchedPaymentId?: string | null;
  amountVnd: number;
  reason: string;
  ip?: string | null;
}) {
  const orderId = params.orderId?.trim() || null;
  const unmatchedPaymentId = params.unmatchedPaymentId?.trim() || null;
  if ((orderId ? 1 : 0) + (unmatchedPaymentId ? 1 : 0) !== 1) {
    throw new SuperBillingError(
      "Mỗi yêu cầu hoàn tiền phải gắn với đúng 1 đơn hàng HOẶC 1 giao dịch chưa khớp.",
      422,
      "REFUND_TARGET_INVALID"
    );
  }

  const amountVnd = Math.round(Number(params.amountVnd || 0));
  if (!Number.isFinite(amountVnd) || amountVnd <= 0) {
    throw new SuperBillingError("Số tiền hoàn phải lớn hơn 0.", 422, "INVALID_REFUND_AMOUNT");
  }

  const cleanReason = params.reason?.trim() || "";
  if (cleanReason.length < 5) {
    throw new SuperBillingError(
      "Vui lòng nhập lý do hoàn tiền (tối thiểu 5 ký tự).",
      422,
      "REASON_REQUIRED"
    );
  }

  const currentIso = now().toISOString();
  let auditTenantId: string | null = null;

  const created = await db.transaction(async (tx) => {
    if (orderId) {
      const [order] = await tx
        .select()
        .from(schema.orders)
        .where(eq(schema.orders.id, orderId))
        .for("update")
        .limit(1);
      if (!order) {
        throw new SuperBillingError("Không tìm thấy đơn hàng.", 404, "ORDER_NOT_FOUND");
      }
      if (order.status !== "PAID" && order.status !== "PAID_MANUAL") {
        throw new SuperBillingError(
          "Chỉ có thể yêu cầu hoàn tiền cho đơn đã thanh toán (PAID / PAID_MANUAL).",
          422,
          "ORDER_NOT_REFUNDABLE"
        );
      }
      auditTenantId = order.tenantId;

      const existingRefunds = await tx
        .select({ amountVnd: schema.refunds.amountVnd, status: schema.refunds.status })
        .from(schema.refunds)
        .where(and(eq(schema.refunds.orderId, orderId), ne(schema.refunds.status, "REJECTED")));
      const committed = existingRefunds.reduce((acc, r) => acc + r.amountVnd, 0);
      const maxPaid = order.paidAmount || order.amountVnd;
      if (committed + amountVnd > maxPaid) {
        throw new SuperBillingError(
          `Tổng số tiền hoàn (${(committed + amountVnd).toLocaleString("vi-VN")} đ) vượt quá số tiền đã thu của đơn (${maxPaid.toLocaleString("vi-VN")} đ).`,
          422,
          "REFUND_EXCEEDS_PAID"
        );
      }
    } else if (unmatchedPaymentId) {
      const [unmatched] = await tx
        .select()
        .from(schema.unmatchedPayments)
        .where(eq(schema.unmatchedPayments.id, unmatchedPaymentId))
        .for("update")
        .limit(1);
      if (!unmatched) {
        throw new SuperBillingError("Không tìm thấy giao dịch chưa khớp.", 404, "UNMATCHED_NOT_FOUND");
      }
      if (unmatched.status !== "UNRESOLVED") {
        throw new SuperBillingError(
          "Giao dịch chưa khớp này đã được xử lý trước đó.",
          409,
          "ALREADY_RESOLVED"
        );
      }
      auditTenantId = unmatched.tenantId || null;

      const existingRefunds = await tx
        .select({ amountVnd: schema.refunds.amountVnd })
        .from(schema.refunds)
        .where(
          and(
            eq(schema.refunds.unmatchedPaymentId, unmatchedPaymentId),
            ne(schema.refunds.status, "REJECTED")
          )
        );
      const committed = existingRefunds.reduce((acc, r) => acc + r.amountVnd, 0);
      if (committed + amountVnd > unmatched.amountVnd) {
        throw new SuperBillingError(
          `Tổng tiền hoàn vượt quá số tiền giao dịch chưa khớp (${unmatched.amountVnd.toLocaleString("vi-VN")} đ).`,
          422,
          "REFUND_EXCEEDS_PAID"
        );
      }
    }

    const [inserted] = await tx
      .insert(schema.refunds)
      .values({
        orderId,
        unmatchedPaymentId,
        amountVnd,
        reason: cleanReason,
        status: "REQUESTED",
        requestedBy: params.actorUserId,
        requestedAt: currentIso,
        createdAt: currentIso,
      })
      .returning();

    return inserted;
  });

  await logAudit({
    tenantId: auditTenantId,
    actorUserId: params.actorUserId,
    action: "super.billing.refund.request",
    entityType: "refund",
    entityId: created.id,
    detail: { orderId, unmatchedPaymentId, amountVnd, reason: cleanReason },
    ip: params.ip,
  });

  return created;
}

/**
 * B2-21 Step 2: Approve or Reject a refund request (§7.6, P2-46).
 * Enforces dynamic dual-approval threshold from `platform_settings` (`422 SELF_APPROVAL_NOT_ALLOWED`).
 */
export async function decideRefundRequest(params: {
  refundId: string;
  actorUserId: string;
  decision: "APPROVE" | "REJECT";
  rejectedReason?: string | null;
  ip?: string | null;
}) {
  const decision = params.decision === "REJECT" ? "REJECT" : "APPROVE";
  const cleanRejectReason = params.rejectedReason?.trim() || "";
  if (decision === "REJECT" && cleanRejectReason.length < 3) {
    throw new SuperBillingError(
      "Vui lòng nhập lý do từ chối hoàn tiền (tối thiểu 3 ký tự).",
      422,
      "REASON_REQUIRED"
    );
  }

  const threshold = await getDynamicRefundThreshold();
  const currentIso = now().toISOString();

  const updated = await db.transaction(async (tx) => {
    const [refund] = await tx
      .select()
      .from(schema.refunds)
      .where(eq(schema.refunds.id, params.refundId))
      .for("update")
      .limit(1);

    if (!refund) {
      throw new SuperBillingError("Không tìm thấy yêu cầu hoàn tiền.", 404, "REFUND_NOT_FOUND");
    }
    if (refund.status !== "REQUESTED") {
      throw new SuperBillingError(
        "Chỉ có thể phê duyệt/từ chối yêu cầu đang ở trạng thái REQUESTED.",
        422,
        "INVALID_REFUND_STATUS"
      );
    }

    if (
      decision === "APPROVE" &&
      threshold > 0 &&
      refund.amountVnd >= threshold &&
      refund.requestedBy === params.actorUserId
    ) {
      throw new SuperBillingError(
        `Khoản hoàn tiền từ ${threshold.toLocaleString("vi-VN")} đ trở lên bắt buộc phải do một Super Admin khác phê duyệt (không thể tự duyệt yêu cầu của chính mình).`,
        422,
        "SELF_APPROVAL_NOT_ALLOWED",
        { threshold }
      );
    }

    const [saved] = await tx
      .update(schema.refunds)
      .set({
        status: decision === "APPROVE" ? "APPROVED" : "REJECTED",
        approvedBy: params.actorUserId,
        approvedAt: currentIso,
        rejectedReason: decision === "REJECT" ? cleanRejectReason : null,
      })
      .where(eq(schema.refunds.id, refund.id))
      .returning();

    return saved;
  });

  await logAudit({
    tenantId: null,
    actorUserId: params.actorUserId,
    action: decision === "APPROVE" ? "super.billing.refund.approve" : "super.billing.refund.reject",
    entityType: "refund",
    entityId: updated.id,
    detail: {
      decision,
      amountVnd: updated.amountVnd,
      threshold,
      rejectedReason: decision === "REJECT" ? cleanRejectReason : null,
    },
    ip: params.ip,
  });

  return updated;
}

export interface CompleteRefundUploadInput {
  refundId: string;
  actorUserId: string;
  refundRef: string;
  completedAt?: string | null;
  fileBuffer: Buffer;
  mimeType: string;
  originalFilename?: string;
  ip?: string | null;
}

let evidenceUploaderOverride:
  | ((input: {
      refundId: string;
      buffer: Buffer;
      mimeType: string;
      originalFilename?: string;
    }) => Promise<string>)
  | null = null;

export function setRefundEvidenceUploaderForTests(
  fn: typeof evidenceUploaderOverride
): void {
  evidenceUploaderOverride = fn;
}

/**
 * B2-22 Steps 3 & 4: Completes an APPROVED refund with 3 mandatory proofs (`refundRef`, `completedAt`, evidence file in `refund-evidence` bucket)
 * and atomically reconciles EVENT coverage or latest SUBSCRIPTION expiry + sends `REFUND_COMPLETED` system email (§7.6, P2-46).
 */
export async function completeRefundRequest(input: CompleteRefundUploadInput) {
  const cleanRef = input.refundRef?.trim() || "";
  if (cleanRef.length < 2) {
    throw new SuperBillingError(
      "Vui lòng nhập mã giao dịch ngân hàng đã chuyển hoàn.",
      422,
      "REFUND_REF_REQUIRED"
    );
  }

  const parsedCompletedAt = input.completedAt ? parseBillingDate(input.completedAt) : null;
  if (!parsedCompletedAt) {
    throw new SuperBillingError(
      "Vui lòng cung cấp ngày giờ hoàn tiền hợp lệ.",
      422,
      "COMPLETED_AT_REQUIRED"
    );
  }
  const completedAtIso = parsedCompletedAt.toISOString();

  if (!input.fileBuffer || input.fileBuffer.length === 0) {
    throw new SuperBillingError(
      "Bắt buộc đính kèm bằng chứng chuyển khoản hoàn tiền (JPG, PNG hoặc PDF ≤ 10 MB).",
      422,
      "EVIDENCE_FILE_REQUIRED"
    );
  }
  const validation = validateRefundEvidenceBuffer(input.fileBuffer);
  if (!validation.valid || !validation.mimeType || !validation.extension) {
    throw new SuperBillingError(
      validation.error || "Tệp bằng chứng không hợp lệ (chỉ chấp nhận JPG, PNG, PDF ≤ 10 MB).",
      422,
      "INVALID_EVIDENCE_FILE"
    );
  }

  // Pre-verify refund is APPROVED before uploading to Storage
  const [preCheck] = await db
    .select()
    .from(schema.refunds)
    .where(eq(schema.refunds.id, input.refundId))
    .limit(1);
  if (!preCheck) {
    throw new SuperBillingError("Không tìm thấy yêu cầu hoàn tiền.", 404, "REFUND_NOT_FOUND");
  }
  if (preCheck.status !== "APPROVED") {
    throw new SuperBillingError(
      "Yêu cầu hoàn tiền phải được phê duyệt trước khi xác nhận đã chuyển hoàn.",
      422,
      "INVALID_REFUND_STATUS"
    );
  }

  const storagePath = evidenceUploaderOverride
    ? await evidenceUploaderOverride({
        refundId: input.refundId,
        buffer: input.fileBuffer,
        mimeType: validation.mimeType,
        originalFilename: input.originalFilename,
      })
    : await uploadRefundEvidence(input.fileBuffer, {
        refundId: input.refundId,
        mimeType: validation.mimeType,
        extension: validation.extension,
      });

  const currentIso = now().toISOString();

  const txResult = await db.transaction(async (tx) => {
    const [refund] = await tx
      .select()
      .from(schema.refunds)
      .where(eq(schema.refunds.id, input.refundId))
      .for("update")
      .limit(1);

    if (!refund) {
      throw new SuperBillingError("Không tìm thấy yêu cầu hoàn tiền.", 404, "REFUND_NOT_FOUND");
    }
    if (refund.status !== "APPROVED") {
      throw new SuperBillingError(
        "Yêu cầu hoàn tiền không ở trạng thái APPROVED.",
        422,
        "INVALID_REFUND_STATUS"
      );
    }

    const [completedRefund] = await tx
      .update(schema.refunds)
      .set({
        status: "COMPLETED",
        completedBy: input.actorUserId,
        completedAt: completedAtIso,
        refundRef: cleanRef,
        evidenceUrl: storagePath,
      })
      .where(eq(schema.refunds.id, refund.id))
      .returning();

    let resolvedTenantId: string | null = null;
    let orderDisplayCode: string | null = null;

    if (refund.orderId) {
      const [order] = await tx
        .select()
        .from(schema.orders)
        .where(eq(schema.orders.id, refund.orderId))
        .for("update")
        .limit(1);

      if (order) {
        resolvedTenantId = order.tenantId;
        orderDisplayCode = order.orderDisplayCode;

        const completedRows = await tx
          .select({ amountVnd: schema.refunds.amountVnd })
          .from(schema.refunds)
          .where(and(eq(schema.refunds.orderId, order.id), eq(schema.refunds.status, "COMPLETED")));
        const totalRefunded = completedRows.reduce((acc, r) => acc + r.amountVnd, 0);
        const prevMeta = (order.metadata && typeof order.metadata === "object"
          ? order.metadata
          : {}) as Record<string, unknown>;

        if (order.kind === "EVENT") {
          // Revoke single-event coverage immediately (§7.6, P2-46)
          await tx
            .update(schema.orders)
            .set({
              validUntil: currentIso,
              metadata: {
                ...prevMeta,
                refundedAt: completedAtIso,
                refundedAmountVnd: totalRefunded,
                lastRefundId: completedRefund.id,
              },
              updatedAt: currentIso,
            })
            .where(eq(schema.orders.id, order.id));
        } else if (order.kind === "SUBSCRIPTION") {
          await tx
            .update(schema.orders)
            .set({
              metadata: {
                ...prevMeta,
                refundedAt: completedAtIso,
                refundedAmountVnd: totalRefunded,
                lastRefundId: completedRefund.id,
              },
              updatedAt: currentIso,
            })
            .where(eq(schema.orders.id, order.id));

          const [sub] = await tx
            .select()
            .from(schema.subscriptions)
            .where(eq(schema.subscriptions.orderId, order.id))
            .limit(1);

          if (sub) {
            const wasActiveSub = sub.status === "ACTIVE";
            await tx
              .update(schema.subscriptions)
              .set({ status: "ENDED" })
              .where(eq(schema.subscriptions.id, sub.id));

            // Lock tenant & only shorten planExpiresAt if refunded sub is the latest active period covering planExpiresAt
            const [tenant] = await tx
              .select()
              .from(schema.tenants)
              .where(eq(schema.tenants.id, order.tenantId))
              .for("update")
              .limit(1);

            if (tenant) {
              const otherActiveSubs = await tx
                .select()
                .from(schema.subscriptions)
                .where(
                  and(
                    eq(schema.subscriptions.tenantId, order.tenantId),
                    eq(schema.subscriptions.status, "ACTIVE"),
                    ne(schema.subscriptions.id, sub.id)
                  )
                )
                .orderBy(desc(schema.subscriptions.expiresAt));

              const latestOther = otherActiveSubs[0] || null;
              const tenantExpMs = parseBillingDate(tenant.planExpiresAt)?.getTime() ?? 0;
              const subExpMs = parseBillingDate(sub.expiresAt)?.getTime() ?? 0;
              const latestOtherMs = parseBillingDate(latestOther?.expiresAt)?.getTime() ?? 0;

              const isLatestCoveringPeriod =
                wasActiveSub &&
                subExpMs >= tenantExpMs - 1000 &&
                latestOtherMs < subExpMs;

              if (isLatestCoveringPeriod) {
                const rollbackExpiry =
                  latestOther?.expiresAt && latestOtherMs > parseBillingDate(currentIso)!.getTime()
                    ? latestOther.expiresAt
                    : currentIso;

                await tx
                  .update(schema.tenants)
                  .set({
                    planExpiresAt: rollbackExpiry,
                    ...(latestOther
                      ? { plan: latestOther.plan, planKey: latestOther.plan }
                      : {}),
                    updatedAt: currentIso,
                  })
                  .where(eq(schema.tenants.id, tenant.id));
              }
            }
          }
        }
      }
    } else if (refund.unmatchedPaymentId) {
      const [unmatched] = await tx
        .update(schema.unmatchedPayments)
        .set({
          status: "RESOLVED_REFUNDED",
          resolvedBy: input.actorUserId,
          resolvedAt: currentIso,
          note: `Đã hoàn tiền (${cleanRef})`,
        })
        .where(eq(schema.unmatchedPayments.id, refund.unmatchedPaymentId))
        .returning();
      resolvedTenantId = unmatched?.tenantId || null;
    }

    return {
      refund: completedRefund,
      tenantId: resolvedTenantId,
      orderDisplayCode,
    };
  });

  if (txResult.tenantId) {
    const [tenant] = await db
      .select({ name: schema.tenants.name, contactEmail: schema.tenants.contactEmail })
      .from(schema.tenants)
      .where(eq(schema.tenants.id, txResult.tenantId))
      .limit(1);

    if (tenant?.contactEmail) {
      await sendSystemBillingNotification({
        template: "REFUND_COMPLETED",
        tenantId: txResult.tenantId,
        tenantName: tenant.name,
        toEmail: tenant.contactEmail,
        orderDisplayCode: txResult.orderDisplayCode,
        amountVnd: txResult.refund.amountVnd,
        refundRef: cleanRef,
        completedAtIso,
        entityType: "refund",
        entityId: txResult.refund.id,
        idempotencyKey: `REFUND_COMPLETED:${txResult.refund.id}`,
      }).catch(() => {});
    }
  }

  await logAudit({
    tenantId: txResult.tenantId,
    actorUserId: input.actorUserId,
    action: "super.billing.refund.complete",
    entityType: "refund",
    entityId: txResult.refund.id,
    detail: {
      refundRef: cleanRef,
      completedAt: completedAtIso,
      evidenceUrl: storagePath,
      amountVnd: txResult.refund.amountVnd,
    },
    ip: input.ip,
  });

  return txResult.refund;
}
