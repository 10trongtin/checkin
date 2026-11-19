"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import QRCode from "qrcode";
import {
  WizardStep2Setup,
  WizardAgency,
  WizardAttendeeType,
  WizardTimeSlot,
  WizardFormConfig,
} from "./wizard-step2-setup";
import { WizardStep3Templates } from "./wizard-step3-templates";
import {
  WizardExampleBar,
  WizardExampleBanner,
  ExampleFieldBadge,
  FieldHelpButton,
} from "./wizard-example-bar";
import {
  toVietnamDatetimeLocalInput,
  fromVietnamDatetimeLocalInput,
  formatVietnamCompactDateTime,
} from "@/lib/format/datetime";
import {
  CustomInvitationLayout,
  InvitationTemplateMode,
  DEFAULT_CUSTOM_INVITATION_LAYOUT,
  getSystemTemplateByKey,
  normalizeCustomInvitationLayout,
} from "@/lib/templates";
import { DEFAULT_CONSENT_TEXT_VERSION } from "@/lib/presets";

interface AgendaItem {
  time: string;
  title: string;
  description?: string;
}

const STEP_META = [
  { num: 1, title: "Thông tin" },
  { num: 2, title: "Trường & Khách" },
  { num: 3, title: "Thiệp & Nhắc" },
  { num: 4, title: "Màn hình & Lễ tân" },
  { num: 5, title: "Kiểm tra & Mở" },
] as const;

export function stripBracketPrefixes(raw: string): string {
  return raw.replace(/(?:\s*\[[^\]]+\]\s*)+/g, " ").replace(/\s+/g, " ").trim();
}

