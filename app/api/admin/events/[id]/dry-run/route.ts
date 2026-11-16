import { NextRequest, NextResponse } from "next/server";
import { getAdminContext, requireEventAccess, requireRole } from "@/lib/auth/context";
import { runEventDryRun } from "@/lib/admin/dryrun";
import { checkPersistentRateLimit } from "@/lib/security/db-rate-limit";

/**
 * API #39: POST /api/admin/events/[id]/dry-run (§10.3, §18.8, §12.3, §15)
 * Runs all 4 internal checks using server-generated formConfig data (ignores client test payloads),
 * and enforces §12.3 limit: max 10 runs / hour / event -> 429.
 */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const ctx = await getAdminContext(request);
    requireRole(ctx, ["ADMIN", "EVENT_MANAGER"]);
    await requireEventAccess(ctx, id, ["ADMIN", "EVENT_MANAGER"]);

    // §12.3 Rate limit: max 10 dry-run executions / 1 hour / event
    const rate = await checkPersistentRateLimit(`dry-run:event:${id}`, 10, 3600);
    if (!rate.allowed) {
      return NextResponse.json(
        {
          error: {
            code: "RATE_LIMITED",
            message: "Sự kiện này đã chạy thử tối đa 10 lượt trong 1 giờ. Vui lòng thử lại sau.",
          },
          ready: false,
          message: "Sự kiện này đã chạy thử tối đa 10 lượt trong 1 giờ. Vui lòng thử lại sau.",
          checks: { registration: false, email: false, checkin: false, lcd: false },
          stepStates: { registration: "FAIL", email: "NOT_RUN", checkin: "NOT_RUN", lcd: "NOT_RUN" },
          steps: [
            {
              step: "registration",
              status: "FAILED",
              message: "Tạm giới hạn 10 lần chạy thử trong 1 giờ cho sự kiện này.",
            },
            { step: "email", status: "SKIPPED", message: "Chưa chạy" },
            { step: "checkin", status: "SKIPPED", message: "Chưa chạy" },
            { step: "lcd", status: "SKIPPED", message: "Chưa chạy" },
          ],
          errorPanel: {
            happened: "Sự kiện này đã chạy thử tối đa 10 lượt trong 1 giờ.",
            actionNeeded: "Sự kiện của bạn không sao, vui lòng đợi và chạy thử lại sau.",
            action: { label: "Chạy thử lại", kind: "retry" },
            isSystemOrDryRunError: true,
          },
          fixAction: { label: "Chạy thử lại", kind: "retry" },
        },
        { status: 429 }
      );
    }

    const result = await runEventDryRun(ctx.tenantId, id, ctx.email);

    return NextResponse.json(result);
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: error.message || "Lỗi trong quá trình chạy thử",
        },
        ready: false,
        message: "Chưa thực hiện được lượt chạy thử — đây là lỗi của bản chạy thử. Vui lòng bấm Chạy thử lại.",
        checks: { registration: false, email: false, checkin: false, lcd: false },
        stepStates: { registration: "FAIL", email: "NOT_RUN", checkin: "NOT_RUN", lcd: "NOT_RUN" },
        steps: [
          {
            step: "registration",
            status: "FAILED",
            message: "Chưa thực hiện được lượt chạy thử — đây là lỗi của bản chạy thử.",
          },
          { step: "email", status: "SKIPPED", message: "Chưa chạy" },
          { step: "checkin", status: "SKIPPED", message: "Chưa chạy" },
          { step: "lcd", status: "SKIPPED", message: "Chưa chạy" },
        ],
        errorPanel: {
          happened: "Chưa thực hiện được lượt chạy thử — đây là lỗi của bản chạy thử.",
          actionNeeded: "Sự kiện của bạn không sao, hãy bấm Chạy thử lại.",
          action: { label: "Chạy thử lại", kind: "retry" },
          isSystemOrDryRunError: true,
        },
        fixAction: { label: "Chạy thử lại", kind: "retry" },
        details: `${error.code || "INTERNAL_SERVER_ERROR"}: ${error.message || ""}`,
      },
      { status: error.statusCode || 500 }
    );
  }
}
