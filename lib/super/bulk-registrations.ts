import { inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import { registrations } from "@/db/schema";
import { approveRegistration, rejectRegistration } from "@/lib/registration/approval";
import { logAudit } from "@/lib/audit/log";

export interface BulkRegistrationItemResult {
  id: string;
  ok: boolean;
  error?: string;
}

export interface BulkRegistrationResponse {
  total: number;
  succeeded: number;
  failed: number;
  results: BulkRegistrationItemResult[];
}

export async function runBulkRegistrationAction(params: {
  action: "APPROVE" | "REJECT";
  registrationIds: string[];
  reason?: string;
  actorUserId: string;
  ip: string | null;
}): Promise<BulkRegistrationResponse> {
  const uniqueIds = Array.from(new Set(params.registrationIds));
  const rows =
    uniqueIds.length > 0
      ? await db
          .select({ id: registrations.id, tenantId: registrations.tenantId })
          .from(registrations)
          .where(inArray(registrations.id, uniqueIds))
      : [];

  const regMap = new Map(rows.map((r) => [r.id, r]));
  const results: BulkRegistrationItemResult[] = [];
  let succeeded = 0;
  let failed = 0;

  for (const regId of uniqueIds) {
    const reg = regMap.get(regId);
    if (!reg) {
      results.push({ id: regId, ok: false, error: "Không tìm thấy đăng ký" });
      failed += 1;
      continue;
    }

    try {
      const res =
        params.action === "APPROVE"
          ? await approveRegistration(reg.id, params.actorUserId, reg.tenantId)
          : await rejectRegistration(
              reg.id,
              params.actorUserId,
              params.reason?.trim() || "Super Admin từ chối hàng loạt",
              reg.tenantId
            );

      if (res.success) {
        results.push({ id: regId, ok: true });
        succeeded += 1;
      } else {
        results.push({
          id: regId,
          ok: false,
          error: res.message || "Không thể xử lý đăng ký",
        });
        failed += 1;
      }
    } catch (err: any) {
      results.push({
        id: regId,
        ok: false,
        error: err?.message || "Lỗi hệ thống khi xử lý đăng ký",
      });
      failed += 1;
    }
  }

  await logAudit({
    tenantId: null,
    actorUserId: params.actorUserId,
    action:
      params.action === "APPROVE"
        ? "SUPER_BULK_APPROVE_REGISTRATIONS"
        : "SUPER_BULK_REJECT_REGISTRATIONS",
    entityType: "registrations",
    entityId: null,
    detail: {
      total: uniqueIds.length,
      succeeded,
      failed,
      reason: params.reason ?? null,
    },
    ip: params.ip,
  });

  return {
    total: uniqueIds.length,
    succeeded,
    failed,
    results,
  };
}
