import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSuperAdminContext } from "@/lib/auth/context";
import { superErrorResponse } from "@/lib/super/http";
import { getClientIp } from "@/lib/security/rate-limit";
import { getAlertRules, updateAlertRules } from "@/lib/super/proactive-alerts";

const UpdateRulesSchema = z.object({
  rules: z
    .array(
      z.object({
        key: z.enum([
          "HIGH_EMAIL_FAILURE_RATE",
          "JOB_BACKLOG",
          "FAILED_LOGIN_SPIKE",
          "TENANT_EXPIRING_SOON",
          "OVERDUE_SUPPORT_TICKET",
          "OVERDUE_DSR",
          "NO_RECENT_SNAPSHOT",
        ]),
        enabled: z.boolean().optional(),
        threshold: z.number().min(0).max(10000).optional(),
        severity: z.enum(["WARN", "CRITICAL"]).optional(),
      })
    )
    .min(1),
});

export async function GET(request: NextRequest) {
  try {
    await getSuperAdminContext(request);
    const rules = await getAlertRules();
    return NextResponse.json({ data: { rules } });
  } catch (error) {
    return superErrorResponse(error, "Không thể tải quy tắc cảnh báo");
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const ctx = await getSuperAdminContext(request);
    const body = await request.json().catch(() => ({}));
    const parsed = UpdateRulesSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: { code: "VALIDATION_ERROR", message: parsed.error.issues[0]?.message || "Dữ liệu không hợp lệ" } },
        { status: 400 }
      );
    }

    const rules = await updateAlertRules(parsed.data.rules, ctx.userId, getClientIp(request));
    return NextResponse.json({ data: { rules } });
  } catch (error) {
    return superErrorResponse(error, "Không thể cập nhật quy tắc cảnh báo");
  }
}
