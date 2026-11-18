"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import {
  CustomInvitationLayout,
  EventInvitationConfig,
  InvitationTemplateLayout,
  InvitationTemplateMode,
  normalizeCustomInvitationLayout,
  SystemInvitationTemplateKey,
} from "@/lib/templates";
import { CustomInvitationEditor } from "./custom-invitation-editor";
import { WizardExampleBar, WizardExampleBanner, FieldHelpButton } from "./wizard-example-bar";

export interface WizardTemplateItem {
  id: string;
  key: SystemInvitationTemplateKey | string;
  name: string;
  layout?: Partial<InvitationTemplateLayout>;
  previewImageUrl: string | null;
  width: number;
  height: number;
}

interface WizardStep3TemplatesProps {
  eventId: string;
  eventName: string;
  location: string;
  eventDateTime?: string;
  hotline?: string;
  userRole: string;
  isTemplateLocked: boolean;
  activeRegistrationCount: number;
  selectedTemplateId: string | null;
  setSelectedTemplateId: (id: string | null) => void;
  selectedTemplateKey: string;
  setSelectedTemplateKey: (key: string) => void;
  templateMode: InvitationTemplateMode;
  setTemplateMode: (mode: InvitationTemplateMode) => void;
  customBackgroundUrl: string | null;
  setCustomBackgroundUrl: (url: string | null) => void;
  customLayout: CustomInvitationLayout;
  setCustomLayout: React.Dispatch<React.SetStateAction<CustomInvitationLayout>>;
  reminder24h: boolean;
  setReminder24h: (val: boolean) => void;
  reminder3h: boolean;
  setReminder3h: (val: boolean) => void;
  bulkRemindersEnabled?: boolean;
  dataPushEnabled?: boolean;
  poweredBy?: { visible: boolean; text: string } | null;
  integrationEnabled: boolean;
  setIntegrationEnabled: (val: boolean) => void;
  destinationUrl: string;
  setDestinationUrl: (val: string) => void;
  emailCheckStatus: "NONE" | "TESTED" | "SKIPPED";
  setEmailCheckStatus: (val: "NONE" | "TESTED" | "SKIPPED") => void;
  loading: boolean;
  returnToReview?: boolean;
  onPrev: () => void;
  onSaveAndNext: () => void;
  onTemplateChanged: () => void;
}

type TemplateStyleCategory = "Sang trọng" | "Hiện đại" | "Tối giản" | "Lễ hội";

const STYLE_FILTER_OPTIONS: Array<"Tất cả" | TemplateStyleCategory> = [
  "Tất cả",
  "Sang trọng",
  "Hiện đại",
  "Tối giản",
  "Lễ hội",
];

const REMINDER_PRESETS: Array<{ label: string; text: string }> = [
  {
    label: "Mặc định (Nhắc giờ & QR)",
    text: "Kính mời Quý khách tham dự sự kiện đúng giờ. Vui lòng xuất trình mã QR trên thiệp mời tại quầy lễ tân để check-in nhanh.",
  },
  {
    label: "Nhắc trước 24 giờ",
    text: "Còn 24 giờ nữa sự kiện sẽ mở cửa đón khách. Quý khách nhớ lưu sẵn thiệp mời kèm mã QR để check-in nhanh tại sảnh nhé!",
  },
  {
    label: "Nhắc trước 3 giờ",
    text: "Sự kiện sắp bắt đầu sau 3 giờ nữa. Hẹn gặp Quý khách tại quầy đón tiếp — chỉ cần đưa mã QR cho lễ tân quét vé.",
  },
  {
    label: "Ngắn gọn (VIP)",
    text: "Trân trọng đón tiếp Quý khách hôm nay. Vui lòng mang theo mã QR check-in ưu tiên tại cổng đón khách sự kiện.",
  },
];

const TEMPLATE_VISUALS: Record<
  string,
  {
    bg: string;
    text: string;
    accent: string;
    border?: string;
    label: string;
    subtitle: string;
    desc: string;
    styleCategory: TemplateStyleCategory;
  }
> = {
  "navy-sang-trong": {
    bg: "linear-gradient(180deg, #0A2969 0%, #071C49 100%)",
    text: "#FFFFFF",
    accent: "#D4AF37",
    border: "#D4AF37",
    label: "Navy sang trọng",
    subtitle: "THIỆP MỜI THAM DỰ",
    desc: "Nền Navy Picity sang trọng, viền vàng kim (Mặc định)",
    styleCategory: "Sang trọng",
  },
  "hien-dai-cyan": {
    bg: "linear-gradient(180deg, #F8FAFC 0%, #EDF2F7 100%)",
    text: "#0F172A",
    accent: "#06B6D4",
    border: "#06B6D4",
    label: "Hiện đại Cyan",
    subtitle: "E-TICKET • THIỆP ĐIỆN TỬ",
    desc: "Nền sáng hiện đại, điểm nhấn Cyan trẻ trung",
    styleCategory: "Hiện đại",
  },
  "toi-gian": {
    bg: "#FFFFFF",
    text: "#18181B",
    accent: "#27272A",
    border: "#27272A",
    label: "Tối giản",
    subtitle: "INVITATION CARD",
    desc: "Trắng tối giản, tập trung vào tên khách & QR",
    styleCategory: "Tối giản",
  },
  "le-hoi": {
    bg: "linear-gradient(145deg, #1E3A8A 0%, #0A2969 55%, #061536 100%)",
    text: "#FFFFFF",
    accent: "#F59E0B",
    border: "#F59E0B",
    label: "Lễ hội / Mở bán",
    subtitle: "TRÂN TRỌNG KÍNH MỜI",
    desc: "Không khí lễ hội mở bán, điểm nhấn hổ phách",
    styleCategory: "Lễ hội",
  },
  "vang-kim": {
    bg: "linear-gradient(180deg, #0A224E 0%, #05122C 100%)",
    text: "#F5D061",
    accent: "#D4AF37",
    border: "#D4AF37",
    label: "Vàng kim",
    subtitle: "THIỆP MỜI VIP • LỄ MỞ BÁN",
    desc: "Nền navy đậm & chữ vàng kim, hợp lễ mở bán cao cấp",
    styleCategory: "Sang trọng",
  },
  "xanh-reu": {
    bg: "linear-gradient(180deg, #0B3B2E 0%, #052019 100%)",
    text: "#F8FAFC",
    accent: "#D4AF37",
    border: "#D4AF37",
    label: "Xanh rêu",
    subtitle: "TRÂN TRỌNG KÍNH MỜI",
    desc: "Xanh rêu Emerald trầm ấm, điểm nhấn vàng đồng",
    styleCategory: "Sang trọng",
  },
  "trang-toi-gian": {
    bg: "#FFFFFF",
    text: "#0F172A",
    accent: "#0A2969",
    border: "#CBD5E1",
    label: "Trắng tối giản",
    subtitle: "E-INVITATION • THIỆP MỜI",
    desc: "Trắng tối giản viền mảnh, thanh lịch và hiện đại",
    styleCategory: "Tối giản",
  },
  "gradient-hoang-hon": {
    bg: "linear-gradient(160deg, #1E1B4B 0%, #4C1D4F 55%, #7C2D12 100%)",
    text: "#FFFBEB",
    accent: "#F59E0B",
    border: "#F59E0B",
    label: "Gradient hoàng hôn",
    subtitle: "SPECIAL INVITATION",
    desc: "Chuyển sắc hoàng hôn ấm áp, phong cách trẻ trung",
    styleCategory: "Hiện đại",
  },
  "hong-pastel": {
    bg: "linear-gradient(180deg, #FFF5F7 0%, #FCE7F3 100%)",
    text: "#4A1D34",
    accent: "#9D4E5A",
    border: "#D8A7B1",
    label: "Hồng pastel",
    subtitle: "THIỆP MỜI THAM DỰ",
    desc: "Hồng phấn nhẹ nhàng, tinh tế và trang nhã",
    styleCategory: "Tối giản",
  },
};

