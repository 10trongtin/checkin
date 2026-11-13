import { NextRequest, NextResponse } from "next/server";
import { getAdminContext, requireEventAccess, requireRole } from "@/lib/auth/context";
import { runEventDryRun } from "@/lib/admin/dryrun";

/**
 * Dry Run "Chạy thử 1 lượt" (§10.3, §18.8, §15)
 * Runs all 4 internal checks and returns actionable status for the Admin wizard.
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
        message: `Lỗi trong quá trình chạy thử: ${error.message}`,
        checks: { registration: false, email: false, checkin: false, lcd: false },
      },
      { status: error.statusCode || 500 }
    );
  }
}
