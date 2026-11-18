import crypto from "node:crypto";
import { and, eq, gte, or, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { addHours, now, nowIso } from "./clock";
import { safeDbQuery } from "./safe-query";
import { getSystemSettings } from "@/lib/super/system-settings";
import { normalizeAndValidateEmail, normalizePhone } from "@/lib/registration/validation";

export const DEFAULT_DISPOSABLE_EMAIL_DOMAINS: readonly string[] = [
  "mailinator.com",
  "tempmail.com",
  "temp-mail.org",
  "10minutemail.com",
  "guerrillamail.com",
  "yopmail.com",
  "trashmail.com",
  "throwawaymail.com",
];

export function hashNormalizedIdentifier(value: string): string {
  return crypto.createHash("sha256").update(value.trim().toLowerCase(), "utf8").digest("hex");
}

export function normalizeCanonicalTrialEmail(raw: string): string {
  const checked = normalizeAndValidateEmail(raw);
  if (!checked.valid) return raw.trim().toLowerCase();
  const [rawLocal, rawDomain] = checked.normalized.toLowerCase().split("@");
  if (!rawLocal || !rawDomain) return checked.normalized.toLowerCase();
  const domain = rawDomain === "googlemail.com" ? "gmail.com" : rawDomain;
  let local = rawLocal.split("+")[0] || rawLocal;
  if (domain === "gmail.com") {
    local = local.replace(/\./g, "");
  }
  return `${local}@${domain}`;
}

export interface TrialRiskAssessment {
  score: number;
  level: "LOW" | "MEDIUM" | "HIGH";
  flags: string[];
  ipCount24h: number;
  needsIpReview: boolean;
  matchedAbuseRecord: boolean;
  isDisposableEmail: boolean;
}

/**
 * Computes non-blocking anti-abuse risk score for trial signups (§7.7, §12, P2-54).
 * Never stores raw IP or PII; relies strictly on SHA-256 hashes and disposable domain list.
 */
export async function assessTrialSignupRisk(params: {
  email: string;
  normalizedEmail: string;
  normalizedPhone: string;
  ipHash: string;
  disposableDomainsOverride?: string[];
}): Promise<TrialRiskAssessment> {
  let disposableList = params.disposableDomainsOverride;
  if (!disposableList) {
    const sys = await getSystemSettings().catch(() => null);
    const configured = sys?.operational?.disposableEmailDomains || [];
    disposableList = Array.from(new Set([...DEFAULT_DISPOSABLE_EMAIL_DOMAINS, ...configured]));
  }

  const emailDomain = (params.email.split("@")[1] || "").trim().toLowerCase();
  const isDisposableEmail = Boolean(emailDomain && disposableList.includes(emailDomain));

  const emailHash = hashNormalizedIdentifier(params.normalizedEmail);
  const phoneHash = hashNormalizedIdentifier(params.normalizedPhone);
  const ipHash = params.ipHash;
  const last24hIso = addHours(now(), -24).toISOString();

  const [ipRecentRow, abuseMatches] = await Promise.all([
    safeDbQuery(
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(schema.trialSignups)
        .where(
          and(
            eq(schema.trialSignups.ipHash, ipHash),
            gte(schema.trialSignups.createdAt, last24hIso)
          )
        ),
      [] as Array<{ count: number }>
    ).then((rows) => rows[0]?.count ?? 0),
    safeDbQuery(
      db
        .select({ id: schema.trialAbuseRecords.id })
        .from(schema.trialAbuseRecords)
        .where(
          or(
            eq(schema.trialAbuseRecords.emailHash, emailHash),
            eq(schema.trialAbuseRecords.phoneHash, phoneHash),
            eq(schema.trialAbuseRecords.ipHash, ipHash)
          )
        )
        .limit(1),
      [] as Array<{ id: string }>
    ),
  ]);

  let score = 0;
  const flags: string[] = [];

  if (isDisposableEmail) {
    score += 50;
    flags.push("DISPOSABLE_EMAIL");
  }
  const matchedAbuseRecord = abuseMatches.length > 0;
  if (matchedAbuseRecord) {
    score += 60;
    flags.push("PREVIOUSLY_DELETED_ABUSE_RECORD");
  }
  const needsIpReview = ipRecentRow >= 5;
  if (needsIpReview) {
    score += 40;
    flags.push("HIGH_IP_VOLUME_24H");
  }

  const level: "LOW" | "MEDIUM" | "HIGH" =
    score >= 50 ? "HIGH" : score >= 25 ? "MEDIUM" : "LOW";

  return {
    score,
    level,
    flags,
    ipCount24h: ipRecentRow,
    needsIpReview,
    matchedAbuseRecord,
    isDisposableEmail,
  };
}

/**
 * Permanently records hashed tenant identifiers in `trial_abuse_records` when tenant data is erased/deleted (§12, P2-54).
 * Never stores raw email, phone, or IP.
 */
export async function recordTrialAbuseForDeletedTenant(params: {
  tenantId: string;
  contactEmail?: string | null;
  contactPhone?: string | null;
  adminEmails?: string[];
  reason: string;
}): Promise<void> {
  const emailCandidates = new Set<string>();
  if (params.contactEmail?.trim()) emailCandidates.add(params.contactEmail.trim());
  for (const e of params.adminEmails || []) {
    if (e?.trim()) emailCandidates.add(e.trim());
  }

  const signupRows = await safeDbQuery(
    db
      .select({
        normalizedEmail: schema.trialSignups.normalizedEmail,
        normalizedPhone: schema.trialSignups.normalizedPhone,
        ipHash: schema.trialSignups.ipHash,
      })
      .from(schema.trialSignups)
      .where(eq(schema.trialSignups.tenantId, params.tenantId)),
    []
  );

  const primaryIpHash = signupRows[0]?.ipHash || null;
  let phoneHash: string | null = null;
  if (signupRows[0]?.normalizedPhone) {
    phoneHash = hashNormalizedIdentifier(signupRows[0].normalizedPhone);
  } else if (params.contactPhone?.trim()) {
    const ph = normalizePhone(params.contactPhone);
    phoneHash = hashNormalizedIdentifier(ph.valid ? ph.normalized : params.contactPhone);
  }

  const normalizedEmails = new Set<string>();
  for (const row of signupRows) {
    if (row.normalizedEmail) normalizedEmails.add(row.normalizedEmail);
  }
  for (const email of emailCandidates) {
    normalizedEmails.add(normalizeCanonicalTrialEmail(email));
  }

  if (normalizedEmails.size === 0 && !phoneHash && !primaryIpHash) {
    return;
  }

  const timestampIso = nowIso();
  const targets =
    normalizedEmails.size > 0
      ? Array.from(normalizedEmails)
      : [`tenant-deleted:${params.tenantId}`];

  for (const em of targets) {
    await db.insert(schema.trialAbuseRecords).values({
      emailHash: hashNormalizedIdentifier(em),
      phoneHash,
      ipHash: primaryIpHash,
      tenantId: params.tenantId,
      reason: params.reason.slice(0, 200),
      recordedAt: timestampIso,
    });
  }
}