function MiniCardPreview({
  templateKey,
  eventName,
  location,
  poweredBy,
}: {
  templateKey: string;
  eventName: string;
  location: string;
  poweredBy?: { visible: boolean; text: string } | null;
}) {
  const vis = TEMPLATE_VISUALS[templateKey] || TEMPLATE_VISUALS["navy-sang-trong"];
  return (
    <div
      className="rounded-xl p-3.5 flex flex-col items-center justify-between text-center shadow-inner"
      style={{
        background: vis.bg,
        color: vis.text,
        border: `2px solid ${vis.border || vis.accent}`,
        minHeight: "190px",
      }}
    >
      <div className="space-y-1">
        <div
          className="text-[9px] font-bold tracking-widest uppercase"
          style={{ color: vis.accent }}
        >
          {vis.subtitle}
        </div>
        <div className="text-xs font-bold leading-snug line-clamp-2">
          {eventName || "Tên sự kiện"}
        </div>
      </div>

      <div className="my-2">
        <div className="text-xs font-extrabold">Nguyễn Văn A (Mẫu)</div>
        <div className="text-[10px] opacity-80 line-clamp-1">{location || "Địa điểm sự kiện"}</div>
      </div>

      <div className="px-2.5 py-1 rounded bg-white text-[10px] font-mono font-bold text-slate-900">
        [QR] PCT-8888
      </div>
      {poweredBy?.visible && poweredBy.text && (
        <div className="text-[8px] opacity-75 font-semibold tracking-wide pt-0.5">
          {poweredBy.text}
        </div>
      )}
    </div>
  );
}

