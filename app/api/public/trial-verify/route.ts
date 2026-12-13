import { NextRequest, NextResponse } from "next/server";
import { isBillingEnabled } from "@/lib/billing/config";
import { TRIAL_TOKEN_INVALID_MESSAGE, verifyTrialToken } from "@/lib/billing/trial";
import { getClientIp } from "@/lib/security/rate-limit";
import { escapeHtml } from "@/lib/email/composer";

function renderVerifyStatusHtml(params: {
  title: string;
  message: string;
  ctaHref?: string;
  ctaLabel?: string;
  status: number;
}): NextResponse {
  const html = `<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${escapeHtml(params.title)} | Check-in sự kiện</title>
  <style>
    body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#f8fafc;color:#0f172a;font-family:'Be Vietnam Pro',system-ui,-apple-system,sans-serif;padding:24px}
    .card{max-width:440px;width:100%;background:#fff;border:1px solid #e2e8f0;border-radius:20px;padding:32px;text-align:center;box-shadow:0 4px 16px rgba(15,23,42,.06)}
    .logo{width:48px;height:48px;border-radius:14px;background:#0A2969;color:#fff;font-weight:800;font-size:18px;display:flex;align-items:center;justify-content:center;margin:0 auto 16px}
    h1{margin:0 0 8px;font-size:20px;font-weight:700}
    p{margin:0 0 20px;font-size:14px;line-height:1.6;color:#475569}
    a{display:inline-block;background:#0A2969;color:#fff;text-decoration:none;font-weight:700;font-size:14px;padding:12px 22px;border-radius:12px}
  </style>
</head>
<body>
  <div class="card">
    <div class="logo">P</div>
    <h1>${escapeHtml(params.title)}</h1>
    <p>${escapeHtml(params.message)}</p>
    ${params.ctaHref && params.ctaLabel ? `<a href="${escapeHtml(params.ctaHref)}">${escapeHtml(params.ctaLabel)}</a>` : ""}
  </div>
</body>
</html>`;

  return new NextResponse(html, {
    status: params.status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store",
    },
  });
}

function wantsHtmlResponse(request: NextRequest): boolean {
  const format = request.nextUrl.searchParams.get("format");
  if (format === "json") return false;
  const accept = request.headers.get("accept") || "";
  return accept.includes("text/html") && !accept.includes("application/json");
}

/**
 * B2-03: GET /api/public/trial-verify?token=... (§4.1 step 4, §12, Appendix E.3).
 * Creates Auth user + TRIAL tenant + sample DRAFT event.
 * Never reveals whether an invalid token was expired, used, or malformed.
 */
export async function GET(request: NextRequest) {
  const isHtml = wantsHtmlResponse(request);

  if (!isBillingEnabled()) {
    if (isHtml) {
      return renderVerifyStatusHtml({
        title: "Không tìm thấy trang",
        message: "Tính năng đăng ký dùng thử hiện chưa được kích hoạt.",
        ctaHref: "/",
        ctaLabel: "Về trang chủ",
        status: 404,
      });
    }
    return NextResponse.json(
      { error: { code: "NOT_FOUND", message: "Tính năng dùng thử chưa được bật." } },
      { status: 404 }
    );
  }

  const token = request.nextUrl.searchParams.get("token") || "";
  const ip = getClientIp(request);

  try {
    const result = await verifyTrialToken({ token, ip });
    if (isHtml) {
      return NextResponse.redirect(new URL(result.setPasswordPath, request.url));
    }
    return NextResponse.json(
      {
        tenantId: result.tenantId,
        planExpiresAt: result.planExpiresAt,
        trialDays: result.trialDays,
        sampleEventId: result.sampleEventId,
        setPasswordPath: result.setPasswordPath,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error: any) {
    const status = typeof error?.statusCode === "number" ? error.statusCode : 500;
    const code = error?.code || "INTERNAL_SERVER_ERROR";
    const message =
      status === 503 || status === 429 || status === 500
        ? error?.message || "Không thể xác thực liên kết lúc này."
        : TRIAL_TOKEN_INVALID_MESSAGE;

    if (isHtml) {
      if (status === 503) {
        return renderVerifyStatusHtml({
          title: "Hệ thống đang bảo trì",
          message: "Trang xác thực đang được nâng cấp định kỳ. Vui lòng quay lại sau ít phút.",
          status: 503,
        });
      }
      return renderVerifyStatusHtml({
        title: "Không thể xác thực liên kết",
        message,
        ctaHref: "/trial",
        ctaLabel: "Đăng ký thử lại",
        status,
      });
    }

    return NextResponse.json(
      { error: { code, message } },
      { status, headers: { "Cache-Control": "no-store" } }
    );
  }
}
