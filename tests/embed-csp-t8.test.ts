import { describe, it, expect } from "vitest";
import { buildEmbedFrameAncestorsHeader } from "@/lib/security/embed-csp";

describe("Embed CSP frame-ancestors builder (§26.3)", () => {
  it("fails closed when embedConfig is missing or disabled", () => {
    expect(buildEmbedFrameAncestorsHeader(undefined)).toBe("frame-ancestors 'none';");
    expect(buildEmbedFrameAncestorsHeader(null)).toBe("frame-ancestors 'none';");
    expect(
      buildEmbedFrameAncestorsHeader({
        enabled: false,
        allowedOrigins: ["https://picity.vn"],
      })
    ).toBe("frame-ancestors 'none';");
  });

  it("strips wildcard origins and unsafe patterns, falling back to none", () => {
    expect(
      buildEmbedFrameAncestorsHeader({
        enabled: true,
        allowedOrigins: ["*", "https://*.picity.vn", "javascript:alert(1)"],
      })
    ).toBe("frame-ancestors 'none';");
  });

  it("emits 'self' plus deduplicated valid origins when enabled", () => {
    expect(
      buildEmbedFrameAncestorsHeader({
        enabled: true,
        allowedOrigins: [
          " https://picity.vn ",
          "http://127.0.0.1:4101",
          "https://picity.vn",
          "*",
        ],
      })
    ).toBe("frame-ancestors 'self' https://picity.vn http://127.0.0.1:4101;");
  });
});
