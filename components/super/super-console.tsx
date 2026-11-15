"use client";

import React, { useEffect, useState } from "react";

interface TenantItem {
  id: string;
  name: string;
  slug: string;
  status: "ACTIVE" | "SUSPENDED";
  plan: "INTERNAL" | "STANDARD" | "PREMIUM" | "CUSTOM";
  effectiveLimits: {
    maxOpenEvents: number | null;
    maxRegistrationsPerEvent: number | null;
    maxCustomDomainsPerEvent: number | null;
    maxUsers: number | null;
  };
  stats: {
    eventsTotal: number;
    openEvents: number;
    usersActive: number;
    usersTotal: number;
    registrationsTotal: number;
  };
  createdAt: string;
}

interface TenantOverviewData {
  tenant: TenantItem;
  metrics: {
    events: {
      total: number;
      open: number;
      draft: number;
      closed: number;
      archived: number;
    };
    registrations: {
      total: number;
      registered: number;
      checkedIn: number;
      thisMonth: number;
    };
    users: {
      total: number;
      active: number;
    };
    domainsCount: number;
  };
  domains: Array<{
    id: string;
    hostname: string;
    type: string;
    status: string;
  }>;
}

interface SystemEmailSettings {
  providerType: "SMTP" | "RESEND" | "SENDGRID" | "SES" | "BREVO";
  fromName: string;
  fromEmail: string;
  replyTo: string | null;
  smtpHost: string | null;
  smtpPort: number | null;
  smtpUser: string | null;
  hasSmtpPass: boolean;
  hasApiKey: boolean;
}

interface AuditLogEntry {
  id: string;
  tenantId: string | null;
  actorName: string | null;
  actorEmail: string | null;
  actorRole: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  detail: Record<string, any>;
  createdAt: string;
}

const PLAN_BADGES: Record<string, string> = {
  INTERNAL: "bg-slate-900 text-white",
  STANDARD: "bg-blue-50 text-blue-700 border border-blue-200",
  PREMIUM: "bg-indigo-50 text-indigo-700 border border-indigo-200",
  CUSTOM: "bg-teal-50 text-teal-700 border border-teal-200",
};

function formatLimit(value: number | null): string {
  return value === null ? "Không giới hạn" : String(value);
}

