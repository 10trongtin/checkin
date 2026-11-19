import { and, desc, eq, gte, lt, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  dataSnapshots,
  dataSubjectRequests,
  emailLogs,
  emailSuppressions,
  jobs,
  loginHistory,
  platformSettings,
  supportTickets,
  tenants,
} from "@/db/schema";
import { logAudit } from "@/lib/audit/log";

export type AlertRuleKey =
  | "HIGH_EMAIL_FAILURE_RATE"
  | "SPAM_COMPLAINT_DETECTED"
  | "JOB_BACKLOG"
  | "FAILED_LOGIN_SPIKE"
  | "TENANT_EXPIRING_SOON"
  | "OVERDUE_SUPPORT_TICKET"
  | "OVERDUE_DSR"
  | "NO_RECENT_SNAPSHOT";

export interface AlertRuleConfig {
  key: AlertRuleKey;
  label: string;
  description: string;
  enabled: boolean;
  threshold: number;
  unit: string;
  severity: "WARN" | "CRITICAL";
}

export interface ProactiveAlertItem {
  id: string;
  ruleKey: AlertRuleKey;
  severity: "WARN" | "CRITICAL";
  title: string;
  detail: string;
  metricValue: number;
  threshold: number;
  acknowledged: boolean;
  acknowledgedAt: string | null;
  acknowledgedBy: string | null;
  createdAt: string;
}

export const DEFAULT_ALERT_RULES: AlertRuleConfig[] = [
  {
    key: "HIGH_EMAIL_FAILURE_RATE",
    label: "Tỷ lệ email lỗi hoặc bounce cao (24h)",
    description: "Cảnh báo khi tỷ lệ email FAILED vượt ngưỡng % hoặc tỷ lệ BOUNCED > 5% trong 24h",
    enabled: true,
    threshold: 10,
    unit: "%",
    severity: "CRITICAL",
  },
  {
    key: "SPAM_COMPLAINT_DETECTED",
    label: "Phát hiện khiếu nại thư rác (Complaint)",
    description: "Cảnh báo ngay khi ghi nhận lượt khiếu nại thư rác (COMPLAINT >= ngưỡng, mặc định 1) theo §28.12",
    enabled: true,
    threshold: 1,
    unit: "lượt",
    severity: "CRITICAL",
  },
  {
    key: "JOB_BACKLOG",
    label: "Tồn đọng job nền",
    description: "Cảnh báo khi tổng số job QUEUED/FAILED vượt ngưỡng",
    enabled: true,
    threshold: 20,
    unit: "jobs",
    severity: "WARN",
  },
  {
    key: "FAILED_LOGIN_SPIKE",
    label: "Đăng nhập sai bất thường (1h)",
    description: "Cảnh báo khi số lượt đăng nhập thất bại trong 1 giờ vượt ngưỡng",
    enabled: true,
    threshold: 15,
    unit: "lượt",
    severity: "CRITICAL",
  },
  {
    key: "TENANT_EXPIRING_SOON",
    label: "Tổ chức sắp hết hạn gói",
    description: "Cảnh báo khi có tổ chức ACTIVE sắp hết hạn trong N ngày",
    enabled: true,
    threshold: 7,
    unit: "ngày",
    severity: "WARN",
  },
  {
    key: "OVERDUE_SUPPORT_TICKET",
    label: "Ticket hỗ trợ quá hạn",
    description: "Cảnh báo khi ticket OPEN chưa phản hồi quá N giờ",
    enabled: true,
    threshold: 24,
    unit: "giờ",
    severity: "WARN",
  },
  {
    key: "OVERDUE_DSR",
    label: "Yêu cầu dữ liệu cá nhân (DSR) quá hạn",
    description: "Cảnh báo khi có DSR quá hạn xử lý",
    enabled: true,
    threshold: 0,
    unit: "ngày",
    severity: "CRITICAL",
  },
  {
    key: "NO_RECENT_SNAPSHOT",
    label: "Thiếu snapshot sao lưu",
    description: "Cảnh báo khi tổ chức ACTIVE chưa có snapshot trong N giờ",
    enabled: true,
    threshold: 24,
    unit: "giờ",
    severity: "WARN",
  },
];

