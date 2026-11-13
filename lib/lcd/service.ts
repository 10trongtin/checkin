import { eq, and, sql, desc, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { timingSafeEqual } from "crypto";
import { lcdBus, LcdWelcomeMessage } from "./events";

export interface LcdStateResponse {
  event: {
    id: string;
    name: string;
    startsAt: string;
    endsAt: string;
    location: string;
    coverImageUrl?: string | null;
    welcomeDurationSeconds: number;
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
 * Validates the LCD token for an event (§10.2).
 * Admin sets token in event.lcdConfig.token; token is compared safely.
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

  const lcdConfig = (event.lcdConfig as any) || {};
  const expectedToken: string =
    typeof lcdConfig.token === "string" ? lcdConfig.token.trim() : "";

  if (!token || !expectedToken) return { valid: false, event };

  try {
    const bufA = Buffer.from(token);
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
export async function getLcdState(eventId: string, token?: string): Promise<LcdStateResponse | null> {
  const { valid, event } = await validateLcdToken(eventId, token);
  if (!valid || !event) return null;

  const lcdConfig = (event.lcdConfig as any) || {};
  const welcomeDurationSeconds = typeof lcdConfig.welcomeDurationSeconds === "number"
    ? lcdConfig.welcomeDurationSeconds
    : 10;

  // 1. Stats
  const regCounts = await db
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
    );

  const stats = {
    registered: regCounts[0]?.totalRegistered || 0,
    checkedIn: regCounts[0]?.totalCheckedIn || 0,
    checkedInPeople: regCounts[0]?.totalPeople || 0,
  };

  // 2. Recent check-ins (last 5)
  const recentRows = await db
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
    .limit(5);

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

  const recentCheckins = recentRows.map((row) => {
    const hasConsent = consentsMap.get(row.reg.id) ?? false;
    return {
      id: row.reg.id,
      fullName: row.reg.fullName,
      agencyName: row.agency?.name || "Khách mời",
      attendeeTypeName: row.attendeeType?.name || "Khách",
      attendeeTypeColorHex: row.attendeeType?.colorHex || "#1E90FF",
      avatarUrl: hasConsent ? row.reg.avatarUrl : null,
      checkedInAt: row.reg.checkedInAt || "",
    };
  });

  let activeWelcome = lcdBus.getActiveWelcome(eventId, welcomeDurationSeconds);

  // Serverless cross-instance fallback: synthesize activeWelcome from latest DB check-in
  // within welcomeDurationSeconds so multi-Lambda deployments never drop welcomes (§10.2).
  if (!activeWelcome && recentRows.length > 0 && recentRows[0].reg.checkedInAt) {
    const latest = recentRows[0];
    const checkedInMs = new Date(latest.reg.checkedInAt!).getTime();
    const ageMs = Date.now() - checkedInMs;
    if (Number.isFinite(checkedInMs) && ageMs >= -5000 && ageMs <= (welcomeDurationSeconds + 2) * 1000) {
      const hasConsent = consentsMap.get(latest.reg.id) ?? false;
      activeWelcome = {
        id: latest.reg.id,
        registrationId: latest.reg.id,
        eventId,
        fullName: latest.reg.fullName,
        agencyName: latest.agency?.name || "Khách mời",
        attendeeTypeName: latest.attendeeType?.name || "Khách",
        attendeeTypeColorHex: latest.attendeeType?.colorHex || "#1E90FF",
        avatarUrl: hasConsent ? latest.reg.avatarUrl : null,
        checkedInAt: latest.reg.checkedInAt!,
        checkedInPartySize: latest.reg.checkedInPartySize || 1,
        timestamp: checkedInMs,
      };
    }
  }

  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseAnonKey = process.env.SUPABASE_ANON_KEY;

  return {
    event: {
      id: event.id,
      name: event.name,
      startsAt: event.startsAt,
      endsAt: event.endsAt,
      location: event.location,
      coverImageUrl: event.coverImageUrl,
      welcomeDurationSeconds,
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
