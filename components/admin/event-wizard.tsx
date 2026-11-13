"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  WizardStep2Setup,
  WizardAgency,
  WizardAttendeeType,
  WizardTimeSlot,
  WizardFormConfig,
} from "./wizard-step2-setup";
import { WizardStep3Templates } from "./wizard-step3-templates";

interface EventWizardProps {
  initialEventId?: string;
}

export function EventWizard({ initialEventId }: EventWizardProps) {
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [eventId, setEventId] = useState<string | null>(initialEventId || null);
  const [userRole, setUserRole] = useState<string>("EVENT_MANAGER");

  // Form State
  const [presetKey, setPresetKey] = useState<"LE_MO_BAN" | "THAM_QUAN_NHA_MAU" | "SU_KIEN_MO">(
    "LE_MO_BAN"
  );
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [location, setLocation] = useState("Trung tâm Hội nghị Picity");
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [capacity, setCapacity] = useState<number | "">("");
  const [ticketPrefix, setTicketPrefix] = useState("PCT");
  const [description, setDescription] = useState("");

  // Step 2 State
  const [registrationMode, setRegistrationMode] = useState<"OPEN" | "APPROVAL" | "INVITE_ONLY">(
    "INVITE_ONLY"
  );
  const [slotsEnabled, setSlotsEnabled] = useState(false);
  const [companionsEnabled, setCompanionsEnabled] = useState(false);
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
    requireAgency: true,
    customFields: [],
  });
  const [confirmImportLater, setConfirmImportLater] = useState(false);
  const [inviteCount, setInviteCount] = useState(0);

  // Step 3 State
  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(null);
  const [selectedTemplateKey, setSelectedTemplateKey] = useState("navy-sang-trong");
  const [isTemplateLocked, setIsTemplateLocked] = useState(false);
  const [activeRegistrationCount, setActiveRegistrationCount] = useState(0);
  const [reminder24h, setReminder24h] = useState(true);
  const [reminder3h, setReminder3h] = useState(false);
  const [integrationEnabled, setIntegrationEnabled] = useState(false);
  const [destinationUrl, setDestinationUrl] = useState("");

  // Step 4 State
  const [welcomeDuration, setWelcomeDuration] = useState(10);
  const [standbyMessage, setStandbyMessage] = useState("Chào mừng Quý khách đến với sự kiện");

  // Step 5 State (Dry Run & Open)
  const [dryRunRunning, setDryRunRunning] = useState(false);
  const [dryRunResult, setDryRunResult] = useState<{
    ready: boolean;
    message: string;
    checks: { registration: boolean; email: boolean; checkin: boolean; lcd: boolean };
    metrics?: { lcdElapsedMs?: number | null; emailLogStatus?: string | null };
  } | null>(null);
  const [isPublished, setIsPublished] = useState(false);
  const [publicUrl, setPublicUrl] = useState("");
  const [embedSnippets, setEmbedSnippets] = useState<{ iframe: string; script: string } | null>(
    null
  );

  // Load current admin user role for RBAC-gated modal controls (§11)
  useEffect(() => {
    fetch("/api/auth/me")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.user?.role) setUserRole(data.user.role);
      })
      .catch(() => {});
  }, []);

  // Initialize dates
  useEffect(() => {
    if (!startsAt) {
      const now = new Date();
      const start = new Date(now.getTime() + 24 * 3600 * 1000);
      start.setHours(9, 0, 0, 0);
      const end = new Date(start.getTime() + 3 * 3600 * 1000);
      setStartsAt(start.toISOString().slice(0, 16));
      setEndsAt(end.toISOString().slice(0, 16));
    }
  }, []);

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
    setName(ev.name);
    setSlug(ev.slug);
    setLocation(ev.location);
    if (ev.startsAt) setStartsAt(new Date(ev.startsAt).toISOString().slice(0, 16));
    if (ev.endsAt) setEndsAt(new Date(ev.endsAt).toISOString().slice(0, 16));
    setCapacity(ev.capacity ?? "");
    setTicketPrefix(ev.ticketPrefix || "PCT");
    setDescription(ev.description || "");
    setPresetKey(ev.presetKey || "SU_KIEN_MO");
    setRegistrationMode(ev.registrationMode);
    setSlotsEnabled(ev.slotsEnabled);
    setCompanionsEnabled(ev.companionsEnabled);

    const fc = typeof ev.formConfig === "object" && ev.formConfig ? (ev.formConfig as any) : {};
    setFormConfig({
      requireSaleCode: Boolean(fc.requireSaleCode),
      requireAgency: fc.requireAgency !== undefined ? Boolean(fc.requireAgency) : true,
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
    if (invCfg.templateId) setSelectedTemplateId(invCfg.templateId);
    if (data.invitationTemplateKey) setSelectedTemplateKey(data.invitationTemplateKey);
    setIsTemplateLocked(Boolean(data.isTemplateLocked));
    setActiveRegistrationCount(data.registrationCounts?.active ?? 0);

    const remCfg =
      typeof ev.reminderConfig === "object" && ev.reminderConfig ? (ev.reminderConfig as any) : {};
    if (Array.isArray(remCfg.offsetsHours)) {
      setReminder24h(remCfg.offsetsHours.includes(24));
      setReminder3h(remCfg.offsetsHours.includes(3));
    }

    if (data.integration) {
      setIntegrationEnabled(Boolean(data.integration.enabled));
      setDestinationUrl(data.integration.destinationUrl || "");
    }

    const lcd = typeof ev.lcdConfig === "object" && ev.lcdConfig ? (ev.lcdConfig as any) : {};
    if (lcd.welcomeDurationSeconds) setWelcomeDuration(Number(lcd.welcomeDurationSeconds));
    if (lcd.standbyMessage) setStandbyMessage(String(lcd.standbyMessage));

    if (ev.status === "OPEN") {
      setIsPublished(true);
      const host = window.location.host;
      const proto = window.location.protocol;
      setPublicUrl(`${proto}//${host}/e/${ev.slug}`);
    }
  }, []);

  // Load existing event data if editing
  useEffect(() => {
    if (!initialEventId) return;
    async function fetchEvent() {
      try {
        setLoading(true);
        await hydrateEvent(initialEventId as string);
      } catch (err: any) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    }
    fetchEvent();
  }, [initialEventId, hydrateEvent]);

  // Handle Save Step 1 (Create or Update Event)
  async function handleSaveStep1(e: React.FormEvent) {
    e.preventDefault();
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
        startsAt: new Date(startsAt).toISOString(),
        endsAt: new Date(endsAt).toISOString(),
        capacity: capacity !== "" ? Number(capacity) : null,
        ticketPrefix,
        description,
        presetKey,
        registrationMode,
        slotsEnabled,
        companionsEnabled,
        reminderConfig: {
          autoEnabled: reminderOffsets.length > 0,
          offsetsHours: reminderOffsets,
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
        if (!res.ok) throw new Error(data.error?.message || "Không thể tạo sự kiện");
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
        if (!res.ok) throw new Error(data.error?.message || "Không thể cập nhật sự kiện");
        await hydrateEvent(eventId);
      }

      setStep(2);
    } catch (err: any) {
      setError(err.message || "Lỗi lưu thông tin");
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
          formConfig,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || "Lỗi cập nhật cấu hình đăng ký");

      setStep(3);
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

      // Only persist templateId via regular PATCH before template lock (§19.2)
      if (selectedTemplateId && !isTemplateLocked) {
        patchBody.invitationConfig = { templateId: selectedTemplateId };
      }

      const evRes = await fetch(`/api/admin/events/${eventId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patchBody),
      });
      const evData = await evRes.json();
      if (!evRes.ok) {
        throw new Error(evData.error?.message || "Lỗi cập nhật mẫu thiệp & nhắc lịch");
      }

      if (integrationEnabled && !destinationUrl.trim()) {
        throw new Error("Vui lòng nhập URL Web App / Webhook HTTPS khi bật đẩy dữ liệu ngoài");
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
          throw new Error(intData.error?.message || "Lỗi lưu cấu hình đẩy dữ liệu ngoài");
        }
      }

      setStep(4);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  // Handle Save Step 4
  async function handleSaveStep4() {
    if (!eventId) return;
    try {
      setLoading(true);
      setError(null);
      await fetch(`/api/admin/events/${eventId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lcdConfig: {
            welcomeDurationSeconds: welcomeDuration,
            standbyMessage,
          },
        }),
      });
      setStep(5);
    } catch (err: any) {
      setError(err.message);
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
    } catch (err: any) {
      setError(`Lỗi chạy thử: ${err.message}`);
    } finally {
      setDryRunRunning(false);
    }
  }

  // Open Registration (§10.3)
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
      if (!res.ok) throw new Error(data.error?.message || "Không thể mở đăng ký");

      setIsPublished(true);
      const host = window.location.host;
      const proto = window.location.protocol;
      setPublicUrl(`${proto}//${host}/e/${data.event.slug}`);

      // Fetch embed snippets if available
      try {
        const embedRes = await fetch(`/api/admin/events/${eventId}/embed`);
        const embedData = await embedRes.json();
        if (embedRes.ok) {
          setEmbedSnippets({
            iframe: embedData.iframeSnippet,
            script: embedData.scriptSnippet,
          });
        }
      } catch (e) {
        // Embed optional
      }
    } catch (err: any) {
      setError(err.message || "Lỗi mở đăng ký sự kiện");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="max-w-4xl mx-auto">
      {/* Wizard Step Navigation */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 mb-8 shadow-xs">
        <div className="flex items-center justify-between">
          {[
            { num: 1, label: "Thông tin sự kiện" },
            { num: 2, label: "Trường & Khách mời" },
            { num: 3, label: "Thiệp & Thông báo" },
            { num: 4, label: "Màn hình & Quầy" },
            { num: 5, label: "Mở đăng ký" },
          ].map((st) => (
            <button
              key={st.num}
              type="button"
              onClick={() => eventId && setStep(st.num)}
              disabled={!eventId && st.num > step}
              className={`flex items-center space-x-2 text-xs font-bold transition-colors ${
                step === st.num
                  ? "text-blue-900"
                  : step > st.num
                  ? "text-emerald-700"
                  : "text-slate-400"
              }`}
            >
              <span
                className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-black ${
                  step === st.num
                    ? "bg-blue-900 text-white shadow-xs"
                    : step > st.num
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-slate-100 text-slate-400"
                }`}
              >
                {step > st.num ? "✓" : st.num}
              </span>
              <span className="hidden sm:inline">{st.label}</span>
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl p-4 text-xs font-medium mb-6">
          {error}
        </div>
      )}

      {/* STEP 1: Thông tin sự kiện + Chọn loại sự kiện */}
      {step === 1 && (
        <form
          onSubmit={handleSaveStep1}
          className="bg-white rounded-2xl border border-slate-200 p-6 md:p-8 shadow-xs space-y-6"
        >
          <div>
            <h2 className="text-lg font-bold text-slate-900">Bước 1: Thông tin sự kiện & loại hình</h2>
            <p className="text-xs text-slate-500 mt-1">
              Chọn mẫu cấu hình chuẩn phù hợp với loại hình tổ chức của bạn (§25.1)
            </p>
          </div>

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

          {/* Basic Event Info Fields */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2">
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Tên sự kiện <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                placeholder="Ví dụ: Lễ Mở Bán Phân Khu Park Premier - Picity Sky Park"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-slate-200 focus:outline-hidden focus:ring-2 focus:ring-blue-800"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Thời gian bắt đầu <span className="text-rose-500">*</span>
              </label>
              <input
                type="datetime-local"
                required
                value={startsAt}
                onChange={(e) => setStartsAt(e.target.value)}
                className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-slate-200 focus:outline-hidden focus:ring-2 focus:ring-blue-800"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Thời gian kết thúc <span className="text-rose-500">*</span>
              </label>
              <input
                type="datetime-local"
                required
                value={endsAt}
                onChange={(e) => setEndsAt(e.target.value)}
                className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-slate-200 focus:outline-hidden focus:ring-2 focus:ring-blue-800"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Địa điểm tổ chức <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                placeholder="Ví dụ: Trung tâm Hội nghị Asiana Plaza, Bình Thạnh"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-slate-200 focus:outline-hidden focus:ring-2 focus:ring-blue-800"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Sức chứa tối đa (tuỳ chọn)
              </label>
              <input
                type="number"
                placeholder="Để trống = Không giới hạn"
                value={capacity}
                onChange={(e) => setCapacity(e.target.value ? Number(e.target.value) : "")}
                className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-slate-200 focus:outline-hidden focus:ring-2 focus:ring-blue-800"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Tiền tố mã vé (tối đa 5 ký tự)
              </label>
              <input
                type="text"
                maxLength={5}
                value={ticketPrefix}
                onChange={(e) => setTicketPrefix(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
                className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-slate-200 focus:outline-hidden focus:ring-2 focus:ring-blue-800 font-mono font-bold"
              />
            </div>
          </div>

          <div className="flex justify-end pt-4 border-t border-slate-100">
            <button
              type="submit"
              disabled={loading}
              className="px-6 py-2.5 rounded-xl font-bold text-xs text-white shadow-xs"
              style={{ backgroundColor: "#0A2969" }}
            >
              {loading ? "Đang lưu..." : "Lưu & Tiếp tục Bước 2 →"}
            </button>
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
          formConfig={formConfig}
          setFormConfig={setFormConfig}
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
          onPrev={() => setStep(1)}
          onSaveAndNext={handleSaveStep2}
        />
      )}

      {/* STEP 3: Mẫu thiệp & Email & Thông báo */}
      {step === 3 && eventId && (
        <WizardStep3Templates
          eventId={eventId}
          eventName={name}
          location={location}
          userRole={userRole}
          isTemplateLocked={isTemplateLocked}
          activeRegistrationCount={activeRegistrationCount}
          selectedTemplateId={selectedTemplateId}
          setSelectedTemplateId={setSelectedTemplateId}
          selectedTemplateKey={selectedTemplateKey}
          setSelectedTemplateKey={setSelectedTemplateKey}
          reminder24h={reminder24h}
          setReminder24h={setReminder24h}
          reminder3h={reminder3h}
          setReminder3h={setReminder3h}
          integrationEnabled={integrationEnabled}
          setIntegrationEnabled={setIntegrationEnabled}
          destinationUrl={destinationUrl}
          setDestinationUrl={setDestinationUrl}
          loading={loading}
          onPrev={() => setStep(2)}
          onSaveAndNext={handleSaveStep3}
          onTemplateChanged={() => {
            if (eventId) void hydrateEvent(eventId);
          }}
        />
      )}

      {/* STEP 4: Màn hình chào & Lễ tân */}
      {step === 4 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 md:p-8 shadow-xs space-y-6">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Bước 4: Màn hình chào đón, Lễ tân & dự phòng ngày sự kiện
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Chuẩn bị hiển thị màn hình LCD đón khách và các phương án dự phòng mất mạng (§25.10)
            </p>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Thời lượng hiển thị chào mừng trên màn hình lớn LCD (5 - 30 giây)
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
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Thông điệp màn chờ khi chưa có khách check-in
            </label>
            <input
              type="text"
              value={standbyMessage}
              onChange={(e) => setStandbyMessage(e.target.value)}
              className="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-200"
            />
          </div>

          {/* Backup Offline Guidance (§25.10) */}
          <div className="p-4 rounded-xl border border-amber-200 bg-amber-50/50 space-y-2">
            <span className="block text-xs font-bold text-amber-900">
              Khu vực dự phòng ngày sự kiện (§25.10)
            </span>
            <p className="text-[11px] text-amber-800 leading-relaxed">
              Trước giờ đón khách, Ban tổ chức nên tải bản danh sách in theo từng Sàn và chuẩn bị sẵn một
              đường truyền 4G độc lập tại bàn lễ tân để tránh gián đoạn khi mạng wifi đông người.
            </p>
            {eventId && (
              <div className="pt-2">
                <a
                  href={`/api/admin/events/${eventId}/fallback-list?groupBy=agency&format=print`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center px-3 py-1.5 rounded-lg text-xs font-bold bg-white text-slate-800 border border-slate-200 shadow-xs hover:bg-slate-50"
                >
                  📄 Xem bản in danh sách dự phòng theo Sàn
                </a>
              </div>
            )}
          </div>

          <div className="flex items-center justify-between pt-4 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setStep(3)}
              className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100"
            >
              ← Quay lại Bước 3
            </button>
            <button
              type="button"
              onClick={handleSaveStep4}
              disabled={loading}
              className="px-6 py-2.5 rounded-xl font-bold text-xs text-white shadow-xs"
              style={{ backgroundColor: "#0A2969" }}
            >
              {loading ? "Đang lưu..." : "Lưu & Tiếp tục Bước 5 →"}
            </button>
          </div>
        </div>
      )}

      {/* STEP 5: Chạy thử 1 lượt & Mở đăng ký */}
      {step === 5 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 md:p-8 shadow-xs space-y-6">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Bước 5: Chạy thử 1 lượt & Mở đăng ký</h2>
            <p className="text-xs text-slate-500 mt-1">
              Kiểm tra toàn bộ luồng đăng ký, gửi vé, quét mã và hiển thị màn chào trước khi kích hoạt
              chính thức (§10.3, §18.8)
            </p>
          </div>

          {/* Single "Chạy thử 1 lượt" Button */}
          <div className="p-6 rounded-2xl border border-slate-200 bg-slate-50/60 text-center space-y-4">
            <div className="max-w-md mx-auto">
              <h3 className="text-sm font-bold text-slate-900">Kiểm tra sẵn sàng hệ thống</h3>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                Bấm nút dưới đây để hệ thống tự động kiểm tra: tạo vé thử nghiệm, gửi email, quét mã
                QR và đo thời gian đón tiếp trên màn hình chào.
              </p>
            </div>

            <div>
              <button
                type="button"
                onClick={handleDryRun}
                disabled={dryRunRunning || loading}
                className="px-6 py-3 rounded-xl font-bold text-xs text-white shadow-sm hover:opacity-95 transition-opacity"
                style={{ backgroundColor: "#0A2969" }}
              >
                {dryRunRunning ? "Đang thực hiện 4 bước kiểm tra…" : "⚡ Chạy thử 1 lượt"}
              </button>
            </div>

            {/* Dry Run Result Feedback (§18.8, §18.11) */}
            {dryRunResult && (
              <div
                role="status"
                aria-live="polite"
                className={`p-4 rounded-xl border text-xs text-left max-w-lg mx-auto ${
                  dryRunResult.ready
                    ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                    : "bg-rose-50 border-rose-200 text-rose-900"
                }`}
              >
                <div className="font-bold flex items-center mb-1">
                  <span className="mr-1.5 text-base">{dryRunResult.ready ? "✓" : "⚠"}</span>
                  {dryRunResult.message}
                </div>
                <div className="grid grid-cols-2 gap-2 mt-2 pt-2 border-t border-emerald-200/60 text-[11px]">
                  <div>Tạo vé đăng ký: {dryRunResult.checks.registration ? "Đạt" : "Chưa đạt"}</div>
                  <div>
                    Gửi email xác nhận:{" "}
                    {dryRunResult.checks.email
                      ? `Đạt${dryRunResult.metrics?.emailLogStatus ? ` (${dryRunResult.metrics.emailLogStatus})` : ""}`
                      : "Chưa đạt"}
                  </div>
                  <div>Quét mã QR tại quầy: {dryRunResult.checks.checkin ? "Đạt" : "Chưa đạt"}</div>
                  <div>
                    Màn hình chào ≤2s:{" "}
                    {dryRunResult.checks.lcd
                      ? `Đạt${
                          dryRunResult.metrics?.lcdElapsedMs != null
                            ? ` (${dryRunResult.metrics.lcdElapsedMs}ms)`
                            : ""
                        }`
                      : "Chưa đạt"}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Publish Action Area */}
          <div className="pt-4 border-t border-slate-100 flex flex-col items-center space-y-4">
            {!isPublished ? (
              <button
                type="button"
                onClick={handlePublishEvent}
                disabled={!dryRunResult?.ready || loading}
                className={`px-8 py-3 rounded-xl font-bold text-sm text-white shadow-md transition-colors ${
                  dryRunResult?.ready && !loading
                    ? "bg-emerald-600 hover:bg-emerald-700"
                    : "bg-slate-300 cursor-not-allowed"
                }`}
              >
                {loading ? "Đang mở đăng ký…" : "🚀 Mở đăng ký sự kiện"}
              </button>
            ) : (
              <div className="w-full bg-emerald-50 border border-emerald-200 rounded-2xl p-6 text-center space-y-4">
                <div className="w-10 h-10 rounded-full bg-emerald-100 text-emerald-700 font-bold flex items-center justify-center mx-auto text-lg">
                  ✓
                </div>
                <h3 className="text-base font-bold text-emerald-900">
                  Sự kiện đã chính thức mở đăng ký!
                </h3>

                {publicUrl && (
                  <div className="max-w-md mx-auto bg-white p-3 rounded-xl border border-emerald-200 flex items-center justify-between">
                    <span className="text-xs text-slate-700 truncate mr-2 font-mono">{publicUrl}</span>
                    <button
                      type="button" onClick={() => {
                        navigator.clipboard.writeText(publicUrl);
                        alert("Đã sao chép liên kết đăng ký!");
                      }}
                      className="px-3 py-1.5 rounded-lg text-xs font-bold bg-slate-900 text-white shrink-0"
                    >
                      Sao chép
                    </button>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                  <Link
                    href={`/admin/events/${eventId}/dashboard`}
                    className="px-5 py-2.5 rounded-xl text-xs font-bold text-white shadow-xs"
                    style={{ backgroundColor: "#0A2969" }}
                  >
                    Vào Bảng điều khiển sự kiện
                  </Link>
                  <Link
                    href={`/admin/events/${eventId}/embed`}
                    className="px-5 py-2.5 rounded-xl text-xs font-bold bg-white text-slate-800 border border-slate-200 hover:bg-slate-50"
                  >
                    🧩 Cấu hình nhúng form
                  </Link>
                  <a
                    href={publicUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="px-5 py-2.5 rounded-xl text-xs font-bold bg-white text-slate-800 border border-slate-200 hover:bg-slate-50"
                  >
                    Xem trang đăng ký ↗
                  </a>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