async function readOperationalDefaults(): Promise<Record<string, any>> {
  const [row] = await db
    .select({ operationalDefaults: platformSettings.operationalDefaults })
    .from(platformSettings)
    .where(eq(platformSettings.key, "default"))
    .limit(1);
  return ((row?.operationalDefaults as Record<string, any>) ?? {});
}

async function patchOperationalDefaults(patch: Record<string, any>) {
  const current = await readOperationalDefaults();
  const next = { ...current, ...patch };
  await db
    .update(platformSettings)
    .set({
      operationalDefaults: next,
      updatedAt: new Date().toISOString(),
    })
    .where(eq(platformSettings.key, "default"));
  return next;
}

export async function getAlertRules(): Promise<AlertRuleConfig[]> {
  const defaults = await readOperationalDefaults();
  const saved = Array.isArray(defaults.alertRules) ? defaults.alertRules : [];
  const savedMap = new Map<string, Partial<AlertRuleConfig>>(
    saved.map((r: any) => [String(r.key), r])
  );

  return DEFAULT_ALERT_RULES.map((base) => {
    const override = savedMap.get(base.key);
    return {
      ...base,
      enabled: typeof override?.enabled === "boolean" ? override.enabled : base.enabled,
      threshold:
        typeof override?.threshold === "number" && Number.isFinite(override.threshold)
          ? override.threshold
          : base.threshold,
      severity:
        override?.severity === "WARN" || override?.severity === "CRITICAL"
          ? override.severity
          : base.severity,
    };
  });
}

export async function updateAlertRules(
  updates: Array<{ key: AlertRuleKey; enabled?: boolean; threshold?: number; severity?: "WARN" | "CRITICAL" }>,
  actorUserId: string,
  ip?: string | null
) {
  const current = await getAlertRules();
  const updateMap = new Map(updates.map((u) => [u.key, u]));
  const merged = current.map((rule) => {
    const u = updateMap.get(rule.key);
    if (!u) return rule;
    return {
      ...rule,
      enabled: typeof u.enabled === "boolean" ? u.enabled : rule.enabled,
      threshold:
        typeof u.threshold === "number" && Number.isFinite(u.threshold) && u.threshold >= 0
          ? u.threshold
          : rule.threshold,
      severity: u.severity ?? rule.severity,
    };
  });

  await patchOperationalDefaults({ alertRules: merged });
  await logAudit({
    tenantId: null,
    actorUserId,
    action: "SUPER_ALERT_RULES_UPDATED",
    entityType: "platform_settings",
    entityId: null,
    detail: { rules: merged },
    ip: ip ?? null,
  });
  return merged;
}