export function WizardStep3Templates({
  eventId,
  eventName,
  location,
  eventDateTime,
  hotline,
  userRole,
  isTemplateLocked,
  activeRegistrationCount,
  selectedTemplateId,
  setSelectedTemplateId,
  selectedTemplateKey,
  setSelectedTemplateKey,
  templateMode,
  setTemplateMode,
  customBackgroundUrl,
  setCustomBackgroundUrl,
  customLayout,
  setCustomLayout,
  reminder24h,
  setReminder24h,
  reminder3h,
  setReminder3h,
  bulkRemindersEnabled = true,
  dataPushEnabled = true,
  poweredBy = null,
  integrationEnabled,
  setIntegrationEnabled,
  destinationUrl,
  setDestinationUrl,
  emailCheckStatus,
  setEmailCheckStatus,
  loading,
  returnToReview = false,
  onPrev,
  onSaveAndNext,
  onTemplateChanged,
}: WizardStep3TemplatesProps) {
  const [templates, setTemplates] = useState<WizardTemplateItem[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [modalStep, setModalStep] = useState<1 | 2 | 3 | 4>(1);
  const [targetTemplateId, setTargetTemplateId] = useState<string>("");
  const [targetMode, setTargetMode] = useState<InvitationTemplateMode>("SYSTEM");
  const [modalCustomBg, setModalCustomBg] = useState<string | null>(null);
  const [modalCustomLayout, setModalCustomLayout] =
    useState<CustomInvitationLayout>(customLayout);
  const [changeBusy, setChangeBusy] = useState(false);
  const [changeError, setChangeError] = useState<string | null>(null);
  const [previousTemplateId, setPreviousTemplateId] = useState<string | null>(null);
  const [previousInvitationConfig, setPreviousInvitationConfig] =
    useState<EventInvitationConfig | null>(null);
  const [changeResult, setChangeResult] = useState<{
    reRenderedCount: number;
    queuedEmailCount: number;
  } | null>(null);
  const [testingIntegration, setTestingIntegration] = useState(false);
  const [testIntegrationStatus, setTestIntegrationStatus] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [showAppsScriptGuide, setShowAppsScriptGuide] = useState(false);
  const [copiedScript, setCopiedScript] = useState(false);
  const [sendingTestEmail, setSendingTestEmail] = useState(false);
  const [testEmailNotice, setTestEmailNotice] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [step3UsingExample, setStep3UsingExample] = useState(false);
  const [styleFilter, setStyleFilter] = useState<"Tất cả" | TemplateStyleCategory>("Tất cả");
  const [fullPreviewTemplate, setFullPreviewTemplate] = useState<WizardTemplateItem | null>(null);
  const [reminderMessage, setReminderMessage] = useState<string>(REMINDER_PRESETS[0].text);
  const [selectedReminderPreset, setSelectedReminderPreset] = useState<string>(
    REMINDER_PRESETS[0].label
  );

  async function handleSendTestEmailToMe() {
    if (!eventId) {
      setTestEmailNotice({
        ok: false,
        message: "Vui lòng lưu Thông tin sự kiện ở Bước 1 trước khi gửi thử email.",
      });
      return;
    }
    try {
      setSendingTestEmail(true);
      setTestEmailNotice(null);
      const res = await fetch(`/api/admin/events/${eventId}/test-email`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setTestEmailNotice({
          ok: false,
          message:
            data.message ||
            data.error?.message ||
            "Gửi email kiểm tra thất bại — vui lòng kiểm tra cấu hình Email hoặc bấm Bỏ qua.",
        });
        return;
      }
      setEmailCheckStatus("TESTED");
      setTestEmailNotice({
        ok: true,
        message: data.message || "Đã gửi email kiểm tra tới hộp thư của bạn.",
      });
    } catch {
      setTestEmailNotice({
        ok: false,
        message: "Không thể kết nối máy chủ để gửi thử email.",
      });
    } finally {
      setSendingTestEmail(false);
    }
  }

  const APPS_SCRIPT_SNIPPET = `var SIGNING_SECRET = "DIEN_KHOA_BI_MAT_TAI_DAY";
var SHEET_NAME = "Sheet1";

function doPost(e) {
  var rawBody = e && e.postData ? e.postData.contents : "{}";
  var payload = JSON.parse(rawBody);
  var dedupeKey = payload.dedupeKey || "";
  var reg = payload.registration || {};
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEET_NAME) || ss.getActiveSheet();
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(["Thời gian đẩy","Loại sự kiện","dedupeKey","ID","Mã vé","Họ tên","SĐT","Email","Sàn","Loại khách","Khung giờ","Đi cùng dự kiến","Tổng người dự kiến đã đến","Trạng thái","Nguồn","Giờ ĐK","Giờ duyệt","Giờ check-in"]);
  }
  if (dedupeKey && sheet.getLastRow() > 1) {
    var keys = sheet.getRange(2, 3, sheet.getLastRow() - 1, 1).getValues();
    for (var i = 0; i < keys.length; i++) {
      if (keys[i][0] === dedupeKey) return ContentService.createTextOutput(JSON.stringify({ success: true, duplicateIgnored: true })).setMimeType(ContentService.MimeType.JSON);
    }
  }
  sheet.appendRow([payload.timestamp || "", payload.eventKind || "", dedupeKey, reg.id || "", reg.ticketCode || "", reg.fullName || "", reg.phone ? "'" + reg.phone : "", reg.email || "", reg.agencyName || "", reg.attendeeTypeName || "", reg.timeSlotLabel || "", reg.plannedGuestCount ?? "", reg.checkedInPartySize ?? "", reg.status || "", reg.registrationSource || "", reg.createdAt || "", reg.approvedAt || "", reg.checkedInAt || ""]);
  return ContentService.createTextOutput(JSON.stringify({ success: true, dedupeKey: dedupeKey })).setMimeType(ContentService.MimeType.JSON);
}`;

  async function handleTestIntegration() {
    if (dataPushEnabled === false) {
      setTestIntegrationStatus({
        ok: false,
        message: "Tính năng đẩy dữ liệu đang tắt bởi Super Admin",
      });
      return;
    }
    if (!destinationUrl.trim()) {
      setTestIntegrationStatus({
        ok: false,
        message: "Vui lòng nhập URL Web App / Webhook HTTPS trước khi gửi thử.",
      });
      return;
    }
    try {
      setTestingIntegration(true);
      setTestIntegrationStatus(null);
      const saveRes = await fetch(`/api/admin/events/${eventId}/integration`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enabled: true,
          destinationUrl: destinationUrl.trim(),
          events: ["REGISTRATION_CREATED", "REGISTRATION_APPROVED", "CHECKED_IN"],
        }),
      });
      const saveData = await saveRes.json();
      if (!saveRes.ok) {
        throw new Error(saveData.error?.message || "Không lưu được URL tích hợp");
      }

      const testRes = await fetch(`/api/admin/events/${eventId}/integration/test`, {
        method: "POST",
      });
      const testData = await testRes.json();
      if (!testRes.ok || testData.success === false) {
        throw new Error(
          testData.error?.message || testData.error || "Webhook không phản hồi thành công"
        );
      }

      setTestIntegrationStatus({
        ok: true,
        message: `Đã gửi gói tin TEST thành công (deliveryId: ${testData.deliveryId || "OK"}).`,
      });
    } catch (err: any) {
      setTestIntegrationStatus({
        ok: false,
        message: err.message || "Lỗi gửi thử Webhook",
      });
    } finally {
      setTestingIntegration(false);
    }
  }

  useEffect(() => {
    async function loadTemplates() {
      try {
        const res = await fetch("/api/admin/invitation-templates");
        if (!res.ok) return;
        const data = await res.json();
        const items: WizardTemplateItem[] = data.templates || [];
        setTemplates(items);
        if (!selectedTemplateId && items.length > 0) {
          const matched = items.find((t) => t.key === selectedTemplateKey) || items[0];
          setSelectedTemplateId(matched.id);
          setSelectedTemplateKey(matched.key);
        }
      } catch {
        // Fallback handled gracefully
      }
    }
    loadTemplates();
  }, [selectedTemplateId, selectedTemplateKey, setSelectedTemplateId, setSelectedTemplateKey]);

  const currentTmpl =
    templates.find((t) => t.id === selectedTemplateId) ||
    templates.find((t) => t.key === selectedTemplateKey) ||
    templates[0];

  const targetTmpl = templates.find((t) => t.id === targetTemplateId) || currentTmpl;

  function buildTargetPayload() {
    if (targetMode === "CUSTOM_IMAGE") {
      return {
        templateId: selectedTemplateId || undefined,
        invitationConfig: {
          templateMode: "CUSTOM_IMAGE" as const,
          customBackgroundUrl: modalCustomBg,
          customLayout: modalCustomLayout,
        },
      };
    }
    return {
      templateId: targetTemplateId,
      invitationConfig: {
        templateMode: "SYSTEM" as const,
        templateId: targetTemplateId,
      },
    };
  }

  async function handleApplyRerenderOnly() {
    if (targetMode === "SYSTEM" && !targetTemplateId) return;
    try {
      setChangeBusy(true);
      setChangeError(null);
      const res = await fetch(`/api/admin/events/${eventId}/change-template`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...buildTargetPayload(),
          resendEmails: false,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || "Lỗi tạo lại thiệp");

      setPreviousTemplateId(data.previousTemplateId || selectedTemplateId);
      setPreviousInvitationConfig(data.previousInvitationConfig || null);
      if (data.newTemplateId) setSelectedTemplateId(data.newTemplateId);
      setSelectedTemplateKey(data.newTemplateKey);
      setTemplateMode(
        data.newInvitationConfig?.templateMode === "CUSTOM_IMAGE" ? "CUSTOM_IMAGE" : "SYSTEM"
      );
      if (data.newInvitationConfig?.templateMode === "CUSTOM_IMAGE") {
        setCustomBackgroundUrl(data.newInvitationConfig.customBackgroundUrl || null);
        setCustomLayout(normalizeCustomInvitationLayout(data.newInvitationConfig.customLayout));
      }
      setChangeResult({
        reRenderedCount: data.reRenderedCount,
        queuedEmailCount: data.queuedEmailCount,
      });
      setModalStep(3);
      onTemplateChanged();
    } catch (err: any) {
      setChangeError(err.message);
    } finally {
      setChangeBusy(false);
    }
  }

  async function handleConfirmResendEmails() {
    if (targetMode === "SYSTEM" && !targetTemplateId) return;
    try {
      setChangeBusy(true);
      setChangeError(null);
      const res = await fetch(`/api/admin/events/${eventId}/change-template`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...buildTargetPayload(),
          resendEmails: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || "Lỗi gửi lại email thiệp");

      setChangeResult({
        reRenderedCount: data.reRenderedCount,
        queuedEmailCount: data.queuedEmailCount,
      });
      setModalStep(4);
      onTemplateChanged();
    } catch (err: any) {
      setChangeError(err.message);
    } finally {
      setChangeBusy(false);
    }
  }

  async function handleRevertInSession() {
    if (!previousTemplateId && !previousInvitationConfig) return;
    try {
      setChangeBusy(true);
      setChangeError(null);
      const res = await fetch(`/api/admin/events/${eventId}/change-template`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          templateId: previousTemplateId,
          previousInvitationConfig,
          resendEmails: false,
          isRevert: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || "Lỗi hoàn tác mẫu cũ");

      if (data.newTemplateId) setSelectedTemplateId(data.newTemplateId);
      setSelectedTemplateKey(data.newTemplateKey);
      setTemplateMode(
        data.newInvitationConfig?.templateMode === "CUSTOM_IMAGE" ? "CUSTOM_IMAGE" : "SYSTEM"
      );
      if (data.newInvitationConfig?.templateMode === "CUSTOM_IMAGE") {
        setCustomBackgroundUrl(data.newInvitationConfig.customBackgroundUrl || null);
        setCustomLayout(normalizeCustomInvitationLayout(data.newInvitationConfig.customLayout));
      }
      setTargetTemplateId(data.newTemplateId || "");
      setPreviousTemplateId(null);
      setPreviousInvitationConfig(null);
      setModalOpen(false);
      onTemplateChanged();
    } catch (err: any) {
      setChangeError(err.message);
    } finally {
      setChangeBusy(false);
    }
  }

  const effectiveDataPushEnabled = dataPushEnabled !== false;
  const destinationUrlError =
    effectiveDataPushEnabled && integrationEnabled && !destinationUrl.trim()
      ? "Vui lòng nhập địa chỉ nhận dữ liệu khi đang bật đẩy dữ liệu ngoài"
      : effectiveDataPushEnabled &&
        integrationEnabled &&
        destinationUrl.trim() &&
        !/^https:\/\//i.test(destinationUrl.trim())
      ? "Địa chỉ nhận dữ liệu cần bắt đầu bằng https://"
      : null;

  const emailConfirmed = emailCheckStatus === "TESTED" || emailCheckStatus === "SKIPPED";
  const step3Blocker =
    destinationUrlError ||
    (!emailConfirmed
      ? "Còn thiếu: bấm «Gửi thử cho tôi» (thành công) hoặc bấm «Bỏ qua — dùng cấu hình Email hiện tại» để sang Bước 4."
      : null);

  const defaultFirstTemplate = templates[0];
  const hasStep3Data = Boolean(
    templateMode === "CUSTOM_IMAGE" ||
      !reminder24h ||
      !reminder3h ||
      integrationEnabled ||
      (defaultFirstTemplate &&
        selectedTemplateId &&
        selectedTemplateId !== defaultFirstTemplate.id)
  );

  function applyStep3Example() {
    if (!isTemplateLocked) {
      setTemplateMode("SYSTEM");
      if (defaultFirstTemplate) {
        setSelectedTemplateId(defaultFirstTemplate.id);
        setSelectedTemplateKey(defaultFirstTemplate.key);
      } else {
        setSelectedTemplateId("");
        setSelectedTemplateKey("navy-sang-trong");
      }
    }
    setReminder24h(true);
    setReminder3h(true);
    setReminderMessage(REMINDER_PRESETS[0].text);
    setSelectedReminderPreset(REMINDER_PRESETS[0].label);
    setIntegrationEnabled(false);
    setStep3UsingExample(true);
  }

  const allTemplateItems: WizardTemplateItem[] =
    templates.length > 0
      ? templates
      : Object.keys(TEMPLATE_VISUALS).map((k) => ({
          id: k,
          key: k as any,
          name: TEMPLATE_VISUALS[k].label,
          previewImageUrl: null,
          width: 1080,
          height: 1350,
        }));

  const visibleTemplates =
    styleFilter === "Tất cả"
      ? allTemplateItems
      : allTemplateItems.filter((tmpl) => {
          const vis = TEMPLATE_VISUALS[tmpl.key] || TEMPLATE_VISUALS["navy-sang-trong"];
          return vis.styleCategory === styleFilter;
        });

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-6 md:p-8 shadow-xs space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Thiệp mời, Email & Nhắc lịch</h2>
          <p className="text-xs text-slate-600 mt-1">
            Chọn mẫu thiệp sale sẽ nhận. Bấm vào mẫu để xem trước thiệp thật với tên của bạn.
          </p>
        </div>
        <WizardExampleBar
          hasExistingData={hasStep3Data}
          onApplyExample={applyStep3Example}
          disabled={loading}
        />
      </div>

      <WizardExampleBanner
        show={step3UsingExample}
        disabled={loading}
        onClearExample={() => {
          if (!isTemplateLocked && defaultFirstTemplate) {
            setTemplateMode("SYSTEM");
            setSelectedTemplateId(defaultFirstTemplate.id);
            setSelectedTemplateKey(defaultFirstTemplate.key);
          }
          setReminder24h(true);
          setReminder3h(false);
          setReminderMessage("");
          setStep3UsingExample(false);
        }}
      />

      {/* Template Lock Banner */}
      {isTemplateLocked && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-amber-950 space-y-1">
            <div className="font-bold">
              🔒 Mẫu thiệp đang được khoá vì sự kiện đã mở và có {activeRegistrationCount} đăng ký
            </div>
            <p className="text-[11px] text-amber-900">
              Để đảm bảo khách cầm đúng mẫu vé, hệ thống chặn đổi mẫu trực tiếp.{" "}
              {userRole === "ADMIN"
                ? "Admin có thể dùng luồng đổi mẫu 4 bước (tạo lại toàn bộ thiệp + gửi lại email)."
                : "Chỉ Admin mới có quyền đổi mẫu sau khi mở đăng ký."}
            </p>
          </div>

          {userRole === "ADMIN" && (
            <button
              type="button"
              onClick={() => {
                const other = templates.find((t) => t.id !== selectedTemplateId) || templates[0];
                setTargetTemplateId(other?.id || "");
                setTargetMode(templateMode);
                setModalCustomBg(customBackgroundUrl);
                setModalCustomLayout(customLayout);
                setModalStep(1);
                setChangeError(null);
                setChangeResult(null);
                setModalOpen(true);
              }}
              className="px-3.5 py-2 rounded-xl text-xs font-bold text-white shrink-0 cursor-pointer"
              style={{ backgroundColor: "#0A2969" }}
            >
              Đổi mẫu thiệp (4 bước)
            </button>
          )}
        </div>
      )}

      {/* Template Grid & Filters (U4.4) */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="block text-xs font-bold text-slate-700">
            Chọn mẫu thiệp mời điện tử
          </label>
          <div
            data-testid="step3-template-style-filters"
            className="flex flex-wrap items-center gap-1.5"
          >
            {STYLE_FILTER_OPTIONS.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setStyleFilter(cat)}
                className={`px-3 py-1 rounded-full text-[11px] font-bold transition-colors cursor-pointer ${
                  styleFilter === cat
                    ? "bg-[#0A2969] text-white"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {templateMode === "SYSTEM" && !selectedTemplateId && !selectedTemplateKey && (
          <div className="text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2">
            Chưa chọn mẫu thiệp — bấm vào 1 mẫu để chọn.
          </div>
        )}

        <div
          data-testid="step3-template-grid"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5"
        >
          {visibleTemplates.map((tmpl) => {
            const isSelected =
              templateMode === "SYSTEM" &&
              (tmpl.id === selectedTemplateId ||
                (!selectedTemplateId && tmpl.key === selectedTemplateKey));
            const vis = TEMPLATE_VISUALS[tmpl.key] || TEMPLATE_VISUALS["navy-sang-trong"];

            return (
              <div
                key={tmpl.id}
                className={`p-3 rounded-xl border-2 transition-all flex flex-col justify-between space-y-2.5 ${
                  isSelected
                    ? "border-blue-900 bg-blue-50/40 ring-2 ring-blue-200"
                    : "border-slate-200 hover:border-slate-300 bg-white"
                } ${isTemplateLocked ? "opacity-80" : ""}`}
              >
                <button
                  type="button"
                  disabled={isTemplateLocked}
                  onClick={() => {
                    if (isTemplateLocked) return;
                    setTemplateMode("SYSTEM");
                    setSelectedTemplateId(tmpl.id);
                    setSelectedTemplateKey(tmpl.key);
                  }}
                  className={`text-left space-y-2 w-full ${
                    isTemplateLocked ? "cursor-not-allowed" : "cursor-pointer"
                  }`}
                >
                  <MiniCardPreview
                    templateKey={tmpl.key}
                    eventName={eventName}
                    location={location}
                    poweredBy={poweredBy}
                  />
                  <div>
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-bold text-slate-900">{tmpl.name}</span>
                      {isSelected ? (
                        <span className="text-[10px] font-bold text-blue-900 shrink-0">
                          ✓ Đang chọn
                        </span>
                      ) : (
                        <span className="text-[10px] font-medium text-slate-400 shrink-0">
                          {vis.styleCategory}
                        </span>
                      )}
                    </div>
                    <p className="text-[10px] text-slate-500 mt-0.5 line-clamp-2">{vis.desc}</p>
                  </div>
                </button>
                <div className="pt-1 border-t border-slate-100 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setFullPreviewTemplate(tmpl)}
                    className="w-full px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-slate-50 border border-slate-200 text-slate-700 hover:bg-slate-100 cursor-pointer"
                  >
                    🔍 Xem kích thước lớn
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Prominent Custom Template CTA (U4.4) */}
        <div
          data-testid="step3-custom-template-cta"
          className={`rounded-2xl border-2 p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 transition-all ${
            templateMode === "CUSTOM_IMAGE"
              ? "border-blue-900 bg-blue-50/40 ring-2 ring-blue-200"
              : "border-dashed border-slate-300 bg-slate-50/70 hover:border-slate-400"
          }`}
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <div
              className="w-16 h-20 rounded-xl border border-slate-300 bg-white shrink-0 flex items-center justify-center overflow-hidden"
              style={
                customBackgroundUrl
                  ? {
                      backgroundImage: `url(${customBackgroundUrl})`,
                      backgroundSize: "cover",
                      backgroundPosition: "center",
                    }
                  : undefined
              }
            >
              {!customBackgroundUrl && <span className="text-xl">🖼️</span>}
            </div>
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-bold text-slate-900">
                  Dùng thiệp do bạn tự thiết kế
                </span>
                {templateMode === "CUSTOM_IMAGE" && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-900 text-white">
                    ✓ Đang chọn
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-600">
                Tải file ảnh thiết kế sẵn (1080 × 1350px) từ Canva/Photoshop và kéo-thả vị trí họ tên, Sàn, mã QR trực tiếp.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isTemplateLocked}
            onClick={() => {
              if (isTemplateLocked) return;
              setTemplateMode("CUSTOM_IMAGE");
            }}
            className={`px-4 py-2.5 rounded-xl text-xs font-bold shrink-0 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
              templateMode === "CUSTOM_IMAGE"
                ? "bg-[#0A2969] text-white"
                : "bg-white border border-blue-900 text-blue-900 hover:bg-blue-50"
            }`}
          >
            {templateMode === "CUSTOM_IMAGE"
              ? "Đang dùng thiệp tự thiết kế"
              : "Dùng thiệp do bạn tự thiết kế →"}
          </button>
        </div>
      </div>

      {/* Trình chỉnh tọa độ cho mẫu Hình thiết kế sẵn (CUSTOM_IMAGE) */}
      {templateMode === "CUSTOM_IMAGE" && (
        <CustomInvitationEditor
          eventId={eventId}
          eventName={eventName}
          location={location}
          customBackgroundUrl={customBackgroundUrl}
          setCustomBackgroundUrl={setCustomBackgroundUrl}
          customLayout={customLayout}
          setCustomLayout={setCustomLayout}
          disabled={isTemplateLocked}
        />
      )}

      {/* Reminders & Preview (U4.4) */}
      <div className="border border-slate-200 rounded-xl p-4 space-y-3.5">
        <div className="text-xs font-bold text-slate-900">Email nhắc lịch tự động</div>
        {bulkRemindersEnabled === false && (
          <div
            data-testid="step3-reminders-disabled-banner"
            role="alert"
            className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950 space-y-1"
          >
            <div className="font-bold">Tính năng nhắc lịch tự động đang tắt bởi Super Admin</div>
            <p className="text-[11px] text-amber-900">
              Cấu hình nhắc lịch riêng của sự kiện vẫn được giữ nguyên và sẽ tự động chạy khi Super Admin bật lại cờ cho tổ chức của bạn.
            </p>
          </div>
        )}
        <div
          className={`flex flex-wrap gap-4 text-xs ${
            bulkRemindersEnabled === false ? "opacity-60" : ""
          }`}
        >
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              disabled={bulkRemindersEnabled === false}
              checked={reminder24h}
              onChange={(e) => setReminder24h(e.target.checked)}
            />
            <span>Nhắc trước giờ mở cửa 24 giờ</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              disabled={bulkRemindersEnabled === false}
              checked={reminder3h}
              onChange={(e) => setReminder3h(e.target.checked)}
            />
            <span>Nhắc trước giờ mở cửa 3 giờ</span>
          </label>
        </div>

        {(reminder24h || reminder3h) && (
          <div className="pt-3 border-t border-slate-100 grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            <div className="lg:col-span-7 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-[11px] font-bold text-slate-700">
                  Nội dung lời nhắc (tối đa 160 ký tự)
                </label>
                <div className="flex items-center gap-2">
                  <label className="text-[11px] font-semibold text-slate-600">
                    Mẫu lời nhắc:
                  </label>
                  <select
                    data-testid="step3-reminder-preset-select"
                    value={selectedReminderPreset}
                    onChange={(e) => {
                      const chosen = REMINDER_PRESETS.find((p) => p.label === e.target.value);
                      setSelectedReminderPreset(e.target.value);
                      if (chosen) {
                        setReminderMessage(chosen.text.slice(0, 160));
                      }
                    }}
                    className="px-2.5 py-1 text-[11px] rounded-lg border border-slate-200 bg-white font-semibold text-slate-800"
                  >
                    {REMINDER_PRESETS.map((preset) => (
                      <option key={preset.label} value={preset.label}>
                        {preset.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <textarea
                rows={3}
                maxLength={160}
                value={reminderMessage}
                onChange={(e) => setReminderMessage(e.target.value.slice(0, 160))}
                placeholder="Nhập lời nhắc ngắn gửi khách trước giờ mở cửa..."
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-hidden focus:ring-2 focus:ring-blue-800"
              />
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-500">
                  Gợi ý: giữ ngắn gọn dưới 160 ký tự để hiển thị trọn vẹn trên thông báo điện thoại.
                </span>
                <span
                  data-testid="step3-reminder-char-count"
                  className={`font-mono font-bold shrink-0 ${
                    reminderMessage.length >= 150 ? "text-amber-700" : "text-slate-600"
                  }`}
                >
                  {reminderMessage.length}/160
                </span>
              </div>
            </div>

            <div className="lg:col-span-5">
              <div
                data-testid="step3-reminder-phone-preview"
                className="mx-auto max-w-[260px] rounded-2xl border-2 border-slate-800 bg-slate-900 p-3 text-white shadow-md space-y-2"
              >
                <div className="flex items-center justify-between text-[10px] text-slate-300 border-b border-slate-700 pb-1.5">
                  <span className="font-bold">📩 Tin nhắc sự kiện</span>
                  <span>09:00</span>
                </div>
                <div className="rounded-xl bg-white text-slate-800 p-2.5 text-[11px] leading-relaxed space-y-1">
                  <div className="font-bold text-[#0A2969] truncate">
                    {eventName || "Sự kiện của bạn"}
                  </div>
                  <p className="text-slate-700 break-words">
                    {reminderMessage ||
                      "Kính mời Quý khách tham dự sự kiện đúng giờ và mang theo mã QR."}
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Integration / Webhook Push (§25.8) */}
      <div className="border border-slate-200 rounded-xl p-4 space-y-3">
        {!effectiveDataPushEnabled && (
          <div
            data-testid="super-admin-data-push-disabled-banner"
            role="alert"
            className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950 space-y-1"
          >
            <div className="font-bold">Tính năng đẩy dữ liệu đang tắt bởi Super Admin</div>
            <p className="text-[11px] text-amber-900">
              Toàn bộ việc đẩy dữ liệu ra hệ thống ngoài đang tạm dừng ở cấp nền tảng. Cấu hình riêng của sự kiện vẫn được giữ nguyên và sẽ tự động hoạt động lại khi Super Admin bật công tắc tổng.
            </p>
          </div>
        )}

        <label
          className={`flex items-center gap-2.5 text-xs font-bold text-slate-900 ${
            effectiveDataPushEnabled ? "cursor-pointer" : "opacity-60 cursor-not-allowed"
          }`}
        >
          <input
            type="checkbox"
            data-testid="step3-integration-enabled-checkbox"
            checked={integrationEnabled}
            disabled={!effectiveDataPushEnabled}
            onChange={(e) => {
              if (!effectiveDataPushEnabled) return;
              setIntegrationEnabled(e.target.checked);
            }}
          />
          <span>Đẩy dữ liệu khách đăng ký / check-in ra hệ thống ngoài</span>
        </label>

        {integrationEnabled && (
          <div className="space-y-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Địa chỉ nhận dữ liệu <span className="text-rose-600">* (bắt buộc)</span>
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="url"
                  disabled={!effectiveDataPushEnabled}
                  value={destinationUrl}
                  onChange={(e) => setDestinationUrl(e.target.value)}
                  placeholder="VD: https://script.google.com/macros/s/.../exec"
                  className={`flex-1 px-3.5 py-2 text-xs rounded-xl border disabled:bg-slate-100 disabled:text-slate-500 ${
                    destinationUrlError ? "border-rose-500 ring-1 ring-rose-500" : "border-slate-200"
                  }`}
                />
                <button
                  type="button"
                  disabled={testingIntegration || !effectiveDataPushEnabled}
                  onClick={handleTestIntegration}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-white cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
                  style={{ backgroundColor: "#0A2969" }}
                >
                  {testingIntegration ? "Đang gửi thử..." : "📤 Gửi thử (Test)"}
                </button>
              </div>
              <p className="text-[11px] text-slate-500 mt-1">
                Dán đường dẫn ứng dụng Google Sheets hoặc địa chỉ nhận của hệ thống bán hàng (bắt đầu bằng https://).
              </p>
              {destinationUrlError && (
                <p className="text-[11px] font-medium text-rose-600 mt-1">{destinationUrlError}</p>
              )}
              {testIntegrationStatus && (
                <div
                  className={`mt-2 rounded-lg px-3 py-2 text-[11px] font-medium ${
                    testIntegrationStatus.ok
                      ? "bg-emerald-50 border border-emerald-200 text-emerald-900"
                      : "bg-rose-50 border border-rose-200 text-rose-800"
                  }`}
                >
                  {testIntegrationStatus.message}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-slate-800">
                  📖 Hướng dẫn nối Google Sheets qua Apps Script (không cần công cụ ngoài)
                </span>
                <button
                  type="button"
                  onClick={() => setShowAppsScriptGuide((prev) => !prev)}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  {showAppsScriptGuide ? "Thu gọn" : "Xem hướng dẫn & mã mẫu"}
                </button>
              </div>

              {showAppsScriptGuide && (
                <div className="space-y-2 pt-2 border-t border-slate-200 text-[11px] text-slate-700">
                  <ol className="list-decimal list-inside space-y-1 leading-relaxed">
                    <li>
                      Mở Google Sheets muốn nhận dữ liệu, chọn{" "}
                      <strong>Tiện ích mở rộng &gt; Apps Script</strong>.
                    </li>
                    <li>
                      Dán mã nhận <code>doPost(e)</code> bên dưới (hoặc dùng bản đầy đủ{" "}
                      <code>integration-templates/google-sheets-webhook.gs</code> trong repo).
                    </li>
                    <li>
                      Chọn <strong>Triển khai (Deploy) &gt; Triển khai mới &gt; Ứng dụng web</strong>,
                      đặt <em>Execute as: Me</em> và <em>Who has access: Anyone</em>.
                    </li>
                    <li>
                      Sao chép <strong>Web App URL</strong> dán vào ô phía trên và bấm{" "}
                      <strong>Gửi thử (Test)</strong>.
                    </li>
                  </ol>

                  <div className="relative">
                    <div className="flex justify-end mb-1">
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(APPS_SCRIPT_SNIPPET);
                          setCopiedScript(true);
                          setTimeout(() => setCopiedScript(false), 2000);
                        }}
                        className="px-2.5 py-1 rounded text-[10px] font-bold bg-slate-800 text-white cursor-pointer"
                      >
                        {copiedScript ? "✓ Đã sao chép mã" : "Sao chép Apps Script"}
                      </button>
                    </div>
                    <pre className="p-2.5 rounded-lg bg-slate-900 text-slate-100 text-[10px] overflow-x-auto leading-relaxed">
                      {APPS_SCRIPT_SNIPPET}
                    </pre>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Email Preview & Test Gate (§10.3 Bước 3, BT-32) */}
      <div
        data-testid="step3-email-preview"
        className="border border-slate-200 rounded-xl p-4 space-y-3 bg-slate-50/60"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-xs font-bold text-slate-900">
              Xem trước Email gửi khách &amp; Kiểm tra gửi thử <span className="text-rose-600">*</span>
            </div>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Khách sẽ nhận email kèm thiệp mời PNG có mã QR trong nội dung thư.{" "}
              <span className="text-slate-600">
                Email dùng cấu hình chung của tổ chức (
                <Link
                  href="/admin/settings/email"
                  className="font-semibold text-blue-900 hover:underline"
                >
                  Tích hợp Email
                </Link>
                ).
              </span>
            </p>
          </div>
          {emailCheckStatus === "TESTED" ? (
            <span
              data-testid="step3-email-gate-badge"
              className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800"
            >
              ✓ Đã gửi thử thành công
            </span>
          ) : emailCheckStatus === "SKIPPED" ? (
            <span
              data-testid="step3-email-gate-badge"
              className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-100 text-amber-900"
            >
              ✓ Đã bỏ qua — dùng cấu hình Email hiện tại
            </span>
          ) : (
            <span
              data-testid="step3-email-gate-badge"
              className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-slate-100 border border-slate-200 text-slate-700"
            >
              Nên gửi thử 1 email trước khi mở đăng ký
            </span>
          )}
        </div>

        {/* Simulated Email Frame */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3 text-xs">
          <div className="border-b border-slate-100 pb-2 space-y-1 text-[11px] text-slate-600">
            <div>
              <strong>Tiêu đề:</strong> Thiệp mời: {eventName || "Sự kiện"} — Mã vé PCT-8888
            </div>
            <div>
              <strong>Người nhận mẫu:</strong> Nguyễn Văn A (Mẫu) &lt;khach.mau@example.com&gt;
            </div>
          </div>
          <div className="space-y-3 text-slate-700 leading-relaxed text-[11px]">
            <p>
              Kính gửi <strong>Nguyễn Văn A (Mẫu)</strong>, Ban tổ chức trân trọng kính mời Quý khách tham dự sự kiện:
            </p>
            <div className="rounded-xl border border-slate-200 bg-slate-50/80 overflow-hidden">
              <div
                className="px-3 py-1.5 text-[11px] font-bold text-white"
                style={{ backgroundColor: "#0A2969" }}
              >
                Thông tin sự kiện
              </div>
              <table className="w-full text-[11px]">
                <tbody>
                  <tr className="border-b border-slate-200/70">
                    <td className="px-3 py-1.5 font-semibold text-slate-500 w-28">Sự kiện</td>
                    <td className="px-3 py-1.5 font-bold text-slate-900">{eventName || "Sự kiện"}</td>
                  </tr>
                  <tr className="border-b border-slate-200/70">
                    <td className="px-3 py-1.5 font-semibold text-slate-500">Ngày giờ</td>
                    <td className="px-3 py-1.5 text-slate-900">
                      {eventDateTime || "09:00 — Theo lịch sự kiện"}
                    </td>
                  </tr>
                  <tr className="border-b border-slate-200/70">
                    <td className="px-3 py-1.5 font-semibold text-slate-500">Địa điểm</td>
                    <td className="px-3 py-1.5 text-slate-900">
                      {location || "Địa điểm sự kiện"}{" "}
                      <span className="text-blue-800 underline font-semibold ml-1">Xem bản đồ →</span>
                    </td>
                  </tr>
                  <tr className="border-b border-slate-200/70">
                    <td className="px-3 py-1.5 font-semibold text-slate-500">Mã vé</td>
                    <td className="px-3 py-1.5 font-mono font-bold text-[#0A2969]">PCT-8888</td>
                  </tr>
                  <tr className="border-b border-slate-200/70">
                    <td className="px-3 py-1.5 font-semibold text-slate-500">Hotline BTC</td>
                    <td className="px-3 py-1.5 text-slate-900">
                      {hotline || "Liên hệ Ban tổ chức tại quầy đón tiếp"}
                    </td>
                  </tr>
                  <tr>
                    <td className="px-3 py-1.5 font-semibold text-slate-500">Check-in</td>
                    <td className="px-3 py-1.5 text-slate-700">
                      Đưa mã QR trên thiệp tại quầy lễ tân khi đến tham dự
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div className="max-w-[200px] pt-1">
              <MiniCardPreview
                templateKey={selectedTemplateKey}
                eventName={eventName}
                location={location}
                poweredBy={poweredBy}
              />
            </div>
            <div className="text-[10px] text-slate-500">
              📎 Đính kèm: <code>Thiep-moi-PCT-8888.png</code> (file ảnh gốc để lưu máy / in ra)
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={sendingTestEmail || loading}
            onClick={handleSendTestEmailToMe}
            className="px-4 py-2 rounded-xl text-xs font-bold text-white cursor-pointer disabled:opacity-50"
            style={{ backgroundColor: "#0A2969" }}
          >
            {sendingTestEmail ? "Đang gửi email thử..." : "📧 Gửi thử cho tôi"}
          </button>
          <button
            type="button"
            disabled={sendingTestEmail || loading}
            onClick={() => {
              setEmailCheckStatus("SKIPPED");
              setTestEmailNotice({
                ok: true,
                message: "Đã chọn bỏ qua kiểm tra thử và sử dụng cấu hình Email hiện tại.",
              });
            }}
            className={`px-4 py-2 rounded-xl text-xs font-bold border cursor-pointer disabled:opacity-50 ${
              emailCheckStatus === "SKIPPED"
                ? "bg-amber-50 border-amber-400 text-amber-950"
                : "bg-white border-slate-300 text-slate-700 hover:bg-slate-100"
            }`}
          >
            Bỏ qua — dùng cấu hình Email hiện tại
          </button>
        </div>

        {testEmailNotice && (
          <div
            role="status"
            className={`rounded-xl px-3.5 py-2 text-[11px] font-medium ${
              testEmailNotice.ok
                ? "bg-emerald-50 border border-emerald-200 text-emerald-900"
                : "bg-rose-50 border border-rose-200 text-rose-800"
            }`}
          >
            {testEmailNotice.message}
          </div>
        )}
      </div>

      <div
        data-testid="wizard-sticky-footer-step3"
        className="sticky bottom-0 z-30 -mx-6 -mb-6 md:-mx-8 md:-mb-8 px-6 md:px-8 py-4 bg-white/95 backdrop-blur-sm border-t border-slate-200 rounded-b-2xl space-y-2"
      >
        {step3Blocker && (
          <div className="text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2">
            {step3Blocker}
          </div>
        )}
        <p className="text-[11px] text-slate-500 text-right">
          Tiếp theo: chọn màn chào và lễ tân.
        </p>
        <div className="flex justify-between items-center gap-3">
          <button
            type="button"
            onClick={onPrev}
            className="px-5 py-2.5 rounded-xl text-xs font-bold bg-slate-100 text-slate-700 hover:bg-slate-200 cursor-pointer"
          >
            ← Quay lại Bước 2
          </button>
          <button
            type="button"
            onClick={onSaveAndNext}
            disabled={loading || Boolean(step3Blocker)}
            className="px-6 py-2.5 rounded-xl text-xs font-bold text-white shadow-sm cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            style={{ backgroundColor: "#0A2969" }}
          >
            {loading
              ? "Đang lưu..."
              : returnToReview
              ? "Lưu & Quay lại Kiểm tra"
              : "Lưu & Tiếp tục Bước 4 →"}
          </button>
        </div>
      </div>

      {/* Full-size System Template Preview Modal (U4.4) */}
      {fullPreviewTemplate && (
        <div
          data-testid="step3-template-full-preview-modal"
          className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Xem thiệp kích thước lớn — {fullPreviewTemplate.name}
                </h3>
                <p className="text-[11px] text-slate-500">
                  Dữ liệu thật của sự kiện kết hợp tên khách mẫu
                </p>
              </div>
              <button
                type="button"
                onClick={() => setFullPreviewTemplate(null)}
                className="px-2.5 py-1 rounded-lg bg-slate-100 text-xs font-bold text-slate-600 cursor-pointer"
              >
                Đóng ✕
              </button>
            </div>

            {(() => {
              const vis =
                TEMPLATE_VISUALS[fullPreviewTemplate.key] || TEMPLATE_VISUALS["navy-sang-trong"];
              return (
                <div
                  className="rounded-2xl p-6 flex flex-col items-center justify-between text-center shadow-lg mx-auto aspect-[4/5]"
                  style={{
                    background: vis.bg,
                    color: vis.text,
                    border: `3px solid ${vis.border || vis.accent}`,
                  }}
                >
                  <div className="space-y-1.5 w-full">
                    <div
                      className="text-[11px] font-bold tracking-[0.2em] uppercase"
                      style={{ color: vis.accent }}
                    >
                      {vis.subtitle}
                    </div>
                    <div className="text-lg font-extrabold leading-snug">
                      {eventName || "Tên sự kiện"}
                    </div>
                    <div className="text-xs opacity-85">
                      {eventDateTime || "09:00 — Theo lịch sự kiện"}
                    </div>
                    <div className="text-xs opacity-85">{location || "Địa điểm sự kiện"}</div>
                  </div>

                  <div className="my-4 py-3 px-4 rounded-xl border border-current/20 w-full space-y-1">
                    <div className="text-[10px] uppercase tracking-wider opacity-75">
                      Trân trọng kính mời
                    </div>
                    <div className="text-xl font-black">Nguyễn Văn A (Mẫu)</div>
                    <div className="text-xs opacity-90">Sàn Picity • Khách VIP</div>
                  </div>

                  <div className="bg-white text-slate-900 rounded-xl px-4 py-3 shadow-sm space-y-1">
                    <div className="w-20 h-20 mx-auto border-2 border-slate-900 rounded-lg flex items-center justify-center font-mono text-xs font-bold">
                      [MÃ QR]
                    </div>
                    <div className="font-mono text-xs font-bold text-[#0A2969]">PCT-8888</div>
                  </div>
                  {poweredBy?.visible && poweredBy.text && (
                    <div
                      data-testid="wizard-preview-powered-by"
                      className="text-[10px] font-semibold opacity-75 pt-1"
                    >
                      {poweredBy.text}
                    </div>
                  )}
                </div>
              );
            })()}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setFullPreviewTemplate(null)}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-100 text-slate-700 cursor-pointer"
              >
                Đóng
              </button>
              {!isTemplateLocked && (
                <button
                  type="button"
                  onClick={() => {
                    setTemplateMode("SYSTEM");
                    setSelectedTemplateId(fullPreviewTemplate.id);
                    setSelectedTemplateKey(fullPreviewTemplate.key);
                    setFullPreviewTemplate(null);
                  }}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-white cursor-pointer"
                  style={{ backgroundColor: "#0A2969" }}
                >
                  Chọn mẫu thiệp này
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 4-Step Template Change Modal (§19.2) */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Luồng đổi mẫu thiệp 4 bước (Bước {modalStep}/4)
                </h3>
                <p className="text-[11px] text-slate-500">
                  Áp dụng đồng bộ cho {activeRegistrationCount} vé đang hiệu lực
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-2.5 py-1 rounded-lg bg-slate-100 text-xs font-bold text-slate-600 cursor-pointer"
              >
                Đóng ✕
              </button>
            </div>

            {changeError && (
              <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-xl px-4 py-2.5 text-xs">
                {changeError}
              </div>
            )}

            {/* Step 1 & 2: Select & Side-by-side Preview */}
            {(modalStep === 1 || modalStep === 2) && (
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    1. Chọn mẫu thiệp mới
                  </label>
                  <select
                    value={targetMode === "CUSTOM_IMAGE" ? "__CUSTOM_IMAGE__" : targetTemplateId}
                    onChange={(e) => {
                      if (e.target.value === "__CUSTOM_IMAGE__") {
                        setTargetMode("CUSTOM_IMAGE");
                      } else {
                        setTargetMode("SYSTEM");
                        setTargetTemplateId(e.target.value);
                      }
                    }}
                    className="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-200 bg-white"
                  >
                    {templates.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}{" "}
                        {templateMode === "SYSTEM" && t.id === selectedTemplateId ? "(Hiện tại)" : ""}
                      </option>
                    ))}
                    <option value="__CUSTOM_IMAGE__">
                      Hình thiết kế sẵn (1080×1350){" "}
                      {templateMode === "CUSTOM_IMAGE" ? "(Hiện tại)" : ""}
                    </option>
                  </select>
                </div>

                {targetMode === "CUSTOM_IMAGE" ? (
                  <CustomInvitationEditor
                    eventId={eventId}
                    eventName={eventName}
                    location={location}
                    customBackgroundUrl={modalCustomBg}
                    setCustomBackgroundUrl={setModalCustomBg}
                    customLayout={modalCustomLayout}
                    setCustomLayout={setModalCustomLayout}
                    disabled={false}
                  />
                ) : (
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-bold text-slate-500 uppercase">
                        Mẫu cũ:{" "}
                        {templateMode === "CUSTOM_IMAGE"
                          ? "Hình thiết kế sẵn"
                          : currentTmpl?.name}
                      </div>
                      <MiniCardPreview
                        templateKey={currentTmpl?.key || selectedTemplateKey}
                        eventName={eventName}
                        location={location}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-bold text-blue-900 uppercase">
                        Mẫu mới: {targetTmpl?.name}
                      </div>
                      <MiniCardPreview
                        templateKey={targetTmpl?.key || selectedTemplateKey}
                        eventName={eventName}
                        location={location}
                      />
                    </div>
                  </div>
                )}

                <div className="bg-rose-50 border border-rose-200 text-rose-900 rounded-xl p-3 text-xs space-y-1">
                  <div className="font-bold">⚠️ Cảnh báo tác động:</div>
                  <p className="text-[11px]">
                    Đã có <strong>{activeRegistrationCount}</strong> thiệp phát hành trước đó. Khi áp
                    dụng, hệ thống sẽ tạo lại toàn bộ file PNG theo mẫu mới và yêu cầu gửi lại email
                    thiệp mới — các email đã gửi trước đây không thể thu hồi từ hộp thư người nhận.
                  </p>
                </div>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-100 text-slate-700 cursor-pointer"
                  >
                    Huỷ
                  </button>
                  <button
                    type="button"
                    disabled={
                      changeBusy ||
                      (targetMode === "SYSTEM" &&
                        (!targetTemplateId ||
                          (templateMode === "SYSTEM" && targetTemplateId === selectedTemplateId)))
                    }
                    onClick={handleApplyRerenderOnly}
                    className="px-5 py-2 rounded-xl text-xs font-bold text-white cursor-pointer disabled:opacity-50"
                    style={{ backgroundColor: "#0A2969" }}
                  >
                    {changeBusy
                      ? "Đang tạo lại thiệp..."
                      : `Bước 2: Áp dụng & Tạo lại ${activeRegistrationCount} thiệp`}
                  </button>
                </div>
              </div>
            )}

            {/* Step 3: Mandatory Confirm Email Resend */}
            {modalStep === 3 && (
              <div className="space-y-4 text-xs">
                <div className="bg-amber-50 border border-amber-200 text-amber-950 rounded-xl p-4 space-y-1.5">
                  <div className="font-bold">
                    ✓ Đã cập nhật mẫu mới & tạo lại {changeResult?.reRenderedCount || 0} thiệp
                  </div>
                  <p className="text-[11px]">
                    Việc đổi mẫu chỉ coi là hoàn tất sau khi xác nhận gửi lại email thiệp mời mới nhất
                    cho các đăng ký có email để khách cầm bản mới nhất.
                  </p>
                </div>

                <div className="flex flex-wrap justify-between gap-2">
                  {(previousTemplateId || previousInvitationConfig) && (
                    <button
                      type="button"
                      disabled={changeBusy}
                      onClick={handleRevertInSession}
                      className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-100 text-slate-700 hover:bg-slate-200 cursor-pointer"
                    >
                      ↩ Bước 4: Hoàn tác về mẫu cũ
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={changeBusy}
                    onClick={handleConfirmResendEmails}
                    className="px-5 py-2 rounded-xl text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 cursor-pointer disabled:opacity-50"
                  >
                    {changeBusy
                      ? "Đang xếp hàng gửi email..."
                      : "Bước 3: Xác nhận gửi lại email thiệp"}
                  </button>
                </div>
              </div>
            )}

            {/* Step 4: Completed + In-Session Undo */}
            {modalStep === 4 && (
              <div className="space-y-4 text-xs">
                <div className="bg-emerald-50 border border-emerald-200 text-emerald-950 rounded-xl p-4 space-y-1">
                  <div className="font-bold">✓ Hoàn tất đổi mẫu thiệp & gửi lại email</div>
                  <p className="text-[11px]">
                    Đã tạo lại <strong>{changeResult?.reRenderedCount || 0}</strong> thiệp và đưa{" "}
                    <strong>{changeResult?.queuedEmailCount || 0}</strong> email vào hàng đợi gửi.
                    (Lưu ý: Email đã gửi không thu hồi được nếu hoàn tác.)
                  </p>
                </div>

                <div className="flex justify-between">
                  {(previousTemplateId || previousInvitationConfig) && (
                    <button
                      type="button"
                      disabled={changeBusy}
                      onClick={handleRevertInSession}
                      className="px-4 py-2 rounded-xl text-xs font-bold bg-rose-50 text-rose-800 border border-rose-200 hover:bg-rose-100 cursor-pointer"
                    >
                      ↩ Hoàn tác về mẫu cũ (tạo lại thiệp cũ)
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="px-5 py-2 rounded-xl text-xs font-bold text-white cursor-pointer"
                    style={{ backgroundColor: "#0A2969" }}
                  >
                    Đóng
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
