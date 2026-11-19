"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  fromVietnamDatetimeLocalInput,
  formatVietnamCompactDateTime,
} from "@/lib/format/datetime";
import { WizardExampleBar, WizardExampleBanner, FieldHelpButton } from "./wizard-example-bar";
import { DEFAULT_CONSENT_TEXT_VERSION } from "@/lib/presets";

export interface WizardAgency {
  id: string;
  name: string;
  quota: number | null;
  isActive: boolean;
}

export interface WizardAttendeeType {
  id: string;
  code: string;
  name: string;
  colorHex: string;
  quota: number | null;
  publicSelectable: boolean;
  receptionNote: string | null;
  isActive: boolean;
}

export interface WizardTimeSlot {
  id: string;
  label: string;
  startsAt: string;
  endsAt: string;
  capacity: number | null;
  isActive: boolean;
}

export interface CustomFormField {
  key: string;
  label: string;
  type: "text" | "number" | "select";
  required: boolean;
  enabled?: boolean;
  options?: string[];
}

export interface WizardFormConfig {
  requireSaleCode: boolean;
  saleCodeEnabled?: boolean;
  requireAgency: boolean;
  requireAvatar?: boolean;
  avatarEnabled?: boolean;
  showRemainingCapacity?: boolean;
  submitLabel?: string;
  customFields: CustomFormField[];
}

interface InviteEntrySummary {
  id: string;
  fullName: string | null;
  phone: string;
  email: string | null;
  status: string;
}

export interface WizardConsentConfig {
  textVersion: string;
  checkboxLabel: string;
}

interface WizardStep2SetupProps {
  eventId: string;
  eventStartsAt: string;
  eventEndsAt: string;
  registrationMode: "OPEN" | "APPROVAL" | "INVITE_ONLY";
  setRegistrationMode: (val: "OPEN" | "APPROVAL" | "INVITE_ONLY") => void;
  slotsEnabled: boolean;
  setSlotsEnabled: (val: boolean) => void;
  companionsEnabled: boolean;
  setCompanionsEnabled: (val: boolean) => void;
  allowDuplicatePhone?: boolean;
  setAllowDuplicatePhone?: (val: boolean) => void;
  formConfig: WizardFormConfig;
  setFormConfig: (val: WizardFormConfig) => void;
  consentConfig?: WizardConsentConfig;
  setConsentConfig?: (val: WizardConsentConfig) => void;
  agencies: WizardAgency[];
  setAgencies: React.Dispatch<React.SetStateAction<WizardAgency[]>>;
  attendeeTypes: WizardAttendeeType[];
  setAttendeeTypes: React.Dispatch<React.SetStateAction<WizardAttendeeType[]>>;
  timeSlots: WizardTimeSlot[];
  setTimeSlots: React.Dispatch<React.SetStateAction<WizardTimeSlot[]>>;
  confirmImportLater: boolean;
  setConfirmImportLater: (val: boolean) => void;
  inviteCount: number;
  setInviteCount: (val: number) => void;
  loading: boolean;
  returnToReview?: boolean;
  focusTarget?: { section?: string; fieldKey?: string } | null;
  onPrev: () => void;
  onSaveAndNext: () => void;
}

