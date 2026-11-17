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
  const fallbackConsentPurposes = [
    {
      key: "EVENT_PROCESSING" as const,
      label: "Xử lý dữ liệu tổ chức sự kiện",
      required: true,
      text: "Tôi đồng ý xử lý dữ liệu cá nhân để tham dự sự kiện",
      textVersion: "DRAFT-0.0",
    },
    {
      key: "LCD_DISPLAY" as const,
      label: "Hiển thị trên màn hình chào",
      required: false,
      text: "Đồng ý hiển thị họ tên và ảnh đại diện trên màn chào khi check-in.",
      textVersion: "DRAFT-0.0",
    },
    {
      key: "MARKETING" as const,
      label: "Nhận thông tin & ưu đãi",
      required: false,
      text: "Đồng ý nhận thông tin về các sự kiện và ưu đãi liên quan từ ban tổ chức.",
      textVersion: "DRAFT-0.0",
    },
  ];
  const displayConsentPurposes = (["EVENT_PROCESSING", "LCD_DISPLAY", "MARKETING"] as const).map(
    (k) =>
      consentPurposes.find((p) => p.key === k) ||
      fallbackConsentPurposes.find((p) => p.key === k)!
  );
  const primaryConsentRequired =
    displayConsentPurposes.find((p) => p.key === "EVENT_PROCESSING")?.required ?? true;

  // Self-selectable attendee types only (Sale / Khách / Đối tác; hide VIP / Nhân sự)
  const selectableAttendeeTypes = attendeeTypes.filter(
    (t) => !["VIP", "NHAN_SU"].includes((t.code || "").toUpperCase())
  );
  const displayAttendeeTypes =
    selectableAttendeeTypes.length > 0 ? selectableAttendeeTypes : attendeeTypes;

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

  // Core fields & explicit required selections
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [agencyId, setAgencyId] = useState("");
  const [attendeeTypeId, setAttendeeTypeId] = useState("");
  const [timeSlotId, setTimeSlotId] = useState(
    timeSlots.find((s) => s.capacityLeft === null || s.capacityLeft > 0)?.id ||
      timeSlots[0]?.id ||
      ""
  );

  // Advanced / optional fields collapsed inside "Thêm thông tin" (default closed)
  const [showMoreInfo, setShowMoreInfo] = useState(false);
  const [plannedGuestCount, setPlannedGuestCount] = useState(0);
  const [customFieldValues, setCustomFieldValues] = useState<Record<string, string>>({});
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);

  // Consents (NONE pre-checked) & anti-spam
  const [consents, setConsents] = useState<Record<string, boolean>>({});
  const [honeypot, setHoneypot] = useState("");
  const [formStartedAt] = useState<number>(Date.now());

  // Submit states
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [globalError, setGlobalError] = useState<string | null>(null);
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const [invitationImgStatus, setInvitationImgStatus] = useState<"loading" | "loaded" | "error">("loading");
  const [invitationImgRetryKey, setInvitationImgRetryKey] = useState(0);

  const clearFieldError = (fieldKey: string) => {
    setErrors((prev) => {
      if (!prev[fieldKey]) return prev;
      const updated = { ...prev };
      delete updated[fieldKey];
      return updated;
    });
    setGlobalError(null);
  };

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
  const [isScrolled, setIsScrolled] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isEmbed || typeof window === "undefined") return;
    const onScroll = () => {
      setIsScrolled(window.scrollY > 120);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [isEmbed]);

  // PostMessage height & ready reporting in embed mode
  useEffect(() => {
    if (!isEmbed || typeof window === "undefined" || window.parent === window) return;

    const allowedOrigins = eventData.embedConfig.allowedOrigins || [];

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
          height: height + 24,
        });
      }
    };

    reportHeight();
    const interval = setInterval(reportHeight, 500);

    return () => clearInterval(interval);
  }, [isEmbed, event.slug, resultState, errors, showMoreInfo, eventData.embedConfig.allowedOrigins]);

  // Handle avatar selection
  const handleAvatarChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const allowedTypes = ["image/jpeg", "image/png", "image/webp"];
    const hasAllowedType = file.type
      ? allowedTypes.includes(file.type.toLowerCase())
      : /\.(jpe?g|png|webp)$/i.test(file.name);

    if (!hasAllowedType) {
      e.target.value = "";
      setAvatarFile(null);
      setAvatarPreview(null);
      setShowMoreInfo(true);
      setGlobalError(null);
      setErrors((prev) => ({
        ...prev,
        avatar: "Định dạng ảnh chưa hỗ trợ. Vui lòng chọn ảnh JPG, PNG hoặc WebP.",
      }));
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      e.target.value = "";
      setAvatarFile(null);
      setAvatarPreview(null);
      setShowMoreInfo(true);
      setGlobalError(null);
      setErrors((prev) => ({
        ...prev,
        avatar: "Dung lượng ảnh vượt quá 5MB. Vui lòng chọn ảnh nhỏ hơn.",
      }));
      return;
    }

    setAvatarFile(file);
    setAvatarPreview(URL.createObjectURL(file));
    clearFieldError("avatar");
  };

  // Handle consent checkbox toggle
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

    const clientErrors: Record<string, string> = {};
    if (!fullName.trim() || fullName.trim().length < 2) {
      clientErrors.fullName = "Vui lòng nhập họ và tên (tối thiểu 2 ký tự)";
    }

    const cleanPhone = phone.replace(/[\s\-\.\(\)]/g, "");
    const normalizedPhoneCandidate = cleanPhone.startsWith("+84")
      ? "0" + cleanPhone.slice(3)
      : cleanPhone.startsWith("84") && cleanPhone.length === 11
      ? "0" + cleanPhone.slice(2)
      : cleanPhone;

    if (!/^0[0-9]{9}$/.test(normalizedPhoneCandidate)) {
      clientErrors.phone = "Số điện thoại chưa đúng định dạng 10 số (ví dụ: 0901234567)";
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

    if (eventData.slotsEnabled && timeSlots.length > 0 && !timeSlotId) {
      clientErrors.timeSlotId = "Vui lòng chọn khung giờ tham dự";
    }

    if (isPartyOverCapacity) {
      clientErrors.plannedGuestCount = `Không đủ chỗ: chỉ còn ${effectiveSeatsLeft} chỗ, bạn đang chọn tổng ${partySize} người (bao gồm người đi cùng).`;
    }

    for (const cf of customFieldsConfig) {
      if (cf.required && !(customFieldValues[cf.key] || "").trim()) {
        clientErrors[`customFields.${cf.key}`] = `Vui lòng nhập ${cf.label || cf.key}`;
      }
    }

    if (!consents["EVENT_PROCESSING"]) {
      clientErrors.consents = "Vui lòng tích đồng ý xử lý dữ liệu để tham dự sự kiện";
    }

    if (Object.keys(clientErrors).length > 0) {
      setErrors(clientErrors);
      const hasAdvancedError = Object.keys(clientErrors).some(
        (k) => k === "attendeeTypeId" || k === "avatar" || k.startsWith("customFields.")
      );
      if (hasAdvancedError) {
        setShowMoreInfo(true);
      }
      return;
    }

    setIsSubmitting(true);

    try {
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

      const consentList = displayConsentPurposes.map((p) => ({
        purposeKey: p.key,
        granted: Boolean(consents[p.key]),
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
        setInvitationImgStatus("loading");
        setInvitationImgRetryKey(0);
        setResultState({
          type: "REGISTERED",
          ticketCode: data.ticketCode,
          ticketUrl: data.ticketUrl || `/t/${data.ticketCode}`,
          invitationImageUrl:
            data.invitationImageUrl || `/api/public/tickets/${data.ticketCode}/image`,
        });

        emitEmbedMessage(isEmbed, eventData.embedConfig.allowedOrigins || [], {
          type: "picity:registration:submitted",
          eventSlug: event.slug,
          outcome: "REGISTERED",
        });
      } else if (response.status === 202) {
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
        setResultState({
          type: "DUPLICATE",
          maskedFullName: data.existing?.maskedFullName || "Khách mời",
          ticketCode: data.existing?.ticketCode || null,
          existingTicketUrl:
            data.existing?.existingTicketUrl || data.existingTicketUrl || null,
        });
      } else {
        if (data.error?.fields) {
          setErrors(data.error.fields);
          if (data.error.fields.avatar) {
            setAvatarFile(null);
            setAvatarPreview(null);
            if (avatarInputRef.current) avatarInputRef.current.value = "";
          }
          const hasAdv = Object.keys(data.error.fields).some(
            (k) => k === "attendeeTypeId" || k === "avatar" || k.startsWith("customFields.")
          );
          if (hasAdv) setShowMoreInfo(true);
        } else if (data.error?.code === "INVALID_AVATAR") {
          setAvatarFile(null);
          setAvatarPreview(null);
          if (avatarInputRef.current) avatarInputRef.current.value = "";
          setShowMoreInfo(true);
          setErrors({
            avatar: data.error?.message || "Ảnh đại diện chưa hợp lệ. Vui lòng chọn ảnh JPG, PNG hoặc WebP.",
          });
        } else {
          setGlobalError(
            data.error?.message || "Chưa thể hoàn tất đăng ký, vui lòng kiểm tra lại thông tin."
          );
        }
      }
    } catch {
      setGlobalError("Không thể kết nối mạng, vui lòng kiểm tra đường truyền và thử lại.");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Send Email Handler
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
        setEmailSentStatus(
          data.error?.message || "Chưa gửi được email, vui lòng thử lại sau ít phút."
        );
      }
    } catch {
      setEmailSentStatus("Không thể kết nối máy chủ để gửi email.");
    } finally {
      setIsSendingEmail(false);
    }
  };

  const primaryColor = branding.primaryColor || "#0A2969";
  const secondaryColor = branding.secondaryColor || "#00D2D3";

  const isFullCapacity = event.capacityLeft !== null && event.capacityLeft <= 0;
  const isDeadlinePassed = new Date() > new Date(event.registrationDeadline);
  const isClosed = event.status !== "OPEN" || isDeadlinePassed || isFullCapacity;

  // Sức chứa tính theo tổng số người = 1 + người đi cùng (§6.6, §25.5)
  const partySize = 1 + (eventData.companionsEnabled ? plannedGuestCount : 0);
  const selectedSlot = timeSlots.find((s) => s.id === timeSlotId) || null;
  const eventSeatsLeft = event.capacityLeft;
  const slotSeatsLeft =
    eventData.slotsEnabled && selectedSlot ? selectedSlot.capacityLeft : null;
  const eventOverCapacity = eventSeatsLeft !== null && partySize > eventSeatsLeft;
  const slotOverCapacity = slotSeatsLeft !== null && partySize > slotSeatsLeft;
  const isPartyOverCapacity = eventOverCapacity || slotOverCapacity;
  const effectiveSeatsLeft =
    eventSeatsLeft !== null && slotSeatsLeft !== null
      ? Math.min(eventSeatsLeft, slotSeatsLeft)
      : eventSeatsLeft !== null
      ? eventSeatsLeft
      : slotSeatsLeft;
  const maxAllowedCompanions =
    effectiveSeatsLeft !== null
      ? Math.min(10, Math.max(0, effectiveSeatsLeft - 1))
      : 10;

  const customSubmitLabel =
    typeof eventData.formConfig?.submitLabel === "string"
      ? eventData.formConfig.submitLabel.trim()
      : "";
  const submitButtonLabel = customSubmitLabel || "Đăng ký & Nhận thiệp mời";
  const showRemainingCapacity =
    eventData.formConfig?.showRemainingCapacity !== false && event.capacityLeft !== null;

  return (
    <div
      ref={containerRef}
      className={`w-full max-w-xl mx-auto ${
        isEmbed
          ? "p-4 bg-transparent"
          : "p-5 sm:p-7 bg-white rounded-2xl shadow-lg border border-slate-100"
      }`}
      style={{
        fontFamily: "'Be Vietnam Pro', system-ui, -apple-system, sans-serif",
      }}
    >
      {/* Closed or Full Capacity State */}
      {isClosed && !resultState && (
        <div className="text-center py-10 px-5 bg-amber-50 border border-amber-200 rounded-2xl text-amber-950">
          <div className="w-12 h-12 mx-auto mb-3 rounded-full bg-amber-100 flex items-center justify-center text-amber-700 font-bold text-xl">
            !
          </div>
          <h3 className="text-xl font-bold mb-2">
            {isFullCapacity ? "Sự kiện đã hết chỗ" : "Đăng ký đã đóng"}
          </h3>
          <p className="text-sm text-amber-800 leading-relaxed">
            {isFullCapacity
              ? "Sự kiện đã nhận đủ số lượng khách tham dự. Cảm ơn bạn đã quan tâm."
              : "Sự kiện hiện đã kết thúc thời gian nhận đăng ký trực tuyến."}
          </p>
        </div>
      )}

      {/* Post-Registration Screen: 1 single screen = Invitation card + 2 buttons */}
      {resultState?.type === "REGISTERED" && (
        <div className="text-center py-4">
          <div
            className="w-12 h-12 mx-auto mb-3 rounded-full flex items-center justify-center text-white text-xl font-bold"
            style={{ backgroundColor: secondaryColor }}
          >
            ✓
          </div>
          <h2 className="text-2xl font-bold text-slate-900 mb-1">Đăng ký thành công!</h2>
          <p className="text-slate-600 text-sm mb-5">
            Mã vé tham dự của bạn:{" "}
            <span className="font-mono font-bold text-base text-slate-900 tabular-nums">
              {resultState.ticketCode}
            </span>
          </p>

          {/* Invitation card image */}
          <div className="mb-6 rounded-2xl overflow-hidden border border-slate-200 shadow-md bg-slate-50 relative min-h-[260px] flex items-center justify-center">
            {invitationImgStatus === "loading" && (
              <div
                data-testid="invitation-loading-state"
                className="flex flex-col items-center justify-center gap-2 py-12 px-4 text-slate-500 text-xs"
              >
                <span className="inline-block w-6 h-6 rounded-full border-2 border-slate-300 border-t-slate-700 animate-spin" />
                <span>Đang hiển thị thiệp mời của bạn…</span>
              </div>
            )}
            {invitationImgStatus === "error" ? (
              <div className="flex flex-col items-center justify-center gap-2 py-10 px-4 text-center text-xs text-slate-600">
                <p>Chưa tải được ảnh xem trước thiệp mời.</p>
                <button
                  type="button"
                  onClick={() => {
                    setInvitationImgStatus("loading");
                    setInvitationImgRetryKey((k) => k + 1);
                  }}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold text-slate-800 hover:bg-slate-100 cursor-pointer"
                >
                  Thử tải lại ảnh
                </button>
              </div>
            ) : (
              <img
                src={
                  invitationImgRetryKey > 0
                    ? `${resultState.invitationImageUrl}${
                        resultState.invitationImageUrl.includes("?") ? "&" : "?"
                      }r=${invitationImgRetryKey}`
                    : resultState.invitationImageUrl
                }
                alt="Thiệp mời tham dự"
                width={1080}
                height={1350}
                onLoad={() => setInvitationImgStatus("loaded")}
                onError={() => setInvitationImgStatus("error")}
                className={`w-full h-auto object-contain max-h-[440px] mx-auto transition-opacity duration-200 ${
                  invitationImgStatus === "loaded"
                    ? "opacity-100"
                    : "opacity-0 absolute inset-0"
                }`}
              />
            )}
          </div>

          {/* 2 action buttons: "Tải thiệp về" & "Gửi qua Email" */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <a
              href={resultState.ticketUrl}
              target={isEmbed ? "_blank" : "_self"}
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center h-12 px-6 rounded-xl text-white font-bold text-sm shadow-md transition-opacity hover:opacity-95"
              style={{ backgroundColor: primaryColor }}
            >
              Tải thiệp về
            </a>
            <button
              type="button"
              disabled={isSendingEmail}
              onClick={() => handleSendEmail(resultState.ticketCode)}
              className="inline-flex items-center justify-center h-12 px-6 rounded-xl border border-slate-300 bg-white text-slate-800 font-semibold text-sm hover:bg-slate-50 transition-colors disabled:opacity-50"
            >
              {isSendingEmail ? "Đang gửi…" : "Gửi qua Email"}
            </button>
          </div>

          {emailSentStatus && (
            <p aria-live="polite" className="mt-3 text-sm font-medium text-emerald-700">
              {emailSentStatus}
            </p>
          )}
        </div>
      )}

      {/* Result State: PENDING_APPROVAL */}
      {resultState?.type === "PENDING_APPROVAL" && (
        <div className="text-center py-8 px-4 bg-sky-50 border border-sky-100 rounded-2xl">
          <div
            className="w-14 h-14 mx-auto mb-3 rounded-full flex items-center justify-center text-white text-xl font-bold"
            style={{ backgroundColor: primaryColor }}
          >
            ⏳
          </div>
          <h2 className="text-xl font-bold text-slate-900 mb-2">Đăng ký đang chờ duyệt</h2>
          <p className="text-slate-700 text-sm max-w-md mx-auto leading-relaxed">
            {resultState.message}
          </p>
          <div className="mt-5 p-3.5 bg-white rounded-xl border border-sky-200 text-xs text-slate-600">
            Thiệp mời có mã QR sẽ được gửi tới{" "}
            <span className="font-semibold text-slate-900">{email}</span> ngay sau khi Ban tổ chức xác nhận.
          </div>
        </div>
      )}

      {/* Result State: DUPLICATE */}
      {resultState?.type === "DUPLICATE" && (
        <div className="text-center py-7 px-4 bg-amber-50 border border-amber-200 rounded-2xl">
          <div className="w-12 h-12 mx-auto mb-3 rounded-full bg-amber-100 flex items-center justify-center text-amber-800 text-xl font-bold">
            !
          </div>
          <h2 className="text-lg font-bold text-amber-950 mb-1">
            Số điện thoại này đã đăng ký cho sự kiện
          </h2>
          <p className="text-sm text-amber-900 mb-4">
            Khách mời đã đăng ký:{" "}
            <span className="font-bold text-amber-950">{resultState.maskedFullName}</span>
          </p>

          {resultState.existingTicketUrl ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-5">
              <a
                href={resultState.existingTicketUrl}
                target={isEmbed ? "_blank" : "_self"}
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center h-12 px-5 rounded-xl text-white font-bold text-sm shadow-md hover:opacity-95"
                style={{ backgroundColor: primaryColor }}
              >
                Xem thiệp của tôi
              </a>
              {resultState.ticketCode && (
                <button
                  type="button"
                  disabled={isSendingEmail}
                  onClick={() => handleSendEmail(resultState.ticketCode!)}
                  className="inline-flex items-center justify-center h-12 px-5 rounded-xl border border-amber-300 bg-white text-amber-950 font-semibold text-sm hover:bg-amber-100 transition-colors disabled:opacity-50"
                >
                  {isSendingEmail ? "Đang gửi…" : "Gửi lại thiệp qua Email"}
                </button>
              )}
            </div>
          ) : (
            <p className="text-xs text-amber-800 mt-2">
              Đăng ký của số điện thoại này hiện đang chờ Ban tổ chức phê duyệt.
            </p>
          )}

          {emailSentStatus && (
            <p aria-live="polite" className="mt-3 text-sm font-medium text-emerald-700">
              {emailSentStatus}
            </p>
          )}
        </div>
      )}

      {/* Main Registration Form */}
      {!isClosed && !resultState && (
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          {showRemainingCapacity && (
            <div
              data-testid="form-capacity-left-banner"
              className="flex items-center justify-between px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-700"
            >
              <span>Số chỗ còn lại</span>
              <span
                className="font-bold tabular-nums"
                style={{ color: primaryColor }}
              >
                Còn {event.capacityLeft} chỗ
              </span>
            </div>
          )}

          {globalError && (
            <div
              role="alert"
              aria-live="polite"
              className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm font-medium"
            >
              {globalError}
            </div>
          )}

          {/* Honeypot field */}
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

          {/* 1. Họ tên * */}
          <div>
            <label htmlFor="reg-fullName" className="block text-sm font-semibold text-slate-800 mb-1">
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
              onChange={(e) => {
                setFullName(e.target.value);
                clearFieldError("fullName");
              }}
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

          {/* 2. Số điện thoại * */}
          <div>
            <label htmlFor="reg-phone" className="block text-sm font-semibold text-slate-800 mb-1">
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
              onChange={(e) => {
                setPhone(e.target.value);
                clearFieldError("phone");
              }}
              placeholder="0901234567…"
              className={`w-full h-12 px-4 rounded-xl border text-slate-900 placeholder-slate-400 bg-white transition-colors focus:outline-none focus:ring-2 ${
                errors.phone
                  ? "border-rose-400 focus:ring-rose-200"
                  : "border-slate-300 focus:border-slate-800 focus:ring-slate-100"
              }`}
            />
            {errors.phone && <p className="mt-1 text-xs text-rose-600">{errors.phone}</p>}
          </div>

          {/* 3. Email * */}
          <div>
            <label htmlFor="reg-email" className="block text-sm font-semibold text-slate-800 mb-1">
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
              onChange={(e) => {
                setEmail(e.target.value);
                clearFieldError("email");
              }}
              placeholder="ten@example.com…"
              className={`w-full h-12 px-4 rounded-xl border text-slate-900 placeholder-slate-400 bg-white transition-colors focus:outline-none focus:ring-2 ${
                errors.email
                  ? "border-rose-400 focus:ring-rose-200"
                  : "border-slate-300 focus:border-slate-800 focus:ring-slate-100"
              }`}
            />
            {errors.email && <p className="mt-1 text-xs text-rose-600">{errors.email}</p>}
          </div>

          {/* 4. Sàn (chọn từ danh sách) * */}
          <div>
            <label htmlFor="reg-agencyId" className="block text-sm font-semibold text-slate-800 mb-1">
              Sàn / Đại lý phân phối <span className="text-rose-500">*</span>
            </label>
            <select
              id="reg-agencyId"
              name="agencyId"
              value={agencyId}
              onChange={(e) => {
                setAgencyId(e.target.value);
                clearFieldError("agencyId");
              }}
              className={`w-full h-12 px-4 rounded-xl border text-slate-900 bg-white transition-colors focus:outline-none focus:ring-2 ${
                errors.agencyId
                  ? "border-rose-400 focus:ring-rose-200"
                  : "border-slate-300 focus:border-slate-800 focus:ring-slate-100"
              }`}
            >
              <option value="">— Chọn sàn —</option>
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

          {/* 5. Khung giờ (chỉ hiện khi sự kiện bật khung giờ) * */}
          {eventData.slotsEnabled && timeSlots.length > 0 && (
            <div>
              <label htmlFor="reg-timeSlotId" className="block text-sm font-semibold text-slate-800 mb-1">
                Khung giờ tham dự <span className="text-rose-500">*</span>
              </label>
              <select
                id="reg-timeSlotId"
                name="timeSlotId"
                value={timeSlotId}
                onChange={(e) => {
                  setTimeSlotId(e.target.value);
                  clearFieldError("timeSlotId");
                }}
                className={`w-full h-12 px-4 rounded-xl border text-slate-900 bg-white transition-colors focus:outline-none focus:ring-2 ${
                  errors.timeSlotId
                    ? "border-rose-400 focus:ring-rose-200"
                    : "border-slate-300 focus:border-slate-800 focus:ring-slate-100"
                }`}
              >
                {timeSlots.map((slot) => {
                  const isFull = slot.capacityLeft !== null && slot.capacityLeft <= 0;
                  const statusLabel = isFull
                    ? "Đã hết chỗ"
                    : slot.capacityLeft !== null
                    ? `Còn ${slot.capacityLeft} chỗ`
                    : "Còn chỗ";
                  return (
                    <option key={slot.id} value={slot.id} disabled={isFull}>
                      {slot.label} ({statusLabel})
                    </option>
                  );
                })}
              </select>
              {errors.timeSlotId && (
                <p className="mt-1 text-xs text-rose-600">{errors.timeSlotId}</p>
              )}
            </div>
          )}

          {/* Loại người tham dự * (chỉ hiện các loại khách cho phép tự chọn, không mặc định sẵn) */}
          {displayAttendeeTypes.length > 0 && (
            <div>
              <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                Loại người tham dự <span className="text-rose-500">*</span>
              </label>
              <div
                role="radiogroup"
                aria-label="Loại người tham dự"
                className="grid grid-cols-1 sm:grid-cols-3 gap-2"
              >
                {displayAttendeeTypes.map((type) => {
                  const isSelected = attendeeTypeId === type.id;
                  return (
                    <button
                      type="button"
                      key={type.id}
                      role="radio"
                      aria-checked={isSelected}
                      onClick={() => {
                        setAttendeeTypeId(type.id);
                        setErrors((prev) => {
                          if (!prev.attendeeTypeId) return prev;
                          const next = { ...prev };
                          delete next.attendeeTypeId;
                          return next;
                        });
                      }}
                      className={`flex items-center px-3.5 py-2.5 rounded-xl border text-xs font-semibold transition-all cursor-pointer ${
                        isSelected
                          ? "border-slate-900 bg-slate-100 text-slate-900 shadow-sm"
                          : errors.attendeeTypeId
                          ? "border-rose-300 bg-white text-slate-700 hover:border-rose-400"
                          : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`w-4 h-4 rounded-full mr-2 flex-shrink-0 border flex items-center justify-center ${
                          isSelected ? "border-slate-900 bg-white" : "border-slate-300 bg-white"
                        }`}
                      >
                        {isSelected && (
                          <span
                            className="w-2 h-2 rounded-full"
                            style={{ backgroundColor: type.colorHex || primaryColor }}
                          />
                        )}
                      </span>
                      <span className="truncate">{type.name}</span>
                    </button>
                  );
                })}
              </div>
              {errors.attendeeTypeId && (
                <p className="mt-1 text-xs text-rose-600">{errors.attendeeTypeId}</p>
              )}
            </div>
          )}

          {/* Mục thu gọn "Thêm thông tin" (mặc định đóng) */}
          <details
            open={showMoreInfo}
            onToggle={(e) => setShowMoreInfo((e.currentTarget as HTMLDetailsElement).open)}
            className="group rounded-xl border border-slate-200 bg-slate-50/70 overflow-hidden"
          >
            <summary className="flex items-center justify-between px-4 py-3 cursor-pointer select-none text-sm font-semibold text-slate-700 hover:text-slate-900 list-none">
              <span>
                {eventData.companionsEnabled
                  ? "Thêm thông tin (người đi cùng, ảnh đại diện…)"
                  : "Thêm thông tin (ảnh đại diện…)"}
              </span>
              <span
                aria-hidden="true"
                className="text-xs text-slate-500 transition-transform duration-200 group-open:rotate-180"
              >
                ▼
              </span>
            </summary>

            <div className="px-4 pb-4 pt-2 border-t border-slate-200/80 space-y-4 bg-white">

              {/* Số người đi cùng dự kiến */}
              {eventData.companionsEnabled && (
                <div>
                  <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                    Số người đi cùng dự kiến (0–10)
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
                    <span className="w-10 text-center text-base font-bold text-slate-900 tabular-nums">
                      {plannedGuestCount}
                    </span>
                    <button
                      type="button"
                      aria-label="Tăng số người đi cùng dự kiến"
                      disabled={plannedGuestCount >= maxAllowedCompanions}
                      onClick={() =>
                        setPlannedGuestCount((prev) =>
                          Math.min(maxAllowedCompanions, prev + 1)
                        )
                      }
                      className="w-10 h-10 rounded-xl border border-slate-300 bg-white text-slate-700 font-bold hover:bg-slate-50 flex items-center justify-center disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      +
                    </button>
                    <span className="text-xs text-slate-500">
                      {effectiveSeatsLeft !== null
                        ? `(Tổng ${partySize} người • còn ${effectiveSeatsLeft} chỗ)`
                        : "(Tối đa 10 người)"}
                    </span>
                  </div>
                  {(isPartyOverCapacity || errors.plannedGuestCount) && (
                    <p className="mt-1.5 text-xs font-semibold text-rose-600">
                      {errors.plannedGuestCount ||
                        `Không đủ chỗ: chỉ còn ${effectiveSeatsLeft} chỗ, bạn đang chọn tổng ${partySize} người (gồm người đi cùng). Vui lòng giảm số người đi cùng.`}
                    </p>
                  )}
                </div>
              )}

              {/* Upload avatar */}
              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                  Ảnh đại diện (không bắt buộc)
                </label>
                <div className="flex items-center space-x-3">
                  <div className="w-12 h-12 rounded-full bg-slate-100 border border-slate-200 overflow-hidden flex items-center justify-center flex-shrink-0">
                    {avatarPreview ? (
                      <img
                        src={avatarPreview}
                        alt="Xem trước ảnh"
                        width={48}
                        height={48}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span className="text-slate-400 text-lg font-bold">👤</span>
                    )}
                  </div>
                  <label className="cursor-pointer inline-flex items-center px-3.5 py-2 rounded-xl border border-slate-300 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 transition-colors">
                    Chọn ảnh tải lên
                    <input
                      ref={avatarInputRef}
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
                        if (avatarInputRef.current) avatarInputRef.current.value = "";
                        clearFieldError("avatar");
                      }}
                      className="text-xs text-rose-600 hover:underline"
                    >
                      Xoá ảnh
                    </button>
                  )}
                </div>
                {errors.avatar && <p className="mt-1 text-xs text-rose-600">{errors.avatar}</p>}
              </div>

              {/* Trường tuỳ biến */}
              {customFieldsConfig.length > 0 && (
                <div className="space-y-3 pt-1">
                  {customFieldsConfig.map((cf) => {
                    const fieldError = errors[`customFields.${cf.key}`];
                    const fieldVal = customFieldValues[cf.key] || "";
                    const fieldId = `reg-cf-${cf.key}`;

                    return (
                      <div key={cf.key}>
                        <label
                          htmlFor={fieldId}
                          className="block text-sm font-semibold text-slate-800 mb-1"
                        >
                          {cf.label || cf.key}{" "}
                          {cf.required && <span className="text-rose-500">*</span>}
                        </label>
                        {cf.type === "select" ? (
                          <select
                            id={fieldId}
                            required={Boolean(cf.required)}
                            value={fieldVal}
                            onChange={(e) => {
                              setCustomFieldValues((prev) => ({
                                ...prev,
                                [cf.key]: e.target.value,
                              }));
                              clearFieldError(`customFields.${cf.key}`);
                            }}
                            className={`w-full h-11 px-3.5 rounded-xl border text-slate-900 bg-white transition-colors focus:outline-none focus:ring-2 ${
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
                            onChange={(e) => {
                              setCustomFieldValues((prev) => ({
                                ...prev,
                                [cf.key]: e.target.value,
                              }));
                              clearFieldError(`customFields.${cf.key}`);
                            }}
                            placeholder={`Nhập ${cf.label || cf.key}…`}
                            className={`w-full h-11 px-3.5 rounded-xl border text-slate-900 placeholder-slate-400 bg-white transition-colors focus:outline-none focus:ring-2 ${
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
            </div>
          </details>

          {/* 3 Ô đồng ý tách biệt theo từng mục đích §25.9 (KHÔNG tích sẵn) */}
          <div className="pt-2 border-t border-slate-200 space-y-2.5" data-testid="public-consent-group">
            {displayConsentPurposes.map((purpose) => {
              const isEvent = purpose.key === "EVENT_PROCESSING";
              return (
                <label
                  key={purpose.key}
                  className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer select-none leading-relaxed"
                >
                  <input
                    type="checkbox"
                    data-testid={`consent-checkbox-${purpose.key}`}
                    checked={Boolean(consents[purpose.key])}
                    onChange={() => handleConsentToggle(purpose.key)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-slate-900 focus:ring-slate-900 cursor-pointer flex-shrink-0"
                  />
                  <span>
                    {isEvent ? (
                      <>
                        Tôi đồng ý xử lý dữ liệu cá nhân để tham dự sự kiện theo{" "}
                        <a
                          href="/privacy"
                          target="_blank"
                          rel="noreferrer"
                          className="ml-1 font-semibold underline hover:opacity-80"
                          style={{ color: primaryColor }}
                        >
                          Chính sách quyền riêng tư
                        </a>
                        .{primaryConsentRequired && <span className="text-rose-500 font-bold"> *</span>}
                      </>
                    ) : (
                      <>
                        {purpose.text}{" "}
                        <span className="text-slate-400 font-medium">(tuỳ chọn)</span>
                      </>
                    )}
                  </span>
                </label>
              );
            })}

            {errors.consents && (
              <p className="text-xs font-semibold text-rose-600">{errors.consents}</p>
            )}
          </div>

          {/* 1 Nút chính duy nhất (navy #0A2969, to, cố định dưới cùng trên mobile khi cuộn vào form) */}
          <div
            className={`${
              isScrolled
                ? "sticky bottom-0 z-20 -mx-5 px-5 py-3 bg-white/95 backdrop-blur border-t border-slate-100"
                : "pt-2"
            } sm:static sm:mx-0 sm:px-0 sm:py-1 sm:bg-transparent sm:border-0`}
          >
            {isPartyOverCapacity && (
              <div className="mb-2 rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2 text-xs font-semibold text-rose-800">
                Chỉ còn {effectiveSeatsLeft} chỗ, bạn đang chọn tổng {partySize} người (bao gồm người đi cùng). Vui lòng giảm số người đi cùng hoặc chọn khung giờ khác.
              </div>
            )}
            <button
              type="submit"
              disabled={
                isSubmitting ||
                isPartyOverCapacity ||
                (primaryConsentRequired && !Boolean(consents["EVENT_PROCESSING"]))
              }
              className="w-full h-14 flex items-center justify-center rounded-xl text-white font-bold text-base shadow-lg transition-opacity hover:opacity-95 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              style={{ backgroundColor: primaryColor }}
            >
              {isSubmitting ? (
                <span className="inline-flex items-center space-x-2">
                  <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  <span>Đang xử lý đăng ký…</span>
                </span>
              ) : (
                submitButtonLabel
              )}
            </button>
            {primaryConsentRequired && !Boolean(consents["EVENT_PROCESSING"]) && (
              <p className="mt-1.5 text-center text-xs font-medium text-slate-600">
                Tick vào ô đồng ý để gửi đăng ký
              </p>
            )}
          </div>
        </form>
      )}
    </div>
  );
}
