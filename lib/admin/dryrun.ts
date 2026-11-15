import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { eq, and, asc } from "drizzle-orm";
import { registerAttendee } from "@/lib/registration/service";
import { signTicket } from "@/lib/ticket/crypto";
import { buildQrPayload } from "@/lib/ticket/qr";
import { verifyAndCheckIn } from "@/lib/checkin/service";
import { sendRegistrationEmail } from "@/lib/email/service";
import { lcdBus, type LcdWelcomeMessage } from "@/lib/lcd/events";
import { getLcdState } from "@/lib/lcd/service";

export interface DryRunResult {
  ready: boolean;
  message: string;
  checks: {
    registration: boolean;
    email: boolean;
    checkin: boolean;
    lcd: boolean;
  };
  metrics?: {
    lcdElapsedMs: number;
    emailLogStatus: string | null;
  };
  details?: string;
}

/**
 * Executes the "Chạy thử 1 lượt" 4 internal automated checks (§10.3, §18.8).
 * Uses temporary test data, verifies real registration, real email sending to adminEmail,
 * real QR check-in, and real LCD broadcast + state latency <= 2000ms, then cleans up test data.
 */
export async function runEventDryRun(
  tenantId: string,
  eventId: string,
  adminEmail: string
): Promise<DryRunResult> {
  const eventList = await db
    .select()
    .from(schema.events)
    .where(and(eq(schema.events.id, eventId), eq(schema.events.tenantId, tenantId)))
    .limit(1);

  if (eventList.length === 0) {
    return {
      ready: false,
      message: "Không tìm thấy sự kiện để chạy thử.",
      checks: { registration: false, email: false, checkin: false, lcd: false },
    };
  }

  const event = eventList[0];

  // 1. Fetch an active agency & attendee type (and active time slot when slotsEnabled)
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
    .limit(1);

  if (agencies.length === 0) {
    return {
      ready: false,
      message: "Chưa có Sàn nào đang hoạt động cho sự kiện. Vui lòng thêm ít nhất 1 Sàn ở Bước 2.",
      checks: { registration: false, email: false, checkin: false, lcd: false },
    };
  }

  const attendeeTypes = await db
    .select()
    .from(schema.attendeeTypes)
    .where(
      and(
        eq(schema.attendeeTypes.tenantId, tenantId),
        eq(schema.attendeeTypes.eventId, eventId),
        eq(schema.attendeeTypes.isActive, true)
      )
    )
    .orderBy(asc(schema.attendeeTypes.sortOrder))
    .limit(1);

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
      return {
        ready: false,
        message: "Sự kiện đang bật chia khung giờ nhưng chưa có khung giờ hoạt động. Vui lòng tạo ở Bước 2.",
        checks: { registration: false, email: false, checkin: false, lcd: false },
      };
    }
    timeSlotId = activeSlots[0].id;
  }

  let testRegId: string | null = null;
  let testTicketCode: string | null = null;
  const testPhone = `0999${Math.floor(100000 + Math.random() * 900000)}`;
  const targetEmail = (adminEmail || "").trim() || "admin@picity.vn";

  // Build valid dummy values for all enabled required customFields in formConfig (§15.1)
  const rawFormConfig = (event.formConfig && typeof event.formConfig === "object"
    ? event.formConfig
    : {}) as Record<string, any>;
  const dryRunCustomFields: Record<string, string | number> = {};
  if (Array.isArray(rawFormConfig.customFields)) {
    for (const cf of rawFormConfig.customFields) {
      if (!cf || !cf.key || cf.enabled === false || !cf.required) continue;
      if (cf.type === "number") {
        dryRunCustomFields[String(cf.key)] = 1;
      } else if (cf.type === "select" && Array.isArray(cf.options) && cf.options.length > 0) {
        dryRunCustomFields[String(cf.key)] = String(cf.options[0]);
      } else {
        dryRunCustomFields[String(cf.key)] = "Giá trị chạy thử";
      }
    }
  }

  try {
    // -------------------------------------------------------------
    // Test 1: Đăng ký thử bằng form thật -> tạo được vé test
    // -------------------------------------------------------------
    const regResult = await registerAttendee(
      event.slug,
      {
        fullName: "Nguyễn Văn Test (Chạy thử)",
        phone: testPhone,
        email: targetEmail,
        agencyId: agencies[0].id,
        attendeeTypeId: attendeeTypes[0]?.id || "",
        timeSlotId,
        plannedGuestCount: 0,
        customFields: dryRunCustomFields,
        consents: [
          { purposeKey: "EVENT_PROCESSING", granted: true },
          { purposeKey: "LCD_DISPLAY", granted: true },
        ],
      },
      { skipApproval: true, isTest: true }
    );

    if (!regResult.success) {
      return {
        ready: false,
        message: `Đăng ký thử không thành công: ${regResult.message}`,
        checks: { registration: false, email: false, checkin: false, lcd: false },
        details: regResult.code,
      };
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
    // Test 2: Gửi email test thật tới email Admin -> kiểm tra email_logs SENT
    // -------------------------------------------------------------
    let checkEmail = false;
    let emailLogStatus: string | null = null;
    let emailErrorDetail: string | undefined;

    try {
      const emailRes = await sendRegistrationEmail({
        registrationId: testRegId,
        type: "INVITATION",
        sentBy: "SYSTEM",
      });

      const [logRow] = await db
        .select({ status: schema.emailLogs.status, errorMessage: schema.emailLogs.errorMessage })
        .from(schema.emailLogs)
        .where(eq(schema.emailLogs.id, emailRes.emailLogId))
        .limit(1);

      emailLogStatus = logRow?.status || null;
      checkEmail = emailRes.success === true && emailLogStatus === "SENT";
      if (!checkEmail) {
        emailErrorDetail =
          emailRes.errorMessage || logRow?.errorMessage || "Email test chưa đạt trạng thái SENT";
      }
    } catch (emailErr: any) {
      emailErrorDetail = emailErr.message || "Lỗi hệ thống gửi email";
    }

    // -------------------------------------------------------------
    // Test 3 & 4: Quét QR + theo dõi pipeline LCD welcome thật <= 2000ms
    // -------------------------------------------------------------
    let checkCheckin = false;
    let checkLcd = false;
    let lcdElapsedMs = 0;
    let lcdErrorDetail: string | undefined;

    if (testTicketCode && testRegId) {
      const targetRegId = testRegId;
      const lcdToken =
        typeof (event.lcdConfig as any)?.token === "string"
          ? ((event.lcdConfig as any).token as string).trim()
          : "";

      let receivedWelcome = false;
      let timerId: ReturnType<typeof setTimeout> | null = null;
      let onWelcome: ((msg: LcdWelcomeMessage) => void) | null = null;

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
        }, 2000);
      });

      const startLcd = performance.now();
      const signature = signTicket(testTicketCode, eventId);
      const payload = buildQrPayload({ ticketCode: testTicketCode, signature });
      const verifyResult = await verifyAndCheckIn({
        payload,
        eventId,
      });

      if (verifyResult.result === "SUCCESS") {
        checkCheckin = true;
        await welcomePromise;
        if (!receivedWelcome) {
          lcdElapsedMs = Math.round((performance.now() - startLcd) * 100) / 100;
          lcdErrorDetail = "Màn hình LCD không nhận được tín hiệu chào trong 2 giây";
        } else if (!lcdToken) {
          lcdErrorDetail = "Thiếu mã truy cập màn hình LCD (lcdConfig.token)";
        } else {
          const lcdState = await getLcdState(eventId, lcdToken);
          const totalElapsedMs = Math.round((performance.now() - startLcd) * 100) / 100;
          lcdElapsedMs = totalElapsedMs;
          const matchesWelcome =
            lcdState?.activeWelcome?.registrationId === targetRegId ||
            Boolean(lcdState?.recentCheckins.some((c) => c.id === targetRegId));

          if (matchesWelcome && totalElapsedMs <= 2000) {
            checkLcd = true;
          } else if (!matchesWelcome) {
            lcdErrorDetail = "Dữ liệu LCD không phản ánh lượt check-in vừa thực hiện";
          } else {
            lcdErrorDetail = `LCD phản hồi quá chậm (${totalElapsedMs}ms > 2000ms)`;
          }
        }
      } else {
        if (timerId) clearTimeout(timerId);
        if (onWelcome) lcdBus.off(`welcome:${eventId}`, onWelcome);
        lcdErrorDetail = `Không kiểm tra được LCD vì check-in thất bại (${verifyResult.result})`;
      }
    }

    const allPassed = checkEmail && checkCheckin && checkLcd;
    const failureReasons: string[] = [];
    if (!checkEmail) failureReasons.push(`Email: ${emailErrorDetail || "Thất bại"}`);
    if (!checkCheckin) failureReasons.push("Check-in QR: Không thành công");
    if (!checkLcd) failureReasons.push(`LCD: ${lcdErrorDetail || "Không đạt <= 2 giây"}`);

    return {
      ready: allPassed,
      message: allPassed
        ? "Đã sẵn sàng mở đăng ký"
        : `Chạy thử phát hiện lỗi: ${failureReasons.join(" • ")}`,
      checks: {
        registration: true,
        email: checkEmail,
        checkin: checkCheckin,
        lcd: checkLcd,
      },
      metrics: {
        lcdElapsedMs,
        emailLogStatus,
      },
      details: failureReasons.length > 0 ? failureReasons.join("; ") : undefined,
    };
  } catch (err: any) {
    return {
      ready: false,
      message: `Chạy thử gặp sự cố: ${err.message}`,
      checks: { registration: false, email: false, checkin: false, lcd: false },
    };
  } finally {
    // Clean up test registration, logs, consents, deliveries, jobs & LCD cache (§10.3: tự xoá sau test)
    if (testRegId) {
      lcdBus.clearWelcome(eventId, testRegId);
      try {
        await db
          .delete(schema.integrationDeliveries)
          .where(eq(schema.integrationDeliveries.registrationId, testRegId));
        await db
          .delete(schema.emailLogs)
          .where(eq(schema.emailLogs.registrationId, testRegId));
        await db
          .delete(schema.registrationConsents)
          .where(eq(schema.registrationConsents.registrationId, testRegId));
        await db
          .delete(schema.registrations)
          .where(eq(schema.registrations.id, testRegId));
      } catch {
        // Ignore cleanup errors
      }
    }
  }
}
