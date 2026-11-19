/**
 * Pure UI presentation helpers for GÓI M (Tích hợp Email, Tên miền riêng, Gói & Nâng cấp).
 * Keeps UI state logic deterministic, decoupled from backend business rules, and unit-testable.
 */

export interface DomainAddFormStateInput {
  saasEnabled: boolean;
  customDomainsEnabled: boolean;
  disabledBySuperAdmin?: boolean;
  maxDomains: number | null;
  currentCount: number;
}

export interface DomainAddFormState {
  mode: "SAAS_DISABLED" | "DISABLED_BY_SUPER_ADMIN" | "PLAN_LOCKED" | "SHOW_FORM";
  formDisabled: boolean;
  atPlanLimit: boolean;
  limitReason: string | null;
}

/**
 * M1 + M9 (§18 Phase 1, §2.2 Phase 2 FINAL v2, §9.1 Phase 1):
 * - When `allowCustomDomains = false` (Super Admin disabled), hide the add form per §9.1.
 * - When plan allows 0 custom domains, show locked state + upgrade CTA per §2.2 line 167.
 * - When `maxDomains > 0` and event reached limit (e.g. 1/1), KEEP the form visible in disabled state
 *   with a clear 1-sentence reason so the user never hits a dead end.
 */
export function resolveDomainAddFormState(input: DomainAddFormStateInput): DomainAddFormState {
  if (!input.saasEnabled) {
    return {
      mode: "SAAS_DISABLED",
      formDisabled: true,
      atPlanLimit: false,
      limitReason: null,
    };
  }

  if (input.disabledBySuperAdmin) {
    return {
      mode: "DISABLED_BY_SUPER_ADMIN",
      formDisabled: true,
      atPlanLimit: false,
      limitReason: null,
    };
  }

  if (!input.customDomainsEnabled || (input.maxDomains !== null && input.maxDomains <= 0)) {
    return {
      mode: "PLAN_LOCKED",
      formDisabled: true,
      atPlanLimit: true,
      limitReason:
        "Gói dịch vụ hiện tại chưa bao gồm tên miền riêng (0 / sự kiện). Nâng cấp gói để gắn tên miền riêng cho sự kiện.",
    };
  }

  const atPlanLimit = input.maxDomains !== null && input.currentCount >= input.maxDomains;

  return {
    mode: "SHOW_FORM",
    formDisabled: atPlanLimit,
    atPlanLimit,
    limitReason: atPlanLimit
      ? `Sự kiện này đã dùng hết ${input.maxDomains} tên miền riêng. Gỡ tên miền cũ bên dưới để thêm tên miền khác, hoặc nâng cấp gói để tăng hạn mức.`
      : null,
  };
}

export interface FromEmailFieldStateInput {
  level?: 1 | 2 | number;
  systemFallbackActive?: boolean;
  customEmailServerEnabled?: boolean;
}

export interface FromEmailFieldState {
  label: string;
  readOnly: boolean;
  helperText: string;
}

/**
 * M3 (§10.5 Phase 1):
 * Resolves a single consistent label and read-only state for the "Địa chỉ gửi" field based strictly
 * on actual sending level / mail server configuration — NEVER on whether the technical section is expanded.
 */
export function resolveFromEmailFieldState(
  settings: FromEmailFieldStateInput | null | undefined
): FromEmailFieldState {
  if (settings?.level === 2) {
    return {
      label: "Địa chỉ gửi — Mức 2: địa chỉ trên tên miền riêng của bạn",
      readOnly: false,
      helperText:
        "Đang gửi từ địa chỉ trên tên miền riêng đã hoàn tất xác thực (Mức 2). Bạn có thể chỉnh sửa trực tiếp hoặc đổi ở mục Tên miền riêng bên trên.",
    };
  }

  if (settings && settings.systemFallbackActive === false) {
    return {
      label: "Địa chỉ gửi — Theo máy chủ gửi thư riêng của tổ chức",
      readOnly: !settings.customEmailServerEnabled,
      helperText:
        "Địa chỉ gửi đã xác thực trên máy chủ gửi thư riêng của tổ chức (khớp với thông tin cấu hình ở mục kỹ thuật bên dưới).",
    };
  }

  return {
    label: "Địa chỉ gửi — Mức 1: địa chỉ mặc định của hệ thống (chỉ đọc)",
    readOnly: true,
    helperText:
      "Địa chỉ mặc định do hệ thống cấp để tránh rơi vào thư rác — bạn không cần tự chỉnh sửa ô này.",
  };
}

