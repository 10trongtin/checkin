import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSuperAdminContext } from "@/lib/auth/context";
import { superErrorResponse } from "@/lib/super/http";
import { getSystemHealthReport, retryFailedJob } from "@/lib/super/health";
import { logAudit } from "@/lib/audit/log";
import { getClientIp } from "@/lib/security/rate-limit";

const RetryJobSchema = z.object({
  jobId: z.string().uuid("jobId không hợp lệ"),
});

export async function GET(request: NextRequest) {
  try {
    await getSuperAdminContext(request);
    const data = await getSystemHealthReport();
    return NextResponse.json({ data });
  } catch (error) {
    return superErrorResponse(error, "Không thể kiểm tra sức khỏe hệ thống");
  }
}

export async function POST(request: NextRequest) {
  try {
    const ctx = await getSuperAdminContext(request);
    const body = await request.json().catch(() => ({}));
    const parsed = RetryJobSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: { code: "VALIDATION_ERROR", message: parsed.error.issues[0]?.message || "Dữ liệu không hợp lệ" } },
        { status: 400 }
      );
    }

    const updated = await retryFailedJob(parsed.data.jobId);
    if (!updated) {
      return NextResponse.json(
        { error: { code: "NOT_FOUND", message: "Không tìm thấy job FAILED để thử lại" } },
        { status: 404 }
      );
    }

    await logAudit({
      tenantId: null,
      actorUserId: ctx.userId,
      action: "SUPER_JOB_RETRIED",
      entityType: "jobs",
      entityId: updated.id,
      detail: { jobId: updated.id },
      ip: getClientIp(request),
    });

    return NextResponse.json({ data: updated });
  } catch (error) {
    return superErrorResponse(error, "Không thể thử lại job");
  }
}
