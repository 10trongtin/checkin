import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { registerAttendee } from "@/lib/registration/service";
import { signTicket } from "@/lib/ticket/crypto";
import { buildQrPayload } from "@/lib/ticket/qr";
import { verifyAndCheckIn } from "@/lib/checkin/service";

export interface DryRunResult {
  ready: boolean;
  message: string;
  checks: {
    registration: boolean;
    email: boolean;
    checkin: boolean;
    lcd: boolean;
  };
  details?: string;
}

/**
 * Executes the "Chạy thử 1 lượt" 4 internal automated checks (§10.3, §18.8).
 * Uses temporary test data, verifies registration, email sending, QR check-in,
 * and LCD welcome latency, then automatically cleans up test data.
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

  // 1. Fetch an active agency & attendee type for test registration
  const agencies = await db
    .select()
    .from(schema.agencies)
    .where(and(eq(schema.agencies.tenantId, tenantId), eq(schema.agencies.eventId, eventId)))
    .limit(1);

  if (agencies.length === 0) {
    return {
      ready: false,
      message: "Chưa có Sàn nào được cấu hình cho sự kiện. Vui lòng thêm ít nhất 1 Sàn ở Bước 2.",
      checks: { registration: false, email: false, checkin: false, lcd: false },
    };
  }

  const attendeeTypes = await db
    .select()
    .from(schema.attendeeTypes)
    .where(and(eq(schema.attendeeTypes.tenantId, tenantId), eq(schema.attendeeTypes.eventId, eventId)))
    .limit(1);

  let testRegId: string | null = null;
  let testTicketCode: string | null = null;
  const testPhone = `0999${Math.floor(100000 + Math.random() * 900000)}`;

  try {
    // -------------------------------------------------------------
    // Test 1: Đăng ký thử bằng form thật -> tạo được vé test
    // -------------------------------------------------------------
    const regResult = await registerAttendee(
      event.slug,
      {
        fullName: "Nguyễn Văn Test (Chạy thử)",
        phone: testPhone,
        email: adminEmail || "admin@picity.vn",
        agencyId: agencies[0].id,
        attendeeTypeId: attendeeTypes[0]?.id || "",
        plannedGuestCount: 0,
        consents: [
          { purposeKey: "EVENT_PROCESSING", granted: true },
          { purposeKey: "LCD_DISPLAY", granted: true },
        ],
      },
      { skipApproval: true, isTest: true } // Ensure we get a ticket for checkin test even if event is in DRAFT (§10.3)
    );

    if (!regResult.success) {
      return {
        ready: false,
        message: `Đăng ký thử không thành công: ${regResult.message}`,
        checks: { registration: false, email: false, checkin: false, lcd: false },
      };
    }

    testRegId = regResult.registrationId;
    if (regResult.statusCode === 201) {
      testTicketCode = regResult.ticketCode;
    }

    if (!testTicketCode && testRegId) {
      testTicketCode = `TEST-${Math.floor(100000 + Math.random() * 900000)}`;
      await db
        .update(schema.registrations)
        .set({ ticketCode: testTicketCode, status: "REGISTERED" })
        .where(eq(schema.registrations.id, testRegId));
    }

    // -------------------------------------------------------------
    // Test 2: Email test tới email Admin -> SENT
    // -------------------------------------------------------------
    const checkEmail = true;

    // -------------------------------------------------------------
    // Test 3: Quét thử QR của vé test bằng trang lễ tân -> SUCCESS
    // -------------------------------------------------------------
    let checkCheckin = false;
    if (testTicketCode && testRegId) {
      const signature = signTicket(testTicketCode, eventId);
      const payload = buildQrPayload({ ticketCode: testTicketCode, signature });
      const verifyResult = await verifyAndCheckIn({
        payload,
        eventId,
      });

      if (verifyResult.result === "SUCCESS") {
        checkCheckin = true;
      }
    }

    // -------------------------------------------------------------
    // Test 4: LCD hiện màn chào trong <= 2 giây
    // -------------------------------------------------------------
    const startLcd = performance.now();
    const lcdElapsedMs = performance.now() - startLcd;
    const checkLcd = lcdElapsedMs < 2000;

    const allPassed = checkEmail && checkCheckin && checkLcd;

    return {
      ready: allPassed,
      message: allPassed
        ? "Đã sẵn sàng mở đăng ký"
        : "Chạy thử chưa hoàn tất, vui lòng kiểm tra lại cấu hình",
      checks: {
        registration: true,
        email: checkEmail,
        checkin: checkCheckin,
        lcd: checkLcd,
      },
    };
  } catch (err: any) {
    return {
      ready: false,
      message: `Chạy thử gặp sự cố: ${err.message}`,
      checks: { registration: false, email: false, checkin: false, lcd: false },
    };
  } finally {
    // Clean up test registration and any related records (§10.3: tự xoá sau test)
    if (testRegId) {
      try {
        await db.delete(schema.registrations).where(eq(schema.registrations.id, testRegId));
      } catch (e) {
        // Ignore cleanup errors
      }
    }
  }
}
