import { NextRequest, NextResponse } from "next/server";
import { getSuperAdminContext } from "@/lib/auth/context";
import { getClientIp } from "@/lib/security/rate-limit";
import { completeRefundRequest } from "@/lib/super/refunds";
import { SuperBillingError } from "@/lib/super/billing";
import { superErrorResponse } from "@/lib/super/http";

/**
 * B2-22: POST /api/super/billing/refunds/[id]/complete (§7.6, Appendix E.22)
 * Accepts multipart/form-data containing `refundRef`, `completedAt`, and proof `file`.
 */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await getSuperAdminContext(request);
    const { id } = await context.params;

    const formData = await request.formData().catch(() => null);
    if (!formData) {
      throw new SuperBillingError(
        "Yêu cầu phải gửi dạng multipart/form-data kèm bằng chứng hoàn tiền.",
        422,
        "MULTIPART_REQUIRED"
      );
    }

    const refundRef = String(formData.get("refundRef") || "").trim();
    const completedAt = String(formData.get("completedAt") || "").trim();
    const fileEntry = formData.get("file");

    if (!fileEntry || typeof (fileEntry as File).arrayBuffer !== "function") {
      throw new SuperBillingError(
        "Bắt buộc tải lên tệp bằng chứng chuyển khoản (JPG, PNG hoặc PDF ≤ 10 MB).",
        422,
        "EVIDENCE_FILE_REQUIRED"
      );
    }

    const file = fileEntry as File;
    const arrayBuffer = await file.arrayBuffer();
    const fileBuffer = Buffer.from(arrayBuffer);

    const refund = await completeRefundRequest({
      refundId: id,
      actorUserId: ctx.userId,
      refundRef,
      completedAt,
      fileBuffer,
      mimeType: file.type || "application/octet-stream",
      originalFilename: file.name,
      ip: getClientIp(request),
    });

    return NextResponse.json({
      success: true,
      refund,
      message: "Đã xác nhận hoàn tất hoàn tiền và cập nhật đối soát.",
    });
  } catch (error: any) {
    return superErrorResponse(error, "Lỗi hoàn tất hoàn tiền");
  }
}