function isValidWizardImageUrl(raw: string): boolean {
  const t = raw.trim();
  if (!t) return true;
  if (/^https?:\/\//i.test(t)) return true;
  if (t.startsWith("/") && !t.startsWith("//") && !t.includes("..")) return true;
  if (/^data:image\/(png|jpeg|jpg|webp);base64,/i.test(t)) return true;
  return false;
}

function formatNowVietnamHHmm(): string {
  try {
    return new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Ho_Chi_Minh",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(new Date());
  } catch {
    return new Date().toTimeString().slice(0, 5);
  }
}

const WIZARD_BRAND_FONTS = [
  { key: "be-vietnam-pro", label: "Be Vietnam Pro (Mặc định)" },
  { key: "inter", label: "Inter" },
  { key: "montserrat", label: "Montserrat" },
  { key: "playfair-display", label: "Playfair Display" },
];

interface EventWizardProps {
  initialEventId?: string;
  initialStep?: number;
}

export function EventWizard({ initialEventId, initialStep }: EventWizardProps) {
  const router = useRouter();
  const draftStorageKey = `picity_wizard_draft_${initialEventId || "new"}`;
  const resolvedInitialStep =
    initialStep && initialStep >= 1 && initialStep <= 5 ? initialStep : 1;

  const [step, setStep] = useState(resolvedInitialStep);
  const [highestReachedStep, setHighestReachedStep] = useState(resolvedInitialStep);
  const [returnToReview, setReturnToReview] = useState(false);
  const [step2FocusTarget, setStep2FocusTarget] = useState<{
    section?: string;
    fieldKey?: string;
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [stepToast, setStepToast] = useState<string | null>(null);
  const [eventId, setEventId] = useState<string | null>(initialEventId || null);
  const [userRole, setUserRole] = useState<string>("EVENT_MANAGER");
  const [eventStatus, setEventStatus] = useState<"DRAFT" | "OPEN" | "CLOSED" | "ARCHIVED">("DRAFT");

  // Auto-save draft state (§18.15)
  const [draftSaveState, setDraftSaveState] = useState<"idle" | "saving" | "saved">("idle");
  const [lastSavedHHmm, setLastSavedHHmm] = useState<string | null>(null);
  const [pendingDraft, setPendingDraft] = useState<{
    step: number;
    highestReachedStep?: number;
    eventId?: string | null;
    name?: string;
    data: Record<string, any>;
    savedAtHHmm?: string;
  } | null>(null);
  const skipDraftSyncRef = useRef(true);
  const prevStepRef = useRef<number>(resolvedInitialStep);
  const stepToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rotateModalOpenedAtRef = useRef<number>(0);
  const [hydratingEvent, setHydratingEvent] = useState<boolean>(Boolean(initialEventId));
  const [showInlineErrors, setShowInlineErrors] = useState(false);
  const [step1UsingExample, setStep1UsingExample] = useState(false);
  const [step4UsingExample, setStep4UsingExample] = useState(false);
  const [uploadingImageTarget, setUploadingImageTarget] = useState<
    "cover" | "hero" | "logo" | "lcdWelcome" | null
  >(null);
  const [imageUploadError, setImageUploadError] = useState<string | null>(null);

  // Form State (existing persisted events wait for live DB hydration; never seed placeholder values on initial mount)
  const [presetKey, setPresetKey] = useState<"LE_MO_BAN" | "THAM_QUAN_NHA_MAU" | "SU_KIEN_MO">(
    "LE_MO_BAN"
  );
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [location, setLocation] = useState(initialEventId ? "" : "Trung tâm Hội nghị Picity");
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [registrationDeadline, setRegistrationDeadline] = useState("");
  const [capacity, setCapacity] = useState<number | "">("");
  const [ticketPrefix, setTicketPrefix] = useState(initialEventId ? "" : "PCT");
  const [description, setDescription] = useState("");
  const [coverImageUrl, setCoverImageUrl] = useState("");

  // Brand Override State (#10)
  const [brandOverrideEnabled, setBrandOverrideEnabled] = useState(false);
  const [brandLogoUrl, setBrandLogoUrl] = useState("");
  const [brandPrimaryColor, setBrandPrimaryColor] = useState("#0A2969");
  const [brandSecondaryColor, setBrandSecondaryColor] = useState("#00D2D3");
  const [brandFontKey, setBrandFontKey] = useState("be-vietnam-pro");

  // Landing Config State (#11)
  const [landingSubtitle, setLandingSubtitle] = useState("");
  const [landingHeroImageUrl, setLandingHeroImageUrl] = useState("");
  const [landingHideIntro, setLandingHideIntro] = useState(false);
  const [landingAboutHtml, setLandingAboutHtml] = useState("");
  const [landingMapEmbedUrl, setLandingMapEmbedUrl] = useState("");
  const [landingFooterContact, setLandingFooterContact] = useState("");
  const [landingAgenda, setLandingAgenda] = useState<AgendaItem[]>([]);

  // Step 2 State
  const [registrationMode, setRegistrationMode] = useState<"OPEN" | "APPROVAL" | "INVITE_ONLY">(
    "INVITE_ONLY"
  );
  const [slotsEnabled, setSlotsEnabled] = useState(false);
  const [companionsEnabled, setCompanionsEnabled] = useState(false);
  const [allowDuplicatePhone, setAllowDuplicatePhone] = useState(false);
  const [initialAgencies] = useState<string[]>([
    "Sàn Picity Miền Nam",
    "Sàn Picity Miền Bắc",
    "Khách hàng Tự do",
  ]);
  const [dbAgencies, setDbAgencies] = useState<WizardAgency[]>([]);
  const [attendeeTypes, setAttendeeTypes] = useState<WizardAttendeeType[]>([]);
  const [timeSlots, setTimeSlots] = useState<WizardTimeSlot[]>([]);
  const [formConfig, setFormConfig] = useState<WizardFormConfig>({
    requireSaleCode: false,
    saleCodeEnabled: false,
    requireAgency: true,
    requireAvatar: false,
    avatarEnabled: true,
    showRemainingCapacity: true,
    submitLabel: "",
    customFields: [],
  });
  const [consentConfig, setConsentConfig] = useState<{
    textVersion: string;
    checkboxLabel: string;
  }>({
    textVersion: DEFAULT_CONSENT_TEXT_VERSION,
    checkboxLabel: "Tôi đã đọc và đồng ý với Chính sách quyền riêng tư",
  });
  const [confirmImportLater, setConfirmImportLater] = useState(false);
  const [inviteCount, setInviteCount] = useState(0);

  // Step 3 State
  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(null);
  const [selectedTemplateKey, setSelectedTemplateKey] = useState("navy-sang-trong");
  const [templateMode, setTemplateMode] = useState<InvitationTemplateMode>("SYSTEM");
  const [customBackgroundUrl, setCustomBackgroundUrl] = useState<string | null>(null);
  const [customLayout, setCustomLayout] = useState<CustomInvitationLayout>(
    DEFAULT_CUSTOM_INVITATION_LAYOUT
  );
  const [savedInvitationConfig, setSavedInvitationConfig] = useState<Record<string, any>>({});
  const [emailCheckStatus, setEmailCheckStatus] = useState<"NONE" | "TESTED" | "SKIPPED">("NONE");
  const [isTemplateLocked, setIsTemplateLocked] = useState(false);
  const [activeRegistrationCount, setActiveRegistrationCount] = useState(0);
  const [reminder24h, setReminder24h] = useState(true);
  const [reminder3h, setReminder3h] = useState(false);
  const [bulkRemindersEnabled, setBulkRemindersEnabled] = useState(true);
  const [dataPushEnabled, setDataPushEnabled] = useState(true);
  const [poweredBy, setPoweredBy] = useState<{ visible: boolean; text: string } | null>(null);
  const [integrationEnabled, setIntegrationEnabled] = useState(false);
  const [destinationUrl, setDestinationUrl] = useState("");

  // Step 4 State
  const [welcomeDuration, setWelcomeDuration] = useState(10);
  const [standbyMessage, setStandbyMessage] = useState("Chào mừng Quý khách đến với sự kiện");
  const [welcomeImageMode, setWelcomeImageMode] = useState<"EVENT_COVER" | "CUSTOM" | "NONE">(
    "EVENT_COVER"
  );
  const [welcomeImageUrl, setWelcomeImageUrl] = useState("");
  const [showStandbyStats, setShowStandbyStats] = useState(true);
  const [showRecentCheckins, setShowRecentCheckins] = useState(true);
  const [assignedReceptionistsCount, setAssignedReceptionistsCount] = useState(0);
  const [confirmAssignReceptionistLater, setConfirmAssignReceptionistLater] = useState(false);
  const [hasLcdToken, setHasLcdToken] = useState(true);
  const [effectivePrimaryDomain, setEffectivePrimaryDomain] = useState<string>("");
  const [deadlineManuallyEdited, setDeadlineManuallyEdited] = useState(false);
  const [issuedLcdUrl, setIssuedLcdUrl] = useState<string | null>(null);
  const [copiedLcdUrl, setCopiedLcdUrl] = useState(false);
  const [lcdBusy, setLcdBusy] = useState(false);
  const [lcdRotateConfirmOpen, setLcdRotateConfirmOpen] = useState(false);
  const [lcdRevokeConfirmOpen, setLcdRevokeConfirmOpen] = useState(false);

  // Step 5 State (Dry Run & Open)
  const [justPublishedInSession, setJustPublishedInSession] = useState(false);
  const [dryRunRunning, setDryRunRunning] = useState(false);
  const [dryRunResult, setDryRunResult] = useState<{
    ready: boolean;
    message: string;
    checks: { registration: boolean; email: boolean; checkin: boolean; lcd: boolean };
    stepStates?: {
      registration: "RUNNING" | "PASS" | "FAIL" | "NOT_RUN";
      email: "RUNNING" | "PASS" | "FAIL" | "NOT_RUN";
      checkin: "RUNNING" | "PASS" | "FAIL" | "NOT_RUN";
      lcd: "RUNNING" | "PASS" | "FAIL" | "NOT_RUN";
    };
    errorPanel?: {
      happened: string;
      actionNeeded: string;
      action: {
        label: string;
        kind?: "navigate" | "retry" | "link";
        step?: number;
        href?: string;
        focusSection?: string;
        focusFieldKey?: string;
      };
      isSystemOrDryRunError?: boolean;
    };
    fixAction?: {
      label: string;
      kind?: "navigate" | "retry" | "link";
      step?: number;
      href?: string;
      focusSection?: string;
      focusFieldKey?: string;
    };
    metrics?: {
      lcdElapsedMs?: number | null;
      emailLogStatus?: string | null;
      retriedSteps?: string[];
    };
    details?: string;
  } | null>(null);
  const [isPublished, setIsPublished] = useState(false);
  const [publicUrl, setPublicUrl] = useState("");
  const [publicQrDataUrl, setPublicQrDataUrl] = useState<string>("");
  const [copiedPublicUrl, setCopiedPublicUrl] = useState(false);
  const [showSendToSaleBox, setShowSendToSaleBox] = useState(false);
  const [copiedSaleMessage, setCopiedSaleMessage] = useState(false);

  // Load current admin user role for RBAC-gated modal controls (§11)
  useEffect(() => {
    fetch("/api/auth/me")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.user?.role) setUserRole(data.user.role);
      })
      .catch(() => {});
  }, []);

  // Initialize dates in Asia/Ho_Chi_Minh (#11)
  useEffect(() => {
    if (!startsAt && !initialEventId) {
      const tomorrowVn = toVietnamDatetimeLocalInput(
        new Date(Date.now() + 24 * 3600 * 1000)
      ).slice(0, 10);
      if (tomorrowVn) {
        setStartsAt(`${tomorrowVn}T09:00`);
        setEndsAt(`${tomorrowVn}T12:00`);
        setRegistrationDeadline(`${tomorrowVn}T09:00`);
      }
    }
  }, [startsAt, initialEventId]);

  // Preset selection effect (§25.1)
  function applyPreset(key: "LE_MO_BAN" | "THAM_QUAN_NHA_MAU" | "SU_KIEN_MO") {
    setPresetKey(key);
    if (key === "LE_MO_BAN") {
      setRegistrationMode("INVITE_ONLY");
      setSlotsEnabled(false);
      setCompanionsEnabled(false);
      setReminder24h(true);
      setReminder3h(false);
    } else if (key === "THAM_QUAN_NHA_MAU") {
      setRegistrationMode("APPROVAL");
      setSlotsEnabled(true);
      setCompanionsEnabled(true);
      setReminder24h(true);
      setReminder3h(true);
    } else {
      setRegistrationMode("OPEN");
      setSlotsEnabled(false);
      setCompanionsEnabled(false);
      setReminder24h(false);
      setReminder3h(false);
    }
  }

  const hydrateEvent = useCallback(async (targetId: string) => {
    const res = await fetch(`/api/admin/events/${targetId}`);
    const data = await res.json();
    if (!res.ok || !data.event) return;

    const ev = data.event;
    setEventId(ev.id);
    setEventStatus(ev.status || "DRAFT");
    setName(ev.name);
    setSlug(ev.slug);
    setLocation(ev.location);
    const loadedStartsAt = ev.startsAt ? toVietnamDatetimeLocalInput(ev.startsAt) : "";
    if (loadedStartsAt) setStartsAt(loadedStartsAt);
    if (ev.endsAt) setEndsAt(toVietnamDatetimeLocalInput(ev.endsAt));
    if (ev.registrationDeadline) {
      const loadedDeadline = toVietnamDatetimeLocalInput(ev.registrationDeadline);
      setRegistrationDeadline(loadedDeadline);
      setDeadlineManuallyEdited(Boolean(loadedStartsAt && loadedDeadline !== loadedStartsAt));
    } else if (loadedStartsAt) {
      setRegistrationDeadline(loadedStartsAt);
      setDeadlineManuallyEdited(false);
    }
    setCapacity(ev.capacity ?? "");
    setTicketPrefix(ev.ticketPrefix || "PCT");
    setDescription(ev.description || "");
    setCoverImageUrl(ev.coverImageUrl || "");
    setPresetKey(ev.presetKey || "SU_KIEN_MO");
    setRegistrationMode(ev.registrationMode || "OPEN");
    setSlotsEnabled(Boolean(ev.slotsEnabled));
    setCompanionsEnabled(Boolean(ev.companionsEnabled));
    setAllowDuplicatePhone(Boolean(ev.allowDuplicatePhone));

    const bo =
      typeof ev.brandOverride === "object" && ev.brandOverride ? (ev.brandOverride as any) : null;
    if (bo && (bo.logoUrl || bo.primaryColor || bo.secondaryColor || bo.fontKey)) {
      setBrandOverrideEnabled(true);
      setBrandLogoUrl(bo.logoUrl || "");
      setBrandPrimaryColor(bo.primaryColor || data.branding?.primaryColor || "#0A2969");
      setBrandSecondaryColor(bo.secondaryColor || data.branding?.secondaryColor || "#00D2D3");
      setBrandFontKey(bo.fontKey || data.branding?.fontKey || "be-vietnam-pro");
    } else {
      setBrandOverrideEnabled(false);
      setBrandLogoUrl("");
      setBrandPrimaryColor(data.branding?.primaryColor || "#0A2969");
      setBrandSecondaryColor(data.branding?.secondaryColor || "#00D2D3");
      setBrandFontKey(data.branding?.fontKey || "be-vietnam-pro");
    }

    const lc =
      typeof ev.landingConfig === "object" && ev.landingConfig ? (ev.landingConfig as any) : {};
    setLandingSubtitle(lc.heroSubtitle || lc.subtitle || "");
    setLandingHeroImageUrl(lc.heroImageUrl || "");
    setLandingHideIntro(Boolean(lc.hideIntro));
    setLandingAboutHtml(lc.aboutHtml || "");
    setLandingMapEmbedUrl(lc.mapEmbedUrl || "");
    setLandingFooterContact(lc.footerContact || "");
    setLandingAgenda(Array.isArray(lc.agenda) ? lc.agenda : []);

    const fc = typeof ev.formConfig === "object" && ev.formConfig ? (ev.formConfig as any) : {};
    setFormConfig({
      requireSaleCode: Boolean(fc.requireSaleCode),
      saleCodeEnabled:
        fc.saleCodeEnabled !== undefined ? Boolean(fc.saleCodeEnabled) : Boolean(fc.requireSaleCode),
      requireAgency: fc.requireAgency !== undefined ? Boolean(fc.requireAgency) : true,
      requireAvatar: Boolean(fc.requireAvatar),
      avatarEnabled: fc.avatarEnabled !== undefined ? Boolean(fc.avatarEnabled) : true,
      showRemainingCapacity:
        fc.showRemainingCapacity !== undefined ? Boolean(fc.showRemainingCapacity) : true,
      submitLabel: typeof fc.submitLabel === "string" ? fc.submitLabel : "",
      customFields: Array.isArray(fc.customFields) ? fc.customFields : [],
    });

    setDbAgencies(Array.isArray(data.agencies) ? data.agencies : []);
    setAttendeeTypes(Array.isArray(data.attendeeTypes) ? data.attendeeTypes : []);
    setTimeSlots(Array.isArray(data.timeSlots) ? data.timeSlots : []);
    setInviteCount(data.inviteStats?.totalInvited ?? 0);

    const invCfg =
      typeof ev.invitationConfig === "object" && ev.invitationConfig
        ? (ev.invitationConfig as any)
        : {};
    setSavedInvitationConfig(invCfg);
    const persistedEmailStatus = invCfg.emailCheckState?.status;
    setEmailCheckStatus(
      persistedEmailStatus === "TESTED" || persistedEmailStatus === "SKIPPED"
        ? persistedEmailStatus
        : "NONE"
    );
    if (invCfg.templateId) setSelectedTemplateId(invCfg.templateId);
    if (data.invitationTemplateKey) setSelectedTemplateKey(data.invitationTemplateKey);
    setTemplateMode(invCfg.templateMode === "CUSTOM_IMAGE" ? "CUSTOM_IMAGE" : "SYSTEM");
    setCustomBackgroundUrl(invCfg.customBackgroundUrl || null);
    setCustomLayout(normalizeCustomInvitationLayout(invCfg.customLayout));
    setIsTemplateLocked(Boolean(data.isTemplateLocked));
    setActiveRegistrationCount(data.registrationCounts?.active ?? 0);

    const remCfg =
      typeof ev.reminderConfig === "object" && ev.reminderConfig ? (ev.reminderConfig as any) : {};
    if (Array.isArray(remCfg.offsetsHours)) {
      setReminder24h(remCfg.offsetsHours.includes(24));
      setReminder3h(remCfg.offsetsHours.includes(3));
    }

    const rawConsentCfg =
      typeof ev.consentConfig === "object" && ev.consentConfig ? (ev.consentConfig as any) : {};
    setConsentConfig({
      textVersion:
        typeof rawConsentCfg.textVersion === "string" && rawConsentCfg.textVersion.trim()
          ? rawConsentCfg.textVersion.trim()
          : DEFAULT_CONSENT_TEXT_VERSION,
      checkboxLabel:
        typeof rawConsentCfg.checkboxLabel === "string" && rawConsentCfg.checkboxLabel.trim()
          ? rawConsentCfg.checkboxLabel.trim()
          : "Tôi đã đọc và đồng ý với Chính sách quyền riêng tư",
    });

    if (data.integration) {
      setDataPushEnabled(data.integration.dataPushEnabled !== false);
      setIntegrationEnabled(Boolean(data.integration.enabled));
      setDestinationUrl(data.integration.destinationUrl || "");
    } else {
      setDataPushEnabled(true);
    }
    setBulkRemindersEnabled(data.featureFlags?.bulkRemindersEnabled !== false);
    if (data.poweredBy && typeof data.poweredBy.text === "string") {
      setPoweredBy({ visible: Boolean(data.poweredBy.visible), text: data.poweredBy.text });
    } else {
      setPoweredBy(null);
    }

    if (data.effectiveUrls?.landingUrl) {
      setEffectivePrimaryDomain(String(data.effectiveUrls.landingUrl));
    }

    const lcd = typeof ev.lcdConfig === "object" && ev.lcdConfig ? (ev.lcdConfig as any) : {};
    if (lcd.welcomeDurationSeconds) setWelcomeDuration(Number(lcd.welcomeDurationSeconds));
    if (lcd.standbyMessage) {
      setStandbyMessage(String(lcd.standbyMessage));
    } else if (ev.name) {
      const cleanEvName = stripBracketPrefixes(String(ev.name));
      setStandbyMessage(
        cleanEvName ? `Chào mừng Quý khách đến với ${cleanEvName}` : "Chào mừng Quý khách đến với sự kiện"
      );
    }
    if (
      lcd.welcomeImageMode === "CUSTOM" ||
      lcd.welcomeImageMode === "NONE" ||
      lcd.welcomeImageMode === "EVENT_COVER"
    ) {
      setWelcomeImageMode(lcd.welcomeImageMode);
    } else {
      setWelcomeImageMode("EVENT_COVER");
    }
    setWelcomeImageUrl(typeof lcd.welcomeImageUrl === "string" ? lcd.welcomeImageUrl : "");
    setShowStandbyStats(lcd.showStandbyStats !== false);
    setShowRecentCheckins(lcd.showRecentCheckins !== false);
    setHasLcdToken(Boolean(lcd.hasToken));

    const recepCount = Number(data.assignedReceptionistsCount ?? 0);
    setAssignedReceptionistsCount(recepCount);
    if (recepCount > 0) {
      setConfirmAssignReceptionistLater(false);
    } else {
      setConfirmAssignReceptionistLater(Boolean(lcd.confirmAssignReceptionistLater));
    }

    if (ev.status !== "DRAFT") {
      setHighestReachedStep(5);
    }

    if (ev.status === "OPEN") {
      setIsPublished(true);
      const nextUrl =
        data.effectiveUrls?.landingUrl ||
        (data.effectiveUrls?.baseUrl && ev.slug
          ? `${data.effectiveUrls.baseUrl}/e/${ev.slug}`
          : `${window.location.protocol}//${window.location.host}/e/${ev.slug}`);
      setPublicUrl(nextUrl);
    } else {
      setIsPublished(false);
    }
  }, []);

  // Generate QR code for registration link when published (§18.15)
  useEffect(() => {
    if (!publicUrl) {
      setPublicQrDataUrl("");
      return;
    }
    let active = true;
    QRCode.toDataURL(publicUrl, { width: 240, margin: 2 })
      .then((url) => {
        if (active) setPublicQrDataUrl(url);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [publicUrl]);

  // Show 3s step-completion confirmation (§18.15)
  const triggerStepToast = useCallback((text: string) => {
    setStepToast(text);
    if (stepToastTimerRef.current) clearTimeout(stepToastTimerRef.current);
    stepToastTimerRef.current = setTimeout(() => {
      setStepToast(null);
    }, 3000);
  }, []);

  useEffect(() => {
    return () => {
      if (stepToastTimerRef.current) clearTimeout(stepToastTimerRef.current);
    };
  }, []);

  // Prevent sticky Admin header from overlapping Wizard progress bar on step change (§U4.1)
  useEffect(() => {
    if (prevStepRef.current === step) return;
    prevStepRef.current = step;
    if (typeof window !== "undefined") {
      const el = document.getElementById("wizard-progress-bar");
      if (el && typeof el.scrollIntoView === "function") {
        el.scrollIntoView({ behavior: "smooth", block: "start" });
      } else {
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    }
  }, [step]);

  // Check for saved draft on mount ONLY for brand-new unsaved events (§18.15, BT-51, BT-63).
  // Persisted events (initialEventId) always hydrate from live DB and never load/save stale local drafts.
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (initialEventId) {
      try {
        window.localStorage.removeItem(draftStorageKey);
      } catch {
        // Ignore storage errors
      }
      setPendingDraft(null);
      return;
    }
    if (!initialStep) {
      try {
        const raw = window.localStorage.getItem(draftStorageKey);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && (parsed.name?.trim() || parsed.eventId || (parsed.step && parsed.step > 1))) {
            setPendingDraft(parsed);
          }
        }
      } catch {
        // Ignore malformed draft
      }
    }
    const timer = setTimeout(() => {
      skipDraftSyncRef.current = false;
    }, 400);
    return () => clearTimeout(timer);
  }, [draftStorageKey, initialStep, initialEventId]);

  // Auto-save draft ONLY during unsaved /new draft creation (§18.15, BT-51, BT-63)
  useEffect(() => {
    if (typeof window === "undefined" || initialEventId || skipDraftSyncRef.current || isPublished) return;
    setDraftSaveState("saving");
    const timer = setTimeout(() => {
      try {
        const hhmm = formatNowVietnamHHmm();
        const draftPayload = {
          step,
          highestReachedStep,
          eventId,
          name: name.trim() || "Sự kiện chưa đặt tên",
          savedAtHHmm: hhmm,
          data: {
            presetKey,
            name,
            slug,
            location,
            startsAt,
            endsAt,
            registrationDeadline,
            capacity,
            ticketPrefix,
            description,
            coverImageUrl,
            brandOverrideEnabled,
            brandLogoUrl,
            brandPrimaryColor,
            brandSecondaryColor,
            brandFontKey,
            landingSubtitle,
            landingHeroImageUrl,
            landingHideIntro,
            landingAboutHtml,
            landingMapEmbedUrl,
            landingFooterContact,
            landingAgenda,
            registrationMode,
            slotsEnabled,
            companionsEnabled,
            allowDuplicatePhone,
            reminder24h,
            reminder3h,
            integrationEnabled,
            destinationUrl,
            welcomeDuration,
            standbyMessage,
            confirmImportLater,
            confirmAssignReceptionistLater,
          },
        };
        window.localStorage.setItem(draftStorageKey, JSON.stringify(draftPayload));
        setLastSavedHHmm(hhmm);
        setDraftSaveState("saved");
      } catch {
        setDraftSaveState("idle");
      }
    }, 500);
    return () => clearTimeout(timer);
  }, [
    draftStorageKey,
    isPublished,
    step,
    highestReachedStep,
    eventId,
    presetKey,
    name,
    slug,
    location,
    startsAt,
    endsAt,
    registrationDeadline,
    capacity,
    ticketPrefix,
    description,
    coverImageUrl,
    brandOverrideEnabled,
    brandLogoUrl,
    brandPrimaryColor,
    brandSecondaryColor,
    brandFontKey,
    landingSubtitle,
    landingHeroImageUrl,
    landingHideIntro,
    landingAboutHtml,
    landingMapEmbedUrl,
    landingFooterContact,
    landingAgenda,
    registrationMode,
    slotsEnabled,
    companionsEnabled,
    allowDuplicatePhone,
    reminder24h,
    reminder3h,
    integrationEnabled,
    destinationUrl,
    welcomeDuration,
    standbyMessage,
    confirmImportLater,
    confirmAssignReceptionistLater,
  ]);

  function handleResumeDraft() {
    if (!pendingDraft) return;
    skipDraftSyncRef.current = true;
    const d = pendingDraft.data || {};
    if (d.presetKey) setPresetKey(d.presetKey);
    if (d.name !== undefined) setName(d.name);
    if (d.slug !== undefined) setSlug(d.slug);
    if (d.location !== undefined) setLocation(d.location);
    if (d.startsAt !== undefined) setStartsAt(d.startsAt);
    if (d.endsAt !== undefined) setEndsAt(d.endsAt);
    if (d.registrationDeadline !== undefined) setRegistrationDeadline(d.registrationDeadline);
    if (d.capacity !== undefined) setCapacity(d.capacity);
    if (d.ticketPrefix !== undefined) setTicketPrefix(d.ticketPrefix);
    if (d.description !== undefined) setDescription(d.description);
    if (d.coverImageUrl !== undefined) setCoverImageUrl(d.coverImageUrl);
    if (d.brandOverrideEnabled !== undefined) setBrandOverrideEnabled(d.brandOverrideEnabled);
    if (d.brandLogoUrl !== undefined) setBrandLogoUrl(d.brandLogoUrl);
    if (d.brandPrimaryColor !== undefined) setBrandPrimaryColor(d.brandPrimaryColor);
    if (d.brandSecondaryColor !== undefined) setBrandSecondaryColor(d.brandSecondaryColor);
    if (d.brandFontKey !== undefined) setBrandFontKey(d.brandFontKey);
    if (d.landingSubtitle !== undefined) setLandingSubtitle(d.landingSubtitle);
    if (d.landingHeroImageUrl !== undefined) setLandingHeroImageUrl(d.landingHeroImageUrl);
    if (d.landingHideIntro !== undefined) setLandingHideIntro(d.landingHideIntro);
    if (d.landingAboutHtml !== undefined) setLandingAboutHtml(d.landingAboutHtml);
    if (d.landingMapEmbedUrl !== undefined) setLandingMapEmbedUrl(d.landingMapEmbedUrl);
    if (d.landingFooterContact !== undefined) setLandingFooterContact(d.landingFooterContact);
    if (Array.isArray(d.landingAgenda)) setLandingAgenda(d.landingAgenda);
    if (d.registrationMode) setRegistrationMode(d.registrationMode);
    if (d.slotsEnabled !== undefined) setSlotsEnabled(d.slotsEnabled);
    if (d.companionsEnabled !== undefined) setCompanionsEnabled(d.companionsEnabled);
    if (d.allowDuplicatePhone !== undefined) setAllowDuplicatePhone(Boolean(d.allowDuplicatePhone));
    if (d.reminder24h !== undefined) setReminder24h(d.reminder24h);
    if (d.reminder3h !== undefined) setReminder3h(d.reminder3h);
    if (d.integrationEnabled !== undefined) setIntegrationEnabled(d.integrationEnabled);
    if (d.destinationUrl !== undefined) setDestinationUrl(d.destinationUrl);
    if (d.welcomeDuration !== undefined) setWelcomeDuration(d.welcomeDuration);
    if (d.standbyMessage !== undefined) setStandbyMessage(d.standbyMessage);
    if (d.confirmImportLater !== undefined) setConfirmImportLater(d.confirmImportLater);
    if (d.confirmAssignReceptionistLater !== undefined) {
      setConfirmAssignReceptionistLater(d.confirmAssignReceptionistLater);
    }

    if (pendingDraft.eventId && !eventId) {
      setEventId(pendingDraft.eventId);
      void hydrateEvent(pendingDraft.eventId);
    }
    const targetStep = Math.max(1, Math.min(5, pendingDraft.step || 1));
    setStep(targetStep);
    setHighestReachedStep(Math.max(targetStep, pendingDraft.highestReachedStep || targetStep));
    if (pendingDraft.savedAtHHmm) {
      setLastSavedHHmm(pendingDraft.savedAtHHmm);
      setDraftSaveState("saved");
    }
    setPendingDraft(null);
    setTimeout(() => {
      skipDraftSyncRef.current = false;
    }, 300);
  }

  function handleDiscardDraft() {
    if (typeof window !== "undefined") {
      window.localStorage.removeItem(draftStorageKey);
    }
    setPendingDraft(null);
    setLastSavedHHmm(null);
    setDraftSaveState("idle");
  }

  // Inline Step 1 Validation (§18.15)
  const step1FieldErrors: Record<string, string> = {};
  if (!name.trim()) {
    step1FieldErrors.name = "Chưa điền tên sự kiện — điền tên rồi bấm Tiếp tục.";
  }
  if (!startsAt) {
    step1FieldErrors.startsAt = "Vui lòng chọn thời gian bắt đầu";
  }
  if (!endsAt) {
    step1FieldErrors.endsAt = "Vui lòng chọn thời gian kết thúc";
  } else if (startsAt && new Date(endsAt).getTime() <= new Date(startsAt).getTime()) {
    step1FieldErrors.endsAt = "Ngày kết thúc phải sau ngày bắt đầu.";
  }
  if (!location.trim()) {
    step1FieldErrors.location = "Vui lòng nhập địa điểm tổ chức";
  }
  if (capacity !== "" && (Number(capacity) < 1 || !Number.isInteger(Number(capacity)))) {
    step1FieldErrors.capacity = "Sức chứa phải là số nguyên từ 1 trở lên";
  }
  if (coverImageUrl.trim() && !isValidWizardImageUrl(coverImageUrl)) {
    step1FieldErrors.coverImageUrl = "Đường dẫn ảnh không hợp lệ (cần bắt đầu bằng https:// hoặc tải ảnh lên)";
  }
  if (landingHeroImageUrl.trim() && !isValidWizardImageUrl(landingHeroImageUrl)) {
    step1FieldErrors.landingHeroImageUrl = "Đường dẫn ảnh không hợp lệ (cần bắt đầu bằng https:// hoặc tải ảnh lên)";
  }
  if (landingMapEmbedUrl.trim() && !/^https?:\/\//i.test(landingMapEmbedUrl.trim())) {
    step1FieldErrors.landingMapEmbedUrl = "Đường dẫn bản đồ cần bắt đầu bằng https://";
  }
  if (brandOverrideEnabled) {
    if (brandLogoUrl.trim() && !isValidWizardImageUrl(brandLogoUrl)) {
      step1FieldErrors.brandLogoUrl = "Đường dẫn logo không hợp lệ (cần bắt đầu bằng https:// hoặc tải ảnh lên)";
    }
    if (!/^#[0-9A-Fa-f]{6}$/.test(brandPrimaryColor.trim())) {
      step1FieldErrors.brandPrimaryColor = "Mã màu chính phải đúng 6 ký tự, VD: #0A2969";
    }
    if (!/^#[0-9A-Fa-f]{6}$/.test(brandSecondaryColor.trim())) {
      step1FieldErrors.brandSecondaryColor = "Mã màu phụ phải đúng 6 ký tự, VD: #00D2D3";
    }
  }

  const step1Blocker =
    step1FieldErrors.name ||
    step1FieldErrors.startsAt ||
    step1FieldErrors.endsAt ||
    step1FieldErrors.location ||
    step1FieldErrors.capacity ||
    step1FieldErrors.coverImageUrl ||
    step1FieldErrors.landingHeroImageUrl ||
    step1FieldErrors.landingMapEmbedUrl ||
    step1FieldErrors.brandLogoUrl ||
    step1FieldErrors.brandPrimaryColor ||
    step1FieldErrors.brandSecondaryColor ||
    null;

  // Load existing event data if editing
  useEffect(() => {
    if (!initialEventId) {
      setHydratingEvent(false);
      return;
    }
    async function fetchEvent() {
      try {
        setHydratingEvent(true);
        setLoading(true);
        await hydrateEvent(initialEventId as string);
      } catch (err: any) {
        setError(err.message);
      } finally {
        setLoading(false);
        setHydratingEvent(false);
      }
    }
    fetchEvent();
  }, [initialEventId, hydrateEvent]);

  // Upload image helper for Step 1 / Step 4 (§18 U4.2 / U4.5)
  async function handleWizardImageUpload(
    target: "cover" | "hero" | "logo" | "lcdWelcome",
    file: File | undefined,
    onSuccess: (url: string) => void
  ) {
    if (!file) return;
    setImageUploadError(null);
    if (file.size > 5 * 1024 * 1024) {
      setImageUploadError("Ảnh vượt quá 5MB. Vui lòng chọn ảnh nhỏ hơn.");
      return;
    }
    try {
      setUploadingImageTarget(target);
      const fd = new FormData();
      fd.append("file", file);
      if (slug) fd.append("eventSlug", slug);
      const res = await fetch("/api/uploads/avatar", {
        method: "POST",
        body: fd,
      });
      const json = await res.json();
      const uploadedUrl = json.avatarUrl || json.url;
      if (!res.ok || !uploadedUrl) {
        throw new Error(json.error?.message || "Không tải lên được ảnh");
      }
      onSuccess(String(uploadedUrl));
    } catch (err: any) {
      setImageUploadError(err.message || "Lỗi tải ảnh lên");
    } finally {
      setUploadingImageTarget(null);
    }
  }

  // Handle Save Step 1 (Create or Update Event)
  async function handleSaveStep1(e: React.FormEvent) {
    e.preventDefault();
    setShowInlineErrors(true);
    if (step1Blocker) return;

    try {
      setLoading(true);
      setError(null);

      const reminderOffsets: number[] = [];
      if (reminder24h) reminderOffsets.push(24);
      if (reminder3h) reminderOffsets.push(3);

      const basePayload = {
        name,
        slug: slug.trim() || undefined,
        location,
        startsAt: fromVietnamDatetimeLocalInput(startsAt),
        endsAt: fromVietnamDatetimeLocalInput(endsAt),
        registrationDeadline: registrationDeadline
          ? fromVietnamDatetimeLocalInput(registrationDeadline)
          : fromVietnamDatetimeLocalInput(startsAt),
        capacity: capacity !== "" ? Number(capacity) : null,
        ticketPrefix,
        description,
        coverImageUrl: coverImageUrl.trim() || null,
        presetKey,
        registrationMode,
        slotsEnabled,
        companionsEnabled,
        allowDuplicatePhone,
        reminderConfig: {
          autoEnabled: reminderOffsets.length > 0,
          offsetsHours: reminderOffsets,
        },
        brandOverride: brandOverrideEnabled
          ? {
              logoUrl: brandLogoUrl.trim() || null,
              primaryColor: brandPrimaryColor.trim() || null,
              secondaryColor: brandSecondaryColor.trim() || null,
              fontKey: brandFontKey || null,
            }
          : null,
        landingConfig: {
          heroTitle: name,
          heroSubtitle: landingSubtitle.trim() || `Diễn ra tại ${location}`,
          heroImageUrl: landingHeroImageUrl.trim() || null,
          hideIntro: landingHideIntro,
          enableCountdown: true,
          aboutHtml: landingAboutHtml.trim() || description || `Chào mừng Quý khách tham dự ${name}`,
          agenda: landingAgenda.filter((a) => a.time.trim() || a.title.trim()),
          mapEmbedUrl: landingMapEmbedUrl.trim(),
          footerContact: landingFooterContact.trim(),
        },
      };

      if (!eventId) {
        // Create new event with initial agencies
        const res = await fetch("/api/admin/events", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...basePayload, agencies: initialAgencies }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error?.message || "Chưa lưu được thông tin sự kiện");
        setEventId(data.event.id);
        setSlug(data.event.slug);
        await hydrateEvent(data.event.id);
      } else {
        // Update existing event
        const res = await fetch(`/api/admin/events/${eventId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(basePayload),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error?.message || "Chưa cập nhật được thông tin sự kiện");
        await hydrateEvent(eventId);
      }

      setShowInlineErrors(false);
      setDryRunResult(null);
      triggerStepToast("Xong bước 1 — đã có tên, ngày giờ, địa điểm.");
      if (returnToReview) {
        setReturnToReview(false);
        setStep(5);
        setHighestReachedStep(5);
      } else {
        setStep(2);
        setHighestReachedStep((prev) => Math.max(prev, 2));
      }
    } catch (err: any) {
      setError(err.message || "Chưa lưu được thông tin sự kiện, vui lòng thử lại");
    } finally {
      setLoading(false);
    }
  }

  // Handle Save Step 2
  async function handleSaveStep2() {
    if (!eventId) return;
    try {
      setLoading(true);
      setError(null);
      const res = await fetch(`/api/admin/events/${eventId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          registrationMode,
          slotsEnabled,
          companionsEnabled,
          allowDuplicatePhone,
          formConfig,
          consentConfig,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || "Chưa lưu được cấu hình đăng ký");

      await hydrateEvent(eventId);
      setDryRunResult(null);
      triggerStepToast("Xong bước 2 — đã cập nhật trường và khách mời");
      if (returnToReview) {
        setReturnToReview(false);
        setStep(5);
        setHighestReachedStep(5);
      } else {
        setStep(3);
        setHighestReachedStep((prev) => Math.max(prev, 3));
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  // Handle Save Step 3
  async function handleSaveStep3() {
    if (!eventId) return;
    try {
      setLoading(true);
      setError(null);

      const reminderOffsets: number[] = [];
      if (reminder24h) reminderOffsets.push(24);
      if (reminder3h) reminderOffsets.push(3);

      const patchBody: Record<string, any> = {
        reminderConfig: {
          autoEnabled: reminderOffsets.length > 0,
          offsetsHours: reminderOffsets,
        },
      };

      const emailGatePayload =
        emailCheckStatus === "TESTED" || emailCheckStatus === "SKIPPED"
          ? {
              status: emailCheckStatus,
              updatedAt: new Date().toISOString(),
            }
          : savedInvitationConfig?.emailCheckState;

      // Only persist template & custom layout via regular PATCH before template lock (§19.2);
      // when locked, keep existing template fields intact while updating emailCheckState (BT-32).
      if (!isTemplateLocked && (selectedTemplateId || templateMode === "CUSTOM_IMAGE")) {
        patchBody.invitationConfig =
          templateMode === "CUSTOM_IMAGE"
            ? {
                templateId: selectedTemplateId,
                templateMode: "CUSTOM_IMAGE",
                customBackgroundUrl,
                customLayout,
                ...(emailGatePayload ? { emailCheckState: emailGatePayload } : {}),
              }
            : {
                templateId: selectedTemplateId,
                templateMode: "SYSTEM",
                ...(emailGatePayload ? { emailCheckState: emailGatePayload } : {}),
              };
      } else if (emailGatePayload) {
        patchBody.invitationConfig = {
          ...savedInvitationConfig,
          emailCheckState: emailGatePayload,
        };
      }

      const evRes = await fetch(`/api/admin/events/${eventId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patchBody),
      });
      const evData = await evRes.json();
      if (!evRes.ok) {
        throw new Error(evData.error?.message || "Chưa lưu được mẫu thiệp và nhắc lịch");
      }

      if (dataPushEnabled) {
        if (integrationEnabled && !destinationUrl.trim()) {
          throw new Error("Vui lòng nhập địa chỉ nhận dữ liệu khi đang bật đẩy dữ liệu ngoài");
        }

        if (integrationEnabled || destinationUrl.trim()) {
          const intRes = await fetch(`/api/admin/events/${eventId}/integration`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              enabled: integrationEnabled,
              destinationUrl: destinationUrl.trim(),
              events: ["REGISTRATION_CREATED", "REGISTRATION_APPROVED", "CHECKED_IN"],
            }),
          });
          const intData = await intRes.json();
          if (!intRes.ok) {
            throw new Error(intData.error?.message || "Chưa lưu được cấu hình đẩy dữ liệu ngoài");
          }
        }
      }

      await hydrateEvent(eventId);
      setDryRunResult(null);
      triggerStepToast("Xong bước 3 — đã lưu mẫu thiệp và lịch nhắc");
      if (returnToReview) {
        setReturnToReview(false);
        setStep(5);
        setHighestReachedStep(5);
      } else {
        setStep(4);
        setHighestReachedStep((prev) => Math.max(prev, 4));
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  // Handle Save Step 4
  async function handleSaveStep4() {
    if (!eventId) return;
    if (
      eventStatus === "DRAFT" &&
      assignedReceptionistsCount === 0 &&
      !confirmAssignReceptionistLater
    ) {
      setError("Còn thiếu: gán ít nhất 1 lễ tân hoặc tick xác nhận sẽ gán sau.");
      return;
    }
    try {
      setLoading(true);
      setError(null);
      const res = await fetch(`/api/admin/events/${eventId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lcdConfig: {
            welcomeDurationSeconds: welcomeDuration,
            standbyMessage: stripBracketPrefixes(standbyMessage) || "Chào mừng Quý khách đến với sự kiện",
            welcomeImageMode,
            welcomeImageUrl: welcomeImageMode === "CUSTOM" ? welcomeImageUrl.trim() || null : null,
            showStandbyStats,
            showRecentCheckins,
            confirmAssignReceptionistLater:
              assignedReceptionistsCount === 0 ? Boolean(confirmAssignReceptionistLater) : false,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || "Chưa lưu được cấu hình màn hình chào");

      await hydrateEvent(eventId);
      setDryRunResult(null);
      setJustPublishedInSession(false);
      triggerStepToast("Xong bước 4 — sẵn sàng kiểm tra lại tất cả");
      setReturnToReview(false);
      setStep(5);
      setHighestReachedStep(5);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  // Close or reopen event status (§10.3, #11)
  async function handleToggleEventStatus() {
    if (!eventId) return;
    const nextStatus = eventStatus === "OPEN" ? "CLOSED" : "OPEN";
    if (
      nextStatus === "CLOSED" &&
      !window.confirm(
        "Bạn có chắc chắn muốn đóng cổng đăng ký sự kiện này? Khách truy cập sẽ thấy thông báo đã đóng đăng ký."
      )
    ) {
      return;
    }
    try {
      setLoading(true);
      setError(null);
      const res = await fetch(`/api/admin/events/${eventId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: nextStatus,
          ...(nextStatus === "OPEN" ? { confirmImportLater } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || "Không thể cập nhật trạng thái sự kiện");
      await hydrateEvent(eventId);
      triggerStepToast(
        nextStatus === "CLOSED"
          ? "Đã đóng cổng đăng ký sự kiện"
          : "Đã mở lại đăng ký sự kiện"
      );
    } catch (err: any) {
      setError(err.message || "Chưa thay đổi được trạng thái sự kiện");
    } finally {
      setLoading(false);
    }
  }

  // "Chạy thử 1 lượt" (§10.3, §18.8, §15)
  async function handleDryRun() {
    if (!eventId) return;
    try {
      setDryRunRunning(true);
      setDryRunResult(null);
      setError(null);

      const res = await fetch(`/api/admin/events/${eventId}/dry-run`, {
        method: "POST",
      });
      const data = await res.json();
      setDryRunResult(data);
    } catch {
      setError("Chưa kết nối được để chạy thử — dữ liệu thật không bị ảnh hưởng. Vui lòng thử lại.");
    } finally {
      setDryRunRunning(false);
    }
  }

  // Open Registration (§10.3, §18.15)
  async function handlePublishEvent() {
    if (!eventId) return;
    try {
      setLoading(true);
      setError(null);

      const res = await fetch(`/api/admin/events/${eventId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: "OPEN",
          confirmImportLater,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || "Chưa thể mở đăng ký sự kiện");

      setIsPublished(true);
      setJustPublishedInSession(true);
      setEventStatus("OPEN");
      if (typeof window !== "undefined") {
        window.localStorage.removeItem(draftStorageKey);
        window.localStorage.removeItem("picity_wizard_draft_new");
      }
      await hydrateEvent(eventId);
    } catch (err: any) {
      setError(err.message || "Chưa thể mở đăng ký sự kiện");
    } finally {
      setLoading(false);
    }
  }

  async function handleIssueOrRotateLcdToken(confirmedByModal = false) {
    if (!eventId || lcdBusy) return;
    // BT-28: Strictly block rotating an active LCD token unless explicitly confirmed inside the open 2-step dialog
    if (hasLcdToken) {
      if (!confirmedByModal || !lcdRotateConfirmOpen) return;
      if (Date.now() - rotateModalOpenedAtRef.current < 250) return;
    }
    try {
      setLcdBusy(true);
      setError(null);
      const res = await fetch(`/api/admin/events/${eventId}/lcd-token`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rotate: hasLcdToken }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error?.message || "Chưa tạo được link màn chào mới");
      }
      setHasLcdToken(true);
      setIssuedLcdUrl(json.lcdUrl || null);
      setLcdRotateConfirmOpen(false);
    } catch (err: any) {
      setError(err.message || "Chưa tạo được link màn chào");
    } finally {
      setLcdBusy(false);
    }
  }

  async function handleRevokeLcdToken() {
    if (!eventId) return;
    try {
      setLcdBusy(true);
      setError(null);
      const res = await fetch(`/api/admin/events/${eventId}/lcd-token`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error?.message || "Chưa ngắt được kết nối màn chào");
      }
      setHasLcdToken(false);
      setIssuedLcdUrl(null);
      setLcdRevokeConfirmOpen(false);
    } catch (err: any) {
      setError(err.message || "Chưa ngắt được kết nối màn chào");
    } finally {
      setLcdBusy(false);
    }
  }

  const currentStepMeta = STEP_META.find((s) => s.num === step) || STEP_META[0];
  const stepValidMap: Record<number, boolean> = {
    1: !step1Blocker && Boolean(eventId || (name.trim() && startsAt && endsAt && location.trim())),
    2:
      Boolean(eventId) &&
      dbAgencies.some((a) => a.isActive) &&
      (!slotsEnabled || timeSlots.some((s) => s.isActive)) &&
      (registrationMode !== "INVITE_ONLY" || inviteCount > 0 || confirmImportLater) &&
      !(formConfig.customFields || []).some(
        (f) =>
          f.enabled !== false &&
          f.type === "select" &&
          (!Array.isArray(f.options) || f.options.filter((o) => o.trim()).length === 0)
      ),
    3:
      Boolean(eventId) &&
      (templateMode === "CUSTOM_IMAGE" || Boolean(selectedTemplateId || selectedTemplateKey)) &&
      (emailCheckStatus === "TESTED" || emailCheckStatus === "SKIPPED") &&
      (!dataPushEnabled || !integrationEnabled || /^https:\/\//i.test(destinationUrl.trim())),
    4:
      Boolean(eventId) &&
      welcomeDuration >= 5 &&
      welcomeDuration <= 30 &&
      (assignedReceptionistsCount > 0 || confirmAssignReceptionistLater),
    5: isPublished || eventStatus === "OPEN",
  };
  const canNavigateToStep = (targetNum: number) => {
    if (targetNum === step) return true;
    if (targetNum === 1) return true;
    if (targetNum <= highestReachedStep) return eventId !== null;
    return false;
  };

  if (hydratingEvent) {
    return (
      <div
        data-testid="wizard-hydrating-skeleton"
        className="max-w-4xl mx-auto bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-2 shadow-xs"
      >
        <div className="text-sm font-bold text-slate-900">Đang tải cấu hình sự kiện trực tiếp…</div>
        <div className="text-xs text-slate-500">
          Vui lòng đợi giây lát để đồng bộ dữ liệu sự kiện mới nhất.
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto">
      {/* Resume Incomplete Draft Banner (§18.15) */}
      {pendingDraft && !isPublished && (
        <div className="bg-amber-50 border border-amber-300 rounded-2xl px-5 py-3.5 mb-4 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-950">
          <div>
            Bạn đang làm dở sự kiện{" "}
            <strong className="font-bold">{pendingDraft.name || "chưa đặt tên"}</strong>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleResumeDraft}
              className="px-3.5 py-1.5 rounded-xl font-bold text-white cursor-pointer"
              style={{ backgroundColor: "#0A2969" }}
            >
              Tiếp tục từ bước {pendingDraft.step || 1}
            </button>
            <button
              type="button"
              onClick={handleDiscardDraft}
              className="px-3 py-1.5 rounded-xl font-bold bg-white border border-amber-300 text-amber-900 hover:bg-amber-100 cursor-pointer"
            >
              Bỏ bản nháp
            </button>
          </div>
        </div>
      )}

      {eventId && (
        <div className="bg-white rounded-2xl border border-slate-200 px-5 py-3 mb-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs">
            <span
              className={`px-2 py-0.5 rounded-md font-bold text-[11px] ${
                eventStatus === "OPEN"
                  ? "bg-emerald-100 text-emerald-800"
                  : eventStatus === "CLOSED"
                  ? "bg-rose-100 text-rose-800"
                  : "bg-amber-100 text-amber-800"
              }`}
            >
              {eventStatus === "OPEN"
                ? "Đang mở đăng ký"
                : eventStatus === "CLOSED"
                ? "Đã đóng đăng ký"
                : "Bản nháp"}
            </span>
            <span className="font-bold text-slate-800 truncate max-w-xs">{name || "Sự kiện"}</span>
          </div>
          <div className="flex items-center gap-2">
            {(eventStatus === "OPEN" || eventStatus === "CLOSED") && (
              <button
                type="button"
                disabled={loading}
                onClick={handleToggleEventStatus}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                  eventStatus === "OPEN"
                    ? "bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100"
                    : "bg-emerald-600 text-white hover:bg-emerald-700"
                }`}
              >
                {eventStatus === "OPEN" ? "🔒 Đóng sự kiện" : "🔓 Mở lại đăng ký"}
              </button>
            )}
            <Link
              href={`/admin/events/${eventId}/dashboard`}
              className="px-3.5 py-1.5 rounded-xl text-xs font-bold bg-slate-100 text-slate-700 hover:bg-slate-200"
            >
              📊 Dashboard
            </Link>
          </div>
        </div>
      )}

      {/* Wizard Step Progress Bar (§18.15, U4.1) */}
      <div
        id="wizard-progress-bar"
        className="scroll-mt-24 bg-white rounded-2xl border border-slate-200 p-4 mt-1 mb-6 shadow-xs space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-extrabold text-slate-900">
            Bước {step}/5 — {currentStepMeta.title}
          </div>
          <div className="text-[11px] text-slate-500">
            {draftSaveState === "saving"
              ? "Đang lưu…"
              : draftSaveState === "saved" && lastSavedHHmm
              ? `Đã lưu nháp lúc ${lastSavedHHmm}`
              : "Tự động lưu nháp khi bạn nhập"}
          </div>
        </div>

        {/* 5 dots/bars + clickable completed steps (short full labels, never truncated) */}
        <div className="grid grid-cols-5 gap-2">
          {STEP_META.map((st) => {
            const isCurrent = step === st.num;
            const isCompleted =
              st.num !== step &&
              Boolean(stepValidMap[st.num]) &&
              (st.num < step || st.num <= highestReachedStep);
            const isClickable = canNavigateToStep(st.num);
            return (
              <button
                key={st.num}
                type="button"
                onClick={() => isClickable && setStep(st.num)}
                disabled={!isClickable}
                className={`text-left space-y-1.5 transition-opacity min-w-0 ${
                  isClickable ? "cursor-pointer" : "cursor-not-allowed opacity-55"
                }`}
              >
                <div
                  className={`h-2 rounded-full transition-colors ${
                    isCurrent
                      ? "bg-blue-900"
                      : isCompleted
                      ? "bg-emerald-500"
                      : "bg-slate-200"
                  }`}
                />
                <div className="flex items-center gap-1.5 text-[11px] font-bold">
                  <span
                    className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-black shrink-0 ${
                      isCurrent
                        ? "bg-blue-900 text-white"
                        : isCompleted
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-slate-100 text-slate-400"
                    }`}
                  >
                    {isCompleted ? "✓" : st.num}
                  </span>
                  <span
                    className={`hidden sm:inline leading-tight whitespace-normal ${
                      isCurrent
                        ? "text-blue-900"
                        : isCompleted
                        ? "text-emerald-800"
                        : "text-slate-400"
                    }`}
                  >
                    {st.title}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl p-4 text-xs font-medium mb-6"
        >
          {error}
        </div>
      )}

      {stepToast && (
        <div
          role="status"
          aria-live="polite"
          className="bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-2xl px-4 py-2.5 text-xs font-semibold mb-6"
        >
          ✓ {stepToast}
        </div>
      )}

      {!eventId && step > 1 && (
        <div
          data-testid="wizard-new-step-notice"
          className="bg-amber-50 border border-amber-200 text-amber-950 rounded-2xl p-5 mb-6 flex flex-wrap items-center justify-between gap-3 text-xs"
        >
          <div>
            <div className="font-bold">Đang mở trước Bước {step} (sự kiện chưa lưu Bước 1)</div>
            <p className="text-[11px] text-amber-900 mt-0.5">
              Bạn có thể xem cấu hình trước hoặc quay lại Bước 1 để nhập thông tin và tạo sự kiện.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setStep(1)}
            className="px-4 py-2 rounded-xl font-bold text-white cursor-pointer"
            style={{ backgroundColor: "#0A2969" }}
          >
            ← Quay lại Bước 1
          </button>
        </div>
      )}

      {/* STEP 1: Thông tin sự kiện + Chọn loại sự kiện (U4.1, U4.2) */}
      {step === 1 && (
        <form
          noValidate
          onSubmit={handleSaveStep1}
          className="bg-white rounded-2xl border border-slate-200 p-6 md:p-8 shadow-xs space-y-6"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-slate-900">Thông tin sự kiện & loại hình</h2>
              <p className="text-xs text-slate-600 mt-1">
                Điền tên, ngày giờ, địa điểm của sự kiện. Sale sẽ thấy đúng những thông tin này trên trang đăng ký.
              </p>
            </div>
            <WizardExampleBar
              hasExistingData={Boolean(
                name.trim() ||
                  startsAt ||
                  endsAt ||
                  (location.trim() && location.trim() !== "Trung tâm Hội nghị Picity") ||
                  capacity !== ""
              )}
              onApplyExample={() => {
                setName("Lễ mở bán Picity Sky Park");
                setStartsAt("2026-12-20T08:00");
                setEndsAt("2026-12-20T11:00");
                setLocation("Sales Gallery Picity Sky Park");
                setStep1UsingExample(true);
                setShowInlineErrors(false);
              }}
              disabled={loading}
            />
          </div>

          <WizardExampleBanner
            show={step1UsingExample}
            disabled={loading}
            onClearExample={() => {
              setName("");
              setStartsAt("");
              setEndsAt("");
              setLocation("");
              setStep1UsingExample(false);
            }}
          />

          {imageUploadError && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs text-rose-800"
            >
              {imageUploadError}
            </div>
          )}

          {/* 3 Preset Cards */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-2">
              Chọn loại hình sự kiện
            </label>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {[
                {
                  key: "LE_MO_BAN",
                  title: "Lễ mở bán",
                  badge: "Bảo mật & Duyệt",
                  desc: "Chỉ khách trong danh sách mời và cần Ban tổ chức duyệt trước khi cấp vé QR.",
                },
                {
                  key: "THAM_QUAN_NHA_MAU",
                  title: "Tham quan nhà mẫu",
                  badge: "Chia khung giờ",
                  desc: "Khách chọn khung giờ tham quan, người đi cùng và duyệt qua Ban tổ chức.",
                },
                {
                  key: "SU_KIEN_MO",
                  title: "Sự kiện mở",
                  badge: "Tự do vào cổng",
                  desc: "Khách đăng ký là có vé QR ngay, không cần duyệt, kiểm soát vào cổng nhanh.",
                },
              ].map((p) => (
                <button
                  type="button"
                  key={p.key}
                  onClick={() => applyPreset(p.key as any)}
                  className={`text-left p-4 rounded-xl border-2 cursor-pointer transition-colors ${
                    presetKey === p.key
                      ? "border-blue-900 bg-blue-50/40 shadow-xs"
                      : "border-slate-200 hover:border-slate-300 bg-white"
                  }`}
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="font-bold text-xs text-slate-900">{p.title}</span>
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-600">
                      {p.badge}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 leading-relaxed">{p.desc}</p>
                </button>
              ))}
            </div>
          </div>

          {/* Core Required & Essential Info Fields */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2">
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Tên sự kiện <span className="text-rose-600">* (bắt buộc)</span>
                <ExampleFieldBadge show={step1UsingExample && name === "Lễ mở bán Picity Sky Park"} />
              </label>
              <input
                type="text"
                placeholder="VD: Lễ mở bán Picity Sky Park"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className={`w-full px-3.5 py-2.5 text-xs rounded-xl border focus:outline-hidden focus:ring-2 focus:ring-blue-800 ${
                  (showInlineErrors || name !== "") && step1FieldErrors.name
                    ? "border-rose-500 ring-1 ring-rose-500"
                    : "border-slate-200"
                }`}
              />
              <p className="text-[11px] text-slate-500 mt-1">
                VD: Lễ mở bán Picity Sky Park — tên này hiện trên trang đăng ký và thiệp mời.
              </p>
              {(showInlineErrors || name !== "") && step1FieldErrors.name && (
                <p className="text-[11px] font-medium text-rose-600 mt-1">
                  {step1FieldErrors.name}
                </p>
              )}
            </div>

            {/* Ngày & giờ bắt đầu → kết thúc trên cùng 1 hàng (U4.2) */}
            <div className="md:col-span-2" data-testid="step1-datetime-row">
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Thời gian diễn ra (giờ Việt Nam) <span className="text-rose-600">* (bắt buộc)</span>
                <ExampleFieldBadge show={step1UsingExample && startsAt === "2026-12-20T08:00"} />
              </label>
              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                <div className="flex-1">
                  <span className="block text-[10px] font-semibold text-slate-500 mb-1">Bắt đầu</span>
                  <input
                    type="datetime-local"
                    aria-label="Thời gian bắt đầu"
                    value={startsAt}
                    onChange={(e) => {
                      const nextStart = e.target.value;
                      setStartsAt(nextStart);
                      if (!deadlineManuallyEdited || !registrationDeadline || registrationDeadline === startsAt) {
                        setRegistrationDeadline(nextStart);
                      }
                    }}
                    className={`w-full px-3.5 py-2.5 text-xs rounded-xl border focus:outline-hidden focus:ring-2 focus:ring-blue-800 ${
                      showInlineErrors && step1FieldErrors.startsAt
                        ? "border-rose-500 ring-1 ring-rose-500"
                        : "border-slate-200"
                    }`}
                  />
                </div>
                <span
                  aria-hidden="true"
                  className="hidden sm:inline-flex items-center justify-center px-1.5 pt-4 text-base font-bold text-slate-400"
                >
                  →
                </span>
                <div className="flex-1">
                  <span className="block text-[10px] font-semibold text-slate-500 mb-1">Kết thúc</span>
                  <input
                    type="datetime-local"
                    aria-label="Thời gian kết thúc"
                    value={endsAt}
                    onChange={(e) => setEndsAt(e.target.value)}
                    className={`w-full px-3.5 py-2.5 text-xs rounded-xl border focus:outline-hidden focus:ring-2 focus:ring-blue-800 ${
                      (showInlineErrors || (startsAt && endsAt)) && step1FieldErrors.endsAt
                        ? "border-rose-500 ring-1 ring-rose-500"
                        : "border-slate-200"
                    }`}
                  />
                </div>
              </div>
              <div className="flex flex-wrap gap-x-6 gap-y-1 mt-1">
                {showInlineErrors && step1FieldErrors.startsAt && (
                  <p className="text-[11px] font-medium text-rose-600">{step1FieldErrors.startsAt}</p>
                )}
                {(showInlineErrors || (startsAt && endsAt)) && step1FieldErrors.endsAt && (
                  <p className="text-[11px] font-medium text-rose-600">{step1FieldErrors.endsAt}</p>
                )}
                {!step1FieldErrors.startsAt && !step1FieldErrors.endsAt && (
                  <p className="text-[11px] text-slate-500">
                    VD: 09:00 → 12:00 cùng ngày (tính theo giờ Việt Nam).
                  </p>
                )}
              </div>
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Địa điểm tổ chức <span className="text-rose-600">* (bắt buộc)</span>
                <ExampleFieldBadge
                  show={step1UsingExample && location === "Sales Gallery Picity Sky Park"}
                />
              </label>
              <input
                type="text"
                placeholder="VD: Trung tâm Hội nghị Asiana Plaza, Bình Thạnh"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className={`w-full px-3.5 py-2.5 text-xs rounded-xl border focus:outline-hidden focus:ring-2 focus:ring-blue-800 ${
                  showInlineErrors && step1FieldErrors.location
                    ? "border-rose-500 ring-1 ring-rose-500"
                    : "border-slate-200"
                }`}
              />
              <p className="text-[11px] text-slate-500 mt-1">
                Ghi rõ tên toà nhà, số nhà, quận/huyện để khách dễ tìm đường.
              </p>
              {showInlineErrors && step1FieldErrors.location && (
                <p className="text-[11px] font-medium text-rose-600 mt-1">
                  {step1FieldErrors.location}
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Sức chứa tối đa (tuỳ chọn)
                <FieldHelpButton text="Tổng số người tối đa được đăng ký (tính cả người đi cùng nếu bạn bật ở bước 2). Để trống nếu không giới hạn." />
              </label>
              <input
                type="number"
                placeholder="VD: 300. Để trống nếu không giới hạn."
                value={capacity}
                onChange={(e) => setCapacity(e.target.value ? Number(e.target.value) : "")}
                className={`w-full px-3.5 py-2.5 text-xs rounded-xl border focus:outline-hidden focus:ring-2 focus:ring-blue-800 ${
                  step1FieldErrors.capacity
                    ? "border-rose-500 ring-1 ring-rose-500"
                    : "border-slate-200"
                }`}
              />
              <p className="text-[11px] text-slate-500 mt-1">
                VD: 300. Để trống nếu không giới hạn.
              </p>
              {step1FieldErrors.capacity && (
                <p className="text-[11px] font-medium text-rose-600 mt-1">
                  {step1FieldErrors.capacity}
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Hotline hỗ trợ sự kiện (tuỳ chọn)
              </label>
              <input
                type="text"
                value={landingFooterContact}
                onChange={(e) => setLandingFooterContact(e.target.value)}
                placeholder="VD: Hotline BTC: 1900 1234"
                className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-slate-200 focus:outline-hidden focus:ring-2 focus:ring-blue-800"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                Hiện trong email thiệp mời và cuối trang để khách liên hệ khi cần hỗ trợ.
              </p>
            </div>
          </div>

          {/* Thông tin thêm (tùy chọn) — thu gọn mặc định (U4.2) */}
          <details
            data-testid="step1-more-options"
            className="rounded-xl border border-slate-200 bg-slate-50/50 overflow-hidden"
          >
            <summary className="px-4 py-3 cursor-pointer select-none flex items-center justify-between text-xs font-bold text-slate-900 hover:bg-slate-100/70">
              <span>Thông tin thêm (tùy chọn) — mô tả, ảnh bìa, giới thiệu, lịch trình &amp; thương hiệu</span>
              <span className="text-[11px] font-normal text-slate-500">Bấm để mở rộng ▼</span>
            </summary>

            <div className="p-4 pt-3 border-t border-slate-200 bg-white space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Hạn chót đóng đăng ký (giờ Việt Nam)
                  </label>
                  <input
                    type="datetime-local"
                    value={registrationDeadline}
                    onChange={(e) => {
                      const val = e.target.value;
                      setRegistrationDeadline(val);
                      setDeadlineManuallyEdited(Boolean(val && val !== startsAt));
                    }}
                    className="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-200 focus:outline-hidden focus:ring-2 focus:ring-blue-800"
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    Sau giờ này form công khai sẽ tự đóng; mặc định tự bám theo giờ bắt đầu.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Ảnh bìa sự kiện (URL hoặc tải lên)
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="url"
                      placeholder="VD: https://cdn.picity.vn/su-kien-cover.jpg"
                      value={coverImageUrl}
                      onChange={(e) => setCoverImageUrl(e.target.value)}
                      className={`flex-1 px-3 py-2 text-xs rounded-xl border focus:outline-hidden focus:ring-2 focus:ring-blue-800 ${
                        step1FieldErrors.coverImageUrl
                          ? "border-rose-500 ring-1 ring-rose-500"
                          : "border-slate-200"
                      }`}
                    />
                    <label className="px-3 py-2 rounded-xl text-xs font-bold bg-slate-800 text-white hover:bg-slate-700 cursor-pointer shrink-0">
                      {uploadingImageTarget === "cover" ? "Đang tải..." : "Tải lên"}
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        disabled={uploadingImageTarget === "cover"}
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          e.target.value = "";
                          void handleWizardImageUpload("cover", f, setCoverImageUrl);
                        }}
                        className="hidden"
                      />
                    </label>
                  </div>
                  {coverImageUrl.trim() && isValidWizardImageUrl(coverImageUrl) && (
                    <div className="mt-2 flex items-center gap-2">
                      <img
                        src={coverImageUrl.trim()}
                        alt="Xem trước ảnh bìa sự kiện"
                        className="h-12 w-20 object-cover rounded-lg border border-slate-200 bg-slate-50"
                      />
                      <button
                        type="button"
                        onClick={() => setCoverImageUrl("")}
                        className="text-[11px] font-semibold text-rose-600 hover:underline cursor-pointer"
                      >
                        Xoá ảnh
                      </button>
                    </div>
                  )}
                  <p className="text-[11px] text-slate-500 mt-1">
                    Tuỳ chọn — để trống nếu dùng giao diện mặc định theo màu thương hiệu.
                  </p>
                  {step1FieldErrors.coverImageUrl && (
                    <p className="text-[11px] font-medium text-rose-600 mt-1">
                      {step1FieldErrors.coverImageUrl}
                    </p>
                  )}
                </div>

                <div className="md:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Mô tả ngắn sự kiện
                  </label>
                  <textarea
                    rows={2}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="VD: Chương trình giới thiệu phân khu mới và ưu đãi dành riêng cho khách tham dự..."
                    className="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-200 focus:outline-hidden focus:ring-2 focus:ring-blue-800"
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    Hiện ở đầu trang đăng ký để khách nắm nhanh nội dung chương trình.
                  </p>
                </div>
              </div>

              {/* Brand Override */}
              <div className="border border-slate-200 rounded-xl p-4 space-y-3 bg-slate-50/60">
                <label className="flex items-center justify-between gap-2 cursor-pointer">
                  <div>
                    <div className="text-xs font-bold text-slate-900">
                      Thương hiệu riêng cho sự kiện (logo + màu — tuỳ chọn)
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Mặc định dùng logo, màu xanh Navy và font chữ chung của đơn vị.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={brandOverrideEnabled}
                    onChange={(e) => setBrandOverrideEnabled(e.target.checked)}
                  />
                </label>

                {brandOverrideEnabled && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-slate-200">
                    <div className="md:col-span-2">
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Logo riêng sự kiện (URL hoặc tải lên)
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          type="url"
                          value={brandLogoUrl}
                          onChange={(e) => setBrandLogoUrl(e.target.value)}
                          placeholder="VD: https://cdn.picity.vn/logo-event.png"
                          className={`flex-1 px-3 py-2 text-xs rounded-xl border bg-white ${
                            step1FieldErrors.brandLogoUrl
                              ? "border-rose-500 ring-1 ring-rose-500"
                              : "border-slate-200"
                          }`}
                        />
                        <label className="px-3 py-2 rounded-xl text-xs font-bold bg-slate-800 text-white hover:bg-slate-700 cursor-pointer shrink-0">
                          {uploadingImageTarget === "logo" ? "Đang tải..." : "Tải lên"}
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            disabled={uploadingImageTarget === "logo"}
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              e.target.value = "";
                              void handleWizardImageUpload("logo", f, setBrandLogoUrl);
                            }}
                            className="hidden"
                          />
                        </label>
                      </div>
                      {brandLogoUrl.trim() && isValidWizardImageUrl(brandLogoUrl) && (
                        <div className="mt-2 flex items-center gap-2">
                          <img
                            src={brandLogoUrl.trim()}
                            alt="Xem trước logo riêng sự kiện"
                            className="h-10 w-auto max-w-[140px] object-contain rounded border border-slate-200 bg-white px-2 py-1"
                          />
                          <button
                            type="button"
                            onClick={() => setBrandLogoUrl("")}
                            className="text-[11px] font-semibold text-rose-600 hover:underline cursor-pointer"
                          >
                            Xoá logo
                          </button>
                        </div>
                      )}
                      {step1FieldErrors.brandLogoUrl && (
                        <p className="text-[11px] font-medium text-rose-600 mt-1">
                          {step1FieldErrors.brandLogoUrl}
                        </p>
                      )}
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Màu chính
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          value={/^#[0-9A-Fa-f]{6}$/.test(brandPrimaryColor) ? brandPrimaryColor : "#0A2969"}
                          onChange={(e) => setBrandPrimaryColor(e.target.value.toUpperCase())}
                          className="h-9 w-11 rounded border border-slate-200 bg-white cursor-pointer"
                        />
                        <input
                          type="text"
                          value={brandPrimaryColor}
                          onChange={(e) => setBrandPrimaryColor(e.target.value)}
                          placeholder="VD: #0A2969"
                          className={`flex-1 px-3 py-2 text-xs font-mono rounded-xl border bg-white ${
                            step1FieldErrors.brandPrimaryColor
                              ? "border-rose-500 ring-1 ring-rose-500"
                              : "border-slate-200"
                          }`}
                        />
                      </div>
                      {step1FieldErrors.brandPrimaryColor && (
                        <p className="text-[11px] font-medium text-rose-600 mt-1">
                          {step1FieldErrors.brandPrimaryColor}
                        </p>
                      )}
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Màu phụ
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          value={/^#[0-9A-Fa-f]{6}$/.test(brandSecondaryColor) ? brandSecondaryColor : "#00D2D3"}
                          onChange={(e) => setBrandSecondaryColor(e.target.value.toUpperCase())}
                          className="h-9 w-11 rounded border border-slate-200 bg-white cursor-pointer"
                        />
                        <input
                          type="text"
                          value={brandSecondaryColor}
                          onChange={(e) => setBrandSecondaryColor(e.target.value)}
                          placeholder="VD: #00D2D3"
                          className={`flex-1 px-3 py-2 text-xs font-mono rounded-xl border bg-white ${
                            step1FieldErrors.brandSecondaryColor
                              ? "border-rose-500 ring-1 ring-rose-500"
                              : "border-slate-200"
                          }`}
                        />
                      </div>
                      {step1FieldErrors.brandSecondaryColor && (
                        <p className="text-[11px] font-medium text-rose-600 mt-1">
                          {step1FieldErrors.brandSecondaryColor}
                        </p>
                      )}
                    </div>
                    <div className="md:col-span-2">
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Kiểu chữ trang sự kiện
                      </label>
                      <select
                        value={brandFontKey}
                        onChange={(e) => setBrandFontKey(e.target.value)}
                        className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white"
                      >
                        {WIZARD_BRAND_FONTS.map((f) => (
                          <option key={f.key} value={f.key}>
                            {f.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}
              </div>

              {/* Landing Config */}
              <div className="border border-slate-200 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-xs font-bold text-slate-900">
                      Giới thiệu trên trang công khai &amp; Lịch trình sự kiện
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Khách sẽ xem các thông tin này trước khi điền form đăng ký.
                    </div>
                  </div>
                  <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={landingHideIntro}
                      onChange={(e) => setLandingHideIntro(e.target.checked)}
                    />
                    <span>Ẩn phần giới thiệu</span>
                  </label>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Câu giới thiệu ngắn dưới tiêu đề
                    </label>
                    <input
                      type="text"
                      value={landingSubtitle}
                      onChange={(e) => setLandingSubtitle(e.target.value)}
                      placeholder="VD: Khám phá không gian sống chuẩn resort"
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Ảnh đầu trang đăng ký / banner (URL hoặc tải lên)
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="url"
                        value={landingHeroImageUrl}
                        onChange={(e) => setLandingHeroImageUrl(e.target.value)}
                        placeholder="VD: https://cdn.picity.vn/banner.jpg"
                        className={`flex-1 px-3 py-2 text-xs rounded-xl border ${
                          step1FieldErrors.landingHeroImageUrl
                            ? "border-rose-500 ring-1 ring-rose-500"
                            : "border-slate-200"
                        }`}
                      />
                      <label className="px-3 py-2 rounded-xl text-xs font-bold bg-slate-800 text-white hover:bg-slate-700 cursor-pointer shrink-0">
                        {uploadingImageTarget === "hero" ? "Đang tải..." : "Tải lên"}
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          disabled={uploadingImageTarget === "hero"}
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            e.target.value = "";
                            void handleWizardImageUpload("hero", f, setLandingHeroImageUrl);
                          }}
                          className="hidden"
                        />
                      </label>
                    </div>
                    {landingHeroImageUrl.trim() && isValidWizardImageUrl(landingHeroImageUrl) && (
                      <div className="mt-2 flex items-center gap-2">
                        <img
                          src={landingHeroImageUrl.trim()}
                          alt="Xem trước banner đầu trang"
                          className="h-12 w-20 object-cover rounded-lg border border-slate-200 bg-slate-50"
                        />
                        <button
                          type="button"
                          onClick={() => setLandingHeroImageUrl("")}
                          className="text-[11px] font-semibold text-rose-600 hover:underline cursor-pointer"
                        >
                          Xoá ảnh
                        </button>
                      </div>
                    )}
                    {step1FieldErrors.landingHeroImageUrl && (
                      <p className="text-[11px] font-medium text-rose-600 mt-1">
                        {step1FieldErrors.landingHeroImageUrl}
                      </p>
                    )}
                  </div>
                  <div className="md:col-span-2">
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Nội dung giới thiệu trên trang sự kiện
                    </label>
                    <textarea
                      rows={2}
                      value={landingAboutHtml}
                      onChange={(e) => setLandingAboutHtml(e.target.value)}
                      placeholder="VD: Điểm nhấn chương trình, quà tặng check-in và lịch đón khách..."
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Đường dẫn nhúng bản đồ
                    </label>
                    <input
                      type="url"
                      value={landingMapEmbedUrl}
                      onChange={(e) => setLandingMapEmbedUrl(e.target.value)}
                      placeholder="VD: https://www.google.com/maps/embed?..."
                      className={`w-full px-3 py-2 text-xs rounded-xl border ${
                        step1FieldErrors.landingMapEmbedUrl
                          ? "border-rose-500 ring-1 ring-rose-500"
                          : "border-slate-200"
                      }`}
                    />
                    {step1FieldErrors.landingMapEmbedUrl && (
                      <p className="text-[11px] font-medium text-rose-600 mt-1">
                        {step1FieldErrors.landingMapEmbedUrl}
                      </p>
                    )}
                  </div>
                </div>

                {/* Agenda Builder */}
                <div className="pt-2 border-t border-slate-100 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-slate-700">Lịch trình sự kiện</span>
                    <button
                      type="button"
                      onClick={() =>
                        setLandingAgenda((prev) => [...prev, { time: "", title: "", description: "" }])
                      }
                      className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-slate-100 text-slate-700 hover:bg-slate-200 cursor-pointer"
                    >
                      + Thêm mốc lịch trình
                    </button>
                  </div>
                  {landingAgenda.map((item, idx) => (
                    <div key={idx} className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center">
                      <input
                        type="text"
                        placeholder="08:30 - 09:00"
                        value={item.time}
                        onChange={(e) => {
                          const next = [...landingAgenda];
                          next[idx] = { ...next[idx], time: e.target.value };
                          setLandingAgenda(next);
                        }}
                        className="md:col-span-3 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200"
                      />
                      <input
                        type="text"
                        placeholder="Tên hoạt động (vd: Đón khách)"
                        value={item.title}
                        onChange={(e) => {
                          const next = [...landingAgenda];
                          next[idx] = { ...next[idx], title: e.target.value };
                          setLandingAgenda(next);
                        }}
                        className="md:col-span-4 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200"
                      />
                      <input
                        type="text"
                        placeholder="Mô tả ngắn (tuỳ chọn)"
                        value={item.description || ""}
                        onChange={(e) => {
                          const next = [...landingAgenda];
                          next[idx] = { ...next[idx], description: e.target.value };
                          setLandingAgenda(next);
                        }}
                        className="md:col-span-4 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setLandingAgenda((prev) => prev.filter((_, itemIdx) => itemIdx !== idx))
                        }
                        className="md:col-span-1 px-2 py-1.5 text-xs font-bold text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                        title="Xoá mốc này"
                      >
                        ✕
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Technical auto-generated summary */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2.5">
                <div className="text-xs font-bold text-slate-900">
                  Thông số kỹ thuật hệ thống tự sinh (không cần tự nhập)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-[11px]">
                  <div className="bg-white rounded-lg border border-slate-200 px-3 py-2">
                    <div className="text-slate-500">Đường dẫn sự kiện (slug)</div>
                    <div className="font-mono font-bold text-slate-900 mt-0.5 truncate">
                      {slug ? `✓ Đã xong: ${slug}` : "✓ Tự sinh khi lưu Bước 1"}
                    </div>
                  </div>
                  <div className="bg-white rounded-lg border border-slate-200 px-3 py-2">
                    <div className="text-slate-500">Tên miền / Link đăng ký</div>
                    <div className="font-mono font-bold text-slate-900 mt-0.5 truncate">
                      {effectivePrimaryDomain
                        ? `✓ ${effectivePrimaryDomain}`
                        : slug
                        ? `✓ /e/${slug}`
                        : "✓ Tự gán subdomain khi lưu"}
                    </div>
                  </div>
                  <div className="bg-white rounded-lg border border-slate-200 px-3 py-2">
                    <div className="text-slate-500">Mã mở màn hình chào</div>
                    <div className="font-semibold text-emerald-800 mt-0.5">
                      {eventId
                        ? hasLcdToken
                          ? "✓ Đã tự sinh & đang hoạt động"
                          : "Đã ngắt kết nối (cấp lại ở Bước 4)"
                        : "✓ Tự sinh tự động khi lưu"}
                    </div>
                  </div>
                </div>
                <div className="pt-1 max-w-xs">
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Ký hiệu đầu mã vé (tối đa 5 ký tự)
                  </label>
                  <input
                    type="text"
                    maxLength={5}
                    placeholder="VD: PCT"
                    value={ticketPrefix}
                    onChange={(e) => setTicketPrefix(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-800 font-mono font-bold"
                  />
                </div>
              </div>
            </div>
          </details>

          {/* Sticky Bottom Action Bar (U4.1) */}
          <div
            data-testid="wizard-sticky-footer-step1"
            className="sticky bottom-0 z-30 bg-white/95 backdrop-blur-xs border-t border-slate-200 px-6 md:px-8 -mx-6 md:-mx-8 -mb-6 md:-mb-8 py-3.5 rounded-b-2xl shadow-[0_-4px_12px_rgba(15,23,42,0.06)] space-y-2"
          >
            {step1Blocker && (
              <div className="text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2">
                Còn thiếu: {step1Blocker}
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] text-slate-500">
                Tiếp theo: chọn những thông tin sale phải điền.
              </p>
              <button
                type="submit"
                disabled={loading || Boolean(step1Blocker)}
                className="px-6 py-2.5 rounded-xl font-bold text-xs text-white shadow-xs cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                style={{ backgroundColor: "#0A2969" }}
              >
                {loading
                  ? "Đang lưu..."
                  : returnToReview
                  ? "Lưu & Quay lại Kiểm tra"
                  : "Lưu & Tiếp tục Bước 2 →"}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* STEP 2: Trường đăng ký, Sàn & Khung giờ */}
      {step === 2 && eventId && (
        <WizardStep2Setup
          eventId={eventId}
          eventStartsAt={startsAt}
          eventEndsAt={endsAt}
          registrationMode={registrationMode}
          setRegistrationMode={setRegistrationMode}
          slotsEnabled={slotsEnabled}
          setSlotsEnabled={setSlotsEnabled}
          companionsEnabled={companionsEnabled}
          setCompanionsEnabled={setCompanionsEnabled}
          allowDuplicatePhone={allowDuplicatePhone}
          setAllowDuplicatePhone={setAllowDuplicatePhone}
          formConfig={formConfig}
          setFormConfig={setFormConfig}
          consentConfig={consentConfig}
          setConsentConfig={setConsentConfig}
          agencies={dbAgencies}
          setAgencies={setDbAgencies}
          attendeeTypes={attendeeTypes}
          setAttendeeTypes={setAttendeeTypes}
          timeSlots={timeSlots}
          setTimeSlots={setTimeSlots}
          confirmImportLater={confirmImportLater}
          setConfirmImportLater={setConfirmImportLater}
          inviteCount={inviteCount}
          setInviteCount={setInviteCount}
          loading={loading}
          returnToReview={returnToReview}
          focusTarget={step2FocusTarget}
          onPrev={() => {
            setStep2FocusTarget(null);
            setReturnToReview(false);
            setStep(1);
          }}
          onSaveAndNext={() => {
            setStep2FocusTarget(null);
            void handleSaveStep2();
          }}
        />
      )}

      {/* STEP 3: Mẫu thiệp & Email & Thông báo */}
      {step === 3 && eventId && (
        <WizardStep3Templates
          eventId={eventId}
          eventName={name}
          location={location}
          eventDateTime={
            startsAt
              ? formatVietnamCompactDateTime(fromVietnamDatetimeLocalInput(startsAt))
              : undefined
          }
          hotline={landingFooterContact.trim() || undefined}
          userRole={userRole}
          isTemplateLocked={isTemplateLocked}
          activeRegistrationCount={activeRegistrationCount}
          selectedTemplateId={selectedTemplateId}
          setSelectedTemplateId={setSelectedTemplateId}
          selectedTemplateKey={selectedTemplateKey}
          setSelectedTemplateKey={setSelectedTemplateKey}
          templateMode={templateMode}
          setTemplateMode={setTemplateMode}
          customBackgroundUrl={customBackgroundUrl}
          setCustomBackgroundUrl={setCustomBackgroundUrl}
          customLayout={customLayout}
          setCustomLayout={setCustomLayout}
          reminder24h={reminder24h}
          setReminder24h={setReminder24h}
          reminder3h={reminder3h}
          setReminder3h={setReminder3h}
          bulkRemindersEnabled={bulkRemindersEnabled}
          dataPushEnabled={dataPushEnabled}
          poweredBy={poweredBy}
          integrationEnabled={integrationEnabled}
          setIntegrationEnabled={setIntegrationEnabled}
          destinationUrl={destinationUrl}
          setDestinationUrl={setDestinationUrl}
          emailCheckStatus={emailCheckStatus}
          setEmailCheckStatus={setEmailCheckStatus}
          loading={loading}
          returnToReview={returnToReview}
          onPrev={() => {
            setReturnToReview(false);
            setStep(2);
          }}
          onSaveAndNext={handleSaveStep3}
          onTemplateChanged={() => {
            if (eventId) void hydrateEvent(eventId);
          }}
        />
      )}

      {/* STEP 4: Màn hình chào & Lễ tân */}
      {step === 4 && (() => {
        const step4Blocker =
          welcomeDuration < 5 || welcomeDuration > 30
            ? "Thời lượng màn chào phải trong khoảng 5 đến 30 giây"
            : eventStatus === "DRAFT" &&
              assignedReceptionistsCount === 0 &&
              !confirmAssignReceptionistLater
            ? "Còn thiếu: gán ít nhất 1 lễ tân hoặc tick xác nhận sẽ gán sau"
            : null;
        const step4ReminderOnly =
          eventStatus !== "DRAFT" &&
          assignedReceptionistsCount === 0 &&
          !confirmAssignReceptionistLater;
        return (
          <div className="bg-white rounded-2xl border border-slate-200 p-6 md:p-8 shadow-xs space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Màn hình chào, Lễ tân & dự phòng ngày sự kiện
                </h2>
                <p className="text-xs text-slate-600 mt-1">
                  Chọn ảnh chào và những gì lễ tân thấy khi quét. Chưa chắc thì cứ để mặc định — vẫn chạy tốt.
                </p>
              </div>
              <WizardExampleBar
                hasExistingData={
                  welcomeDuration !== 10 ||
                  (standbyMessage.trim() !== "" &&
                    standbyMessage.trim() !== "Chào mừng Quý khách đến với sự kiện")
                }
                onApplyExample={() => {
                  const cleanedName = stripBracketPrefixes(name);
                  setWelcomeDuration(10);
                  setStandbyMessage(
                    cleanedName
                      ? `Chào mừng Quý khách đến với ${cleanedName}`
                      : "Chào mừng Quý khách đến với sự kiện"
                  );
                  setWelcomeImageMode(
                    coverImageUrl || landingHeroImageUrl ? "EVENT_COVER" : "NONE"
                  );
                  if (assignedReceptionistsCount === 0) {
                    setConfirmAssignReceptionistLater(true);
                  }
                  setStep4UsingExample(true);
                }}
                disabled={loading}
              />
            </div>

            <WizardExampleBanner
              show={step4UsingExample}
              disabled={loading}
              onClearExample={() => {
                setWelcomeDuration(10);
                setStandbyMessage("");
                setWelcomeImageMode("NONE");
                setWelcomeImageUrl("");
                setStep4UsingExample(false);
              }}
            />

            {/* Ảnh chào trên màn hình lớn (U4.5) */}
            <div
              data-testid="step4-welcome-image-section"
              className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-3"
            >
              <div>
                <div className="text-xs font-bold text-slate-900">
                  Ảnh chào trên màn hình lớn
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Chọn ảnh nền hiển thị trên màn hình sảnh đón khách khi check-in.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {[
                  {
                    value: "EVENT_COVER" as const,
                    title: "Dùng ảnh bìa sự kiện",
                    desc:
                      coverImageUrl || landingHeroImageUrl
                        ? "Lấy ảnh bìa đã đặt ở Bước 1"
                        : "Dùng ảnh Bước 1 (hoặc nền mặc định)",
                  },
                  {
                    value: "CUSTOM" as const,
                    title: "Tải ảnh khác lên",
                    desc: "Chọn ảnh riêng cho màn chào lớn",
                  },
                  {
                    value: "NONE" as const,
                    title: "Không dùng ảnh (chỉ chữ)",
                    desc: "Nền xanh Navy kèm câu chào rõ chữ",
                  },
                ].map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setWelcomeImageMode(opt.value)}
                    className={`text-left p-3 rounded-xl border-2 transition-colors cursor-pointer ${
                      welcomeImageMode === opt.value
                        ? "border-blue-900 bg-white ring-1 ring-blue-200"
                        : "border-slate-200 bg-white/70 hover:border-slate-300"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900">{opt.title}</span>
                      {welcomeImageMode === opt.value && (
                        <span className="text-[10px] font-bold text-blue-900">✓</span>
                      )}
                    </div>
                    <p className="text-[10px] text-slate-500 mt-0.5">{opt.desc}</p>
                  </button>
                ))}
              </div>

              {welcomeImageMode === "CUSTOM" && (
                <div className="space-y-2 pt-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="url"
                      placeholder="https://... hoặc bấm Tải lên"
                      value={welcomeImageUrl}
                      onChange={(e) => setWelcomeImageUrl(e.target.value)}
                      className="flex-1 min-w-[200px] px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white"
                    />
                    <label className="px-3.5 py-2 rounded-xl text-xs font-bold bg-white border border-slate-300 text-slate-800 hover:bg-slate-100 cursor-pointer shrink-0">
                      {uploadingImageTarget === "lcdWelcome" ? "Đang tải..." : "Tải lên"}
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        disabled={uploadingImageTarget === "lcdWelcome"}
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          void handleWizardImageUpload("lcdWelcome", f, (url) => {
                            setWelcomeImageUrl(url);
                            setWelcomeImageMode("CUSTOM");
                          });
                          e.target.value = "";
                        }}
                      />
                    </label>
                  </div>
                  {imageUploadError && (
                    <p className="text-[11px] font-medium text-rose-700">{imageUploadError}</p>
                  )}
                </div>
              )}

              {/* Live miniature welcome preview */}
              <div
                data-testid="step4-welcome-image-preview"
                className="rounded-xl border border-slate-200 overflow-hidden bg-slate-900 text-white p-4 relative min-h-[112px] flex flex-col justify-between"
                style={{ backgroundColor: "#0A2969" }}
              >
                {welcomeImageMode === "EVENT_COVER" &&
                  isValidWizardImageUrl(coverImageUrl || landingHeroImageUrl) && (
                    <img
                      src={coverImageUrl || landingHeroImageUrl}
                      alt="Xem trước ảnh chào sự kiện"
                      className="absolute inset-0 w-full h-full object-cover opacity-35"
                    />
                  )}
                {welcomeImageMode === "CUSTOM" &&
                  isValidWizardImageUrl(welcomeImageUrl) && (
                    <img
                      src={welcomeImageUrl}
                      alt="Xem trước ảnh chào tuỳ chỉnh"
                      className="absolute inset-0 w-full h-full object-cover opacity-35"
                    />
                  )}
                <div className="relative z-10 flex items-center justify-between text-[10px] uppercase tracking-wider text-cyan-200 font-bold">
                  <span>Xem trước màn hình chào</span>
                  <span>
                    {welcomeImageMode === "NONE"
                      ? "Chỉ chữ"
                      : welcomeImageMode === "CUSTOM"
                      ? "Ảnh riêng"
                      : "Ảnh bìa sự kiện"}
                  </span>
                </div>
                <div className="relative z-10 pt-2">
                  <div className="text-sm font-bold leading-snug">
                    {stripBracketPrefixes(standbyMessage) ||
                      (stripBracketPrefixes(name)
                        ? `Chào mừng Quý khách đến với ${stripBracketPrefixes(name)}`
                        : "Chào mừng Quý khách đến với sự kiện")}
                  </div>
                  <div className="text-[11px] text-slate-200 mt-1">
                    Khách mẫu: <strong>Nguyễn Văn A</strong> • Thời lượng hiện {welcomeDuration} giây
                  </div>
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Thời lượng hiện lời chào trên màn hình lớn (5–30 giây)
                <FieldHelpButton text="Màn hình lớn tại sảnh sẽ hiển thị tên khách vừa check-in trong từng này giây rồi tự quay về màn chờ." />
              </label>
              <div className="flex items-center space-x-3">
                <input
                  type="range"
                  min={5}
                  max={30}
                  value={welcomeDuration}
                  onChange={(e) => setWelcomeDuration(Number(e.target.value))}
                  className="w-64"
                />
                <span className="text-xs font-bold text-slate-800">{welcomeDuration} giây</span>
              </div>
              <p className="text-[11px] text-slate-500 mt-1">
                Mặc định 10 giây — hết thời gian màn hình tự quay về màn chờ để đón khách tiếp theo.
              </p>
            </div>

            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                <label className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700">
                  <span>Câu chào trên màn hình chờ</span>
                  <ExampleFieldBadge show={step4UsingExample} />
                </label>
                {name.trim() && (
                  <button
                    type="button"
                    onClick={() => {
                      const cleaned = stripBracketPrefixes(name);
                      setStandbyMessage(
                        cleaned
                          ? `Chào mừng Quý khách đến với ${cleaned}`
                          : "Chào mừng Quý khách đến với sự kiện"
                      );
                    }}
                    className="text-[11px] font-bold text-blue-900 hover:underline cursor-pointer"
                  >
                    Tạo câu chào theo tên sự kiện
                  </button>
                )}
              </div>
              <input
                type="text"
                placeholder="VD: Chào mừng Quý khách đến với sự kiện"
                value={standbyMessage}
                onChange={(e) => setStandbyMessage(e.target.value)}
                className="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-200"
              />
              {stripBracketPrefixes(name) !== name.trim() && name.trim() !== "" && (
                <p className="text-[11px] text-amber-800 mt-1">
                  Khi tạo câu chào tự động, hệ thống tự bỏ tiền tố trong ngoặc vuông (như{" "}
                  <code>[TEST]</code>, <code>[MẪU]</code>) nhưng giữ nguyên tên sự kiện trong dữ liệu.
                </p>
              )}
              <p className="text-[11px] text-slate-500 mt-1">
                Hiện ở màn hình chờ khi chưa có lượt khách mới vừa quét mã.
              </p>
              <div className="flex flex-wrap gap-4 text-xs pt-2.5">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showStandbyStats}
                    onChange={(e) => setShowStandbyStats(e.target.checked)}
                  />
                  <span>Hiển thị tổng đã đăng ký / đã check-in trên màn hình chờ</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showRecentCheckins}
                    onChange={(e) => setShowRecentCheckins(e.target.checked)}
                  />
                  <span>Hiển thị danh sách 3–5 người vừa check-in trên màn hình chờ</span>
                </label>
              </div>
            </div>

            {/* Receptionist Assignment Status (step 4) */}
            <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2.5">
              {assignedReceptionistsCount === 0 ? (
                <div data-testid="step4-receptionist-empty" className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-bold text-slate-900">
                        Chưa có tài khoản lễ tân
                      </div>
                      <div className="text-[11px] text-slate-600 mt-0.5">
                        Chưa có tài khoản lễ tân nào được gán để quét vé ngày sự kiện. Bạn có thể tạo tài khoản lễ tân ngay hoặc tick xác nhận để gán sau.
                      </div>
                    </div>
                    <Link
                      href="/admin/users"
                      target="_blank"
                      className="px-3.5 py-2 rounded-lg text-xs font-bold text-white shrink-0 hover:opacity-95"
                      style={{ backgroundColor: "#0A2969" }}
                    >
                      Tạo tài khoản lễ tân ↗
                    </Link>
                  </div>
                  <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer pt-1">
                    <input
                      type="checkbox"
                      checked={confirmAssignReceptionistLater}
                      onChange={(e) => setConfirmAssignReceptionistLater(e.target.checked)}
                    />
                    <span>Tôi sẽ gán tài khoản lễ tân sau</span>
                  </label>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-slate-900">
                      Tài khoản lễ tân phụ trách quét vé
                    </div>
                    <div className="text-[11px] text-slate-600 mt-0.5">
                      Đã gán {assignedReceptionistsCount} tài khoản lễ tân vào sự kiện này.
                    </div>
                  </div>
                  <Link
                    href="/admin/users"
                    target="_blank"
                    className="px-3 py-1.5 rounded-lg text-xs font-bold bg-white border border-slate-200 text-slate-800 hover:bg-slate-100"
                  >
                    Quản lý & Gán lễ tân ↗
                  </Link>
                </div>
              )}
            </div>

            {/* Mã mở màn hình chào (§10.2, §10.3 Bước 4, API #38 — không dùng từ token) */}
            {eventId && (
              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-slate-900">
                      Mã mở màn hình chào
                    </div>
                    <div className="text-[11px] text-slate-600 mt-0.5">
                      {hasLcdToken
                        ? "Đã có mã mở màn hình chào đang hoạt động (chỉ hiển thị 1 lần lúc cấp mới). Dùng nút «Mở màn chào» ở thanh trên để mở ngay."
                        : "Đã ngắt kết nối hoặc chưa cấp mã mở màn hình chào cho màn hình ngoài — hãy cấp link mới nếu hiển thị trên thiết bị riêng."}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {userRole === "ADMIN" && (
                      <button
                        type="button"
                        disabled={lcdBusy}
                        onClick={() => {
                          if (hasLcdToken) {
                            setLcdRevokeConfirmOpen(false);
                            rotateModalOpenedAtRef.current = Date.now();
                            setLcdRotateConfirmOpen(true);
                          } else {
                            void handleIssueOrRotateLcdToken(true);
                          }
                        }}
                        className="px-3 py-1.5 rounded-lg text-xs font-bold border border-slate-300 bg-white text-slate-800 hover:bg-slate-100 cursor-pointer disabled:opacity-50"
                      >
                        {lcdBusy
                          ? "Đang tạo..."
                          : hasLcdToken
                          ? "Tạo link màn chào mới"
                          : "Cấp link màn chào"}
                      </button>
                    )}
                  </div>
                </div>

                {/* Hộp xác nhận 2 bước khi tạo link màn chào mới */}
                {lcdRotateConfirmOpen && (
                  <div
                    role="alertdialog"
                    aria-label="Xác nhận tạo link màn chào mới"
                    className="bg-amber-50 border border-amber-300 rounded-xl p-3.5 space-y-2.5 text-xs text-amber-950"
                  >
                    <p className="font-medium leading-relaxed">
                      {"Link màn chào đang dùng sẽ ngừng hoạt động ngay — TV/màn hình đang mở bằng link cũ sẽ hiện 'Sai token hiển thị'. Bạn có chắc muốn tạo link mới không?"}
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={lcdBusy}
                        onClick={() => void handleIssueOrRotateLcdToken(true)}
                        className="px-3.5 py-1.5 rounded-lg text-xs font-bold bg-rose-600 text-white hover:bg-rose-700 cursor-pointer disabled:opacity-50"
                      >
                        {lcdBusy ? "Đang tạo..." : "Tạo link mới"}
                      </button>
                      <button
                        type="button"
                        disabled={lcdBusy}
                        onClick={() => setLcdRotateConfirmOpen(false)}
                        className="px-3.5 py-1.5 rounded-lg text-xs font-bold bg-white border border-slate-300 text-slate-700 hover:bg-slate-100 cursor-pointer"
                      >
                        Giữ link cũ
                      </button>
                    </div>
                  </div>
                )}

                {/* Nút Ngắt kết nối đặt riêng 1 hàng độc lập + hộp xác nhận riêng (§10.2, BT-29) */}
                {userRole === "ADMIN" && hasLcdToken && (
                  <div
                    data-testid="lcd-disconnect-row"
                    className="pt-2.5 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-2"
                  >
                    <span className="text-[11px] text-slate-500">
                      Thu hồi kết nối hiện tại để dừng mọi TV đang mở bằng mã cũ:
                    </span>
                    <button
                      type="button"
                      disabled={lcdBusy}
                      onClick={() => {
                        setLcdRotateConfirmOpen(false);
                        setLcdRevokeConfirmOpen(true);
                      }}
                      className="px-3 py-1.5 rounded-lg text-xs font-bold border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 cursor-pointer disabled:opacity-50"
                    >
                      Ngắt kết nối
                    </button>
                  </div>
                )}

                {/* Hộp xác nhận riêng cho Ngắt kết nối */}
                {lcdRevokeConfirmOpen && (
                  <div
                    role="alertdialog"
                    aria-label="Xác nhận ngắt kết nối màn chào"
                    className="bg-rose-50 border border-rose-200 rounded-xl p-3.5 space-y-2.5 text-xs text-rose-950"
                  >
                    <p className="font-medium leading-relaxed">
                      Ngắt kết nối sẽ làm mọi TV/màn hình chào đang mở ngừng hiển thị ngay cho tới khi cấp lại link mới.
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={lcdBusy}
                        onClick={handleRevokeLcdToken}
                        className="px-3.5 py-1.5 rounded-lg text-xs font-bold bg-rose-600 text-white hover:bg-rose-700 cursor-pointer disabled:opacity-50"
                      >
                        {lcdBusy ? "Đang ngắt..." : "Xác nhận ngắt kết nối"}
                      </button>
                      <button
                        type="button"
                        disabled={lcdBusy}
                        onClick={() => setLcdRevokeConfirmOpen(false)}
                        className="px-3.5 py-1.5 rounded-lg text-xs font-bold bg-white border border-slate-300 text-slate-700 hover:bg-slate-100 cursor-pointer"
                      >
                        Huỷ
                      </button>
                    </div>
                  </div>
                )}

                {issuedLcdUrl && (
                  <div className="bg-white border border-emerald-200 rounded-xl p-3 space-y-2">
                    <div className="text-[11px] font-bold text-emerald-800">
                      Link mở màn hình chào mới cho TV ngoài (chỉ hiển thị 1 lần lúc tạo — hãy sao chép ngay):
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="flex-1 min-w-0 truncate font-mono text-[11px] text-slate-800 bg-slate-50 px-2.5 py-1.5 rounded-lg border border-slate-200">
                        {issuedLcdUrl}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(issuedLcdUrl);
                          setCopiedLcdUrl(true);
                          setTimeout(() => setCopiedLcdUrl(false), 2500);
                        }}
                        className="px-3 py-1.5 rounded-lg text-xs font-bold bg-slate-800 text-white cursor-pointer shrink-0"
                      >
                        {copiedLcdUrl ? "✓ Đã sao chép" : "Sao chép"}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Backup Offline Guidance (§25.10) */}
            <div className="p-4 rounded-xl border border-amber-200 bg-amber-50/50 space-y-2">
              <span className="block text-xs font-bold text-amber-900">
                Dự phòng khi mất mạng ngày sự kiện
              </span>
              <p className="text-[11px] text-amber-800 leading-relaxed">
                Tải trước danh sách in theo từng Sàn và chuẩn bị sẵn một đường 4G riêng cho máy quầy để đón khách liên tục khi wifi hội trường quá tải.
              </p>
              {eventId && (
                <div className="pt-2 flex flex-wrap gap-2">
                  <a
                    href={`/api/admin/events/${eventId}/fallback-list?groupBy=agency&format=print`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center px-3 py-1.5 rounded-lg text-xs font-bold bg-white text-slate-800 border border-slate-200 shadow-xs hover:bg-slate-50"
                  >
                    📄 Xem bản in danh sách dự phòng theo Sàn
                  </a>
                  <a
                    href={`/api/admin/events/${eventId}/fallback-list?groupBy=agency&format=xlsx`}
                    download
                    className="inline-flex items-center px-3 py-1.5 rounded-lg text-xs font-bold bg-white text-slate-800 border border-slate-200 shadow-xs hover:bg-slate-50"
                  >
                    📊 Tải Excel dự phòng (.xlsx)
                  </a>
                </div>
              )}
            </div>

            <div
              data-testid="wizard-sticky-footer-step4"
              className="sticky bottom-0 z-30 -mx-6 -mb-6 md:-mx-8 md:-mb-8 px-6 md:px-8 py-4 bg-white/95 backdrop-blur-sm border-t border-slate-200 rounded-b-2xl space-y-2"
            >
              {step4Blocker && (
                <div className="text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2">
                  {step4Blocker}
                </div>
              )}
              {!step4Blocker && step4ReminderOnly && (
                <div className="text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2">
                  Nhắc nhẹ: Sự kiện chưa có tài khoản lễ tân nào — nhớ gán tại Người dùng trước giờ đón khách.
                </div>
              )}
              <p className="text-[11px] text-slate-500 text-right">
                Tiếp theo: kiểm tra lại tất cả rồi mở đăng ký.
              </p>
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => {
                    setReturnToReview(false);
                    setStep(3);
                  }}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  ← Quay lại Bước 3
                </button>
                <button
                  type="button"
                  onClick={handleSaveStep4}
                  disabled={loading || Boolean(step4Blocker)}
                  className="px-6 py-2.5 rounded-xl font-bold text-xs text-white shadow-xs cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  style={{ backgroundColor: "#0A2969" }}
                >
                  {loading
                    ? "Đang lưu..."
                    : returnToReview
                    ? "Lưu & Quay lại Kiểm tra"
                    : "Lưu & Tiếp tục Bước 5 →"}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* STEP 5: Màn "Kiểm tra lại tất cả" + Chạy thử 1 lượt & Mở đăng ký (§10.3, §18.15) */}
      {step === 5 && (() => {
        const activeAgenciesCount = dbAgencies.filter((a) => a.isActive).length;
        const activeSlotsCount = timeSlots.filter((s) => s.isActive).length;
        const enabledFieldsLabels = [
          "Họ tên",
          "Số điện thoại",
          "Email",
          "Sàn phân phối",
          "Ảnh đại diện khách mời",
          ...(formConfig.requireSaleCode ? ["Mã Sale"] : []),
          ...(formConfig.customFields || [])
            .filter((f) => f.enabled !== false)
            .map((f) => f.label),
        ];

        const presetLabel =
          presetKey === "LE_MO_BAN"
            ? "Lễ mở bán"
            : presetKey === "THAM_QUAN_NHA_MAU"
            ? "Tham quan nhà mẫu"
            : "Sự kiện mở";
        const regModeLabel =
          registrationMode === "OPEN"
            ? "Mở tự do (có vé ngay)"
            : registrationMode === "APPROVAL"
            ? "Ban tổ chức duyệt mới phát vé"
            : "Theo danh sách mời";

        const missing1: string[] = [];
        if (step1FieldErrors.name) missing1.push(step1FieldErrors.name);
        if (step1FieldErrors.startsAt) missing1.push(step1FieldErrors.startsAt);
        if (step1FieldErrors.endsAt) missing1.push(step1FieldErrors.endsAt);
        if (step1FieldErrors.location) missing1.push(step1FieldErrors.location);
        if (step1FieldErrors.capacity) missing1.push(step1FieldErrors.capacity);
        if (step1FieldErrors.coverImageUrl) missing1.push(step1FieldErrors.coverImageUrl);
        if (step1FieldErrors.brandLogoUrl) missing1.push(step1FieldErrors.brandLogoUrl);
        if (step1FieldErrors.brandPrimaryColor) missing1.push(step1FieldErrors.brandPrimaryColor);
        if (step1FieldErrors.brandSecondaryColor) missing1.push(step1FieldErrors.brandSecondaryColor);

        const missing2: string[] = [];
        if (activeAgenciesCount === 0) missing2.push("Chưa có Sàn nào đang hoạt động");
        if (slotsEnabled && activeSlotsCount === 0) {
          missing2.push("Đang bật khung giờ nhưng chưa có khung giờ hoạt động");
        }
        if (registrationMode === "INVITE_ONLY" && inviteCount === 0 && !confirmImportLater) {
          missing2.push("Chưa nhập danh sách mời Excel hoặc chưa tick sẽ nhập sau");
        }

        const missing3: string[] = [];
        if (emailCheckStatus === "NONE") {
          missing3.push("Chưa gửi thử email hoặc xác nhận bỏ qua kiểm tra Email");
        }
        if (
          dataPushEnabled &&
          integrationEnabled &&
          (!destinationUrl.trim() || !/^https:\/\//i.test(destinationUrl.trim()))
        ) {
          missing3.push("Địa chỉ đẩy dữ liệu ngoài chưa hợp lệ");
        }

        const missing4: string[] = [];
        if (welcomeDuration < 5 || welcomeDuration > 30) {
          missing4.push("Thời lượng màn chào phải từ 5 đến 30 giây");
        }
        if (assignedReceptionistsCount === 0 && !confirmAssignReceptionistLater) {
          missing4.push("Chưa gán tài khoản lễ tân hoặc chưa tick sẽ gán sau");
        }

        const card1Issue = missing1.length > 0;
        const card2Issue = missing2.length > 0;
        const card3Issue = missing3.length > 0;
        const card4Issue = missing4.length > 0;

        const allMissingItems = [
          ...missing1.map((text) => ({ stepNum: 1, text })),
          ...missing2.map((text) => ({ stepNum: 2, text })),
          ...missing3.map((text) => ({ stepNum: 3, text })),
          ...missing4.map((text) => ({ stepNum: 4, text })),
        ];
        const hasAnyReviewIssue = allMissingItems.length > 0;

        const goEditFromReview = (
          targetStep: number,
          focusSection?: string,
          focusFieldKey?: string
        ) => {
          setJustPublishedInSession(false);
          setReturnToReview(true);
          if (targetStep === 2 && focusSection) {
            setStep2FocusTarget({ section: focusSection, fieldKey: focusFieldKey });
          } else {
            setStep2FocusTarget(null);
          }
          setStep(targetStep);
        };

        const stepStates = dryRunRunning
          ? {
              registration: "RUNNING" as const,
              email: "NOT_RUN" as const,
              checkin: "NOT_RUN" as const,
              lcd: "NOT_RUN" as const,
            }
          : dryRunResult?.stepStates || {
              registration: dryRunResult?.checks.registration ? ("PASS" as const) : ("FAIL" as const),
              email: !dryRunResult?.checks.registration
                ? ("NOT_RUN" as const)
                : dryRunResult?.checks.email
                ? ("PASS" as const)
                : ("FAIL" as const),
              checkin:
                !dryRunResult?.checks.registration || !dryRunResult?.checks.email
                  ? ("NOT_RUN" as const)
                  : dryRunResult?.checks.checkin
                  ? ("PASS" as const)
                  : ("FAIL" as const),
              lcd:
                !dryRunResult?.checks.registration ||
                !dryRunResult?.checks.email ||
                !dryRunResult?.checks.checkin
                  ? ("NOT_RUN" as const)
                  : dryRunResult?.checks.lcd
                  ? ("PASS" as const)
                  : ("FAIL" as const),
            };

        const renderStepStateLabel = (
          st: "RUNNING" | "PASS" | "FAIL" | "NOT_RUN",
          extra?: string
        ) => {
          if (st === "RUNNING") return "Đang chạy";
          if (st === "PASS") return `Đạt${extra || ""}`;
          if (st === "NOT_RUN") return "Chưa chạy";
          return "Chưa đạt";
        };

        const renderStepStatePill = (st: "RUNNING" | "PASS" | "FAIL" | "NOT_RUN") => {
          if (st === "RUNNING") {
            return (
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800">
                Đang chạy
              </span>
            );
          }
          if (st === "PASS") {
            return (
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                ✓ Đạt
              </span>
            );
          }
          if (st === "FAIL") {
            return (
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800">
                ✕ Chưa đạt
              </span>
            );
          }
          return (
            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-500">
              Chưa chạy
            </span>
          );
        };

        const templateDisplayName =
          templateMode === "CUSTOM_IMAGE"
            ? "Mẫu thiệp tự tải lên"
            : getSystemTemplateByKey(selectedTemplateKey)?.name || "Navy sang trọng";

        const reminderSummary =
          reminder24h && reminder3h
            ? "Tự động nhắc trước 24 giờ và 3 giờ"
            : reminder24h
            ? "Tự động nhắc trước 24 giờ"
            : reminder3h
            ? "Tự động nhắc trước 3 giờ"
            : "Tắt tự động (gửi tay khi cần)";

        const reviewCards = [
          {
            stepNum: 1,
            title: "Bước 1 — Thông tin sự kiện",
            needsReview: card1Issue,
            missing: missing1,
            lines: [
              `Tên: ${name.trim() || "Chưa nhập"} (${presetLabel})`,
              `Thời gian: ${
                startsAt && endsAt
                  ? `${formatVietnamCompactDateTime(fromVietnamDatetimeLocalInput(startsAt))} – ${formatVietnamCompactDateTime(fromVietnamDatetimeLocalInput(endsAt))}`
                  : "Chưa chọn đủ ngày giờ"
              }`,
              `Địa điểm: ${location.trim() || "Chưa nhập"} • Sức chứa: ${
                capacity ? `${capacity} người` : "Không giới hạn"
              }`,
            ],
          },
          {
            stepNum: 2,
            title: "Bước 2 — Trường đăng ký & Khách mời",
            needsReview: card2Issue,
            missing: missing2,
            lines: [
              `Cách đăng ký: ${regModeLabel}`,
              `Trường đang bật: ${enabledFieldsLabels.join(", ")}`,
              `Sàn hoạt động: ${activeAgenciesCount} • Khung giờ: ${
                slotsEnabled ? `${activeSlotsCount} khung` : "Tắt"
              } • Đi cùng: ${companionsEnabled ? "Bật" : "Tắt"}`,
            ],
          },
          {
            stepNum: 3,
            title: "Bước 3 — Thiệp mời & Nhắc lịch",
            needsReview: card3Issue,
            missing: missing3,
            lines: [
              `Mẫu thiệp: ${templateDisplayName}`,
              `Kiểm tra Email: ${
                emailCheckStatus === "TESTED"
                  ? "Đã gửi thử thành công"
                  : emailCheckStatus === "SKIPPED"
                  ? "Đã bỏ qua (dùng cấu hình hiện tại)"
                  : "Chưa gửi thử hoặc bỏ qua"
              }`,
              `Nhắc lịch: ${reminderSummary} • Đẩy ngoài: ${
                integrationEnabled ? `Đang bật (${destinationUrl || "chưa có link"})` : "Tắt"
              }`,
            ],
          },
          {
            stepNum: 4,
            title: "Bước 4 — Màn hình chào & Lễ tân",
            needsReview: card4Issue,
            missing: missing4,
            lines: [
              `Thời lượng màn chào: ${welcomeDuration} giây`,
              `Câu chào màn chờ: ${standbyMessage || "Mặc định"}`,
              `Lễ tân phụ trách: ${
                assignedReceptionistsCount > 0
                  ? `${assignedReceptionistsCount} tài khoản đã gán`
                  : confirmAssignReceptionistLater
                  ? "Đã xác nhận sẽ gán sau"
                  : "Chưa gán lễ tân"
              }`,
            ],
          },
        ];

        const saleInviteMessage = `Kính mời anh/chị đăng ký tham dự ${name} qua liên kết: ${publicUrl}`;

        return (
          <div className="bg-white rounded-2xl border border-slate-200 p-6 md:p-8 shadow-xs space-y-6">
            <div>
              <h2 className="text-lg font-bold text-slate-900">Kiểm tra lại tất cả & Mở đăng ký</h2>
              <p className="text-xs text-slate-600 mt-1">
                Xem lại tất cả 1 lượt rồi bấm Mở đăng ký. Sai chỗ nào bấm Sửa ngay tại đó.
              </p>
            </div>

            {!justPublishedInSession ? (
              <>
                {allMissingItems.length > 0 && (
                  <div
                    data-testid="step5-missing-list"
                    className="rounded-xl border border-amber-300 bg-amber-50 p-4 space-y-2 text-xs text-amber-950"
                  >
                    <div className="font-bold">
                      Còn thiếu ({allMissingItems.length} mục cần hoàn tất trước khi mở đăng ký):
                    </div>
                    <ul className="space-y-1.5">
                      {allMissingItems.map((item, idx) => (
                        <li key={`${item.stepNum}-${idx}`} className="flex flex-wrap items-center justify-between gap-2">
                          <span>
                            • <strong>Bước {item.stepNum}:</strong> {item.text}
                          </span>
                          <button
                            type="button"
                            onClick={() => goEditFromReview(item.stepNum)}
                            className="px-2.5 py-0.5 rounded-lg text-[11px] font-bold bg-white border border-amber-300 text-amber-900 hover:bg-amber-100 cursor-pointer"
                          >
                            Sửa Bước {item.stepNum}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* 4 Summary Cards ("Kiểm tra lại tất cả", §10.3 & §18.15) */}
                <div className="space-y-3">
                  <div className="text-xs font-bold text-slate-800">
                    Tóm tắt 4 bước đã thiết lập
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {reviewCards.map((card) => (
                      <div
                        key={card.stepNum}
                        className={`rounded-xl border p-4 space-y-2 ${
                          card.needsReview
                            ? "border-amber-400 bg-amber-50/50"
                            : "border-slate-200 bg-slate-50/50"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="text-xs font-bold text-slate-900">{card.title}</div>
                            {card.needsReview && (
                              <span className="inline-block mt-1 px-2 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-bold">
                                Cần xem lại
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => goEditFromReview(card.stepNum)}
                            className="px-3.5 py-1.5 rounded-lg text-[11px] font-bold bg-blue-50 border border-blue-300 text-blue-950 hover:bg-blue-100 cursor-pointer shrink-0 shadow-2xs"
                          >
                            Sửa
                          </button>
                        </div>
                        <ul className="space-y-1 text-[11px] text-slate-600">
                          {card.lines.map((line, i) => (
                            <li key={i} className="truncate" title={line}>
                              • {line}
                            </li>
                          ))}
                        </ul>
                        {card.missing.length > 0 && (
                          <div className="pt-1.5 border-t border-amber-200/80 space-y-0.5 text-[11px] font-semibold text-amber-900">
                            {card.missing.map((m, idx) => (
                              <div key={idx}>Còn thiếu: {m}</div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Dry-Run Progress & Feedback Area (§18.8, §18.11, §18.15) */}
                <div className="p-5 rounded-2xl border border-slate-200 bg-slate-50/60 text-center space-y-4">
                  <div className="max-w-xl mx-auto space-y-1.5">
                    <h3 className="text-sm font-bold text-slate-900">
                      Kiểm tra trước khi mở đăng ký
                    </h3>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Chạy thử 1 lượt để kiểm tra form đăng ký, email thiệp và quét vé hoạt động đúng — chỉ mất ~1 phút. Dữ liệu thử được đánh dấu riêng, không tính vào số liệu thật.
                    </p>
                    {hasAnyReviewIssue && (
                      <p className="text-[11px] text-amber-800 pt-1">
                        Vui lòng bấm <strong>Sửa</strong> ở mục có nhãn &ldquo;Cần xem lại&rdquo; trước khi chạy thử.
                      </p>
                    )}
                  </div>

                  {/* 4-step status pills while running or after run (strictly Đang chạy / Đạt / Chưa đạt / Chưa chạy) */}
                  {(dryRunRunning || dryRunResult) && (
                    <div className="max-w-lg mx-auto grid grid-cols-2 sm:grid-cols-4 gap-2 text-left">
                      {[
                        { key: "reg", label: "1. Tạo vé", state: stepStates.registration },
                        { key: "email", label: "2. Gửi email", state: stepStates.email },
                        { key: "checkin", label: "3. Quét vé", state: stepStates.checkin },
                        { key: "lcd", label: "4. Màn chào", state: stepStates.lcd },
                      ].map((item) => (
                        <div
                          key={item.key}
                          className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 flex flex-col gap-1"
                        >
                          <span className="text-[11px] font-semibold text-slate-700">
                            {item.label}
                          </span>
                          <div>{renderStepStatePill(item.state)}</div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Dry Run Result Feedback (3-part error panel + collapsible technical details) */}
                  {dryRunResult && (
                    <div
                      role="status"
                      aria-live="polite"
                      className={`p-4 rounded-xl border text-xs text-left max-w-lg mx-auto space-y-3 ${
                        dryRunResult.ready
                          ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                          : "bg-rose-50 border-rose-200 text-rose-900"
                      }`}
                    >
                      {dryRunResult.ready ? (
                        <div className="flex items-start gap-2 font-semibold leading-relaxed">
                          <span className="text-base shrink-0">✓</span>
                          <span>{dryRunResult.message}</span>
                        </div>
                      ) : (
                        <div className="space-y-2.5">
                          {/* Phần 1: 1 câu chuyện gì xảy ra */}
                          <p className="font-semibold leading-relaxed text-rose-950">
                            {dryRunResult.errorPanel?.happened || dryRunResult.message}
                          </p>

                          {/* Phần 2: 1 câu bạn cần làm gì */}
                          {dryRunResult.errorPanel?.actionNeeded && (
                            <p className="leading-relaxed text-rose-900">
                              {dryRunResult.errorPanel.actionNeeded}
                            </p>
                          )}

                          {/* Phần 3: Đúng 1 nút tới đúng chỗ sửa / Chạy thử lại */}
                          {(() => {
                            const action = dryRunResult.errorPanel?.action || dryRunResult.fixAction;
                            if (!action) return null;
                            if (action.kind === "retry") {
                              return (
                                <div>
                                  <button
                                    type="button"
                                    onClick={handleDryRun}
                                    disabled={dryRunRunning || loading}
                                    className="px-3.5 py-1.5 rounded-lg text-xs font-bold text-white cursor-pointer disabled:opacity-50"
                                    style={{ backgroundColor: "#0A2969" }}
                                  >
                                    {action.label}
                                  </button>
                                </div>
                              );
                            }
                            if (action.kind === "link" && action.href) {
                              return (
                                <div>
                                  <Link
                                    href={action.href}
                                    target="_blank"
                                    className="inline-block px-3.5 py-1.5 rounded-lg text-xs font-bold text-white"
                                    style={{ backgroundColor: "#0A2969" }}
                                  >
                                    {action.label}
                                  </Link>
                                </div>
                              );
                            }
                            if (action.step) {
                              return (
                                <div>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      goEditFromReview(
                                        action.step!,
                                        action.focusSection,
                                        action.focusFieldKey
                                      )
                                    }
                                    className="px-3.5 py-1.5 rounded-lg text-xs font-bold text-white cursor-pointer"
                                    style={{ backgroundColor: "#0A2969" }}
                                  >
                                    {action.label}
                                  </button>
                                </div>
                              );
                            }
                            return null;
                          })()}
                        </div>
                      )}

                      {/* Mục thu gọn dành riêng cho mã lỗi & thông số kỹ thuật */}
                      <details className="pt-2 border-t border-slate-200/70 text-[11px]">
                        <summary className="cursor-pointer font-semibold text-slate-700">
                          Chi tiết kỹ thuật
                        </summary>
                        <div className="space-y-1.5 mt-2 text-slate-700">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                            <div>
                              1. Tạo vé đăng ký thử:{" "}
                              <strong>{renderStepStateLabel(stepStates.registration)}</strong>
                            </div>
                            <div>
                              2. Gửi email thử:{" "}
                              <strong>
                                {renderStepStateLabel(
                                  stepStates.email,
                                  dryRunResult.metrics?.emailLogStatus
                                    ? ` (${dryRunResult.metrics.emailLogStatus})`
                                    : ""
                                )}
                              </strong>
                            </div>
                            <div>
                              3. Quét vé tại quầy:{" "}
                              <strong>{renderStepStateLabel(stepStates.checkin)}</strong>
                            </div>
                            <div>
                              4. Màn hình chào ≤2s:{" "}
                              <strong>
                                {renderStepStateLabel(
                                  stepStates.lcd,
                                  dryRunResult.metrics?.lcdElapsedMs != null
                                    ? ` (${dryRunResult.metrics.lcdElapsedMs}ms)`
                                    : ""
                                )}
                              </strong>
                            </div>
                          </div>
                          {dryRunResult.details && (
                            <div className="font-mono text-[10px] text-slate-600 bg-white/80 rounded p-2 border border-slate-200 break-all">
                              {dryRunResult.details}
                            </div>
                          )}
                        </div>
                      </details>
                    </div>
                  )}
                </div>

                {/* Sticky Action Footer: Quay lại + Cụm Chạy thử 1 lượt & Mở đăng ký (U4.1 & U4.6) */}
                <div
                  data-testid="wizard-sticky-footer-step5"
                  className="sticky bottom-0 z-30 -mx-6 -mb-6 md:-mx-8 md:-mb-8 px-6 md:px-8 py-4 bg-white/95 backdrop-blur-sm border-t border-slate-200 rounded-b-2xl space-y-2.5"
                >
                  {eventStatus === "OPEN" ? (
                    <div className="w-full rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="text-xs text-emerald-950 space-y-1">
                        <div className="font-bold">Sự kiện đang mở đăng ký</div>
                        {publicUrl && (
                          <div className="font-mono text-[11px] text-slate-700 break-all">
                            {publicUrl}
                          </div>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={handleDryRun}
                          disabled={dryRunRunning || loading || hasAnyReviewIssue}
                          className="px-4 py-2 rounded-xl font-bold text-xs text-white shadow-xs hover:opacity-95 transition-opacity cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                          style={{ backgroundColor: "#0A2969" }}
                        >
                          {dryRunRunning
                            ? "Đang chạy thử 1 lượt…"
                            : dryRunResult && !dryRunResult.ready
                            ? "Chạy thử lại"
                            : "⚡ Chạy thử 1 lượt"}
                        </button>
                        {publicUrl && (
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard?.writeText(publicUrl);
                              setCopiedPublicUrl(true);
                              setTimeout(() => setCopiedPublicUrl(false), 2500);
                            }}
                            className="px-3.5 py-2 rounded-xl text-xs font-bold text-white cursor-pointer"
                            style={{ backgroundColor: "#0A2969" }}
                          >
                            {copiedPublicUrl ? "✓ Đã sao chép link" : "Sao chép link"}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setJustPublishedInSession(true)}
                          className="px-3.5 py-2 rounded-xl text-xs font-bold bg-white border border-emerald-300 text-emerald-900 hover:bg-emerald-100 cursor-pointer"
                        >
                          Xem màn hình chia sẻ cho Sale
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <button
                          type="button"
                          onClick={() => {
                            setReturnToReview(false);
                            setStep(4);
                          }}
                          className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
                        >
                          ← Quay lại Bước 4
                        </button>
                        <div
                          data-testid="step5-primary-actions"
                          className="flex flex-wrap items-center justify-end gap-2.5"
                        >
                          <button
                            type="button"
                            onClick={handleDryRun}
                            disabled={dryRunRunning || loading || hasAnyReviewIssue}
                            className="px-5 py-2.5 rounded-xl font-bold text-xs text-white shadow-sm hover:opacity-95 transition-opacity cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                            style={{ backgroundColor: "#0A2969" }}
                          >
                            {dryRunRunning
                              ? "Đang chạy thử 1 lượt…"
                              : dryRunResult && !dryRunResult.ready
                              ? "Chạy thử lại"
                              : "⚡ Chạy thử 1 lượt"}
                          </button>
                          <button
                            type="button"
                            onClick={handlePublishEvent}
                            disabled={!dryRunResult?.ready || hasAnyReviewIssue || loading}
                            className={`px-7 py-2.5 rounded-xl font-bold text-sm text-white shadow-md transition-colors ${
                              dryRunResult?.ready && !hasAnyReviewIssue && !loading
                                ? "bg-emerald-600 hover:bg-emerald-700 cursor-pointer"
                                : "bg-slate-300 cursor-not-allowed"
                            }`}
                          >
                            {loading ? "Đang mở đăng ký…" : "🚀 Mở đăng ký sự kiện"}
                          </button>
                        </div>
                      </div>
                      {!dryRunResult?.ready && (
                        <p className="text-[11px] text-slate-500 text-right">
                          Cần chạy thử 1 lượt đạt trước khi mở đăng ký chính thức.
                        </p>
                      )}
                    </>
                  )}
                </div>
              </>
            ) : (
              /* Post-Publish Success Screen (§18.15: strictly 3 items, no stats tables, no config buttons) */
              <div className="w-full bg-emerald-50 border border-emerald-200 rounded-2xl p-6 md:p-8 text-center space-y-5">
                {/* 1. Sự kiện đã mở đăng ký + link + Sao chép link + QR */}
                <div className="space-y-3">
                  <div className="w-10 h-10 rounded-full bg-emerald-100 text-emerald-700 font-bold flex items-center justify-center mx-auto text-lg">
                    ✓
                  </div>
                  <h3 className="text-lg font-bold text-emerald-950">
                    Sự kiện đã mở đăng ký — gửi link này cho sale nhé.
                  </h3>

                  {publicUrl && (
                    <div className="max-w-lg mx-auto bg-white p-3 rounded-xl border border-emerald-200 flex items-center justify-between gap-2">
                      <span className="text-xs text-slate-800 truncate font-mono">{publicUrl}</span>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(publicUrl);
                          setCopiedPublicUrl(true);
                          setTimeout(() => setCopiedPublicUrl(false), 2500);
                        }}
                        className="px-3.5 py-1.5 rounded-lg text-xs font-bold text-white shrink-0 cursor-pointer"
                        style={{ backgroundColor: "#0A2969" }}
                      >
                        {copiedPublicUrl ? "✓ Đã sao chép link đăng ký." : "Sao chép link"}
                      </button>
                    </div>
                  )}

                  {publicQrDataUrl && (
                    <div className="flex flex-col items-center gap-1.5 pt-1">
                      <img
                        src={publicQrDataUrl}
                        alt="Mã QR trang đăng ký sự kiện"
                        className="w-36 h-36 rounded-xl border border-emerald-200 bg-white p-1.5"
                      />
                      <a
                        href={publicQrDataUrl}
                        download={`qr-dang-ky-${slug || "su-kien"}.png`}
                        className="text-[11px] font-bold text-emerald-800 hover:underline"
                      >
                        Tải mã QR trang đăng ký
                      </a>
                    </div>
                  )}
                </div>

                {/* 2. Đúng 2 việc nên làm tiếp */}
                <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowSendToSaleBox((prev) => !prev)}
                    className="px-5 py-2.5 rounded-xl text-xs font-bold text-white shadow-xs cursor-pointer"
                    style={{ backgroundColor: "#0A2969" }}
                  >
                    Gửi link cho sale
                  </button>
                  {publicUrl && (
                    <a
                      href={publicUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="px-5 py-2.5 rounded-xl text-xs font-bold bg-white text-slate-800 border border-slate-200 hover:bg-slate-50"
                    >
                      Xem trang đăng ký như sale thấy
                    </a>
                  )}
                </div>

                {showSendToSaleBox && publicUrl && (
                  <div className="max-w-lg mx-auto bg-white border border-emerald-200 rounded-xl p-4 text-left space-y-2">
                    <div className="text-xs font-bold text-slate-800">
                      Nội dung tin nhắn gửi nhóm sale:
                    </div>
                    <textarea
                      readOnly
                      rows={2}
                      value={saleInviteMessage}
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 bg-slate-50 text-slate-700"
                    />
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(saleInviteMessage);
                          setCopiedSaleMessage(true);
                          setTimeout(() => setCopiedSaleMessage(false), 2500);
                        }}
                        className="px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-700 text-white cursor-pointer"
                      >
                        {copiedSaleMessage ? "✓ Đã sao chép tin nhắn" : "Sao chép lời mời"}
                      </button>
                    </div>
                  </div>
                )}

                {/* 3. Dòng nhắc tải danh sách dự phòng */}
                {eventId && (
                  <div className="pt-3 border-t border-emerald-200/80 flex flex-wrap items-center justify-center gap-3 text-xs text-emerald-950">
                    <span>Nhớ tải danh sách dự phòng trước ngày sự kiện</span>
                    <a
                      href={`/api/admin/events/${eventId}/fallback-list?groupBy=agency&format=print`}
                      target="_blank"
                      rel="noreferrer"
                      className="px-3.5 py-1.5 rounded-lg font-bold bg-white border border-emerald-300 text-emerald-900 hover:bg-emerald-100"
                    >
                      Tải danh sách dự phòng
                    </a>
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })()}
    </div>
  );
}
