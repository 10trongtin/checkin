import { eq, and, sql, desc, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { createHash, randomBytes, timingSafeEqual } from "crypto";
import { getSignedAvatarUrl } from "@/lib/storage";
import { lcdBus, LcdWelcomeMessage } from "./events";

async function resolveSignedAvatarFast(avatarUrl: string | null): Promise<string | null> {
  if (!avatarUrl) return null;
  return await Promise.race([
    getSignedAvatarUrl(avatarUrl, 300).catch(() => null),
    new Promise<null>((resolve) => setTimeout(() => resolve(null), 250)),
  ]);
}

export interface LcdStateResponse {
  event: {
    id: string;
    name: string;
    startsAt: string;
    endsAt: string;
    location: string;
    coverImageUrl?: string | null;
    welcomeDurationSeconds: number;
    standbyMessage: string;
    showStandbyStats: boolean;
    showRecentCheckins: boolean;
  };
  stats: {
    registered: number;
    checkedIn: number;
    checkedInPeople: number;
  };
  recentCheckins: Array<{
    id: string;
    fullName: string;
    agencyName: string;
    attendeeTypeName: string;
    attendeeTypeColorHex: string;
    avatarUrl: string | null;
    avatarSignedUrl?: string | null;
    checkedInAt: string;
  }>;
  activeWelcome: LcdWelcomeMessage | null;
  realtime?: {
    url: string;
    anonKey: string;
    channel: string;
  } | null;
}

/**
 * Hashes an LCD display token using SHA-256 (§10.2, API #38).
 * Plaintext token is returned once on issuance/rotation; DB stores only tokenHash.
 */
export function hashLcdToken(token: string): string {
  return createHash("sha256").update(token.trim()).digest("hex");
}

/**
 * Generates a fresh random LCD token + its SHA-256 hash.
 */
export function generateAndHashLcdToken(): {
  plainToken: string;
  tokenHash: string;
} {
  const plainToken = randomBytes(24).toString("hex");
  return {
    plainToken,
    tokenHash: hashLcdToken(plainToken),
  };
}

/**
 * Validates the LCD token for an event (§10.2, API #38).
 * Compares SHA-256 hash against event.lcdConfig.tokenHash using timingSafeEqual
 * (with safe timingSafeEqual fallback to legacy plaintext lcdConfig.token if not yet rotated).
 */
export async function validateLcdToken(eventId: string, token?: string): Promise<{
  valid: boolean;
  event?: any;
}> {
  if (!eventId) return { valid: false };

  const eventList = await db
    .select()
    .from(schema.events)
    .where(eq(schema.events.id, eventId))
    .limit(1);

  if (eventList.length === 0) return { valid: false };
  const event = eventList[0];

  if (event.status === "DELETED" || event.status === "CANCELLED") {
    return { valid: false, event };
  }

  const lcdConfig = (event.lcdConfig as any) || {};
  if (lcdConfig.tokenExpiresAt) {
    const expMs = Date.parse(String(lcdConfig.tokenExpiresAt));
    if (!Number.isNaN(expMs) && Date.now() > expMs) {
      return { valid: false, event };
    }
  }

  if (!token || !token.trim()) {
    return { valid: false, event };
  }

  const expectedHash: string =
    typeof lcdConfig.tokenHash === "string" ? lcdConfig.tokenHash.trim() : "";

  try {
    if (expectedHash) {
      const incomingHash = hashLcdToken(token);
      const bufA = Buffer.from(incomingHash);
      const bufB = Buffer.from(expectedHash);
      if (bufA.length !== bufB.length) return { valid: false, event };
      return { valid: timingSafeEqual(bufA, bufB), event };
    }

    const expectedToken: string =
      typeof lcdConfig.token === "string" ? lcdConfig.token.trim() : "";
    if (!expectedToken) return { valid: false, event };

    const bufA = Buffer.from(token.trim());
    const bufB = Buffer.from(expectedToken);
    if (bufA.length !== bufB.length) return { valid: false, event };
    const match = timingSafeEqual(bufA, bufB);
    return { valid: match, event };
  } catch {
    return { valid: false, event };
  }
}

/**
 * Gets state snapshot for LCD screen polling / initial hydration (§10.2).
 */
export async function getLcdState(
  eventId: string,
  token?: string,
  prevalidatedEvent?: any
): Promise<LcdStateResponse | null> {
  let event = prevalidatedEvent;
  if (!event) {
    const check = await validateLcdToken(eventId, token);
    if (!check.valid || !check.event) return null;
    event = check.event;
  }

  const lcdConfig = (event.lcdConfig as any) || {};
  const welcomeDurationSeconds = typeof lcdConfig.welcomeDurationSeconds === "number"
    ? lcdConfig.welcomeDurationSeconds
    : 10;

  // 1 & 2. Run summary counts and recent check-ins in parallel
  const [regCounts, recentRows] = await Promise.all([
    db
      .select({
        totalRegistered: sql<number>`count(*)::int`,
        totalCheckedIn: sql<number>`count(case when ${schema.registrations.status} = 'CHECKED_IN' then 1 end)::int`,
        totalPeople: sql<number>`coalesce(sum(case when ${schema.registrations.status} = 'CHECKED_IN' then ${schema.registrations.checkedInPartySize} else 0 end), 0)::int`,
      })
      .from(schema.registrations)
      .where(
        and(
          eq(schema.registrations.eventId, eventId),
          sql`${schema.registrations.status} not in ('CANCELLED', 'REJECTED')`
        )
      ),
    db
      .select({
        reg: schema.registrations,
        agency: schema.agencies,
        attendeeType: schema.attendeeTypes,
      })
      .from(schema.registrations)
      .leftJoin(schema.agencies, eq(schema.registrations.agencyId, schema.agencies.id))
      .leftJoin(schema.attendeeTypes, eq(schema.registrations.attendeeTypeId, schema.attendeeTypes.id))
      .where(
        and(
          eq(schema.registrations.eventId, eventId),
          eq(schema.registrations.status, "CHECKED_IN")
        )
      )
      .orderBy(desc(schema.registrations.checkedInAt))
      .limit(5),
  ]);

  const stats = {
    registered: regCounts[0]?.totalRegistered || 0,
    checkedIn: regCounts[0]?.totalCheckedIn || 0,
    checkedInPeople: regCounts[0]?.totalPeople || 0,
  };

  // Check consent for avatar display on LCD (§25.9)
  const regIds = recentRows.map((r) => r.reg.id);
  const consentsMap = new Map<string, boolean>();

  if (regIds.length > 0) {
    const consents = await db
      .select()
      .from(schema.registrationConsents)
      .where(
        and(
          inArray(schema.registrationConsents.registrationId, regIds),
          eq(schema.registrationConsents.purposeKey, "LCD_DISPLAY")
        )
      )
      .orderBy(desc(schema.registrationConsents.createdAt));

    for (const c of consents) {
      if (c.registrationId && !consentsMap.has(c.registrationId)) {
        consentsMap.set(c.registrationId, c.granted);
      }
    }
  }

  const recentCheckins = await Promise.all(
    recentRows.map(async (row) => {
      const hasConsent = consentsMap.get(row.reg.id) ?? false;
      const displayAvatar = hasConsent ? row.reg.avatarUrl : null;
      const avatarSignedUrl = await resolveSignedAvatarFast(displayAvatar);
      return {
        id: row.reg.id,
        fullName: row.reg.fullName,
        agencyName: row.agency?.name || "Khách mời",
        attendeeTypeName: row.attendeeType?.name || "Khách",
        attendeeTypeColorHex: row.attendeeType?.colorHex || "#1E90FF",
        avatarUrl: displayAvatar,
        avatarSignedUrl,
        checkedInAt: row.reg.checkedInAt || "",
      };
    })
  );

  let activeWelcome = lcdBus.getActiveWelcome(eventId, welcomeDurationSeconds);

  // Serverless cross-instance fallback: synthesize activeWelcome from latest DB check-in
  // within welcomeDurationSeconds so multi-Lambda deployments never drop welcomes (§10.2).
  if (!activeWelcome && recentRows.length > 0 && recentRows[0].reg.checkedInAt) {
    const latest = recentRows[0];
    const checkedInMs = new Date(latest.reg.checkedInAt!).getTime();
    const ageMs = Date.now() - checkedInMs;
    if (Number.isFinite(checkedInMs) && ageMs >= -5000 && ageMs <= (welcomeDurationSeconds + 2) * 1000) {
      const hasConsent = consentsMap.get(latest.reg.id) ?? false;
      const displayAvatar = hasConsent ? latest.reg.avatarUrl : null;
      const avatarSignedUrl = await resolveSignedAvatarFast(displayAvatar);
      activeWelcome = {
        id: latest.reg.id,
        registrationId: latest.reg.id,
        eventId,
        ticketCode: latest.reg.ticketCode || null,
        fullName: latest.reg.fullName,
        agencyName: latest.agency?.name || "Khách mời",
        attendeeTypeName: latest.attendeeType?.name || "Khách",
        attendeeTypeColorHex: latest.attendeeType?.colorHex || "#1E90FF",
        avatarUrl: displayAvatar,
        avatarSignedUrl,
        checkedInAt: latest.reg.checkedInAt!,
        checkedInPartySize: latest.reg.checkedInPartySize || 1,
        timestamp: checkedInMs,
      };
    }
  } else if (activeWelcome && activeWelcome.avatarUrl && !activeWelcome.avatarSignedUrl) {
    activeWelcome = {
      ...activeWelcome,
      avatarSignedUrl: await resolveSignedAvatarFast(activeWelcome.avatarUrl),
    };
  }

  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseAnonKey = process.env.SUPABASE_ANON_KEY;

  const standbyMessage =
    typeof lcdConfig.standbyMessage === "string" && lcdConfig.standbyMessage.trim()
      ? lcdConfig.standbyMessage.trim()
      : "Chào mừng Quý khách đến với sự kiện";
  const showStandbyStats = lcdConfig.showStandbyStats !== false;
  const showRecentCheckins = lcdConfig.showRecentCheckins !== false;

  return {
    event: {
      id: event.id,
      name: event.name,
      startsAt: event.startsAt,
      endsAt: event.endsAt,
      location: event.location,
      coverImageUrl: event.coverImageUrl,
      welcomeDurationSeconds,
      standbyMessage,
      showStandbyStats,
      showRecentCheckins,
    },
    stats,
    recentCheckins,
    activeWelcome,
    realtime:
      supabaseUrl && supabaseAnonKey
        ? { url: supabaseUrl, anonKey: supabaseAnonKey, channel: `lcd:${eventId}` }
        : null,
  };
}

/**
 * Lightweight single-query snapshot for SSE cross-instance welcome sync.
 * Skips event re-auth and aggregate stats; only signs avatar when welcome changed.
 */
export async function getLatestLcdWelcomeSnapshot(
  eventId: string,
  welcomeDurationSeconds: number = 10,
  lastSeenKey?: string | null
): Promise<LcdWelcomeMessage | null> {
  const recentRows = await db
    .select({
      reg: schema.registrations,
      agency: schema.agencies,
      attendeeType: schema.attendeeTypes,
      lcdConsentGranted: sql<boolean | null>`(
        SELECT rc."granted"
        FROM "registration_consents" rc
        WHERE rc."registrationId" = ${schema.registrations.id}
          AND rc."purposeKey" = 'LCD_DISPLAY'
        ORDER BY rc."createdAt" DESC
        LIMIT 1
      )`,
    })
    .from(schema.registrations)
    .leftJoin(schema.agencies, eq(schema.registrations.agencyId, schema.agencies.id))
    .leftJoin(schema.attendeeTypes, eq(schema.registrations.attendeeTypeId, schema.attendeeTypes.id))
    .where(
      and(
        eq(schema.registrations.eventId, eventId),
        eq(schema.registrations.status, "CHECKED_IN")
      )
    )
    .orderBy(desc(schema.registrations.checkedInAt))
    .limit(1);

  if (recentRows.length === 0 || !recentRows[0].reg.checkedInAt) {
    return null;
  }

  const latest = recentRows[0];
  const key = `${latest.reg.id}:${latest.reg.checkedInAt}`;
  if (lastSeenKey && key === lastSeenKey) {
    return null;
  }

  const checkedInMs = new Date(latest.reg.checkedInAt!).getTime();
  const ageMs = Date.now() - checkedInMs;
  if (!Number.isFinite(checkedInMs) || ageMs < -5000 || ageMs > (welcomeDurationSeconds + 2) * 1000) {
    return null;
  }

  const displayAvatar = latest.lcdConsentGranted ? latest.reg.avatarUrl : null;
  const avatarSignedUrl = await resolveSignedAvatarFast(displayAvatar);

  return {
    id: latest.reg.id,
    registrationId: latest.reg.id,
    eventId,
    ticketCode: latest.reg.ticketCode || null,
    fullName: latest.reg.fullName,
    agencyName: latest.agency?.name || "Khách mời",
    attendeeTypeName: latest.attendeeType?.name || "Khách",
    attendeeTypeColorHex: latest.attendeeType?.colorHex || "#1E90FF",
    avatarUrl: displayAvatar,
    avatarSignedUrl,
    checkedInAt: latest.reg.checkedInAt!,
    checkedInPartySize: latest.reg.checkedInPartySize || 1,
    timestamp: checkedInMs,
  };
}
