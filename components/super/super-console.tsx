"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { EmailProviderQuotaWarning } from "@/components/email/provider-quota-warning";
import { formatVietnamTimestamp } from "@/lib/format/datetime";
import { OverviewSection, SuperTabKey } from "./overview-section";
import { PlansSection, GlobalAccountsSection } from "./plans-accounts-sections";
import { OpsSection, ComplianceSection } from "./ops-compliance-sections";
import { ProactiveAlertsBell, ProactiveAlertRulesPanel } from "./proactive-alerts-panel";
import { CommsSection, BreakGlassSection } from "./comms-breakglass-sections";
import { SystemTemplatesSection } from "./templates-branding-section";
import { EventsSection } from "./events-section";
import { BillingSalesSection } from "./billing-sales-section";
import {
  buildSuperBellAlerts,
  computeSuperSidebarAlertCounts,
  markAlertAsRead,
  markAllAlertsAsRead,
  SUPER_READ_ALERTS_STORAGE_KEY,
  type SuperBellAlertItem,
} from "@/lib/super/bell-alerts";
import {
  buildSuperSalesBellAlerts,
  type SalesSubTabKey,
  type SuperSalesAlertItem,
} from "@/lib/super/sales-alerts";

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
  registrationSource?: string | null;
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

export function SuperConsole({
  initialTab = "overview",
  initialTenantId = "",
  initialStatus = "ALL",
}: {
  initialTab?: SuperTabKey;
  initialTenantId?: string;
  initialStatus?: string;
} = {}) {
  const [activeTab, setActiveTab] = useState<SuperTabKey>(initialTab);
  const [eventsInitTenantId, setEventsInitTenantId] = useState(initialTenantId);
  const [eventsInitStatus, setEventsInitStatus] = useState(initialStatus);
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
  const [extendingTenantId, setExtendingTenantId] = useState<string | null>(null);

  // System Settings 4 Groups (API #33)
  const [sysSettings, setSysSettings] = useState<any>(null);
  const [smtpPassInput, setSmtpPassInput] = useState("");
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [smtpPassEventInput, setSmtpPassEventInput] = useState("");
  const [apiKeyEventInput, setApiKeyEventInput] = useState("");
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

  // Compact Menu (§18.17 + §10.9): Sidebar, Accounts Sub-view, Ctrl+K Search, Help Modal, Mobile Drawer
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [accountsSubTab, setAccountsSubTab] = useState<"users" | "admins">("users");
  const [salesSubTab, setSalesSubTab] = useState<SalesSubTabKey>("orders");
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [alertsDropdownOpen, setAlertsDropdownOpen] = useState(false);
  const [allAlertsModalOpen, setAllAlertsModalOpen] = useState(false);
  const [readAlertIds, setReadAlertIds] = useState<string[]>([]);
  const alertsBellRef = useRef<HTMLDivElement | null>(null);
  const [globalSearchOpen, setGlobalSearchOpen] = useState(false);
  const [globalQuery, setGlobalQuery] = useState("");
  const [globalResults, setGlobalResults] = useState<any[]>([]);
  const [globalSearching, setGlobalSearching] = useState(false);
  const globalInputRef = useRef<HTMLInputElement | null>(null);
  const [auditFrom, setAuditFrom] = useState("");
  const [auditTo, setAuditTo] = useState("");
  const [actionItemsCount, setActionItemsCount] = useState(0);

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

  // Hydrate persisted read alert IDs from localStorage
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(SUPER_READ_ALERTS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setReadAlertIds(parsed.filter((v) => typeof v === "string"));
        }
      }
    } catch {
      // ignore storage failure
    }
  }, []);

  // Close bell dropdown when clicking outside
  useEffect(() => {
    if (!alertsDropdownOpen) return;
    function onPointerDown(e: MouseEvent) {
      if (alertsBellRef.current && !alertsBellRef.current.contains(e.target as Node)) {
        setAlertsDropdownOpen(false);
      }
    }
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [alertsDropdownOpen]);

  // Ctrl+K / Cmd+K global search shortcut (§18.17)
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setGlobalSearchOpen(true);
        setAlertsDropdownOpen(false);
        setTimeout(() => globalInputRef.current?.focus(), 20);
      } else if (e.key === "Escape") {
        setGlobalSearchOpen(false);
        setHelpOpen(false);
        setMobileMoreOpen(false);
        setAlertsDropdownOpen(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    const q = globalQuery.trim();
    if (!q) {
      setGlobalResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      setGlobalSearching(true);
      try {
        const res = await fetch(`/api/super/search?q=${encodeURIComponent(q)}`);
        const json = await res.json();
        if (res.ok) setGlobalResults((json.results || []).slice(0, 8));
      } catch {
        // ignore
      } finally {
        setGlobalSearching(false);
      }
    }, 150);
    return () => clearTimeout(timer);
  }, [globalQuery]);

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

  function resetTenantFilters() {
    setSearch("");
    setStatusFilter("ALL");
    setPlanFilter("ALL");
    setCreatedThisMonthOnly(false);
    setExpiringSoonOnly(false);
    setPage(1);
  }

  function openFlagsModal(t: TenantItem) {
    setFlagsTarget(t);
    setEditFlags({
      customDomainsEnabled: t.featureFlags?.customDomainsEnabled ?? true,
      embedFormEnabled: t.featureFlags?.embedFormEnabled ?? true,
      integrationsEnabled: t.featureFlags?.integrationsEnabled ?? true,
      walkInEnabled: t.featureFlags?.walkInEnabled ?? true,
      bulkRemindersEnabled: t.featureFlags?.bulkRemindersEnabled ?? true,
      customEmailServerEnabled: t.featureFlags?.customEmailServerEnabled ?? true,
    });
  }

  function openPlanModal(t: TenantItem) {
    setPlanTarget(t);
    setEditPlan(t.plan);
    setLimitEvents(t.effectiveLimits.maxOpenEvents !== null ? String(t.effectiveLimits.maxOpenEvents) : "");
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
    setLimitUsers(t.effectiveLimits.maxUsers !== null ? String(t.effectiveLimits.maxUsers) : "");
  }

  async function handleExtendTenant7Days(t: TenantItem) {
    if (extendingTenantId === t.id) return;
    setExtendingTenantId(t.id);
    setFeedback(null);
    try {
      const baseMs = t.planExpiresAt
        ? Math.max(Date.now(), new Date(t.planExpiresAt).getTime())
        : Date.now();
      const nextIso = new Date(baseMs + 7 * 86400 * 1000).toISOString();
      const res = await fetch(`/api/super/tenants/${t.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planExpiresAt: nextIso }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error?.message || "Không thể gia hạn thêm 7 ngày");
      setFeedback({ type: "ok", message: `Đã gia hạn +7 ngày cho "${t.name}".` });
      await loadTenants();
    } catch (err: any) {
      setFeedback({ type: "err", message: err.message });
    } finally {
      setExtendingTenantId(null);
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

      if (sysSettings.email?.eventDefault) {
        const ev = sysSettings.email.eventDefault;
        const eventDefaultPayload: Record<string, any> = {
          providerType: ev.providerType || "SMTP",
          fromName: ev.fromName || "",
          fromEmail: ev.fromEmail || "",
          replyTo: ev.replyTo || "",
          smtpHost: ev.smtpHost || "",
          smtpPort: ev.smtpPort ? Number(ev.smtpPort) : null,
          smtpUser: ev.smtpUser || "",
        };
        if (smtpPassEventInput.trim()) eventDefaultPayload.smtpPass = smtpPassEventInput.trim();
        if (apiKeyEventInput.trim()) eventDefaultPayload.apiKey = apiKeyEventInput.trim();
        emailPayload.eventDefault = eventDefaultPayload;
      }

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
      setSmtpPassEventInput("");
      setApiKeyEventInput("");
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
      for (const [featureKey, enabled] of Object.entries(editFlags)) {
        const res = await fetch("/api/super/feature-flags", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            tenantId: flagsTarget.id,
            featureKey,
            enabled: Boolean(enabled),
          }),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error?.message || "Lỗi cập nhật Feature Flags");
      }
      setFlagsTarget(null);
      setFeedback({ type: "ok", message: `Đã cập nhật Feature Flags cho "${flagsTarget.name}" (đã ghi Audit Log).` });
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

  const bellAlerts: SuperSalesAlertItem[] = [
    ...buildSuperSalesBellAlerts(overview),
    ...buildSuperBellAlerts(overview),
  ];
  const baseAlertCounts = computeSuperSidebarAlertCounts(bellAlerts);
  const alertCounts = { ...baseAlertCounts, sales: buildSuperSalesBellAlerts(overview).length };
  const unreadBellCount = bellAlerts.filter((item) => !readAlertIds.includes(item.id)).length;

  function persistReadAlertIds(nextIds: string[]) {
    setReadAlertIds(nextIds);
    try {
      window.localStorage.setItem(SUPER_READ_ALERTS_STORAGE_KEY, JSON.stringify(nextIds));
    } catch {
      // ignore storage failure
    }
  }

  function handleMarkAlertRead(item: SuperSalesAlertItem) {
    persistReadAlertIds(markAlertAsRead(readAlertIds, item.id));
    setAlertsDropdownOpen(false);
    if (item.action.kind === "tab") {
      if (item.action.tab === "accounts") {
        setAccountsSubTab("users");
      }
      if (item.salesSubTab) {
        setSalesSubTab(item.salesSubTab);
      }
      setActiveTab(item.action.tab);
    }
  }

  function handleMarkAllAlertsRead() {
    persistReadAlertIds(markAllAlertsAsRead(readAlertIds, bellAlerts));
  }

  function handleViewAllAlerts() {
    setAlertsDropdownOpen(false);
    setAllAlertsModalOpen(true);
    setActiveTab("overview");
    setTimeout(() => {
      document.getElementById("super-alerts-panel")?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    }, 60);
  }

  const hasActiveTenantFilters = Boolean(
    search.trim() || statusFilter !== "ALL" || planFilter !== "ALL" || createdThisMonthOnly || expiringSoonOnly
  );
  const kpiAllActive = statusFilter === "ALL" && !createdThisMonthOnly && !expiringSoonOnly;
  const kpiActiveSelected = statusFilter === "ACTIVE" && !createdThisMonthOnly && !expiringSoonOnly;
  const kpiSuspendedSelected = statusFilter === "SUSPENDED" && !createdThisMonthOnly && !expiringSoonOnly;
  const kpiExpiringSelected = expiringSoonOnly;
  const kpiNewMonthSelected = createdThisMonthOnly && !expiringSoonOnly && statusFilter === "ALL";

  function renderTenantStatusBadge(t: TenantItem) {
    const isActive = t.status === "ACTIVE";
    return (
      <span
        className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap ${
          isActive
            ? "bg-emerald-50 text-emerald-800 border border-emerald-200/70"
            : "bg-rose-50 text-rose-800 border border-rose-200/70"
        }`}
      >
        <span
          aria-hidden
          className={`w-1.5 h-1.5 rounded-full ${isActive ? "bg-emerald-500" : "bg-rose-500"}`}
        />
        {isActive ? "Hoạt động" : "Tạm khoá"}
      </span>
    );
  }

  function renderTenantActions(t: TenantItem) {
    const isBusyExtending = extendingTenantId === t.id;
    return (
      <div className="inline-flex items-center justify-end gap-1.5">
        <Link
          href={`/super/tenants/${t.id}`}
          title="Chi tiết"
          aria-label="Chi tiết"
          className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg bg-slate-100 text-[#0A2969] font-semibold text-[11px] hover:bg-blue-50 transition-colors"
        >
          <svg className="w-3.5 h-3.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 12s3.75-7.5 9.75-7.5S21.75 12 21.75 12s-3.75 7.5-9.75 7.5S2.25 12 2.25 12z" />
            <circle cx="12" cy="12" r="3" />
          </svg>
          <span>Chi tiết</span>
        </Link>
        {t.stats.usersPendingInvite > 0 && (
          <button
            type="button"
            onClick={() => handleResendTenantInvite(t.id)}
            title="Gửi lại mời"
            aria-label="Gửi lại mời"
            className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-amber-50 text-amber-800 border border-amber-200/80 hover:bg-amber-100 cursor-pointer transition-colors"
          >
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M21.75 6.75v10.5a2.25 2.25 0 01-2.25 2.25h-15a2.25 2.25 0 01-2.25-2.25V6.75m19.5 0A2.25 2.25 0 0019.5 4.5h-15a2.25 2.25 0 00-2.25 2.25m19.5 0l-9.75 6.75L2.25 6.75" />
            </svg>
          </button>
        )}
        <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white divide-x divide-slate-200 overflow-hidden">
          <button
            type="button"
            onClick={() => openFlagsModal(t)}
            title="Flags"
            aria-label="Flags"
            className="inline-flex items-center justify-center w-7 h-7 text-slate-500 hover:text-slate-900 hover:bg-slate-50 cursor-pointer transition-colors"
          >
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M3 3v18M3 5.25h13.5l-2.25 4.5 2.25 4.5H3" />
            </svg>
          </button>
          <button
            type="button"
            onClick={() => openPlanModal(t)}
            title="Đổi gói"
            aria-label="Đổi gói"
            className="inline-flex items-center justify-center w-7 h-7 text-slate-500 hover:text-[#0A2969] hover:bg-slate-50 cursor-pointer transition-colors"
          >
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M9.568 3H5.25A2.25 2.25 0 003 5.25v4.318c0 .597.237 1.17.659 1.591l9.581 9.581c.699.699 1.78.872 2.607.33a18.095 18.095 0 005.223-5.223c.542-.827.369-1.908-.33-2.607L11.16 3.66A2.25 2.25 0 009.568 3z" />
              <circle cx="6.75" cy="6.75" r="1" fill="currentColor" />
            </svg>
          </button>
          <button
            type="button"
            disabled={isBusyExtending}
            onClick={() => void handleExtendTenant7Days(t)}
            title="Gia hạn thêm 7 ngày"
            aria-label="Gia hạn thêm 7 ngày"
            className="inline-flex items-center justify-center w-7 h-7 text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 disabled:opacity-40 cursor-pointer transition-colors"
          >
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 012.25-2.25h13.5A2.25 2.25 0 0121 7.5v11.25m-18 0A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75m-18 0v-7.5A2.25 2.25 0 015.25 9h13.5A2.25 2.25 0 0121 11.25v7.5" />
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 12.75v4.5m2.25-2.25h-4.5" />
            </svg>
          </button>
          {t.status === "ACTIVE" ? (
            <button
              type="button"
              onClick={() => {
                setSuspendTarget(t);
                setSuspendReason("");
              }}
              title="Khoá"
              aria-label="Khoá"
              className="inline-flex items-center justify-center w-7 h-7 text-slate-500 hover:text-rose-700 hover:bg-rose-50 cursor-pointer transition-colors"
            >
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z" />
              </svg>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => confirmSuspendOrActivate(t.id, "ACTIVE")}
              title="Mở lại"
              aria-label="Mở lại"
              className="inline-flex items-center justify-center w-7 h-7 text-emerald-700 bg-emerald-50/70 hover:bg-emerald-100 cursor-pointer transition-colors"
            >
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 10.5V6.75a4.5 4.5 0 119 0v3.75M3.75 21.75h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H3.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z" />
              </svg>
            </button>
          )}
        </div>
      </div>
    );
  }

  function getBreadcrumbTrail(): { group: string; current: string } {
    switch (activeTab) {
      case "overview":
        return { group: "Tổng quan", current: "Bảng điều khiển nền tảng" };
      case "tenants":
        return { group: "Khách thuê", current: "Danh sách tổ chức" };
      case "plans":
        return { group: "Khách thuê", current: "Gói dịch vụ (4 gói)" };
      case "events":
        return {
          group: "Sự kiện",
          current: eventsInitStatus === "DELETED" ? "Đã xoá (30 ngày)" : "Tất cả sự kiện",
        };
      case "accounts":
        return {
          group: "Khách thuê",
          current: accountsSubTab === "admins" ? "Tài khoản Super Admin" : "Người dùng theo tổ chức",
        };
      case "sales":
        return { group: "Bán hàng", current: "11. Bán hàng & Thu tiền" };
      case "settings":
        return { group: "Hệ thống", current: "Cấu hình nền tảng (6 nhóm)" };
      case "ops":
        return { group: "Hệ thống", current: "Giám sát vận hành" };
      case "compliance":
        return { group: "Hệ thống", current: "Bảo mật & Kiểm toán" };
      case "support":
        return { group: "Hệ thống", current: "Thông báo & Hỗ trợ" };
      case "break-glass":
        return { group: "Hệ thống", current: "Break-glass" };
      default:
        return { group: "Tổng quan", current: "Bảng điều khiển" };
    }
  }
  const breadcrumb = getBreadcrumbTrail();

  const activeGroup: "overview" | "tenants" | "events" | "sales" | "system" =
    activeTab === "overview"
      ? "overview"
      : activeTab === "tenants" || activeTab === "plans" || activeTab === "accounts"
        ? "tenants"
        : activeTab === "events"
          ? "events"
          : activeTab === "sales"
            ? "sales"
            : "system";

  return (
    <div className="min-h-[82vh] pb-20 md:pb-6">
      <div className="flex items-start gap-6">
        {/* Desktop Collapsible Sidebar: 5 Top-Level Menu Items (§10.9 + §18.17) */}
        <aside
          aria-label="Menu Super Admin"
          className={`hidden md:flex flex-col shrink-0 bg-white border border-slate-200 rounded-2xl p-2.5 sticky top-4 transition-all ${
            sidebarCollapsed ? "w-[64px]" : "w-[220px]"
          }`}
        >
          <div className="flex items-center justify-between px-1.5 py-1.5 mb-2 border-b border-slate-100">
            {!sidebarCollapsed && (
              <span className="text-[11px] font-extrabold uppercase tracking-wide text-slate-500">
                Điều hướng
              </span>
            )}
            <button
              type="button"
              onClick={() => setSidebarCollapsed((c) => !c)}
              title={sidebarCollapsed ? "Mở rộng menu" : "Thu gọn menu"}
              className="w-8 h-8 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 flex items-center justify-center text-xs font-bold cursor-pointer mx-auto md:mx-0"
            >
              {sidebarCollapsed ? "»" : "«"}
            </button>
          </div>

          <nav className="space-y-1 text-xs">
            {/* 1. Tổng quan */}
            <button
              type="button"
              onClick={() => setActiveTab("overview")}
              className={`w-full flex items-center justify-between gap-2 px-2.5 py-2.5 rounded-xl font-bold cursor-pointer transition-colors ${
                activeGroup === "overview"
                  ? "text-white"
                  : "text-slate-700 hover:bg-slate-100"
              }`}
              style={activeGroup === "overview" ? { backgroundColor: "#0A2969" } : undefined}
              title="Tổng quan"
            >
              <span className="flex items-center gap-2 truncate">
                <span aria-hidden>📊</span>
                {!sidebarCollapsed && <span>Tổng quan</span>}
              </span>
              {!sidebarCollapsed && actionItemsCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-bold">
                  {actionItemsCount}
                </span>
              )}
            </button>

            {/* 2. Khách thuê */}
            <div className="space-y-1">
              <button
                type="button"
                onClick={() => setActiveTab("tenants")}
                className={`w-full flex items-center justify-between gap-2 px-2.5 py-2.5 rounded-xl font-bold cursor-pointer transition-colors ${
                  activeGroup === "tenants"
                    ? "text-white"
                    : "text-slate-700 hover:bg-slate-100"
                }`}
                style={activeGroup === "tenants" ? { backgroundColor: "#0A2969" } : undefined}
                title="Khách thuê"
              >
                <span className="flex items-center gap-2 truncate">
                  <span aria-hidden>🏢</span>
                  {!sidebarCollapsed && <span>Khách thuê</span>}
                </span>
                {!sidebarCollapsed && alertCounts.tenants + alertCounts.accounts > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-bold">
                    {alertCounts.tenants + alertCounts.accounts}
                  </span>
                )}
              </button>
              {!sidebarCollapsed && activeGroup === "tenants" && (
                <div className="pl-6 space-y-0.5">
                  <button
                    type="button"
                    onClick={() => setActiveTab("tenants")}
                    className={`w-full text-left px-2.5 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer ${
                      activeTab === "tenants" ? "bg-blue-50 text-blue-900" : "text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    Danh sách tổ chức ({total})
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab("plans")}
                    className={`w-full text-left px-2.5 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer ${
                      activeTab === "plans" ? "bg-blue-50 text-blue-900" : "text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    Gói dịch vụ (4 gói)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab("accounts");
                      setAccountsSubTab("users");
                    }}
                    className={`w-full text-left px-2.5 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer ${
                      activeTab === "accounts" && accountsSubTab === "users"
                        ? "bg-blue-50 text-blue-900"
                        : "text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    Người dùng theo tổ chức
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab("accounts");
                      setAccountsSubTab("admins");
                    }}
                    className={`w-full text-left px-2.5 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer ${
                      activeTab === "accounts" && accountsSubTab === "admins"
                        ? "bg-blue-50 text-blue-900"
                        : "text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    Tài khoản Super Admin
                  </button>
                </div>
              )}
            </div>

            {/* 3. Sự kiện */}
            <div className="space-y-1">
              <button
                type="button"
                onClick={() => {
                  setEventsInitStatus("ALL");
                  setActiveTab("events");
                }}
                className={`w-full flex items-center justify-between gap-2 px-2.5 py-2.5 rounded-xl font-bold cursor-pointer transition-colors ${
                  activeGroup === "events"
                    ? "text-white"
                    : "text-slate-700 hover:bg-slate-100"
                }`}
                style={activeGroup === "events" ? { backgroundColor: "#0A2969" } : undefined}
                title="Sự kiện"
              >
                <span className="flex items-center gap-2 truncate">
                  <span aria-hidden>🎟️</span>
                  {!sidebarCollapsed && <span>Sự kiện</span>}
                </span>
              </button>
              {!sidebarCollapsed && activeGroup === "events" && (
                <div className="pl-6 space-y-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setEventsInitStatus("ALL");
                      setActiveTab("events");
                    }}
                    className={`w-full text-left px-2.5 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer ${
                      eventsInitStatus !== "DELETED" ? "bg-blue-50 text-blue-900" : "text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    Tất cả sự kiện
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEventsInitStatus("DELETED");
                      setActiveTab("events");
                    }}
                    className={`w-full text-left px-2.5 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer ${
                      eventsInitStatus === "DELETED" ? "bg-rose-50 text-rose-800" : "text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    Đã xoá (30 ngày)
                  </button>
                </div>
              )}
            </div>

            {/* 4. Bán hàng (Nhóm 11 — Phase 2 Batch 2 §7) */}
            <div className="space-y-1">
              <button
                type="button"
                onClick={() => setActiveTab("sales")}
                className={`w-full flex items-center justify-between gap-2 px-2.5 py-2.5 rounded-xl font-bold cursor-pointer transition-colors ${
                  activeGroup === "sales"
                    ? "text-white"
                    : "text-slate-700 hover:bg-slate-100"
                }`}
                style={activeGroup === "sales" ? { backgroundColor: "#0A2969" } : undefined}
                title="Bán hàng"
              >
                <span className="flex items-center gap-2 truncate">
                  <span aria-hidden>💳</span>
                  {!sidebarCollapsed && <span>Bán hàng</span>}
                </span>
                {!sidebarCollapsed && alertCounts.sales > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-bold">
                    {alertCounts.sales}
                  </span>
                )}
              </button>
              {!sidebarCollapsed && activeGroup === "sales" && (
                <div className="pl-6 space-y-0.5">
                  {(
                    [
                      { key: "orders", label: "Đơn hàng & Doanh thu" },
                      { key: "unmatched", label: "Chờ đối soát" },
                      { key: "refunds", label: "Hoàn tiền 4 bước" },
                      { key: "promos", label: "Khuyến mãi" },
                      { key: "trials", label: "Dùng thử & Quyền" },
                      { key: "settings", label: "Giá & Chính sách" },
                    ] as const
                  ).map((sub) => (
                    <button
                      key={sub.key}
                      type="button"
                      onClick={() => {
                        setActiveTab("sales");
                        setSalesSubTab(sub.key);
                      }}
                      className={`w-full text-left px-2.5 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer ${
                        salesSubTab === sub.key ? "bg-blue-50 text-blue-900" : "text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      {sub.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* 5. Hệ thống */}
            <div className="space-y-1">
              <button
                type="button"
                onClick={() => setActiveTab("settings")}
                className={`w-full flex items-center justify-between gap-2 px-2.5 py-2.5 rounded-xl font-bold cursor-pointer transition-colors ${
                  activeGroup === "system"
                    ? "text-white"
                    : "text-slate-700 hover:bg-slate-100"
                }`}
                style={
                  activeGroup === "system"
                    ? { backgroundColor: activeTab === "break-glass" ? "#b91c1c" : "#0A2969" }
                    : undefined
                }
                title="Hệ thống"
              >
                <span className="flex items-center gap-2 truncate">
                  <span aria-hidden>⚙️</span>
                  {!sidebarCollapsed && <span>Hệ thống</span>}
                </span>
                {!sidebarCollapsed && alertCounts.system > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-bold">
                    {alertCounts.system}
                  </span>
                )}
              </button>
              {!sidebarCollapsed && activeGroup === "system" && (
                <div className="pl-6 space-y-0.5">
                  {(
                    [
                      { key: "settings", label: "Cấu hình nền tảng" },
                      { key: "ops", label: "Giám sát vận hành" },
                      { key: "compliance", label: "Bảo mật & Kiểm toán" },
                      { key: "support", label: "Thông báo & Hỗ trợ" },
                      { key: "break-glass", label: "Break-glass" },
                    ] as const
                  ).map((sub) => (
                    <button
                      key={sub.key}
                      type="button"
                      onClick={() => setActiveTab(sub.key)}
                      className={`w-full text-left px-2.5 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer ${
                        activeTab === sub.key
                          ? sub.key === "break-glass"
                            ? "bg-rose-50 text-rose-800"
                            : "bg-blue-50 text-blue-900"
                          : "text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      {sub.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </nav>
        </aside>

        {/* Main Workspace */}
        <main className="flex-1 min-w-0 space-y-3">
          {/* Top Sticky Utility Header (§18.17: Ctrl+K Global Search, ?, Alerts Bell) */}
          <header className="bg-white rounded-2xl border border-slate-200 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
            <div className="min-w-0">
              <nav
                aria-label="Breadcrumb"
                className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-slate-500"
              >
                <button
                  type="button"
                  onClick={() => setActiveTab("overview")}
                  className="hover:text-blue-900 hover:underline cursor-pointer"
                >
                  Super Admin Console
                </button>
                <span aria-hidden="true">/</span>
                <span>{breadcrumb.group}</span>
                <span aria-hidden="true">/</span>
                <span className="font-bold text-slate-800">{breadcrumb.current}</span>
              </nav>
              <div className="flex items-center gap-2">
                <h1
                  className="text-base sm:text-lg font-bold text-slate-900 tracking-tight truncate"
                  title={
                    activeTab === "tenants"
                      ? "Danh sách tổ chức, trạng thái gói, mức sử dụng hạn mức và thao tác tạo/khoá/đổi gói"
                      : undefined
                  }
                >
                  {activeTab === "tenants" ? "Khách thuê — Danh sách tổ chức" : breadcrumb.current}
                </h1>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setGlobalSearchOpen(true);
                  setTimeout(() => globalInputRef.current?.focus(), 20);
                }}
                className="h-9 px-3 rounded-xl border border-slate-300 bg-slate-50 text-xs text-slate-600 hover:bg-slate-100 inline-flex items-center gap-2 cursor-pointer"
              >
                <span>Tìm toàn hệ thống…</span>
                <kbd className="px-1.5 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-bold text-slate-700">
                  Ctrl+K
                </kbd>
              </button>
              <ProactiveAlertsBell />

              <button
                type="button"
                onClick={() => setHelpOpen(true)}
                title="Hướng dẫn nhanh"
                className="w-9 h-9 rounded-xl border border-slate-200 bg-white text-xs font-black text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                ?
              </button>

              <div ref={alertsBellRef} className="relative">
                <button
                  type="button"
                  onClick={() => setAlertsDropdownOpen((prev) => !prev)}
                  aria-expanded={alertsDropdownOpen}
                  aria-haspopup="menu"
                  aria-label="Cảnh báo vận hành"
                  title="Cảnh báo vận hành"
                  className="relative h-9 px-3 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <span aria-hidden>🔔</span>
                  {unreadBellCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-bold tabular-nums">
                      {unreadBellCount}
                    </span>
                  )}
                </button>

                {alertsDropdownOpen && (
                  <div
                    role="menu"
                    aria-label="Danh sách cảnh báo cần xử lý"
                    className="absolute right-0 mt-2 w-80 sm:w-96 max-w-[calc(100vw-2rem)] bg-white border border-slate-200 rounded-2xl shadow-xl z-50 overflow-hidden"
                  >
                    <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2 bg-slate-50/70">
                      <span className="text-xs font-bold text-slate-900">
                        Cảnh báo cần xử lý
                      </span>
                      <span className="text-[11px] font-semibold text-slate-500">
                        {unreadBellCount > 0
                          ? `${unreadBellCount} chưa đọc`
                          : bellAlerts.length > 0
                          ? "Đã đọc hết"
                          : ""}
                      </span>
                    </div>

                    {bellAlerts.length === 0 ? (
                      <div className="px-4 py-8 text-center text-xs text-slate-500">
                        Không có cảnh báo nào
                      </div>
                    ) : (
                      <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                        {bellAlerts.map((item) => {
                          const isRead = readAlertIds.includes(item.id);
                          const isError = item.severity === "error";
                          const rowContent = (
                            <div
                              className={`flex items-start gap-2.5 px-4 py-3 text-left transition-colors ${
                                isRead
                                  ? "bg-white hover:bg-slate-50 opacity-75"
                                  : isError
                                  ? "bg-rose-50/50 hover:bg-rose-50"
                                  : "bg-amber-50/50 hover:bg-amber-50"
                              }`}
                            >
                              <span
                                aria-hidden
                                className={`mt-1 w-2.5 h-2.5 rounded-full shrink-0 ${
                                  isError ? "bg-rose-600" : "bg-amber-500"
                                }`}
                              />
                              <div className="flex-1 min-w-0">
                                <div className="flex items-start justify-between gap-2">
                                  <span
                                    className={`text-xs leading-snug ${
                                      isRead
                                        ? "font-medium text-slate-600"
                                        : isError
                                        ? "font-bold text-rose-950"
                                        : "font-bold text-amber-950"
                                    }`}
                                  >
                                    {item.title}
                                  </span>
                                  {!isRead && (
                                    <span
                                      aria-label="Chưa đọc"
                                      className="mt-1 w-2 h-2 rounded-full bg-blue-600 shrink-0"
                                    />
                                  )}
                                </div>
                                <div className="text-[11px] text-slate-500 mt-0.5">
                                  {item.timeLabel}
                                </div>
                              </div>
                            </div>
                          );

                          if (item.action.kind === "link") {
                            return (
                              <Link
                                key={item.id}
                                role="menuitem"
                                href={item.action.href}
                                onClick={() => handleMarkAlertRead(item)}
                                className="block"
                              >
                                {rowContent}
                              </Link>
                            );
                          }

                          return (
                            <button
                              key={item.id}
                              type="button"
                              role="menuitem"
                              onClick={() => handleMarkAlertRead(item)}
                              className="w-full cursor-pointer"
                            >
                              {rowContent}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    <div className="px-4 py-2.5 border-t border-slate-100 bg-slate-50/80 flex items-center justify-between gap-2 text-[11px]">
                      <button
                        type="button"
                        disabled={unreadBellCount === 0}
                        onClick={handleMarkAllAlertsRead}
                        className="font-bold text-blue-900 hover:underline cursor-pointer disabled:opacity-45 disabled:no-underline disabled:cursor-not-allowed"
                      >
                        Đánh dấu đã đọc tất cả
                      </button>
                      <button
                        type="button"
                        onClick={handleViewAllAlerts}
                        className="font-bold text-slate-700 hover:text-slate-900 hover:underline cursor-pointer"
                      >
                        Xem tất cả cảnh báo
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {activeTab !== "tenants" && (
                <button
                  type="button"
                  onClick={() => setCreateOpen(true)}
                  className="h-9 px-3.5 rounded-xl text-xs font-bold text-white shadow-sm hover:opacity-95 cursor-pointer"
                  style={{ backgroundColor: "#0A2969" }}
                >
                  + Tạo khách thuê
                </button>
              )}
            </div>
          </header>

          {feedback && (
            <div
              role={feedback.type === "ok" ? "status" : "alert"}
              className={`px-3.5 py-2.5 rounded-xl border text-xs font-medium flex items-center justify-between gap-3 ${
                feedback.type === "ok"
                  ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                  : "bg-rose-50 border-rose-200 text-rose-800"
              }`}
            >
              <span>{feedback.message}</span>
              <button
                type="button"
                onClick={() => setFeedback(null)}
                aria-label="Đóng thông báo"
                className="text-current/60 hover:text-current font-bold cursor-pointer shrink-0"
              >
                ✕
              </button>
            </div>
          )}

          {/* TAB 1: PLATFORM OVERVIEW (Group 1 — §10.8) */}
          {activeTab === "overview" && (
            <OverviewSection
              overview={overview}
              loading={overviewLoading}
              onRefresh={loadOverview}
              onNavigateTab={setActiveTab}
              onOpenCreateTenant={() => setCreateOpen(true)}
              onActionItemsCount={setActionItemsCount}
            />
          )}

          {/* TAB 2: TENANTS LIST (API #21) */}
          {activeTab === "tenants" && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-lg font-bold text-slate-900">2. Quản lý khách thuê</h2>
              </div>
              {/* Segmented 7-KPI Ribbon — single hairline container, active indicator */}
              <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 divide-y sm:divide-y-0 sm:divide-x divide-slate-100">
                <button
                  type="button"
                  aria-pressed={kpiAllActive}
                  onClick={() => {
                    setStatusFilter("ALL");
                    setCreatedThisMonthOnly(false);
                    setExpiringSoonOnly(false);
                    setPage(1);
                  }}
                  className={`relative text-left px-3 py-2.5 transition-colors cursor-pointer ${
                    kpiAllActive ? "bg-slate-50/90" : "hover:bg-slate-50/60"
                  }`}
                >
                  <span className="block text-[11px] font-medium text-slate-500 truncate">Tổng tổ chức</span>
                  <div className="text-lg font-extrabold text-slate-900 tabular-nums leading-tight mt-0.5">
                    {summary.totalTenants}
                  </div>
                  {kpiAllActive && <span aria-hidden className="absolute inset-x-0 bottom-0 h-0.5 bg-[#0A2969]" />}
                </button>
                <button
                  type="button"
                  aria-pressed={kpiActiveSelected}
                  onClick={() => {
                    const next = kpiActiveSelected ? "ALL" : "ACTIVE";
                    setStatusFilter(next);
                    setCreatedThisMonthOnly(false);
                    setExpiringSoonOnly(false);
                    setPage(1);
                  }}
                  className={`relative text-left px-3 py-2.5 transition-colors cursor-pointer ${
                    kpiActiveSelected ? "bg-emerald-50/60" : "hover:bg-slate-50/60"
                  }`}
                >
                  <span className="block text-[11px] font-medium text-slate-500 truncate">Đang hoạt động</span>
                  <div className="text-lg font-extrabold text-emerald-700 tabular-nums leading-tight mt-0.5">
                    {summary.activeTenants}
                  </div>
                  {kpiActiveSelected && <span aria-hidden className="absolute inset-x-0 bottom-0 h-0.5 bg-emerald-600" />}
                </button>
                <button
                  type="button"
                  aria-pressed={kpiSuspendedSelected}
                  onClick={() => {
                    const next = kpiSuspendedSelected ? "ALL" : "SUSPENDED";
                    setStatusFilter(next);
                    setCreatedThisMonthOnly(false);
                    setExpiringSoonOnly(false);
                    setPage(1);
                  }}
                  className={`relative text-left px-3 py-2.5 transition-colors cursor-pointer ${
                    kpiSuspendedSelected ? "bg-rose-50/60" : "hover:bg-slate-50/60"
                  }`}
                >
                  <span className="block text-[11px] font-medium text-slate-500 truncate">Đang tạm khoá</span>
                  <div className="text-lg font-extrabold text-rose-600 tabular-nums leading-tight mt-0.5">
                    {summary.suspendedTenants}
                  </div>
                  {kpiSuspendedSelected && <span aria-hidden className="absolute inset-x-0 bottom-0 h-0.5 bg-rose-600" />}
                </button>
                <button
                  type="button"
                  aria-pressed={kpiExpiringSelected}
                  onClick={() => {
                    setStatusFilter("ALL");
                    setCreatedThisMonthOnly(false);
                    setExpiringSoonOnly(!kpiExpiringSelected);
                    setPage(1);
                  }}
                  className={`relative text-left px-3 py-2.5 transition-colors cursor-pointer ${
                    kpiExpiringSelected ? "bg-amber-50/70" : "hover:bg-slate-50/60"
                  }`}
                  title="Tổ chức có gói hết hạn ≤30 ngày hoặc đã quá hạn"
                >
                  <span className="block text-[11px] font-medium text-amber-800 truncate">Sắp hết hạn</span>
                  <div className="text-lg font-extrabold text-amber-700 tabular-nums leading-tight mt-0.5">
                    {summary.expiringTenants}
                  </div>
                  {kpiExpiringSelected && <span aria-hidden className="absolute inset-x-0 bottom-0 h-0.5 bg-amber-500" />}
                </button>
                <button
                  type="button"
                  aria-pressed={kpiNewMonthSelected}
                  onClick={() => {
                    setStatusFilter("ALL");
                    setCreatedThisMonthOnly(!kpiNewMonthSelected);
                    setExpiringSoonOnly(false);
                    setPage(1);
                  }}
                  className={`relative text-left px-3 py-2.5 transition-colors cursor-pointer ${
                    kpiNewMonthSelected ? "bg-blue-50/60" : "hover:bg-slate-50/60"
                  }`}
                >
                  <span className="block text-[11px] font-medium text-slate-500 truncate">Mới tháng này</span>
                  <div className="text-lg font-extrabold text-[#0A2969] tabular-nums leading-tight mt-0.5">
                    {summary.newTenantsThisMonth}
                  </div>
                  {kpiNewMonthSelected && <span aria-hidden className="absolute inset-x-0 bottom-0 h-0.5 bg-[#0A2969]" />}
                </button>
                <button
                  type="button"
                  onClick={() => openAlertUsersDrilldown("pending")}
                  className="group text-left px-3 py-2.5 hover:bg-amber-50/40 transition-colors cursor-pointer"
                  title="Xem tài khoản chưa đặt mật khẩu"
                >
                  <span className="flex items-center justify-between gap-1 text-[11px] font-medium text-slate-500">
                    <span className="truncate">Chưa đặt MK</span>
                    <span className="text-[10px] text-slate-400 group-hover:text-amber-700">↗</span>
                  </span>
                  <div className="text-lg font-extrabold text-amber-600 tabular-nums leading-tight mt-0.5">
                    {summary.pendingInviteUsersCount}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => openAlertUsersDrilldown("locked")}
                  className="group col-span-2 sm:col-span-1 text-left px-3 py-2.5 hover:bg-orange-50/40 transition-colors cursor-pointer"
                  title="Xem tài khoản đang khoá tạm do nhập sai mật khẩu"
                >
                  <span className="flex items-center justify-between gap-1 text-[11px] font-medium text-slate-500">
                    <span className="truncate">Khoá tạm (sai MK)</span>
                    <span className="text-[10px] text-slate-400 group-hover:text-orange-700">↗</span>
                  </span>
                  <div className="text-lg font-extrabold text-orange-600 tabular-nums leading-tight mt-0.5">
                    {summary.tempLockedUsersCount}
                  </div>
                </button>
              </div>

              {/* Unified Directory Container: Toolbar + Active Filter Bar + Table/Cards + Footer */}
              <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
                {/* Filter & Action Toolbar */}
                <div className="px-3.5 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
                    <div className="relative flex-1 min-w-[210px] sm:max-w-xs">
                      <svg
                        className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth={2}
                        aria-hidden="true"
                      >
                        <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35m0 0A7.5 7.5 0 105.64 5.64a7.5 7.5 0 0010.61 10.61z" />
                      </svg>
                      <input
                        type="search"
                        value={search}
                        onChange={(e) => {
                          setSearch(e.target.value);
                          setPage(1);
                        }}
                        placeholder="Tìm tên, slug, SĐT, email…"
                        className="w-full h-9 pl-9 pr-8 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-[#0A2969] outline-none text-xs transition-colors"
                      />
                      {search && (
                        <button
                          type="button"
                          onClick={() => {
                            setSearch("");
                            setPage(1);
                          }}
                          aria-label="Xoá từ khoá tìm kiếm"
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 text-xs font-bold cursor-pointer"
                        >
                          ✕
                        </button>
                      )}
                    </div>

                    <select
                      aria-label="Lọc theo gói dịch vụ"
                      value={planFilter}
                      onChange={(e) => {
                        setPlanFilter(e.target.value as any);
                        setPage(1);
                      }}
                      className="h-9 px-2.5 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-white text-xs text-slate-700 focus:border-[#0A2969] outline-none"
                    >
                      <option value="ALL">Tất cả gói</option>
                      <option value="INTERNAL">INTERNAL</option>
                      <option value="STANDARD">STANDARD</option>
                      <option value="PREMIUM">PREMIUM</option>
                      <option value="CUSTOM">CUSTOM</option>
                    </select>

                    <select
                      aria-label="Lọc theo trạng thái"
                      value={statusFilter}
                      onChange={(e) => {
                        setStatusFilter(e.target.value as any);
                        setPage(1);
                      }}
                      className="h-9 px-2.5 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-white text-xs text-slate-700 focus:border-[#0A2969] outline-none"
                    >
                      <option value="ALL">Mọi trạng thái</option>
                      <option value="ACTIVE">Đang hoạt động</option>
                      <option value="SUSPENDED">Đang tạm khoá</option>
                    </select>

                    <select
                      aria-label="Sắp xếp danh sách"
                      value={sortBy}
                      onChange={(e) => setSortBy(e.target.value as any)}
                      className="h-9 px-2.5 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-white text-xs text-slate-700 focus:border-[#0A2969] outline-none"
                    >
                      <option value="createdAt">Mới tạo nhất</option>
                      <option value="monthlyRegistrations">ĐK tháng nhiều nhất</option>
                    </select>

                    <label
                      className={`h-9 px-3 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                        expiringSoonOnly
                          ? "border-amber-300 bg-amber-50 text-amber-900"
                          : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={expiringSoonOnly}
                        onChange={(e) => {
                          setExpiringSoonOnly(e.target.checked);
                          setPage(1);
                        }}
                        className="accent-amber-600"
                      />
                      <span>Sắp hết hạn (≤30d)</span>
                    </label>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <a
                      href="/api/super/tenants/export.xlsx"
                      className="h-9 px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 hover:bg-slate-50 shrink-0 whitespace-nowrap transition-colors"
                    >
                      <svg className="w-3.5 h-3.5 text-slate-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5M16.5 12L12 16.5m0 0L7.5 12m4.5 4.5V3" />
                      </svg>
                      <span>Xuất Excel</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => setCreateOpen(true)}
                      className="h-9 px-3.5 rounded-xl text-xs font-bold text-white shadow-xs hover:opacity-95 cursor-pointer shrink-0 whitespace-nowrap"
                      style={{ backgroundColor: "#0A2969" }}
                    >
                      + Tạo khách thuê
                    </button>
                  </div>
                </div>

                {/* Active Filter Indicator Bar (only shown when filtering) */}
                {hasActiveTenantFilters && (
                  <div className="px-3.5 py-2 bg-slate-50/80 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <div className="flex flex-wrap items-center gap-1.5 text-slate-600">
                      <span className="font-medium text-slate-500">Đang lọc:</span>
                      {search.trim() && (
                        <button
                          type="button"
                          onClick={() => {
                            setSearch("");
                            setPage(1);
                          }}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-slate-200 font-medium hover:border-slate-300 cursor-pointer"
                        >
                          <span>Từ khoá: &ldquo;{search.trim()}&rdquo;</span>
                          <span aria-hidden className="text-slate-400">×</span>
                        </button>
                      )}
                      {planFilter !== "ALL" && (
                        <button
                          type="button"
                          onClick={() => {
                            setPlanFilter("ALL");
                            setPage(1);
                          }}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-slate-200 font-medium hover:border-slate-300 cursor-pointer"
                        >
                          <span>Gói: {planFilter}</span>
                          <span aria-hidden className="text-slate-400">×</span>
                        </button>
                      )}
                      {statusFilter !== "ALL" && (
                        <button
                          type="button"
                          onClick={() => {
                            setStatusFilter("ALL");
                            setPage(1);
                          }}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-slate-200 font-medium hover:border-slate-300 cursor-pointer"
                        >
                          <span>{statusFilter === "ACTIVE" ? "Đang hoạt động" : "Đang tạm khoá"}</span>
                          <span aria-hidden className="text-slate-400">×</span>
                        </button>
                      )}
                      {createdThisMonthOnly && (
                        <button
                          type="button"
                          onClick={() => {
                            setCreatedThisMonthOnly(false);
                            setPage(1);
                          }}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-slate-200 font-medium hover:border-slate-300 cursor-pointer"
                        >
                          <span>Mới tháng này</span>
                          <span aria-hidden className="text-slate-400">×</span>
                        </button>
                      )}
                      {expiringSoonOnly && (
                        <button
                          type="button"
                          onClick={() => {
                            setExpiringSoonOnly(false);
                            setPage(1);
                          }}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-900 font-medium cursor-pointer"
                        >
                          <span>Sắp hết hạn</span>
                          <span aria-hidden className="text-amber-600">×</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={resetTenantFilters}
                        className="ml-1 font-semibold text-[#0A2969] hover:underline cursor-pointer"
                      >
                        Xoá bộ lọc
                      </button>
                    </div>
                    <span className="text-slate-500 tabular-nums font-medium">
                      {total} / {summary.totalTenants} tổ chức
                    </span>
                  </div>
                )}

                {/* Directory Body */}
                {loading ? (
                  <div className="p-12 text-center text-xs text-slate-500">Đang tải danh sách…</div>
                ) : tenants.length === 0 ? (
                  <div className="p-12 text-center space-y-2.5 text-xs">
                    <div className="text-slate-600 font-medium">Không có tổ chức nào phù hợp.</div>
                    {hasActiveTenantFilters ? (
                      <button
                        type="button"
                        onClick={resetTenantFilters}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white font-semibold text-[#0A2969] hover:bg-slate-50 cursor-pointer"
                      >
                        Xoá bộ lọc hiện tại
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setCreateOpen(true)}
                        className="px-3.5 py-1.5 rounded-lg text-white font-bold cursor-pointer"
                        style={{ backgroundColor: "#0A2969" }}
                      >
                        + Tạo khách thuê đầu tiên
                      </button>
                    )}
                  </div>
                ) : (
                  <>
                    {/* Desktop 7-Column Table */}
                    <div className="hidden lg:block overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-slate-50/70 border-b border-slate-200 text-slate-500 uppercase text-[11px] font-semibold tracking-wide">
                            <th className="py-2.5 px-3.5 whitespace-nowrap" title="Tổ chức / Người tạo">
                              TỔ CHỨC
                            </th>
                            <th className="py-2.5 px-3 whitespace-nowrap" title="Người liên hệ">
                              LIÊN HỆ
                            </th>
                            <th className="py-2.5 px-3 whitespace-nowrap" title="Gói / Hạn gói">
                              GÓI
                            </th>
                            <th className="py-2.5 px-3 whitespace-nowrap" title="Mức sử dụng hạn mức">
                              MỨC DÙNG
                            </th>
                            <th className="py-2.5 px-3 whitespace-nowrap" title="Đăng ký tháng này / Tổng">
                              ĐK THÁNG
                            </th>
                            <th className="py-2.5 px-3 whitespace-nowrap" title="Trạng thái">
                              TRẠNG THÁI
                            </th>
                            <th className="py-2.5 px-3.5 text-right whitespace-nowrap" title="Thao tác">
                              THAO TÁC
                            </th>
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
                            const isExpiringOrExpired = t.expiryAlert.level !== "NONE";
                            const hasAnyContact = Boolean(t.contactName || t.contactPhone || t.contactEmail);
                            const isSelfServeSource = Boolean(
                              t.registrationSource && t.registrationSource !== "MANUAL"
                            );

                            return (
                              <tr
                                key={t.id}
                                className={`transition-colors hover:bg-slate-50/80 ${
                                  isExpiringOrExpired ? "border-l-4 border-l-amber-400 bg-amber-50/35" : ""
                                }`}
                              >
                                <td className="py-3 px-3.5 align-top">
                                  <Link
                                    href={`/super/tenants/${t.id}`}
                                    title={t.name}
                                    className="font-semibold text-[#0A2969] hover:underline line-clamp-2 break-words max-w-[240px] text-[13px] leading-snug"
                                  >
                                    {t.name}
                                  </Link>
                                  <div
                                    className="flex items-center gap-1.5 text-[11px] text-slate-500 truncate max-w-[220px] mt-0.5"
                                    title={`${t.slug} • Tạo ${formatVietnamTimestamp(t.createdAt)}${
                                      t.createdByName ? ` • Tạo bởi: ${t.createdByName}` : ""
                                    }`}
                                  >
                                    <code className="font-mono text-slate-500">{t.slug}</code>
                                    <span className="text-slate-300" aria-hidden>·</span>
                                    <span className="tabular-nums">{t.createdAt.slice(0, 10)}</span>
                                    {isSelfServeSource && (
                                      <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-semibold">
                                        {t.registrationSource === "TRIAL" ? "Trial" : "Tự ĐK"}
                                      </span>
                                    )}
                                  </div>
                                </td>
                                <td className="py-3 px-3 align-top max-w-[175px]">
                                  {!hasAnyContact ? (
                                    <span className="text-slate-400">—</span>
                                  ) : (
                                    <div className="space-y-0.5">
                                      {t.contactName && (
                                        <div className="font-medium text-slate-800 truncate" title={t.contactName}>
                                          {t.contactName}
                                        </div>
                                      )}
                                      {t.contactPhone && (
                                        <div className="text-slate-600 tabular-nums truncate" title={t.contactPhone}>
                                          {t.contactPhone}
                                        </div>
                                      )}
                                      {t.contactEmail && (
                                        <div className="text-[11px] text-slate-500 truncate" title={t.contactEmail}>
                                          {t.contactEmail}
                                        </div>
                                      )}
                                    </div>
                                  )}
                                </td>
                                <td className="py-3 px-3 align-top">
                                  <div className="flex flex-wrap items-center gap-1">
                                    <span
                                      className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold ${
                                        PLAN_BADGES[t.plan] || ""
                                      }`}
                                    >
                                      {t.plan}
                                    </span>
                                    {isExpiringOrExpired && (
                                      <span
                                        className={`inline-flex px-1.5 py-0.5 rounded-full text-[10px] font-bold border whitespace-nowrap ${
                                          t.expiryAlert.level === "EXPIRED"
                                            ? "bg-rose-100 text-rose-800 border-rose-200"
                                            : "bg-amber-100 text-amber-800 border-amber-300"
                                        }`}
                                      >
                                        {t.expiryAlert.level === "EXPIRED" ? "Quá hạn" : "Sắp hết hạn"}
                                      </span>
                                    )}
                                  </div>
                                  {t.planExpiresAt && (
                                    <div
                                      className={`text-[11px] mt-1 tabular-nums ${
                                        t.expiryAlert.level === "EXPIRED" || t.expiryAlert.level === "1D"
                                          ? "text-rose-700 font-bold"
                                          : t.expiryAlert.level === "7D" || t.expiryAlert.level === "30D"
                                            ? "text-amber-700 font-medium"
                                            : "text-slate-500"
                                      }`}
                                    >
                                      HSD: {t.planExpiresAt.slice(0, 10)}
                                      {t.expiryAlert.level === "EXPIRED"
                                        ? " (Quá hạn)"
                                        : t.expiryAlert.daysRemaining !== null && t.expiryAlert.daysRemaining <= 30
                                          ? ` (${t.expiryAlert.daysRemaining}d)`
                                          : ""}
                                    </div>
                                  )}
                                </td>
                                <td className="py-3 px-3 align-top space-y-0.5 text-[11px] tabular-nums whitespace-nowrap">
                                  <div
                                    className={overEvents ? "text-rose-700 font-bold" : "text-slate-700"}
                                    title={`SK OPEN: ${t.stats.openEvents}/${formatLimit(t.effectiveLimits.maxOpenEvents)} (Tổng ${t.stats.eventsTotal})`}
                                  >
                                    SK {t.stats.openEvents}/{formatLimit(t.effectiveLimits.maxOpenEvents)}
                                  </div>
                                  <div className={overUsers ? "text-rose-700 font-bold" : "text-slate-700"}>
                                    User {t.stats.usersActive}/{formatLimit(t.effectiveLimits.maxUsers)}
                                  </div>
                                  <div className="text-slate-500">
                                    Domain {t.stats.customDomainsCount}/{formatLimit(t.effectiveLimits.maxCustomDomainsPerEvent)}
                                  </div>
                                </td>
                                <td className="py-3 px-3 align-top whitespace-nowrap tabular-nums">
                                  <div className="inline-flex items-baseline gap-1.5">
                                    <span className="font-bold text-sm text-slate-900">
                                      {t.stats.registrationsThisMonth}
                                    </span>
                                    <span className="text-[11px] font-normal text-slate-400">
                                      Tổng {t.stats.registrationsTotal}
                                    </span>
                                  </div>
                                </td>
                                <td className="py-3 px-3 align-top">
                                  <div className="flex flex-col items-start gap-1">
                                    {renderTenantStatusBadge(t)}
                                    {t.stats.usersPendingInvite > 0 && (
                                      <span
                                        className="inline-flex px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 whitespace-nowrap"
                                        title={`${t.stats.usersPendingInvite} user chưa đặt MK`}
                                      >
                                        Chưa đặt MK ({t.stats.usersPendingInvite})
                                      </span>
                                    )}
                                  </div>
                                </td>
                                <td className="py-3 px-3.5 align-top text-right whitespace-nowrap">
                                  {renderTenantActions(t)}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    {/* Tablet / Mobile Compact Cards */}
                    <div className="lg:hidden divide-y divide-slate-100">
                      {tenants.map((t) => {
                        const isExpiringOrExpired = t.expiryAlert.level !== "NONE";
                        const hasAnyContact = Boolean(t.contactName || t.contactPhone || t.contactEmail);
                        return (
                          <div
                            key={t.id}
                            className={`p-3.5 space-y-2.5 ${
                              isExpiringOrExpired ? "border-l-4 border-l-amber-400 bg-amber-50/35" : ""
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <Link
                                  href={`/super/tenants/${t.id}`}
                                  className="font-semibold text-[#0A2969] hover:underline text-sm leading-snug block"
                                >
                                  {t.name}
                                </Link>
                                <div className="text-[11px] text-slate-500 flex items-center gap-1.5 mt-0.5">
                                  <code className="font-mono">{t.slug}</code>
                                  <span aria-hidden>·</span>
                                  <span className="tabular-nums">{t.createdAt.slice(0, 10)}</span>
                                </div>
                              </div>
                              <div className="flex flex-col items-end gap-1 shrink-0">
                                {renderTenantStatusBadge(t)}
                                <div className="flex items-center gap-1">
                                  <span className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold ${PLAN_BADGES[t.plan] || ""}`}>
                                    {t.plan}
                                  </span>
                                  {isExpiringOrExpired && (
                                    <span
                                      className={`inline-flex px-1.5 py-0.5 rounded-full text-[10px] font-bold border whitespace-nowrap ${
                                        t.expiryAlert.level === "EXPIRED"
                                          ? "bg-rose-100 text-rose-800 border-rose-200"
                                          : "bg-amber-100 text-amber-800 border-amber-300"
                                      }`}
                                    >
                                      {t.expiryAlert.level === "EXPIRED" ? "Quá hạn" : "Sắp hết hạn"}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-600 tabular-nums">
                              <span>SK {t.stats.openEvents}/{formatLimit(t.effectiveLimits.maxOpenEvents)}</span>
                              <span>User {t.stats.usersActive}/{formatLimit(t.effectiveLimits.maxUsers)}</span>
                              <span>Domain {t.stats.customDomainsCount}/{formatLimit(t.effectiveLimits.maxCustomDomainsPerEvent)}</span>
                              <span>ĐK tháng: <strong className="text-slate-900">{t.stats.registrationsThisMonth}</strong> (Tổng {t.stats.registrationsTotal})</span>
                            </div>

                            {(hasAnyContact || t.planExpiresAt || t.stats.usersPendingInvite > 0) && (
                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
                                {hasAnyContact && (
                                  <span>{[t.contactName, t.contactPhone, t.contactEmail].filter(Boolean).join(" · ")}</span>
                                )}
                                {t.planExpiresAt && (
                                  <span className={isExpiringOrExpired ? "text-amber-800 font-semibold tabular-nums" : "tabular-nums"}>
                                    HSD: {t.planExpiresAt.slice(0, 10)}
                                  </span>
                                )}
                                {t.stats.usersPendingInvite > 0 && (
                                  <span className="px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                                    Chưa đặt MK ({t.stats.usersPendingInvite})
                                  </span>
                                )}
                              </div>
                            )}

                            <div className="pt-1 flex justify-end">{renderTenantActions(t)}</div>
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}

                {/* Unified Pagination Footer */}
                {!loading && total > 0 && (
                  <div className="px-4 py-2.5 border-t border-slate-200 bg-slate-50/50 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 tabular-nums">
                    <span>
                      Hiển thị {(page - 1) * 20 + 1}–{Math.min(page * 20, total)} trên {total} tổ chức
                    </span>
                    {totalPages > 1 && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={page <= 1}
                          onClick={() => setPage((p) => Math.max(1, p - 1))}
                          className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white font-medium hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                        >
                          ← Trước
                        </button>
                        <span className="px-2 text-[11px] font-semibold text-slate-700">
                          {page} / {totalPages}
                        </span>
                        <button
                          type="button"
                          disabled={page >= totalPages}
                          onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                          className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white font-medium hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                        >
                          Sau →
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

      {/* TAB 2: SYSTEM SETTINGS 4 GROUPS (API #33) */}
      {activeTab === "settings" && (
        <div className="space-y-2">
          <h2 className="text-lg font-bold text-slate-900">
            5. Cấu hình hệ thống &amp; Kho mẫu thiệp
          </h2>
          <p className="text-xs text-slate-500">
            Toàn quyền cấu hình SaaS, Email hệ thống, Bảo mật tài khoản, Mặc định vận hành, Thương hiệu mặc định và Kho mẫu thiệp mời (§10.8 Nhóm 5).
          </p>
        </div>
      )}
      {activeTab === "settings" && sysSettings && (
        <form onSubmit={handleSaveSystemSettings} className="space-y-6">
          {/* U6-3: Cài đặt nhanh (§28.3) */}
          <div
            data-testid="super-quick-settings-panel"
            className="bg-white rounded-2xl border border-blue-200 p-6 space-y-4 shadow-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Cài đặt nhanh (Các thông số hay thay đổi)
                </h3>
                <p className="text-xs text-slate-500">
                  Chỉnh nhanh các thông số hay dùng nhất và bấm Lưu 1 lần bên dưới; mọi thay đổi ghi Audit Log.
                </p>
              </div>
              <button
                type="submit"
                disabled={savingSettings}
                className="px-4 py-2 rounded-xl text-xs font-bold text-white cursor-pointer disabled:opacity-50"
                style={{ backgroundColor: "#0A2969" }}
              >
                {savingSettings ? "Đang lưu…" : "Lưu nhanh cấu hình"}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                <label className="block font-bold text-slate-800">Số ngày dùng thử (trialDays)</label>
                <input
                  type="number"
                  min={1}
                  value={sysSettings.operational.trialDays ?? 14}
                  onChange={(e) =>
                    setSysSettings({
                      ...sysSettings,
                      operational: {
                        ...sysSettings.operational,
                        trialDays: Number(e.target.value || 14),
                      },
                    })
                  }
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white"
                />
                <span className="text-[11px] text-slate-500 block">Mặc định 14 ngày · Link: Mục 5.4</span>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                <label className="block font-bold text-slate-800">Ngưỡng hoàn tiền duyệt kép (VNĐ)</label>
                <input
                  type="number"
                  min={0}
                  value={sysSettings.operational.refundApprovalThreshold ?? 500000}
                  onChange={(e) =>
                    setSysSettings({
                      ...sysSettings,
                      operational: {
                        ...sysSettings.operational,
                        refundApprovalThreshold: Number(e.target.value || 0),
                      },
                    })
                  }
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white"
                />
                <span className="text-[11px] text-slate-500 block">Mặc định 500.000đ (Phase 2 billing)</span>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                <div className="font-bold text-slate-800">Giá gói dịch vụ (VNĐ/tháng)</div>
                <div className="grid grid-cols-3 gap-1.5">
                  {["STANDARD", "PREMIUM", "CUSTOM"].map((pk) => (
                    <input
                      key={pk}
                      type="number"
                      min={0}
                      placeholder={pk}
                      title={`Giá gói ${pk}`}
                      value={sysSettings.operational.planPrices?.[pk] ?? ""}
                      onChange={(e) =>
                        setSysSettings({
                          ...sysSettings,
                          operational: {
                            ...sysSettings.operational,
                            planPrices: {
                              ...(sysSettings.operational.planPrices || {}),
                              [pk]: e.target.value === "" ? undefined : Number(e.target.value),
                            },
                          },
                        })
                      }
                      className="h-8 px-2 rounded border border-slate-300 bg-white text-[11px]"
                    />
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab("plans")}
                  className="text-[11px] text-blue-900 font-semibold hover:underline cursor-pointer"
                >
                  Mở trang Gói dịch vụ →
                </button>
              </div>

              <label className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2 cursor-pointer">
                <div>
                  <div className="font-bold text-slate-800">Đẩy dữ liệu ngoài (dataPushEnabled)</div>
                  <div className="text-[11px] text-slate-500">Công tắc tổng toàn hệ thống (§25.8)</div>
                </div>
                <input
                  type="checkbox"
                  checked={sysSettings.operational.dataPushEnabled !== false}
                  onChange={(e) =>
                    setSysSettings({
                      ...sysSettings,
                      operational: {
                        ...sysSettings.operational,
                        dataPushEnabled: e.target.checked,
                      },
                    })
                  }
                />
              </label>

              <label className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2 cursor-pointer">
                <div>
                  <div className="font-bold text-slate-800">Chế độ bảo trì (maintenanceMode)</div>
                  <div className="text-[11px] text-slate-500">Tạm bảo trì nền tảng</div>
                </div>
                <input
                  type="checkbox"
                  checked={Boolean(sysSettings.operational.maintenanceMode)}
                  onChange={(e) =>
                    setSysSettings({
                      ...sysSettings,
                      operational: {
                        ...sysSettings.operational,
                        maintenanceMode: e.target.checked,
                      },
                    })
                  }
                />
              </label>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
                <div>
                  <div className="font-bold text-slate-800">Khoá khẩn cấp (Lockdown)</div>
                  <div className="text-[11px] font-semibold text-slate-600">
                    {sysSettings.operational.lockdownEnabled ? "ĐANG BẬT" : "Đang tắt"}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab("compliance")}
                  className="px-2.5 py-1 rounded-lg bg-white border border-slate-300 text-[11px] font-bold text-blue-900 hover:bg-slate-100 cursor-pointer"
                >
                  {sysSettings.operational.lockdownEnabled ? "Tắt Lockdown →" : "Quản lý →"}
                </button>
              </div>
            </div>
          </div>

          {/* Group 1: SaaS */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
            <h3 className="text-base font-bold text-slate-900">5.1. Cấu hình SaaS &amp; Subdomain</h3>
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
              <div>
                <strong>CNAME đích cho Tên miền riêng (DOMAIN_CNAME_TARGET):</strong>{" "}
                <code>{sysSettings.saas.domainCnameTarget}</code>
                {!sysSettings.saas.rootDomainOwned && (
                  <span className="text-slate-600">
                    {" "}
                    — Hiện tại đang chạy trên tên miền miễn phí (<code>*.vercel.app</code>): khách
                    vẫn gắn được Tên miền riêng cho từng sự kiện khi trỏ CNAME về{" "}
                    <code>cname.vercel-dns.com</code>. Khi nào bạn mua và gắn tên miền riêng cho nền
                    tảng, chỉ cần cập nhật <code>APP_BASE_URL</code>, <code>SAAS_ROOT_DOMAIN</code>,{" "}
                    <code>SAAS_ADMIN_HOSTS</code> (và tuỳ chọn <code>DOMAIN_CNAME_TARGET</code>) trong
                    Vercel Env rồi bật Wildcard ở dưới.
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

          {/* Group 2: System Email (Dual Separated Identities — C.1) */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-5">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                5.2. Email hệ thống (Tách 2 danh tính — C.1) &amp; Mẫu thư
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Tách riêng danh tính gửi thư hệ thống/bảo mật (ví dụ <span className="font-mono">he-thong@…</span>)
                và danh tính gửi thư sự kiện mặc định (ví dụ <span className="font-mono">thiep@…</span>) để bảo vệ uy tín gửi thư.
              </p>
            </div>

            <div className="text-xs font-bold text-[#0A2969] uppercase tracking-wider">
              Danh tính 1: Email Hệ thống (SYSTEM_CRITICAL &amp; SYSTEM_NOTICE — không dùng dự phòng localhost)
            </div>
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
                <label className="block font-semibold text-slate-700 mb-1">Reply-To (Hệ thống)</label>
                <input
                  type="email"
                  value={sysSettings.email.replyTo || ""}
                  onChange={(e) =>
                    setSysSettings({
                      ...sysSettings,
                      email: { ...sysSettings.email, replyTo: e.target.value },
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
            <EmailProviderQuotaWarning providerType={sysSettings.email.providerType} />

            {/* Danh tính 2: Email Sự kiện mặc định (EVENT) */}
            <div className="pt-4 border-t border-slate-200 space-y-3">
              <div>
                <div className="text-xs font-bold text-emerald-900 uppercase tracking-wider">
                  Danh tính 2: Email Sự kiện mặc định (EVENT — vé mời, nhắc lịch, cảm ơn)
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Dùng cho thư sự kiện khi khách mua không bật máy chủ email riêng. Nếu để trống sẽ tự kế thừa Danh tính 1 hoặc biến môi trường EMAIL_EVENT_FALLBACK_*.
                </p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Nhà cung cấp (Sự kiện)</label>
                  <select
                    value={sysSettings.email?.eventDefault?.providerType || "SMTP"}
                    onChange={(e) =>
                      setSysSettings({
                        ...sysSettings,
                        email: {
                          ...sysSettings.email,
                          eventDefault: {
                            ...(sysSettings.email?.eventDefault || {}),
                            providerType: e.target.value,
                          },
                        },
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
                  <label className="block font-semibold text-slate-700 mb-1">From Name (Sự kiện)</label>
                  <input
                    type="text"
                    value={sysSettings.email?.eventDefault?.fromName || ""}
                    placeholder="Ban Tổ Chức Sự Kiện"
                    onChange={(e) =>
                      setSysSettings({
                        ...sysSettings,
                        email: {
                          ...sysSettings.email,
                          eventDefault: {
                            ...(sysSettings.email?.eventDefault || {}),
                            fromName: e.target.value,
                          },
                        },
                      })
                    }
                    className="w-full h-9 px-3 rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">From Email (Sự kiện)</label>
                  <input
                    type="email"
                    value={sysSettings.email?.eventDefault?.fromEmail || ""}
                    placeholder="thiep@picity.vn"
                    onChange={(e) =>
                      setSysSettings({
                        ...sysSettings,
                        email: {
                          ...sysSettings.email,
                          eventDefault: {
                            ...(sysSettings.email?.eventDefault || {}),
                            fromEmail: e.target.value,
                          },
                        },
                      })
                    }
                    className="w-full h-9 px-3 rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Reply-To (Sự kiện)</label>
                  <input
                    type="email"
                    value={sysSettings.email?.eventDefault?.replyTo || ""}
                    onChange={(e) =>
                      setSysSettings({
                        ...sysSettings,
                        email: {
                          ...sysSettings.email,
                          eventDefault: {
                            ...(sysSettings.email?.eventDefault || {}),
                            replyTo: e.target.value,
                          },
                        },
                      })
                    }
                    className="w-full h-9 px-3 rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">SMTP Host (Sự kiện)</label>
                  <input
                    type="text"
                    value={sysSettings.email?.eventDefault?.smtpHost || ""}
                    onChange={(e) =>
                      setSysSettings({
                        ...sysSettings,
                        email: {
                          ...sysSettings.email,
                          eventDefault: {
                            ...(sysSettings.email?.eventDefault || {}),
                            smtpHost: e.target.value,
                          },
                        },
                      })
                    }
                    className="w-full h-9 px-3 rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">SMTP Port (Sự kiện)</label>
                  <input
                    type="number"
                    value={sysSettings.email?.eventDefault?.smtpPort || 587}
                    onChange={(e) =>
                      setSysSettings({
                        ...sysSettings,
                        email: {
                          ...sysSettings.email,
                          eventDefault: {
                            ...(sysSettings.email?.eventDefault || {}),
                            smtpPort: e.target.value,
                          },
                        },
                      })
                    }
                    className="w-full h-9 px-3 rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">SMTP User (Sự kiện)</label>
                  <input
                    type="text"
                    value={sysSettings.email?.eventDefault?.smtpUser || ""}
                    onChange={(e) =>
                      setSysSettings({
                        ...sysSettings,
                        email: {
                          ...sysSettings.email,
                          eventDefault: {
                            ...(sysSettings.email?.eventDefault || {}),
                            smtpUser: e.target.value,
                          },
                        },
                      })
                    }
                    className="w-full h-9 px-3 rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    SMTP Password (Sự kiện) {sysSettings.email?.eventDefault?.hasSmtpPass && "(đã lưu)"}
                  </label>
                  <input
                    type="password"
                    value={smtpPassEventInput}
                    onChange={(e) => setSmtpPassEventInput(e.target.value)}
                    placeholder="Để trống nếu giữ nguyên"
                    className="w-full h-9 px-3 rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    ESP API Key (Sự kiện) {sysSettings.email?.eventDefault?.hasApiKey && "(đã lưu)"}
                  </label>
                  <input
                    type="password"
                    value={apiKeyEventInput}
                    onChange={(e) => setApiKeyEventInput(e.target.value)}
                    placeholder="Để trống nếu giữ nguyên"
                    className="w-full h-9 px-3 rounded-lg border border-slate-300"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Group 3: Security */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
            <h3 className="text-base font-bold text-slate-900">5.3. Bảo mật tài khoản</h3>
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
            <h3 className="text-base font-bold text-slate-900">5.4. Mặc định vận hành &amp; Bảo trì</h3>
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
            <div className="pt-3 border-t border-slate-100">
              <label className="flex items-start gap-2.5 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  data-testid="super-data-push-enabled-toggle"
                  checked={sysSettings.operational?.dataPushEnabled !== false}
                  onChange={(e) =>
                    setSysSettings({
                      ...sysSettings,
                      operational: {
                        ...sysSettings.operational,
                        dataPushEnabled: e.target.checked,
                      },
                    })
                  }
                  className="mt-0.5"
                />
                <div>
                  <span className="font-bold text-slate-900">Đẩy dữ liệu ra ngoài</span>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Tắt thì dừng toàn bộ việc đẩy dữ liệu đăng ký/check-in ra hệ thống ngoài trên toàn hệ thống.
                  </p>
                </div>
              </label>
            </div>

            {/* Email Quota & Safety Policy (C.1 / C.3 / C.4 / C.6 — Zero Hardcode) */}
            <div className="pt-4 border-t border-slate-200 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-bold text-slate-900">
                    Chính sách &amp; Hạn mức gửi Email sự kiện (C.4 — không hard-code)
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Bật/tắt và tuỳ chỉnh mọi ngưỡng gửi thư sự kiện, dự phòng, kiểm tra và cảnh báo ngay tại đây.
                  </p>
                </div>
                <label className="flex items-center gap-2 font-bold text-[#0A2969] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={sysSettings.operational?.emailPolicy?.eventDailyQuotaEnabled !== false}
                    onChange={(e) =>
                      setSysSettings({
                        ...sysSettings,
                        operational: {
                          ...sysSettings.operational,
                          emailPolicy: {
                            ...(sysSettings.operational?.emailPolicy || {}),
                            eventDailyQuotaEnabled: e.target.checked,
                          },
                        },
                      })
                    }
                  />
                  Bật hạn mức gửi EVENT hằng ngày
                </label>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-6 gap-2.5">
                {["FREE", "TRIAL", "SINGLE", "STANDARD", "PREMIUM", "CUSTOM"].map((planKey) => (
                  <div key={planKey}>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Hạn mức {planKey}/ngày
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={sysSettings.operational?.emailPolicy?.eventDailyQuotasByPlan?.[planKey] ?? 100}
                      onChange={(e) =>
                        setSysSettings({
                          ...sysSettings,
                          operational: {
                            ...sysSettings.operational,
                            emailPolicy: {
                              ...(sysSettings.operational?.emailPolicy || {}),
                              eventDailyQuotasByPlan: {
                                ...(sysSettings.operational?.emailPolicy?.eventDailyQuotasByPlan || {}),
                                [planKey]: Number(e.target.value),
                              },
                            },
                          },
                        })
                      }
                      className="w-full h-9 px-2.5 rounded-lg border border-slate-300"
                    />
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Giới hạn EVENT / 1 người nhận / ngày
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={sysSettings.operational?.emailPolicy?.maxEventEmailsPerRecipientPerDay ?? 3}
                    onChange={(e) =>
                      setSysSettings({
                        ...sysSettings,
                        operational: {
                          ...sysSettings.operational,
                          emailPolicy: {
                            ...(sysSettings.operational?.emailPolicy || {}),
                            maxEventEmailsPerRecipientPerDay: Number(e.target.value),
                          },
                        },
                      })
                    }
                    className="w-full h-9 px-3 rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Trần fallback mặc định / tenant / ngày
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={sysSettings.operational?.emailPolicy?.fallbackDailyCap ?? 500}
                    onChange={(e) =>
                      setSysSettings({
                        ...sysSettings,
                        operational: {
                          ...sysSettings.operational,
                          emailPolicy: {
                            ...(sysSettings.operational?.emailPolicy || {}),
                            fallbackDailyCap: Number(e.target.value),
                          },
                        },
                      })
                    }
                    className="w-full h-9 px-3 rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Giới hạn gửi thử / tenant / giờ
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={sysSettings.operational?.emailPolicy?.testEmailMaxPerHourPerTenant ?? 5}
                    onChange={(e) =>
                      setSysSettings({
                        ...sysSettings,
                        operational: {
                          ...sysSettings.operational,
                          emailPolicy: {
                            ...(sysSettings.operational?.emailPolicy || {}),
                            testEmailMaxPerHourPerTenant: Number(e.target.value),
                          },
                        },
                      })
                    }
                    className="w-full h-9 px-3 rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Số lỗi liên tiếp báo DEGRADED
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={sysSettings.operational?.emailPolicy?.degradedFailStreakThreshold ?? 3}
                    onChange={(e) =>
                      setSysSettings({
                        ...sysSettings,
                        operational: {
                          ...sysSettings.operational,
                          emailPolicy: {
                            ...(sysSettings.operational?.emailPolicy || {}),
                            degradedFailStreakThreshold: Number(e.target.value),
                          },
                        },
                      })
                    }
                    className="w-full h-9 px-3 rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Timeout kết nối SMTP (ms)
                  </label>
                  <input
                    type="number"
                    min={1000}
                    max={30000}
                    value={sysSettings.operational?.emailPolicy?.smtpTimeoutMs ?? 10000}
                    onChange={(e) =>
                      setSysSettings({
                        ...sysSettings,
                        operational: {
                          ...sysSettings.operational,
                          emailPolicy: {
                            ...(sysSettings.operational?.emailPolicy || {}),
                            smtpTimeoutMs: Number(e.target.value),
                          },
                        },
                      })
                    }
                    className="w-full h-9 px-3 rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Email nhận kiểm tra sức khoẻ hằng ngày
                  </label>
                  <input
                    type="email"
                    placeholder="ops@picity.vn"
                    value={sysSettings.operational?.emailPolicy?.healthCheckRecipientEmail || ""}
                    onChange={(e) =>
                      setSysSettings({
                        ...sysSettings,
                        operational: {
                          ...sysSettings.operational,
                          emailPolicy: {
                            ...(sysSettings.operational?.emailPolicy || {}),
                            healthCheckRecipientEmail: e.target.value.trim() || null,
                          },
                        },
                      })
                    }
                    className="w-full h-9 px-3 rounded-lg border border-slate-300"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 font-semibold text-slate-800 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={sysSettings.operational?.emailPolicy?.defaultFallbackToSystem !== false}
                  onChange={(e) =>
                    setSysSettings({
                      ...sysSettings,
                      operational: {
                        ...sysSettings.operational,
                        emailPolicy: {
                          ...(sysSettings.operational?.emailPolicy || {}),
                          defaultFallbackToSystem: e.target.checked,
                        },
                      },
                    })
                  }
                />
                Mặc định bật tự động dùng email hệ thống nếu email riêng của khách lỗi (fallbackToSystem = true)
              </label>
            </div>
          </div>

          {/* Group 5: Default System Branding */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
            <h3 className="text-base font-bold text-slate-900">
              5.5. Thương hiệu mặc định hệ thống (System Default Branding)
            </h3>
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

      {activeTab === "settings" && <ProactiveAlertRulesPanel />}
      {activeTab === "settings" && <SystemTemplatesSection onFeedback={setFeedback} />}

      {/* TAB 3: PLAN CATALOG (Group 3 — §10.8) */}
      {activeTab === "plans" && <PlansSection onFeedback={setFeedback} />}

      {/* TAB 4: ACCOUNTS & SUPER ADMINS (Group 4 — §10.8 + §10.9 Level 2) */}
      {activeTab === "accounts" && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-bold text-slate-900">
              4. Tài khoản toàn hệ thống
            </h2>
            <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 text-xs">
              <button
                type="button"
                onClick={() => setAccountsSubTab("users")}
                className={`px-3 py-1.5 rounded-lg font-bold cursor-pointer ${
                  accountsSubTab === "users" ? "text-white" : "text-slate-600"
                }`}
                style={accountsSubTab === "users" ? { backgroundColor: "#0A2969" } : undefined}
              >
                Người dùng theo tổ chức
              </button>
              <button
                type="button"
                onClick={() => setAccountsSubTab("admins")}
                className={`px-3 py-1.5 rounded-lg font-bold cursor-pointer ${
                  accountsSubTab === "admins" ? "text-white" : "text-slate-600"
                }`}
                style={accountsSubTab === "admins" ? { backgroundColor: "#0A2969" } : undefined}
              >
                Tài khoản Super Admin
              </button>
            </div>
          </div>

          {accountsSubTab === "users" && <GlobalAccountsSection onFeedback={setFeedback} />}

          {accountsSubTab === "admins" && (
          <div className="space-y-4">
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
          )}
        </div>
      )}

      {/* TAB 11: BÁN HÀNG & THU TIỀN (Group 11 — Phase 2 Batch 2 §7) */}
      {activeTab === "sales" && (
        <BillingSalesSection
          initialSubTab={salesSubTab}
          tenants={tenants.map((t) => ({ id: t.id, name: t.name, slug: t.slug }))}
          onFeedback={setFeedback}
          onRefreshOverview={() => void loadOverview()}
        />
      )}

      {/* TAB 6: MONITORING & OPS (Group 6 — §10.8) */}
      {activeTab === "ops" && <OpsSection onFeedback={setFeedback} />}

      {/* TAB 7: SECURITY, COMPLIANCE & IMMUTABLE AUDIT LOGS (Group 7 — §10.8) */}
      {activeTab === "compliance" && (
        <div className="space-y-6">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              7. Bảo mật, Tuân thủ &amp; Nhật ký Kiểm toán
            </h2>
            <p className="text-xs text-slate-500">
              Sao lưu, cảnh báo đăng nhập bất thường, yêu cầu PDPL Luật 91/2025 và nhật ký kiểm toán bất biến (§10.8 Nhóm 7).
            </p>
          </div>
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
                  {t.name} ({t.slug})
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
                    <td className="py-2.5 px-4 whitespace-nowrap text-slate-600 align-top">
                      {formatVietnamTimestamp(l.createdAt)}
                    </td>
                    <td className="py-2.5 px-4 align-top">{l.actorName || l.actorEmail || "Hệ thống"}</td>
                    <td className="py-2.5 px-4 font-semibold align-top">{l.action}</td>
                    <td className="py-2.5 px-4 text-slate-600 max-w-xl align-top">
                      <pre className="whitespace-pre-wrap break-words font-mono text-[11px] bg-slate-50 border border-slate-200 rounded-lg p-2">
                        {JSON.stringify(l.detail || {}, null, 2)}
                      </pre>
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
        </main>
      </div>

      {/* Mobile Bottom Nav: 4 Primary Items + "Thêm" Sheet (§18.17) */}
      <nav
        aria-label="Menu di động Super Admin"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white border-t border-slate-200 grid grid-cols-5 text-[11px] font-bold"
      >
        <button
          type="button"
          onClick={() => setActiveTab("overview")}
          className={`py-2.5 flex flex-col items-center gap-0.5 cursor-pointer ${
            activeGroup === "overview" ? "text-blue-900" : "text-slate-600"
          }`}
        >
          <span>📊</span>
          <span>Tổng quan</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("tenants")}
          className={`py-2.5 flex flex-col items-center gap-0.5 cursor-pointer ${
            activeGroup === "tenants" ? "text-blue-900" : "text-slate-600"
          }`}
        >
          <span>🏢</span>
          <span>Khách thuê</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setEventsInitStatus("ALL");
            setActiveTab("events");
          }}
          className={`py-2.5 flex flex-col items-center gap-0.5 cursor-pointer ${
            activeGroup === "events" ? "text-blue-900" : "text-slate-600"
          }`}
        >
          <span>🎟️</span>
          <span>Sự kiện</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("sales")}
          className={`py-2.5 flex flex-col items-center gap-0.5 cursor-pointer ${
            activeGroup === "sales" ? "text-blue-900" : "text-slate-600"
          }`}
        >
          <span>💳</span>
          <span>Bán hàng</span>
        </button>
        <button
          type="button"
          onClick={() => setMobileMoreOpen(true)}
          className={`py-2.5 flex flex-col items-center gap-0.5 cursor-pointer ${
            activeGroup === "system" ? "text-blue-900" : "text-slate-600"
          }`}
        >
          <span>☰</span>
          <span>Thêm</span>
        </button>
      </nav>

      {/* Mobile "Thêm" Full Menu Sheet */}
      {mobileMoreOpen && (
        <div className="md:hidden fixed inset-0 z-50 bg-slate-900/40 flex items-end">
          <div className="bg-white w-full rounded-t-2xl p-5 space-y-3 text-xs max-h-[80vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <strong className="text-sm text-slate-900">Danh mục Hệ thống &amp; Quản trị</strong>
              <button
                type="button"
                onClick={() => setMobileMoreOpen(false)}
                className="px-2 py-1 rounded-lg border border-slate-200 cursor-pointer"
              >
                Đóng
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {[
                { tab: "plans" as SuperTabKey, label: "Gói dịch vụ (4 gói)" },
                { tab: "accounts" as SuperTabKey, label: "Tài khoản & Super Admin" },
                { tab: "sales" as SuperTabKey, label: "Bán hàng & Thu tiền" },
                { tab: "events" as SuperTabKey, label: "Sự kiện đã xoá 30d", deleted: true },
                { tab: "settings" as SuperTabKey, label: "Cấu hình hệ thống" },
                { tab: "ops" as SuperTabKey, label: "Giám sát & Queue" },
                { tab: "compliance" as SuperTabKey, label: "Bảo mật & Audit" },
                { tab: "support" as SuperTabKey, label: "Thông báo & Hỗ trợ" },
                { tab: "break-glass" as SuperTabKey, label: "Break-glass" },
              ].map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => {
                    if (item.deleted) setEventsInitStatus("DELETED");
                    setActiveTab(item.tab);
                    setMobileMoreOpen(false);
                  }}
                  className="p-3 rounded-xl border border-slate-200 text-left font-bold text-slate-800 hover:bg-slate-50 cursor-pointer"
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Ctrl+K Global Search Modal (≤8 results — §18.17) */}
      {globalSearchOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-start justify-center pt-16 p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden text-xs">
            <div className="p-3 border-b border-slate-200 flex items-center gap-2">
              <input
                ref={globalInputRef}
                type="search"
                value={globalQuery}
                onChange={(e) => setGlobalQuery(e.target.value)}
                placeholder="Tìm tên khách thuê, sự kiện, user, mã vé, SĐT…"
                className="flex-1 h-9 px-3 rounded-lg border border-slate-300 outline-none"
              />
              <button
                type="button"
                onClick={() => setGlobalSearchOpen(false)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 font-semibold cursor-pointer"
              >
                Esc
              </button>
            </div>
            <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
              {globalSearching ? (
                <div className="p-4 text-center text-slate-500">Đang tìm…</div>
              ) : !globalQuery.trim() ? (
                <div className="p-4 text-slate-500">Nhập từ khoá để nhảy thẳng tới tối đa 8 kết quả gần nhất.</div>
              ) : globalResults.length === 0 ? (
                <div className="p-4 text-slate-500">Không tìm thấy kết quả phù hợp.</div>
              ) : (
                globalResults.map((r) => (
                  <Link
                    key={`${r.type}-${r.id}`}
                    href={r.href}
                    onClick={() => setGlobalSearchOpen(false)}
                    className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-slate-50"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 truncate">{r.label}</div>
                      <div className="text-[11px] text-slate-500 truncate">{r.subtitle}</div>
                    </div>
                    <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-900 text-[10px] font-bold shrink-0">
                      {r.typeLabel}
                    </span>
                  </Link>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* ALL ALERTS MODAL (BT-42) */}
      {allAlertsModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Tất cả cảnh báo vận hành"
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-2xl max-w-xl w-full p-5 shadow-xl space-y-4 text-xs max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">Tất cả cảnh báo vận hành</h3>
                <p className="text-[11px] text-slate-500">
                  {bellAlerts.length === 0
                    ? "Không có cảnh báo nào cần xử lý"
                    : `${bellAlerts.length} cảnh báo · ${unreadBellCount} chưa đọc`}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {unreadBellCount > 0 && (
                  <button
                    type="button"
                    onClick={handleMarkAllAlertsRead}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 font-bold text-blue-900 hover:bg-slate-50 cursor-pointer"
                  >
                    Đánh dấu đã đọc tất cả
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setAllAlertsModalOpen(false)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Đóng
                </button>
              </div>
            </div>

            {bellAlerts.length === 0 ? (
              <div className="py-10 text-center text-slate-500">
                Không có cảnh báo nào
              </div>
            ) : (
              <div className="overflow-y-auto divide-y divide-slate-100 border border-slate-100 rounded-xl">
                {bellAlerts.map((item) => {
                  const isRead = readAlertIds.includes(item.id);
                  const isError = item.severity === "error";
                  const inner = (
                    <div
                      className={`flex items-start gap-2.5 px-4 py-3 text-left transition-colors ${
                        isRead
                          ? "bg-white hover:bg-slate-50 opacity-75"
                          : isError
                            ? "bg-rose-50/50 hover:bg-rose-50"
                            : "bg-amber-50/50 hover:bg-amber-50"
                      }`}
                    >
                      <span
                        aria-hidden
                        className={`mt-1 w-2.5 h-2.5 rounded-full shrink-0 ${
                          isError ? "bg-rose-600" : "bg-amber-500"
                        }`}
                      />
                      <div className="flex-1 min-w-0">
                        <div className="font-bold text-slate-900">{item.title}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5">{item.timeLabel}</div>
                      </div>
                      <span className="text-[11px] font-bold text-blue-900 shrink-0">
                        Đi tới →
                      </span>
                    </div>
                  );

                  if (item.action.kind === "link") {
                    return (
                      <Link
                        key={item.id}
                        href={item.action.href}
                        onClick={() => {
                          handleMarkAlertRead(item);
                          setAllAlertsModalOpen(false);
                        }}
                        className="block"
                      >
                        {inner}
                      </Link>
                    );
                  }
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        handleMarkAlertRead(item);
                        setAllAlertsModalOpen(false);
                      }}
                      className="w-full cursor-pointer"
                    >
                      {inner}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* "?" Quick Help Modal */}
      {helpOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl space-y-3 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h3 className="text-base font-bold text-slate-900">Hướng dẫn nhanh Super Admin</h3>
              <button
                type="button"
                onClick={() => setHelpOpen(false)}
                className="px-2 py-1 rounded-lg border border-slate-200 cursor-pointer"
              >
                Đóng
              </button>
            </div>
            <ul className="space-y-1.5 text-slate-700 list-disc pl-4">
              <li><strong>Tổng quan:</strong> 6 chỉ số vận hành + cảnh báo hết hạn/lỗi email/queue.</li>
              <li><strong>Khách thuê:</strong> Tạo tenant, khoá/mở, xem 4 khối chi tiết, chỉnh 4 gói cố định.</li>
              <li><strong>Sự kiện:</strong> Xem/sửa/đóng/huỷ/xoá mềm (khôi phục 30 ngày) hoặc xoá cứng sau 30 ngày.</li>
              <li><strong>Tài khoản:</strong> Quản lý user toàn hệ thống &amp; danh sách Super Admin.</li>
              <li><strong>Hệ thống:</strong> Cấu hình (6 nhóm), Giám sát vận hành, Bảo mật &amp; Kiểm toán, Thông báo &amp; Break-glass.</li>
              <li><strong>Mẹo:</strong> Nhấn <kbd className="px-1 py-0.5 bg-slate-100 rounded">Ctrl+K</kbd> ở bất kỳ đâu để tìm nhanh trong 1 giây.</li>
            </ul>
          </div>
        </div>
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
                  {
                    key: "customEmailServerEnabled",
                    label: "Cho phép tự cấu hình máy chủ Email riêng (ESP/SMTP)",
                  },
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