export async function evaluateProactiveAlerts(): Promise<{
  checkedAt: string;
  unacknowledgedCount: number;
  alerts: ProactiveAlertItem[];
}> {
  const now = new Date();
  const nowIso = now.toISOString();
  const dateBucket = nowIso.slice(0, 10);
  const rules = await getAlertRules();
  const defaults = await readOperationalDefaults();
  const ackMap: Record<string, { acknowledgedBy: string; acknowledgedAt: string }> =
    defaults.acknowledgedAlerts && typeof defaults.acknowledgedAlerts === "object"
      ? defaults.acknowledgedAlerts
      : {};

  const alerts: ProactiveAlertItem[] = [];

  const pushAlert = (
    rule: AlertRuleConfig,
    title: string,
    detail: string,
    metricValue: number
  ) => {
    const id = `alert_${rule.key}_${dateBucket}`;
    const ack = ackMap[id];
    alerts.push({
      id,
      ruleKey: rule.key,
      severity: rule.severity,
      title,
      detail,
      metricValue,
      threshold: rule.threshold,
      acknowledged: Boolean(ack),
      acknowledgedAt: ack?.acknowledgedAt ?? null,
      acknowledgedBy: ack?.acknowledgedBy ?? null,
      createdAt: nowIso,
    });
  };

  for (const rule of rules) {
    if (!rule.enabled) continue;

    if (rule.key === "HIGH_EMAIL_FAILURE_RATE") {
      const since24h = new Date(now.getTime() - 24 * 3600 * 1000).toISOString();
      const rows = await db
        .select({ status: emailLogs.status, cnt: sql<number>`count(*)::int` })
        .from(emailLogs)
        .where(gte(emailLogs.createdAt, since24h))
        .groupBy(emailLogs.status);
      let total = 0;
      let failed = 0;
      let bounced = 0;
      for (const r of rows) {
        total += Number(r.cnt);
        if (r.status === "FAILED") failed += Number(r.cnt);
        if (r.status === "BOUNCED") bounced += Number(r.cnt);
      }
      const failRate = total > 0 ? Math.round((failed / total) * 100) : 0;
      const bounceRate = total > 0 ? Math.round((bounced / total) * 100) : 0;
      if ((total >= 5 && failRate > rule.threshold) || (total >= 5 && bounceRate > 5)) {
        pushAlert(
          rule,
          rule.label,
          bounceRate > 5
            ? `Có ${bounced}/${total} email bị trả về BOUNCED (${bounceRate}% > 5%) và ${failed} FAILED trong 24h.`
            : `Có ${failed}/${total} email lỗi trong 24h (${failRate}% > ngưỡng ${rule.threshold}%).`,
          Math.max(failRate, bounceRate)
        );
      }
    } else if (rule.key === "SPAM_COMPLAINT_DETECTED") {
      const rows = await db
        .select({ cnt: sql<number>`count(*)::int` })
        .from(emailSuppressions)
        .where(eq(emailSuppressions.reason, "COMPLAINT"));
      const cnt = Number(rows[0]?.cnt ?? 0);
      if (cnt >= rule.threshold) {
        pushAlert(
          rule,
          rule.label,
          `Ghi nhận ${cnt} khiếu nại thư rác (ngưỡng ${rule.threshold}) — kiểm tra ngay danh sách gửi thư của tenant liên quan.`,
          cnt
        );
      }
    } else if (rule.key === "JOB_BACKLOG") {
      const rows = await db
        .select({ cnt: sql<number>`count(*)::int` })
        .from(jobs)
        .where(sql`${jobs.status} IN ('QUEUED', 'FAILED')`);
      const cnt = Number(rows[0]?.cnt ?? 0);
      if (cnt > rule.threshold) {
        pushAlert(
          rule,
          rule.label,
          `Hiện có ${cnt} job đang chờ hoặc lỗi (ngưỡng ${rule.threshold}).`,
          cnt
        );
      }
    } else if (rule.key === "FAILED_LOGIN_SPIKE") {
      const since1h = new Date(now.getTime() - 3600 * 1000).toISOString();
      const rows = await db
        .select({ cnt: sql<number>`count(*)::int` })
        .from(loginHistory)
        .where(and(eq(loginHistory.success, false), gte(loginHistory.createdAt, since1h)));
      const cnt = Number(rows[0]?.cnt ?? 0);
      if (cnt > rule.threshold) {
        pushAlert(
          rule,
          rule.label,
          `Phát hiện ${cnt} lượt đăng nhập thất bại trong 1 giờ qua (ngưỡng ${rule.threshold}).`,
          cnt
        );
      }
    } else if (rule.key === "TENANT_EXPIRING_SOON") {
      const deadlineIso = new Date(now.getTime() + rule.threshold * 86400 * 1000).toISOString();
      const rows = await db
        .select({ cnt: sql<number>`count(*)::int` })
        .from(tenants)
        .where(
          and(
            eq(tenants.status, "ACTIVE"),
            lt(tenants.planExpiresAt, deadlineIso),
            gte(tenants.planExpiresAt, nowIso)
          )
        );
      const cnt = Number(rows[0]?.cnt ?? 0);
      if (cnt > 0) {
        pushAlert(
          rule,
          rule.label,
          `Có ${cnt} tổ chức ACTIVE sắp hết hạn trong ${rule.threshold} ngày tới.`,
          cnt
        );
      }
    } else if (rule.key === "OVERDUE_SUPPORT_TICKET") {
      const cutoffIso = new Date(now.getTime() - rule.threshold * 3600 * 1000).toISOString();
      const rows = await db
        .select({ cnt: sql<number>`count(*)::int` })
        .from(supportTickets)
        .where(and(eq(supportTickets.status, "OPEN"), lt(supportTickets.createdAt, cutoffIso)));
      const cnt = Number(rows[0]?.cnt ?? 0);
      if (cnt > 0) {
        pushAlert(
          rule,
          rule.label,
          `Có ${cnt} ticket hỗ trợ đang mở quá ${rule.threshold} giờ chưa xử lý.`,
          cnt
        );
      }
    } else if (rule.key === "OVERDUE_DSR") {
      const rows = await db
        .select({ cnt: sql<number>`count(*)::int` })
        .from(dataSubjectRequests)
        .where(
          and(
            sql`${dataSubjectRequests.status} IN ('PENDING', 'IN_PROGRESS')`,
            lt(dataSubjectRequests.dueAt, nowIso)
          )
        );
      const cnt = Number(rows[0]?.cnt ?? 0);
      if (cnt > 0) {
        pushAlert(
          rule,
          rule.label,
          `Có ${cnt} yêu cầu dữ liệu cá nhân (DSR) đã quá hạn xử lý.`,
          cnt
        );
      }
    } else if (rule.key === "NO_RECENT_SNAPSHOT") {
      const cutoffIso = new Date(now.getTime() - rule.threshold * 3600 * 1000).toISOString();
      const activeTenants = await db
        .select({ id: tenants.id })
        .from(tenants)
        .where(eq(tenants.status, "ACTIVE"));
      let missingCount = 0;
      for (const t of activeTenants) {
        const [latest] = await db
          .select({ createdAt: dataSnapshots.createdAt })
          .from(dataSnapshots)
          .where(eq(dataSnapshots.tenantId, t.id))
          .orderBy(desc(dataSnapshots.createdAt))
          .limit(1);
        if (!latest || latest.createdAt < cutoffIso) {
          missingCount += 1;
        }
      }
      if (missingCount > 0) {
        pushAlert(
          rule,
          rule.label,
          `Có ${missingCount} tổ chức ACTIVE chưa có snapshot mới trong ${rule.threshold} giờ qua.`,
          missingCount
        );
      }
    }
  }

  return {
    checkedAt: nowIso,
    unacknowledgedCount: alerts.filter((a) => !a.acknowledged).length,
    alerts,
  };
}

export async function acknowledgeAlert(
  alertId: string,
  actorUserId: string,
  ip?: string | null
) {
  const defaults = await readOperationalDefaults();
  const ackMap: Record<string, any> =
    defaults.acknowledgedAlerts && typeof defaults.acknowledgedAlerts === "object"
      ? { ...defaults.acknowledgedAlerts }
      : {};

  const acknowledgedAt = new Date().toISOString();
  ackMap[alertId] = {
    acknowledgedBy: actorUserId,
    acknowledgedAt,
  };

  await patchOperationalDefaults({ acknowledgedAlerts: ackMap });

  await logAudit({
    tenantId: null,
    actorUserId,
    action: "SUPER_ALERT_ACKNOWLEDGED",
    entityType: "platform_settings",
    entityId: null,
    detail: { alertId, acknowledgedAt },
    ip: ip ?? null,
  });

  return { alertId, acknowledged: true, acknowledgedAt, acknowledgedBy: actorUserId };
}

export async function runProactiveAlertCheckCron() {
  const result = await evaluateProactiveAlerts();
  return {
    checkedAt: result.checkedAt,
    totalAlerts: result.alerts.length,
    unacknowledgedCount: result.unacknowledgedCount,
  };
}
