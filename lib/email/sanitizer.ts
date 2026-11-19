import type { SystemEmailPolicyConfig } from "@/lib/super/system-settings";

export class EmailContentSecurityError extends Error {
  statusCode: number;
  code: string;

  constructor(message: string, code: string, statusCode = 422) {
    super(message);
    this.name = "EmailContentSecurityError";
    this.code = code;
    this.statusCode = statusCode;
  }
}

export function normalizeDisplayTextForSpoofCheck(raw: string): string {
  return String(raw || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Validates `fromName` against length, syntax, URL/email injection, and impersonation blocklist (C.9 / E-20).
 */
export function validateSenderDisplayName(
  rawName: string,
  blockedNames: string[],
  systemBrandNames: string[] = ["picity"]
): string {
  const trimmed = String(rawName || "").trim();
  if (trimmed.length < 2 || trimmed.length > 60) {
    throw new EmailContentSecurityError(
      "Tên hiển thị người gửi phải dài từ 2 đến 60 ký tự.",
      "INVALID_FROM_NAME",
      422
    );
  }

  if (
    trimmed.includes("\r") ||
    trimmed.includes("\n") ||
    trimmed.includes("@") ||
    trimmed.includes("<") ||
    trimmed.includes(">") ||
    /https?:\/\//i.test(trimmed) ||
    /\bwww\./i.test(trimmed) ||
    trimmed.includes("/") ||
    trimmed.includes("\\")
  ) {
    throw new EmailContentSecurityError(
      "Tên hiển thị không được chứa ký tự @, <, >, xuống dòng hoặc đường dẫn liên kết.",
      "INVALID_FROM_NAME",
      422
    );
  }

  const normalizedInput = normalizeDisplayTextForSpoofCheck(trimmed);
  const combinedBlocked = Array.from(
    new Set(
      [...systemBrandNames, ...(blockedNames || [])]
        .map(normalizeDisplayTextForSpoofCheck)
        .filter((s) => s.length >= 2)
    )
  );

  for (const term of combinedBlocked) {
    if (
      normalizedInput === term ||
      normalizedInput.startsWith(`${term} `) ||
      normalizedInput.endsWith(` ${term}`) ||
      normalizedInput.includes(` ${term} `) ||
      (term.includes(" ") && normalizedInput.includes(term))
    ) {
      throw new EmailContentSecurityError(
        "Tên hiển thị không được trùng hoặc gây nhầm lẫn với thương hiệu hệ thống, ngân hàng hoặc cơ quan nhà nước.",
        "SPOOFED_FROM_NAME",
        422
      );
    }
  }

  return trimmed;
}

const ALLOWED_SAFE_HTML_TAGS = new Set([
  "p",
  "br",
  "strong",
  "b",
  "em",
  "i",
  "u",
  "s",
  "ul",
  "ol",
  "li",
  "h1",
  "h2",
  "h3",
  "h4",
  "blockquote",
  "code",
  "pre",
  "span",
  "div",
  "hr",
  "a",
]);

function extractSafeHref(attrText: string): string | null {
  const match = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(attrText);
  const rawHref = (match?.[1] ?? match?.[2] ?? match?.[3] ?? "").trim();
  if (!rawHref) return null;

  // Allow template placeholder URLs such as {{ticketUrl}} or {{mapUrl}}
  if (/^\{\{[a-zA-Z0-9_]+\}\}$/.test(rawHref)) {
    return rawHref;
  }

  if (/^(javascript|vbscript|data):/i.test(rawHref)) {
    return null;
  }

  if (/^https:\/\//i.test(rawHref)) {
    return rawHref;
  }

  return null;
}

/**
 * Sanitizes custom HTML email templates on save (C.9 / E-21):
 * - Removes script, iframe, object, embed, svg, style, form, meta/link blocks and all `on*` event attributes.
 * - Restricts tags to a safe text formatting allowlist.
 * - Strips external `<a>` links on FREE / TRIAL / SINGLE plans (`allowExternalLinks = false`), keeping visible text.
 */
export function sanitizeEmailTemplateHtml(
  rawHtml: string,
  options: { allowExternalLinks: boolean }
): string {
  if (!rawHtml || typeof rawHtml !== "string") return "";

  let cleaned = rawHtml
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<script\b[^>]*\/?>/gi, "")
    .replace(/<iframe\b[^>]*>[\s\S]*?<\/iframe>/gi, "")
    .replace(/<iframe\b[^>]*\/?>/gi, "")
    .replace(/<object\b[^>]*>[\s\S]*?<\/object>/gi, "")
    .replace(/<embed\b[^>]*>/gi, "")
    .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, "")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "")
    .replace(/<form\b[^>]*>[\s\S]*?<\/form>/gi, "")
    .replace(/<(meta|link|base|noscript)\b[^>]*>/gi, "");

  // When external links are disallowed (FREE / TRIAL / SINGLE), unwrap external <a> tags into plain text
  // while preserving internal ticket placeholders such as {{ticketUrl}}
  if (!options.allowExternalLinks) {
    cleaned = cleaned
      .replace(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi, (full, attrs, innerText) => {
        const href = extractSafeHref(attrs || "");
        if (href && /^\{\{[a-zA-Z0-9_]+\}\}$/.test(href)) {
          return full;
        }
        return innerText;
      })
      .replace(/\bhttps?:\/\/[^\s<"']+/gi, "");
  }

  // Strip unsafe tags and strip all inline event handlers / disallowed attributes
  cleaned = cleaned.replace(/<\/?([a-zA-Z0-9-]+)([^>]*)>/g, (full, tagRaw, attrsRaw) => {
    const tag = String(tagRaw || "").toLowerCase();
    const isClosing = full.startsWith("</");

    if (!ALLOWED_SAFE_HTML_TAGS.has(tag)) {
      return "";
    }
    if (isClosing) {
      return `</${tag}>`;
    }
    if (tag === "br" || tag === "hr") {
      return `<${tag} />`;
    }
    if (tag === "a") {
      const safeHref = extractSafeHref(attrsRaw || "");
      if (!safeHref) return "";
      const isTemplateVar = /^\{\{[a-zA-Z0-9_]+\}\}$/.test(safeHref);
      if (!options.allowExternalLinks && !isTemplateVar) {
        return "";
      }
      const escapedHref = safeHref.replace(/"/g, "&quot;");
      return `<a href="${escapedHref}" target="_blank" rel="noopener noreferrer">`;
    }

    // Preserve safe formatting tags without `on*`, `style`, or unsafe attributes
    return `<${tag}>`;
  });

  // Neutralize stray `javascript:` pseudo-protocols that remained in plain text
  cleaned = cleaned.replace(/javascript\s*:/gi, "");
  return cleaned.trim();
}

export function extractBlockedNamesFromPolicy(
  policy: Partial<SystemEmailPolicyConfig> | null | undefined
): string[] {
  return Array.isArray(policy?.blockedSenderDisplayNames)
    ? policy.blockedSenderDisplayNames
    : [];
}
