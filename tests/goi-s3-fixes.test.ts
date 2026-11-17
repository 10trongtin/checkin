import { describe, it, expect, vi, beforeEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { buildSuperBellAlerts } from "@/lib/super/bell-alerts";
import * as emailService from "@/lib/email/service";

const ROOT = process.cwd();

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), "utf8");
}

describe("GÓI S3 + BT-32 Verification Suite", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe("BT-32 — Event test email sends via configured provider & logs to email_logs + audit_logs", () => {
    it("allows nullable registrationId in schema & migration 0013", () => {
      const schemaSrc = readRepoFile("db/schema.ts");
      expect(schemaSrc).toContain(
        'registrationId: uuid("registrationId").references(() => registrations.id, { onDelete: "cascade" }),'
      );
      const migrationSql = readRepoFile("supabase/migrations/0013_email_logs_nullable_registration.sql");
      expect(migrationSql).toContain('ALTER TABLE "email_logs" ALTER COLUMN "registrationId" DROP NOT NULL');
    });

    it("persists email_logs (SENT) and audit_logs (email.test.send) on test email success, and returns success:false + FAILED on error", async () => {
      const { db } = await import("@/lib/db");
      const schema = await import("@/db/schema");
      const { eq } = await import("drizzle-orm");
      const { testSendEmail } = await import("@/lib/admin/email-settings");

      const [sampleEvent] = await db
        .select({
          id: schema.events.id,
          tenantId: schema.events.tenantId,
          name: schema.events.name,
        })
        .from(schema.events)
        .limit(1);

      expect(sampleEvent).toBeDefined();

      // Case 1: Provider succeeds (via mock transport in NODE_ENV=test)
      const okRes = await testSendEmail(sampleEvent.tenantId, "verify-s3-ok@example.com", null, {
        eventId: sampleEvent.id,
        eventName: sampleEvent.name,
        sentBy: "ADMIN",
      });
      expect(okRes.success).toBe(true);
      expect(okRes.status).toBe("SENT");
      expect(okRes.emailLogId).toBeTruthy();

      const [okLog] = await db
        .select()
        .from(schema.emailLogs)
        .where(eq(schema.emailLogs.id, okRes.emailLogId!))
        .limit(1);
      expect(okLog).toBeDefined();
      expect(okLog.eventId).toBe(sampleEvent.id);
      expect(okLog.registrationId).toBeNull();
      expect(okLog.status).toBe("SENT");
      expect(okLog.sentBy).toBe("ADMIN");

      // Case 2: Provider fails -> MUST log FAILED and return success:false (never fake success)
      vi.spyOn(emailService, "sendEmailWithProvider").mockResolvedValueOnce({
        success: false,
        errorMessage: "Simulated SMTP auth error",
        provider: "BREVO",
        fromDomain: "picity.vn",
      });

      const failRes = await testSendEmail(sampleEvent.tenantId, "verify-s3-fail@example.com", null, {
        eventId: sampleEvent.id,
        eventName: sampleEvent.name,
        sentBy: "ADMIN",
      });
      expect(failRes.success).toBe(false);
      expect(failRes.status).toBe("FAILED");
      expect(failRes.emailLogId).toBeTruthy();

      const [failLog] = await db
        .select()
        .from(schema.emailLogs)
        .where(eq(schema.emailLogs.id, failRes.emailLogId!))
        .limit(1);
      expect(failLog).toBeDefined();
      expect(failLog.status).toBe("FAILED");
      expect(failLog.errorMessage).toContain("Simulated SMTP auth error");

      // Clean up synthetic test email_logs rows created during this unit test
      await db.delete(schema.emailLogs).where(eq(schema.emailLogs.id, okRes.emailLogId!));
      await db.delete(schema.emailLogs).where(eq(schema.emailLogs.id, failRes.emailLogId!));
    });

    it("returns success:false + FAILED in POST /api/admin/events/[id]/test-email on failure and leaves dry-run mock untouched", () => {
      const routeSrc = readRepoFile("app/api/admin/events/[id]/test-email/route.ts");
      expect(routeSrc).toContain("eventId: id");
      expect(routeSrc).toContain("success: false");
      expect(routeSrc).toContain("EMAIL_SEND_FAILED");

      const dryRunSrc = readRepoFile("lib/admin/dryrun.ts");
      expect(dryRunSrc).toContain("runEventDryRun");
    });
  });

  describe("BT-45, BT-46, BT-47 — Event Dashboard KPIs, People Counts, and 1-Decimal Rates", () => {
    it("removes the extra Báo cáo sự kiện card, keeps single Excel export + nowrap fallback button, distinguishes lượt/người, and formats 1 decimal + em-dash", () => {
      const dashSrc = readRepoFile("app/admin/events/[id]/dashboard/page.tsx");
      expect(dashSrc).not.toContain("Tải dữ liệu đầy đủ");
      expect(dashSrc).toContain("📥 Xuất Excel đầy đủ");
      expect(dashSrc).toContain("📋 Danh sách dự phòng khi mất mạng");
      expect(dashSrc).toContain("whitespace-nowrap");
      expect(dashSrc).toContain("lượt đăng ký ({stats.registeredPeople ?? stats.registered} người)");
      expect(dashSrc).toContain("function formatAttendanceRate");
      expect(dashSrc).toContain("pct.toFixed(1)}%");
      expect(dashSrc).not.toContain('attendanceRatePct}%` : "0%"');

      const eventsLibSrc = readRepoFile("lib/admin/events.ts");
      expect(eventsLibSrc).toContain("registeredPeople");
      expect(eventsLibSrc).toContain("checkedInPeople");
    });
  });

  describe("BT-48 & BT-68 — 1-click Tenant Admin navigation, direct profile link, standalone Logout, and /profile back link", () => {
    it("configures force-dynamic layouts, coalesces token refreshes, removes header announcement shift, and renders standalone Logout", () => {
      const adminLayout = readRepoFile("app/admin/layout.tsx");
      expect(adminLayout).toContain('export const dynamic = "force-dynamic"');
      expect(adminLayout).toContain("overflow-x-clip");

      const profilePage = readRepoFile("app/profile/page.tsx");
      expect(profilePage).toContain('export const dynamic = "force-dynamic"');

      const adminProfilePage = readRepoFile("app/admin/profile/page.tsx");
      expect(adminProfilePage).toContain('export const dynamic = "force-dynamic"');

      const navSrc = readRepoFile("components/admin/admin-nav.tsx");
      expect(navSrc).toContain('data-testid="admin-header-profile-link"');
      expect(navSrc).toContain('data-testid="admin-header-logout"');
      expect(navSrc).toContain('data-testid="admin-sidebar-logout"');
      expect(navSrc).toContain("prefetch={false}");

      const profilePanel = readRepoFile("components/auth/profile-panel.tsx");
      expect(profilePanel).toContain("href={effectiveBack}");
      expect(profilePanel).toContain("prefetch={false}");

      const middlewareSrc = readRepoFile("middleware.ts");
      expect(middlewareSrc).toContain("inflightRefreshByToken");
    });
  });

  describe("BT-56, BT-57, BT-58, BT-59 — Registration list createdAt, Approvals join & confirm modal, Detail drawer info", () => {
    it("joins agencies, attendeeTypes, and timeSlots in listPendingApprovals", () => {
      const approvalSrc = readRepoFile("lib/registration/approval.ts");
      expect(approvalSrc).toContain("leftJoin(schema.agencies");
      expect(approvalSrc).toContain("leftJoin(schema.eventTimeSlots");
      expect(approvalSrc).toContain("agencyName");
      expect(approvalSrc).toContain("timeSlotLabel");
    });

    it("adds confirmation dialog before approving on approvals page and Giờ đăng ký + ticket detail fields on registrations page", () => {
      const approvalsPage = readRepoFile("app/admin/events/[id]/approvals/page.tsx");
      expect(approvalsPage).toContain("confirmApproveTarget");
      expect(approvalsPage).toContain("Xác nhận duyệt đăng ký");

      const regPage = readRepoFile("app/admin/events/[id]/registrations/page.tsx");
      expect(regPage).toContain(">Giờ đăng ký<");
      expect(regPage).toContain("formatVietnamTimestamp(item.createdAt)");
      expect(regPage).toContain("selected.timeSlotLabel");
      expect(regPage).toContain("formatVietnamTimestamp(selected.createdAt)");
      expect(regPage).toContain("Lịch sử check-in");
    });
  });

  describe("BT-66, BT-69, BT-70, BT-71, BT-73, BT-75 — Super Admin labels, audit JSON, 1-10 numbering, alerts sync, tenant slugs", () => {
    it("fixes BT-66 & BT-71 on Super Events list (Chế độ label, DELETED slug row, loading pagination guard)", () => {
      const evSec = readRepoFile("components/super/events-section.tsx");
      expect(evSec).toContain('ev.status === "DELETED"');
      expect(evSec).toContain("Chế độ:");
      expect(evSec).toContain("!loading && totalPages > 1");
    });

    it("renders full Audit JSON without truncation (BT-69)", () => {
      const superConsole = readRepoFile("components/super/super-console.tsx");
      expect(superConsole).not.toContain("max-w-md truncate text-slate-600");
      expect(superConsole).toContain("JSON.stringify(l.detail || {}, null, 2)");

      const superTenantDetail = readRepoFile("app/super/tenants/[id]/page.tsx");
      expect(superTenantDetail).not.toContain("max-w-md truncate");

      const adminAudit = readRepoFile("app/admin/audit-logs/page.tsx");
      expect(adminAudit).not.toContain("max-w-xs truncate");
    });

    it("uses global section numbering 1..10 with 5.1..5.6 sub-sections (BT-70)", () => {
      const overviewSrc = readRepoFile("components/super/overview-section.tsx");
      const superConsole = readRepoFile("components/super/super-console.tsx");
      const plansSec = readRepoFile("components/super/plans-accounts-sections.tsx");
      const templatesSec = readRepoFile("components/super/templates-branding-section.tsx");
      const opsSec = readRepoFile("components/super/ops-compliance-sections.tsx");
      const commsSec = readRepoFile("components/super/comms-breakglass-sections.tsx");
      const eventsSec = readRepoFile("components/super/events-section.tsx");

      expect(overviewSrc).toContain("1. Tổng quan vận hành nền tảng");
      expect(superConsole).toContain("2. Quản lý khách thuê");
      expect(plansSec).toContain("3. Quản lý gói dịch vụ");
      expect(superConsole).toContain("4. Tài khoản toàn hệ thống");
      expect(superConsole).toContain("5. Cấu hình hệ thống");
      expect(superConsole).toContain("5.1. Cấu hình SaaS");
      expect(superConsole).toContain("5.2. Email hệ thống");
      expect(superConsole).toContain("5.3. Bảo mật tài khoản");
      expect(superConsole).toContain("5.4. Mặc định vận hành");
      expect(superConsole).toContain("5.5. Thương hiệu mặc định hệ thống");
      expect(templatesSec).toContain("5.6. Kho mẫu thiệp mời hệ thống");
      expect(opsSec).toContain("6. Giám sát");
      expect(superConsole).toContain("7. Bảo mật, Tuân thủ &amp; Nhật ký Kiểm toán");
      expect(commsSec).toContain("8. Hỗ trợ &amp; Truyền thông");
      expect(commsSec).toContain("9. Truy cập hỗ trợ khẩn cấp");
      expect(eventsSec).toContain("10. Quản lý sự kiện của mọi tổ chức");

      // Old duplicate card headings should be gone
      expect(superConsole).not.toContain(">1. Cấu hình SaaS");
      expect(templatesSec).not.toMatch(/^\s*6\. Kho mẫu thiệp/m);
    });

    it("includes cron ERROR status in bellAlerts & Overview alerts panel (BT-73)", () => {
      const items = buildSuperBellAlerts({
        generatedAt: "2026-11-17T06:39:17.107Z",
        alerts: {
          expiringTenants: [],
          quotaAlertTenants: [],
          queueIssueCount: 0,
          emailErrors24h: 0,
          tempLockedUsersCount: 0,
          pendingInvitesCount: 0,
          loginLockedEvents24h: 0,
          cronHealth: {
            lastStatus: "ERROR",
            lastRunAt: "2026-11-17T02:34:00.000Z",
            lastError: "Timeout connecting upstream",
          },
        },
      });
      expect(items).toHaveLength(1);
      expect(items[0].severity).toBe("error");
      expect(items[0].title).toContain("Cron job lỗi");
      expect(items[0].action).toEqual({ kind: "tab", tab: "ops" });

      const overviewSrc = readRepoFile("components/super/overview-section.tsx");
      expect(overviewSrc).toContain("buildSuperBellAlerts(overview)");
      expect(overviewSrc).toContain("0 cảnh báo · Mọi hệ thống đang hoạt động tốt");
    });

    it("includes tenant slug alongside name in support & audit dropdowns (BT-75)", () => {
      const commsSec = readRepoFile("components/super/comms-breakglass-sections.tsx");
      const supIdx = commsSec.indexOf("value={supForm.tenantId}");
      expect(supIdx).toBeGreaterThan(-1);
      expect(commsSec.slice(supIdx, supIdx + 400)).toContain("{t.name} ({t.slug})");

      const superConsole = readRepoFile("components/super/super-console.tsx");
      const audIdx = superConsole.indexOf("value={auditTenantFilter}");
      expect(audIdx).toBeGreaterThan(-1);
      expect(superConsole.slice(audIdx, audIdx + 600)).toContain("{t.name} ({t.slug})");
    });
  });
});
