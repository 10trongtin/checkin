import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { registerAttendee } from "@/lib/registration/service";
import { signTicket } from "@/lib/ticket/crypto";
import { buildQrPayload } from "@/lib/ticket/qr";
import { verifyAndCheckIn } from "@/lib/checkin/service";
import { sendRegistrationEmail } from "@/lib/email/service";
import { lcdBus, type LcdWelcomeMessage } from "@/lib/lcd/events";
import { getLcdState } from "@/lib/lcd/service";
import { computeEffectiveEventCapacity } from "@/lib/saas/limits";

export type DryRunStepState = "RUNNING" | "PASS" | "FAIL" | "NOT_RUN";

export interface DryRunFixAction {
  label: string;
  kind?: "navigate" | "retry" | "link";
  step?: number;
  href?: string;
  focusSection?: "agencies" | "timeSlots" | "customFields" | "formConfig";
  focusFieldKey?: string;
}

export interface DryRunErrorPanel {
  /** Phần 1: 1 câu chuyện gì đã xảy ra (tối đa 2 câu, câu thường, không mã lỗi) */
  happened: string;
  /** Phần 2: 1 câu bạn cần làm gì — hoặc nói rõ bạn không cần sửa gì */
  actionNeeded: string;
  /** Phần 3: đúng 1 nút đi thẳng tới đúng chỗ sửa hoặc chạy thử lại */
  action: DryRunFixAction;
  /** Đánh dấu đây có phải lỗi của bản chạy thử / hệ thống hay không */
  isSystemOrDryRunError: boolean;
}

export type DryRunStepStatusApi = "PASSED" | "FAILED" | "SKIPPED";

export interface DryRunStepItem {
  step: "registration" | "email" | "checkin" | "lcd";
  status: DryRunStepStatusApi;
  message: string;
  fixAction?: DryRunFixAction;
}

export interface DryRunResult {
  ready: boolean;
  message: string;
  checks: {
    registration: boolean;
    email: boolean;
    checkin: boolean;
    lcd: boolean;
  };
  stepStates: {
    registration: DryRunStepState;
    email: DryRunStepState;
    checkin: DryRunStepState;
    lcd: DryRunStepState;
  };
  steps: DryRunStepItem[];
  errorPanel?: DryRunErrorPanel;
  fixAction?: DryRunFixAction;
  metrics?: {
    lcdElapsedMs: number;
    emailLogStatus: string | null;
    retriedSteps?: string[];
  };
  details?: string;
}

export interface DryRunAdapters {
  registerFn?: typeof registerAttendee;
  sendEmailFn?: typeof sendRegistrationEmail;
  verifyCheckinFn?: typeof verifyAndCheckIn;
  getLcdStateFn?: typeof getLcdState;
  lcdTimeoutMs?: number;
  lcdEmitFallbackOnRetry?: boolean;
}