export function WizardStep2Setup({
  eventId,
  eventStartsAt,
  eventEndsAt,
  registrationMode,
  setRegistrationMode,
  slotsEnabled,
  setSlotsEnabled,
  companionsEnabled,
  setCompanionsEnabled,
  allowDuplicatePhone = false,
  setAllowDuplicatePhone,
  formConfig,
  setFormConfig,
  consentConfig = {
    textVersion: DEFAULT_CONSENT_TEXT_VERSION,
    checkboxLabel: "Tôi đã đọc và đồng ý với Chính sách quyền riêng tư",
  },
  setConsentConfig,
  agencies,
  setAgencies,
  attendeeTypes,
  setAttendeeTypes,
  timeSlots,
  setTimeSlots,
  confirmImportLater,
  setConfirmImportLater,
  inviteCount,
  setInviteCount,
  loading,
  returnToReview = false,
  focusTarget = null,
  onPrev,
  onSaveAndNext,
}: WizardStep2SetupProps) {
  const [sectionError, setSectionError] = useState<string | null>(null);
  const [sectionNotice, setSectionNotice] = useState<string | null>(null);
  const [busyItem, setBusyItem] = useState(false);

  useEffect(() => {
    if (!focusTarget?.section || typeof document === "undefined") return;
    const idMap: Record<string, string> = {
      agencies: "wizard-step2-agencies",
      timeSlots: "wizard-step2-timeslots",
      customFields: focusTarget.fieldKey
        ? `wizard-step2-field-${focusTarget.fieldKey}`
        : "wizard-step2-customfields",
    };
    const elId = idMap[focusTarget.section];
    const el =
      (elId ? document.getElementById(elId) : null) ||
      document.getElementById(`wizard-step2-${focusTarget.section.toLowerCase()}`);
    if (el && typeof el.scrollIntoView === "function") {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [focusTarget]);

  // Agency form
  const [newAgencyName, setNewAgencyName] = useState("");
  const [newAgencyQuota, setNewAgencyQuota] = useState("");
  const [agencyInlineNotice, setAgencyInlineNotice] = useState<string | null>(null);

  // Attendee Type form
  const [newTypeCode, setNewTypeCode] = useState("");
  const [newTypeName, setNewTypeName] = useState("");
  const [newTypeColor, setNewTypeColor] = useState("#0A2969");
  const [newTypeQuota, setNewTypeQuota] = useState("");
  const [newTypePublic, setNewTypePublic] = useState(true);
  const [newTypeNote, setNewTypeNote] = useState("");

  // Time Slot form
  const [newSlotLabel, setNewSlotLabel] = useState("");
  const [newSlotStart, setNewSlotStart] = useState(() => eventStartsAt || "");
  const [newSlotEnd, setNewSlotEnd] = useState(() => eventEndsAt || "");
  const [newSlotCap, setNewSlotCap] = useState("");

  useEffect(() => {
    if (!newSlotStart && eventStartsAt) setNewSlotStart(eventStartsAt);
    if (!newSlotEnd && eventEndsAt) setNewSlotEnd(eventEndsAt);
  }, [eventStartsAt, eventEndsAt, newSlotStart, newSlotEnd]);

  // Custom field form (§10.4)
  const [newFieldLabel, setNewFieldLabel] = useState("");
  const [newFieldType, setNewFieldType] = useState<"text" | "number" | "select">("text");
  const [newFieldOptions, setNewFieldOptions] = useState("");
  const [newFieldRequired, setNewFieldRequired] = useState(false);
  const [previewFieldKey, setPreviewFieldKey] = useState<string | null>(null);

  // Invites Excel import (#27)
  const [invitesList, setInvitesList] = useState<InviteEntrySummary[]>([]);
  const [importSummary, setImportSummary] = useState<{
    totalRows: number;
    importedCount: number;
    duplicateCount: number;
    errorCount: number;
    errors: Array<{ row: number; reason: string }>;
  } | null>(null);
  const [importingFile, setImportingFile] = useState(false);
  const [step2UsingExample, setStep2UsingExample] = useState(false);

  useEffect(() => {
    if (!newSlotStart && eventStartsAt) setNewSlotStart(eventStartsAt);
    if (!newSlotEnd && eventEndsAt) setNewSlotEnd(eventEndsAt);
  }, [eventStartsAt, eventEndsAt, newSlotStart, newSlotEnd]);

  const loadInvites = useCallback(async () => {
    try {
      const res = await fetch(`/api/admin/events/${eventId}/invites?page=1&pageSize=10`);
      if (!res.ok) return;
      const data = await res.json();
      setInvitesList(data.items || []);
      setInviteCount(Number(data.total || 0));
    } catch {
      // Optional
    }
  }, [eventId, setInviteCount]);

  useEffect(() => {
    if (eventId) {
      loadInvites();
    }
  }, [eventId, loadInvites]);

  async function refreshAllLists() {
    const [agRes, atRes, tsRes] = await Promise.all([
      fetch(`/api/admin/events/${eventId}/agencies`),
      fetch(`/api/admin/events/${eventId}/attendee-types`),
      fetch(`/api/admin/events/${eventId}/time-slots`),
    ]);
    if (agRes.ok) {
      const d = await agRes.json();
      setAgencies(d.agencies || []);
    }
    if (atRes.ok) {
      const d = await atRes.json();
      setAttendeeTypes(d.attendeeTypes || []);
    }
    if (tsRes.ok) {
      const d = await tsRes.json();
      setTimeSlots(d.timeSlots || []);
    }
  }

  async function handleAddAgency() {
    if (!newAgencyName.trim()) return;
    try {
      setBusyItem(true);
      setSectionError(null);
      const res = await fetch(`/api/admin/events/${eventId}/agencies`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newAgencyName.trim(),
          quota: newAgencyQuota !== "" ? Number(newAgencyQuota) : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || "Lỗi thêm Sàn");
      setNewAgencyName("");
      setNewAgencyQuota("");
      await refreshAllLists();
      setSectionNotice("Đã thêm Sàn mới");
    } catch (err: any) {
      setSectionError(err.message);
    } finally {
      setBusyItem(false);
    }
  }

  async function handlePatchAgency(agencyId: string, patch: Record<string, any>) {
    if (patch.isActive === false && activeAgenciesCount <= 1) {
      const msg = "Không thể tắt Sàn cuối cùng — Sự kiện phải giữ ít nhất 1 Sàn hoạt động.";
      setAgencyInlineNotice(msg);
      setSectionError(msg);
      return;
    }
    try {
      setBusyItem(true);
      setSectionError(null);
      setAgencyInlineNotice(null);
      const res = await fetch(`/api/admin/events/${eventId}/agencies`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ agencyId, ...patch }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || "Lỗi cập nhật Sàn");
      await refreshAllLists();
    } catch (err: any) {
      setAgencyInlineNotice(err.message);
      setSectionError(err.message);
    } finally {
      setBusyItem(false);
    }
  }

  async function handleDeleteAgency(agencyId: string) {
    try {
      setBusyItem(true);
      setSectionError(null);
      const res = await fetch(
        `/api/admin/events/${eventId}/agencies?agencyId=${encodeURIComponent(agencyId)}`,
        { method: "DELETE" }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || "Lỗi xoá Sàn");
      await refreshAllLists();
      setSectionNotice(
        data.deactivated
          ? "Sàn đã có dữ liệu đăng ký nên được chuyển sang trạng thái Đã ẩn."
          : "Đã xoá Sàn khỏi sự kiện."
      );
    } catch (err: any) {
      setSectionError(err.message);
    } finally {
      setBusyItem(false);
    }
  }

  async function handleAddAttendeeType() {
    if (!newTypeCode.trim() || !newTypeName.trim()) {
      setSectionError("Vui lòng nhập mã loại và tên loại người tham dự");
      return;
    }
    try {
      setBusyItem(true);
      setSectionError(null);
      const res = await fetch(`/api/admin/events/${eventId}/attendee-types`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: newTypeCode.trim().toUpperCase(),
          name: newTypeName.trim(),
          colorHex: newTypeColor,
          quota: newTypeQuota !== "" ? Number(newTypeQuota) : null,
          publicSelectable: newTypePublic,
          receptionNote: newTypeNote.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || "Lỗi thêm loại khách");
      setNewTypeCode("");
      setNewTypeName("");
      setNewTypeQuota("");
      setNewTypeNote("");
      await refreshAllLists();
      setSectionNotice("Đã thêm loại người tham dự");
    } catch (err: any) {
      setSectionError(err.message);
    } finally {
      setBusyItem(false);
    }
  }

  async function handlePatchAttendeeType(typeId: string, patch: Record<string, any>) {
    try {
      setBusyItem(true);
      setSectionError(null);
      const res = await fetch(`/api/admin/events/${eventId}/attendee-types`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ typeId, ...patch }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || "Lỗi cập nhật loại khách");
      await refreshAllLists();
    } catch (err: any) {
      setSectionError(err.message);
    } finally {
      setBusyItem(false);
    }
  }

  async function handleAddTimeSlot() {
    if (!newSlotLabel.trim() || !newSlotStart || !newSlotEnd) {
      setSectionError("Vui lòng nhập tên khung giờ, thời gian bắt đầu và kết thúc");
      return;
    }
    try {
      setBusyItem(true);
      setSectionError(null);
      const res = await fetch(`/api/admin/events/${eventId}/time-slots`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          label: newSlotLabel.trim(),
          startsAt: fromVietnamDatetimeLocalInput(newSlotStart),
          endsAt: fromVietnamDatetimeLocalInput(newSlotEnd),
          capacity: newSlotCap !== "" ? Number(newSlotCap) : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || "Lỗi thêm khung giờ");
      setNewSlotLabel("");
      setNewSlotCap("");
      await refreshAllLists();
      setSectionNotice("Đã thêm khung giờ");
    } catch (err: any) {
      setSectionError(err.message);
    } finally {
      setBusyItem(false);
    }
  }

  async function handlePatchTimeSlot(slotId: string, patch: Record<string, any>) {
    try {
      setBusyItem(true);
      setSectionError(null);
      const res = await fetch(`/api/admin/events/${eventId}/time-slots`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slotId, ...patch }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || "Lỗi cập nhật khung giờ");
      await refreshAllLists();
    } catch (err: any) {
      setSectionError(err.message);
    } finally {
      setBusyItem(false);
    }
  }

  function handleAddCustomField() {
    if (!newFieldLabel.trim()) return;
    const key = newFieldLabel
      .trim()
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d")
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/(^_|_$)/g, "") || `field_${Date.now()}`;

    const nextFields: CustomFormField[] = [
      ...(formConfig.customFields || []),
      {
        key,
        label: newFieldLabel.trim(),
        type: newFieldType,
        required: newFieldRequired,
        enabled: true,
        ...(newFieldType === "select"
          ? {
              options: newFieldOptions
                .split(",")
                .map((s) => s.trim())
                .filter(Boolean),
            }
          : {}),
      },
    ];
    setFormConfig({ ...formConfig, customFields: nextFields });
    setNewFieldLabel("");
    setNewFieldOptions("");
    setNewFieldRequired(false);
  }

  function handleRemoveCustomField(idx: number) {
    const removed = (formConfig.customFields || [])[idx];
    if (removed && previewFieldKey === `custom:${removed.key}`) {
      setPreviewFieldKey(null);
    }
    setFormConfig({
      ...formConfig,
      customFields: (formConfig.customFields || []).filter((_, i) => i !== idx),
    });
  }

  function handlePatchCustomField(idx: number, patch: Partial<CustomFormField>) {
    setFormConfig({
      ...formConfig,
      customFields: (formConfig.customFields || []).map((cf, i) =>
        i === idx ? { ...cf, ...patch } : cf
      ),
    });
  }

  function renderGuestFieldPreview(fieldKey: string, cf?: CustomFormField) {
    const activeAgencyNames = agencies.filter((a) => a.isActive).map((a) => a.name);
    const activeSlotLabels = timeSlots.filter((s) => s.isActive).map((s) => s.label);

    return (
      <div
        data-testid={`guest-field-preview-${fieldKey}`}
        className="mt-2 rounded-xl border border-blue-200 bg-white p-3.5 shadow-xs space-y-2"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wide text-blue-900">
            Xem trước trên form khách
          </span>
          <button
            type="button"
            onClick={() => setPreviewFieldKey(null)}
            className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
          >
            Đóng preview ✕
          </button>
        </div>

        {fieldKey === "fullName" && (
          <div>
            <label className="block text-xs font-semibold text-slate-800 mb-1">
              Họ và tên <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              readOnly
              value=""
              placeholder="Nguyễn Văn A"
              className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-slate-50 text-xs text-slate-700"
            />
          </div>
        )}

        {fieldKey === "phone" && (
          <div>
            <label className="block text-xs font-semibold text-slate-800 mb-1">
              Số điện thoại <span className="text-rose-500">*</span>
            </label>
            <input
              type="tel"
              readOnly
              value=""
              placeholder="0901234567"
              className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-slate-50 text-xs text-slate-700"
            />
          </div>
        )}

        {fieldKey === "email" && (
          <div>
            <label className="block text-xs font-semibold text-slate-800 mb-1">
              Email nhận thiệp mời <span className="text-rose-500">*</span>
            </label>
            <input
              type="email"
              readOnly
              value=""
              placeholder="ten@example.com…"
              className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-slate-50 text-xs text-slate-700"
            />
          </div>
        )}

        {fieldKey === "agency" && (
          <div>
            <label className="block text-xs font-semibold text-slate-800 mb-1">
              Sàn / Đại lý phân phối <span className="text-rose-500">*</span>
            </label>
            <select
              disabled
              className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-slate-50 text-xs text-slate-700"
            >
              <option>
                — Chọn sàn — ({activeAgencyNames.slice(0, 3).join(", ") || "Chưa có Sàn"})
              </option>
            </select>
          </div>
        )}

        {fieldKey === "avatar" && (
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-800">
              Ảnh đại diện của bạn{" "}
              {formConfig.requireAvatar ? (
                <span className="text-rose-500">*</span>
              ) : (
                <span className="text-[11px] font-normal text-slate-500">(không bắt buộc)</span>
              )}
            </label>
            {formConfig.avatarEnabled === false ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-3 text-[11px] text-slate-500">
                Đang tắt — mục tải ảnh đại diện sẽ ẩn khỏi biểu mẫu công khai.
              </div>
            ) : (
              <div className="rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 p-3 text-center space-y-1">
                <div className="text-xs font-semibold text-slate-800">
                  Tải ảnh đại diện lên — kéo thả ảnh vào đây hoặc bấm để chọn
                </div>
                <div className="text-[11px] text-slate-500">
                  Ảnh vuông, rõ mặt. JPG/PNG, tối đa 5MB.
                </div>
              </div>
            )}
          </div>
        )}

        {fieldKey === "saleCode" && (
          <div>
            <label className="block text-xs font-semibold text-slate-800 mb-1">
              Mã nhân viên Sale{" "}
              {formConfig.requireSaleCode ? (
                <span className="text-rose-500">*</span>
              ) : (
                <span className="text-[11px] font-normal text-slate-500">(tuỳ chọn)</span>
              )}
            </label>
            <input
              type="text"
              readOnly
              value=""
              placeholder="VD: SALE001"
              className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-slate-50 text-xs text-slate-700"
            />
          </div>
        )}

        {fieldKey === "timeSlot" && (
          <div>
            <label className="block text-xs font-semibold text-slate-800 mb-1">
              Khung giờ tham dự <span className="text-rose-500">*</span>
            </label>
            <select
              disabled
              className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-slate-50 text-xs text-slate-700"
            >
              <option>
                {activeSlotLabels.length > 0
                  ? `${activeSlotLabels[0]} (Còn chỗ)`
                  : "Ca sáng 09:00 (Còn chỗ)"}
              </option>
            </select>
          </div>
        )}

        {fieldKey === "companions" && (
          <div>
            <label className="block text-xs font-semibold text-slate-800 mb-1">
              Số người đi cùng dự kiến (0–10)
            </label>
            <div className="flex items-center gap-2 text-xs text-slate-700">
              <span className="w-8 h-8 rounded-lg border border-slate-300 bg-slate-50 inline-flex items-center justify-center font-bold">
                -
              </span>
              <span className="w-8 text-center font-bold">0</span>
              <span className="w-8 h-8 rounded-lg border border-slate-300 bg-slate-50 inline-flex items-center justify-center font-bold">
                +
              </span>
              <span className="text-[11px] text-slate-500">(Hiển thị trong mục Thêm thông tin)</span>
            </div>
          </div>
        )}

        {cf && (
          <div>
            <label className="block text-xs font-semibold text-slate-800 mb-1">
              {cf.label} {cf.required && <span className="text-rose-500">*</span>}
            </label>
            {cf.type === "select" ? (
              <select
                disabled
                className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-slate-50 text-xs text-slate-700"
              >
                <option>
                  -- Chọn {cf.label} -- ({(cf.options || []).join(", ") || "Chưa có lựa chọn"})
                </option>
              </select>
            ) : (
              <input
                type={cf.type === "number" ? "number" : "text"}
                readOnly
                value=""
                placeholder={`Nhập ${cf.label}…`}
                className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-slate-50 text-xs text-slate-700"
              />
            )}
          </div>
        )}
      </div>
    );
  }

  function renderFieldConfigRow(opts: {
    rowKey: string;
    id?: string;
    label: string;
    description: string;
    badge?: string;
    enabled: boolean;
    enabledDisabled?: boolean;
    onToggleEnabled?: (next: boolean) => void;
    required: boolean;
    requiredDisabled?: boolean;
    onToggleRequired?: (next: boolean) => void;
    customField?: CustomFormField;
    onRemove?: () => void;
    highlighted?: boolean;
  }) {
    const isPreviewOpen = previewFieldKey === opts.rowKey;
    return (
      <div
        key={opts.rowKey}
        id={opts.id}
        data-testid={`step2-field-row-${opts.rowKey}`}
        className={`rounded-xl border p-3 text-xs transition-colors ${
          opts.highlighted
            ? "bg-amber-50 border-2 border-amber-400"
            : "bg-slate-50/70 border-slate-200"
        }`}
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold text-slate-900">{opts.label}</span>
              {opts.badge && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-200 text-slate-700">
                  {opts.badge}
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-500 leading-relaxed">{opts.description}</p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <label
              className={`inline-flex items-center gap-1.5 text-[11px] font-semibold ${
                opts.enabledDisabled
                  ? "text-slate-500 cursor-not-allowed"
                  : "text-slate-700 cursor-pointer"
              }`}
            >
              <input
                type="checkbox"
                aria-label={`Bật/Tắt ${opts.label}`}
                checked={opts.enabled}
                disabled={opts.enabledDisabled}
                onChange={(e) => opts.onToggleEnabled?.(e.target.checked)}
              />
              <span>Bật/Tắt</span>
            </label>

            <label
              className={`inline-flex items-center gap-1.5 text-[11px] font-semibold ${
                opts.requiredDisabled
                  ? "text-slate-500 cursor-not-allowed"
                  : "text-slate-700 cursor-pointer"
              }`}
            >
              <input
                type="checkbox"
                aria-label={`Bắt buộc ${opts.label}`}
                checked={opts.required}
                disabled={opts.requiredDisabled}
                onChange={(e) => opts.onToggleRequired?.(e.target.checked)}
              />
              <span>Bắt buộc</span>
            </label>

            <button
              type="button"
              data-testid={`preview-guest-field-btn-${opts.rowKey}`}
              onClick={() => setPreviewFieldKey(isPreviewOpen ? null : opts.rowKey)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer transition-colors ${
                isPreviewOpen
                  ? "bg-blue-900 text-white border-blue-900"
                  : "bg-white text-blue-900 border-blue-200 hover:bg-blue-50"
              }`}
            >
              {isPreviewOpen ? "Ẩn xem trước" : "Xem trên form khách"}
            </button>

            {opts.onRemove && (
              <button
                type="button"
                onClick={opts.onRemove}
                className="text-rose-600 text-[11px] font-bold hover:underline cursor-pointer"
              >
                Xoá
              </button>
            )}
          </div>
        </div>

        {isPreviewOpen && renderGuestFieldPreview(opts.rowKey, opts.customField)}
      </div>
    );
  }

  async function handleUploadInvites(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setImportingFile(true);
      setSectionError(null);
      setImportSummary(null);
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch(`/api/admin/events/${eventId}/invites/import`, {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || "Lỗi nhập file Excel danh sách mời");
      setImportSummary({
        totalRows: data.totalRows ?? 0,
        importedCount: data.importedCount ?? data.imported ?? 0,
        duplicateCount: data.duplicateCount ?? data.skippedDuplicate ?? 0,
        errorCount: data.errorCount ?? (data.errors?.length || 0),
        errors: data.errors || [],
      });
      await loadInvites();
      setSectionNotice("Đã nhập danh sách mời thành công");
    } catch (err: any) {
      setSectionError(err.message);
    } finally {
      setImportingFile(false);
      e.target.value = "";
    }
  }

  const activeSlotsCount = timeSlots.filter((s) => s.isActive).length;
  const activeAgenciesCount = agencies.filter((a) => a.isActive).length;
  const emptySelectField = (formConfig.customFields || []).find(
    (cf) =>
      cf.enabled !== false &&
      cf.required &&
      cf.type === "select" &&
      (!cf.options || cf.options.length === 0)
  );
  const step2Blocker =
    activeAgenciesCount === 0
      ? "Chưa chọn Sàn nào — chọn ít nhất 1 Sàn đang hoạt động."
      : slotsEnabled && activeSlotsCount === 0
      ? "Chưa chọn khung giờ — chọn ít nhất 1 khung giờ, hoặc tắt chia khung giờ."
      : registrationMode === "INVITE_ONLY" && inviteCount === 0 && !confirmImportLater
      ? "Cần tải danh sách mời hoặc tick 'Nhập danh sách sau' để tiếp tục."
      : emptySelectField
      ? `Còn thiếu: lựa chọn cho trường '${emptySelectField.label}'`
      : null;

  const hasStep2Data = Boolean(
    formConfig.requireSaleCode ||
      (formConfig.customFields || []).length > 0 ||
      slotsEnabled ||
      companionsEnabled
  );

  function applyStep2Example() {
    setRegistrationMode("OPEN");
    setSlotsEnabled(false);
    setCompanionsEnabled(false);
    setFormConfig({
      ...formConfig,
      requireAgency: true,
      requireSaleCode: false,
      saleCodeEnabled: false,
      avatarEnabled: true,
      requireAvatar: false,
      customFields: [],
    });
    setStep2UsingExample(true);
    setSectionNotice("Đã điền ví dụ sẵn: giữ 4 trường bắt buộc (khoá) và tắt các trường bổ sung.");
  }

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-6 md:p-8 shadow-xs space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            Trường đăng ký, Sàn & Khách mời
          </h2>
          <p className="text-xs text-slate-600 mt-1">
            Chọn những thông tin sale phải điền. Càng ít trường, sale đăng ký càng nhanh. Chỉ nên bắt buộc: Họ tên, Số điện thoại.
          </p>
        </div>
        <WizardExampleBar
          hasExistingData={hasStep2Data}
          onApplyExample={applyStep2Example}
          disabled={loading}
        />
      </div>

      <WizardExampleBanner
        show={step2UsingExample}
        disabled={loading}
        onClearExample={() => {
          setSlotsEnabled(false);
          setCompanionsEnabled(false);
          setFormConfig({
            ...formConfig,
            requireAgency: true,
            requireSaleCode: false,
            saleCodeEnabled: false,
            avatarEnabled: false,
            requireAvatar: false,
            customFields: [],
          });
          setSectionNotice(null);
          setStep2UsingExample(false);
        }}
      />

      {sectionError && (
        <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-xl px-4 py-2.5 text-xs font-medium">
          {sectionError}
        </div>
      )}
      {sectionNotice && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl px-4 py-2.5 text-xs font-medium">
          {sectionNotice}
        </div>
      )}
      {registrationMode === "INVITE_ONLY" && inviteCount === 0 && !confirmImportLater && (
        <div
          data-testid="step2-invite-blocker-top"
          className="bg-amber-50 border border-amber-200 text-amber-900 rounded-xl px-4 py-2.5 text-xs font-medium flex flex-wrap items-center justify-between gap-2"
        >
          <span>Cần tải danh sách mời hoặc tick &lsquo;Nhập danh sách sau&rsquo; để tiếp tục.</span>
          <a
            href="#wizard-step2-invites"
            className="text-xs font-bold text-blue-900 hover:underline shrink-0"
          >
            Đi tới Danh sách mời ↓
          </a>
        </div>
      )}

      {/* 1. Registration Mode */}
      <div className="space-y-2">
        <label className="block text-xs font-bold text-slate-700">Chế độ tiếp nhận đăng ký</label>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {[
            { val: "OPEN", title: "Mở tự do", desc: "Đăng ký có vé QR ngay lập tức" },
            { val: "APPROVAL", title: "Cần BTC duyệt", desc: "Khách chờ duyệt mới nhận vé" },
            { val: "INVITE_ONLY", title: "Theo danh sách mời", desc: "Đối chiếu SĐT file mời Excel" },
          ].map((m) => (
            <button
              key={m.val}
              type="button"
              onClick={() => setRegistrationMode(m.val as any)}
              className={`text-left p-3 rounded-xl border-2 cursor-pointer ${
                registrationMode === m.val
                  ? "border-blue-900 bg-blue-50/40"
                  : "border-slate-200 hover:border-slate-300"
              }`}
            >
              <div className="font-bold text-xs text-slate-900">{m.title}</div>
              <div className="text-[11px] text-slate-500 mt-0.5">{m.desc}</div>
            </button>
          ))}
        </div>
      </div>

      {/* 2. Toggles */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50 p-4 rounded-xl border border-slate-100">
        <label className="flex items-start space-x-3 cursor-pointer">
          <input
            type="checkbox"
            checked={slotsEnabled}
            onChange={(e) => setSlotsEnabled(e.target.checked)}
            className="w-4 h-4 mt-0.5 rounded text-blue-900"
          />
          <div>
            <div className="text-xs font-bold text-slate-800">Chia theo khung giờ tham quan</div>
            <div className="text-[11px] text-slate-500">
              Khách chọn khung giờ còn chỗ khi đăng ký
            </div>
          </div>
        </label>

        <label className="flex items-start space-x-3 cursor-pointer">
          <input
            type="checkbox"
            checked={companionsEnabled}
            onChange={(e) => setCompanionsEnabled(e.target.checked)}
            className="w-4 h-4 mt-0.5 rounded text-blue-900"
          />
          <div>
            <div className="text-xs font-bold text-slate-800">Cho phép nhập người đi cùng</div>
            <div className="text-[11px] text-slate-500">
              Tính tổng số người giữ chỗ vào sức chứa
            </div>
          </div>
        </label>

        {setAllowDuplicatePhone && (
          <label className="flex items-start space-x-3 cursor-pointer sm:col-span-2 pt-2 border-t border-slate-200/80">
            <input
              type="checkbox"
              data-testid="wizard-step2-allow-duplicate-phone"
              checked={allowDuplicatePhone}
              onChange={(e) => setAllowDuplicatePhone(e.target.checked)}
              className="w-4 h-4 mt-0.5 rounded text-blue-900"
            />
            <div>
              <div className="text-xs font-bold text-slate-800">
                Cho phép 1 SĐT đăng ký nhiều lần
              </div>
              <div className="text-[11px] text-slate-500">
                Tắt: 1 SĐT chỉ đăng ký 1 lần, khách nhập trùng sẽ được cảnh báo ngay. Bật: cho phép đăng ký lại, tối đa 3 lần/SĐT.
              </div>
            </div>
          </label>
        )}
      </div>

      {/* 3. Time Slots CRUD (#26 — chỉ hiện khi bật Chia theo khung giờ) */}
      {(slotsEnabled || focusTarget?.section === "timeSlots") && (
        <div
          id="wizard-step2-timeslots"
          className={`border rounded-xl p-4 space-y-3 ${
            focusTarget?.section === "timeSlots"
              ? "border-amber-400 ring-2 ring-amber-200"
              : "border-slate-200"
          }`}
        >
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-xs font-bold text-slate-900">
              Khung giờ tham quan ({activeSlotsCount} hoạt động)
            </h3>
            <p className="text-[11px] text-slate-500">
              {slotsEnabled
                ? "Sự kiện bật khung giờ cần tối thiểu 1 khung giờ hoạt động để Mở đăng ký."
                : "Đang tắt chia khung giờ (có thể bật ở trên nếu cần)."}
            </p>
          </div>
        </div>

        {slotsEnabled && activeSlotsCount === 0 && (
          <div className="bg-amber-50 border border-amber-200 text-amber-900 rounded-lg px-3 py-2 text-[11px] font-medium">
            ⚠️ Chưa có khung giờ nào đang hoạt động. Vui lòng thêm ít nhất 1 khung giờ bên dưới trước khi mở đăng ký.
          </div>
        )}

        <div className="space-y-2">
          {timeSlots.map((sl) => (
            <div
              key={sl.id}
              className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-50 border border-slate-100 text-xs"
            >
              <div>
                <span className="font-bold text-slate-800">{sl.label}</span>
                <span className="text-[11px] text-slate-500 ml-2">
                  ({formatVietnamCompactDateTime(sl.startsAt)} →{" "}
                  {new Date(sl.endsAt).toLocaleTimeString("vi-VN", {
                    hour: "2-digit",
                    minute: "2-digit",
                    timeZone: "Asia/Ho_Chi_Minh",
                  })}
                  )
                </span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={0}
                  defaultValue={sl.capacity ?? ""}
                  placeholder="Không giới hạn"
                  onBlur={(e) => {
                    const nextCap = e.target.value !== "" ? Number(e.target.value) : null;
                    if (nextCap !== sl.capacity) {
                      handlePatchTimeSlot(sl.id, { capacity: nextCap });
                    }
                  }}
                  className="w-28 px-2 py-1 text-[11px] rounded border border-slate-200 bg-white"
                  title="Sức chứa khung giờ"
                />
                <button
                  type="button"
                  disabled={busyItem}
                  onClick={() => handlePatchTimeSlot(sl.id, { isActive: !sl.isActive })}
                  className={`px-2 py-1 rounded text-[11px] font-bold cursor-pointer ${
                    sl.isActive
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-slate-200 text-slate-600"
                  }`}
                >
                  {sl.isActive ? "Đang bật" : "Đã tắt"}
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 pt-1">
          <input
            type="text"
            value={newSlotLabel}
            onChange={(e) => setNewSlotLabel(e.target.value)}
            placeholder="Tên ca (VD: Ca sáng 09:00)"
            className="px-2.5 py-2 text-xs rounded-lg border border-slate-200"
          />
          <input
            type="datetime-local"
            value={newSlotStart}
            onChange={(e) => setNewSlotStart(e.target.value)}
            className="px-2.5 py-2 text-xs rounded-lg border border-slate-200"
          />
          <input
            type="datetime-local"
            value={newSlotEnd}
            onChange={(e) => setNewSlotEnd(e.target.value)}
            className="px-2.5 py-2 text-xs rounded-lg border border-slate-200"
          />
          <div className="flex gap-2">
            <input
              type="number"
              min={1}
              value={newSlotCap}
              onChange={(e) => setNewSlotCap(e.target.value)}
              placeholder="Sức chứa"
              className="w-24 px-2.5 py-2 text-xs rounded-lg border border-slate-200"
            />
            <button
              type="button"
              disabled={busyItem}
              onClick={handleAddTimeSlot}
              className="flex-1 px-3 py-2 rounded-lg text-xs font-bold text-white cursor-pointer"
              style={{ backgroundColor: "#0A2969" }}
            >
              + Thêm ca
            </button>
          </div>
        </div>
        </div>
      )}

      {/* 4. Agencies & Quotas CRUD */}
      <div
        id="wizard-step2-agencies"
        className={`border rounded-xl p-4 space-y-3 ${
          focusTarget?.section === "agencies"
            ? "border-amber-400 ring-2 ring-amber-200"
            : "border-slate-200"
        }`}
      >
        <div>
          <h3 className="text-xs font-bold text-slate-900">
            Sàn phân phối & Hạn mức từng Sàn ({agencies.filter((a) => a.isActive).length})
          </h3>
          <p className="text-[11px] text-slate-500">
            Để trống hạn mức = không giới hạn riêng cho Sàn đó. Cần giữ tối thiểu 1 Sàn ở trạng thái Hoạt động.
          </p>
        </div>

        {agencyInlineNotice && (
          <div
            role="alert"
            className="p-2.5 rounded-lg bg-amber-50 border border-amber-300 text-amber-900 text-xs font-semibold"
          >
            {agencyInlineNotice}
          </div>
        )}

        <div className="space-y-2">
          {agencies.map((ag) => (
            <div
              key={ag.id}
              className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-50 border border-slate-100 text-xs"
            >
              <input
                type="text"
                defaultValue={ag.name}
                onBlur={(e) => {
                  const v = e.target.value.trim();
                  if (v && v !== ag.name) handlePatchAgency(ag.id, { name: v });
                }}
                className="flex-1 min-w-[160px] px-2 py-1 rounded border border-slate-200 bg-white font-semibold"
              />
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-slate-500">Hạn mức:</span>
                <input
                  type="number"
                  min={0}
                  defaultValue={ag.quota ?? ""}
                  placeholder="Không giới hạn"
                  onBlur={(e) => {
                    const q = e.target.value !== "" ? Number(e.target.value) : null;
                    if (q !== ag.quota) handlePatchAgency(ag.id, { quota: q });
                  }}
                  className="w-28 px-2 py-1 rounded border border-slate-200 bg-white"
                />
                <button
                  type="button"
                  disabled={busyItem}
                  onClick={() => handlePatchAgency(ag.id, { isActive: !ag.isActive })}
                  className={`px-2 py-1 rounded text-[11px] font-bold cursor-pointer ${
                    ag.isActive
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-slate-200 text-slate-600"
                  }`}
                >
                  {ag.isActive ? "Hoạt động" : "Đã ẩn"}
                </button>
                <button
                  type="button"
                  disabled={busyItem}
                  onClick={() => handleDeleteAgency(ag.id)}
                  className="px-2 py-1 rounded text-[11px] font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 cursor-pointer"
                >
                  Xoá
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap gap-2 pt-1">
          <input
            type="text"
            value={newAgencyName}
            onChange={(e) => setNewAgencyName(e.target.value)}
            placeholder="Tên Sàn phân phối mới..."
            className="flex-1 min-w-[180px] px-3 py-2 text-xs rounded-lg border border-slate-200"
          />
          <input
            type="number"
            min={0}
            value={newAgencyQuota}
            onChange={(e) => setNewAgencyQuota(e.target.value)}
            placeholder="Hạn mức (tuỳ chọn)"
            className="w-36 px-3 py-2 text-xs rounded-lg border border-slate-200"
          />
          <button
            type="button"
            disabled={busyItem}
            onClick={handleAddAgency}
            className="px-4 py-2 rounded-lg text-xs font-bold text-white cursor-pointer"
            style={{ backgroundColor: "#0A2969" }}
          >
            + Thêm Sàn
          </button>
        </div>
      </div>

      {/* 5. Attendee Types (#25) */}
      <div className="border border-slate-200 rounded-xl p-4 space-y-3">
        <div>
          <h3 className="text-xs font-bold text-slate-900">
            Loại người tham dự & Hạn mức / Ghi chú lễ tân (#25)
          </h3>
          <p className="text-[11px] text-slate-500">
            Loại có nhãn &ldquo;Khách tự chọn&rdquo; hiện trên form công khai; VIP / Nhân sự nội bộ do BTC gán.
          </p>
        </div>

        <div className="space-y-2">
          {attendeeTypes.map((at) => (
            <div
              key={at.id}
              className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-50 border border-slate-100 text-xs"
            >
              <div className="flex items-center gap-2 min-w-[160px]">
                <span
                  className="w-3 h-3 rounded-full shrink-0"
                  style={{ backgroundColor: at.colorHex }}
                />
                <span className="font-bold text-slate-800">{at.name}</span>
                <span className="text-[10px] font-mono text-slate-400">({at.code})</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="number"
                  min={0}
                  defaultValue={at.quota ?? ""}
                  placeholder="Hạn mức"
                  onBlur={(e) => {
                    const q = e.target.value !== "" ? Number(e.target.value) : null;
                    if (q !== at.quota) handlePatchAttendeeType(at.id, { quota: q });
                  }}
                  className="w-24 px-2 py-1 text-[11px] rounded border border-slate-200 bg-white"
                />
                <input
                  type="text"
                  defaultValue={at.receptionNote ?? ""}
                  placeholder="Ghi chú cho lễ tân..."
                  onBlur={(e) => {
                    const n = e.target.value.trim() || null;
                    if (n !== (at.receptionNote || null)) {
                      handlePatchAttendeeType(at.id, { receptionNote: n });
                    }
                  }}
                  className="w-40 px-2 py-1 text-[11px] rounded border border-slate-200 bg-white"
                />
                <label className="flex items-center gap-1 text-[11px] text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={at.publicSelectable}
                    onChange={(e) =>
                      handlePatchAttendeeType(at.id, { publicSelectable: e.target.checked })
                    }
                  />
                  <span>Tự chọn</span>
                </label>
                <button
                  type="button"
                  disabled={busyItem}
                  onClick={() => handlePatchAttendeeType(at.id, { isActive: !at.isActive })}
                  className={`px-2 py-1 rounded text-[11px] font-bold cursor-pointer ${
                    at.isActive ? "bg-emerald-100 text-emerald-800" : "bg-slate-200 text-slate-600"
                  }`}
                >
                  {at.isActive ? "Bật" : "Tắt"}
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-5 gap-2 pt-1">
          <input
            type="text"
            value={newTypeCode}
            onChange={(e) => setNewTypeCode(e.target.value)}
            placeholder="Mã (VD: PRESS)"
            className="px-2.5 py-2 text-xs rounded-lg border border-slate-200"
          />
          <input
            type="text"
            value={newTypeName}
            onChange={(e) => setNewTypeName(e.target.value)}
            placeholder="Tên loại khách"
            className="px-2.5 py-2 text-xs rounded-lg border border-slate-200"
          />
          <div className="flex items-center gap-1.5">
            <input
              type="color"
              value={newTypeColor}
              onChange={(e) => setNewTypeColor(e.target.value)}
              className="w-9 h-8 rounded border border-slate-200"
            />
            <input
              type="number"
              min={0}
              value={newTypeQuota}
              onChange={(e) => setNewTypeQuota(e.target.value)}
              placeholder="Hạn mức"
              className="flex-1 px-2 py-2 text-xs rounded-lg border border-slate-200"
            />
          </div>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={newTypeNote}
              onChange={(e) => setNewTypeNote(e.target.value)}
              placeholder="Ghi chú lễ tân"
              className="flex-1 px-2 py-2 text-xs rounded-lg border border-slate-200"
            />
            <label className="flex items-center gap-1 text-[11px]">
              <input
                type="checkbox"
                checked={newTypePublic}
                onChange={(e) => setNewTypePublic(e.target.checked)}
              />
              <span>Form</span>
            </label>
          </div>
          <button
            type="button"
            disabled={busyItem}
            onClick={handleAddAttendeeType}
            className="px-3 py-2 rounded-lg text-xs font-bold text-white cursor-pointer"
            style={{ backgroundColor: "#0A2969" }}
          >
            + Thêm loại
          </button>
        </div>
      </div>

      {/* 6. Custom Registration Fields (§10.3 Bước 2, §10.4) */}
      <div
        id="wizard-step2-customfields"
        className={`border rounded-xl p-4 space-y-4 ${
          focusTarget?.section === "customFields"
            ? "border-amber-400 ring-2 ring-amber-200"
            : "border-slate-200"
        }`}
      >
        <div>
          <h3 className="text-xs font-bold text-slate-900">Trường biểu mẫu đăng ký</h3>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Thiết lập từng trường hiển thị trên biểu mẫu công khai. Bấm &ldquo;Xem trên form khách&rdquo; ở mỗi dòng để xem trực tiếp khách hàng sẽ thấy ô gì.
          </p>
        </div>

        {/* Nhóm 1: Trường bắt buộc (khoá, không tắt được) */}
        <div data-testid="step2-required-fields-group" className="space-y-2">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-700">
            Trường bắt buộc (khoá, không tắt được)
          </div>
          <div className="space-y-2">
            {renderFieldConfigRow({
              rowKey: "fullName",
              label: "Họ tên",
              badge: "Khoá",
              description:
                "Khách nhập họ và tên đầy đủ (2–100 ký tự) để in lên thiệp mời và hiển thị trên màn chào.",
              enabled: true,
              enabledDisabled: true,
              required: true,
              requiredDisabled: true,
            })}
            {renderFieldConfigRow({
              rowKey: "phone",
              label: "Số điện thoại",
              badge: "Khoá",
              description:
                "Khách nhập số điện thoại 10 số (bắt đầu bằng 0) để đối chiếu vé mời và danh sách tham dự.",
              enabled: true,
              enabledDisabled: true,
              required: true,
              requiredDisabled: true,
            })}
            {renderFieldConfigRow({
              rowKey: "email",
              label: "Email",
              badge: "Khoá",
              description:
                "Khách nhập địa chỉ email để hệ thống tự động gửi file thiệp mời PNG kèm mã QR.",
              enabled: true,
              enabledDisabled: true,
              required: true,
              requiredDisabled: true,
            })}
            {renderFieldConfigRow({
              rowKey: "agency",
              label: "Sàn",
              badge: "Khoá",
              description:
                "Khách chọn Sàn / đơn vị phân phối của mình từ danh sách các Sàn đang hoạt động.",
              enabled: true,
              enabledDisabled: true,
              required: true,
              requiredDisabled: true,
            })}
          </div>
        </div>

        {/* Nhóm 2: Trường tuỳ chọn */}
        <div data-testid="step2-optional-fields-group" className="space-y-2 pt-2 border-t border-slate-100">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-700">
            Trường tuỳ chọn
          </div>
          <div className="space-y-2">
            {/* Điều khiển mục ảnh đại diện của bạn ở form khách (§6.3) */}
            {renderFieldConfigRow({
              rowKey: "avatar",
              label: "Ảnh đại diện khách mời",
              description:
                "Điều khiển mục 'Ảnh đại diện của bạn' ở form khách: Bắt buộc = khách phải tải ảnh mới đăng ký được; Không bắt buộc = khách có thể tải ảnh hoặc bỏ qua.",
              enabled: formConfig.avatarEnabled !== false,
              onToggleEnabled: (next) =>
                setFormConfig({
                  ...formConfig,
                  avatarEnabled: next,
                  ...(next ? {} : { requireAvatar: false }),
                }),
              required: Boolean(formConfig.requireAvatar),
              onToggleRequired: (next) =>
                setFormConfig({
                  ...formConfig,
                  avatarEnabled: next ? true : formConfig.avatarEnabled ?? true,
                  requireAvatar: next,
                }),
            })}

            {renderFieldConfigRow({
              rowKey: "saleCode",
              label: "Mã nhân viên Sale",
              description:
                "Sale nhập mã này khi đăng ký — dùng để biết khách của sale nào.",
              enabled: Boolean(formConfig.saleCodeEnabled ?? formConfig.requireSaleCode),
              onToggleEnabled: (next) =>
                setFormConfig({
                  ...formConfig,
                  saleCodeEnabled: next,
                  ...(next ? {} : { requireSaleCode: false }),
                }),
              required: Boolean(formConfig.requireSaleCode),
              onToggleRequired: (next) =>
                setFormConfig({
                  ...formConfig,
                  saleCodeEnabled: next ? true : (formConfig.saleCodeEnabled ?? false),
                  requireSaleCode: next,
                }),
            })}

            {renderFieldConfigRow({
              rowKey: "timeSlot",
              label: "Khung giờ tham quan",
              badge: slotsEnabled ? "Bắt buộc khi bật" : "Đang tắt",
              description:
                "Khi bật, form công khai hiện danh sách khung giờ còn chỗ trống để khách chọn 1 khung giờ.",
              enabled: slotsEnabled,
              onToggleEnabled: (next) => setSlotsEnabled(next),
              required: slotsEnabled,
              requiredDisabled: true,
            })}

            {renderFieldConfigRow({
              rowKey: "companions",
              label: "Số người đi cùng",
              badge: "Tuỳ chọn 0–10",
              description:
                "Khi bật, mục 'Thêm thông tin' trên form công khai cho khách chọn số người đi cùng dự kiến (0–10 người).",
              enabled: companionsEnabled,
              onToggleEnabled: (next) => setCompanionsEnabled(next),
              required: false,
              requiredDisabled: true,
            })}

            {(formConfig.customFields || []).map((cf, idx) => {
              const isFocused =
                focusTarget?.section === "customFields" && focusTarget?.fieldKey === cf.key;
              const typeDesc =
                cf.type === "select"
                  ? `Khách chọn 1 mục trong danh sách "${cf.label}": ${(cf.options || []).join(", ") || "chưa có lựa chọn"}.`
                  : cf.type === "number"
                  ? `Khách nhập giá trị số vào ô "${cf.label}" trong mục Thêm thông tin trên form công khai.`
                  : `Khách nhập văn bản ngắn vào ô "${cf.label}" trong mục Thêm thông tin trên form công khai.`;
              return renderFieldConfigRow({
                rowKey: `custom:${cf.key}`,
                id: `wizard-step2-field-${cf.key}`,
                label: cf.label,
                badge:
                  cf.type === "select"
                    ? "Danh sách chọn"
                    : cf.type === "number"
                    ? "Số"
                    : "Văn bản",
                description: typeDesc,
                enabled: cf.enabled !== false,
                onToggleEnabled: (next) => handlePatchCustomField(idx, { enabled: next }),
                required: Boolean(cf.required),
                onToggleRequired: (next) => handlePatchCustomField(idx, { required: next }),
                customField: cf,
                highlighted: isFocused,
                onRemove: () => handleRemoveCustomField(idx),
              });
            })}
          </div>
        </div>

        {/* 1 Ô đồng ý duy nhất & cấu hình văn bản đồng ý (GÓI U5) */}
        <div
          data-testid="wizard-step2-single-consent-config"
          className="rounded-xl bg-slate-50 border border-slate-200/80 p-3.5 space-y-2.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-[11px] font-bold text-slate-800">
              Ô đồng ý dữ liệu cá nhân trên form (1 ô duy nhất, không tích sẵn, bắt buộc):
            </div>
            <span className="text-[10px] font-mono font-semibold text-slate-500">
              Phiên bản: {consentConfig.textVersion || DEFAULT_CONSENT_TEXT_VERSION}
            </span>
          </div>

          <div>
            <label
              htmlFor="step2-consent-checkbox-label"
              className="block text-[11px] font-semibold text-slate-700 mb-1"
            >
              Văn bản ô đồng ý hiển thị cho khách (PRIVACY_POLICY)
            </label>
            <input
              id="step2-consent-checkbox-label"
              data-testid="wizard-step2-consent-checkbox-label"
              type="text"
              maxLength={180}
              value={
                consentConfig.checkboxLabel ??
                "Tôi đã đọc và đồng ý với Chính sách quyền riêng tư"
              }
              onChange={(e) => {
                if (!setConsentConfig) return;
                setConsentConfig({
                  textVersion: consentConfig.textVersion || DEFAULT_CONSENT_TEXT_VERSION,
                  checkboxLabel: e.target.value,
                });
              }}
              placeholder="Tôi đã đọc và đồng ý với Chính sách quyền riêng tư"
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-800"
            />
            <p className="text-[11px] text-slate-500 mt-1">
              Cụm &ldquo;Chính sách quyền riêng tư&rdquo; trên form công khai tự động gắn liên kết mở trang{" "}
              <a
                href="/privacy"
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-blue-900 underline"
              >
                /privacy
              </a>{" "}
              ở tab mới.
            </p>
          </div>

          <div className="pt-2 border-t border-slate-200/70 flex flex-wrap items-center gap-4 text-xs">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={formConfig.showRemainingCapacity !== false}
                onChange={(e) =>
                  setFormConfig({ ...formConfig, showRemainingCapacity: e.target.checked })
                }
              />
              <span>Hiển thị số chỗ còn lại trên form công khai</span>
            </label>
          </div>
        </div>

        <div className="pt-1">
          <label className="block text-[11px] font-bold text-slate-700 mb-1">
            Nhãn nút gửi form đăng ký (tuỳ chọn)
          </label>
          <input
            type="text"
            maxLength={60}
            value={formConfig.submitLabel || ""}
            onChange={(e) => setFormConfig({ ...formConfig, submitLabel: e.target.value })}
            placeholder="Đăng ký & Nhận thiệp mời"
            className="w-full sm:max-w-sm px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-hidden focus:ring-2 focus:ring-blue-800"
          />
          <p className="text-[11px] text-slate-500 mt-1">
            Để trống sẽ hiển thị mặc định &ldquo;Đăng ký &amp; Nhận thiệp mời&rdquo;.
          </p>
        </div>

        <div className="pt-2 border-t border-slate-100 space-y-2">
          <div className="text-[11px] font-bold text-slate-700">+ Thêm trường tuỳ chỉnh mới</div>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
            <input
              type="text"
              value={newFieldLabel}
              onChange={(e) => setNewFieldLabel(e.target.value)}
              placeholder="Nhãn trường (VD: Công ty / Ghi chú)"
              className="px-2.5 py-2 text-xs rounded-lg border border-slate-200"
            />
            <select
              value={newFieldType}
              onChange={(e) => setNewFieldType(e.target.value as any)}
              className="px-2.5 py-2 text-xs rounded-lg border border-slate-200 bg-white"
            >
              <option value="text">Văn bản ngắn</option>
              <option value="number">Số</option>
              <option value="select">Danh sách chọn</option>
            </select>
            <input
              type="text"
              value={newFieldOptions}
              onChange={(e) => setNewFieldOptions(e.target.value)}
              disabled={newFieldType !== "select"}
              placeholder={
                newFieldType === "select" ? "Các lựa chọn (cách nhau dấu phẩy)" : "Chỉ dùng cho danh sách"
              }
              className="px-2.5 py-2 text-xs rounded-lg border border-slate-200 disabled:bg-slate-50"
            />
            <div className="flex items-center gap-2">
              <label className="flex items-center gap-1 text-[11px] whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={newFieldRequired}
                  onChange={(e) => setNewFieldRequired(e.target.checked)}
                />
                <span>Bắt buộc</span>
              </label>
              <button
                type="button"
                onClick={handleAddCustomField}
                className="flex-1 px-3 py-2 rounded-lg text-xs font-bold bg-slate-800 text-white cursor-pointer"
              >
                + Thêm trường
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* 7. Invite List Excel Import (chỉ hiện khi chọn Theo danh sách mời) */}
      {registrationMode === "INVITE_ONLY" && (
        <div id="wizard-step2-invites" className="border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-bold text-slate-900">
              Danh sách khách mời từ Excel ({inviteCount} người đã nhập)
            </h3>
            <p className="text-[11px] text-slate-500">
              Bắt buộc khi chọn &ldquo;Theo danh sách mời&rdquo;, trừ khi tick Nhập danh sách sau.
            </p>
          </div>
          <a
            href={`/api/admin/events/${eventId}/invites/template.xlsx`}
            className="px-3 py-1.5 rounded-lg text-xs font-bold bg-slate-100 text-slate-700 hover:bg-slate-200"
          >
            📄 Tải file mẫu (.xlsx)
          </a>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="px-4 py-2 rounded-lg text-xs font-bold text-white cursor-pointer bg-blue-900 hover:bg-blue-950">
            {importingFile ? "Đang nhập Excel..." : "📤 Tải file Excel danh sách mời"}
            <input
              type="file"
              accept=".xlsx,.xls"
              disabled={importingFile}
              onChange={handleUploadInvites}
              className="hidden"
            />
          </label>

          {registrationMode === "INVITE_ONLY" && inviteCount === 0 && (
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={confirmImportLater}
                onChange={(e) => setConfirmImportLater(e.target.checked)}
              />
              <span>Nhập danh sách sau</span>
            </label>
          )}
        </div>

        {!importSummary && inviteCount === 0 && (
          <div
            data-testid="step2-invites-empty-preview"
            className="rounded-lg bg-slate-50 border border-slate-200/80 px-3 py-2 text-xs text-slate-600"
          >
            Chưa có dữ liệu — tải file Excel để xem trước.
          </div>
        )}

        {importSummary && (
          <div
            data-testid="step2-invites-summary-columns"
            className="bg-slate-50 rounded-lg p-3 text-xs space-y-2"
          >
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div className="rounded-lg bg-white border border-emerald-200 px-3 py-2">
                <div className="text-[11px] text-slate-500">Dữ liệu hợp lệ</div>
                <div className="text-sm font-bold text-emerald-700">
                  {importSummary.importedCount} dòng
                </div>
              </div>
              <div className="rounded-lg bg-white border border-amber-200 px-3 py-2">
                <div className="text-[11px] text-slate-500">Cần xác nhận</div>
                <div className="text-sm font-bold text-amber-700">
                  {importSummary.duplicateCount} trùng SĐT
                </div>
              </div>
              <div className="rounded-lg bg-white border border-rose-200 px-3 py-2">
                <div className="text-[11px] text-slate-500">Dữ liệu lỗi</div>
                <div className="text-sm font-bold text-rose-700">
                  {importSummary.errorCount} dòng
                </div>
              </div>
            </div>
            {importSummary.errors.slice(0, 5).map((err, i) => (
              <div key={i} className="text-[11px] text-rose-700">
                Dòng {err.row}: {err.reason}
              </div>
            ))}
          </div>
        )}

        {invitesList.length > 0 && (
          <div className="text-[11px] text-slate-600 max-h-28 overflow-y-auto bg-slate-50 rounded-lg p-2 space-y-1">
            {invitesList.slice(0, 5).map((inv) => (
              <div key={inv.id} className="flex justify-between">
                <span>
                  {inv.fullName || "(Chưa rõ tên)"} — <span className="font-mono">{inv.phone}</span>
                </span>
                <span className="font-semibold">
                  {inv.status === "CLAIMED" ? "Đã đăng ký" : "Chưa đăng ký"}
                </span>
              </div>
            ))}
          </div>
        )}
        </div>
      )}

      <div
        data-testid="wizard-sticky-footer-step2"
        className="sticky bottom-0 z-30 -mx-6 -mb-6 md:-mx-8 md:-mb-8 px-6 md:px-8 py-4 bg-white/95 backdrop-blur-sm border-t border-slate-200 rounded-b-2xl space-y-2"
      >
        {step2Blocker && (
          <div
            data-testid="step2-footer-blocker"
            className="text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2"
          >
            {step2Blocker}
          </div>
        )}
        <p className="text-[11px] text-slate-500 text-right">
          Tiếp theo: chọn mẫu thiệp sale sẽ nhận.
        </p>
        <div className="flex justify-between items-center gap-3">
          <button
            type="button"
            onClick={onPrev}
            className="px-5 py-2.5 rounded-xl text-xs font-bold bg-slate-100 text-slate-700 hover:bg-slate-200 cursor-pointer"
          >
            ← Quay lại Bước 1
          </button>
          <button
            type="button"
            onClick={onSaveAndNext}
            disabled={loading || Boolean(step2Blocker)}
            className="px-6 py-2.5 rounded-xl text-xs font-bold text-white shadow-sm cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            style={{ backgroundColor: "#0A2969" }}
          >
            {loading
              ? "Đang lưu..."
              : returnToReview
              ? "Lưu & Quay lại Kiểm tra"
              : "Lưu & Tiếp tục Bước 3 →"}
          </button>
        </div>
      </div>
    </div>
  );
}
