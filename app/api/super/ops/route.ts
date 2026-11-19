import { NextRequest, NextResponse } from "next/server";
import { getSuperAdminContext } from "@/lib/auth/context";
import {
  getSuperOpsSnapshot,
  purgeStaleFailedJobs,
  retrySuperJob,
  retrySuperWebhookDelivery,
} from "@/lib/super/ops";
import { getClientIp } from "@/lib/security/rate-limit";
import { superErrorResponse } from "@/lib/super/http";
import { setFeatureFlag } from "@/lib/super/feature-flags";

export async function GET(request: NextRequest) {
  try {
    await getSuperAdminContext(request);
    const sp = request.nextUrl.searchParams;
    const ops = await getSuperOpsSnapshot({
      jobStatus: sp.get("jobStatus") || undefined,
      jobType: sp.get("jobType") || undefined,
      tenantId: sp.get("tenantId") || undefined,
      emailKind: sp.get("emailKind") || undefined,
      emailRoute: sp.get("emailRoute") || undefined,
      emailStatus: sp.get("emailStatus") || undefined,
    });
    return NextResponse.json(ops);
  } catch (error: any) {
    return superErrorResponse(error, "Lỗi tải dữ liệu giám sát & vận hành");
  }
}

export async function POST(request: NextRequest) {
  try {
    const ctx = await getSuperAdminContext(request);
    const body = await request.json();
    const ip = getClientIp(request);

    if (body?.action === "retry-job" && body.jobId) {
      const job = await retrySuperJob(ctx.userId, body.jobId, ip);
      return NextResponse.json({ job });
    }
    if (body?.action === "purge-failed-jobs") {
      const res = await purgeStaleFailedJobs(ctx.userId, Number(body.daysOld ?? 7), ip);
      return NextResponse.json(res);
    }
    if (body?.action === "retry-webhook" && body.deliveryId) {
      const delivery = await retrySuperWebhookDelivery(ctx.userId, body.deliveryId, ip);
      return NextResponse.json({ delivery });
    }
    if (body?.action === "toggle-tenant-email-sending" && body.tenantId) {
      const result = await setFeatureFlag(
        ctx.userId,
        {
          tenantId: String(body.tenantId),
          featureKey: "emailSendingEnabled",
          enabled: Boolean(body.enabled),
        },
        ip
      );
      return NextResponse.json(result);
    }

    return NextResponse.json(
      { error: { code: "INVALID_ACTION", message: "Hành động vận hành không hợp lệ" } },
      { status: 422 }
    );
  } catch (error: any) {
    return superErrorResponse(error, "Không thể thực hiện tác vụ vận hành");
  }
}
