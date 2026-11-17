import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

describe("BT-77 — Tenant announcement content & body synchronization", () => {
  it("renders fallback content || body in CommsSection and syncs both columns in support service", () => {
    const commsSrc = fs.readFileSync(
      path.join(process.cwd(), "components", "super", "comms-breakglass-sections.tsx"),
      "utf8"
    );
    const supportSrc = fs.readFileSync(
      path.join(process.cwd(), "lib", "super", "support.ts"),
      "utf8"
    );

    expect(commsSrc).toContain("{a.content || a.body}");
    expect(commsSrc).not.toContain("Gia hạn gói nhé");
    expect(supportSrc).toContain("updates.content = clean;");
    expect(supportSrc).toContain("updates.body = clean;");
  });
});
