import { and, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { logAudit } from "@/lib/audit/log";
import {
  DEFAULT_FEATURE_FLAGS,
  resolveFeatureFlags,
  type TenantFeatureFlags,
} from "@/lib/saas/limits";

export type FeatureFlagKey = keyof TenantFeatureFlags;

export const FEATURE_FLAG_DEFINITIONS: Array<{
  key: FeatureFlagKey;
  label: string;
  description: string;
}> = [
  {
    key: "customDomainsEnabled",
    label: "Tên miền riêng (Custom Domain)",
    description: "Cho phép tenant gắn tên miền riêng cho sự kiện.",
  },
  {
    key: "embedFormEnabled",
    label: "Nhúng form (Embed)",
    description: "Cho phép nhúng form đăng ký vào website ngoài theo danh sách domain được phép.",
  },
  {
    key: "integrationsEnabled",
    label: "Đẩy dữ liệu Webhook / CRM",
    description: "Cho phép đẩy sự kiện đăng ký/check-in sang hệ thống ngoài của khách hàng.",
  },
  {
    key: "walkInEnabled",
    label: "Đăng ký tại quầy (Walk-in)",
    description: "Cho phép lễ tân tạo đăng ký tại quầy cho khách đến thẳng.",
  },
  {
    key: "bulkRemindersEnabled",
    label: "Nhắc lịch tự động (Reminder)",
    description: "Cho phép chạy job gửi email nhắc lịch tự động trước sự kiện.",
  },
  {
    key: "customEmailServerEnabled",
    label: "Máy chủ Email riêng (ESP/SMTP)",
    description: "Cho phép tổ chức tự cấu hình SMTP/Brevo/Resend riêng; tắt thì dùng hạ tầng email mặc định của hệ thống.",
  },
  {
    key: "emailSendingEnabled",
    label: "Cho phép gửi Email sự kiện",
    description: "Tạm dừng gửi mọi thư EVENT của tổ chức khi cần xử lý sự cố/vi phạm mà không khoá cả tài khoản (C.9).",
  },
];

const VALID_FLAG_KEYS = new Set<string>(FEATURE_FLAG_DEFINITIONS.map((f) => f.key));

function createFlagError(message: string, statusCode: number, code: string): Error {
  const err: any = new Error(message);
  err.statusCode = statusCode;
  err.code = code;
  return err;
}

export async function listFeatureFlags(tenantId?: string | null) {
  const tenants = await db
    .select({
      id: schema.tenants.id,
      name: schema.tenants.name,
      slug: schema.tenants.slug,
      plan: schema.tenants.plan,
      featureFlags: schema.tenants.featureFlags,
    })
    .from(schema.tenants)
    .where(tenantId ? eq(schema.tenants.id, tenantId) : undefined);

  const dbRows = await db
    .select()
    .from(schema.featureFlags)
    .where(tenantId ? eq(schema.featureFlags.tenantId, tenantId) : undefined)
    .orderBy(desc(schema.featureFlags.updatedAt));

  const rowMap = new Map<string, (typeof dbRows)[number]>();
  for (const r of dbRows) {
    rowMap.set(`${r.tenantId}:${r.featureKey}`, r);
  }

  return tenants.map((t) => {
    const resolved = resolveFeatureFlags(t.featureFlags || DEFAULT_FEATURE_FLAGS);
    const items = FEATURE_FLAG_DEFINITIONS.map((def) => {
      const tableRow = rowMap.get(`${t.id}:${def.key}`);
      const enabled = tableRow !== undefined ? tableRow.enabled : resolved[def.key];
      return {
        featureKey: def.key,
        label: def.label,
        description: def.description,
        enabled: Boolean(enabled),
        updatedAt: tableRow?.updatedAt || null,
        updatedBy: tableRow?.updatedBy || null,
      };
    });
    return {
      tenantId: t.id,
      tenantName: t.name,
      tenantSlug: t.slug,
      plan: t.plan,
      flags: items,
    };
  });
}

export async function setFeatureFlag(
  actorUserId: string,
  input: { tenantId: string; featureKey: string; enabled: boolean },
  ip?: string | null
) {
  const tenantId = input.tenantId?.trim();
  const featureKey = input.featureKey?.trim() as FeatureFlagKey;
  if (!tenantId || !featureKey || !VALID_FLAG_KEYS.has(featureKey)) {
    throw createFlagError(
      `featureKey không hợp lệ. Các cờ được phép: ${Array.from(VALID_FLAG_KEYS).join(", ")}.`,
      422,
      "VALIDATION_ERROR"
    );
  }
  if (typeof input.enabled !== "boolean") {
    throw createFlagError("Giá trị enabled phải là boolean (true/false).", 422, "VALIDATION_ERROR");
  }

  const [tenant] = await db
    .select()
    .from(schema.tenants)
    .where(eq(schema.tenants.id, tenantId))
    .limit(1);

  if (!tenant) {
    throw createFlagError("Tổ chức không tồn tại.", 404, "TENANT_NOT_FOUND");
  }

  const nowIso = new Date().toISOString();
  const prevFlags = resolveFeatureFlags(tenant.featureFlags);
  const previousEnabled = Boolean(prevFlags[featureKey]);
  const nextFlags = resolveFeatureFlags({ ...prevFlags, [featureKey]: input.enabled });

  await db.transaction(async (tx) => {
    const [existingRow] = await tx
      .select({ id: schema.featureFlags.id })
      .from(schema.featureFlags)
      .where(
        and(
          eq(schema.featureFlags.tenantId, tenant.id),
          eq(schema.featureFlags.featureKey, featureKey)
        )
      )
      .limit(1);

    if (existingRow) {
      await tx
        .update(schema.featureFlags)
        .set({ enabled: input.enabled, updatedBy: actorUserId, updatedAt: nowIso })
        .where(eq(schema.featureFlags.id, existingRow.id));
    } else {
      await tx.insert(schema.featureFlags).values({
        tenantId: tenant.id,
        featureKey,
        enabled: input.enabled,
        updatedBy: actorUserId,
        updatedAt: nowIso,
      });
    }

    const tenantUpdate: Record<string, any> = {
      featureFlags: nextFlags,
      updatedAt: nowIso,
    };

    if (featureKey === "customDomainsEnabled") {
      tenantUpdate.allowCustomDomains = input.enabled;
      if (input.enabled) {
        const curPlanLimits =
          tenant.planLimits && typeof tenant.planLimits === "object"
            ? { ...(tenant.planLimits as Record<string, any>) }
            : null;
        const currentMax =
          tenant.maxCustomDomainsPerEvent ??
          (curPlanLimits?.maxCustomDomainsPerEvent !== undefined
            ? curPlanLimits.maxCustomDomainsPerEvent
            : tenant.plan === "STANDARD"
              ? 0
              : null);
        if (currentMax !== null && Number(currentMax) <= 0) {
          tenantUpdate.maxCustomDomainsPerEvent = 1;
          if (curPlanLimits && curPlanLimits.maxCustomDomainsPerEvent !== undefined) {
            curPlanLimits.maxCustomDomainsPerEvent = 1;
            tenantUpdate.planLimits = curPlanLimits;
          }
        }
      }
    }

    await tx
      .update(schema.tenants)
      .set(tenantUpdate)
      .where(eq(schema.tenants.id, tenant.id));

    if (featureKey === "integrationsEnabled" && !input.enabled) {
      const disabledMsg = "Tính năng đẩy dữ liệu đang tắt bởi Super Admin";
      await tx
        .update(schema.jobs)
        .set({
          status: "FAILED",
          lastError: disabledMsg,
          updatedAt: nowIso,
        })
        .where(
          and(
            eq(schema.jobs.tenantId, tenant.id),
            eq(schema.jobs.type, "PUSH_REGISTRATION"),
            eq(schema.jobs.status, "QUEUED")
          )
        );

      await tx
        .update(schema.integrationDeliveries)
        .set({
          status: "FAILED",
          lastError: disabledMsg,
          updatedAt: nowIso,
        })
        .where(
          and(
            eq(schema.integrationDeliveries.tenantId, tenant.id),
            eq(schema.integrationDeliveries.status, "QUEUED")
          )
        );
    }

    if (featureKey === "bulkRemindersEnabled" && !input.enabled) {
      const disabledMsg = "Tính năng nhắc lịch tự động đang tắt bởi Super Admin";
      await tx
        .update(schema.jobs)
        .set({
          status: "FAILED",
          lastError: disabledMsg,
          updatedAt: nowIso,
        })
        .where(
          and(
            eq(schema.jobs.tenantId, tenant.id),
            eq(schema.jobs.type, "SEND_REMINDER"),
            eq(schema.jobs.status, "QUEUED")
          )
        );
    }
  });

  await logAudit({
    tenantId: tenant.id,
    actorUserId,
    action: "feature_flag.change",
    entityType: "feature_flag",
    entityId: tenant.id,
    detail: {
      tenantSlug: tenant.slug,
      featureKey,
      previousEnabled,
      enabled: input.enabled,
    },
    ip,
  });

  return {
    tenantId: tenant.id,
    featureKey,
    enabled: input.enabled,
    featureFlags: nextFlags,
  };
}
