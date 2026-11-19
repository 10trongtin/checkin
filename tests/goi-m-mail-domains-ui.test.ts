import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildEmailDnsItBundle,
  formatEventDomainOptionLabel,
  getEmailDnsRecordExplanation,
  resolveDomainAddFormState,
  resolveFromEmailFieldState,
  shouldAutoExpandCustomDomainEmail,
} from "@/lib/admin/mail-domain-ui";
import { getEffectiveLimits } from "@/lib/billing/plan-catalog";
import { can } from "@/lib/billing/can";
import { ADMIN_NAV_ITEMS } from "@/components/admin/admin-nav";

function readRepoFile(...segments: string[]): string {
  return fs.readFileSync(path.join(process.cwd(), ...segments), "utf8");
}

describe("GÓI M — Tích hợp Email + Tên miền riêng + Gói & Nâng cấp (M1–M10)", () => {
  it("M1: keeps 'Gắn tên miền riêng mới' form visible & disabled at limit (1/1), re-enables at 0/1, and shows lock/upgrade at 0", () => {
    // At limit 1/1 -> form MUST stay visible, disabled, with exact 1-sentence dynamic reason
    const atLimit = resolveDomainAddFormState({
      saasEnabled: true,
      customDomainsEnabled: true,
      disabledBySuperAdmin: false,
      maxDomains: 1,
      currentCount: 1,
    });
    expect(atLimit.mode).toBe("SHOW_FORM");
    expect(atLimit.formDisabled).toBe(true);
    expect(atLimit.atPlanLimit).toBe(true);
    expect(atLimit.limitReason).toBe(
      "Sự kiện này đã dùng hết 1 tên miền riêng. Gỡ tên miền cũ bên dưới để thêm tên miền khác, hoặc nâng cấp gói để tăng hạn mức."
    );

    // Also works dynamically for limit 2/2 (no hardcoded "1")
    const atLimit2 = resolveDomainAddFormState({
      saasEnabled: true,
      customDomainsEnabled: true,
      disabledBySuperAdmin: false,
      maxDomains: 2,
      currentCount: 2,
    });
    expect(atLimit2.mode).toBe("SHOW_FORM");
    expect(atLimit2.formDisabled).toBe(true);
    expect(atLimit2.limitReason).toContain("Sự kiện này đã dùng hết 2 tên miền riêng.");

    // After removing domain (0/1) -> form re-enables
    const belowLimit = resolveDomainAddFormState({
      saasEnabled: true,
      customDomainsEnabled: true,
      disabledBySuperAdmin: false,
      maxDomains: 1,
      currentCount: 0,
    });
    expect(belowLimit.mode).toBe("SHOW_FORM");
    expect(belowLimit.formDisabled).toBe(false);
    expect(belowLimit.atPlanLimit).toBe(false);
    expect(belowLimit.limitReason).toBeNull();

    // Plan limit = 0 -> locked state with upgrade CTA (§2.2 line 167)
    const planLocked = resolveDomainAddFormState({
      saasEnabled: true,
      customDomainsEnabled: false,
      disabledBySuperAdmin: false,
      maxDomains: 0,
      currentCount: 0,
    });
    expect(planLocked.mode).toBe("PLAN_LOCKED");
    expect(planLocked.formDisabled).toBe(true);

    // Super Admin allowCustomDomains = false -> hides add form (§9.1)
    const disabledBySa = resolveDomainAddFormState({
      saasEnabled: true,
      customDomainsEnabled: false,
      disabledBySuperAdmin: true,
      maxDomains: 0,
      currentCount: 0,
    });
    expect(disabledBySa.mode).toBe("DISABLED_BY_SUPER_ADMIN");
    expect(disabledBySa.formDisabled).toBe(true);

    // Source verification: form stays rendered via addFormState.mode === SHOW_FORM and remove button is directly visible
    const domainsPage = readRepoFile("app", "admin", "events", "[id]", "domains", "page.tsx");
    expect(domainsPage).toContain('data-testid="add-domain-form"');
    expect(domainsPage).toContain("disabled={adding || addFormState.formDisabled}");
    expect(domainsPage).toContain("Đang dùng: <strong>{currentCount}/{maxDomains}</strong> tên miền cho sự kiện này");
    expect(domainsPage).toContain("Gỡ tên miền riêng");
    expect(domainsPage).toContain("Nâng cấp để dùng");
  });

  it("M2: event selector lists name + status + quota (0/1) and Cài đặt → Tên miền riêng routes to event picker instead of latestEventId", () => {
    expect(
      formatEventDomainOptionLabel({ name: "Lễ mở bán Sky Park", status: "OPEN", domainCount: 0 }, 1)
    ).toBe("Lễ mở bán Sky Park — OPEN (0/1)");
    expect(
      formatEventDomainOptionLabel({ name: "Sự kiện nháp", status: "DRAFT", domainCount: 1 }, 2)
    ).toBe("Sự kiện nháp — DRAFT (1/2)");

    const navSrc = readRepoFile("components", "admin", "admin-nav.tsx");
    expect(ADMIN_NAV_ITEMS).toHaveLength(5);
    expect(navSrc).toContain('{ href: "/admin/settings/domains", label: "Tên miền riêng" }');
    expect(navSrc).not.toContain('rawHref === "/admin/settings#domains"');

    const pickerSrc = readRepoFile("app", "admin", "settings", "domains", "page.tsx");
    expect(pickerSrc).toContain("if (list.length === 1)");
    expect(pickerSrc).toContain("router.replace(`/admin/events/${list[0].id}/domains`)");
    expect(pickerSrc).toContain("Tên miền riêng — Chọn sự kiện");

    const domainsPage = readRepoFile("app", "admin", "events", "[id]", "domains", "page.tsx");
    expect(domainsPage).toContain('data-testid="domain-event-selector"');
    expect(domainsPage).toContain("formatEventDomainOptionLabel(ev, maxDomains)");
    expect(domainsPage).toContain("Tên miền riêng — {data.event.name}");
  });

  it("M3: 'Địa chỉ gửi' label and readOnly state reflect actual sending level and NEVER change with showAdvanced toggle", () => {
    // Level 1 system default -> strictly read-only with exact spec label
    const level1System = resolveFromEmailFieldState({
      level: 1,
      systemFallbackActive: true,
      customEmailServerEnabled: true,
    });
    expect(level1System.label).toBe(
      "Địa chỉ gửi — Mức 1: địa chỉ mặc định của hệ thống (chỉ đọc)"
    );
    expect(level1System.readOnly).toBe(true);

    // Level 2 verified custom domain -> editable with exact spec label
    const level2 = resolveFromEmailFieldState({
      level: 2,
      systemFallbackActive: true,
      customEmailServerEnabled: false,
    });
    expect(level2.label).toBe("Địa chỉ gửi — Mức 2: địa chỉ trên tên miền riêng của bạn");
    expect(level2.readOnly).toBe(false);

    // Tenant using own configured mail server (e.g. BREVO) -> label consistent with banner, NEVER says "cố định theo hệ thống"
    const ownMailServer = resolveFromEmailFieldState({
      level: 1,
      systemFallbackActive: false,
      customEmailServerEnabled: true,
    });
    expect(ownMailServer.label).not.toContain("cố định theo hệ thống");
    expect(ownMailServer.label).toContain("máy chủ gửi thư riêng");
    expect(ownMailServer.readOnly).toBe(false);

    // Static check: email page uses resolveFromEmailFieldState and never ties #email-from-address label/readOnly to showAdvanced
    const emailPage = readRepoFile("app", "admin", "settings", "email", "page.tsx");
    expect(emailPage).toContain("const fromEmailField = resolveFromEmailFieldState(settings);");
    expect(emailPage).toContain("{fromEmailField.label}");
    expect(emailPage).toContain("readOnly={fromEmailField.readOnly}");
    expect(emailPage).toContain("disabled={fromEmailField.readOnly}");
    expect(emailPage).not.toContain("(cố định theo hệ thống)");
    expect(emailPage).not.toContain("settings?.customEmailServerEnabled && showAdvanced\n                  ? \"(theo máy chủ riêng)\"");
  });

  it("M4: fixes navigation path from 'Sự kiện → Tên miền riêng' to 'Cài đặt → Tên miền riêng' with direct button", () => {
    const emailPage = readRepoFile("app", "admin", "settings", "email", "page.tsx");
    expect(emailPage).not.toContain("Sự kiện → Tên miền riêng");
    expect(emailPage).toContain("Cài đặt → Tên miền riêng");
    expect(emailPage).toContain("hoặc mở tab");
    expect(emailPage).toContain('href="/admin/settings/domains"');
    expect(emailPage).toContain('data-testid="goto-domains-from-email"');
  });

  it("M5: unifies DNS wait time to '15 phút tới 24 giờ' with zero '2 giờ' across all 3 pages & domains lib", () => {
    const filesToCheck = [
      readRepoFile("app", "admin", "settings", "email", "page.tsx"),
      readRepoFile("app", "admin", "events", "[id]", "domains", "page.tsx"),
      readRepoFile("app", "admin", "billing", "page.tsx"),
      readRepoFile("lib", "saas", "domains.ts"),
    ];
    for (const src of filesToCheck) {
      expect(src).not.toContain("2 giờ");
    }
    expect(filesToCheck[1]).toContain("15 phút tới 24 giờ");
    expect(filesToCheck[3]).toContain("15 phút tới 24 giờ");
  });

  it("M6: clearly distinguishes 2 web domain lines vs 3 email SPF/DKIM/DMARC lines and reassures Mức 1 sending", () => {
    const bundle = buildEmailDnsItBundle("example.vn", [
      { key: "SPF", type: "TXT", host: "example.vn", recommendedValue: "v=spf1 ~all" },
      { key: "DKIM", type: "TXT", host: "mail._domainkey.example.vn", recommendedValue: "v=DKIM1; p=..." },
      { key: "DMARC", type: "TXT", host: "_dmarc.example.vn", recommendedValue: "v=DMARC1; p=none" },
    ]);
    expect(bundle).toContain("SPF");
    expect(bundle).toContain("DKIM");
    expect(bundle).toContain("DMARC");
    expect(bundle).toContain("khác với 2 dòng trỏ tên miền web");

    const domainsPage = readRepoFile("app", "admin", "events", "[id]", "domains", "page.tsx");
    expect(domainsPage).toContain("CNAME + mã xác minh TXT");
    expect(domainsPage).toContain("3 dòng xác thực riêng");

    const emailPage = readRepoFile("app", "admin", "settings", "email", "page.tsx");
    expect(emailPage).toContain("3 dòng này khác với 2 dòng trỏ tên miền web ở trang");
    expect(emailPage).toContain("Mức 1 từ địa chỉ mặc định");
    expect(emailPage).toContain("Đạt");
    expect(emailPage).toContain("Chưa đạt");
  });

  it("M7: links directly to #custom-domain-email, auto-expands for verified domains or anchor, and shows ACTIVE hint", () => {
    expect(shouldAutoExpandCustomDomainEmail([], "")).toBe(false);
    expect(shouldAutoExpandCustomDomainEmail([{ domainStatus: "PENDING_DNS", configured: false }], "")).toBe(false);
    expect(shouldAutoExpandCustomDomainEmail([{ domainStatus: "ACTIVE", configured: false }], "")).toBe(true);
    expect(shouldAutoExpandCustomDomainEmail([], "#custom-domain-email")).toBe(true);

    const domainsPage = readRepoFile("app", "admin", "events", "[id]", "domains", "page.tsx");
    expect(domainsPage).toContain('href="/admin/settings/email#custom-domain-email"');
    expect(domainsPage).toContain("Tên miền đã sẵn sàng — bạn có thể gửi email từ địa chỉ trên tên miền này.");

    const emailPage = readRepoFile("app", "admin", "settings", "email", "page.tsx");
    expect(emailPage).toContain('id="custom-domain-email"');
    expect(emailPage).toContain("scrollIntoView");
    expect(emailPage).toContain(
      "Chỉ dùng được sau khi bạn gắn tên miền riêng cho sự kiện và xác thực xong 3 dòng"
    );
  });

  it("M8: Billing page shows dynamic custom domain quota per plan card, locked CTA when 0, and follows BT-09 & §18.2 labels", () => {
    const billingPage = readRepoFile("app", "admin", "billing", "page.tsx");
    expect(billingPage).toContain("p.maxCustomDomains");
    expect(billingPage).toContain("Tên miền riêng:");
    expect(billingPage).toContain("/ sự kiện");
    expect(billingPage).toContain("Nâng cấp để dùng");
    expect(billingPage).toContain('data-testid="billing-custom-domain-locked"');

    // Rule 7: BT-09 (no LCD, no duyệt khung giờ) and §18.2 (no Webhook/embed/API in buyer labels)
    expect(billingPage).not.toContain("LCD");
    expect(billingPage).not.toContain("Webhook");
    expect(billingPage).not.toContain("duyệt khung giờ");
    expect(billingPage).toContain("màn chào sự kiện");
    expect(billingPage).toContain("Đẩy dữ liệu đăng ký sang bảng tính / hệ thống khác");
    expect(billingPage).toContain("Nhúng form vào website của bạn");
  });

  it("M9: verifies getEffectiveLimits & can('manage_domain') precedence, allowCustomDomains=false, and maxCustomDomainsPerEvent=0", () => {
    const nowDate = new Date("2026-11-19T02:00:00.000Z");

    // Seed defaults per §2.2 v2
    expect(
      getEffectiveLimits(
        { plan: "STANDARD", registrationSource: "TRIAL", planExpiresAt: "2026-11-25T00:00:00.000Z" },
        { billingEnabled: true, currentNow: nowDate }
      ).maxCustomDomainsPerEvent
    ).toBe(1);
    expect(
      getEffectiveLimits(
        { plan: "STANDARD", registrationSource: "TRIAL", planExpiresAt: "2026-11-01T00:00:00.000Z" },
        { billingEnabled: true, currentNow: nowDate }
      ).maxCustomDomainsPerEvent
    ).toBe(0);
    expect(
      getEffectiveLimits({ plan: "STANDARD", registrationSource: "MANUAL" }, { billingEnabled: false })
        .maxCustomDomainsPerEvent
    ).toBe(0);
    expect(
      getEffectiveLimits({ plan: "PREMIUM", registrationSource: "MANUAL" }, { billingEnabled: false })
        .maxCustomDomainsPerEvent
    ).toBe(2);
    expect(
      getEffectiveLimits({ plan: "INTERNAL", registrationSource: "MANUAL" }, { billingEnabled: false })
        .maxCustomDomainsPerEvent
    ).toBe(1);

    // Super Admin planLimits override wins
    expect(
      getEffectiveLimits(
        {
          plan: "INTERNAL",
          registrationSource: "MANUAL",
          planLimits: { maxCustomDomainsPerEvent: 3 },
        },
        { billingEnabled: true, currentNow: nowDate }
      ).maxCustomDomainsPerEvent
    ).toBe(3);

    // allowCustomDomains = false -> forced to 0 & blocked 403 PLAN_FEATURE_LOCKED
    const blockedByFlag = can(
      {
        id: "t-flag-off",
        plan: "PREMIUM",
        registrationSource: "MANUAL",
        allowCustomDomains: false,
      },
      null,
      "manage_domain",
      { billingEnabled: true, currentNow: nowDate, usage: { eventDomainsCount: 0 } }
    );
    expect(blockedByFlag.allowed).toBe(false);
    expect(blockedByFlag.statusCode).toBe(403);
    expect(blockedByFlag.code).toBe("PLAN_FEATURE_LOCKED");
    expect(blockedByFlag.effectiveLimits.maxCustomDomainsPerEvent).toBe(0);

    // maxCustomDomainsPerEvent = 0 -> blocked 403 PLAN_FEATURE_LOCKED
    const blockedByZero = can(
      {
        id: "t-zero",
        plan: "PREMIUM",
        registrationSource: "MANUAL",
        allowCustomDomains: true,
        maxCustomDomainsPerEvent: 0,
      },
      null,
      "manage_domain",
      { billingEnabled: true, currentNow: nowDate, usage: { eventDomainsCount: 0 } }
    );
    expect(blockedByZero.allowed).toBe(false);
    expect(blockedByZero.statusCode).toBe(403);
    expect(blockedByZero.code).toBe("PLAN_FEATURE_LOCKED");

    // Reaching domain limit (1/1) -> blocked 422 PLAN_DOMAIN_LIMIT
    const atLimit = can(
      {
        id: "t-limit",
        plan: "INTERNAL",
        registrationSource: "MANUAL",
        allowCustomDomains: true,
      },
      null,
      "manage_domain",
      { billingEnabled: true, currentNow: nowDate, usage: { eventDomainsCount: 1 } }
    );
    expect(atLimit.allowed).toBe(false);
    expect(atLimit.statusCode).toBe(422);
    expect(atLimit.code).toBe("PLAN_DOMAIN_LIMIT");
  });

  it("M10: provides plain-language explanations for technical terms and documents real check cadence in DECISIONS-LOG.md", () => {
    expect(getEmailDnsRecordExplanation("SPF")).toContain("cho phép máy chủ gửi thư");
    expect(getEmailDnsRecordExplanation("DKIM")).toContain("chữ ký điện tử");
    expect(getEmailDnsRecordExplanation("DMARC")).toContain("thư rác");

    const domainsPage = readRepoFile("app", "admin", "events", "[id]", "domains", "page.tsx");
    expect(domainsPage).toContain("Dòng CNAME này bảo trình duyệt: tên miền này trỏ về hệ thống check-in.");
    expect(domainsPage).toContain("chứng minh bạn là chủ");
    expect(domainsPage).toContain("tắt chế độ trung gian Proxy");
    expect(domainsPage).toContain("khi bạn mở trang này");

    const emailPage = readRepoFile("app", "admin", "settings", "email", "page.tsx");
    expect(emailPage).toContain("Áp dụng chung cho mọi sự kiện thuộc tổ chức của bạn");
    expect(emailPage).toContain("Máy chủ gửi Email riêng (SMTP / ESP) đang tắt");
    expect(emailPage).not.toContain("ESP riêng (");
    expect(emailPage).toContain("SMTP / ESP là dịch vụ máy chủ gửi email riêng");

    const decisionsLog = readRepoFile("DECISIONS-LOG.md");
    expect(decisionsLog).toContain("6.1. M9");
    expect(decisionsLog).toContain("6.2. M10");
    expect(decisionsLog).toContain("getEffectiveLimits");
    expect(decisionsLog).toContain("runBackgroundDomainHealthChecks");
  });
});
