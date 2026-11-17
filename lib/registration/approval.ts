import { eq, and, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { generateTicketCode } from "@/lib/ticket/code";
import { signTicket } from "@/lib/ticket/crypto";
import { enqueueJob } from "@/lib/jobs/queue";

export interface ApprovalResult {
  success: boolean;
  statusCode: number;
  code?: string;
  message?: string;
  registration?: {
    id: string;
    ticketCode: string | null;
    status: string;
    ticketUrl?: string;
    approvedAt?: string | null;
  };
}

export async function approveRegistration(
  registrationId: string,
  approvedByUserId?: string | null,
  tenantId?: string
): Promise<ApprovalResult> {
  return await db.transaction(async (tx) => {
    // 1. Fetch registration
    const regList = await tx
      .select()
      .from(schema.registrations)
      .where(
        tenantId
          ? and(
              eq(schema.registrations.id, registrationId),
              eq(schema.registrations.tenantId, tenantId)
            )
          : eq(schema.registrations.id, registrationId)
      )
      .limit(1);

    if (regList.length === 0) {
      return {
        success: false,
        statusCode: 404,
        code: "REGISTRATION_NOT_FOUND",
        message: "Không tìm thấy hồ sơ đăng ký",
      };
    }

    const reg = regList[0];

    // Idempotency: if already approved/registered, return existing without generating new ticket (§23, §25.4)
    if (reg.status === "REGISTERED" && reg.ticketCode) {
      return {
        success: true,
        statusCode: 200,
        registration: {
          id: reg.id,
          ticketCode: reg.ticketCode,
          status: reg.status,
          ticketUrl: `/t/${reg.ticketCode}`,
          approvedAt: reg.approvedAt,
        },
      };
    }

    if (reg.status !== "PENDING_APPROVAL") {
      return {
        success: false,
        statusCode: 400,
        code: "INVALID_STATUS",
        message: `Chỉ hồ sơ ở trạng thái chờ duyệt mới có thể duyệt (trạng thái hiện tại: ${reg.status})`,
      };
    }

    // 2. Fetch event
    const eventList = await tx
      .select()
      .from(schema.events)
      .where(eq(schema.events.id, reg.eventId))
      .limit(1);

    if (eventList.length === 0) {
      return {
        success: false,
        statusCode: 404,
        code: "EVENT_NOT_FOUND",
        message: "Sự kiện không tồn tại",
      };
    }
    const event = eventList[0];

    // 3. Generate unique ticket code
    const ticketPrefix = event.ticketPrefix || "PCT";
    let ticketCode = "";
    let uniqueCodeFound = false;

    for (let attempt = 0; attempt < 10; attempt++) {
      const candidate = generateTicketCode(ticketPrefix);
      const existing = await tx
        .select({ id: schema.registrations.id })
        .from(schema.registrations)
        .where(eq(schema.registrations.ticketCode, candidate))
        .limit(1);

      if (existing.length === 0) {
        ticketCode = candidate;
        uniqueCodeFound = true;
        break;
      }
    }

    if (!uniqueCodeFound || !ticketCode) {
      return {
        success: false,
        statusCode: 500,
        code: "TICKET_CODE_GENERATION_FAILED",
        message: "Lỗi hệ thống khi tạo mã vé, vui lòng thử lại",
      };
    }

    const ticketSignature = signTicket(ticketCode, event.id);
    const nowIso = new Date().toISOString();
    const invitationImageUrl = `/api/public/tickets/${ticketCode}/image`;

    // 4. Update registration to REGISTERED
    await tx
      .update(schema.registrations)
      .set({
        status: "REGISTERED",
        ticketCode,
        ticketSignature,
        ticketVersion: 1,
        invitationImageUrl,
        approvedAt: nowIso,
        approvedBy: approvedByUserId || null,
        updatedAt: nowIso,
      })
      .where(eq(schema.registrations.id, reg.id));

    // 5. Enqueue background jobs (§25.4)
    // 5a. Render invitation
    await tx
      .insert(schema.jobs)
      .values({
        tenantId: event.tenantId,
        type: "RENDER_INVITATION",
        payload: {
          registrationId: reg.id,
          eventId: event.id,
          tenantId: event.tenantId,
        },
        dedupeKey: `render:${reg.id}`,
        status: "QUEUED",
        attempts: 0,
      })
      .onConflictDoNothing();

    // 5b. Create QUEUED email_logs entry + Send email (§8.4)
    const [queuedEmailLog] = await tx
      .insert(schema.emailLogs)
      .values({
        tenantId: event.tenantId,
        registrationId: reg.id,
        eventId: event.id,
        type: "INVITATION",
        toEmail: reg.email,
        subject: `Thiệp mời: ${event.name} — Mã vé ${ticketCode}`,
        status: "QUEUED",
        sentBy: "SYSTEM",
      })
      .returning({ id: schema.emailLogs.id });

    await tx
      .insert(schema.jobs)
      .values({
        tenantId: event.tenantId,
        type: "SEND_EMAIL",
        payload: {
          registrationId: reg.id,
          type: "INVITATION",
          sentBy: "SYSTEM",
          emailLogId: queuedEmailLog.id,
        },
        dedupeKey: `email_invitation:${reg.id}`,
        status: "QUEUED",
        attempts: 0,
      })
      .onConflictDoNothing();

    // 5c. Data push: REGISTRATION_APPROVED
    await tx
      .insert(schema.jobs)
      .values({
        tenantId: event.tenantId,
        type: "PUSH_REGISTRATION",
        payload: {
          eventId: event.id,
          tenantId: event.tenantId,
          registrationId: reg.id,
          eventKind: "REGISTRATION_APPROVED",
          dedupeKey: `push:approved:${reg.id}`,
        },
        dedupeKey: `push:approved:${reg.id}`,
        status: "QUEUED",
        attempts: 0,
      })
      .onConflictDoNothing();

    // 6. Record audit log
    await tx.insert(schema.auditLogs).values({
      tenantId: event.tenantId,
      actorUserId: approvedByUserId || null,
      action: "registration.approve",
      entityType: "registration",
      entityId: reg.id,
      detail: {
        ticketCode,
        previousStatus: reg.status,
      },
    });

    return {
      success: true,
      statusCode: 200,
      registration: {
        id: reg.id,
        ticketCode,
        status: "REGISTERED",
        ticketUrl: `/t/${ticketCode}`,
        approvedAt: nowIso,
      },
    };
  });
}

export async function rejectRegistration(
  registrationId: string,
  rejectedByUserId?: string | null,
  reason?: string,
  tenantId?: string
): Promise<{ success: boolean; statusCode: number; code?: string; message?: string }> {
  return await db.transaction(async (tx) => {
    const regList = await tx
      .select()
      .from(schema.registrations)
      .where(
        tenantId
          ? and(
              eq(schema.registrations.id, registrationId),
              eq(schema.registrations.tenantId, tenantId)
            )
          : eq(schema.registrations.id, registrationId)
      )
      .limit(1);

    if (regList.length === 0) {
      return {
        success: false,
        statusCode: 404,
        code: "REGISTRATION_NOT_FOUND",
        message: "Không tìm thấy hồ sơ đăng ký",
      };
    }

    const reg = regList[0];

    if (reg.status !== "PENDING_APPROVAL") {
      return {
        success: false,
        statusCode: 400,
        code: "INVALID_STATUS",
        message: `Chỉ hồ sơ ở trạng thái chờ duyệt mới có thể từ chối (trạng thái hiện tại: ${reg.status})`,
      };
    }

    const eventList = await tx
      .select()
      .from(schema.events)
      .where(eq(schema.events.id, reg.eventId))
      .limit(1);
    const event = eventList[0];

    const nowIso = new Date().toISOString();

    // Update status to REJECTED (this immediately frees held capacity §25.5)
    await tx
      .update(schema.registrations)
      .set({
        status: "REJECTED",
        rejectionReason: reason || null,
        updatedAt: nowIso,
      })
      .where(eq(schema.registrations.id, reg.id));

    // If event has notifyOnRejection: true, queue rejection email (§25.4)
    if (event && event.notifyOnRejection && reg.email) {
      const [queuedRejectionLog] = await tx
        .insert(schema.emailLogs)
        .values({
          tenantId: event.tenantId,
          registrationId: reg.id,
          eventId: event.id,
          type: "THANK_YOU",
          toEmail: reg.email,
          subject: `Thông báo kết quả đăng ký: ${event.name}`,
          status: "QUEUED",
          sentBy: "SYSTEM",
        })
        .returning({ id: schema.emailLogs.id });

      await tx
        .insert(schema.jobs)
        .values({
          tenantId: event.tenantId,
          type: "SEND_EMAIL",
          payload: {
            registrationId: reg.id,
            type: "REJECTION",
            rejectionReason: reason,
            sentBy: "SYSTEM",
            emailLogId: queuedRejectionLog.id,
          },
          dedupeKey: `email_rejection:${reg.id}`,
          status: "QUEUED",
          attempts: 0,
        })
        .onConflictDoNothing();
    }

    // Record audit log
    await tx.insert(schema.auditLogs).values({
      tenantId: event ? event.tenantId : reg.tenantId,
      actorUserId: rejectedByUserId || null,
      action: "registration.reject",
      entityType: "registration",
      entityId: reg.id,
      detail: {
        reason: reason || null,
        previousStatus: reg.status,
      },
    });

    return {
      success: true,
      statusCode: 200,
      message: "Đã từ chối hồ sơ đăng ký và giải phóng sức chứa",
    };
  });
}

export async function listPendingApprovals(eventId: string, tenantId?: string) {
  const query = db
    .select({
      id: schema.registrations.id,
      fullName: schema.registrations.fullName,
      phone: schema.registrations.phone,
      email: schema.registrations.email,
      agencyId: schema.registrations.agencyId,
      agencyName: schema.agencies.name,
      attendeeTypeId: schema.registrations.attendeeTypeId,
      attendeeTypeName: schema.attendeeTypes.name,
      timeSlotId: schema.registrations.timeSlotId,
      timeSlotLabel: schema.eventTimeSlots.label,
      plannedGuestCount: schema.registrations.plannedGuestCount,
      status: schema.registrations.status,
      createdAt: schema.registrations.createdAt,
    })
    .from(schema.registrations)
    .leftJoin(schema.agencies, eq(schema.registrations.agencyId, schema.agencies.id))
    .leftJoin(schema.attendeeTypes, eq(schema.registrations.attendeeTypeId, schema.attendeeTypes.id))
    .leftJoin(schema.eventTimeSlots, eq(schema.registrations.timeSlotId, schema.eventTimeSlots.id))
    .where(
      and(
        eq(schema.registrations.eventId, eventId),
        eq(schema.registrations.status, "PENDING_APPROVAL"),
        tenantId ? eq(schema.registrations.tenantId, tenantId) : undefined
      )
    )
    .orderBy(schema.registrations.createdAt);

  const rows = await query;
  return rows.map((r) => ({
    ...r,
    agencyName: r.agencyName || "Khách tự do",
    attendeeTypeName: r.attendeeTypeName || "Khách",
    timeSlotLabel: r.timeSlotLabel || null,
  }));
}
