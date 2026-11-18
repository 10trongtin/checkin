import { NextRequest, NextResponse } from "next/server";
import {
  getEventRegistrationContextBySlug,
  registerAttendee,
  validatePublicRegistrationFields,
} from "@/lib/registration/service";
import { RegistrationInput } from "@/lib/registration/types";
import { uploadAvatarImage, validateImageBuffer } from "@/lib/storage";
import {
  checkRateLimit,
  getClientIp,
  isRateLimitAllowlistedIp,
} from "@/lib/security/rate-limit";
import { normalizePhone } from "@/lib/registration/validation";
import { assertHostAllowsEvent } from "@/lib/saas/host";
import { computeEffectiveEventCapacity } from "@/lib/saas/limits";
import { triggerBackgroundJobDrain } from "@/lib/jobs/trigger";
import { isSystemLockdownEnabled } from "@/lib/super/system-settings";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    if (await isSystemLockdownEnabled()) {
      return NextResponse.json(
        {
          error: {
            code: "SYSTEM_LOCKDOWN",
            message: "Hệ thống đang tạm khoá bảo trì khẩn cấp. Vui lòng thử lại sau.",
          },
        },
        { status: 503 }
      );
    }
    const ip = getClientIp(request);
    const allowlisted = isRateLimitAllowlistedIp(ip);

    const { slug } = await context.params;
    if (!slug) {
      return NextResponse.json(
        { error: { code: "SLUG_REQUIRED", message: "Mã sự kiện là bắt buộc" } },
        { status: 400 }
      );
    }

    // Parse body before applying rate-limit tier so `validateOnly` uses its own check bucket
    const contentType = request.headers.get("content-type") || "";
    let body: any = {};
    let pendingAvatarFile: File | null = null;

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const rawConsents = formData.get("consents");
      let parsedConsents: any[] | undefined = undefined;
      if (rawConsents !== null && typeof rawConsents === "string") {
        try {
          parsedConsents = JSON.parse(rawConsents);
        } catch {
          parsedConsents = [];
        }
      }

      const avatarFile = formData.get("avatar") || formData.get("file");
      if (avatarFile && avatarFile instanceof File && avatarFile.size > 0) {
        pendingAvatarFile = avatarFile;
      }

      let parsedCustomFields: Record<string, any> = {};
      const customFieldsStr = formData.get("customFields");
      if (typeof customFieldsStr === "string" && customFieldsStr.trim()) {
        try {
          const parsed = JSON.parse(customFieldsStr);
          if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
            parsedCustomFields = parsed;
          }
        } catch {
          parsedCustomFields = {};
        }
      }

      body = {
        validateOnly: formData.get("validateOnly") === "true",
        fullName: formData.get("fullName"),
        phone: formData.get("phone"),
        email: formData.get("email"),
        agencyId: formData.get("agencyId"),
        attendeeTypeId: formData.get("attendeeTypeId"),
        timeSlotId: formData.get("timeSlotId") || null,
        plannedGuestCount: formData.get("plannedGuestCount")
          ? Number(formData.get("plannedGuestCount"))
          : undefined,
        avatarUrl: (formData.get("avatarUrl") as string) || null,
        customFields: parsedCustomFields,
        consents: parsedConsents,
        honeypot: formData.get("honeypot") || formData.get("hp_company"),
        formStartedAt: formData.get("formStartedAt")
          ? Number(formData.get("formStartedAt"))
          : undefined,
      };
    } else {
      body = await request.json();
    }

    const isValidateOnly = body?.validateOnly === true || body?.validateOnly === "true";

    if (isValidateOnly) {
      const validateIpLimit = allowlisted
        ? { allowed: true, remaining: 60, resetAt: Date.now() + 600_000 }
        : checkRateLimit(`register:validate-only:ip:${ip}`, 60, 600);
      if (!validateIpLimit.allowed) {
        return NextResponse.json(
          {
            error: {
              code: "RATE_LIMITED",
              message: "Bạn kiểm tra quá nhiều lần trong thời gian ngắn. Vui lòng thử lại sau.",
            },
          },
          { status: 429 }
        );
      }

      const ev = await getEventRegistrationContextBySlug(slug);
      if (!ev) {
        return NextResponse.json(
          { error: { code: "EVENT_NOT_FOUND", message: "Sự kiện không tồn tại" } },
          { status: 404 }
        );
      }

      const host = request.headers.get("x-forwarded-host") || request.headers.get("host");
      const hostCheck = await assertHostAllowsEvent(host, ev.id, ev.slug, ev.tenantId, ev.tenantStatus);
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

      const validationRes = await validatePublicRegistrationFields(
        slug,
        {
          phone: typeof body.phone === "string" ? body.phone : undefined,
          fullName: typeof body.fullName === "string" ? body.fullName : undefined,
          email: typeof body.email === "string" ? body.email : undefined,
          plannedGuestCount:
            body.plannedGuestCount !== undefined ? Number(body.plannedGuestCount) : undefined,
          consents: body.consents !== undefined ? body.consents : undefined,
        },
        { prefetchedContext: ev }
      );

      if (validationRes.valid) {
        return NextResponse.json(
          {
            valid: true,
            validateOnly: true,
            duplicatePhone: validationRes.duplicatePhone,
            allowDuplicatePhone: validationRes.allowDuplicatePhone,
            ...(validationRes.duplicateCount !== undefined
              ? { duplicateCount: validationRes.duplicateCount }
              : {}),
            ...(validationRes.message ? { message: validationRes.message } : {}),
          },
          { status: 200 }
        );
      }

      if (validationRes.code === "DUPLICATE_PHONE" && validationRes.existing) {
        return NextResponse.json(
          {
            error: {
              code: "DUPLICATE_PHONE",
              message: validationRes.message,
            },
            existingTicketUrl: validationRes.existing.existingTicketUrl,
            existing: validationRes.existing,
          },
          { status: 409 }
        );
      }

      return NextResponse.json(
        {
          error: {
            code: validationRes.code,
            message: validationRes.message,
            ...(validationRes.fields ? { fields: validationRes.fields } : {}),
          },
        },
        { status: validationRes.statusCode }
      );
    }

    // Rate limit per SPEC v3 §12.3: max 5 submits / 10 minutes / IP -> 429
    const ipLimitCheck = allowlisted
      ? { allowed: true, remaining: 5, resetAt: Date.now() + 600_000 }
      : checkRateLimit(`register:ip:${ip}`, 5, 600);
    if (!ipLimitCheck.allowed) {
      return NextResponse.json(
        {
          error: {
            code: "RATE_LIMITED",
            message: "Bạn đã gửi quá 5 lượt đăng ký trong 10 phút từ địa chỉ mạng này. Vui lòng thử lại sau.",
          },
        },
        { status: 429 }
      );
    }

    // Tiered anti-spam rate limit (§12.2): strict per-IP+phone spam limit (5/10min) + invalid-payload limit (10/1min)
    const phoneCheck = normalizePhone(String(body.phone || ""));
    const spamLimit = allowlisted
      ? { allowed: true, remaining: 5, resetAt: Date.now() + 600_000 }
      : phoneCheck.valid
      ? checkRateLimit(`register:ip-phone:${ip}:${phoneCheck.normalized}`, 5, 600)
      : checkRateLimit(`register:bad:${ip}`, 10, 60);

    if (!spamLimit.allowed) {
      return NextResponse.json(
        {
          error: {
            code: "RATE_LIMITED",
            message: "Quá nhiều yêu cầu đăng ký cho số điện thoại này. Vui lòng thử lại sau.",
          },
        },
        { status: 429 }
      );
    }

    // Fast single-query event + tenant lookup
    const ev = await getEventRegistrationContextBySlug(slug);
    if (!ev) {
      return NextResponse.json(
        { error: { code: "EVENT_NOT_FOUND", message: "Sự kiện không tồn tại" } },
        { status: 404 }
      );
    }

    const host = request.headers.get("x-forwarded-host") || request.headers.get("host");
    const hostCheck = await assertHostAllowsEvent(host, ev.id, ev.slug, ev.tenantId, ev.tenantStatus);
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

    let avatarUrl: string | null = body.avatarUrl || null;
    if (pendingAvatarFile) {
      const arrayBuffer = await pendingAvatarFile.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);
      const imageValidation = validateImageBuffer(buffer);
      if (!imageValidation.valid) {
        const msg =
          imageValidation.error ||
          "Định dạng ảnh đại diện chưa hỗ trợ. Vui lòng chọn ảnh JPG, PNG hoặc WebP.";
        return NextResponse.json(
          {
            error: {
              code: "INVALID_AVATAR",
              message: msg,
              fields: { avatar: msg },
            },
          },
          { status: 400 }
        );
      }
      try {
        avatarUrl = await uploadAvatarImage(buffer, {
          tenantId: ev.tenantId,
          eventId: ev.id,
        });
      } catch (uploadErr: any) {
        const msg = uploadErr?.message || "Tải ảnh đại diện không thành công, vui lòng thử lại.";
        return NextResponse.json(
          {
            error: {
              code: "INVALID_AVATAR",
              message: msg,
              fields: { avatar: msg },
            },
          },
          { status: 400 }
        );
      }
    }

    // IP and User-Agent capture (§6.4, §12)
    const forwardedFor = request.headers.get("x-forwarded-for");
    const sourceIp = forwardedFor ? forwardedFor.split(",")[0].trim() : ip;
    const userAgent = request.headers.get("user-agent") || null;

    const input: RegistrationInput = {
      fullName: body.fullName,
      phone: body.phone,
      email: body.email,
      agencyId: body.agencyId,
      attendeeTypeId: body.attendeeTypeId,
      timeSlotId: body.timeSlotId || null,
      plannedGuestCount: body.plannedGuestCount !== undefined ? Number(body.plannedGuestCount) : 0,
      avatarUrl,
      customFields: body.customFields || {},
      consents: Array.isArray(body.consents) ? body.consents : [],
      honeypot: body.honeypot,
      formStartedAt: body.formStartedAt,
      sourceIp,
      userAgent,
    };

    const effectiveCap = computeEffectiveEventCapacity(
      ev.tenantPlan,
      ev.tenantPlanLimits as any,
      ev.capacity
    );

    const result = await registerAttendee(slug, input, {
      prefetchedContext: ev,
      effectiveCap,
    });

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
