"use client";

import React, { useState, useEffect, useRef } from "react";
import { PublicEventData } from "@/lib/registration/types";

interface RegistrationFormProps {
  eventData: PublicEventData;
  isEmbed?: boolean;
}

function resolveEmbedTargetOrigin(allowedOrigins: string[]): string | null {
  if (typeof window === "undefined" || allowedOrigins.length === 0) return null;

  let parentOrigin: string | null = null;
  try {
    const ancestor = (window.location as Location & { ancestorOrigins?: DOMStringList }).ancestorOrigins;
    if (ancestor && ancestor.length > 0 && ancestor[0]) {
      parentOrigin = new URL(ancestor[0]).origin.toLowerCase();
    } else if (document.referrer) {
      parentOrigin = new URL(document.referrer).origin.toLowerCase();
    }
  } catch {
    parentOrigin = null;
  }

  if (!parentOrigin) return null;

  // §26.6: Send ONLY to parentOrigin if listed in allowedOrigins (or same-origin Admin preview), never '*'
  const normalizedAllowed = allowedOrigins.map((o) => o.trim().toLowerCase());
  if (normalizedAllowed.includes(parentOrigin)) {
    return parentOrigin;
  }
  if (parentOrigin === window.location.origin.toLowerCase()) {
    return window.location.origin;
  }
  return null;
}

function emitEmbedMessage(
  isEmbed: boolean,
  allowedOrigins: string[],
  data: Record<string, unknown>
): void {
  if (!isEmbed || typeof window === "undefined" || window.parent === window) return;
  const targetOrigin = resolveEmbedTargetOrigin(allowedOrigins);
  if (targetOrigin) {
    window.parent.postMessage(data, targetOrigin);
  }
}

