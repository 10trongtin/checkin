"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { formatVietnamTimestamp } from "@/lib/format/datetime";
import { OverviewSection, SuperTabKey } from "./overview-section";
import { PlansSection, GlobalAccountsSection } from "./plans-accounts-sections";
import { OpsSection, ComplianceSection } from "./ops-compliance-sections";
import { CommsSection, BreakGlassSection } from "./comms-breakglass-sections";
import { SystemTemplatesSection } from "./templates-branding-section";
import { EventsSection } from "./events-section";

interface TenantItem {
  id: string;
  name: string;
  slug: string;
  status: "ACTIVE" | "SUSPENDED";
  plan: "INTERNAL" | "STANDARD" | "PREMIUM" | "CUSTOM";
  planKey?: string;
  featureFlags?: Record<string, boolean>;
  effectiveLimits: {
    maxOpenEvents: number | null;
    maxRegistrationsPerEvent: number | null;
    maxCustomDomainsPerEvent: number | null;
    maxUsers: number | null;
  };
  contactName: string | null;
  contactPhone: string | null;
  contactEmail: string | null;
  planExpiresAt: string | null;
  expiryAlert: { level: string; daysRemaining: number | null };
  allowCustomDomains: boolean;
  createdByName: string | null;
  createdAt: string;
  stats: {
    eventsTotal: number;
    openEvents: number;
    usersActive: number;
    usersTotal: number;
    usersPendingInvite: number;
    registrationsTotal: number;
    registrationsThisMonth: number;
    customDomainsCount: number;
  };
}

interface SummaryKPIs {
  totalTenants: number;
  activeTenants: number;
  suspendedTenants: number;
  newTenantsThisMonth: number;
  expiringTenants: number;
  pendingInviteUsersCount: number;
  tempLockedUsersCount: number;
}

const PLAN_BADGES: Record<string, string> = {
  INTERNAL: "bg-slate-900 text-white",
  STANDARD: "bg-blue-50 text-blue-700 border border-blue-200",
  PREMIUM: "bg-indigo-50 text-indigo-700 border border-indigo-200",
  CUSTOM: "bg-teal-50 text-teal-700 border border-teal-200",
};

function formatLimit(value: number | null): string {
  return value === null ? "∞" : String(value);
}

