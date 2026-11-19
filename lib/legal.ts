/**
 * Single source of truth for Legal & Privacy Policy version tags (§25.9, §4.3).
 * Configured via NEXT_PUBLIC_LEGAL_VERSION / NEXT_PUBLIC_PRIVACY_VERSION / NEXT_PUBLIC_TERMS_VERSION
 * so Staging and Production can bump legal versions without scattering hardcoded strings.
 */
export const DEFAULT_LEGAL_DOCUMENT_VERSION =
  process.env.NEXT_PUBLIC_LEGAL_VERSION?.trim() || "2026-11-v1";

export const DEFAULT_PRIVACY_VERSION =
  process.env.NEXT_PUBLIC_PRIVACY_VERSION?.trim() || DEFAULT_LEGAL_DOCUMENT_VERSION;

export const DEFAULT_TERMS_VERSION =
  process.env.NEXT_PUBLIC_TERMS_VERSION?.trim() || DEFAULT_LEGAL_DOCUMENT_VERSION;
