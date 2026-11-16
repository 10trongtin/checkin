import { asc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { logAudit } from "@/lib/audit/log";

export const FIXED_PLAN_KEYS = ["INTERNAL", "STANDARD", "PREMIUM", "CUSTOM"] as const;
export type FixedPlanKey = (typeof FIXED_PLAN_KEYS)[number];

export interface CatalogPlanInput {
  key?: string;
  name: string;
  description?: string | null;
  maxOpenEvents?: number | null;
  maxRegistrationsPerEvent?: number | null;
  maxCustomDomainsPerEvent?: number | null;
  maxUsers?: number | null;
  isActive?: boolean;
  sortOrder?: number;
}

export interface CatalogPlanItem {
  id: string;
  key: string;
  name: string;
  description: string | null;
  maxOpenEvents: number | null;
  maxRegistrationsPerEvent: number | null;
  maxCustomDomainsPerEvent: number | null;
  maxUsers: number | null;
  isActive: boolean;
  isSystem: boolean;
  sortOrder: number;
  tenantCount: number;
  createdAt: string;
  updatedAt: string;
}

function createPlanError(message: string, statusCode: number, code: string): Error {
  const err: any = new Error(message);
  err.statusCode = statusCode;
  err.code = code;
  return err;
}

function parseNullableLimit(val: unknown, label: string): number | null {
  if (val === null || val === undefined || val === "") return null;
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0 || !Number.isInteger(num)) {
    throw createPlanError(`${label} phải là số nguyên không âm hoặc để trống (không giới hạn).`, 422, "VALIDATION_ERROR");
  }
  return num;
}

export async function listPlanCatalog(): Promise<CatalogPlanItem[]> {
  const plans = await db
    .select()
    .from(schema.planCatalog)
    .where(inArray(schema.planCatalog.key, [...FIXED_PLAN_KEYS]))
    .orderBy(asc(schema.planCatalog.sortOrder), asc(schema.planCatalog.createdAt));

  const counts = await db
    .select({
      planKey: sql<string>`${schema.tenants.plan}::text`,
      count: sql<number>`count(*)::int`,
    })
    .from(schema.tenants)
    .groupBy(sql`${schema.tenants.plan}::text`);

  const countMap = new Map<string, number>();
  for (const row of counts) {
    if (row.planKey) countMap.set(row.planKey.toUpperCase(), row.count);
  }

  return plans.map((p) => ({
    ...p,
    isActive: true,
    tenantCount: countMap.get(p.key.toUpperCase()) ?? 0,
  }));
}

export async function getCatalogPlanByKey(planKey: string) {
  const cleanKey = planKey.trim().toUpperCase();
  if (!FIXED_PLAN_KEYS.includes(cleanKey as FixedPlanKey)) {
    return null;
  }
  const [row] = await db
    .select()
    .from(schema.planCatalog)
    .where(eq(schema.planCatalog.key, cleanKey))
    .limit(1);
  return row || null;
}

export async function createPlanCatalogEntry(
  _actorUserId: string,
  _input: CatalogPlanInput,
  _ip?: string | null
): Promise<CatalogPlanItem> {
  throw createPlanError(
    "Phase 1 chỉ sử dụng 4 gói cố định (INTERNAL, STANDARD, PREMIUM, CUSTOM) — không hỗ trợ tạo gói mới.",
    405,
    "PLAN_CREATION_DISABLED"
  );
}

export async function updatePlanCatalogEntry(
  actorUserId: string,
  planKey: string,
  input: Partial<CatalogPlanInput>,
  ip?: string | null
): Promise<CatalogPlanItem> {
  const cleanKey = planKey.trim().toUpperCase();
  if (!FIXED_PLAN_KEYS.includes(cleanKey as FixedPlanKey)) {
    throw createPlanError("Chỉ hỗ trợ cấu hình 4 gói cố định: INTERNAL, STANDARD, PREMIUM, CUSTOM.", 404, "PLAN_NOT_FOUND");
  }
  if (input.isActive === false) {
    throw createPlanError("Phase 1 không cho phép ngừng cung cấp 4 gói cố định.", 422, "PLAN_DISABLE_FORBIDDEN");
  }
  const [existing] = await db
    .select()
    .from(schema.planCatalog)
    .where(eq(schema.planCatalog.key, cleanKey))
    .limit(1);

  if (!existing) {
    throw createPlanError("Gói dịch vụ không tồn tại.", 404, "PLAN_NOT_FOUND");
  }

  const updateFields: Record<string, any> = {
    updatedAt: new Date().toISOString(),
  };

  if (input.name !== undefined) {
    const cleanName = input.name.trim();
    if (cleanName.length < 2 || cleanName.length > 100) {
      throw createPlanError("Tên gói phải từ 2 đến 100 ký tự.", 422, "VALIDATION_ERROR");
    }
    updateFields.name = cleanName;
  }
  if (input.description !== undefined) {
    updateFields.description = input.description?.trim() || null;
  }
  if (input.maxOpenEvents !== undefined) {
    updateFields.maxOpenEvents = parseNullableLimit(input.maxOpenEvents, "Số sự kiện OPEN tối đa");
  }
  if (input.maxRegistrationsPerEvent !== undefined) {
    updateFields.maxRegistrationsPerEvent = parseNullableLimit(
      input.maxRegistrationsPerEvent,
      "Số đăng ký/sự kiện tối đa"
    );
  }
  if (input.maxCustomDomainsPerEvent !== undefined) {
    updateFields.maxCustomDomainsPerEvent = parseNullableLimit(
      input.maxCustomDomainsPerEvent,
      "Số domain riêng/sự kiện tối đa"
    );
  }
  if (input.maxUsers !== undefined) {
    updateFields.maxUsers = parseNullableLimit(input.maxUsers, "Số tài khoản nội bộ tối đa");
  }
  if (input.isActive !== undefined) {
    updateFields.isActive = Boolean(input.isActive);
  }
  if (input.sortOrder !== undefined && Number.isFinite(Number(input.sortOrder))) {
    updateFields.sortOrder = Math.floor(Number(input.sortOrder));
  }

  const [updated] = await db
    .update(schema.planCatalog)
    .set(updateFields)
    .where(eq(schema.planCatalog.id, existing.id))
    .returning();

  const [cntRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(schema.tenants)
    .where(sql`UPPER(COALESCE(${schema.tenants.planKey}, ${schema.tenants.plan}::text)) = ${cleanKey}`);

  await logAudit({
    tenantId: null,
    actorUserId,
    action: "plan_catalog.update",
    entityType: "plan_catalog",
    entityId: updated.id,
    detail: {
      key: updated.key,
      before: {
        name: existing.name,
        maxOpenEvents: existing.maxOpenEvents,
        maxRegistrationsPerEvent: existing.maxRegistrationsPerEvent,
        maxCustomDomainsPerEvent: existing.maxCustomDomainsPerEvent,
        maxUsers: existing.maxUsers,
        isActive: existing.isActive,
      },
      after: {
        name: updated.name,
        maxOpenEvents: updated.maxOpenEvents,
        maxRegistrationsPerEvent: updated.maxRegistrationsPerEvent,
        maxCustomDomainsPerEvent: updated.maxCustomDomainsPerEvent,
        maxUsers: updated.maxUsers,
        isActive: updated.isActive,
      },
    },
    ip,
  });

  return {
    ...updated,
    tenantCount: cntRow?.count ?? 0,
  };
}