export function SuperConsole() {
  const [activeTab, setActiveTab] = useState<"tenants" | "email" | "audit">("tenants");
  const [tenants, setTenants] = useState<TenantItem[]>([]);
  const [saasConfig, setSaasConfig] = useState<{
    saasEnabled: boolean;
    rootDomain: string | null;
    adminHosts: string[];
    allowNewTenantCustomDomains?: boolean;
  } | null>(null);
  const [savingDefaultCustomDomain, setSavingDefaultCustomDomain] = useState(false);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; message: string } | null>(null);

  // Filters
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "ACTIVE" | "SUSPENDED">("ALL");

  // Create Tenant Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newSlug, setNewSlug] = useState("");
  const [newPlan, setNewPlan] = useState<"INTERNAL" | "STANDARD" | "PREMIUM" | "CUSTOM">("STANDARD");
  const [newAdminName, setNewAdminName] = useState("");
  const [newAdminEmail, setNewAdminEmail] = useState("");
  const [newAllowCustomDomains, setNewAllowCustomDomains] = useState(true);
  const [newMaxCustomDomains, setNewMaxCustomDomains] = useState("");
  const [creating, setCreating] = useState(false);

  // Plan Modal
  const [planModalTenant, setPlanModalTenant] = useState<TenantItem | null>(null);
  const [editPlan, setEditPlan] = useState<"INTERNAL" | "STANDARD" | "PREMIUM" | "CUSTOM">("STANDARD");
  const [editMaxEvents, setEditMaxEvents] = useState("");
  const [editMaxRegs, setEditMaxRegs] = useState("");
  const [editMaxUsers, setEditMaxUsers] = useState("");
  const [editMaxCustomDomains, setEditMaxCustomDomains] = useState("");
  const [savingPlan, setSavingPlan] = useState(false);

  // Overview Drawer
  const [overview, setOverview] = useState<TenantOverviewData | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(false);

  // System Email
  const [emailSettings, setEmailSettings] = useState<SystemEmailSettings | null>(null);
  const [smtpPassInput, setSmtpPassInput] = useState("");
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [savingEmail, setSavingEmail] = useState(false);

  // Global Audit Logs
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [auditTenantFilter, setAuditTenantFilter] = useState("");
  const [auditActionFilter, setAuditActionFilter] = useState("");
  const [loadingAudit, setLoadingAudit] = useState(false);

  async function loadTenants() {
    setLoading(true);
    try {
      const res = await fetch("/api/super/tenants");
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || "Không thể tải danh sách tổ chức");
      setTenants(data.tenants || []);
      setSaasConfig(data.config || null);
      if (typeof data.config?.allowNewTenantCustomDomains === "boolean") {
        setNewAllowCustomDomains(data.config.allowNewTenantCustomDomains);
      }
    } catch (e: any) {
      setFeedback({ type: "err", message: e.message });
    } finally {
      setLoading(false);
    }
  }

  async function loadSystemEmail() {
    try {
      const res = await fetch("/api/super/settings/email");
      const data = await res.json();
      if (res.ok) setEmailSettings(data.settings);
    } catch {
      // ignore
    }
  }

  async function loadAuditLogs() {
    setLoadingAudit(true);
    try {
      const params = new URLSearchParams();
      if (auditTenantFilter) params.set("tenantId", auditTenantFilter);
      if (auditActionFilter.trim()) params.set("action", auditActionFilter.trim());
      const res = await fetch(`/api/super/audit-logs?${params.toString()}`);
      const data = await res.json();
      if (res.ok) setAuditLogs(data.auditLogs || []);
    } finally {
      setLoadingAudit(false);
    }
  }

  useEffect(() => {
    loadTenants();
  }, []);

  useEffect(() => {
    if (activeTab === "email" && !emailSettings) loadSystemEmail();
    if (activeTab === "audit") loadAuditLogs();
  }, [activeTab]);

  useEffect(() => {
    if (activeTab === "audit") loadAuditLogs();
  }, [auditTenantFilter]);

  async function handleToggleDefaultCustomDomains() {
    if (!saasConfig || savingDefaultCustomDomain) return;
    const nextVal = !(saasConfig.allowNewTenantCustomDomains ?? true);
    setSavingDefaultCustomDomain(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/super/tenants", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ allowNewTenantCustomDomains: nextVal }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || "Không thể cập nhật cấu hình mặc định");
      setSaasConfig(data.config);
      setNewAllowCustomDomains(Boolean(data.config?.allowNewTenantCustomDomains));
      setFeedback({
        type: "ok",
        message: nextVal
          ? "Đã bật mặc định cho phép tổ chức mới tự thêm custom domain."
          : "Đã tắt mặc định cho phép tổ chức mới tự thêm custom domain.",
      });
    } catch (e: any) {
      setFeedback({ type: "err", message: e.message });
    } finally {
      setSavingDefaultCustomDomain(false);
    }
  }

  async function handleCreateTenant(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    setFeedback(null);
    const planLimitsPayload: Record<string, number> = {};
    if (newMaxCustomDomains.trim() !== "") {
      planLimitsPayload.maxCustomDomainsPerEvent = Math.max(0, Number(newMaxCustomDomains));
    }
    try {
      const res = await fetch("/api/super/tenants", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newName,
          slug: newSlug || undefined,
          plan: newPlan,
          allowCustomDomains: newAllowCustomDomains,
          planLimits: Object.keys(planLimitsPayload).length > 0 ? planLimitsPayload : undefined,
          adminName: newAdminName,
          adminEmail: newAdminEmail,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || "Tạo tổ chức thất bại");
      setCreateOpen(false);
      setNewName("");
      setNewSlug("");
      setNewAdminName("");
      setNewAdminEmail("");
      setNewMaxCustomDomains("");
      setNewAllowCustomDomains(saasConfig?.allowNewTenantCustomDomains ?? true);
      setFeedback({
        type: "ok",
        message: `Đã tạo tổ chức "${data.tenant.name}". ${data.inviteStatus?.message || ""}`,
      });
      await loadTenants();
    } catch (e: any) {
      setFeedback({ type: "err", message: e.message });
    } finally {
      setCreating(false);
    }
  }

  async function handleToggleStatus(t: TenantItem) {
    const nextStatus = t.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE";
    setFeedback(null);
    try {
      const res = await fetch(`/api/super/tenants/${t.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || "Cập nhật trạng thái thất bại");
      setFeedback({
        type: "ok",
        message:
          nextStatus === "SUSPENDED"
            ? `Đã tạm dừng tổ chức ${t.name}`
            : `Đã kích hoạt lại tổ chức ${t.name}`,
      });
      await loadTenants();
    } catch (e: any) {
      setFeedback({ type: "err", message: e.message });
    }
  }

  function openPlanModal(t: TenantItem) {
    setPlanModalTenant(t);
    setEditPlan(t.plan);
    setEditMaxEvents(
      t.effectiveLimits.maxOpenEvents !== null ? String(t.effectiveLimits.maxOpenEvents) : ""
    );
    setEditMaxRegs(
      t.effectiveLimits.maxRegistrationsPerEvent !== null
        ? String(t.effectiveLimits.maxRegistrationsPerEvent)
        : ""
    );
    setEditMaxUsers(
      t.effectiveLimits.maxUsers !== null ? String(t.effectiveLimits.maxUsers) : ""
    );
    setEditMaxCustomDomains(
      t.effectiveLimits.maxCustomDomainsPerEvent !== null
        ? String(t.effectiveLimits.maxCustomDomainsPerEvent)
        : ""
    );
  }

  async function handleSavePlan(e: React.FormEvent) {
    e.preventDefault();
    if (!planModalTenant) return;
    setSavingPlan(true);
    setFeedback(null);

    const overrides: Record<string, number> = {};
    if (editMaxEvents.trim() !== "") overrides.maxOpenEvents = Number(editMaxEvents);
    if (editMaxRegs.trim() !== "") overrides.maxRegistrationsPerEvent = Number(editMaxRegs);
    if (editMaxUsers.trim() !== "") overrides.maxUsers = Number(editMaxUsers);
    if (editMaxCustomDomains.trim() !== "") {
      overrides.maxCustomDomainsPerEvent = Math.max(0, Number(editMaxCustomDomains));
    }

    try {
      const res = await fetch(`/api/super/tenants/${planModalTenant.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          plan: editPlan,
          planLimits: Object.keys(overrides).length > 0 ? overrides : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || "Không thể đổi gói dịch vụ");
      setPlanModalTenant(null);
      setFeedback({ type: "ok", message: `Đã cập nhật gói cho ${planModalTenant.name}` });
      await loadTenants();
    } catch (e: any) {
      setFeedback({ type: "err", message: e.message });
    } finally {
      setSavingPlan(false);
    }
  }

  async function handleOpenOverview(tenantId: string) {
    setLoadingOverview(true);
    try {
      const res = await fetch(`/api/super/tenants/${tenantId}/overview`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || "Không thể tải tổng quan");
      setOverview(data);
    } catch (e: any) {
      setFeedback({ type: "err", message: e.message });
    } finally {
      setLoadingOverview(false);
    }
  }

  async function handleSaveSystemEmail(e: React.FormEvent) {
    e.preventDefault();
    if (!emailSettings) return;
    setSavingEmail(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/super/settings/email", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...emailSettings,
          smtpPass: smtpPassInput || undefined,
          apiKey: apiKeyInput || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || "Lưu cấu hình email thất bại");
      setEmailSettings(data.settings);
      setSmtpPassInput("");
      setApiKeyInput("");
      setFeedback({ type: "ok", message: data.message || "Đã lưu cấu hình email hệ thống" });
    } catch (e: any) {
      setFeedback({ type: "err", message: e.message });
    } finally {
      setSavingEmail(false);
    }
  }

  const filteredTenants = tenants.filter((t) => {
    if (statusFilter !== "ALL" && t.status !== statusFilter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return t.name.toLowerCase().includes(q) || t.slug.toLowerCase().includes(q);
    }
    return true;
  });

  const activeCount = tenants.filter((t) => t.status === "ACTIVE").length;
  const suspendedCount = tenants.filter((t) => t.status === "SUSPENDED").length;

  return (
    <div className="space-y-6">
      {/* Header & Environment Banner */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Bảng điều phối SaaS (Nấc 1)
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Quản lý tổ chức, gói hạn mức, email hệ thống và nhật ký kiểm tra toàn nền tảng.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-xl px-4 py-2.5 text-xs">
            <span className="font-semibold text-slate-500">Root Domain:</span>
            <span className="font-mono font-bold text-slate-900">
              {saasConfig?.rootDomain ? `*.${saasConfig.rootDomain}` : "Chưa cấu hình"}
            </span>
          </div>
          <div className="flex items-center gap-2.5 bg-white border border-slate-200 rounded-xl px-4 py-2 text-xs">
            <span className="font-semibold text-slate-600">
              Custom domain mặc định cho tổ chức mới:
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={Boolean(saasConfig?.allowNewTenantCustomDomains ?? true)}
              disabled={savingDefaultCustomDomain}
              onClick={handleToggleDefaultCustomDomains}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer disabled:opacity-50 ${
                (saasConfig?.allowNewTenantCustomDomains ?? true)
                  ? "bg-emerald-600 text-white"
                  : "bg-slate-200 text-slate-700"
              }`}
            >
              {(saasConfig?.allowNewTenantCustomDomains ?? true) ? "Đang bật" : "Đang tắt"}
            </button>
          </div>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="text-xs font-semibold text-slate-500">Tổng tổ chức</div>
          <div className="text-2xl font-bold text-slate-900 mt-1">{tenants.length}</div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="text-xs font-semibold text-slate-500">Đang hoạt động</div>
          <div className="text-2xl font-bold text-emerald-700 mt-1">{activeCount}</div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="text-xs font-semibold text-slate-500">Đang tạm dừng</div>
          <div className="text-2xl font-bold text-rose-700 mt-1">{suspendedCount}</div>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex items-center space-x-1 bg-white p-1 rounded-xl border border-slate-200 w-fit">
        {[
          { id: "tenants", label: "Tổ chức (Tenants)" },
          { id: "email", label: "Email hệ thống" },
          { id: "audit", label: "Nhật ký toàn hệ thống" },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id as any)}
            className={`px-4 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              activeTab === tab.id
                ? "text-white shadow-xs"
                : "text-slate-600 hover:bg-slate-50"
            }`}
            style={activeTab === tab.id ? { backgroundColor: "#0A2969" } : undefined}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {feedback && (
        <div
          role="status"
          aria-live="polite"
          className={`p-3.5 rounded-xl border text-xs font-medium ${
            feedback.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          {feedback.message}
        </div>
      )}

      {/* TAB 1: TENANTS */}
      {activeTab === "tenants" && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2 flex-wrap">
              <input
                type="text"
                aria-label="Tìm tên hoặc slug tổ chức"
                placeholder="Tìm tên hoặc slug tổ chức…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="px-3.5 py-2 text-xs bg-white rounded-xl border border-slate-200 w-64"
              />
              <select
                aria-label="Lọc theo trạng thái tổ chức"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as any)}
                className="px-3 py-2 text-xs bg-white rounded-xl border border-slate-200 font-medium"
              >
                <option value="ALL">Tất cả trạng thái</option>
                <option value="ACTIVE">Đang hoạt động</option>
                <option value="SUSPENDED">Tạm dừng</option>
              </select>
            </div>

            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="px-4 py-2.5 rounded-xl text-xs font-bold text-white shadow-xs hover:opacity-95 cursor-pointer"
              style={{ backgroundColor: "#0A2969" }}
            >
              + Tạo tổ chức mới
            </button>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
            {loading ? (
              <div className="p-10 text-center text-sm text-slate-500">
                Đang tải danh sách tổ chức…
              </div>
            ) : filteredTenants.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                Không tìm thấy tổ chức phù hợp.
              </div>
            ) : (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="py-3 px-4 font-bold">Tổ chức</th>
                    <th className="py-3 px-4 font-bold">Gói</th>
                    <th className="py-3 px-4 font-bold">Trạng thái</th>
                    <th className="py-3 px-4 font-bold">Mức sử dụng</th>
                    <th className="py-3 px-4 font-bold text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredTenants.map((t) => (
                    <tr key={t.id} className="hover:bg-slate-50/70">
                      <td className="py-3.5 px-4">
                        <div className="font-bold text-slate-900">{t.name}</div>
                        <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                          {t.slug}
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-md font-bold text-[11px] ${
                            PLAN_BADGES[t.plan] || PLAN_BADGES.STANDARD
                          }`}
                        >
                          {t.plan}
                        </span>
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-full font-bold text-[11px] ${
                            t.status === "ACTIVE"
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-rose-50 text-rose-700"
                          }`}
                        >
                          {t.status === "ACTIVE" ? "Hoạt động" : "Tạm dừng"}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-slate-600 space-y-0.5">
                        <div>
                          Sự kiện mở:{" "}
                          <strong className="text-slate-900">{t.stats.openEvents}</strong> /{" "}
                          {formatLimit(t.effectiveLimits.maxOpenEvents)}
                        </div>
                        <div>
                          Tài khoản:{" "}
                          <strong className="text-slate-900">{t.stats.usersActive}</strong> /{" "}
                          {formatLimit(t.effectiveLimits.maxUsers)}
                        </div>
                        <div>
                          Custom domain/SK:{" "}
                          <strong className="text-slate-900">
                            {formatLimit(t.effectiveLimits.maxCustomDomainsPerEvent)}
                          </strong>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-right space-x-2 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleOpenOverview(t.id)}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                        >
                          Tổng quan
                        </button>
                        <button
                          type="button"
                          onClick={() => openPlanModal(t)}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                        >
                          Đổi gói
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleStatus(t)}
                          className={`px-2.5 py-1.5 rounded-lg font-bold cursor-pointer ${
                            t.status === "ACTIVE"
                              ? "bg-rose-50 text-rose-700 hover:bg-rose-100"
                              : "bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                          }`}
                        >
                          {t.status === "ACTIVE" ? "Tạm dừng" : "Kích hoạt"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: SYSTEM EMAIL SETTINGS */}
      {activeTab === "email" && emailSettings && (
        <form
          onSubmit={handleSaveSystemEmail}
          className="bg-white rounded-2xl border border-slate-200 p-6 max-w-2xl space-y-4"
        >
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Cấu hình Email mặc định của hệ thống (scope = SYSTEM)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Dùng để gửi email kích hoạt tổ chức mới và làm fallback cho các tổ chức chưa cấu hình riêng.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Nhà cung cấp</label>
              <select
                value={emailSettings.providerType}
                onChange={(e) =>
                  setEmailSettings({
                    ...emailSettings,
                    providerType: e.target.value as any,
                  })
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-200"
              >
                <option value="SMTP">SMTP</option>
                <option value="BREVO">Brevo</option>
                <option value="RESEND">Resend</option>
                <option value="SENDGRID">SendGrid</option>
                <option value="SES">Amazon SES</option>
              </select>
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Tên người gửi</label>
              <input
                type="text"
                required
                value={emailSettings.fromName}
                onChange={(e) =>
                  setEmailSettings({ ...emailSettings, fromName: e.target.value })
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-200"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Email gửi (From)</label>
              <input
                type="email"
                required
                value={emailSettings.fromEmail}
                onChange={(e) =>
                  setEmailSettings({ ...emailSettings, fromEmail: e.target.value })
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-200"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Reply-To</label>
              <input
                type="email"
                value={emailSettings.replyTo || ""}
                onChange={(e) =>
                  setEmailSettings({ ...emailSettings, replyTo: e.target.value || null })
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-200"
              />
            </div>
            {emailSettings.providerType === "SMTP" ? (
              <>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">SMTP Host</label>
                  <input
                    type="text"
                    value={emailSettings.smtpHost || ""}
                    onChange={(e) =>
                      setEmailSettings({ ...emailSettings, smtpHost: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">SMTP Port</label>
                  <input
                    type="number"
                    value={emailSettings.smtpPort || 587}
                    onChange={(e) =>
                      setEmailSettings({
                        ...emailSettings,
                        smtpPort: Number(e.target.value) || 587,
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">SMTP User</label>
                  <input
                    type="text"
                    value={emailSettings.smtpUser || ""}
                    onChange={(e) =>
                      setEmailSettings({ ...emailSettings, smtpUser: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    SMTP Password {emailSettings.hasSmtpPass ? "(đã lưu)" : ""}
                  </label>
                  <input
                    type="password"
                    placeholder="Để trống nếu giữ nguyên"
                    value={smtpPassInput}
                    onChange={(e) => setSmtpPassInput(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>
              </>
            ) : (
              <div className="sm:col-span-2">
                <label className="block font-bold text-slate-700 mb-1">
                  API Key {emailSettings.hasApiKey ? "(đã lưu)" : ""}
                </label>
                <input
                  type="password"
                  placeholder="Để trống nếu giữ nguyên"
                  value={apiKeyInput}
                  onChange={(e) => setApiKeyInput(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={savingEmail}
            className="px-5 py-2.5 rounded-xl text-xs font-bold text-white cursor-pointer disabled:opacity-60"
            style={{ backgroundColor: "#0A2969" }}
          >
            {savingEmail ? "Đang lưu..." : "Lưu cấu hình hệ thống"}
          </button>
        </form>
      )}

      {/* TAB 3: GLOBAL AUDIT LOGS */}
      {activeTab === "audit" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <select
              aria-label="Lọc nhật ký theo tổ chức"
              value={auditTenantFilter}
              onChange={(e) => setAuditTenantFilter(e.target.value)}
              className="px-3 py-2 text-xs bg-white rounded-xl border border-slate-200"
            >
              <option value="">Tất cả tổ chức</option>
              {tenants.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.slug})
                </option>
              ))}
            </select>
            <input
              type="text"
              aria-label="Lọc nhật ký theo mã hành động"
              spellCheck={false}
              placeholder="Lọc action (vd: tenant.create)…"
              value={auditActionFilter}
              onChange={(e) => setAuditActionFilter(e.target.value)}
              className="px-3 py-2 text-xs bg-white rounded-xl border border-slate-200 w-56"
            />
            <button
              type="button"
              onClick={loadAuditLogs}
              className="px-3.5 py-2 rounded-xl text-xs font-bold border border-slate-200 bg-white hover:bg-slate-50 cursor-pointer"
            >
              Làm mới
            </button>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
            {loadingAudit ? (
              <div className="p-8 text-center text-xs text-slate-500">Đang tải nhật ký…</div>
            ) : (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="py-3 px-4 font-bold">Thời gian</th>
                    <th className="py-3 px-4 font-bold">Hành động</th>
                    <th className="py-3 px-4 font-bold">Người thực hiện</th>
                    <th className="py-3 px-4 font-bold">Đối tượng</th>
                    <th className="py-3 px-4 font-bold">Chi tiết</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {auditLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="py-2.5 px-4 text-slate-500 whitespace-nowrap">
                        {new Date(log.createdAt).toLocaleString("vi-VN", {
                          timeZone: "Asia/Ho_Chi_Minh",
                        })}
                      </td>
                      <td className="py-2.5 px-4 font-mono font-bold text-slate-800">
                        {log.action}
                      </td>
                      <td className="py-2.5 px-4">
                        <div>{log.actorName || "Hệ thống"}</div>
                        <div className="text-[11px] text-slate-500">{log.actorEmail || ""}</div>
                      </td>
                      <td className="py-2.5 px-4 font-mono text-[11px] text-slate-600">
                        {log.entityType}:{log.entityId?.slice(0, 8) || "-"}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-[11px] text-slate-500 max-w-xs truncate">
                        {JSON.stringify(log.detail || {})}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* CREATE TENANT MODAL */}
      {createOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateTenant}
            className="bg-white rounded-3xl border border-slate-200 shadow-xl w-full max-w-md p-6 space-y-4 text-xs"
          >
            <h2 className="text-lg font-bold text-slate-900">Tạo tổ chức mới</h2>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Tên tổ chức *</label>
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="VD: Công ty ABC"
                className="w-full px-3 py-2 rounded-xl border border-slate-200"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">
                Slug (tuỳ chọn — tự sinh nếu để trống)
              </label>
              <input
                type="text"
                value={newSlug}
                onChange={(e) => setNewSlug(e.target.value)}
                placeholder="vd: cong-ty-abc"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Gói dịch vụ</label>
              <select
                value={newPlan}
                onChange={(e) => setNewPlan(e.target.value as any)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200"
              >
                <option value="STANDARD">STANDARD (5 sự kiện mở, 2.000 khách, 10 tài khoản)</option>
                <option value="PREMIUM">PREMIUM (20 sự kiện mở, 10.000 khách, 50 tài khoản)</option>
                <option value="CUSTOM">CUSTOM (50 sự kiện mở, 50.000 khách, 100 tài khoản)</option>
                <option value="INTERNAL">INTERNAL (Không giới hạn)</option>
              </select>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 bg-slate-50 border border-slate-200 rounded-xl p-3">
              <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={newAllowCustomDomains}
                  onChange={(e) => setNewAllowCustomDomains(e.target.checked)}
                  className="rounded border-slate-300"
                />
                <span>Cho phép thêm custom domain</span>
              </label>
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Override maxCustomDomainsPerEvent
                </label>
                <input
                  type="number"
                  min={0}
                  placeholder="Theo công tắc / gói"
                  value={newMaxCustomDomains}
                  onChange={(e) => setNewMaxCustomDomains(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white"
                />
              </div>
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Họ tên Admin đầu tiên *</label>
              <input
                type="text"
                required
                value={newAdminName}
                onChange={(e) => setNewAdminName(e.target.value)}
                placeholder="Nguyễn Văn A"
                className="w-full px-3 py-2 rounded-xl border border-slate-200"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Email Admin đầu tiên *</label>
              <input
                type="email"
                required
                value={newAdminEmail}
                onChange={(e) => setNewAdminEmail(e.target.value)}
                placeholder="admin@tencongty.vn"
                className="w-full px-3 py-2 rounded-xl border border-slate-200"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 font-semibold text-slate-700 cursor-pointer"
              >
                Huỷ
              </button>
              <button
                type="submit"
                disabled={creating}
                className="px-4 py-2 rounded-xl font-bold text-white cursor-pointer disabled:opacity-60"
                style={{ backgroundColor: "#0A2969" }}
              >
                {creating ? "Đang tạo..." : "Tạo tổ chức"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* PLAN / LIMITS MODAL */}
      {planModalTenant && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleSavePlan}
            className="bg-white rounded-3xl border border-slate-200 shadow-xl w-full max-w-md p-6 space-y-4 text-xs"
          >
            <h2 className="text-lg font-bold text-slate-900">
              Đổi gói &amp; hạn mức: {planModalTenant.name}
            </h2>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Gói dịch vụ</label>
              <select
                value={editPlan}
                onChange={(e) => setEditPlan(e.target.value as any)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200"
              >
                <option value="INTERNAL">INTERNAL</option>
                <option value="STANDARD">STANDARD</option>
                <option value="PREMIUM">PREMIUM</option>
                <option value="CUSTOM">CUSTOM</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Max SK mở</label>
                <input
                  type="number"
                  min={1}
                  placeholder="Mặc định"
                  value={editMaxEvents}
                  onChange={(e) => setEditMaxEvents(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Max khách/SK</label>
                <input
                  type="number"
                  min={1}
                  placeholder="Mặc định"
                  value={editMaxRegs}
                  onChange={(e) => setEditMaxRegs(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Max Users</label>
                <input
                  type="number"
                  min={1}
                  placeholder="Mặc định"
                  value={editMaxUsers}
                  onChange={(e) => setEditMaxUsers(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <div>
                <label
                  htmlFor="override-max-custom-domains"
                  className="block font-bold text-slate-700 mb-1"
                >
                  Max Custom Domain / SK
                </label>
                <input
                  id="override-max-custom-domains"
                  type="number"
                  min={0}
                  placeholder="Mặc định (0 = khoá)"
                  value={editMaxCustomDomains}
                  onChange={(e) => setEditMaxCustomDomains(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-200"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPlanModalTenant(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 font-semibold text-slate-700 cursor-pointer"
              >
                Huỷ
              </button>
              <button
                type="submit"
                disabled={savingPlan}
                className="px-4 py-2 rounded-xl font-bold text-white cursor-pointer disabled:opacity-60"
                style={{ backgroundColor: "#0A2969" }}
              >
                {savingPlan ? "Đang lưu..." : "Lưu thay đổi"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* OVERVIEW DRAWER / MODAL (API #22) */}
      {(overview || loadingOverview) && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-xl w-full max-w-lg p-6 space-y-4 text-xs">
            <div className="flex items-start justify-between">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  {loadingOverview ? "Đang tải tổng quan..." : overview?.tenant.name}
                </h2>
                {overview && (
                  <p className="text-[11px] text-slate-500 mt-0.5 font-mono">
                    {overview.tenant.slug} • Gói {overview.tenant.plan} • {overview.tenant.status}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setOverview(null)}
                className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-bold cursor-pointer"
              >
                Đóng
              </button>
            </div>

            {overview && (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200">
                    <div className="text-slate-500">Sự kiện đang mở / Tổng</div>
                    <div className="text-base font-bold text-slate-900 mt-1">
                      {overview.metrics.events.open} / {overview.metrics.events.total}
                    </div>
                  </div>
                  <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200">
                    <div className="text-slate-500">Đăng ký trong tháng</div>
                    <div className="text-base font-bold text-slate-900 mt-1">
                      {overview.metrics.registrations.thisMonth}
                    </div>
                  </div>
                  <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200">
                    <div className="text-slate-500">Tổng đã check-in</div>
                    <div className="text-base font-bold text-emerald-700 mt-1">
                      {overview.metrics.registrations.checkedIn} / {overview.metrics.registrations.registered}
                    </div>
                  </div>
                  <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200">
                    <div className="text-slate-500">Tài khoản nội bộ</div>
                    <div className="text-base font-bold text-slate-900 mt-1">
                      {overview.metrics.users.active} / {formatLimit(overview.tenant.effectiveLimits.maxUsers)}
                    </div>
                  </div>
                  <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200">
                    <div className="text-slate-500">Số domain đã gắn</div>
                    <div className="text-base font-bold text-slate-900 mt-1">
                      {overview.metrics.domainsCount}
                    </div>
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-blue-800 text-[11px]">
                  Chế độ bảo mật SaaS: chỉ hiển thị số liệu tổng hợp, không hiển thị danh sách khách hàng hay dữ liệu cá nhân. Lượt xem đã được ghi vào nhật ký kiểm tra.
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
