import { describe, it, expect, afterEach } from "vitest";
import { NextResponse } from "next/server";
import * as schema from "@/db/schema";
import { hashAuthToken } from "@/lib/auth/tokens";
import {
  ACCESS_TOKEN_COOKIE,
  REFRESH_TOKEN_COOKIE,
  SESSION_ID_COOKIE,
  getSupabaseServiceClient,
  setAuthCookies,
  clearAuthCookies,
} from "@/lib/auth/supabase";

describe("Auth & Tenant Foundation — Migration 0009 (§9.1, §11, §12.3, §17.11)", () => {
  const origServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const origSupabaseUrl = process.env.SUPABASE_URL;

  afterEach(() => {
    process.env.SUPABASE_SERVICE_ROLE_KEY = origServiceKey;
    process.env.SUPABASE_URL = origSupabaseUrl;
  });

  it("hashes one-time auth tokens deterministically as 64-char SHA-256 hex without storing plaintext", () => {
    const raw = "sample-token-abc-123";
    const h1 = hashAuthToken(raw);
    const h2 = hashAuthToken(raw);
    expect(h1).toBe(h2);
    expect(h1).toMatch(/^[a-f0-9]{64}$/);
    expect(h1).not.toContain(raw);
  });

  it("sets and clears SESSION_ID_COOKIE alongside access and refresh cookies", () => {
    const res = NextResponse.json({ ok: true });
    setAuthCookies(res, "acc-1", "ref-1", 3600, {
      sessionId: "sess-123",
      sessionMaxAgeSeconds: 12 * 3600,
    });

    expect(res.cookies.get(ACCESS_TOKEN_COOKIE)?.value).toBe("acc-1");
    expect(res.cookies.get(REFRESH_TOKEN_COOKIE)?.value).toBe("ref-1");
    expect(res.cookies.get(SESSION_ID_COOKIE)?.value).toBe("sess-123");

    clearAuthCookies(res);
    expect(res.cookies.get(ACCESS_TOKEN_COOKIE)?.value || "").toBe("");
    expect(res.cookies.get(REFRESH_TOKEN_COOKIE)?.value || "").toBe("");
    expect(res.cookies.get(SESSION_ID_COOKIE)?.value || "").toBe("");
  });

  it("returns null from getSupabaseServiceClient when SUPABASE_SERVICE_ROLE_KEY is missing", () => {
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    expect(getSupabaseServiceClient()).toBeNull();
  });

  it("extends schema.tenants with §17.11 profile fields and schema.users without passwordHash (§9.1, §12.3)", () => {
    const tenantCols = Object.keys(schema.tenants);
    for (const col of [
      "contactName",
      "contactPhone",
      "contactEmail",
      "address",
      "notes",
      "registrationSource",
      "planStartedAt",
      "planExpiresAt",
      "allowCustomDomains",
      "maxCustomDomainsPerEvent",
      "suspendedAt",
      "suspendedBy",
      "suspendedReason",
    ]) {
      expect(tenantCols).toContain(col);
    }

    const userCols = Object.keys(schema.users);
    for (const col of [
      "phone",
      "avatarUrl",
      "inviteState",
      "inviteExpiresAt",
      "mustChangePassword",
      "passwordChangedAt",
      "failedLoginCount",
      "lockedUntilAt",
      "createdBy",
    ]) {
      expect(userCols).toContain(col);
    }
    expect(userCols).not.toContain("passwordHash");
  });
});