export function SuperConsole() {
  const [activeTab, setActiveTab] = useState<SuperTabKey>("overview");
  const [eventsInitTenantId, setEventsInitTenantId] = useState("");
  const [eventsInitStatus, setEventsInitStatus] = useState("ALL");
  const [overview, setOverview] = useState<any>(null);
  const [overviewLoading, setOverviewLoading] = useState(true);
  const [catalogPlans, setCatalogPlans] = useState<any[]>([]);
  const [flagsTarget, setFlagsTarget] = useState<TenantItem | null>(null);
  const [editFlags, setEditFlags] = useState<Record<string, boolean>>({});
  const [savingFlags, setSavingFlags] = useState(false);
  const [tenants, setTenants] = useState<TenantItem[]>([]);
  const [summary, setSummary] = useState<SummaryKPIs>({
    totalTenants: 0,
    activeTenants: 0,
    suspendedTenants: 0,
    newTenantsThisMonth: 0,
    expiringTenants: 0,
    pendingInviteUsersCount: 0,
    tempLockedUsersCount: 0,
  });
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; message: string } | null>(null);

  // Filters
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "ACTIVE" | "SUSPENDED">("ALL");
  const [planFilter, setPlanFilter] = useState<"ALL" | "INTERNAL" | "STANDARD" | "PREMIUM" | "CUSTOM">("ALL");
  const [createdThisMonthOnly, setCreatedThisMonthOnly] = useState(false);
  const [expiringSoonOnly, setExpiringSoonOnly] = useState(false);
  const [sortBy, setSortBy] = useState<"createdAt" | "monthlyRegistrations">("createdAt");

  // Alert Users Drilldown Modal (§10.6)
  const [alertUsersModal, setAlertUsersModal] = useState<{
    kind: "pending" | "locked";
    users: any[];
    loading: boolean;
  } | null>(null);

  // Create Tenant Modal (§17.11)
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newSlug, setNewSlug] = useState("");
  const [newPlan, setNewPlan] = useState<"INTERNAL" | "STANDARD" | "PREMIUM" | "CUSTOM">("STANDARD");
  const [newContactName, setNewContactName] = useState("");
  const [newContactPhone, setNewContactPhone] = useState("");
  const [newContactEmail, setNewContactEmail] = useState("");
  const [newAddress, setNewAddress] = useState("");
  const [newNotes, setNewNotes] = useState("");
  const [newPlanExpiresAt, setNewPlanExpiresAt] = useState("");
  const [newAdminName, setNewAdminName] = useState("");
  const [newAdminEmail, setNewAdminEmail] = useState("");
  const [newAllowCustomDomains, setNewAllowCustomDomains] = useState(true);
  const [newMaxCustomDomains, setNewMaxCustomDomains] = useState("");
  const [creating, setCreating] = useState(false);

  // Suspend Reason Modal (§17.8)
  const [suspendTarget, setSuspendTarget] = useState<TenantItem | null>(null);
  const [suspendReason, setSuspendReason] = useState("");
  const [suspending, setSuspending] = useState(false);

  // Plan Modal
  const [planTarget, setPlanTarget] = useState<TenantItem | null>(null);
  const [editPlan, setEditPlan] = useState<"INTERNAL" | "STANDARD" | "PREMIUM" | "CUSTOM">("STANDARD");
  const [limitEvents, setLimitEvents] = useState("");
  const [limitRegs, setLimitRegs] = useState("");
  const [limitDomains, setLimitDomains] = useState("");
  const [limitUsers, setLimitUsers] = useState("");
  const [savingPlan, setSavingPlan] = useState(false);

  // System Settings 4 Groups (API #33)
  const [sysSettings, setSysSettings] = useState<any>(null);
  const [smtpPassInput, setSmtpPassInput] = useState("");
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [savingSettings, setSavingSettings] = useState(false);

  // Super Admins (API #34)
  const [superAdmins, setSuperAdmins] = useState<any[]>([]);
  const [newSaName, setNewSaName] = useState("");
  const [newSaEmail, setNewSaEmail] = useState("");
  const [creatingSa, setCreatingSa] = useState(false);

  // Audit Logs
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [auditTenantFilter, setAuditTenantFilter] = useState("");
  const [auditActionFilter, setAuditActionFilter] = useState("");
  const [auditFrom, setAuditFrom] = useState("");
  const [auditTo, setAuditTo] = useState("");

  const loadTenants = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set("search", search.trim());
      if (statusFilter !== "ALL") qs.set("status", statusFilter);
      if (planFilter !== "ALL") qs.set("plan", planFilter);
      if (createdThisMonthOnly) qs.set("createdThisMonth", "true");
      if (expiringSoonOnly) qs.set("expiringSoon", "true");
      qs.set("sortBy", sortBy);
      qs.set("page", String(page));
      qs.set("pageSize", "20");

      const res = await fetch(`/api/super/tenants?${qs.toString()}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || "Lỗi tải danh sách tổ chức");

      setTenants(data.tenants || []);
      setTotal(data.total ?? 0);
      setTotalPages(data.totalPages ?? 1);
      if (data.summary) setSummary(data.summary);
    } catch (err: any) {
      setFeedback({ type: "err", message: err.message });
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, planFilter, createdThisMonthOnly, expiringSoonOnly, sortBy, page]);

  const loadSystemSettings = useCallback(async () => {
    try {
      const res = await fetch("/api/super/settings");
      const data = await res.json();
      if (res.ok && data.settings) setSysSettings(data.settings);
    } catch {
      // ignore
    }
  }, []);

  const loadSuperAdmins = useCallback(async () => {
    try {
      const res = await fetch("/api/super/admins");
      const data = await res.json();
      if (res.ok) setSuperAdmins(data.admins || []);
    } catch {
      // ignore
    }
  }, []);

  const loadAuditLogs = useCallback(async () => {
    try {
      const qs = new URLSearchParams({ limit: "80" });
      if (auditTenantFilter) qs.set("tenantId", auditTenantFilter);
      if (auditActionFilter.trim()) qs.set("action", auditActionFilter.trim());
      if (auditFrom) qs.set("from", auditFrom);
      if (auditTo) qs.set("to", auditTo);
      const res = await fetch(`/api/super/audit-logs?${qs.toString()}`);
      const data = await res.json();
      if (res.ok) setAuditLogs(data.auditLogs || []);
    } catch {
      // ignore
    }
  }, [auditTenantFilter, auditActionFilter, auditFrom, auditTo]);

  const loadOverview = useCallback(async () => {
    setOverviewLoading(true);
    try {
      const res = await fetch("/api/super/overview");
      const json = await res.json();
      if (res.ok) setOverview(json);
    } catch {
      // ignore
    } finally {
      setOverviewLoading(false);
    }
  }, []);

  const loadCatalogPlans = useCallback(async () => {
    try {
      const res = await fetch("/api/super/plans");
      const json = await res.json();
      if (res.ok) setCatalogPlans(json.plans || []);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const sp = new URLSearchParams(window.location.search);
      const tabParam = sp.get("tab") as SuperTabKey | null;
      const validTabs: SuperTabKey[] = [
        "overview",
        "tenants",
        "plans",
        "accounts",
        "settings",
        "ops",
        "compliance",
        "support",
        "break-glass",
        "events",
      ];
      if (tabParam && validTabs.includes(tabParam)) {
        setActiveTab(tabParam);
      }
      const tid = sp.get("tenantId");
      if (tid) setEventsInitTenantId(tid);
      const st = sp.get("status");
      if (st) setEventsInitStatus(st);
    }
    loadOverview();
    loadTenants();
    loadCatalogPlans();
  }, [loadOverview, loadTenants, loadCatalogPlans]);

  useEffect(() => {
    if (activeTab === "overview") loadOverview();
    if (activeTab === "settings") loadSystemSettings();
    if (activeTab === "accounts") loadSuperAdmins();
    if (activeTab === "compliance") loadAuditLogs();
  }, [activeTab, loadOverview, loadSystemSettings, loadSuperAdmins, loadAuditLogs]);

  async function openAlertUsersDrilldown(kind: "pending" | "locked") {
    setAlertUsersModal({ kind, users: [], loading: true });
    try {
      const res = await fetch(`/api/super/tenants?alertUsers=${kind}`);
      const json = await res.json();
      setAlertUsersModal({ kind, users: json.users || [], loading: false });
    } catch {
      setAlertUsersModal({ kind, users: [], loading: false });
    }
  }

  async function handleCreateTenant(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    setFeedback(null);

    try {
      const parsedMaxDomains =
        newMaxCustomDomains.trim() === "" ? undefined : Math.max(0, Number(newMaxCustomDomains));

      const res = await fetch("/api/super/tenants", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newName,
          slug: newSlug || undefined,
          planKey: newPlan,
          contactName: newContactName,
          contactPhone: newContactPhone,
          contactEmail: newContactEmail,
          address: newAddress || undefined,
          notes: newNotes || undefined,
          registrationSource: "MANUAL",
          planExpiresAt: newPlanExpiresAt ? `${newPlanExpiresAt}T23:59:59+07:00` : undefined,
          allowCustomDomains: newAllowCustomDomains,
          maxCustomDomainsPerEvent: parsedMaxDomains,
          adminName: newAdminName,
          adminEmail: newAdminEmail,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error?.message || "Không thể tạo tổ chức mới");
      }

      const inv = data.inviteStatus;
      setFeedback({
        type: inv?.sent ? "ok" : "err",
        message: inv?.sent
          ? `Đã tạo tổ chức "${data.tenant.name}" và gửi email mời Admin đầu tiên (hết hạn 48h).`
          : `Đã tạo tổ chức "${data.tenant.name}" nhưng CHƯA gửi được email mời Admin (${inv?.message || "lỗi email hệ thống"}). Trạng thái: FAILED — vui lòng bấm "Gửi lại mời".`,
      });
      setCreateOpen(false);
      setNewName("");
      setNewSlug("");
      setNewContactName("");
      setNewContactPhone("");
      setNewContactEmail("");
      setNewAddress("");
      setNewNotes("");
      setNewPlanExpiresAt("");
      setNewAdminName("");
      setNewAdminEmail("");
      await loadTenants();
    } catch (err: any) {
      setFeedback({ type: "err", message: err.message });
    } finally {
      setCreating(false);
    }
  }

  async function confirmSuspendOrActivate(tenantId: string, nextStatus: "ACTIVE" | "SUSPENDED", reason?: string) {
    setSuspending(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/super/tenants/${tenantId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          nextStatus === "SUSPENDED"
            ? { status: "SUSPENDED", suspendedReason: reason }
            : { status: "ACTIVE" }
        ),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || "Lỗi cập nhật trạng thái");
      setSuspendTarget(null);
      setSuspendReason("");
      setFeedback({
        type: "ok",
        message:
          nextStatus === "SUSPENDED"
            ? `Đã tạm khoá "${data.tenant.name}" và thu hồi toàn bộ phiên đăng nhập.`
            : `Đã mở lại "${data.tenant.name}".`,
      });
      await loadTenants();
    } catch (err: any) {
      setFeedback({ type: "err", message: err.message });
    } finally {
      setSuspending(false);
    }
  }

  async function handleSavePlan(e: React.FormEvent) {
    e.preventDefault();
    if (!planTarget) return;
    setSavingPlan(true);
    setFeedback(null);

    const planLimits: Record<string, number> = {};
    if (limitEvents.trim() !== "") planLimits.maxOpenEvents = Number(limitEvents);
    if (limitRegs.trim() !== "") planLimits.maxRegistrationsPerEvent = Number(limitRegs);
    if (limitDomains.trim() !== "") planLimits.maxCustomDomainsPerEvent = Number(limitDomains);
    if (limitUsers.trim() !== "") planLimits.maxUsers = Number(limitUsers);

    try {
      const res = await fetch(`/api/super/tenants/${planTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          planKey: editPlan,
          planLimits: Object.keys(planLimits).length > 0 ? planLimits : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || "Lỗi cập nhật gói");
      setPlanTarget(null);
      setFeedback({ type: "ok", message: `Đã cập nhật gói ${editPlan} cho "${planTarget.name}".` });
      await loadTenants();
    } catch (err: any) {
      setFeedback({ type: "err", message: err.message });
    } finally {
      setSavingPlan(false);
    }
  }

  async function handleResendTenantInvite(tenantId: string) {
    setFeedback(null);
    try {
      const res = await fetch(`/api/super/tenants/${tenantId}/resend-invite`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || "Không thể gửi lại email mời");
      setFeedback({
        type: data.inviteStatus?.sent ? "ok" : "err",
        message: data.inviteStatus?.message || "Đã xử lý gửi lại lời mời.",
      });
      await loadTenants();
    } catch (err: any) {
      setFeedback({ type: "err", message: err.message });
    }
  }

  async function handleSaveSystemSettings(e: React.FormEvent) {
    e.preventDefault();
    if (!sysSettings) return;
    setSavingSettings(true);
    setFeedback(null);

    try {
      const emailPayload: Record<string, any> = {
        providerType: sysSettings.email.providerType,
        fromName: sysSettings.email.fromName,
        fromEmail: sysSettings.email.fromEmail,
        replyTo: sysSettings.email.replyTo,
        smtpHost: sysSettings.email.smtpHost,
        smtpPort: sysSettings.email.smtpPort ? Number(sysSettings.email.smtpPort) : null,
        smtpUser: sysSettings.email.smtpUser,
      };
      if (smtpPassInput.trim()) emailPayload.smtpPass = smtpPassInput.trim();
      if (apiKeyInput.trim()) emailPayload.apiKey = apiKeyInput.trim();

      const res = await fetch("/api/super/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          saas: {
            allowNewTenantCustomDomains: sysSettings.saas.allowNewTenantCustomDomains,
            defaultMaxCustomDomainsPerEvent: sysSettings.saas.defaultMaxCustomDomainsPerEvent,
            defaultPlan: sysSettings.saas.defaultPlan,
            wildcardSubdomainConfigured: sysSettings.saas.wildcardSubdomainConfigured,
          },
          security: sysSettings.security,
          operational: sysSettings.operational,
          systemEmailTemplates: sysSettings.systemEmailTemplates,
          systemBranding: sysSettings.systemBranding,
          email: emailPayload,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || "Không thể lưu cấu hình hệ thống");
      setSysSettings(json.settings);
      setSmtpPassInput("");
      setApiKeyInput("");
      setFeedback({ type: "ok", message: "Đã lưu toàn bộ cấu hình & thương hiệu mặc định hệ thống." });
    } catch (err: any) {
      setFeedback({ type: "err", message: err.message });
    } finally {
      setSavingSettings(false);
    }
  }

  async function handleSaveFeatureFlags(e: React.FormEvent) {
    e.preventDefault();
    if (!flagsTarget) return;
    setSavingFlags(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/super/tenants/${flagsTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ featureFlags: editFlags }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || "Lỗi cập nhật Feature Flags");
      setFlagsTarget(null);
      setFeedback({ type: "ok", message: `Đã cập nhật Feature Flags cho "${flagsTarget.name}".` });
      await loadTenants();
    } catch (err: any) {
      setFeedback({ type: "err", message: err.message });
    } finally {
      setSavingFlags(false);
    }
  }

  async function handleCreateSuperAdmin(e: React.FormEvent) {
    e.preventDefault();
    setCreatingSa(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/super/admins", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newSaName, email: newSaEmail }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || "Không tạo được Super Admin");
      setNewSaName("");
      setNewSaEmail("");
      setFeedback({
        type: json.inviteStatus?.sent ? "ok" : "err",
        message: json.inviteStatus?.message || "Đã tạo tài khoản Super Admin.",
      });
      await loadSuperAdmins();
    } catch (err: any) {
      setFeedback({ type: "err", message: err.message });
    } finally {
      setCreatingSa(false);
    }
  }

  async function handleSuperAdminAction(
    adminId: string,
    payload: { isActive?: boolean; action?: "resend-invite" | "reset-password" | "unlock" }
  ) {
    setFeedback(null);
    try {
      const res = await fetch(`/api/super/admins/${adminId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || "Thao tác thất bại");
      setFeedback({
        type: "ok",
        message:
          json.inviteStatus?.message ||
          json.resetStatus?.message ||
          "Đã cập nhật tài khoản Super Admin.",
      });
      await loadSuperAdmins();
    } catch (err: any) {
      setFeedback({ type: "err", message: err.message });
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Bảng điều phối SaaS (Super Admin Console — 9 nhóm §10.8)
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Tổng quan vận hành, tổ chức, gói dịch vụ, tài khoản, cấu hình hệ thống, giám sát, tuân thủ, hỗ trợ &amp; Break-glass.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="px-4 py-2.5 rounded-xl text-xs font-bold text-white shadow-sm hover:opacity-95 cursor-pointer"
          style={{ backgroundColor: "#0A2969" }}
        >
          + Tạo tổ chức mới
        </button>
      </div>

      {/* Clickable KPI Strip (§10.6) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <button
          type="button"
          onClick={() => {
            setStatusFilter("ALL");
            setCreatedThisMonthOnly(false);
            setExpiringSoonOnly(false);
            setActiveTab("tenants");
          }}
          className="text-left bg-white rounded-2xl border border-slate-200 p-4 shadow-xs hover:border-blue-400 cursor-pointer"
        >
          <span className="text-[11px] font-bold uppercase text-slate-500">Tổng tổ chức</span>
          <div className="text-2xl font-black text-slate-900 mt-1">{summary.totalTenants}</div>
        </button>

        <button
          type="button"
          onClick={() => {
            setStatusFilter("ACTIVE");
            setCreatedThisMonthOnly(false);
            setExpiringSoonOnly(false);
            setActiveTab("tenants");
          }}
          className="text-left bg-white rounded-2xl border border-slate-200 p-4 shadow-xs hover:border-emerald-400 cursor-pointer"
        >
          <span className="text-[11px] font-bold uppercase text-slate-500">Đang hoạt động</span>
          <div className="text-2xl font-black text-emerald-700 mt-1">{summary.activeTenants}</div>
        </button>

        <button
          type="button"
          onClick={() => {
            setStatusFilter("SUSPENDED");
            setCreatedThisMonthOnly(false);
            setExpiringSoonOnly(false);
            setActiveTab("tenants");
          }}
          className="text-left bg-white rounded-2xl border border-slate-200 p-4 shadow-xs hover:border-rose-400 cursor-pointer"
        >
          <span className="text-[11px] font-bold uppercase text-slate-500">Đang tạm khoá</span>
          <div className="text-2xl font-black text-rose-600 mt-1">{summary.suspendedTenants}</div>
        </button>

        <button
          type="button"
          onClick={() => {
            setStatusFilter("ALL");
            setCreatedThisMonthOnly(true);
            setExpiringSoonOnly(false);
            setActiveTab("tenants");
          }}
          className="text-left bg-white rounded-2xl border border-slate-200 p-4 shadow-xs hover:border-blue-400 cursor-pointer"
        >
          <span className="text-[11px] font-bold uppercase text-slate-500">Mới tháng này</span>
          <div className="text-2xl font-black text-blue-900 mt-1">{summary.newTenantsThisMonth}</div>
        </button>

        <button
          type="button"
          onClick={() => openAlertUsersDrilldown("pending")}
          className="text-left bg-white rounded-2xl border border-slate-200 p-4 shadow-xs hover:border-amber-400 cursor-pointer"
        >
          <span className="text-[11px] font-bold uppercase text-slate-500">Chưa đặt MK</span>
          <div className="text-2xl font-black text-amber-600 mt-1">{summary.pendingInviteUsersCount}</div>
        </button>

        <button
          type="button"
          onClick={() => openAlertUsersDrilldown("locked")}
          className="text-left bg-white rounded-2xl border border-slate-200 p-4 shadow-xs hover:border-orange-400 cursor-pointer"
        >
          <span className="text-[11px] font-bold uppercase text-slate-500">Đang khoá tạm</span>
          <div className="text-2xl font-black text-orange-600 mt-1">{summary.tempLockedUsersCount}</div>
        </button>
      </div>

      {/* Tabs — 10 Functional Groups (§10.8) */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
        {(
          [
            { key: "overview", label: "1. Tổng quan" },
            { key: "tenants", label: `2. Khách thuê (${total})` },
            { key: "plans", label: "3. Gói dịch vụ" },
            { key: "accounts", label: "4. Tài khoản" },
            { key: "settings", label: "5. Cấu hình & Mẫu" },
            { key: "ops", label: "6. Giám sát & Queue" },
            { key: "compliance", label: "7. Bảo mật & Tuân thủ" },
            { key: "support", label: "8. Hỗ trợ & Thông báo" },
            { key: "break-glass", label: "9. Break-glass" },
            { key: "events", label: "10. Sự kiện" },
          ] as const
        ).map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setActiveTab(tab.key)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
              activeTab === tab.key
                ? "text-white shadow-xs"
                : "text-slate-600 bg-white border border-slate-200 hover:bg-slate-50"
            }`}
            style={
              activeTab === tab.key
                ? { backgroundColor: tab.key === "break-glass" ? "#b91c1c" : "#0A2969" }
                : undefined
            }
          >
            {tab.label}
          </button>
        ))}
      </div>

      {feedback && (
        <div
          role={feedback.type === "ok" ? "status" : "alert"}
          className={`p-3.5 rounded-xl border text-xs font-medium ${
            feedback.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          {feedback.message}
        </div>
      )}

      {/* TAB 1: PLATFORM OVERVIEW (Group 1 — §10.8) */}
      {activeTab === "overview" && (
        <OverviewSection
          overview={overview}
          loading={overviewLoading}
          onRefresh={loadOverview}
          onNavigateTab={setActiveTab}
        />
      )}

      {/* TAB 1: TENANTS LIST (API #21) */}
      {activeTab === "tenants" && (
        <div className="space-y-4">
          <div className="flex flex-col lg:flex-row gap-3 bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Tìm tên tổ chức, slug, người liên hệ, SĐT, email…"
              className="flex-1 h-10 px-3.5 rounded-xl border border-slate-300 text-xs"
            />
            <select
              value={planFilter}
              onChange={(e) => {
                setPlanFilter(e.target.value as any);
                setPage(1);
              }}
              className="h-10 px-3 rounded-xl border border-slate-300 text-xs bg-white"
            >
              <option value="ALL">Tất cả gói</option>
              <option value="INTERNAL">INTERNAL</option>
              <option value="STANDARD">STANDARD</option>
              <option value="PREMIUM">PREMIUM</option>
              <option value="CUSTOM">CUSTOM</option>
            </select>
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as any);
                setPage(1);
              }}
              className="h-10 px-3 rounded-xl border border-slate-300 text-xs bg-white"
            >
              <option value="ALL">Mọi trạng thái</option>
              <option value="ACTIVE">Đang hoạt động</option>
              <option value="SUSPENDED">Đang tạm khoá</option>
            </select>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as any)}
              className="h-10 px-3 rounded-xl border border-slate-300 text-xs bg-white"
            >
              <option value="createdAt">Sắp xếp: Mới tạo nhất</option>
              <option value="monthlyRegistrations">Sắp xếp: Đăng ký tháng nhiều nhất</option>
            </select>
            <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 px-2">
              <input
                type="checkbox"
                checked={expiringSoonOnly}
                onChange={(e) => {
                  setExpiringSoonOnly(e.target.checked);
                  setPage(1);
                }}
              />
              Sắp hết hạn (≤30d)
            </label>
            <a
              href="/api/super/tenants/export.xlsx"
              className="h-10 px-3.5 rounded-xl border border-slate-300 bg-slate-50 text-xs font-bold text-slate-800 inline-flex items-center hover:bg-slate-100 shrink-0"
            >
              Xuất Excel
            </a>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-x-auto">
            {loading ? (
              <div className="p-10 text-center text-xs text-slate-500">Đang tải danh sách…</div>
            ) : tenants.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500">
                Không có tổ chức nào phù hợp.
              </div>
            ) : (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase">
                    <th className="py-3.5 px-4">Tổ chức / Người tạo</th>
                    <th className="py-3.5 px-4">Người liên hệ</th>
                    <th className="py-3.5 px-4">Gói / Hạn gói</th>
                    <th className="py-3.5 px-4">Mức sử dụng</th>
                    <th className="py-3.5 px-4">Đăng ký tháng này</th>
                    <th className="py-3.5 px-4">Trạng thái</th>
                    <th className="py-3.5 px-4 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {tenants.map((t) => {
                    const overEvents =
                      t.effectiveLimits.maxOpenEvents !== null &&
                      t.stats.openEvents > t.effectiveLimits.maxOpenEvents;
                    const overUsers =
                      t.effectiveLimits.maxUsers !== null &&
                      t.stats.usersActive > t.effectiveLimits.maxUsers;

                    return (
                      <tr key={t.id} className="hover:bg-slate-50/50">
                        <td className="py-3.5 px-4">
                          <Link
                            href={`/super/tenants/${t.id}`}
                            className="font-bold text-blue-900 hover:underline block text-sm"
                          >
                            {t.name}
                          </Link>
                          <div className="text-[11px] text-slate-500">
                            <code>{t.slug}</code> • {formatVietnamTimestamp(t.createdAt)}
                          </div>
                          {t.createdByName && (
                            <div className="text-[11px] text-slate-400">Tạo bởi: {t.createdByName}</div>
                          )}
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-slate-800">{t.contactName || "—"}</div>
                          <div className="text-slate-600">{t.contactPhone || "—"}</div>
                          <div className="text-[11px] text-slate-400">{t.contactEmail || ""}</div>
                        </td>
                        <td className="py-3.5 px-4">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold ${
                              PLAN_BADGES[t.plan] || ""
                            }`}
                          >
                            {t.plan}
                          </span>
                          {t.planExpiresAt && (
                            <div
                              className={`text-[11px] mt-1 font-medium ${
                                t.expiryAlert.level === "EXPIRED" || t.expiryAlert.level === "1D"
                                  ? "text-rose-700 font-bold"
                                  : t.expiryAlert.level === "7D" || t.expiryAlert.level === "30D"
                                    ? "text-amber-700"
                                    : "text-slate-500"
                              }`}
                            >
                              HSD: {t.planExpiresAt.slice(0, 10)}
                              {t.expiryAlert.level === "EXPIRED"
                                ? " (Đã quá hạn)"
                                : t.expiryAlert.daysRemaining !== null && t.expiryAlert.daysRemaining <= 30
                                  ? ` (Còn ${t.expiryAlert.daysRemaining}d)`
                                  : ""}
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-4 space-y-0.5 text-[11px]">
                          <div className={overEvents ? "text-rose-700 font-bold" : "text-slate-700"}>
                            SK OPEN: {t.stats.openEvents}/{formatLimit(t.effectiveLimits.maxOpenEvents)} (Tổng{" "}
                            {t.stats.eventsTotal})
                          </div>
                          <div className={overUsers ? "text-rose-700 font-bold" : "text-slate-700"}>
                            Users: {t.stats.usersActive}/{formatLimit(t.effectiveLimits.maxUsers)}
                          </div>
                          <div className="text-slate-600">
                            Domains: {t.stats.customDomainsCount}/
                            {formatLimit(t.effectiveLimits.maxCustomDomainsPerEvent)}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 font-bold text-slate-900">
                          {t.stats.registrationsThisMonth}
                          <div className="text-[11px] font-normal text-slate-500">
                            Tổng: {t.stats.registrationsTotal}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 space-y-1">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold ${
                              t.status === "ACTIVE"
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-rose-100 text-rose-800"
                            }`}
                          >
                            {t.status}
                          </span>
                          {t.stats.usersPendingInvite > 0 && (
                            <div className="text-[11px] text-amber-700 font-semibold">
                              {t.stats.usersPendingInvite} user chưa đặt MK
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-right space-x-1 whitespace-nowrap">
                          <Link
                            href={`/super/tenants/${t.id}`}
                            className="inline-flex px-2.5 py-1 rounded-lg bg-blue-50 text-blue-900 font-semibold hover:bg-blue-100"
                          >
                            Chi tiết
                          </Link>
                          {t.stats.usersPendingInvite > 0 && (
                            <button
                              type="button"
                              onClick={() => handleResendTenantInvite(t.id)}
                              className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 font-semibold hover:bg-amber-100 cursor-pointer"
                            >
                              Gửi lại mời
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setFlagsTarget(t);
                              setEditFlags({
                                customDomainsEnabled: t.featureFlags?.customDomainsEnabled ?? true,
                                embedFormEnabled: t.featureFlags?.embedFormEnabled ?? true,
                                integrationsEnabled: t.featureFlags?.integrationsEnabled ?? true,
                                walkInEnabled: t.featureFlags?.walkInEnabled ?? true,
                                bulkRemindersEnabled: t.featureFlags?.bulkRemindersEnabled ?? true,
                              });
                            }}
                            className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-semibold hover:bg-slate-200 cursor-pointer"
                          >
                            Flags
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setPlanTarget(t);
                              setEditPlan(t.plan);
                              setLimitEvents(
                                t.effectiveLimits.maxOpenEvents !== null
                                  ? String(t.effectiveLimits.maxOpenEvents)
                                  : ""
                              );
                              setLimitRegs(
                                t.effectiveLimits.maxRegistrationsPerEvent !== null
                                  ? String(t.effectiveLimits.maxRegistrationsPerEvent)
                                  : ""
                              );
                              setLimitDomains(
                                t.effectiveLimits.maxCustomDomainsPerEvent !== null
                                  ? String(t.effectiveLimits.maxCustomDomainsPerEvent)
                                  : ""
                              );
                              setLimitUsers(
                                t.effectiveLimits.maxUsers !== null
                                  ? String(t.effectiveLimits.maxUsers)
                                  : ""
                              );
                            }}
                            className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-semibold hover:bg-slate-200 cursor-pointer"
                          >
                            Đổi gói
                          </button>
                          {t.status === "ACTIVE" ? (
                            <button
                              type="button"
                              onClick={() => {
                                setSuspendTarget(t);
                                setSuspendReason("");
                              }}
                              className="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 font-semibold hover:bg-rose-100 cursor-pointer"
                            >
                              Khoá
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => confirmSuspendOrActivate(t.id, "ACTIVE")}
                              className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 font-semibold hover:bg-emerald-100 cursor-pointer"
                            >
                              Mở lại
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-between text-xs text-slate-600">
              <span>
                Trang {page} / {totalPages} (Tổng {total} tổ chức, 20/trang)
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white disabled:opacity-40 cursor-pointer"
                >
                  ← Trước
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white disabled:opacity-40 cursor-pointer"
                >
                  Sau →
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: SYSTEM SETTINGS 4 GROUPS (API #33) */}
      {activeTab === "settings" && sysSettings && (
        <form onSubmit={handleSaveSystemSettings} className="space-y-6">
          {/* Group 1: SaaS */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
            <h2 className="text-base font-bold text-slate-900">1. Cấu hình SaaS &amp; Subdomain</h2>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 space-y-1">
              <div>
                <strong>SAAS_ROOT_DOMAIN (biến môi trường):</strong>{" "}
                <code>{sysSettings.saas.rootDomain || "(Chưa đặt)"}</code> — Chỉ đọc tại giao diện; muốn đổi domain gốc cần cập nhật env deploy và redeploy lại.
              </div>
              <div>
                <strong>Trạng thái link subdomain (§17.4 / §17.6):</strong>{" "}
                {sysSettings.saas.subdomainActive ? (
                  <span className="font-bold text-emerald-700">
                    Đang bật (`https://&lt;slug&gt;.{sysSettings.saas.rootDomain}`)
                  </span>
                ) : (
                  <span className="font-bold text-amber-800">
                    Đang tắt — mọi nơi dùng link đường dẫn{" "}
                    <code>{sysSettings.saas.appBaseUrl}/e/[eventSlug]</code>
                    {!sysSettings.saas.rootDomainOwned
                      ? " (domain gốc chưa phải domain thuộc sở hữu)"
                      : " (chưa bật Wildcard DNS & SSL)"}
                  </span>
                )}
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
              <label className="flex items-center gap-2 font-semibold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={sysSettings.saas.wildcardSubdomainConfigured}
                  onChange={(e) =>
                    setSysSettings({
                      ...sysSettings,
                      saas: { ...sysSettings.saas, wildcardSubdomainConfigured: e.target.checked },
                    })
                  }
                />
                Wildcard DNS &amp; SSL (*.root) đã sẵn sàng
              </label>

              <label className="flex items-center gap-2 font-semibold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={sysSettings.saas.allowNewTenantCustomDomains}
                  onChange={(e) =>
                    setSysSettings({
                      ...sysSettings,
                      saas: { ...sysSettings.saas, allowNewTenantCustomDomains: e.target.checked },
                    })
                  }
                />
                Cho phép tenant mới dùng Custom Domain
              </label>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Gói mặc định</label>
                <select
                  value={sysSettings.saas.defaultPlan}
                  onChange={(e) =>
                    setSysSettings({
                      ...sysSettings,
                      saas: { ...sysSettings.saas, defaultPlan: e.target.value },
                    })
                  }
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white"
                >
                  <option value="STANDARD">STANDARD</option>
                  <option value="PREMIUM">PREMIUM</option>
                  <option value="INTERNAL">INTERNAL</option>
                  <option value="CUSTOM">CUSTOM</option>
                </select>
              </div>
            </div>
          </div>

          {/* Group 2: System Email */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
            <h2 className="text-base font-bold text-slate-900">2. Email hệ thống (scope = SYSTEM) &amp; Mẫu thư</h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Nhà cung cấp</label>
                <select
                  value={sysSettings.email.providerType}
                  onChange={(e) =>
                    setSysSettings({
                      ...sysSettings,
                      email: { ...sysSettings.email, providerType: e.target.value },
                    })
                  }
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white"
                >
                  <option value="SMTP">SMTP</option>
                  <option value="RESEND">RESEND</option>
                  <option value="SENDGRID">SENDGRID</option>
                  <option value="SES">SES</option>
                  <option value="BREVO">BREVO</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">From Name</label>
                <input
                  type="text"
                  value={sysSettings.email.fromName || ""}
                  onChange={(e) =>
                    setSysSettings({
                      ...sysSettings,
                      email: { ...sysSettings.email, fromName: e.target.value },
                    })
                  }
                  className="w-full h-9 px-3 rounded-lg border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">From Email</label>
                <input
                  type="email"
                  value={sysSettings.email.fromEmail || ""}
                  onChange={(e) =>
                    setSysSettings({
                      ...sysSettings,
                      email: { ...sysSettings.email, fromEmail: e.target.value },
                    })
                  }
                  className="w-full h-9 px-3 rounded-lg border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">SMTP Host</label>
                <input
                  type="text"
                  value={sysSettings.email.smtpHost || ""}
                  onChange={(e) =>
                    setSysSettings({
                      ...sysSettings,
                      email: { ...sysSettings.email, smtpHost: e.target.value },
                    })
                  }
                  className="w-full h-9 px-3 rounded-lg border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">SMTP Port</label>
                <input
                  type="number"
                  value={sysSettings.email.smtpPort || ""}
                  onChange={(e) =>
                    setSysSettings({
                      ...sysSettings,
                      email: { ...sysSettings.email, smtpPort: e.target.value },
                    })
                  }
                  className="w-full h-9 px-3 rounded-lg border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">SMTP User</label>
                <input
                  type="text"
                  value={sysSettings.email.smtpUser || ""}
                  onChange={(e) =>
                    setSysSettings({
                      ...sysSettings,
                      email: { ...sysSettings.email, smtpUser: e.target.value },
                    })
                  }
                  className="w-full h-9 px-3 rounded-lg border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  SMTP Password {sysSettings.email.hasSmtpPass && "(đã lưu)"}
                </label>
                <input
                  type="password"
                  value={smtpPassInput}
                  onChange={(e) => setSmtpPassInput(e.target.value)}
                  placeholder="Để trống nếu giữ nguyên"
                  className="w-full h-9 px-3 rounded-lg border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  ESP API Key {sysSettings.email.hasApiKey && "(đã lưu)"}
                </label>
                <input
                  type="password"
                  value={apiKeyInput}
                  onChange={(e) => setApiKeyInput(e.target.value)}
                  placeholder="Để trống nếu giữ nguyên"
                  className="w-full h-9 px-3 rounded-lg border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Tiêu đề email mời</label>
                <input
                  type="text"
                  value={sysSettings.systemEmailTemplates?.inviteSubject || ""}
                  onChange={(e) =>
                    setSysSettings({
                      ...sysSettings,
                      systemEmailTemplates: {
                        ...(sysSettings.systemEmailTemplates || {}),
                        inviteSubject: e.target.value,
                      },
                    })
                  }
                  placeholder="Kích hoạt tài khoản — {{tenantName}}"
                  className="w-full h-9 px-3 rounded-lg border border-slate-300"
                />
              </div>
            </div>
          </div>

          {/* Group 3: Security */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
            <h2 className="text-base font-bold text-slate-900">3. Bảo mật tài khoản</h2>
            <div className="grid grid-cols-2 md:grid-cols-6 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Link mời (giờ)</label>
                <input
                  type="number"
                  min={1}
                  value={sysSettings.security.inviteExpiryHours}
                  onChange={(e) =>
                    setSysSettings({
                      ...sysSettings,
                      security: { ...sysSettings.security, inviteExpiryHours: Number(e.target.value) },
                    })
                  }
                  className="w-full h-9 px-3 rounded-lg border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Quên MK (giờ)</label>
                <input
                  type="number"
                  min={1}
                  value={sysSettings.security.resetPasswordExpiryHours}
                  onChange={(e) =>
                    setSysSettings({
                      ...sysSettings,
                      security: {
                        ...sysSettings.security,
                        resetPasswordExpiryHours: Number(e.target.value),
                      },
                    })
                  }
                  className="w-full h-9 px-3 rounded-lg border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Số lần sai</label>
                <input
                  type="number"
                  min={1}
                  value={sysSettings.security.maxFailedLogins}
                  onChange={(e) =>
                    setSysSettings({
                      ...sysSettings,
                      security: { ...sysSettings.security, maxFailedLogins: Number(e.target.value) },
                    })
                  }
                  className="w-full h-9 px-3 rounded-lg border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Khoá tạm (phút)</label>
                <input
                  type="number"
                  min={1}
                  value={sysSettings.security.lockoutMinutes}
                  onChange={(e) =>
                    setSysSettings({
                      ...sysSettings,
                      security: { ...sysSettings.security, lockoutMinutes: Number(e.target.value) },
                    })
                  }
                  className="w-full h-9 px-3 rounded-lg border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Phiên (giờ)</label>
                <input
                  type="number"
                  min={1}
                  value={sysSettings.security.sessionHours}
                  onChange={(e) =>
                    setSysSettings({
                      ...sysSettings,
                      security: { ...sysSettings.security, sessionHours: Number(e.target.value) },
                    })
                  }
                  className="w-full h-9 px-3 rounded-lg border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Nhắc đổi MK (ngày)</label>
                <input
                  type="number"
                  min={1}
                  value={sysSettings.security.passwordRemindDays}
                  onChange={(e) =>
                    setSysSettings({
                      ...sysSettings,
                      security: { ...sysSettings.security, passwordRemindDays: Number(e.target.value) },
                    })
                  }
                  className="w-full h-9 px-3 rounded-lg border border-slate-300"
                />
              </div>
            </div>
          </div>

          {/* Group 4: Operational & Maintenance */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
            <h2 className="text-base font-bold text-slate-900">4. Mặc định vận hành &amp; Bảo trì</h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs items-center">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">LCD mặc định (5–30s)</label>
                <input
                  type="number"
                  min={5}
                  max={30}
                  value={sysSettings.operational.defaultLcdWelcomeSeconds}
                  onChange={(e) =>
                    setSysSettings({
                      ...sysSettings,
                      operational: {
                        ...sysSettings.operational,
                        defaultLcdWelcomeSeconds: Number(e.target.value),
                      },
                    })
                  }
                  className="w-full h-9 px-3 rounded-lg border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Hạn vé sau sự kiện (giờ)</label>
                <input
                  type="number"
                  min={1}
                  value={sysSettings.operational.defaultTicketExpiresHoursAfterEnd}
                  onChange={(e) =>
                    setSysSettings({
                      ...sysSettings,
                      operational: {
                        ...sysSettings.operational,
                        defaultTicketExpiresHoursAfterEnd: Number(e.target.value),
                      },
                    })
                  }
                  className="w-full h-9 px-3 rounded-lg border border-slate-300"
                />
              </div>
              <label className="flex items-center gap-2 font-bold text-rose-800 cursor-pointer pt-4">
                <input
                  type="checkbox"
                  checked={sysSettings.operational.maintenanceMode}
                  onChange={(e) =>
                    setSysSettings({
                      ...sysSettings,
                      operational: { ...sysSettings.operational, maintenanceMode: e.target.checked },
                    })
                  }
                />
                Bật chế độ bảo trì (form công khai báo bảo trì, Admin vẫn vào được)
              </label>
            </div>
          </div>

          {/* Group 5: Default System Branding */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
            <h2 className="text-base font-bold text-slate-900">
              5. Thương hiệu mặc định hệ thống (System Default Branding)
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Màu chính (Primary Hex)</label>
                <input
                  type="text"
                  value={sysSettings.systemBranding?.primaryColor || "#0A2969"}
                  onChange={(e) =>
                    setSysSettings({
                      ...sysSettings,
                      systemBranding: {
                        ...(sysSettings.systemBranding || {}),
                        primaryColor: e.target.value,
                      },
                    })
                  }
                  className="w-full h-9 px-3 rounded-lg border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Màu phụ (Secondary Hex)</label>
                <input
                  type="text"
                  value={sysSettings.systemBranding?.secondaryColor || "#00D2D3"}
                  onChange={(e) =>
                    setSysSettings({
                      ...sysSettings,
                      systemBranding: {
                        ...(sysSettings.systemBranding || {}),
                        secondaryColor: e.target.value,
                      },
                    })
                  }
                  className="w-full h-9 px-3 rounded-lg border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Font mặc định</label>
                <input
                  type="text"
                  value={sysSettings.systemBranding?.fontKey || "be-vietnam-pro"}
                  onChange={(e) =>
                    setSysSettings({
                      ...sysSettings,
                      systemBranding: {
                        ...(sysSettings.systemBranding || {}),
                        fontKey: e.target.value,
                      },
                    })
                  }
                  className="w-full h-9 px-3 rounded-lg border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Logo URL mặc định</label>
                <input
                  type="url"
                  placeholder="https://..."
                  value={sysSettings.systemBranding?.logoUrl || ""}
                  onChange={(e) =>
                    setSysSettings({
                      ...sysSettings,
                      systemBranding: {
                        ...(sysSettings.systemBranding || {}),
                        logoUrl: e.target.value || null,
                      },
                    })
                  }
                  className="w-full h-9 px-3 rounded-lg border border-slate-300"
                />
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingSettings}
              className="px-6 py-2.5 rounded-xl text-xs font-bold text-white cursor-pointer disabled:opacity-50"
              style={{ backgroundColor: "#0A2969" }}
            >
              {savingSettings ? "Đang lưu cấu hình…" : "Lưu toàn bộ cấu hình hệ thống"}
            </button>
          </div>
        </form>
      )}

      {activeTab === "settings" && <SystemTemplatesSection onFeedback={setFeedback} />}

      {/* TAB 3: PLAN CATALOG (Group 3 — §10.8) */}
      {activeTab === "plans" && <PlansSection onFeedback={setFeedback} />}

      {/* TAB 4: ACCOUNTS & SUPER ADMINS (Group 4 — §10.8) */}
      {activeTab === "accounts" && (
        <div className="space-y-6">
          <div className="space-y-2">
            <h2 className="text-lg font-bold text-slate-900">
              4. Quản lý tài khoản toàn hệ thống (Không xem / không đặt mật khẩu hộ)
            </h2>
            <GlobalAccountsSection onFeedback={setFeedback} />
          </div>

          <div className="pt-4 border-t border-slate-200 space-y-4">
            <h3 className="text-base font-bold text-slate-900">Danh sách Super Admin điều hành (API #34)</h3>
          <form
            onSubmit={handleCreateSuperAdmin}
            className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col sm:flex-row gap-3 items-end text-xs"
          >
            <div className="flex-1 w-full">
              <label className="block font-semibold text-slate-700 mb-1">Họ tên Super Admin mới *</label>
              <input
                type="text"
                required
                value={newSaName}
                onChange={(e) => setNewSaName(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-slate-300"
              />
            </div>
            <div className="flex-1 w-full">
              <label className="block font-semibold text-slate-700 mb-1">Email đăng nhập *</label>
              <input
                type="email"
                required
                value={newSaEmail}
                onChange={(e) => setNewSaEmail(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-slate-300"
              />
            </div>
            <button
              type="submit"
              disabled={creatingSa}
              className="px-4 h-9 rounded-xl text-xs font-bold text-white shrink-0 cursor-pointer"
              style={{ backgroundColor: "#0A2969" }}
            >
              {creatingSa ? "Đang mời…" : "+ Mời Super Admin (48h)"}
            </button>
          </form>

          <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase">
                  <th className="py-3 px-5">Super Admin</th>
                  <th className="py-3 px-4">Trạng thái</th>
                  <th className="py-3 px-4">Phiên mở</th>
                  <th className="py-3 px-4">Đăng nhập cuối</th>
                  <th className="py-3 px-5 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {superAdmins.map((sa) => (
                  <tr key={sa.id}>
                    <td className="py-3 px-5">
                      <div className="font-semibold text-slate-900">{sa.name}</div>
                      <div className="text-slate-500">{sa.email}</div>
                    </td>
                    <td className="py-3 px-4">
                      <span className="font-semibold">{sa.inviteState}</span> •{" "}
                      {sa.isActive ? "Đang mở" : "Đã khoá"}
                    </td>
                    <td className="py-3 px-4 font-bold">{sa.activeSessionsCount ?? 0}</td>
                    <td className="py-3 px-4 text-slate-500">
                      {sa.lastLoginAt ? formatVietnamTimestamp(sa.lastLoginAt) : "Chưa có"}
                    </td>
                    <td className="py-3 px-5 text-right space-x-1.5">
                      {sa.inviteState !== "ACCEPTED" ? (
                        <button
                          type="button"
                          onClick={() => handleSuperAdminAction(sa.id, { action: "resend-invite" })}
                          className="px-2.5 py-1 rounded-lg bg-sky-50 text-sky-800 font-semibold cursor-pointer"
                        >
                          Gửi lại mời
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => handleSuperAdminAction(sa.id, { action: "reset-password" })}
                            className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-800 font-semibold cursor-pointer"
                          >
                            Đặt lại MK
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSuperAdminAction(sa.id, { isActive: !sa.isActive })}
                            className="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 font-semibold cursor-pointer"
                          >
                            {sa.isActive ? "Khoá" : "Mở"}
                          </button>
                        </>
                      )}
                      {sa.lockedUntilAt && (
                        <button
                          type="button"
                          onClick={() => handleSuperAdminAction(sa.id, { action: "unlock" })}
                          className="px-2.5 py-1 rounded-lg bg-orange-50 text-orange-800 font-semibold cursor-pointer"
                        >
                          Mở khoá tạm
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </div>
        </div>
      )}

      {/* TAB 6: MONITORING & OPS (Group 6 — §10.8) */}
      {activeTab === "ops" && <OpsSection onFeedback={setFeedback} />}

      {/* TAB 7: SECURITY, COMPLIANCE & IMMUTABLE AUDIT LOGS (Group 7 — §10.8) */}
      {activeTab === "compliance" && (
        <div className="space-y-6">
          <ComplianceSection tenants={tenants} onFeedback={setFeedback} />
          <div className="space-y-4">
            <h3 className="text-base font-bold text-slate-900">Nhật ký kiểm toán hệ thống (Bất biến — không xoá/sửa)</h3>
          <div className="bg-white rounded-2xl border border-slate-200 p-4 grid grid-cols-1 sm:grid-cols-5 gap-3 text-xs">
            <select
              value={auditTenantFilter}
              onChange={(e) => setAuditTenantFilter(e.target.value)}
              className="h-9 px-3 rounded-lg border border-slate-300 bg-white"
            >
              <option value="">Tất cả tổ chức</option>
              {tenants.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={auditActionFilter}
              onChange={(e) => setAuditActionFilter(e.target.value)}
              placeholder="Mã hành động (vd: tenant.suspend)…"
              className="h-9 px-3 rounded-lg border border-slate-300"
            />
            <input
              type="date"
              value={auditFrom}
              onChange={(e) => setAuditFrom(e.target.value)}
              className="h-9 px-3 rounded-lg border border-slate-300"
            />
            <input
              type="date"
              value={auditTo}
              onChange={(e) => setAuditTo(e.target.value)}
              className="h-9 px-3 rounded-lg border border-slate-300"
            />
            <button
              type="button"
              onClick={loadAuditLogs}
              className="h-9 px-4 rounded-lg text-white font-bold cursor-pointer"
              style={{ backgroundColor: "#0A2969" }}
            >
              Lọc nhật ký
            </button>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase">
                  <th className="py-3 px-4">Thời gian</th>
                  <th className="py-3 px-4">Actor</th>
                  <th className="py-3 px-4">Action</th>
                  <th className="py-3 px-4">Chi tiết</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditLogs.map((l) => (
                  <tr key={l.id}>
                    <td className="py-2.5 px-4 whitespace-nowrap text-slate-600">
                      {formatVietnamTimestamp(l.createdAt)}
                    </td>
                    <td className="py-2.5 px-4">{l.actorName || l.actorEmail || "Hệ thống"}</td>
                    <td className="py-2.5 px-4 font-semibold">{l.action}</td>
                    <td className="py-2.5 px-4 max-w-md truncate text-slate-600">
                      {JSON.stringify(l.detail || {})}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </div>
        </div>
      )}

      {/* TAB 8: SUPPORT & ANNOUNCEMENTS (Group 8 — §10.8) */}
      {activeTab === "support" && (
        <CommsSection tenants={tenants} plans={catalogPlans} onFeedback={setFeedback} />
      )}

      {/* TAB 9: BREAK-GLASS EMERGENCY SUPPORT (Group 9 — §10.8) */}
      {activeTab === "break-glass" && (
        <BreakGlassSection tenants={tenants} onFeedback={setFeedback} />
      )}

      {/* TAB 10: GLOBAL EVENT MANAGEMENT (Group 10 — §10.8) */}
      {activeTab === "events" && (
        <EventsSection
          tenants={tenants}
          initialTenantId={eventsInitTenantId}
          initialStatus={eventsInitStatus}
          onFeedback={setFeedback}
        />
      )}

      {/* CREATE TENANT MODAL (§17.11) */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 shadow-xl border border-slate-200 max-h-[90vh] overflow-y-auto space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-lg font-bold text-slate-900">Tạo tổ chức &amp; Đăng ký gói (§17.11)</h2>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateTenant} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Tên tổ chức *</label>
                  <input
                    type="text"
                    required
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Slug (tuỳ chọn)</label>
                  <input
                    type="text"
                    value={newSlug}
                    onChange={(e) => setNewSlug(e.target.value)}
                    placeholder="vd: skyzen-group"
                    className="w-full h-9 px-3 rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Gói dịch vụ *</label>
                  <select
                    value={newPlan}
                    onChange={(e) => setNewPlan(e.target.value as any)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white"
                  >
                    {catalogPlans.filter((p) => p.isActive).length > 0 ? (
                      catalogPlans
                        .filter((p) => p.isActive)
                        .map((p) => (
                          <option key={p.key} value={p.key}>
                            {p.key} — {p.name}
                          </option>
                        ))
                    ) : (
                      <>
                        <option value="STANDARD">STANDARD</option>
                        <option value="PREMIUM">PREMIUM</option>
                        <option value="INTERNAL">INTERNAL</option>
                        <option value="CUSTOM">CUSTOM</option>
                      </>
                    )}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Người liên hệ chính *</label>
                  <input
                    type="text"
                    required
                    value={newContactName}
                    onChange={(e) => setNewContactName(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">SĐT liên hệ *</label>
                  <input
                    type="tel"
                    required
                    value={newContactPhone}
                    onChange={(e) => setNewContactPhone(e.target.value)}
                    placeholder="0901234567"
                    className="w-full h-9 px-3 rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Email liên hệ *</label>
                  <input
                    type="email"
                    required
                    value={newContactEmail}
                    onChange={(e) => setNewContactEmail(e.target.value)}
                    placeholder="vanhanh@doitac.vn"
                    className="w-full h-9 px-3 rounded-lg border border-slate-300"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Tên Admin đầu tiên *</label>
                  <input
                    type="text"
                    required
                    value={newAdminName}
                    onChange={(e) => setNewAdminName(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Email đăng nhập Admin đầu tiên *
                  </label>
                  <input
                    type="email"
                    required
                    value={newAdminEmail}
                    onChange={(e) => setNewAdminEmail(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-300"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Ngày hết hạn gói</label>
                  <input
                    type="date"
                    value={newPlanExpiresAt}
                    onChange={(e) => setNewPlanExpiresAt(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Địa chỉ tổ chức</label>
                  <input
                    type="text"
                    value={newAddress}
                    onChange={(e) => setNewAddress(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Max custom domain / SK</label>
                  <input
                    type="number"
                    min={0}
                    value={newMaxCustomDomains}
                    onChange={(e) => setNewMaxCustomDomains(e.target.value)}
                    placeholder="Mặc định gói"
                    className="w-full h-9 px-3 rounded-lg border border-slate-300"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Ghi chú nội bộ (chỉ Super Admin thấy)
                </label>
                <textarea
                  rows={2}
                  value={newNotes}
                  onChange={(e) => setNewNotes(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300"
                />
              </div>

              <label className="flex items-center gap-2 font-semibold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={newAllowCustomDomains}
                  onChange={(e) => setNewAllowCustomDomains(e.target.checked)}
                />
                Cho phép tổ chức này thêm Custom Domain
              </label>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="px-4 py-2 rounded-xl text-slate-600 font-semibold hover:bg-slate-100 cursor-pointer"
                >
                  Huỷ
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="px-5 py-2 rounded-xl text-white font-bold cursor-pointer disabled:opacity-50"
                  style={{ backgroundColor: "#0A2969" }}
                >
                  {creating ? "Đang tạo & gửi mời…" : "Tạo tổ chức & gửi email mời"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* SUSPEND REASON MODAL (§17.8) */}
      {suspendTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-slate-200 space-y-4">
            <h3 className="text-base font-bold text-slate-900">
              Tạm khoá tổ chức &ldquo;{suspendTarget.name}&rdquo;
            </h3>
            <p className="text-xs text-slate-600">
              Mọi phiên đăng nhập đang hoạt động của tổ chức sẽ bị thu hồi ngay. Lý do tạm khoá là thông tin nội bộ.
            </p>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Lý do tạm khoá <span className="text-rose-500">*</span>
              </label>
              <textarea
                rows={3}
                value={suspendReason}
                onChange={(e) => setSuspendReason(e.target.value)}
                placeholder="Nhập lý do tạm khoá…"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSuspendTarget(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                Huỷ
              </button>
              <button
                type="button"
                disabled={suspending || !suspendReason.trim()}
                onClick={() =>
                  confirmSuspendOrActivate(suspendTarget.id, "SUSPENDED", suspendReason.trim())
                }
                className="px-4 py-2 rounded-xl text-xs font-bold bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
              >
                {suspending ? "Đang khoá…" : "Xác nhận khoá"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PLAN LIMITS MODAL */}
      {planTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-slate-200 space-y-4">
            <h3 className="text-base font-bold text-slate-900">Đổi gói — {planTarget.name}</h3>
            <form onSubmit={handleSavePlan} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Gói dịch vụ</label>
                <select
                  value={editPlan}
                  onChange={(e) => setEditPlan(e.target.value as any)}
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white"
                >
                  {catalogPlans.filter((p) => p.isActive || p.key === editPlan).length > 0 ? (
                    catalogPlans
                      .filter((p) => p.isActive || p.key === editPlan)
                      .map((p) => (
                        <option key={p.key} value={p.key}>
                          {p.key} — {p.name}
                        </option>
                      ))
                  ) : (
                    <>
                      <option value="INTERNAL">INTERNAL</option>
                      <option value="STANDARD">STANDARD</option>
                      <option value="PREMIUM">PREMIUM</option>
                      <option value="CUSTOM">CUSTOM</option>
                    </>
                  )}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Max SK OPEN</label>
                  <input
                    type="number"
                    min={0}
                    value={limitEvents}
                    onChange={(e) => setLimitEvents(e.target.value)}
                    placeholder="Mặc định gói"
                    className="w-full h-9 px-3 rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Max ĐK / SK</label>
                  <input
                    type="number"
                    min={0}
                    value={limitRegs}
                    onChange={(e) => setLimitRegs(e.target.value)}
                    placeholder="Mặc định gói"
                    className="w-full h-9 px-3 rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Max Domain / SK</label>
                  <input
                    type="number"
                    min={0}
                    value={limitDomains}
                    onChange={(e) => setLimitDomains(e.target.value)}
                    placeholder="Mặc định gói"
                    className="w-full h-9 px-3 rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Max Users</label>
                  <input
                    type="number"
                    min={0}
                    value={limitUsers}
                    onChange={(e) => setLimitUsers(e.target.value)}
                    placeholder="Mặc định gói"
                    className="w-full h-9 px-3 rounded-lg border border-slate-300"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPlanTarget(null)}
                  className="px-4 py-2 rounded-xl font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Huỷ
                </button>
                <button
                  type="submit"
                  disabled={savingPlan}
                  className="px-4 py-2 rounded-xl font-bold text-white cursor-pointer"
                  style={{ backgroundColor: "#0A2969" }}
                >
                  {savingPlan ? "Đang lưu…" : "Lưu gói"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ALERT USERS DRILLDOWN MODAL (§10.6) */}
      {alertUsersModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40">
          <div className="bg-white rounded-2xl max-w-3xl w-full p-6 shadow-xl border border-slate-200 max-h-[85vh] overflow-y-auto space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">
                {alertUsersModal.kind === "pending"
                  ? "Tài khoản chưa đặt mật khẩu (PENDING / EXPIRED / FAILED)"
                  : "Tài khoản đang bị khoá tạm do sai mật khẩu"}
              </h3>
              <button
                type="button"
                onClick={() => setAlertUsersModal(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                ✕
              </button>
            </div>

            {alertUsersModal.loading ? (
              <div className="py-8 text-center text-xs text-slate-500">Đang tải…</div>
            ) : alertUsersModal.users.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500">Không có tài khoản nào.</div>
            ) : (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <th className="py-2.5 px-3">Người dùng</th>
                    <th className="py-2.5 px-3">Tổ chức</th>
                    <th className="py-2.5 px-3">Trạng thái</th>
                    <th className="py-2.5 px-3 text-right">Xử lý</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {alertUsersModal.users.map((u) => (
                    <tr key={u.id}>
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-slate-900">{u.name}</div>
                        <div className="text-slate-500">{u.email}</div>
                      </td>
                      <td className="py-2.5 px-3">
                        {u.tenantId ? (
                          <Link
                            href={`/super/tenants/${u.tenantId}/users/${u.id}`}
                            className="text-blue-900 font-semibold hover:underline"
                          >
                            {u.tenantName || u.tenantSlug}
                          </Link>
                        ) : (
                          "Super Admin"
                        )}
                      </td>
                      <td className="py-2.5 px-3 font-semibold">
                        {alertUsersModal.kind === "pending"
                          ? u.inviteState
                          : `Khoá đến ${u.lockedUntilAt ? formatVietnamTimestamp(u.lockedUntilAt) : ""}`}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        {u.tenantId ? (
                          <button
                            type="button"
                            onClick={async () => {
                              await fetch(`/api/super/tenants/${u.tenantId}/users/${u.id}`, {
                                method: "POST",
                                headers: { "Content-Type": "application/json" },
                                body: JSON.stringify({
                                  action:
                                    alertUsersModal.kind === "pending"
                                      ? "resend-invite"
                                      : "unlock",
                                }),
                              });
                              await openAlertUsersDrilldown(alertUsersModal.kind);
                              await loadTenants();
                            }}
                            className="px-2.5 py-1 rounded-lg bg-blue-50 text-blue-900 font-semibold cursor-pointer"
                          >
                            {alertUsersModal.kind === "pending" ? "Gửi lại mời" : "Mở khoá tạm"}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={async () => {
                              await handleSuperAdminAction(u.id, {
                                action:
                                  alertUsersModal.kind === "pending"
                                    ? "resend-invite"
                                    : "unlock",
                              });
                              await openAlertUsersDrilldown(alertUsersModal.kind);
                            }}
                            className="px-2.5 py-1 rounded-lg bg-blue-50 text-blue-900 font-semibold cursor-pointer"
                          >
                            {alertUsersModal.kind === "pending" ? "Gửi lại mời" : "Mở khoá tạm"}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* FEATURE FLAGS MODAL (§10.8 Group 5) */}
      {flagsTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40">
          <form
            onSubmit={handleSaveFeatureFlags}
            className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-slate-200 space-y-4 text-xs"
          >
            <h3 className="text-base font-bold text-slate-900">
              Feature Flags — {flagsTarget.name}
            </h3>
            <div className="space-y-2.5">
              {(
                [
                  { key: "customDomainsEnabled", label: "Cho phép Custom Domain" },
                  { key: "embedFormEnabled", label: "Cho phép nhúng Form (§26)" },
                  { key: "integrationsEnabled", label: "Cho phép Webhook / Tích hợp CRM" },
                  { key: "walkInEnabled", label: "Cho phép Walk-in tại quầy lễ tân" },
                  { key: "bulkRemindersEnabled", label: "Cho phép Job nhắc lịch tự động" },
                ] as const
              ).map((item) => (
                <label key={item.key} className="flex items-center gap-2 font-medium text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(editFlags[item.key])}
                    onChange={(e) => setEditFlags({ ...editFlags, [item.key]: e.target.checked })}
                  />
                  {item.label}
                </label>
              ))}
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setFlagsTarget(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 font-semibold cursor-pointer"
              >
                Huỷ
              </button>
              <button
                type="submit"
                disabled={savingFlags}
                className="px-4 py-2 rounded-xl text-white font-bold cursor-pointer disabled:opacity-50"
                style={{ backgroundColor: "#0A2969" }}
              >
                {savingFlags ? "Đang lưu…" : "Lưu Feature Flags"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
