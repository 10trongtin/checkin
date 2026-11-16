import crypto from "crypto";

/**
 * Phone number normalization (§6.1):
 * Raw input may contain spaces, dashes, dots, or "+84" / "84".
 * Normalizes to "0xxxxxxxxx" (10 digits, starts with 0).
 * Regex after normalization: ^0[0-9]{9}$
 */
export function normalizePhone(raw: string): { valid: boolean; normalized: string } {
  if (!raw || typeof raw !== "string") {
    return { valid: false, normalized: "" };
  }

  // Remove whitespace, dashes, dots, brackets
  let cleaned = raw.replace(/[\s\-\.\(\)]/g, "");

  // Convert leading +84 or 84 to 0
  if (cleaned.startsWith("+84")) {
    cleaned = "0" + cleaned.slice(3);
  } else if (cleaned.startsWith("84") && cleaned.length === 11) {
    cleaned = "0" + cleaned.slice(2);
  }

  const isValid = /^0[0-9]{9}$/.test(cleaned);
  return {
    valid: isValid,
    normalized: cleaned,
  };
}

/**
 * Validates email format (§6.1):
 * Standard email format, max 120 chars, domain part lowercased.
 */
export function normalizeAndValidateEmail(raw: string): { valid: boolean; normalized: string } {
  if (!raw || typeof raw !== "string") {
    return { valid: false, normalized: "" };
  }

  const trimmed = raw.trim();
  if (trimmed.length > 120 || trimmed.length === 0) {
    return { valid: false, normalized: "" };
  }

  const parts = trimmed.split("@");
  if (parts.length !== 2) {
    return { valid: false, normalized: "" };
  }

  const [local, domain] = parts;
  if (!local || !domain) {
    return { valid: false, normalized: "" };
  }

  // Standard email regex
  const emailRegex = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;
  const normalized = `${local}@${domain.toLowerCase()}`;

  const isValid = emailRegex.test(normalized);
  return {
    valid: isValid,
    normalized,
  };
}

/**
 * Strips HTML tags to prevent XSS (§6.1, §12.1).
 */
export function stripHtml(input: string): string {
  if (!input || typeof input !== "string") return "";
  return input.replace(/<[^>]*>/g, "").trim();
}

/**
 * Masks full name for duplicate phone response (§6.5):
 * Example: "Nguyễn Văn An" -> "Nguyễn V** A*"
 * Retains the first word (family name), masks middle words and given name.
 */
export function maskFullName(fullName: string): string {
  if (!fullName) return "***";
  const words = fullName.trim().split(/\s+/);
  if (words.length === 1) {
    const single = words[0];
    if (single.length <= 2) return `${single[0]}*`;
    return `${single[0]}${"*".repeat(single.length - 1)}`;
  }

  const firstWord = words[0];
  const maskedOthers = words.slice(1).map((w) => {
    if (w.length <= 1) return `${w}*`;
    return `${w[0]}${"*".repeat(Math.max(1, w.length - 1))}`;
  });

  return `${firstWord} ${maskedOthers.join(" ")}`;
}

/**
 * Computes SHA-256 hash of consent text (§25.9, §25.11).
 */
export function hashConsentText(text: string): string {
  return crypto.createHash("sha256").update(text.trim(), "utf8").digest("hex");
}

export interface CustomFieldDefinition {
  key: string;
  label?: string;
  type?: "text" | "number" | "select";
  required?: boolean;
  enabled?: boolean;
  options?: string[];
}

export type CustomFieldsValidationResult =
  | { valid: true; sanitized: Record<string, string | number> }
  | {
      valid: false;
      code: "MISSING_CUSTOM_FIELD" | "INVALID_CUSTOM_FIELD";
      message: string;
      fields: Record<string, string>;
    };

/**
 * Validates and sanitizes configured event formConfig.customFields (#18).
 * Reused identically by both public registration and booth walk-in registration.
 */
export function validateAndSanitizeCustomFields(
  rawFormConfig: any,
  rawInputCustom: any,
  enforceRequired = true
): CustomFieldsValidationResult {
  const configuredCustomFields: CustomFieldDefinition[] = Array.isArray(rawFormConfig?.customFields)
    ? rawFormConfig.customFields.filter((f: any) => f && f.key && f.enabled !== false)
    : [];

  const sanitized: Record<string, string | number> = {};
  const inputCustom =
    rawInputCustom && typeof rawInputCustom === "object" && !Array.isArray(rawInputCustom)
      ? rawInputCustom
      : {};

  for (const cf of configuredCustomFields) {
    const rawVal = inputCustom[cf.key];
    const cleanVal =
      rawVal !== undefined && rawVal !== null ? stripHtml(String(rawVal)).trim() : "";

    if (enforceRequired && cf.required && !cleanVal) {
      return {
        valid: false,
        code: "MISSING_CUSTOM_FIELD",
        message: `Vui lòng điền thông tin: ${cf.label || cf.key}`,
        fields: {
          [`customFields.${cf.key}`]: `Vui lòng nhập ${cf.label || cf.key}`,
        },
      };
    }

    if (cleanVal !== "") {
      if (cf.type === "number") {
        const numVal = Number(cleanVal);
        if (!Number.isFinite(numVal)) {
          return {
            valid: false,
            code: "INVALID_CUSTOM_FIELD",
            message: `Trường "${cf.label || cf.key}" phải là số hợp lệ`,
            fields: {
              [`customFields.${cf.key}`]: "Vui lòng nhập giá trị số hợp lệ",
            },
          };
        }
        sanitized[cf.key] = numVal;
      } else if (cf.type === "select" && Array.isArray(cf.options) && cf.options.length > 0) {
        const allowedOptions = cf.options.map((o) => String(o));
        if (!allowedOptions.includes(cleanVal)) {
          return {
            valid: false,
            code: "INVALID_CUSTOM_FIELD",
            message: `Giá trị lựa chọn không hợp lệ cho trường "${cf.label || cf.key}"`,
            fields: {
              [`customFields.${cf.key}`]: "Giá trị không thuộc danh sách cho phép",
            },
          };
        }
        sanitized[cf.key] = cleanVal;
      } else {
        sanitized[cf.key] = cleanVal;
      }
    }
  }

  for (const [k, v] of Object.entries(inputCustom)) {
    if (sanitized[k] === undefined && v !== undefined && v !== null) {
      const cleaned = stripHtml(String(v)).trim();
      if (cleaned !== "") sanitized[k] = cleaned;
    }
  }

  return { valid: true, sanitized };
}
