"use client";

import React, { useState, useEffect, useRef } from "react";
import { PublicEventData } from "@/lib/registration/types";

interface RegistrationFormProps {
  eventData: PublicEventData;
  isEmbed?: boolean;
}

interface PhoneDuplicateState {
  blocked: boolean;
  mode: "BLOCK" | "ALLOW_INFO" | "LIMIT";
  message: string;
  maskedFullName?: string;
  existingTicketUrl?: string | null;
}

function resolveEmbedTargetOrigin(allowedOrigins: string[]): string | null {
  if (typeof window === "undefined" || allowedOrigins.length === 0) return null;

  let parentOrigin: string | null = null;
  try {
    const ancestor = (
      window.location as Location & { ancestorOrigins?: DOMStringList }
    ).ancestorOrigins;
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

function normalizePhoneCandidate(raw: string): { valid: boolean; normalized: string } {
  const cleanPhone = raw.replace(/[\s\-\.\(\)]/g, "");
  const normalized = cleanPhone.startsWith("+84")
    ? "0" + cleanPhone.slice(3)
    : cleanPhone.startsWith("84") && cleanPhone.length === 11
    ? "0" + cleanPhone.slice(2)
    : cleanPhone;
  return {
    valid: /^0[0-9]{9}$/.test(normalized),
    normalized,
  };
}

function isValidEmailFormat(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 120) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
}

function maskEmailAddress(raw: string): string {
  const parts = raw.trim().toLowerCase().split("@");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return "***";
  const local = parts[0];
  const visible = local.length <= 2 ? local[0] : local.slice(0, 2);
  return `${visible}***@${parts[1]}`;
}

function FieldErrorBanner({ message }: { message: string }) {
  return (
    <p
      role="alert"
      className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-rose-600"
    >
      <span
        aria-hidden="true"
        className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-rose-100 text-[10px] font-bold text-rose-700"
      >
        !
      </span>
      <span>{message}</span>
    </p>
  );
}

export function RegistrationForm({ eventData, isEmbed = false }: RegistrationFormProps) {
  const { event, branding, agencies, attendeeTypes, timeSlots, consentPurposes } = eventData;
  const rawCheckboxLabel =
    eventData.consentConfig?.checkboxLabel ||
    consentPurposes?.[0]?.label ||
    "Tôi đã đọc và đồng ý với Chính sách quyền riêng tư";
  const primaryConsentRequired = true;

  // Self-selectable attendee types only (hide VIP / Nhân sự)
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

  // Collapsible optional section ("Thêm thông tin" — companions & custom fields only)
  const [showMoreInfo, setShowMoreInfo] = useState(false);
  const [plannedGuestCount, setPlannedGuestCount] = useState(0);
  const [customFieldValues, setCustomFieldValues] = useState<Record<string, string>>({});

  // Avatar configuration (§6.3, §10.4): visible by default, optional by default unless requireAvatar === true
  const showAvatarField = eventData.formConfig?.avatarEnabled !== false;
  const requireAvatar = Boolean(eventData.formConfig?.requireAvatar);

  // Avatar always visible on main form (§6.3)
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [isDraggingAvatar, setIsDraggingAvatar] = useState(false);

  // Consents (NONE pre-checked) & anti-spam
  const [consents, setConsents] = useState<Record<string, boolean>>({});
  const [honeypot, setHoneypot] = useState("");
  const [formStartedAt] = useState<number>(Date.now());

  // Validation, duplicate check & submit states
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [checkingPhoneDuplicate, setCheckingPhoneDuplicate] = useState(false);
  const [phoneDuplicateInfo, setPhoneDuplicateInfo] = useState<PhoneDuplicateState | null>(null);

  const lastCheckedPhoneRef = useRef<string>("");
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const globalErrorRef = useRef<HTMLDivElement>(null);
  const [invitationImgStatus, setInvitationImgStatus] = useState<"loading" | "loaded" | "error">(
    "loading"
  );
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

  const setSingleFieldError = (fieldKey: string, message: string | null) => {
    setErrors((prev) => {
      if (!message) {
        if (!prev[fieldKey]) return prev;
        const next = { ...prev };
        delete next[fieldKey];
        return next;
      }
      if (prev[fieldKey] === message) return prev;
      return { ...prev, [fieldKey]: message };
    });
  };

  // Result states
  const [resultState, setResultState] = useState<
    | {
        type: "REGISTERED";
        ticketCode: string;
        ticketUrl: string;
        invitationImageUrl: string;
        maskedEmail: string;
      }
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
  const [emailSendFailed, setEmailSendFailed] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);

  const primaryColor = branding.primaryColor || "#0A2969";

  const isFullCapacity = event.capacityLeft !== null && event.capacityLeft <= 0;
  const isDeadlinePassed = new Date() > new Date(event.registrationDeadline);
  const isClosed = event.status !== "OPEN" || isDeadlinePassed || isFullCapacity;

  // Capacity computed by headcount = 1 + companions (§6.6, §25.5)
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
  }, [
    isEmbed,
    event.slug,
    resultState,
    errors,
    phoneDuplicateInfo,
    showMoreInfo,
    avatarPreview,
    eventData.embedConfig.allowedOrigins,
  ]);

  const scrollToErrorField = (fieldKeys: string[]) => {
    if (typeof document === "undefined") return;
    const idMap: Record<string, string> = {
      fullName: "reg-fullName",
      phone: "reg-phone",
      email: "reg-email",
      agencyId: "reg-agencyId",
      timeSlotId: "reg-timeSlotId",
      attendeeTypeId: "reg-attendeeType",
      plannedGuestCount: "reg-plannedGuestCount",
      avatar: "reg-avatar-dropzone",
      consents: "reg-consents",
    };

    for (const key of fieldKeys) {
      const targetId = key.startsWith("customFields.")
        ? `reg-cf-${key.slice("customFields.".length)}`
        : idMap[key];
      const el = targetId ? document.getElementById(targetId) : null;
      if (el && typeof el.scrollIntoView === "function") {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        return;
      }
    }

    if (globalErrorRef.current && typeof globalErrorRef.current.scrollIntoView === "function") {
      globalErrorRef.current.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  };

  // Shared file validation & preview builder for click & drag-and-drop (§6.3)
  const applyAvatarFile = (file: File) => {
    const allowedTypes = ["image/jpeg", "image/png", "image/webp"];
    const hasAllowedType = file.type
      ? allowedTypes.includes(file.type.toLowerCase())
      : /\.(jpe?g|png|webp)$/i.test(file.name);

    if (!hasAllowedType) {
      if (avatarInputRef.current) avatarInputRef.current.value = "";
      setAvatarFile(null);
      setAvatarPreview(null);
      setGlobalError(null);
      setErrors((prev) => ({
        ...prev,
        avatar: "Định dạng ảnh chưa hỗ trợ. Vui lòng chọn ảnh JPG, PNG hoặc WebP.",
      }));
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      if (avatarInputRef.current) avatarInputRef.current.value = "";
      setAvatarFile(null);
      setAvatarPreview(null);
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

  const handleAvatarChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    applyAvatarFile(file);
  };

  const handleAvatarDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingAvatar(false);
    const file = e.dataTransfer?.files?.[0];
    if (file) {
      applyAvatarFile(file);
    }
  };

  // Validate single field on blur (§6.2)
  const validateFieldOnBlur = (fieldKey: string) => {
    if (fieldKey === "fullName") {
      const len = fullName.trim().length;
      setSingleFieldError(
        "fullName",
        len < 2 || len > 80 ? "Vui lòng nhập họ và tên (tối thiểu 2 ký tự)" : null
      );
      return;
    }

    if (fieldKey === "email") {
      setSingleFieldError(
        "email",
        !isValidEmailFormat(email) ? "Email chưa đúng định dạng" : null
      );
      return;
    }

    if (fieldKey === "agencyId") {
      setSingleFieldError("agencyId", !agencyId ? "Vui lòng chọn Sàn / Đại lý" : null);
      return;
    }

    if (fieldKey === "timeSlotId" && eventData.slotsEnabled && timeSlots.length > 0) {
      const slot = timeSlots.find((s) => s.id === timeSlotId);
      if (!timeSlotId) {
        setSingleFieldError("timeSlotId", "Vui lòng chọn khung giờ tham dự");
      } else if (slot && slot.capacityLeft !== null && slot.capacityLeft <= 0) {
        setSingleFieldError("timeSlotId", "Khung giờ đã chọn đã hết chỗ");
      } else {
        setSingleFieldError("timeSlotId", null);
      }
      return;
    }

    if (fieldKey === "attendeeTypeId" && displayAttendeeTypes.length > 0) {
      setSingleFieldError(
        "attendeeTypeId",
        !attendeeTypeId ? "Vui lòng chọn loại người tham dự" : null
      );
      return;
    }

    if (fieldKey === "plannedGuestCount" && eventData.companionsEnabled) {
      if (isPartyOverCapacity) {
        setSingleFieldError(
          "plannedGuestCount",
          `Không đủ chỗ: chỉ còn ${effectiveSeatsLeft} chỗ, bạn đang chọn tổng ${partySize} người (bao gồm người đi cùng).`
        );
      } else {
        setSingleFieldError("plannedGuestCount", null);
      }
      return;
    }

    if (fieldKey.startsWith("customFields.")) {
      const cfKey = fieldKey.slice("customFields.".length);
      const cf = customFieldsConfig.find((item) => item.key === cfKey);
      if (cf) {
        const val = (customFieldValues[cf.key] || "").trim();
        if (cf.required && !val) {
          setSingleFieldError(fieldKey, `Vui lòng nhập ${cf.label || cf.key}`);
        } else if (cf.type === "number" && val !== "" && isNaN(Number(val))) {
          setSingleFieldError(fieldKey, `${cf.label || cf.key} phải là số hợp lệ`);
        } else {
          setSingleFieldError(fieldKey, null);
        }
      }
    }
  };

  // Validate phone format AND call API #2 validateOnly duplicate check on blur (§6.2, §6.5)
  const handlePhoneBlur = async () => {
    const phoneCheck = normalizePhoneCandidate(phone);
    if (!phoneCheck.valid) {
      setPhoneDuplicateInfo(null);
      setSingleFieldError(
        "phone",
        "Số điện thoại chưa đúng định dạng 10 số (ví dụ: 0901234567)"
      );
      return;
    }

    setSingleFieldError("phone", null);

    if (lastCheckedPhoneRef.current === phoneCheck.normalized) {
      return;
    }

    const requestedNormalized = phoneCheck.normalized;
    lastCheckedPhoneRef.current = requestedNormalized;
    setCheckingPhoneDuplicate(true);

    try {
      const res = await fetch(`/api/public/events/${event.slug}/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ validateOnly: true, phone: requestedNormalized }),
      });
      const data = await res.json().catch(() => ({}));

      // Ignore stale response if user kept typing
      if (normalizePhoneCandidate(phone).normalized !== requestedNormalized) {
        return;
      }

      if (res.status === 409 && data.error?.code === "DUPLICATE_PHONE") {
        setPhoneDuplicateInfo({
          blocked: true,
          mode: "BLOCK",
          message: data.error?.message || "Số điện thoại này đã đăng ký cho sự kiện",
          maskedFullName: data.existing?.maskedFullName || undefined,
          existingTicketUrl:
            data.existingTicketUrl || data.existing?.existingTicketUrl || null,
        });
      } else if (res.status === 429 && data.error?.code === "PHONE_REGISTRATION_LIMIT") {
        setPhoneDuplicateInfo({
          blocked: true,
          mode: "LIMIT",
          message:
            data.error?.message ||
            "Số điện thoại này đã đạt tối đa 3 lần đăng ký cho sự kiện này.",
        });
      } else if (res.status === 422 && data.error?.fields?.phone) {
        setPhoneDuplicateInfo(null);
        setSingleFieldError("phone", data.error.fields.phone);
      } else if (res.ok && data.duplicatePhone) {
        setPhoneDuplicateInfo({
          blocked: false,
          mode: "ALLOW_INFO",
          message:
            data.message || "SĐT này đã đăng ký trước đó — bạn vẫn có thể đăng ký thêm",
        });
      } else {
        setPhoneDuplicateInfo(null);
      }
    } catch {
      // Non-blocking fallback if network momentarily drops; server submit re-checks atomically
      lastCheckedPhoneRef.current = "";
    } finally {
      setCheckingPhoneDuplicate(false);
    }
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

    const phoneCheck = normalizePhoneCandidate(phone);
    if (!phoneCheck.valid) {
      clientErrors.phone = "Số điện thoại chưa đúng định dạng 10 số (ví dụ: 0901234567)";
    }

    if (!isValidEmailFormat(email)) {
      clientErrors.email = "Email chưa đúng định dạng";
    }

    if (!agencyId) {
      clientErrors.agencyId = "Vui lòng chọn Sàn / Đại lý";
    }

    if (displayAttendeeTypes.length > 0 && !attendeeTypeId) {
      clientErrors.attendeeTypeId = "Vui lòng chọn loại người tham dự";
    }

    if (eventData.slotsEnabled && timeSlots.length > 0) {
      if (!timeSlotId) {
        clientErrors.timeSlotId = "Vui lòng chọn khung giờ tham dự";
      } else if (selectedSlot && selectedSlot.capacityLeft !== null && selectedSlot.capacityLeft <= 0) {
        clientErrors.timeSlotId = "Khung giờ đã chọn đã hết chỗ";
      }
    }

    if (isPartyOverCapacity) {
      clientErrors.plannedGuestCount = `Không đủ chỗ: chỉ còn ${effectiveSeatsLeft} chỗ, bạn đang chọn tổng ${partySize} người (bao gồm người đi cùng).`;
    }

    if (showAvatarField && requireAvatar && !avatarFile) {
      clientErrors.avatar = "Vui lòng tải lên ảnh đại diện của bạn";
    }

    for (const cf of customFieldsConfig) {
      const cfVal = (customFieldValues[cf.key] || "").trim();
      if (cf.required && !cfVal) {
        clientErrors[`customFields.${cf.key}`] = `Vui lòng nhập ${cf.label || cf.key}`;
      } else if (cf.type === "number" && cfVal !== "" && isNaN(Number(cfVal))) {
        clientErrors[`customFields.${cf.key}`] = `${cf.label || cf.key} phải là số hợp lệ`;
      }
    }

    if (primaryConsentRequired && !consents["PRIVACY_POLICY"]) {
      clientErrors.consents = "Vui lòng đọc và đồng ý với Chính sách quyền riêng tư";
    }

    if (Object.keys(clientErrors).length > 0) {
      setErrors(clientErrors);
      const keys = Object.keys(clientErrors);
      const hasOptionalSectionError = keys.some(
        (k) => k === "plannedGuestCount" || k.startsWith("customFields.")
      );
      if (hasOptionalSectionError) {
        setShowMoreInfo(true);
      }
      setTimeout(() => scrollToErrorField(keys), 50);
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

      const consentList = [
        {
          purposeKey: "PRIVACY_POLICY" as const,
          granted: Boolean(consents["PRIVACY_POLICY"]),
        },
      ];
      formData.append("consents", JSON.stringify(consentList));

      if (honeypot) formData.append("honeypot", honeypot);
      formData.append("formStartedAt", String(formStartedAt));

      const response = await fetch(`/api/public/events/${event.slug}/register`, {
        method: "POST",
        body: formData,
      });

      const data = await response.json();

      if (response.status === 201) {
        const masked = maskEmailAddress(email);
        setInvitationImgStatus("loading");
        setInvitationImgRetryKey(0);
        setEmailSendFailed(false);
        setEmailSentStatus(`Đã gửi thiệp tới email ${masked}`);
        setResultState({
          type: "REGISTERED",
          ticketCode: data.ticketCode,
          ticketUrl: data.ticketUrl || `/t/${data.ticketCode}`,
          invitationImageUrl:
            data.invitationImageUrl || `/api/public/tickets/${data.ticketCode}/image`,
          maskedEmail: masked,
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
          setGlobalError(
            data.error?.message || "Thông tin đăng ký chưa hợp lệ, vui lòng kiểm tra trường được đánh dấu."
          );
          if (data.error.fields.avatar) {
            setAvatarFile(null);
            setAvatarPreview(null);
            if (avatarInputRef.current) avatarInputRef.current.value = "";
          }
          const keys = Object.keys(data.error.fields);
          const hasOptErr = keys.some(
            (k) => k === "plannedGuestCount" || k.startsWith("customFields.")
          );
          if (hasOptErr) setShowMoreInfo(true);
          setTimeout(() => scrollToErrorField(keys), 50);
        } else if (data.error?.code === "INVALID_AVATAR") {
          setAvatarFile(null);
          setAvatarPreview(null);
          if (avatarInputRef.current) avatarInputRef.current.value = "";
          const msg =
            data.error?.message ||
            "Ảnh đại diện chưa hợp lệ. Vui lòng chọn ảnh JPG, PNG hoặc WebP.";
          setErrors({ avatar: msg });
          setGlobalError(msg);
          setTimeout(() => scrollToErrorField(["avatar"]), 50);
        } else {
          setGlobalError(
            data.error?.message ||
              "Chưa thể hoàn tất đăng ký, vui lòng kiểm tra lại thông tin."
          );
          setTimeout(() => scrollToErrorField([]), 50);
        }
      }
    } catch {
      setGlobalError("Không thể kết nối mạng, vui lòng kiểm tra đường truyền và thử lại.");
      setTimeout(() => scrollToErrorField([]), 50);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Send Email Handler (server-side only, never mailto:)
  const handleSendEmail = async (ticketCode: string) => {
    setIsSendingEmail(true);
    setEmailSendFailed(false);
    try {
      const res = await fetch(`/api/public/tickets/${ticketCode}/send-email`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "INVITATION" }),
      });
      const data = await res.json();
      if (res.ok) {
        setEmailSendFailed(false);
        setEmailSentStatus(
          `Đã gửi thiệp tới email ${resultState?.type === "REGISTERED" ? resultState.maskedEmail : maskEmailAddress(email)}`
        );
      } else {
        setEmailSendFailed(true);
        setEmailSentStatus(
          data.error?.message || "Chưa gửi được email, vui lòng thử lại sau ít phút."
        );
      }
    } catch {
      setEmailSendFailed(true);
      setEmailSentStatus("Không thể kết nối máy chủ để gửi email.");
    } finally {
      setIsSendingEmail(false);
    }
  };

  const customSubmitLabel =
    typeof eventData.formConfig?.submitLabel === "string"
      ? eventData.formConfig.submitLabel.trim()
      : "";
  const submitButtonLabel = customSubmitLabel || "Đăng ký & Nhận thiệp mời";
  const showRemainingCapacity =
    eventData.formConfig?.showRemainingCapacity !== false && event.capacityLeft !== null;

  // Compute exact lock status & clear Vietnamese explanation right under submit button (§6.2)
  const getSubmitLockReason = (): string | null => {
    if (isSubmitting) return null;
    if (phoneDuplicateInfo?.blocked) {
      return `Không thể gửi: ${phoneDuplicateInfo.message}`;
    }
    if (isPartyOverCapacity) {
      return `Còn thiếu: Chỉ còn ${effectiveSeatsLeft} chỗ, vui lòng giảm số người đi cùng`;
    }

    const orderedErrorKeys = [
      "fullName",
      "phone",
      "email",
      "agencyId",
      "timeSlotId",
      "attendeeTypeId",
      "plannedGuestCount",
      "avatar",
      ...customFieldsConfig.map((cf) => `customFields.${cf.key}`),
      "consents",
    ];
    for (const k of orderedErrorKeys) {
      if (errors[k]) {
        return `Còn thiếu: ${errors[k]}`;
      }
    }

    if (!fullName.trim() || fullName.trim().length < 2) {
      return "Còn thiếu: Họ và tên (tối thiểu 2 ký tự)";
    }
    const phoneCheck = normalizePhoneCandidate(phone);
    if (!phone.trim() || !phoneCheck.valid) {
      return "Còn thiếu: Số điện thoại chưa đúng định dạng";
    }
    if (checkingPhoneDuplicate) {
      return "Đang kiểm tra số điện thoại…";
    }
    if (!email.trim() || !isValidEmailFormat(email)) {
      return "Còn thiếu: Email chưa đúng định dạng";
    }
    if (!agencyId) {
      return "Còn thiếu: Vui lòng chọn Sàn";
    }
    if (eventData.slotsEnabled && timeSlots.length > 0) {
      if (!timeSlotId) {
        return "Còn thiếu: Khung giờ tham dự";
      }
      if (selectedSlot && selectedSlot.capacityLeft !== null && selectedSlot.capacityLeft <= 0) {
        return "Còn thiếu: Khung giờ đã chọn đã hết chỗ";
      }
    }
    if (displayAttendeeTypes.length > 0 && !attendeeTypeId) {
      return "Còn thiếu: Loại người tham dự";
    }
    if (showAvatarField && requireAvatar && !avatarFile) {
      return "Còn thiếu: Ảnh đại diện của bạn";
    }
    for (const cf of customFieldsConfig) {
      if (cf.required && !(customFieldValues[cf.key] || "").trim()) {
        return `Còn thiếu: ${cf.label || cf.key}`;
      }
    }
    if (primaryConsentRequired && !Boolean(consents["PRIVACY_POLICY"])) {
      return "Tick vào ô đồng ý để gửi đăng ký";
    }
    return null;
  };

  const submitLockReason = getSubmitLockReason();
  const isSubmitDisabled =
    isSubmitting ||
    isPartyOverCapacity ||
    checkingPhoneDuplicate ||
    Boolean(phoneDuplicateInfo?.blocked) ||
    Object.keys(errors).length > 0 ||
    (primaryConsentRequired && !Boolean(consents["PRIVACY_POLICY"])) ||
    Boolean(submitLockReason);

  const hasOptionalDetails = eventData.companionsEnabled || customFieldsConfig.length > 0;
  const moreInfoLabel =
    eventData.companionsEnabled && customFieldsConfig.length > 0
      ? "Thêm thông tin (số người đi cùng, thông tin bổ sung)"
      : eventData.companionsEnabled
      ? "Thêm thông tin (số người đi cùng)"
      : "Thêm thông tin (thông tin bổ sung)";

  const inputBorderClass = (hasError: boolean) =>
    hasError
      ? "border-rose-500 ring-1 ring-rose-200 focus:border-rose-500 focus:ring-rose-200"
      : "border-slate-300 focus:border-slate-800 focus:ring-slate-100";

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
        <div
          data-testid={isFullCapacity ? "event-full-notice" : "event-closed-notice"}
          className="text-center py-10 px-5 bg-amber-50 border border-amber-200 rounded-2xl text-amber-950 space-y-3"
        >
          <div className="w-12 h-12 mx-auto rounded-full bg-amber-100 flex items-center justify-center text-amber-700 font-bold text-xl">
            !
          </div>
          <h3 className="text-xl font-bold">
            {isFullCapacity ? "Sự kiện đã đủ chỗ" : "Đăng ký đã đóng"}
          </h3>
          <p className="text-sm text-amber-800 leading-relaxed max-w-md mx-auto">
            {isFullCapacity
              ? "Sự kiện đã nhận đủ số lượng khách tham dự theo giới hạn hiện tại. Cảm ơn bạn đã quan tâm."
              : "Sự kiện hiện đã kết thúc thời gian nhận đăng ký trực tuyến."}
          </p>
          {isFullCapacity && (
            <div className="pt-2">
              <a
                href="/checkout"
                data-testid="event-full-upgrade-cta"
                className="inline-flex items-center justify-center px-4 py-2 rounded-xl text-xs font-semibold text-white transition-colors"
                style={{ backgroundColor: "#0A2969" }}
              >
                Nâng cấp để nhận thêm khách →
              </a>
            </div>
          )}
        </div>
      )}

      {/* Post-Registration Screen (§8.1 — U1.4): Strictly 3 items fitting 1 mobile screen */}
      {resultState?.type === "REGISTERED" && (
        <div
          data-testid="registration-success-screen"
          className="text-center space-y-4 py-2"
        >
          {/* (1) Thiệp xem trước */}
          <div className="rounded-2xl overflow-hidden border border-slate-200 shadow-md bg-slate-50 relative min-h-[240px] flex items-center justify-center">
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
                className={`w-full h-auto object-contain max-h-[380px] mx-auto transition-opacity duration-200 ${
                  invitationImgStatus === "loaded"
                    ? "opacity-100"
                    : "opacity-0 absolute inset-0"
                }`}
              />
            )}
          </div>

          {/* (2) 2 nút chính: Tải thiệp về & Gửi qua Email (cao >= 48px) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <a
              href={
                isEmbed
                  ? resultState.ticketUrl
                  : `${resultState.invitationImageUrl}?download=true`
              }
              target={isEmbed ? "_blank" : "_self"}
              download={isEmbed ? undefined : `Thiep-moi-${resultState.ticketCode}.png`}
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center min-h-[48px] h-12 px-6 rounded-xl text-white font-bold text-sm shadow-md transition-opacity hover:opacity-95"
              style={{ backgroundColor: primaryColor }}
            >
              Tải thiệp về
            </a>
            <button
              type="button"
              disabled={isSendingEmail}
              onClick={() => handleSendEmail(resultState.ticketCode)}
              className="inline-flex items-center justify-center min-h-[48px] h-12 px-6 rounded-xl border border-slate-300 bg-white text-slate-800 font-semibold text-sm hover:bg-slate-50 transition-colors disabled:opacity-50 cursor-pointer"
            >
              {isSendingEmail ? "Đang gửi…" : "Gửi qua Email"}
            </button>
          </div>

          {/* (3) Dòng trạng thái gửi email + link thiệp /t/[ticketCode] */}
          <div className="text-xs text-slate-600 space-y-1.5 pt-1">
            {emailSentStatus && (
              <p
                aria-live="polite"
                className={`font-medium ${
                  emailSendFailed ? "text-rose-700" : "text-emerald-700"
                }`}
              >
                {emailSentStatus}
                {emailSendFailed && (
                  <button
                    type="button"
                    disabled={isSendingEmail}
                    onClick={() => handleSendEmail(resultState.ticketCode)}
                    className="ml-2 underline font-bold text-rose-800 cursor-pointer disabled:opacity-50"
                  >
                    Gửi lại
                  </button>
                )}
              </p>
            )}
            <p>
              Link thiệp của bạn:{" "}
              <a
                href={resultState.ticketUrl}
                target={isEmbed ? "_blank" : "_self"}
                rel="noopener noreferrer"
                className="font-mono font-bold underline break-all"
                style={{ color: primaryColor }}
              >
                {resultState.ticketUrl}
              </a>
            </p>
          </div>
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
              ref={globalErrorRef}
              id="global-form-error"
              role="alert"
              aria-live="polite"
              className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm font-medium flex items-start gap-2"
            >
              <span
                aria-hidden="true"
                className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-rose-200 text-xs font-bold text-rose-800"
              >
                !
              </span>
              <span>{globalError}</span>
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
              onBlur={() => validateFieldOnBlur("fullName")}
              placeholder="Nguyễn Văn A…"
              className={`w-full h-12 px-4 rounded-xl border text-slate-900 placeholder-slate-400 bg-white transition-colors focus:outline-none focus:ring-2 ${inputBorderClass(
                Boolean(errors.fullName)
              )}`}
            />
            {errors.fullName && <FieldErrorBanner message={errors.fullName} />}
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
              aria-invalid={Boolean(errors.phone || phoneDuplicateInfo?.blocked)}
              value={phone}
              onChange={(e) => {
                setPhone(e.target.value);
                clearFieldError("phone");
                lastCheckedPhoneRef.current = "";
                if (phoneDuplicateInfo) {
                  setPhoneDuplicateInfo(null);
                }
              }}
              onBlur={handlePhoneBlur}
              placeholder="0901234567…"
              className={`w-full h-12 px-4 rounded-xl border text-slate-900 placeholder-slate-400 bg-white transition-colors focus:outline-none focus:ring-2 ${inputBorderClass(
                Boolean(errors.phone || phoneDuplicateInfo?.blocked)
              )}`}
            />
            {errors.phone && <FieldErrorBanner message={errors.phone} />}

            {checkingPhoneDuplicate && (
              <p className="mt-1.5 text-xs text-slate-500">Đang kiểm tra số điện thoại…</p>
            )}

            {!errors.phone && phoneDuplicateInfo && phoneDuplicateInfo.blocked && (
              <div
                data-testid="phone-duplicate-warning"
                role="alert"
                className="mt-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-900 space-y-1"
              >
                <div className="font-bold flex items-center gap-1.5">
                  <span
                    aria-hidden="true"
                    className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-rose-200 text-[10px] font-bold text-rose-800"
                  >
                    !
                  </span>
                  <span>{phoneDuplicateInfo.message}</span>
                </div>
                {phoneDuplicateInfo.maskedFullName && (
                  <p className="text-rose-800">
                    Khách đã đăng ký:{" "}
                    <strong className="text-rose-950">{phoneDuplicateInfo.maskedFullName}</strong>
                  </p>
                )}
                {phoneDuplicateInfo.existingTicketUrl && (
                  <p>
                    <a
                      href={phoneDuplicateInfo.existingTicketUrl}
                      target={isEmbed ? "_blank" : "_self"}
                      rel="noopener noreferrer"
                      className="font-bold underline hover:opacity-80"
                      style={{ color: primaryColor }}
                    >
                      Xem thiệp của tôi →
                    </a>
                  </p>
                )}
              </div>
            )}

            {!errors.phone && phoneDuplicateInfo && !phoneDuplicateInfo.blocked && (
              <div
                data-testid="phone-duplicate-allow-note"
                className="mt-1.5 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-900"
              >
                {phoneDuplicateInfo.message}
              </div>
            )}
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
              onBlur={() => validateFieldOnBlur("email")}
              placeholder="ten@example.com…"
              className={`w-full h-12 px-4 rounded-xl border text-slate-900 placeholder-slate-400 bg-white transition-colors focus:outline-none focus:ring-2 ${inputBorderClass(
                Boolean(errors.email)
              )}`}
            />
            {errors.email && <FieldErrorBanner message={errors.email} />}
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
              aria-invalid={Boolean(errors.agencyId)}
              onChange={(e) => {
                setAgencyId(e.target.value);
                clearFieldError("agencyId");
              }}
              onBlur={() => validateFieldOnBlur("agencyId")}
              className={`w-full h-12 px-4 rounded-xl border text-slate-900 bg-white transition-colors focus:outline-none focus:ring-2 ${inputBorderClass(
                Boolean(errors.agencyId)
              )}`}
            >
              <option value="">— Chọn sàn —</option>
              {agencies.map((agency) => (
                <option key={agency.id} value={agency.id}>
                  {agency.name}
                </option>
              ))}
            </select>
            {errors.agencyId && <FieldErrorBanner message={errors.agencyId} />}
          </div>

          {/* 5. Loại người tham dự * (không mặc định sẵn) */}
          {displayAttendeeTypes.length > 0 && (
            <div id="reg-attendeeType">
              <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                Loại người tham dự <span className="text-rose-500">*</span>
              </label>
              <div
                role="radiogroup"
                aria-label="Loại người tham dự"
                onBlur={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                    validateFieldOnBlur("attendeeTypeId");
                  }
                }}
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
                        clearFieldError("attendeeTypeId");
                      }}
                      className={`flex items-center min-h-[48px] px-3.5 py-2.5 rounded-xl border text-xs font-semibold transition-all cursor-pointer ${
                        isSelected
                          ? "border-slate-900 bg-slate-100 text-slate-900 shadow-sm"
                          : errors.attendeeTypeId
                          ? "border-rose-400 bg-white text-slate-700 hover:border-rose-500"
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
              {errors.attendeeTypeId && <FieldErrorBanner message={errors.attendeeTypeId} />}
            </div>
          )}

          {/* 6. Khung giờ (chỉ hiện khi sự kiện bật khung giờ) * */}
          {eventData.slotsEnabled && timeSlots.length > 0 && (
            <div>
              <label htmlFor="reg-timeSlotId" className="block text-sm font-semibold text-slate-800 mb-1">
                Khung giờ tham dự <span className="text-rose-500">*</span>
              </label>
              <select
                id="reg-timeSlotId"
                name="timeSlotId"
                value={timeSlotId}
                aria-invalid={Boolean(errors.timeSlotId)}
                onChange={(e) => {
                  setTimeSlotId(e.target.value);
                  clearFieldError("timeSlotId");
                }}
                onBlur={() => validateFieldOnBlur("timeSlotId")}
                className={`w-full h-12 px-4 rounded-xl border text-slate-900 bg-white transition-colors focus:outline-none focus:ring-2 ${inputBorderClass(
                  Boolean(errors.timeSlotId)
                )}`}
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
              {errors.timeSlotId && <FieldErrorBanner message={errors.timeSlotId} />}
            </div>
          )}

          {/* 7. Ảnh đại diện của bạn — luôn hiện sẵn trên form (§6.3, U1.2) */}
          {showAvatarField && (
          <div id="reg-avatar-dropzone" data-testid="avatar-upload-section" className="space-y-2">
            <label className="block text-sm font-semibold text-slate-800">
              Ảnh đại diện của bạn{" "}
              {requireAvatar ? (
                <span className="text-rose-500">*</span>
              ) : (
                <span className="text-xs font-normal text-slate-500">(không bắt buộc)</span>
              )}
            </label>

            <input
              ref={avatarInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              aria-label="Tải ảnh đại diện lên"
              className="hidden"
              onChange={handleAvatarChange}
            />

            {avatarPreview ? (
              <div className="w-full rounded-2xl border border-slate-200 bg-slate-50 p-4 flex flex-col sm:flex-row items-center gap-4">
                <div className="w-32 h-32 min-w-[128px] min-h-[128px] rounded-full bg-white border-2 border-slate-200 overflow-hidden flex items-center justify-center shrink-0 shadow-xs">
                  <img
                    src={avatarPreview}
                    alt="Xem trước ảnh đại diện"
                    width={128}
                    height={128}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="flex flex-col items-center sm:items-start gap-2.5 text-center sm:text-left">
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Ảnh của bạn sẽ hiện trên màn hình chào đón khi check-in — giúp lễ tân nhận ra bạn nhanh hơn.
                  </p>
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => avatarInputRef.current?.click()}
                      className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-100 cursor-pointer"
                    >
                      Đổi ảnh
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAvatarFile(null);
                        setAvatarPreview(null);
                        if (avatarInputRef.current) avatarInputRef.current.value = "";
                        clearFieldError("avatar");
                      }}
                      className="px-4 py-2 rounded-xl border border-rose-200 bg-rose-50 text-xs font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer"
                    >
                      Xoá ảnh
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div
                role="button"
                tabIndex={0}
                onClick={() => avatarInputRef.current?.click()}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    avatarInputRef.current?.click();
                  }
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setIsDraggingAvatar(true);
                }}
                onDragLeave={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setIsDraggingAvatar(false);
                }}
                onDrop={handleAvatarDrop}
                className={`w-full min-h-[168px] rounded-2xl border-2 border-dashed p-5 flex flex-col items-center justify-center text-center gap-2 cursor-pointer transition-colors ${
                  errors.avatar
                    ? "border-rose-400 bg-rose-50/40"
                    : isDraggingAvatar
                    ? "border-blue-700 bg-blue-50/60"
                    : "border-slate-300 bg-slate-50/70 hover:border-slate-400 hover:bg-slate-50"
                }`}
              >
                <div
                  aria-hidden="true"
                  className="w-12 h-12 rounded-full bg-white border border-slate-200 shadow-xs flex items-center justify-center text-slate-700"
                >
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="w-6 h-6"
                  >
                    <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
                    <circle cx="12" cy="13" r="3" />
                  </svg>
                </div>
                <div className="text-sm font-semibold text-slate-800">
                  Tải ảnh đại diện lên — kéo thả ảnh vào đây hoặc bấm để chọn
                </div>
                <div className="text-xs text-slate-500">
                  Ảnh vuông, rõ mặt. JPG/PNG, tối đa 5MB.
                </div>
                <p className="text-[11px] text-slate-600 max-w-md leading-relaxed">
                  Ảnh của bạn sẽ hiện trên màn hình chào đón khi check-in — giúp lễ tân nhận ra bạn nhanh hơn.
                </p>
              </div>
            )}

            {errors.avatar && <FieldErrorBanner message={errors.avatar} />}
          </div>
          )}

          {/* 8. Mục thu gọn "Thêm thông tin" — CHỈ hiện khi bật người đi cùng hoặc có trường tuỳ biến (§6.1, U1.2) */}
          {hasOptionalDetails && (
            <details
              open={showMoreInfo}
              onToggle={(e) => setShowMoreInfo((e.currentTarget as HTMLDetailsElement).open)}
              className="group rounded-xl border border-slate-200 bg-slate-50/70 overflow-hidden"
            >
              <summary className="flex items-center justify-between px-4 py-3 cursor-pointer select-none text-sm font-semibold text-slate-700 hover:text-slate-900 list-none">
                <span>{moreInfoLabel}</span>
                <span
                  aria-hidden="true"
                  className="text-xs text-slate-500 transition-transform duration-200 group-open:rotate-180"
                >
                  ▼
                </span>
              </summary>

              <div className="px-4 pb-4 pt-2 border-t border-slate-200/80 space-y-4 bg-white">
                {eventData.companionsEnabled && (
                  <div id="reg-plannedGuestCount">
                    <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                      Số người đi cùng dự kiến (0–10)
                    </label>
                    <div className="flex items-center space-x-3">
                      <button
                        type="button"
                        aria-label="Giảm số người đi cùng dự kiến"
                        onClick={() => {
                          setPlannedGuestCount((prev) => Math.max(0, prev - 1));
                          clearFieldError("plannedGuestCount");
                        }}
                        className="w-10 h-10 rounded-xl border border-slate-300 bg-white text-slate-700 font-bold hover:bg-slate-50 flex items-center justify-center cursor-pointer"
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
                        onClick={() => {
                          setPlannedGuestCount((prev) =>
                            Math.min(maxAllowedCompanions, prev + 1)
                          );
                          clearFieldError("plannedGuestCount");
                        }}
                        className="w-10 h-10 rounded-xl border border-slate-300 bg-white text-slate-700 font-bold hover:bg-slate-50 flex items-center justify-center disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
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
                      <FieldErrorBanner
                        message={
                          errors.plannedGuestCount ||
                          `Không đủ chỗ: chỉ còn ${effectiveSeatsLeft} chỗ, bạn đang chọn tổng ${partySize} người (gồm người đi cùng). Vui lòng giảm số người đi cùng.`
                        }
                      />
                    )}
                  </div>
                )}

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
                              aria-invalid={Boolean(fieldError)}
                              value={fieldVal}
                              onChange={(e) => {
                                setCustomFieldValues((prev) => ({
                                  ...prev,
                                  [cf.key]: e.target.value,
                                }));
                                clearFieldError(`customFields.${cf.key}`);
                              }}
                              onBlur={() => validateFieldOnBlur(`customFields.${cf.key}`)}
                              className={`w-full h-12 px-3.5 rounded-xl border text-slate-900 bg-white transition-colors focus:outline-none focus:ring-2 ${inputBorderClass(
                                Boolean(fieldError)
                              )}`}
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
                              aria-invalid={Boolean(fieldError)}
                              value={fieldVal}
                              onChange={(e) => {
                                setCustomFieldValues((prev) => ({
                                  ...prev,
                                  [cf.key]: e.target.value,
                                }));
                                clearFieldError(`customFields.${cf.key}`);
                              }}
                              onBlur={() => validateFieldOnBlur(`customFields.${cf.key}`)}
                              placeholder={`Nhập ${cf.label || cf.key}…`}
                              className={`w-full h-12 px-3.5 rounded-xl border text-slate-900 placeholder-slate-400 bg-white transition-colors focus:outline-none focus:ring-2 ${inputBorderClass(
                                Boolean(fieldError)
                              )}`}
                            />
                          )}
                          {fieldError && <FieldErrorBanner message={fieldError} />}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </details>
          )}

          {/* 1 Ô đồng ý duy nhất §25.9 (KHÔNG tích sẵn) */}
          <div
            id="reg-consents"
            className="pt-2 border-t border-slate-200 space-y-2"
            data-testid="public-consent-group"
          >
            <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer select-none leading-relaxed">
              <input
                type="checkbox"
                data-testid="consent-checkbox-PRIVACY_POLICY"
                checked={Boolean(consents["PRIVACY_POLICY"])}
                onChange={() => handleConsentToggle("PRIVACY_POLICY")}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-slate-900 focus:ring-slate-900 cursor-pointer flex-shrink-0"
              />
              <span>
                {rawCheckboxLabel.includes("Chính sách quyền riêng tư") ? (
                  <>
                    {rawCheckboxLabel.split("Chính sách quyền riêng tư")[0]}
                    <a
                      href="/privacy"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold underline hover:opacity-80"
                      style={{ color: primaryColor }}
                    >
                      Chính sách quyền riêng tư
                    </a>
                    {rawCheckboxLabel.split("Chính sách quyền riêng tư").slice(1).join("Chính sách quyền riêng tư")}
                  </>
                ) : (
                  <>
                    {rawCheckboxLabel}{" "}
                    <a
                      href="/privacy"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold underline hover:opacity-80"
                      style={{ color: primaryColor }}
                    >
                      (Chính sách quyền riêng tư)
                    </a>
                  </>
                )}
                <span className="text-rose-500 font-bold"> *</span>
              </span>
            </label>

            {errors.consents && <FieldErrorBanner message={errors.consents} />}
          </div>

          {/* 1 Nút chính duy nhất + lý do rõ khi bị khoá */}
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
              disabled={isSubmitDisabled}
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
            {submitLockReason && (
              <p
                data-testid="submit-lock-reason"
                className="mt-1.5 text-center text-xs font-medium text-slate-600"
              >
                {submitLockReason}
              </p>
            )}
          </div>

          {/* Chân form: link Chính sách quyền riêng tư (§25.9, GÓI U5) */}
          <div
            data-testid="form-privacy-footer"
            className="pt-2 border-t border-slate-100 text-center text-[11px] text-slate-500"
          >
            <a
              href="/privacy"
              target="_blank"
              rel="noopener noreferrer"
              className="underline hover:text-slate-700 font-medium"
            >
              Chính sách quyền riêng tư
            </a>
          </div>
        </form>
      )}
    </div>
  );
}