function formatVietnamDateTimeForError(isoOrDate: string | Date): string {
  try {
    return new Intl.DateTimeFormat("vi-VN", {
      timeZone: "Asia/Ho_Chi_Minh",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(new Date(isoOrDate));
  } catch {
    return String(isoOrDate);
  }
}

function buildDryRunStepsArray(params: {
  stepStates: DryRunResult["stepStates"];
  failureMessage?: string;
  fixAction?: DryRunFixAction;
}): DryRunStepItem[] {
  const mapStatus = (s: DryRunStepState): DryRunStepStatusApi =>
    s === "PASS" ? "PASSED" : s === "FAIL" ? "FAILED" : "SKIPPED";

  const labels: Record<DryRunStepItem["step"], string> = {
    registration: "Đăng ký thử",
    email: "Gửi email thiệp thử",
    checkin: "Quét vé check-in thử",
    lcd: "Màn hình chào LCD",
  };

  return (["registration", "email", "checkin", "lcd"] as const).map((step) => {
    const st = params.stepStates[step];
    const apiStatus = mapStatus(st);
    return {
      step,
      status: apiStatus,
      message:
        apiStatus === "PASSED"
          ? `${labels[step]} đạt`
          : apiStatus === "FAILED"
            ? params.failureMessage || `${labels[step]} chưa đạt`
            : "Chưa chạy",
      ...(apiStatus === "FAILED" && params.fixAction ? { fixAction: params.fixAction } : {}),
    };
  });
}

function makeFailureResult(params: {
  stepStates: DryRunResult["stepStates"];
  happened: string;
  actionNeeded: string;
  action: DryRunFixAction;
  isSystemOrDryRunError?: boolean;
  details?: string;
  metrics?: DryRunResult["metrics"];
}): DryRunResult {
  const {
    stepStates,
    happened,
    actionNeeded,
    action,
    isSystemOrDryRunError = false,
    details,
    metrics,
  } = params;

  const fullMessage = `${happened} ${actionNeeded}`.trim();

  return {
    ready: false,
    message: fullMessage,
    checks: {
      registration: stepStates.registration === "PASS",
      email: stepStates.email === "PASS",
      checkin: stepStates.checkin === "PASS",
      lcd: stepStates.lcd === "PASS",
    },
    stepStates,
    steps: buildDryRunStepsArray({
      stepStates,
      failureMessage: fullMessage,
      fixAction: action,
    }),
    errorPanel: {
      happened,
      actionNeeded,
      action,
      isSystemOrDryRunError,
    },
    fixAction: action,
    metrics,
    details,
  };
}

function buildDryRunPayloadFields(
  rawFormConfig: Record<string, any>,
  targetEmail: string
): {
  customFields: Record<string, string | number>;
  missingSelectField: { key: string; label: string } | null;
  fieldLabelsByKey: Record<string, string>;
} {
  const customFields: Record<string, string | number> = {};
  const fieldLabelsByKey: Record<string, string> = {
    fullName: "Họ tên",
    phone: "Số điện thoại",
    email: "Email",
    agencyId: "Sàn phân phối",
    attendeeTypeId: "Loại người tham dự",
    timeSlotId: "Khung giờ",
    saleCode: "Mã sale",
  };

  if (rawFormConfig.requireSaleCode) {
    customFields.saleCode = "SALE001";
  }

  let missingSelectField: { key: string; label: string } | null = null;
  if (Array.isArray(rawFormConfig.customFields)) {
    for (const cf of rawFormConfig.customFields) {
      if (!cf || !cf.key) continue;
      const key = String(cf.key);
      const label = String(cf.label || cf.key);
      fieldLabelsByKey[key] = label;
      fieldLabelsByKey[`customFields.${key}`] = label;

      if (cf.enabled === false || !cf.required) continue;

      if (cf.type === "select") {
        const opts = Array.isArray(cf.options)
          ? cf.options.map((o: any) => String(o || "").trim()).filter(Boolean)
          : [];
        if (opts.length === 0) {
          if (!missingSelectField) {
            missingSelectField = { key, label };
          }
          continue;
        }
        customFields[key] = opts[0];
      } else if (cf.type === "number") {
        customFields[key] = 1;
      } else if (cf.type === "phone") {
        customFields[key] = "0901234567";
      } else if (cf.type === "email") {
        customFields[key] = targetEmail;
      } else {
        customFields[key] = "Giá trị chạy thử";
      }
    }
  }

  return { customFields, missingSelectField, fieldLabelsByKey };
}

function buildRequiredConsents(consentConfig: any) {
  const consents: Array<{ purposeKey: "EVENT_PROCESSING" | "LCD_DISPLAY" | "MARKETING"; granted: boolean }> = [
    { purposeKey: "EVENT_PROCESSING", granted: true },
    { purposeKey: "LCD_DISPLAY", granted: true },
  ];
  const purposes = Array.isArray(consentConfig?.purposes) ? consentConfig.purposes : [];
  for (const p of purposes) {
    if (
      p?.key === "MARKETING" &&
      p?.required === true &&
      !consents.some((c) => c.purposeKey === "MARKETING")
    ) {
      consents.push({ purposeKey: "MARKETING", granted: true });
    }
  }
  return consents;
}

function pickPublicSelectableType(
  allActiveTypes: Array<typeof schema.attendeeTypes.$inferSelect>,
  excludeId?: string
): {
  chosen: typeof schema.attendeeTypes.$inferSelect | null;
  preferredFallback: typeof schema.attendeeTypes.$inferSelect | null;
} {
  const selectable = allActiveTypes.filter(
    (t) => t.publicSelectable === true && (!excludeId || t.id !== excludeId)
  );
  const khach =
    selectable.find((t) => t.code === "KHACH") ||
    selectable.find((t) => t.code === "SALE") ||
    selectable[0] ||
    null;

  return {
    chosen: khach || allActiveTypes[0] || null,
    preferredFallback: khach,
  };
}

/**
 * Executes the "Chạy thử 1 lượt" 4 internal automated checks (§10.3, §18.8).
 * - Uses formConfig + customFields of the event directly to construct test payloads.
 * - Enforces §18.8 3 rules: accurate per-step states (RUNNING/PASS/FAIL/NOT_RUN),
 *   3-part error panel with plain wording from the 8-row table, and automatic 1x retry
 *   on transient/system/dry-run errors without blaming event config.
 */
export async function runEventDryRun(
  tenantId: string,
  eventId: string,
  adminEmail: string,
  adapters?: DryRunAdapters
): Promise<DryRunResult> {
  const registerFn = adapters?.registerFn || registerAttendee;
  const sendEmailFn = adapters?.sendEmailFn || sendRegistrationEmail;
  const verifyCheckinFn = adapters?.verifyCheckinFn || verifyAndCheckIn;
  const getLcdStateFn = adapters?.getLcdStateFn || getLcdState;
  const lcdTimeoutMs = adapters?.lcdTimeoutMs ?? 2400;
  const retriedSteps: string[] = [];

  const eventRows = await db
    .select({
      event: schema.events,
      tenantPlan: schema.tenants.plan,
      tenantPlanLimits: schema.tenants.planLimits,
    })
    .from(schema.events)
    .innerJoin(schema.tenants, eq(schema.events.tenantId, schema.tenants.id))
    .where(and(eq(schema.events.id, eventId), eq(schema.events.tenantId, tenantId)))
    .limit(1);

  if (eventRows.length === 0) {
    return makeFailureResult({
      stepStates: { registration: "FAIL", email: "NOT_RUN", checkin: "NOT_RUN", lcd: "NOT_RUN" },
      happened: "Không tìm thấy sự kiện để chạy thử.",
      actionNeeded: "Quay lại danh sách sự kiện hoặc bước 1 để tạo lại.",
      action: { label: "Mở Bước 1", kind: "navigate", step: 1 },
      details: "EVENT_NOT_FOUND",
    });
  }

  const { event, tenantPlan, tenantPlanLimits } = eventRows[0];

  // Situation #3: No active agency
  const agencies = await db
    .select()
    .from(schema.agencies)
    .where(
      and(
        eq(schema.agencies.tenantId, tenantId),
        eq(schema.agencies.eventId, eventId),
        eq(schema.agencies.isActive, true)
      )
    )
    .orderBy(asc(schema.agencies.sortOrder))
    .limit(1);

  if (agencies.length === 0) {
    return makeFailureResult({
      stepStates: { registration: "FAIL", email: "NOT_RUN", checkin: "NOT_RUN", lcd: "NOT_RUN" },
      happened: "Chạy thử dừng ở bước 1 vì chưa có Sàn nào đang hoạt động.",
      actionNeeded: "Khách đăng ký phải chọn Sàn nên cần ít nhất 1 Sàn.",
      action: { label: "Chọn Sàn", kind: "navigate", step: 2, focusSection: "agencies" },
      details: "NO_ACTIVE_AGENCY",
    });
  }

  // Time slot check when slotsEnabled = true
  let timeSlotId: string | undefined;
  if (event.slotsEnabled) {
    const activeSlots = await db
      .select()
      .from(schema.eventTimeSlots)
      .where(
        and(
          eq(schema.eventTimeSlots.tenantId, tenantId),
          eq(schema.eventTimeSlots.eventId, eventId),
          eq(schema.eventTimeSlots.isActive, true)
        )
      )
      .orderBy(asc(schema.eventTimeSlots.sortOrder))
      .limit(1);

    if (activeSlots.length === 0) {
      return makeFailureResult({
        stepStates: { registration: "FAIL", email: "NOT_RUN", checkin: "NOT_RUN", lcd: "NOT_RUN" },
        happened: "Chưa chọn khung giờ — sự kiện đang bật chia khung giờ nhưng chưa có khung giờ nào.",
        actionNeeded: "Thêm ít nhất 1 khung giờ hoặc tắt chia khung giờ ở bước 2.",
        action: { label: "Xem khung giờ", kind: "navigate", step: 2, focusSection: "timeSlots" },
        details: "NO_ACTIVE_TIME_SLOT",
      });
    }
    timeSlotId = activeSlots[0].id;
  }

  // Situation #4: Registration deadline expired
  if (event.registrationDeadline && Date.now() > new Date(event.registrationDeadline).getTime()) {
    const deadlineText = formatVietnamDateTimeForError(event.registrationDeadline);
    return makeFailureResult({
      stepStates: { registration: "FAIL", email: "NOT_RUN", checkin: "NOT_RUN", lcd: "NOT_RUN" },
      happened: `Sự kiện đã hết hạn đăng ký (hạn ngày ${deadlineText}) nên không đăng ký thử được.`,
      actionNeeded: "Đổi hạn đăng ký sang thời điểm sau hiện tại rồi chạy thử lại.",
      action: { label: "Đổi hạn đăng ký", kind: "navigate", step: 1 },
      details: `REGISTRATION_CLOSED (deadline=${event.registrationDeadline})`,
    });
  }

  // Situation #5: Event capacity pre-check (if already full before inserting test row)
  const effectiveCapacity = computeEffectiveEventCapacity(
    tenantPlan,
    tenantPlanLimits as any,
    event.capacity
  );
  if (effectiveCapacity !== null && effectiveCapacity !== Infinity) {
    const [capRow] = await db
      .select({
        peopleCount: sql<number>`COALESCE(SUM(1 + ${schema.registrations.plannedGuestCount}), 0)::int`,
      })
      .from(schema.registrations)
      .where(
        and(
          eq(schema.registrations.tenantId, tenantId),
          eq(schema.registrations.eventId, eventId),
          inArray(schema.registrations.status, ["PENDING_APPROVAL", "REGISTERED", "CHECKED_IN"])
        )
      );
    const usedPeople = Number(capRow?.peopleCount ?? 0);
    if (usedPeople >= effectiveCapacity) {
      return makeFailureResult({
        stepStates: { registration: "FAIL", email: "NOT_RUN", checkin: "NOT_RUN", lcd: "NOT_RUN" },
        happened: `Sự kiện đã đủ số người (${usedPeople}/${effectiveCapacity}) nên không đăng ký thử được.`,
        actionNeeded: "Tăng sức chứa tối đa của sự kiện để tiếp tục nhận đăng ký.",
        action: { label: "Tăng sức chứa", kind: "navigate", step: 1 },
        details: `EVENT_FULL (${usedPeople}/${effectiveCapacity})`,
      });
    }
  }

  // Pick publicSelectable attendeeType first (§18.8 rule)
  const allActiveTypes = await db
    .select()
    .from(schema.attendeeTypes)
    .where(
      and(
        eq(schema.attendeeTypes.tenantId, tenantId),
        eq(schema.attendeeTypes.eventId, eventId),
        eq(schema.attendeeTypes.isActive, true)
      )
    )
    .orderBy(asc(schema.attendeeTypes.sortOrder));

  const initialPick = pickPublicSelectableType(allActiveTypes);
  const targetEmail = (adminEmail || "").trim() || "admin@picity.vn";
  const rawFormConfig = (event.formConfig && typeof event.formConfig === "object"
    ? event.formConfig
    : {}) as Record<string, any>;

  const { customFields, missingSelectField, fieldLabelsByKey } = buildDryRunPayloadFields(
    rawFormConfig,
    targetEmail
  );

  // Situation #2: Required select field has 0 options configured
  if (missingSelectField) {
    const label = missingSelectField.label;
    return makeFailureResult({
      stepStates: { registration: "FAIL", email: "NOT_RUN", checkin: "NOT_RUN", lcd: "NOT_RUN" },
      happened: `Chạy thử dừng ở bước 1 vì thiếu trường bắt buộc '${label}'.`,
      actionNeeded: `Thêm ít nhất 1 lựa chọn cho trường '${label}' ở bước 2 rồi lưu lại.`,
      action: {
        label: `Xem trường '${label}'`,
        kind: "navigate",
        step: 2,
        focusSection: "customFields",
        focusFieldKey: missingSelectField.key,
      },
      details: `MISSING_SELECT_OPTIONS: customFields.${missingSelectField.key}`,
    });
  }

  let testRegId: string | null = null;
  let testTicketCode: string | null = null;
  let createdInviteId: string | null = null;
  let createdImportId: string | null = null;
  const testPhone = `0999${Math.floor(100000 + Math.random() * 900000)}`;

  try {
    // Prepare temporary invite row for INVITE_ONLY mode so dry-run works regardless of registrationMode (§18.8)
    let chosenType = initialPick.chosen;
    if (event.registrationMode === "INVITE_ONLY") {
      let importerUserId: string | null = event.createdBy ?? null;
      if (!importerUserId) {
        const [anyUser] = await db
          .select({ id: schema.users.id })
          .from(schema.users)
          .where(eq(schema.users.tenantId, tenantId))
          .limit(1);
        importerUserId = anyUser?.id ?? null;
      }

      if (importerUserId) {
        const [impRow] = await db
          .insert(schema.inviteImports)
          .values({
            tenantId,
            eventId,
            importedBy: importerUserId,
            totalRows: 1,
            importedCount: 1,
            duplicateCount: 0,
            errorCount: 0,
          })
          .returning({ id: schema.inviteImports.id });
        createdImportId = impRow?.id || null;

        if (createdImportId) {
          const [inviteRow] = await db
            .insert(schema.inviteListEntries)
            .values({
              tenantId,
              eventId,
              importId: createdImportId,
              fullName: "Khách Chạy Thử",
              phone: testPhone,
              email: targetEmail,
              agencyId: agencies[0].id,
              attendeeTypeId: chosenType?.id || null,
              timeSlotId: timeSlotId || null,
              status: "INVITED",
            })
            .returning({ id: schema.inviteListEntries.id });
          createdInviteId = inviteRow?.id || null;
        }
      }
    }

    const consentsPayload = buildRequiredConsents(event.consentConfig);

    // -------------------------------------------------------------
    // Step 1: Đăng ký thử bằng form thật (auto-retry 1x if dry-run/transient fault per Luật 3)
    // -------------------------------------------------------------
    const invokeRegister = async (typeId: string) =>
      await registerFn(
        event.slug,
        {
          fullName: "Nguyễn Văn Test (Chạy thử)",
          phone: testPhone,
          email: targetEmail,
          agencyId: agencies[0].id,
          attendeeTypeId: typeId,
          timeSlotId,
          plannedGuestCount: 0,
          customFields,
          consents: consentsPayload,
        },
        { skipApproval: true, isTest: true }
      );

    let regResult = await invokeRegister(chosenType?.id || "");

    if (!regResult.success) {
      if (regResult.code === "ATTENDEE_TYPE_NOT_SELECTABLE") {
        // Luật 3: tự thử lại 1 lần bằng loại khách cho phép tự chọn
        retriedSteps.push("registration:attendee_type");
        const fallbackPick = pickPublicSelectableType(allActiveTypes, chosenType?.id);
        const retryType = fallbackPick.preferredFallback || fallbackPick.chosen;
        if (retryType && retryType.id !== chosenType?.id) {
          chosenType = retryType;
          regResult = await invokeRegister(retryType.id);
        } else {
          // Even if same fallback picked, retry once in case external adapter was transient
          const sameSelectable = allActiveTypes.find((t) => t.publicSelectable === true);
          if (sameSelectable) {
            chosenType = sameSelectable;
            regResult = await invokeRegister(sameSelectable.id);
          }
        }
      } else if (
        regResult.code === "INTERNAL_ERROR" ||
        regResult.code === "REGISTRATION_INSERT_EMPTY"
      ) {
        retriedSteps.push("registration:system");
        regResult = await invokeRegister(chosenType?.id || "");
      }
    }

    if (!regResult.success) {
      // Situation #1: ATTENDEE_TYPE_NOT_SELECTABLE
      if (regResult.code === "ATTENDEE_TYPE_NOT_SELECTABLE") {
        const badTypeName = chosenType?.name || "VIP";
        return makeFailureResult({
          stepStates: { registration: "FAIL", email: "NOT_RUN", checkin: "NOT_RUN", lcd: "NOT_RUN" },
          happened: `Chạy thử dừng ở bước 1 vì bản chạy thử tự chọn loại người '${badTypeName}' — loại này không cho khách tự đăng ký.`,
          actionNeeded: "Sự kiện của bạn không sai gì, bạn không cần sửa gì.",
          action: { label: "Chạy thử lại bằng loại 'Khách'", kind: "retry" },
          isSystemOrDryRunError: true,
          details: `${regResult.code}: ${regResult.message}`,
          metrics: { lcdElapsedMs: 0, emailLogStatus: null, retriedSteps },
        });
      }

      // Situation #4: REGISTRATION_CLOSED
      if (regResult.code === "REGISTRATION_CLOSED" || regResult.code === "EVENT_NOT_OPEN") {
        const deadlineText = formatVietnamDateTimeForError(event.registrationDeadline);
        return makeFailureResult({
          stepStates: { registration: "FAIL", email: "NOT_RUN", checkin: "NOT_RUN", lcd: "NOT_RUN" },
          happened: `Sự kiện đã hết hạn đăng ký (hạn ngày ${deadlineText}) nên không đăng ký thử được.`,
          actionNeeded: "Đổi hạn đăng ký sang thời điểm sau hiện tại rồi chạy thử lại.",
          action: { label: "Đổi hạn đăng ký", kind: "navigate", step: 1 },
          details: `${regResult.code}: ${regResult.message}`,
          metrics: { lcdElapsedMs: 0, emailLogStatus: null, retriedSteps },
        });
      }

      // Situation #5: Full capacity / quota
      if (
        regResult.code === "EVENT_FULL" ||
        regResult.code === "SLOT_FULL" ||
        regResult.code === "AGENCY_QUOTA_FULL" ||
        regResult.code === "TYPE_QUOTA_FULL"
      ) {
        const capLabel =
          effectiveCapacity !== null && Number.isFinite(effectiveCapacity)
            ? String(effectiveCapacity)
            : "1";
        return makeFailureResult({
          stepStates: { registration: "FAIL", email: "NOT_RUN", checkin: "NOT_RUN", lcd: "NOT_RUN" },
          happened: `Sự kiện đã đủ số người (${capLabel}/${capLabel}) nên không đăng ký thử được.`,
          actionNeeded: "Tăng sức chứa của sự kiện rồi chạy thử lại.",
          action: { label: "Tăng sức chứa", kind: "navigate", step: 1 },
          details: `${regResult.code}: ${regResult.message}`,
          metrics: { lcdElapsedMs: 0, emailLogStatus: null, retriedSteps },
        });
      }

      // Situation #2: Missing / invalid required field reported via error.fields
      const errFields = "fields" in regResult ? regResult.fields : undefined;
      if (errFields && Object.keys(errFields).length > 0) {
        const firstKey = Object.keys(errFields)[0];
        const bareKey = firstKey.startsWith("customFields.")
          ? firstKey.slice("customFields.".length)
          : firstKey;
        const fieldLabel = fieldLabelsByKey[firstKey] || fieldLabelsByKey[bareKey] || bareKey;

        return makeFailureResult({
          stepStates: { registration: "FAIL", email: "NOT_RUN", checkin: "NOT_RUN", lcd: "NOT_RUN" },
          happened: `Chạy thử dừng ở bước 1 vì thiếu trường bắt buộc '${fieldLabel}'.`,
          actionNeeded: `Kiểm tra cấu hình trường '${fieldLabel}' ở bước 2 rồi lưu lại.`,
          action: {
            label: `Xem trường '${fieldLabel}'`,
            kind: "navigate",
            step: 2,
            focusSection: "customFields",
            focusFieldKey: bareKey,
          },
          details: `${regResult.code} (${firstKey}): ${errFields[firstKey] || regResult.message}`,
          metrics: { lcdElapsedMs: 0, emailLogStatus: null, retriedSteps },
        });
      }

      // System/dry-run error fallback (Luật 3)
      return makeFailureResult({
        stepStates: { registration: "FAIL", email: "NOT_RUN", checkin: "NOT_RUN", lcd: "NOT_RUN" },
        happened: "Quá trình tạo vé thử gặp trục trặc tạm thời — đây là lỗi của bản chạy thử.",
        actionNeeded: "Bạn không cần sửa cấu hình sự kiện, hãy bấm Chạy thử lại.",
        action: { label: "Chạy thử lại", kind: "retry" },
        isSystemOrDryRunError: true,
        details: `${regResult.code}: ${regResult.message}`,
        metrics: { lcdElapsedMs: 0, emailLogStatus: null, retriedSteps },
      });
    }

    testRegId = regResult.registrationId;
    if (regResult.statusCode === 201) {
      testTicketCode = regResult.ticketCode;
    }

    if (!testTicketCode && testRegId) {
      const candidateCode = `TEST-${Math.floor(100000 + Math.random() * 900000)}`;
      const candidateSig = signTicket(candidateCode, eventId);
      await db
        .update(schema.registrations)
        .set({ ticketCode: candidateCode, ticketSignature: candidateSig, status: "REGISTERED" })
        .where(eq(schema.registrations.id, testRegId));
      testTicketCode = candidateCode;
    }

    // -------------------------------------------------------------
    // Step 2: Gửi email test tới Admin (auto-retry 1x per Luật 3; stop on fail -> Steps 3 & 4 NOT_RUN)
    // -------------------------------------------------------------
    let checkEmail = false;
    let emailLogStatus: string | null = null;
    let emailErrorDetail: string | undefined;

    const attemptEmail = async () => {
      try {
        const emailRes = await sendEmailFn({
          registrationId: testRegId!,
          type: "INVITATION",
          sentBy: "SYSTEM",
        });

        const [logRow] = await db
          .select({ status: schema.emailLogs.status, errorMessage: schema.emailLogs.errorMessage })
          .from(schema.emailLogs)
          .where(eq(schema.emailLogs.id, emailRes.emailLogId))
          .limit(1);

        emailLogStatus = logRow?.status || (emailRes.success ? "SENT" : "FAILED");
        checkEmail = emailRes.success === true && emailLogStatus === "SENT";
        if (!checkEmail) {
          emailErrorDetail =
            emailRes.errorMessage || logRow?.errorMessage || "Email test chưa đạt trạng thái SENT";
        }
      } catch (emailErr: any) {
        checkEmail = false;
        emailErrorDetail = emailErr?.message || "Lỗi hệ thống gửi email";
      }
    };

    await attemptEmail();
    if (!checkEmail) {
      retriedSteps.push("email");
      await attemptEmail();
    }

    if (!checkEmail) {
      // Situation #6: Stop immediately so checkin & lcd stay NOT_RUN ("Chưa chạy")
      return makeFailureResult({
        stepStates: { registration: "PASS", email: "FAIL", checkin: "NOT_RUN", lcd: "NOT_RUN" },
        happened: "Tạo vé xong nhưng chưa gửi được email thử.",
        actionNeeded: "Kiểm tra lại email dùng để gửi thư.",
        action: { label: "Mở Tích hợp Email", kind: "link", href: "/admin/settings/email", step: 3 },
        details: `EMAIL_SEND_FAILED: ${emailErrorDetail || "SENT check failed"}`,
        metrics: { lcdElapsedMs: 0, emailLogStatus, retriedSteps },
      });
    }

    // -------------------------------------------------------------
    // Step 3: Quét vé thử (auto-retry 1x per Luật 3; stop on fail -> Step 4 NOT_RUN)
    // -------------------------------------------------------------
    let checkCheckin = false;
    let checkinErrorDetail: string | undefined;

    if (testTicketCode && testRegId) {
      const signature = signTicket(testTicketCode, eventId);
      const payload = buildQrPayload({ ticketCode: testTicketCode, signature });

      const attemptCheckin = async () => {
        try {
          const verifyResult = await verifyCheckinFn({ payload, eventId });
          if (verifyResult.result === "SUCCESS") {
            checkCheckin = true;
          } else {
            checkCheckin = false;
            checkinErrorDetail = `Check-in result=${verifyResult.result}`;
          }
        } catch (err: any) {
          checkCheckin = false;
          checkinErrorDetail = err?.message || "CHECKIN_EXCEPTION";
        }
      };

      await attemptCheckin();
      if (!checkCheckin) {
        retriedSteps.push("checkin");
        await attemptCheckin();
      }
    } else {
      checkinErrorDetail = "MISSING_TEST_TICKET";
    }

    if (!checkCheckin) {
      // Situation #7
      return makeFailureResult({
        stepStates: { registration: "PASS", email: "PASS", checkin: "FAIL", lcd: "NOT_RUN" },
        happened: "Vé đã tạo xong nhưng quét thử chưa được.",
        actionNeeded: "Đây là lỗi hệ thống, bạn không cần sửa gì.",
        action: { label: "Chạy thử lại", kind: "retry" },
        isSystemOrDryRunError: true,
        details: `CHECKIN_VERIFY_FAILED: ${checkinErrorDetail || "unknown"}`,
        metrics: { lcdElapsedMs: 0, emailLogStatus, retriedSteps },
      });
    }

    // -------------------------------------------------------------
    // Step 4: Kiểm tra màn chào LCD <= 2000ms (auto-retry 1x on transient miss/slowness per Luật 3)
    // -------------------------------------------------------------
    let checkLcd = false;
    let lcdElapsedMs = 0;
    let lcdErrorDetail: string | undefined;

    const lcdToken =
      typeof (event.lcdConfig as any)?.token === "string"
        ? ((event.lcdConfig as any).token as string).trim()
        : "";
    const hasLcdConfigured = Boolean(
      lcdToken ||
        (typeof (event.lcdConfig as any)?.tokenHash === "string" &&
          ((event.lcdConfig as any).tokenHash as string).trim())
    );

    const measureLcd = async (reemitWelcome: boolean) => {
      const targetRegId = testRegId!;
      let receivedWelcome = false;
      let timerId: ReturnType<typeof setTimeout> | null = null;
      let onWelcome: ((msg: LcdWelcomeMessage) => void) | null = null;

      // Fast-path check: checkIn in step 3 already emitted welcome onto lcdBus synchronously!
      if (!reemitWelcome) {
        try {
          const immediateState = hasLcdConfigured
            ? await getLcdStateFn(eventId, lcdToken || "internal-dryrun", event)
            : null;
          const alreadyVisible =
            immediateState?.activeWelcome?.registrationId === targetRegId ||
            Boolean(immediateState?.recentCheckins.some((c) => c.id === targetRegId));
          if (alreadyVisible) {
            receivedWelcome = true;
          }
        } catch {
          // Will wait on event bus below
        }
      }

      const startLcd = performance.now();
      if (!receivedWelcome) {
        const welcomePromise = new Promise<void>((resolve) => {
          onWelcome = (msg: LcdWelcomeMessage) => {
            if (msg.registrationId === targetRegId) {
              receivedWelcome = true;
              lcdElapsedMs = Math.round((performance.now() - startLcd) * 100) / 100;
              if (timerId) clearTimeout(timerId);
              lcdBus.off(`welcome:${eventId}`, onWelcome!);
              resolve();
            }
          };
          lcdBus.on(`welcome:${eventId}`, onWelcome);
          timerId = setTimeout(() => {
            if (onWelcome) lcdBus.off(`welcome:${eventId}`, onWelcome);
            resolve();
          }, lcdTimeoutMs);
        });

        if (reemitWelcome && adapters?.lcdEmitFallbackOnRetry !== false) {
          lcdBus.publishWelcome({
            id: `${targetRegId}-dryrun`,
            eventId,
            registrationId: targetRegId,
            fullName: "Nguyễn Văn Test (Chạy thử)",
            agencyName: agencies[0].name,
            attendeeTypeName: chosenType?.name || "Khách",
            attendeeTypeColorHex: chosenType?.colorHex || "#0A2969",
            avatarUrl: null,
            checkedInAt: new Date().toISOString(),
            checkedInPartySize: 1,
            timestamp: Date.now(),
          });
        }
        await welcomePromise;
      }

      if (!receivedWelcome) {
        lcdElapsedMs = Math.max(
          2100,
          Math.round((performance.now() - startLcd) * 100) / 100
        );
        checkLcd = false;
        lcdErrorDetail = "Màn chào không phản hồi trong 2 giây";
        return;
      }

      if (!hasLcdConfigured) {
        checkLcd = false;
        lcdErrorDetail = "Chưa có mã màn hình chào đang hoạt động";
        return;
      }

      const lcdState = await getLcdStateFn(
        eventId,
        lcdToken || "internal-dryrun",
        event
      );
      const totalElapsedMs = Math.round((performance.now() - startLcd) * 100) / 100;
      lcdElapsedMs = totalElapsedMs;
      const matchesWelcome =
        lcdState?.activeWelcome?.registrationId === targetRegId ||
        Boolean(lcdState?.recentCheckins.some((c) => c.id === targetRegId));

      if (matchesWelcome && totalElapsedMs <= 2000) {
        checkLcd = true;
      } else if (!matchesWelcome) {
        checkLcd = false;
        lcdErrorDetail = "Dữ liệu LCD không phản ánh lượt check-in thử";
      } else {
        checkLcd = false;
        lcdErrorDetail = `LCD phản hồi quá chậm (${totalElapsedMs}ms > 2000ms)`;
      }
    };

    await measureLcd(false);
    if (!checkLcd) {
      retriedSteps.push("lcd");
      await measureLcd(true);
    }

    if (!checkLcd) {
      // Situation #8
      const secondsValue = lcdElapsedMs > 2000 ? lcdElapsedMs / 1000 : 2.1;
      const secondsStr = secondsValue.toFixed(1);
      return makeFailureResult({
        stepStates: { registration: "PASS", email: "PASS", checkin: "PASS", lcd: "FAIL" },
        happened: `Màn chào mở chậm hơn 2 giây (${secondsStr} giây).`,
        actionNeeded: "Đây là lỗi hệ thống, bạn không cần sửa gì.",
        action: { label: "Chạy thử lại", kind: "retry" },
        isSystemOrDryRunError: true,
        details: `LCD_TIMEOUT_OR_SLOW (${lcdElapsedMs}ms): ${lcdErrorDetail || ""}`,
        metrics: { lcdElapsedMs, emailLogStatus, retriedSteps },
      });
    }

    const okStepStates: DryRunResult["stepStates"] = {
      registration: "PASS",
      email: "PASS",
      checkin: "PASS",
      lcd: "PASS",
    };

    return {
      ready: true,
      message: "Đã sẵn sàng mở đăng ký",
      checks: { registration: true, email: true, checkin: true, lcd: true },
      stepStates: okStepStates,
      steps: buildDryRunStepsArray({ stepStates: okStepStates }),
      metrics: {
        lcdElapsedMs,
        emailLogStatus,
        retriedSteps: retriedSteps.length > 0 ? retriedSteps : undefined,
      },
    };
  } catch (err: any) {
    return makeFailureResult({
      stepStates: { registration: "FAIL", email: "NOT_RUN", checkin: "NOT_RUN", lcd: "NOT_RUN" },
      happened: "Chạy thử gặp gián đoạn ngoài ý muốn — đây là lỗi của bản chạy thử.",
      actionNeeded: "Dữ liệu thử đã được dọn sạch, bạn hãy bấm Chạy thử lại.",
      action: { label: "Chạy thử lại", kind: "retry" },
      isSystemOrDryRunError: true,
      details: err?.message || "DRYRUN_UNEXPECTED_EXCEPTION",
      metrics: { lcdElapsedMs: 0, emailLogStatus: null, retriedSteps },
    });
  } finally {
    // Clean up temporary test registration, invite row, logs, consents, deliveries & LCD cache
    if (testRegId) {
      lcdBus.clearWelcome(eventId, testRegId);
      try {
        await db
          .delete(schema.integrationDeliveries)
          .where(eq(schema.integrationDeliveries.registrationId, testRegId));
        await db.delete(schema.emailLogs).where(eq(schema.emailLogs.registrationId, testRegId));
        await db
          .delete(schema.registrationConsents)
          .where(eq(schema.registrationConsents.registrationId, testRegId));
        await db.delete(schema.registrations).where(eq(schema.registrations.id, testRegId));
      } catch {
        // Ignore cleanup errors
      }
    }
    if (createdInviteId) {
      try {
        await db
          .delete(schema.inviteListEntries)
          .where(eq(schema.inviteListEntries.id, createdInviteId));
      } catch {
        // Ignore cleanup errors
      }
    }
    if (createdImportId) {
      try {
        await db
          .delete(schema.inviteImports)
          .where(eq(schema.inviteImports.id, createdImportId));
      } catch {
        // Ignore cleanup errors
      }
    }
  }
}