export function RegistrationForm({ eventData, isEmbed = false }: RegistrationFormProps) {
  const { event, branding, agencies, attendeeTypes, timeSlots, consentPurposes } = eventData;

  const customFieldsConfig: Array<{
    key: string;
    label: string;
    type: "text" | "number" | "select";
    required?: boolean;
    enabled?: boolean;
    options?: string[];
  }> = Array.isArray(eventData.formConfig?.customFields)
    ? eventData.formConfig.customFields.filter((f: any) => f && f.key && f.enabled !== false)
    : [];

  // Form states
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [agencyId, setAgencyId] = useState(agencies[0]?.id || "");
  const [attendeeTypeId, setAttendeeTypeId] = useState(
    attendeeTypes.find((t) => t.code === "KHACH")?.id || attendeeTypes[0]?.id || ""
  );
  const [timeSlotId, setTimeSlotId] = useState(timeSlots[0]?.id || "");
  const [plannedGuestCount, setPlannedGuestCount] = useState(0);
  const [customFieldValues, setCustomFieldValues] = useState<Record<string, string>>({});
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [consents, setConsents] = useState<Record<string, boolean>>({});
  const [honeypot, setHoneypot] = useState("");
  const [formStartedAt, setFormStartedAt] = useState<number>(Date.now());

  // Submit states
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [globalError, setGlobalError] = useState<string | null>(null);

  // Result states
  const [resultState, setResultState] = useState<
    | { type: "REGISTERED"; ticketCode: string; ticketUrl: string; invitationImageUrl: string }
    | { type: "PENDING_APPROVAL"; message: string }
    | {
        type: "DUPLICATE";
        maskedFullName: string;
        ticketCode: string | null;
        existingTicketUrl: string | null;
      }
    | null
  >(null);

  // Email sending states
  const [isSendingEmail, setIsSendingEmail] = useState(false);
  const [emailSentStatus, setEmailSentStatus] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);

  // PostMessage height & ready reporting in embed mode (§26.6)
  useEffect(() => {
    if (!isEmbed || typeof window === "undefined" || window.parent === window) return;

    const allowedOrigins = eventData.embedConfig.allowedOrigins || [];

    // Report ready
    emitEmbedMessage(true, allowedOrigins, {
      type: "picity:embed:ready",
      eventSlug: event.slug,
    });

    const reportHeight = () => {
      if (containerRef.current) {
        const height = containerRef.current.scrollHeight || document.body.scrollHeight;
        emitEmbedMessage(true, allowedOrigins, {
          type: "picity:embed:height",
          eventSlug: event.slug,
          height: height + 24, // safety margin
        });
      }
    };

    reportHeight();
    const interval = setInterval(reportHeight, 500);

    return () => clearInterval(interval);
  }, [isEmbed, event.slug, resultState, errors, eventData.embedConfig.allowedOrigins]);

  // Handle avatar selection
  const handleAvatarChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 5 * 1024 * 1024) {
        setErrors((prev) => ({
          ...prev,
          avatar: "Dung lượng ảnh vượt quá 5MB. Vui lòng chọn ảnh nhỏ hơn.",
        }));
        return;
      }
      setAvatarFile(file);
      setAvatarPreview(URL.createObjectURL(file));
      setErrors((prev) => {
        const updated = { ...prev };
        delete updated.avatar;
        return updated;
      });
    }
  };

  // Handle consent checkbox toggle (§25.9)
  const handleConsentToggle = (purposeKey: string) => {
    setConsents((prev) => ({
      ...prev,
      [purposeKey]: !prev[purposeKey],
    }));
    setErrors((prev) => {
      const updated = { ...prev };
      delete updated[purposeKey];
      delete updated.consents;
      return updated;
    });
  };

  // Submit Handler
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setGlobalError(null);
    setErrors({});

    // Client-side pre-validation
    const clientErrors: Record<string, string> = {};
    if (!fullName.trim() || fullName.trim().length < 2) {
      clientErrors.fullName = "Họ và tên phải có ít nhất 2 ký tự";
    }

    const cleanPhone = phone.replace(/[\s\-\.\(\)]/g, "");
    const normalizedPhoneCandidate = cleanPhone.startsWith("+84")
      ? "0" + cleanPhone.slice(3)
      : cleanPhone.startsWith("84") && cleanPhone.length === 11
      ? "0" + cleanPhone.slice(2)
      : cleanPhone;

    if (!/^0[0-9]{9}$/.test(normalizedPhoneCandidate)) {
      clientErrors.phone = "Số điện thoại chưa đúng định dạng (ví dụ: 0901234567)";
    }

    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      clientErrors.email = "Email chưa đúng định dạng";
    }

    if (!agencyId) {
      clientErrors.agencyId = "Vui lòng chọn Sàn / Đại lý";
    }

    if (!attendeeTypeId) {
      clientErrors.attendeeTypeId = "Vui lòng chọn loại người tham dự";
    }

    if (eventData.slotsEnabled && !timeSlotId) {
      clientErrors.timeSlotId = "Vui lòng chọn khung giờ tham dự";
    }

    // Check required custom fields (#18)
    for (const cf of customFieldsConfig) {
      if (cf.required && !(customFieldValues[cf.key] || "").trim()) {
        clientErrors[`customFields.${cf.key}`] = `Vui lòng nhập ${cf.label || cf.key}`;
      }
    }

    // Check mandatory consent (§25.9)
    if (!consents["EVENT_PROCESSING"]) {
      clientErrors.consents = "Vui lòng đồng ý mục đích xử lý dữ liệu để tham dự sự kiện";
    }

    if (Object.keys(clientErrors).length > 0) {
      setErrors(clientErrors);
      return;
    }

    setIsSubmitting(true);

    try {
      // Build FormData for multipart upload
      const formData = new FormData();
      formData.append("fullName", fullName.trim());
      formData.append("phone", phone.trim());
      formData.append("email", email.trim().toLowerCase());
      formData.append("agencyId", agencyId);
      formData.append("attendeeTypeId", attendeeTypeId);
      if (eventData.slotsEnabled && timeSlotId) {
        formData.append("timeSlotId", timeSlotId);
      }
      if (eventData.companionsEnabled) {
        formData.append("plannedGuestCount", String(plannedGuestCount));
      }

      if (customFieldsConfig.length > 0) {
        formData.append("customFields", JSON.stringify(customFieldValues));
      }

      if (avatarFile) {
        formData.append("avatar", avatarFile);
      }

      const consentList = Object.entries(consents).map(([purposeKey, granted]) => ({
        purposeKey,
        granted,
      }));
      formData.append("consents", JSON.stringify(consentList));

      if (honeypot) formData.append("honeypot", honeypot);
      formData.append("formStartedAt", String(formStartedAt));

      const response = await fetch(`/api/public/events/${event.slug}/register`, {
        method: "POST",
        body: formData,
      });

      const data = await response.json();

      if (response.status === 201) {
        // Successful registration with instant ticket
        setResultState({
          type: "REGISTERED",
          ticketCode: data.ticketCode,
          ticketUrl: data.ticketUrl || `/t/${data.ticketCode}`,
          invitationImageUrl: data.invitationImageUrl || `/api/public/tickets/${data.ticketCode}/image`,
        });

        // Send postMessage outcome (§26.6): strictly zero PII
        emitEmbedMessage(isEmbed, eventData.embedConfig.allowedOrigins || [], {
          type: "picity:registration:submitted",
          eventSlug: event.slug,
          outcome: "REGISTERED",
        });
      } else if (response.status === 202) {
        // Successful registration awaiting approval
        setResultState({
          type: "PENDING_APPROVAL",
          message:
            "Đăng ký của bạn đã được ghi nhận. Ban tổ chức sẽ phê duyệt và gửi thiệp mời qua email của bạn.",
        });

        emitEmbedMessage(isEmbed, eventData.embedConfig.allowedOrigins || [], {
          type: "picity:registration:submitted",
          eventSlug: event.slug,
          outcome: "PENDING_APPROVAL",
        });
      } else if (response.status === 409 && data.error?.code === "DUPLICATE_PHONE") {
        // Duplicate phone (§6.5) - DO NOT emit picity:registration:submitted
        setResultState({
          type: "DUPLICATE",
          maskedFullName: data.existing?.maskedFullName || "Khách mời",
          ticketCode: data.existing?.ticketCode || null,
          existingTicketUrl: data.existing?.existingTicketUrl || data.existingTicketUrl || null,
        });
      } else {
        // Validation or business rules error
        if (data.error?.fields) {
          setErrors(data.error.fields);
        } else {
          setGlobalError(data.error?.message || "Đã xảy ra lỗi khi đăng ký, vui lòng thử lại.");
        }
      }
    } catch (err: any) {
      setGlobalError(err.message || "Lỗi kết nối mạng, vui lòng kiểm tra đường truyền.");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Send Email Resend Handler (§8.3)
  const handleSendEmail = async (ticketCode: string) => {
    setIsSendingEmail(true);
    setEmailSentStatus(null);
    try {
      const res = await fetch(`/api/public/tickets/${ticketCode}/send-email`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "INVITATION" }),
      });
      const data = await res.json();
      if (res.ok) {
        setEmailSentStatus("Đã gửi thiệp mời vào email của bạn!");
      } else {
        setEmailSentStatus(data.error?.message || "Gửi email thất bại, vui lòng thử lại sau.");
      }
    } catch {
      setEmailSentStatus("Không thể kết nối máy chủ để gửi email.");
    } finally {
      setIsSendingEmail(false);
    }
  };

  const primaryColor = branding.primaryColor || "#0A2969";
  const secondaryColor = branding.secondaryColor || "#00D2D3";

  // Check event status
  const isClosed = event.status !== "OPEN" || new Date() > new Date(event.registrationDeadline);

  return (
    <div
      ref={containerRef}
      className={`w-full max-w-xl mx-auto ${
        isEmbed ? "p-4 bg-transparent" : "p-6 md:p-8 bg-white rounded-2xl shadow-xl border border-slate-100"
      }`}
      style={{
        fontFamily: "'Be Vietnam Pro', system-ui, -apple-system, sans-serif",
      }}
    >
      {/* Closed State (§6.2) */}
      {isClosed && !resultState && (
        <div className="text-center py-10 px-4 bg-amber-50 border border-amber-200 rounded-xl text-amber-900">
          <div className="w-12 h-12 mx-auto mb-3 rounded-full bg-amber-100 flex items-center justify-center text-amber-600 font-bold text-xl">
            !
          </div>
          <h3 className="text-xl font-bold mb-2">Đăng ký đã đóng</h3>
          <p className="text-sm text-amber-700">
            Sự kiện đã hết hạn đăng ký trực tuyến hoặc đã đủ số lượng người tham dự.
          </p>
        </div>
      )}

      {/* Result State: REGISTERED (§8.1) */}
      {resultState?.type === "REGISTERED" && (
        <div className="text-center py-6">
          <div
            className="w-16 h-16 mx-auto mb-4 rounded-full flex items-center justify-center text-white text-2xl font-bold"
            style={{ backgroundColor: secondaryColor }}
          >
            ✓
          </div>
          <h2 className="text-2xl font-bold text-slate-900 mb-1">Đăng ký thành công!</h2>
          <p className="text-slate-600 text-sm mb-6">
            Mã vé tham dự của bạn:{" "}
            <span className="font-mono font-bold text-base text-slate-900">
              {resultState.ticketCode}
            </span>
          </p>

          {/* Ticket preview card */}
          <div className="mb-6 rounded-xl overflow-hidden border border-slate-200 shadow-md bg-slate-900">
            <img
              src={resultState.invitationImageUrl}
              alt="Thiệp mời tham dự"
              width={1080}
              height={1350}
              className="w-full h-auto object-cover max-h-96 mx-auto"
            />
          </div>

          <div className="flex flex-col sm:flex-row gap-3 justify-center">
            <a
              href={resultState.ticketUrl}
              target={isEmbed ? "_blank" : "_self"}
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center px-6 py-3 rounded-xl text-white font-medium shadow-md transition-opacity hover:opacity-95"
              style={{ backgroundColor: primaryColor }}
            >
              Xem & Tải thiệp về
            </a>
            <button
              type="button"
              disabled={isSendingEmail}
              onClick={() => handleSendEmail(resultState.ticketCode)}
              className="inline-flex items-center justify-center px-6 py-3 rounded-xl border border-slate-300 text-slate-700 font-medium hover:bg-slate-50 transition-colors disabled:opacity-50"
            >
              {isSendingEmail ? "Đang gửi…" : "Gửi qua Email"}
            </button>
          </div>

          {emailSentStatus && (
            <p aria-live="polite" className="mt-3 text-sm font-medium text-emerald-600">{emailSentStatus}</p>
          )}
        </div>
      )}

      {/* Result State: PENDING_APPROVAL (§25.4) */}
      {resultState?.type === "PENDING_APPROVAL" && (
        <div className="text-center py-8 px-4 bg-sky-50 border border-sky-100 rounded-2xl">
          <div
            className="w-16 h-16 mx-auto mb-4 rounded-full flex items-center justify-center text-white text-2xl font-bold"
            style={{ backgroundColor: primaryColor }}
          >
            ⏳
          </div>
          <h2 className="text-2xl font-bold text-slate-900 mb-2">Đăng ký đang chờ duyệt</h2>
          <p className="text-slate-700 text-sm max-w-md mx-auto leading-relaxed">
            {resultState.message}
          </p>
          <div className="mt-6 p-4 bg-white rounded-xl border border-sky-200 text-xs text-slate-500">
            Ban tổ chức sẽ liên hệ và gửi thiệp mời điện tử có mã QR tới email{" "}
            <span className="font-semibold text-slate-700">{email}</span> sau khi hồ sơ được xác nhận.
          </div>
        </div>
      )}

      {/* Result State: DUPLICATE (§6.5) */}
      {resultState?.type === "DUPLICATE" && (
        <div className="text-center py-8 px-4 bg-amber-50 border border-amber-200 rounded-2xl">
          <div className="w-14 h-14 mx-auto mb-4 rounded-full bg-amber-100 flex items-center justify-center text-amber-700 text-2xl font-bold">
            ℹ️
          </div>
          <h2 className="text-xl font-bold text-amber-950 mb-1">
            Số điện thoại này đã đăng ký cho sự kiện
          </h2>
          <p className="text-sm text-amber-800 mb-4">
            Khách mời đã đăng ký:{" "}
            <span className="font-semibold text-amber-950">{resultState.maskedFullName}</span>
          </p>

          {resultState.existingTicketUrl ? (
            <div className="flex flex-col sm:flex-row gap-3 justify-center mt-6">
              <a
                href={resultState.existingTicketUrl}
                target={isEmbed ? "_blank" : "_self"}
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center px-6 py-3 rounded-xl text-white font-medium shadow-md hover:opacity-95"
                style={{ backgroundColor: primaryColor }}
              >
                Xem thiệp của tôi
              </a>
              {resultState.ticketCode && (
                <button
                  type="button"
                  disabled={isSendingEmail}
                  onClick={() => handleSendEmail(resultState.ticketCode!)}
                  className="inline-flex items-center justify-center px-6 py-3 rounded-xl border border-amber-300 text-amber-900 font-medium hover:bg-amber-100 transition-colors disabled:opacity-50"
                >
                  {isSendingEmail ? "Đang gửi…" : "Gửi lại thiệp qua Email"}
                </button>
              )}
            </div>
          ) : (
            <p className="text-xs text-amber-700 mt-2">
              Đăng ký trước đó của số điện thoại này hiện đang trong hàng chờ ban tổ chức duyệt.
            </p>
          )}

          {emailSentStatus && (
            <p className="mt-3 text-sm font-medium text-emerald-600">{emailSentStatus}</p>
          )}
        </div>
      )}

      {/* Main Registration Form */}
      {!isClosed && !resultState && (
        <form onSubmit={handleSubmit} noValidate className="space-x-0 space-y-5">
          {globalError && (
            <div role="alert" aria-live="polite" className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm font-medium">
              {globalError}
            </div>
          )}

          {/* Honeypot field (§6.4) */}
          <div style={{ display: "none" }} aria-hidden="true">
            <input
              type="text"
              name="hp_company"
              tabIndex={-1}
              value={honeypot}
              onChange={(e) => setHoneypot(e.target.value)}
              autoComplete="off"
            />
          </div>

          {/* Full Name */}
          <div>
            <label htmlFor="reg-fullName" className="block text-sm font-semibold text-slate-800 mb-1.5">
              Họ và tên <span className="text-rose-500">*</span>
            </label>
            <input
              id="reg-fullName"
              name="fullName"
              type="text"
              autoComplete="name"
              required
              aria-invalid={Boolean(errors.fullName)}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Nguyễn Văn A…"
              className={`w-full h-12 px-4 rounded-xl border text-slate-900 placeholder-slate-400 bg-white transition-colors focus:outline-none focus:ring-2 ${
                errors.fullName
                  ? "border-rose-400 focus:ring-rose-200"
                  : "border-slate-300 focus:border-slate-800 focus:ring-slate-100"
              }`}
            />
            {errors.fullName && (
              <p className="mt-1 text-xs text-rose-600">{errors.fullName}</p>
            )}
          </div>

          {/* Phone */}
          <div>
            <label htmlFor="reg-phone" className="block text-sm font-semibold text-slate-800 mb-1.5">
              Số điện thoại <span className="text-rose-500">*</span>
            </label>
            <input
              id="reg-phone"
              name="phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              required
              aria-invalid={Boolean(errors.phone)}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="0901234567…"
              className={`w-full h-12 px-4 rounded-xl border text-slate-900 placeholder-slate-400 bg-white transition-colors focus:outline-none focus:ring-2 ${
                errors.phone
                  ? "border-rose-400 focus:ring-rose-200"
                  : "border-slate-300 focus:border-slate-800 focus:ring-slate-100"
              }`}
            />
            {errors.phone && <p className="mt-1 text-xs text-rose-600">{errors.phone}</p>}
          </div>

          {/* Email */}
          <div>
            <label htmlFor="reg-email" className="block text-sm font-semibold text-slate-800 mb-1.5">
              Email nhận thiệp mời <span className="text-rose-500">*</span>
            </label>
            <input
              id="reg-email"
              name="email"
              type="email"
              autoComplete="email"
              spellCheck={false}
              required
              aria-invalid={Boolean(errors.email)}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="ten@example.com…"
              className={`w-full h-12 px-4 rounded-xl border text-slate-900 placeholder-slate-400 bg-white transition-colors focus:outline-none focus:ring-2 ${
                errors.email
                  ? "border-rose-400 focus:ring-rose-200"
                  : "border-slate-300 focus:border-slate-800 focus:ring-slate-100"
              }`}
            />
            {errors.email && <p className="mt-1 text-xs text-rose-600">{errors.email}</p>}
          </div>

          {/* Agency */}
          <div>
            <label htmlFor="reg-agencyId" className="block text-sm font-semibold text-slate-800 mb-1.5">
              Sàn / Đại lý phân phối <span className="text-rose-500">*</span>
            </label>
            <select
              id="reg-agencyId"
              name="agencyId"
              value={agencyId}
              onChange={(e) => setAgencyId(e.target.value)}
              className={`w-full h-12 px-4 rounded-xl border text-slate-900 bg-white transition-colors focus:outline-none focus:ring-2 ${
                errors.agencyId
                  ? "border-rose-400 focus:ring-rose-200"
                  : "border-slate-300 focus:border-slate-800 focus:ring-slate-100"
              }`}
            >
              {agencies.map((agency) => (
                <option key={agency.id} value={agency.id}>
                  {agency.name}
                </option>
              ))}
            </select>
            {errors.agencyId && (
              <p className="mt-1 text-xs text-rose-600">{errors.agencyId}</p>
            )}
          </div>

          {/* Attendee Type (§25.2) */}
          <div>
            <label className="block text-sm font-semibold text-slate-800 mb-1.5">
              Loại người tham dự <span className="text-rose-500">*</span>
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {attendeeTypes.map((type) => {
                const isSelected = attendeeTypeId === type.id;
                return (
                  <button
                    type="button"
                    key={type.id}
                    onClick={() => setAttendeeTypeId(type.id)}
                    className={`flex items-center px-4 py-3 rounded-xl border text-sm font-medium transition-all ${
                      isSelected
                        ? "border-slate-900 bg-slate-50 text-slate-900 shadow-sm"
                        : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"
                    }`}
                  >
                    <span
                      className="w-3 h-3 rounded-full mr-2.5 flex-shrink-0"
                      style={{ backgroundColor: type.colorHex }}
                    />
                    {type.name}
                  </button>
                );
              })}
            </div>
            {errors.attendeeTypeId && (
              <p className="mt-1 text-xs text-rose-600">{errors.attendeeTypeId}</p>
            )}
          </div>

          {/* Time Slot (§25.3) */}
          {eventData.slotsEnabled && timeSlots.length > 0 && (
            <div>
              <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                Khung giờ tham quan <span className="text-rose-500">*</span>
              </label>
              <div className="space-y-2">
                {timeSlots.map((slot) => {
                  const isSelected = timeSlotId === slot.id;
                  const isFull = slot.capacityLeft !== null && slot.capacityLeft <= 0;
                  return (
                    <button
                      type="button"
                      key={slot.id}
                      disabled={isFull}
                      onClick={() => !isFull && setTimeSlotId(slot.id)}
                      className={`w-full flex items-center justify-between px-4 py-3 rounded-xl border text-sm transition-all ${
                        isFull
                          ? "border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed"
                          : isSelected
                          ? "border-slate-900 bg-slate-50 text-slate-900 font-semibold shadow-sm"
                          : "border-slate-200 bg-white text-slate-700 hover:border-slate-300"
                      }`}
                    >
                      <span>{slot.label}</span>
                      <span className="text-xs font-normal">
                        {isFull
                          ? "Đã đủ chỗ"
                          : slot.capacityLeft !== null
                          ? `Còn ${slot.capacityLeft} chỗ`
                          : "Còn chỗ"}
                      </span>
                    </button>
                  );
                })}
              </div>
              {errors.timeSlotId && (
                <p className="mt-1 text-xs text-rose-600">{errors.timeSlotId}</p>
              )}
            </div>
          )}

          {/* Avatar Upload (§6.3) */}
          <div>
            <label className="block text-sm font-semibold text-slate-800 mb-1.5">
              Ảnh đại diện (không bắt buộc)
            </label>
            <div className="flex items-center space-x-4">
              <div className="w-14 h-14 rounded-full bg-slate-100 border border-slate-200 overflow-hidden flex items-center justify-center flex-shrink-0">
                {avatarPreview ? (
                  <img
                    src={avatarPreview}
                    alt="Xem trước ảnh"
                    width={56}
                    height={56}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span className="text-slate-400 text-xl font-bold">👤</span>
                )}
              </div>
              <label className="cursor-pointer inline-flex items-center px-4 py-2.5 rounded-xl border border-slate-300 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 transition-colors">
                Chọn ảnh tải lên
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={handleAvatarChange}
                />
              </label>
              {avatarPreview && (
                <button
                  type="button"
                  onClick={() => {
                    setAvatarFile(null);
                    setAvatarPreview(null);
                  }}
                  className="text-xs text-rose-600 hover:underline"
                >
                  Xoá ảnh
                </button>
              )}
            </div>
            {errors.avatar && <p className="mt-1 text-xs text-rose-600">{errors.avatar}</p>}
          </div>

          {/* Planned Guest Count (§25.6) */}
          {eventData.companionsEnabled && (
            <div>
              <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                Số người đi cùng dự kiến
              </label>
              <div className="flex items-center space-x-3">
                <button
                  type="button"
                  aria-label="Giảm số người đi cùng dự kiến"
                  onClick={() => setPlannedGuestCount((prev) => Math.max(0, prev - 1))}
                  className="w-10 h-10 rounded-xl border border-slate-300 bg-white text-slate-700 font-bold hover:bg-slate-50 flex items-center justify-center"
                >
                  -
                </button>
                <span className="w-12 text-center text-lg font-bold text-slate-900 tabular-nums">
                  {plannedGuestCount}
                </span>
                <button
                  type="button"
                  aria-label="Tăng số người đi cùng dự kiến"
                  onClick={() => setPlannedGuestCount((prev) => Math.min(10, prev + 1))}
                  className="w-10 h-10 rounded-xl border border-slate-300 bg-white text-slate-700 font-bold hover:bg-slate-50 flex items-center justify-center"
                >
                  +
                </button>
                <span className="text-xs text-slate-500">(Tối đa 10 người)</span>
              </div>
            </div>
          )}

          {/* Custom Fields from formConfig (#18) */}
          {customFieldsConfig.length > 0 && (
            <div className="space-y-4">
              {customFieldsConfig.map((cf) => {
                const fieldError = errors[`customFields.${cf.key}`];
                const fieldVal = customFieldValues[cf.key] || "";
                const fieldId = `reg-cf-${cf.key}`;

                return (
                  <div key={cf.key}>
                    <label
                      htmlFor={fieldId}
                      className="block text-sm font-semibold text-slate-800 mb-1.5"
                    >
                      {cf.label || cf.key}{" "}
                      {cf.required && <span className="text-rose-500">*</span>}
                    </label>
                    {cf.type === "select" ? (
                      <select
                        id={fieldId}
                        required={Boolean(cf.required)}
                        value={fieldVal}
                        onChange={(e) =>
                          setCustomFieldValues((prev) => ({
                            ...prev,
                            [cf.key]: e.target.value,
                          }))
                        }
                        className={`w-full h-12 px-4 rounded-xl border text-slate-900 bg-white transition-colors focus:outline-none focus:ring-2 ${
                          fieldError
                            ? "border-rose-400 focus:ring-rose-200"
                            : "border-slate-300 focus:border-slate-800 focus:ring-slate-100"
                        }`}
                      >
                        <option value="">-- Chọn {cf.label || cf.key} --</option>
                        {(Array.isArray(cf.options) ? cf.options : []).map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        id={fieldId}
                        type={cf.type === "number" ? "number" : "text"}
                        required={Boolean(cf.required)}
                        value={fieldVal}
                        onChange={(e) =>
                          setCustomFieldValues((prev) => ({
                            ...prev,
                            [cf.key]: e.target.value,
                          }))
                        }
                        placeholder={`Nhập ${cf.label || cf.key}...`}
                        className={`w-full h-12 px-4 rounded-xl border text-slate-900 placeholder-slate-400 bg-white transition-colors focus:outline-none focus:ring-2 ${
                          fieldError
                            ? "border-rose-400 focus:ring-rose-200"
                            : "border-slate-300 focus:border-slate-800 focus:ring-slate-100"
                        }`}
                      />
                    )}
                    {fieldError && <p className="mt-1 text-xs text-rose-600">{fieldError}</p>}
                  </div>
                );
              })}
            </div>
          )}

          {/* Consent Checkboxes (§25.9, Luật 91/2025/QH15 & Nghị định 356/2025/NĐ-CP) - NONE pre-selected */}
          <div className="pt-2 border-t border-slate-200 space-y-3">
            <div className="flex flex-col space-y-0.5">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Đồng ý xử lý dữ liệu cá nhân
              </h4>
              <p className="text-[11px] text-slate-500">
                Theo quy định của Luật Bảo vệ dữ liệu cá nhân số 91/2025/QH15 và Nghị định 356/2025/NĐ-CP.
              </p>
            </div>

            {consentPurposes.map((purpose) => {
              const isChecked = Boolean(consents[purpose.key]);
              return (
                <label
                  key={purpose.key}
                  className="flex items-start space-x-3 text-xs text-slate-700 cursor-pointer select-none"
                >
                  <input
                    type="checkbox"
                    checked={isChecked}
                    onChange={() => handleConsentToggle(purpose.key)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-slate-900 focus:ring-slate-900 cursor-pointer"
                  />
                  <span>
                    <strong className="text-slate-900">{purpose.label}:</strong> {purpose.text}{" "}
                    {purpose.required && <span className="text-rose-500 font-bold">*</span>}
                  </span>
                </label>
              );
            })}

            {errors.consents && (
              <p className="text-xs font-semibold text-rose-600">{errors.consents}</p>
            )}
          </div>

          {/* Submit Button */}
          <div className="pt-4">
            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full h-12 flex items-center justify-center rounded-xl text-white font-semibold text-base shadow-lg transition-opacity hover:opacity-95 disabled:opacity-50 disabled:cursor-not-allowed"
              style={{ backgroundColor: primaryColor }}
            >
              {isSubmitting ? (
                <span className="inline-flex items-center space-x-2">
                  <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  <span>Đang xử lý đăng ký…</span>
                </span>
              ) : (
                "Đăng ký & Nhận thiệp mời"
              )}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
