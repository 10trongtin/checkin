import { and, desc, eq, gt, isNull, lte, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { logAudit } from "@/lib/audit/log";
import { escapeHtml } from "@/lib/email/composer";
import { resolveEmailSettings, sendEmailWithProvider } from "@/lib/email/service";

const MAX_BREAK_GLASS_MINUTES = 30;
const MIN_REASON_LENGTH = 10;

function createBreakGlassError(message: string, statusCode: number, code: string): Error {
  const err: any = new Error(message);
  err.statusCode = statusCode;
  err.code = code;
  return err;
}

export async function listBreakGlassSessions(limit = 30) {
  const rows = await db
    .select({
      id: schema.breakGlassSessions.id,
      superAdminId: schema.breakGlassSessions.superAdminId,
      superAdminName: schema.users.name,
      superAdminEmail: schema.users.email,
      tenantId: schema.breakGlassSessions.tenantId,
      tenantName: schema.tenants.name,
      tenantSlug: schema.tenants.slug,
      reason: schema.breakGlassSessions.reason,
      scopeNote: schema.breakGlassSessions.scopeNote,
      notifiedEmails: schema.breakGlassSessions.notifiedEmails,
      startedAt: schema.breakGlassSessions.startedAt,
      expiresAt: schema.breakGlassSessions.expiresAt,
      endedAt: schema.breakGlassSessions.endedAt,
      createdAt: schema.breakGlassSessions.createdAt,
    })
    .from(schema.breakGlassSessions)
    .leftJoin(schema.users, eq(schema.breakGlassSessions.superAdminId, schema.users.id))
    .leftJoin(schema.tenants, eq(schema.breakGlassSessions.tenantId, schema.tenants.id))
    .orderBy(desc(schema.breakGlassSessions.createdAt))
    .limit(limit);

  const nowMs = Date.now();
  return rows.map((r) => ({
    ...r,
    isActive: !r.endedAt && new Date(r.expiresAt).getTime() > nowMs,
  }));
}

export async function startBreakGlassSession(
  actorUserId: string,
  input: {
    tenantId: string;
    reason: string;
    scopeNote?: string;
    durationMinutes?: number;
  },
  ip?: string | null
) {
  const reason = input.reason?.trim() || "";
  if (reason.length < MIN_REASON_LENGTH) {
    throw createBreakGlassError(
      `Bắt buộc nhập lý do truy cập hỗ trợ khẩn cấp (tối thiểu ${MIN_REASON_LENGTH} ký tự).`,
      422,
      "BREAK_GLASS_REASON_REQUIRED"
    );
  }

  if (
    input.durationMinutes !== undefined &&
    Number(input.durationMinutes) > MAX_BREAK_GLASS_MINUTES
  ) {
    throw createBreakGlassError(
      `Phiên break-glass chỉ được phép tối đa ${MAX_BREAK_GLASS_MINUTES} phút.`,
      422,
      "BREAK_GLASS_DURATION_EXCEEDED"
    );
  }

  const durationMinutes = Math.min(
    MAX_BREAK_GLASS_MINUTES,
    Math.max(5, Math.floor(Number(input.durationMinutes ?? MAX_BREAK_GLASS_MINUTES)))
  );

  const [tenant] = await db
    .select()
    .from(schema.tenants)
    .where(eq(schema.tenants.id, input.tenantId))
    .limit(1);

  if (!tenant) {
    throw createBreakGlassError("Tổ chức không tồn tại.", 404, "TENANT_NOT_FOUND");
  }

  // Auto-close only expired un-ended sessions; reject if an active session is already open (§9.3 API #45)
  const now = new Date();
  const nowIso = now.toISOString();

  await db
    .update(schema.breakGlassSessions)
    .set({ endedAt: schema.breakGlassSessions.expiresAt, endedBy: actorUserId })
    .where(
      and(
        eq(schema.breakGlassSessions.superAdminId, actorUserId),
        eq(schema.breakGlassSessions.tenantId, tenant.id),
        isNull(schema.breakGlassSessions.endedAt),
        lte(schema.breakGlassSessions.expiresAt, nowIso)
      )
    );

  const [openSession] = await db
    .select({ id: schema.breakGlassSessions.id, expiresAt: schema.breakGlassSessions.expiresAt })
    .from(schema.breakGlassSessions)
    .where(
      and(
        eq(schema.breakGlassSessions.superAdminId, actorUserId),
        eq(schema.breakGlassSessions.tenantId, tenant.id),
        isNull(schema.breakGlassSessions.endedAt),
        gt(schema.breakGlassSessions.expiresAt, nowIso)
      )
    )
    .limit(1);

  if (openSession) {
    throw createBreakGlassError(
      "Bạn đang có 1 phiên hỗ trợ khẩn cấp (break-glass) đang mở cho tổ chức này. Vui lòng kết thúc phiên cũ trước khi mở phiên mới.",
      409,
      "BREAK_GLASS_ALREADY_OPEN"
    );
  }

  // Collect tenant Admins + contactEmail to send automatic break-glass alert email (§10.8 Group 9)
  const tenantAdmins = await db
    .select({ email: schema.users.email })
    .from(schema.users)
    .where(
      and(
        eq(schema.users.tenantId, tenant.id),
        eq(schema.users.role, "ADMIN"),
        eq(schema.users.isActive, true)
      )
    );

  const recipientSet = new Set<string>();
  for (const a of tenantAdmins) {
    if (a.email) recipientSet.add(a.email.trim().toLowerCase());
  }
  if (tenant.contactEmail) {
    recipientSet.add(tenant.contactEmail.trim().toLowerCase());
  }
  const notifiedEmails = Array.from(recipientSet);

  const expiresAt = new Date(now.getTime() + durationMinutes * 60 * 1000).toISOString();

  const [session] = await db
    .insert(schema.breakGlassSessions)
    .values({
      superAdminId: actorUserId,
      tenantId: tenant.id,
      reason,
      scopeNote: input.scopeNote?.trim() || null,
      notifiedEmails,
      startedAt: nowIso,
      expiresAt,
    })
    .returning();

  // Send system email alert to tenant (does NOT touch tenant email_logs quota/stats)
  let emailNotificationStatus: { attempted: number; sent: number; failed: number } = {
    attempted: notifiedEmails.length,
    sent: 0,
    failed: 0,
  };

  if (notifiedEmails.length > 0) {
    try {
      const sysEmail = await resolveEmailSettings(null);
      const vnTime = new Intl.DateTimeFormat("vi-VN", {
        timeZone: "Asia/Ho_Chi_Minh",
        hour: "2-digit",
        minute: "2-digit",
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
      }).format(now);

      const subject = `[Thông báo bảo mật] Super Admin truy cập hỗ trợ khẩn cấp — ${tenant.name}`;
      const html = `<div style="font-family:sans-serif;max-width:560px;margin:0 auto;padding:20px;color:#0f172a">
        <h2 style="color:#b91c1c;margin-top:0">Thông báo truy cập hỗ trợ khẩn cấp (Break-glass)</h2>
        <p>Super Admin hệ thống đã mở phiên hỗ trợ khẩn cấp cho tổ chức <strong>${escapeHtml(tenant.name)}</strong> lúc <strong>${escapeHtml(vnTime)}</strong> (hết hạn tự động sau tối đa ${durationMinutes} phút).</p>
        <p><strong>Lý do truy cập:</strong> ${escapeHtml(reason)}</p>
        <p style="font-size:12px;color:#64748b">Mọi thao tác trong phiên đều được ghi vết vĩnh viễn trong Nhật ký hệ thống (Audit Log). Super Admin chỉ tra cứu đơn lẻ để xử lý sự cố, không duyệt danh sách khách hàng loạt.</p>
      </div>`;
      const text = `Super Admin đã truy cập hỗ trợ cho ${tenant.name} lúc ${vnTime} (tối đa ${durationMinutes} phút) vì lý do: ${reason}`;

      for (const recipient of notifiedEmails) {
        try {
          await sendEmailWithProvider(
            {
              to: recipient,
              fromName: sysEmail.fromName,
              fromEmail: sysEmail.fromEmail,
              replyTo: sysEmail.replyTo || undefined,
              subject,
              html,
              text,
            },
            sysEmail
          );
          emailNotificationStatus.sent++;
        } catch {
          emailNotificationStatus.failed++;
        }
      }
    } catch {
      emailNotificationStatus.failed = notifiedEmails.length;
    }
  }

  await logAudit({
    tenantId: tenant.id,
    actorUserId,
    action: "break_glass.start",
    entityType: "break_glass_session",
    entityId: session.id,
    detail: {
      break_glass: true,
      sessionId: session.id,
      reason,
      scopeNote: session.scopeNote,
      durationMinutes,
      expiresAt,
      notifiedEmails,
      emailNotificationStatus,
    },
    ip,
  });

  return {
    session: { ...session, isActive: true },
    emailNotificationStatus,
  };
}

export async function endBreakGlassSession(
  actorUserId: string,
  sessionId: string,
  ip?: string | null
) {
  const [session] = await db
    .select()
    .from(schema.breakGlassSessions)
    .where(eq(schema.breakGlassSessions.id, sessionId))
    .limit(1);

  if (!session) {
    throw createBreakGlassError("Phiên hỗ trợ không tồn tại.", 404, "NOT_FOUND");
  }

  if (session.endedAt) {
    return { ...session, isActive: false };
  }

  const nowIso = new Date().toISOString();
  const [updated] = await db
    .update(schema.breakGlassSessions)
    .set({ endedAt: nowIso, endedBy: actorUserId })
    .where(eq(schema.breakGlassSessions.id, sessionId))
    .returning();

  await logAudit({
    tenantId: updated.tenantId,
    actorUserId,
    action: "break_glass.end",
    entityType: "break_glass_session",
    entityId: updated.id,
    detail: {
      break_glass: true,
      sessionId: updated.id,
      endedEarly: new Date(updated.expiresAt).getTime() > Date.now(),
    },
    ip,
  });

  return { ...updated, isActive: false };
}

/**
 * Single-record emergency lookup ONLY when an active break-glass session exists (§10.8 Group 9 & Hard Limit #4).
 * Refuses bulk listing / prefix wildcard queries; requires exact ticketCode OR exact email.
 */
export async function lookupSingleRegistrationInBreakGlass(
  actorUserId: string,
  input: {
    sessionId: string;
    ticketCode?: string;
    email?: string;
  },
  ip?: string | null
) {
  const nowIso = new Date().toISOString();
  const [session] = await db
    .select()
    .from(schema.breakGlassSessions)
    .where(
      and(
        eq(schema.breakGlassSessions.id, input.sessionId),
        eq(schema.breakGlassSessions.superAdminId, actorUserId)
      )
    )
    .limit(1);

  if (!session) {
    throw createBreakGlassError("Không tìm thấy phiên Break-glass hợp lệ.", 403, "BREAK_GLASS_REQUIRED");
  }
  if (session.endedAt || new Date(session.expiresAt).getTime() <= Date.now()) {
    throw createBreakGlassError(
      "Phiên Break-glass đã hết hạn hoặc đã đóng. Vui lòng mở phiên mới kèm lý do.",
      403,
      "BREAK_GLASS_EXPIRED"
    );
  }

  const exactTicketCode = input.ticketCode?.trim().toUpperCase();
  const exactEmail = input.email?.trim().toLowerCase();

  if ((!exactTicketCode && !exactEmail) || (exactTicketCode && exactEmail)) {
    throw createBreakGlassError(
      "Vui lòng nhập chính xác 1 mã vé HOẶC 1 email khách đơn lẻ (không hỗ trợ duyệt hàng loạt).",
      422,
      "EXACT_SINGLE_LOOKUP_REQUIRED"
    );
  }

  const [reg] = await db
    .select({
      id: schema.registrations.id,
      tenantId: schema.registrations.tenantId,
      eventId: schema.registrations.eventId,
      eventName: schema.events.name,
      eventSlug: schema.events.slug,
      ticketCode: schema.registrations.ticketCode,
      fullName: schema.registrations.fullName,
      email: schema.registrations.email,
      status: schema.registrations.status,
      registrationSource: schema.registrations.registrationSource,
      checkedInAt: schema.registrations.checkedInAt,
      createdAt: schema.registrations.createdAt,
    })
    .from(schema.registrations)
    .leftJoin(schema.events, eq(schema.registrations.eventId, schema.events.id))
    .where(
      and(
        eq(schema.registrations.tenantId, session.tenantId),
        exactTicketCode
          ? sql`UPPER(${schema.registrations.ticketCode}) = ${exactTicketCode}`
          : sql`LOWER(${schema.registrations.email}) = ${exactEmail}`
      )
    )
    .orderBy(desc(schema.registrations.createdAt))
    .limit(1);

  const recentEmailLogs = reg
    ? await db
        .select({
          id: schema.emailLogs.id,
          type: schema.emailLogs.type,
          status: schema.emailLogs.status,
          sentBy: schema.emailLogs.sentBy,
          errorMessage: schema.emailLogs.errorMessage,
          createdAt: schema.emailLogs.createdAt,
        })
        .from(schema.emailLogs)
        .where(
          and(
            eq(schema.emailLogs.tenantId, session.tenantId),
            eq(schema.emailLogs.registrationId, reg.id)
          )
        )
        .orderBy(desc(schema.emailLogs.createdAt))
        .limit(10)
    : [];

  await logAudit({
    tenantId: session.tenantId,
    actorUserId,
    action: "break_glass.lookup_registration",
    entityType: "registration",
    entityId: reg?.id || null,
    detail: {
      break_glass: true,
      sessionId: session.id,
      reason: session.reason,
      lookupMode: exactTicketCode ? "ticketCode" : "email",
      found: Boolean(reg),
      nowCheckedAt: nowIso,
    },
    ip,
  });

  return {
    registration: reg || null,
    emailLogs: recentEmailLogs,
  };
}