export interface DomainEmailConfigSummary {
  domainStatus?: string;
  configured?: boolean;
  level2Ready?: boolean;
}

/**
 * M7 (§10.5, §17.6):
 * Auto-expand the "Gửi bằng địa chỉ email tên miền riêng" section when arriving via anchor
 * or when the tenant already has a verified (ACTIVE) or configured custom domain.
 * Keep collapsed by default when the tenant has no verified custom domain yet.
 */
export function shouldAutoExpandCustomDomainEmail(
  configs: DomainEmailConfigSummary[] | null | undefined,
  hash?: string | null
): boolean {
  if (hash === "#custom-domain-email") {
    return true;
  }
  if (!Array.isArray(configs) || configs.length === 0) {
    return false;
  }
  return configs.some(
    (c) => c.domainStatus === "ACTIVE" || Boolean(c.configured) || Boolean(c.level2Ready)
  );
}

/**
 * M2: Formats each option in the event selector dropdown on the Custom Domains page.
 */
export function formatEventDomainOptionLabel(
  ev: { name: string; status: string; domainCount?: number },
  maxDomains: number | null
): string {
  const count = ev.domainCount ?? 0;
  const quotaText = maxDomains !== null ? `${count}/${maxDomains}` : `${count}/Không giới hạn`;
  return `${ev.name} — ${ev.status} (${quotaText})`;
}

/**
 * M10: Plain-Vietnamese 1-line explanations for email authentication terms (SPF / DKIM / DMARC).
 */
export function getEmailDnsRecordExplanation(key: string): string {
  switch (key.toUpperCase()) {
    case "SPF":
      return "Dòng này cho phép máy chủ gửi thư thay mặt tên miền của bạn (tránh bị coi là giả mạo).";
    case "DKIM":
      return "Dòng này gắn chữ ký điện tử cho mỗi email để chứng minh thư thật, không bị chỉnh sửa.";
    case "DMARC":
      return "Dòng này hướng dẫn Gmail, Outlook bảo vệ tên miền của bạn, hạn chế rơi vào mục thư rác.";
    default:
      return "Dòng xác thực giúp chứng minh email gửi từ tên miền của bạn là thật, không phải thư rác.";
  }
}

export interface EmailDnsRecordLike {
  key: string;
  type: string;
  host: string;
  recommendedValue: string;
  verified?: boolean;
}

/**
 * M6 (§10.5): Builds a ready-to-send IT copy bundle containing all 3 email authentication lines (SPF/DKIM/DMARC).
 */
export function buildEmailDnsItBundle(
  senderDomain: string,
  records: EmailDnsRecordLike[]
): string {
  const cleanDomain = senderDomain.trim() || "ten-mien-cua-ban.vn";
  const lines = [
    `Nhờ anh/chị IT thêm giúp ${records.length} dòng xác thực gửi email (SPF, DKIM, DMARC) cho tên miền ${cleanDomain}:`,
    "(Lưu ý: 3 dòng này dùng để xác thực email gửi đi, khác với 2 dòng trỏ tên miền web của sự kiện — cần cấu hình đủ cả hai.)",
    "",
  ];
  records.forEach((rec, idx) => {
    lines.push(
      `${idx + 1}) ${rec.key} (Loại ${rec.type}) | Tên/Host: ${rec.host} | Giá trị: ${rec.recommendedValue}`
    );
  });
  lines.push(
    "",
    "Sau khi thêm xong anh/chị nhắn lại để bên em kiểm tra và bật gửi email từ tên miền riêng nhé. Cảm ơn anh/chị!"
  );
  return lines.join("\n");
}
