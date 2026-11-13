import { NextRequest, NextResponse } from "next/server";
import { getPublicEventData, registerAttendee } from "@/lib/registration/service";
import { RegistrationInput } from "@/lib/registration/types";
import { uploadAvatarImage } from "@/lib/storage";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { assertHostAllowsEvent } from "@/lib/saas/host";
import { triggerBackgroundJobDrain } from "@/lib/jobs/trigger";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    // 1. Rate Limit: 10 requests / min / IP (§12.2)
    const ip = getClientIp(request);
    const rateCheck = checkRateLimit(`register:${ip}`, 10, 60);
    if (!rateCheck.allowed) {
      return NextResponse.json(
        {
          error: {
            code: "RATE_LIMITED",
            message: "Quá nhiều yêu cầu đăng ký từ địa chỉ mạng của bạn. Vui lòng thử lại sau 1 phút.",
          },
        },
        { status: 429 }
      );
    }

    const { slug } = await context.params;
    if (!slug) {
      return NextResponse.json(
        { error: { code: "SLUG_REQUIRED", message: "Mã sự kiện là bắt buộc" } },
        { status: 400 }
      );
    }

    const ev = await getPublicEventData(slug);
    if (!ev) {
      return NextResponse.json(
        { error: { code: "EVENT_NOT_FOUND", message: "Sự kiện không tồn tại" } },
        { status: 404 }
      );
    }
    const host = request.headers.get("x-forwarded-host") || request.headers.get("host");
    const hostCheck = await assertHostAllowsEvent(host, ev.event.id, ev.event.slug, ev.tenantId || "");
    if (!hostCheck.allowed) {
      return NextResponse.json(
        { error: { code: "EVENT_NOT_FOUND", message: "Sự kiện không tồn tại" } },
        { status: 404 }
      );
    }
    if (hostCheck.suspended || ev.tenantStatus === "SUSPENDED") {
      return NextResponse.json(
        { error: { code: "TENANT_SUSPENDED", message: "Tạm dừng" } },
        { status: 403 }
      );
    }

    const contentType = request.headers.get("content-type") || "";
    let body: any = {};
    let avatarUrl: string | null = null;

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const rawConsents = formData.get("consents");
      let parsedConsents: any[] = [];
      if (rawConsents && typeof rawConsents === "string") {
        try {
          parsedConsents = JSON.parse(rawConsents);
        } catch {
          parsedConsents = [];
        }
      }

      // Check if file was uploaded
      const avatarFile = formData.get("avatar") || formData.get("file");
      if (avatarFile && avatarFile instanceof File && avatarFile.size > 0) {
        const arrayBuffer = await avatarFile.arrayBuffer();
        const buffer = Buffer.from(arrayBuffer);
        avatarUrl = await uploadAvatarImage(buffer);
      } else {
        avatarUrl = (formData.get("avatarUrl") as string) || null;
      }

      body = {
        fullName: formData.get("fullName"),
        phone: formData.get("phone"),
        email: formData.get("email"),
        agencyId: formData.get("agencyId"),
        attendeeTypeId: formData.get("attendeeTypeId"),
        timeSlotId: formData.get("timeSlotId") || null,
        plannedGuestCount: formData.get("plannedGuestCount")
          ? Number(formData.get("plannedGuestCount"))
          : 0,
        avatarUrl,
        consents: parsedConsents,
        honeypot: formData.get("honeypot") || formData.get("hp_company"),
        formStartedAt: formData.get("formStartedAt")
          ? Number(formData.get("formStartedAt"))
          : undefined,
      };
    } else {
      body = await request.json();
    }

    // IP and User-Agent capture (§6.4, §12)
    const forwardedFor = request.headers.get("x-forwarded-for");
    const sourceIp = forwardedFor ? forwardedFor.split(",")[0].trim() : "127.0.0.1";
    const userAgent = request.headers.get("user-agent") || null;

    const input: RegistrationInput = {
      fullName: body.fullName,
      phone: body.phone,
      email: body.email,
      agencyId: body.agencyId,
      attendeeTypeId: body.attendeeTypeId,
      timeSlotId: body.timeSlotId || null,
      plannedGuestCount: body.plannedGuestCount !== undefined ? Number(body.plannedGuestCount) : 0,
      avatarUrl: body.avatarUrl || avatarUrl || null,
      customFields: body.customFields || {},
      consents: Array.isArray(body.consents) ? body.consents : [],
      honeypot: body.honeypot,
      formStartedAt: body.formStartedAt,
      sourceIp,
      userAgent,
    };

    const result = await registerAttendee(slug, input);

    if (result.success) {
      if (result.status === "REGISTERED") {
        triggerBackgroundJobDrain(10, ev.tenantId);
        return NextResponse.json(
          {
            registrationId: result.registrationId,
            ticketCode: result.ticketCode,
            ticketUrl: result.ticketUrl,
            invitationImageUrl: result.invitationImageUrl,
          },
          { status: 201 }
        );
      } else {
        return NextResponse.json(
          {
            registrationId: result.registrationId,
            status: "PENDING_APPROVAL",
          },
          { status: 202 }
        );
      }
    }

    // Handle duplicate phone (§6.5)
    if (result.code === "DUPLICATE_PHONE" && "existing" in result) {
      return NextResponse.json(
        {
          error: {
            code: "DUPLICATE_PHONE",
            message: result.message,
          },
          existingTicketUrl: result.existing.existingTicketUrl,
          existing: result.existing,
        },
        { status: 409 }
      );
    }

    // General error response
    const fields = "fields" in result ? result.fields : undefined;
    return NextResponse.json(
      {
        error: {
          code: result.code,
          message: result.message,
          ...(fields ? { fields } : {}),
        },
      },
      { status: result.statusCode || 400 }
    );
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: "INTERNAL_SERVER_ERROR",
          message: error.message || "Lỗi xử lý hệ thống",
        },
      },
      { status: 500 }
    );
  }
}
