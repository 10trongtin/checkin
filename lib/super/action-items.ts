import { and, asc, desc, eq, lt } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { getSystemLockdownState } from "@/lib/super/system-settings";

export type ActionItemPriority = "KHAN" | "CAN_LAM";

export interface SuperActionItem {
  id: string;
  sourceType:
    | "LOCKDOWN_ACTIVE"
    | "JOB_FAILED"
    | "TICKET_OVERDUE_24H"
    | "TENANT_EXPIRING_SOON"
    | "TENANT_TRIAL_EXPIRING"
    | "DATA_REQUEST_PENDING"
    | "DSR_OVERDUE";
  priority: ActionItemPriority;
  tenantId: string | null;
  tenantName: string | null;
  description: string;
  createdAt: string;
  actionLabel: string;
  targetTab?: string;
  targetHref?: string;
}

export async function listSuperActionItems(now: Date = new Date()) {
  const nowMs = now.getTime();
  const twentyFourHoursAgoIso = new Date(nowMs - 24 * 3600 * 1000).toISOString();
  const thirtyDaysAheadMs = nowMs + 30 * 86400 * 1000;
  const threeDaysAheadMs = nowMs + 3 * 86400 * 1000;
  const thirtyDaysAgoMs = nowMs - 30 * 86400 * 1000;

  const [lockdown, failedJobs, overdueTickets, tenants, pendingDataReqs] = await Promise.all([
    getSystemLockdownState(),
    db
      .select({
        id: schema.jobs.id,
        tenantId: schema.jobs.tenantId,
        tenantName: schema.tenants.name,
        type: schema.jobs.type,
        createdAt: schema.jobs.createdAt,
      })
      .from(schema.jobs)
      .leftJoin(schema.tenants, eq(schema.jobs.tenantId, schema.tenants.id))
      .where(eq(schema.jobs.status, "FAILED"))
      .orderBy(desc(schema.jobs.createdAt))
      .limit(20),
    db
      .select({
        id: schema.supportTickets.id,
        tenantId: schema.supportTickets.tenantId,
        tenantName: schema.tenants.name,
        title: schema.supportTickets.title,
        createdAt: schema.supportTickets.createdAt,
      })
      .from(schema.supportTickets)
      .leftJoin(schema.tenants, eq(schema.supportTickets.tenantId, schema.tenants.id))
      .where(
        and(
          eq(schema.supportTickets.status, "OPEN"),
          lt(schema.supportTickets.createdAt, twentyFourHoursAgoIso)
        )
      )
      .orderBy(asc(schema.supportTickets.createdAt))
      .limit(20),
    db
      .select({
        id: schema.tenants.id,
        name: schema.tenants.name,
        plan: schema.tenants.plan,
        planExpiresAt: schema.tenants.planExpiresAt,
        createdAt: schema.tenants.createdAt,
      })
      .from(schema.tenants)
      .where(eq(schema.tenants.status, "ACTIVE")),
    db
      .select({
        id: schema.tenantDataRequests.id,
        tenantId: schema.tenantDataRequests.tenantId,
        tenantName: schema.tenants.name,
        type: schema.tenantDataRequests.type,
        createdAt: schema.tenantDataRequests.createdAt,
      })
      .from(schema.tenantDataRequests)
      .leftJoin(schema.tenants, eq(schema.tenantDataRequests.tenantId, schema.tenants.id))
      .where(eq(schema.tenantDataRequests.status, "PENDING"))
      .orderBy(asc(schema.tenantDataRequests.createdAt))
      .limit(20),
  ]);

  const items: SuperActionItem[] = [];

  if (lockdown.enabled) {
    items.push({
      id: "lockdown-active",
      sourceType: "LOCKDOWN_ACTIVE",
      priority: "KHAN",
      tenantId: null,
      tenantName: "Toàn hệ thống",
      description: `Khoá khẩn cấp đang BẬT${lockdown.reason ? `: ${lockdown.reason}` : ""}`,
      createdAt: lockdown.updatedAt || now.toISOString(),
      actionLabel: "Mở khoá / Kiểm tra",
      targetTab: "compliance",
    });
  }

  for (const j of failedJobs) {
    items.push({
      id: `job-${j.id}`,
      sourceType: "JOB_FAILED",
      priority: "KHAN",
      tenantId: j.tenantId,
      tenantName: j.tenantName || "Hệ thống",
      description: `Job ${j.type} thất bại cần chạy lại`,
      createdAt: j.createdAt,
      actionLabel: "Xem & chạy lại",
      targetTab: "ops",
    });
  }

  for (const r of pendingDataReqs) {
    const reqMs = new Date(r.createdAt).getTime();
    const overdue = Number.isFinite(reqMs) && reqMs < thirtyDaysAgoMs;
    items.push({
      id: `data-req-${r.id}`,
      sourceType: "DATA_REQUEST_PENDING",
      priority: overdue ? "KHAN" : "CAN_LAM",
      tenantId: r.tenantId,
      tenantName: r.tenantName || "Tổ chức",
      description: `Yêu cầu ${r.type === "DELETE" ? "xoá" : "xuất"} dữ liệu tổ chức đang chờ xử lý`,
      createdAt: r.createdAt,
      actionLabel: "Xử lý yêu cầu",
      targetTab: "compliance",
    });
  }

  for (const t of overdueTickets) {
    items.push({
      id: `ticket-${t.id}`,
      sourceType: "TICKET_OVERDUE_24H",
      priority: "CAN_LAM",
      tenantId: t.tenantId,
      tenantName: t.tenantName || "Tổ chức",
      description: `Ticket mở quá 24h chưa trả lời: ${t.title}`,
      createdAt: t.createdAt,
      actionLabel: "Trả lời ticket",
      targetTab: "support",
    });
  }

  let expiringSoonCount = 0;
  let trialExpiringCount = 0;
  for (const t of tenants) {
    if (!t.planExpiresAt) continue;
    const expMs = new Date(t.planExpiresAt).getTime();
    if (!Number.isFinite(expMs)) continue;
    if (expMs <= threeDaysAheadMs && expMs >= nowMs - 7 * 86400 * 1000) {
      trialExpiringCount++;
      items.push({
        id: `trial-${t.id}`,
        sourceType: "TENANT_TRIAL_EXPIRING",
        priority: "CAN_LAM",
        tenantId: t.id,
        tenantName: t.name,
        description: `Gói ${t.plan} sắp hết hạn / hết trial trong ≤ 3 ngày`,
        createdAt: t.planExpiresAt,
        actionLabel: "Gia hạn / Đổi gói",
        targetHref: `/super/tenants/${t.id}`,
      });
    } else if (expMs <= thirtyDaysAheadMs && expMs > threeDaysAheadMs) {
      expiringSoonCount++;
      items.push({
        id: `exp-${t.id}`,
        sourceType: "TENANT_EXPIRING_SOON",
        priority: "CAN_LAM",
        tenantId: t.id,
        tenantName: t.name,
        description: `Gói ${t.plan} sắp hết hạn trong ≤ 30 ngày`,
        createdAt: t.planExpiresAt,
        actionLabel: "Xem tổ chức",
        targetHref: `/super/tenants/${t.id}`,
      });
    }
  }

  // 6. Overdue DSRs (§28.11)
  const overdueDsrs = await db
    .select({
      id: schema.dataSubjectRequests.id,
      tenantId: schema.dataSubjectRequests.tenantId,
      tenantName: schema.tenants.name,
      requesterName: schema.dataSubjectRequests.requesterName,
      type: schema.dataSubjectRequests.type,
      dueAt: schema.dataSubjectRequests.dueAt,
      createdAt: schema.dataSubjectRequests.createdAt,
      status: schema.dataSubjectRequests.status,
    })
    .from(schema.dataSubjectRequests)
    .leftJoin(schema.tenants, eq(schema.dataSubjectRequests.tenantId, schema.tenants.id))
    .where(lt(schema.dataSubjectRequests.dueAt, now.toISOString()))
    .orderBy(asc(schema.dataSubjectRequests.dueAt))
    .limit(20);

  for (const dsr of overdueDsrs) {
    if (dsr.status !== "PENDING" && dsr.status !== "IN_PROGRESS") continue;
    items.push({
      id: `dsr_overdue_${dsr.id}`,
      sourceType: "DSR_OVERDUE",
      priority: "KHAN",
      tenantId: dsr.tenantId,
      tenantName: dsr.tenantName ?? null,
      description: `Yêu cầu dữ liệu (${dsr.type}) của ${dsr.requesterName} đã quá hạn (${dsr.dueAt.slice(0, 10)})`,
      createdAt: dsr.createdAt,
      actionLabel: "Xử lý DSR",
      targetTab: "compliance",
    });
  }

  // Sort: KHAN first, then oldest createdAt first
  items.sort((a, b) => {
    if (a.priority !== b.priority) {
      return a.priority === "KHAN" ? -1 : 1;
    }
    return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
  });

  return {
    items: items.slice(0, 20),
    totalCount: items.length,
    countsByType: {
      lockdownActive: lockdown.enabled ? 1 : 0,
      jobsFailed: failedJobs.length,
      ticketsOverdue24h: overdueTickets.length,
      tenantsExpiringSoon: expiringSoonCount,
      tenantsTrialExpiring: trialExpiringCount,
      dataRequestsPending: pendingDataReqs.length,
      refundsPending: 0,
      unmatchedPayments: 0,
    },
  };
}
