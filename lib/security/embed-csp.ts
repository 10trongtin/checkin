/**
 * Builds the HTTP Content-Security-Policy `frame-ancestors` directive
 * for the embeddable registration route (`/e/[eventSlug]/embed`, §26.3).
 *
 * Security rules (§26.3, AGENTS.md):
 * - Fail closed (`frame-ancestors 'none';`) when embedding is disabled or empty.
 * - Never emit wildcard `*` anywhere.
 * - Accept only explicit `http://` or `https://` origins (with optional port).
 */
export function buildEmbedFrameAncestorsHeader(embedConfig?: {
  enabled?: boolean;
  allowedOrigins?: unknown;
} | null): string {
  if (!embedConfig?.enabled || !Array.isArray(embedConfig.allowedOrigins)) {
    return "frame-ancestors 'none';";
  }

  const safeOrigins = Array.from(
    new Set(
      embedConfig.allowedOrigins
        .filter((origin): origin is string => typeof origin === "string")
        .map((origin) => origin.trim())
        .filter(
          (origin) =>
            origin.length > 0 &&
            !origin.includes("*") &&
            /^https?:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(origin)
        )
    )
  );

  if (safeOrigins.length === 0) {
    return "frame-ancestors 'none';";
  }

  return `frame-ancestors 'self' ${safeOrigins.join(" ")};`;
}
