import { and, desc, eq, ilike, isNull, or, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";

export interface GlobalSearchResultItem {
  id: string;
  type: "TENANT" | "EVENT" | "USER" | "REGISTRATION";
  typeLabel: string;
  label: string;
  subtitle: string;
  href: string;
}

const MAX_RESULTS = 8;

function normalizePhoneSearchPrefix(raw: string): string | null {
  const digits = raw.replace(/[\s\-.()]/g, "");
  if (!/^\+?\d{3,}$/.test(digits)) return null;
  if (digits.startsWith("+84")) return `0${digits.slice(3)}`;
  if (digits.startsWith("84") && digits.length >= 4) return `0${digits.slice(2)}`;
  return digits;
}

/**
 * Ctrl+K global search for Super Admin Console (§18.17, §28.2).
 * Returns max 8 results across tenants, events, users, and registrations (<1s).
 * Never exposes full guest phone/email in suggestion list.
 */
export async function searchSuperPlatform(query: string): Promise<GlobalSearchResultItem[]> {
  const q = query.trim();
  if (q.length < 3) return [];
  const pattern = `%${q}%`;
  const phonePrefix = normalizePhoneSearchPrefix(q);

  const regOrConditions: any[] = [
    ilike(schema.registrations.fullName, pattern),
    eq(sql`upper(${schema.registrations.ticketCode})`, q.toUpperCase()),
    ilike(schema.registrations.email, pattern),
  ];
  if (phonePrefix) {
    regOrConditions.push(ilike(schema.registrations.phone, `${phonePrefix}%`));
  }

  const [tenants, events, users, registrations] = await Promise.all([
    db
      .select({
        id: schema.tenants.id,
        name: schema.tenants.name,
        slug: schema.tenants.slug,
        status: schema.tenants.status,
      })
      .from(schema.tenants)
      .where(or(ilike(schema.tenants.name, pattern), ilike(schema.tenants.slug, pattern)))
      .orderBy(desc(schema.tenants.createdAt))
      .limit(3),
    db
      .select({
        id: schema.events.id,
        name: schema.events.name,
        slug: schema.events.slug,
        status: schema.events.status,
      })
      .from(schema.events)
      .where(or(ilike(schema.events.name, pattern), ilike(schema.events.slug, pattern)))
      .orderBy(desc(schema.events.createdAt))
      .limit(3),
    db
      .select({
        id: schema.users.id,
        name: schema.users.name,
        email: schema.users.email,
        role: schema.users.role,
        tenantId: schema.users.tenantId,
      })
      .from(schema.users)
      .where(or(ilike(schema.users.name, pattern), ilike(schema.users.email, pattern)))
      .orderBy(desc(schema.users.createdAt))
      .limit(2),
    db
      .select({
        id: schema.registrations.id,
        eventId: schema.registrations.eventId,
        fullName: schema.registrations.fullName,
        ticketCode: schema.registrations.ticketCode,
        eventName: schema.events.name,
        tenantName: schema.tenants.name,
      })
      .from(schema.registrations)
      .innerJoin(schema.events, eq(schema.registrations.eventId, schema.events.id))
      .innerJoin(schema.tenants, eq(schema.registrations.tenantId, schema.tenants.id))
      .where(and(isNull(schema.registrations.deletedAt), or(...regOrConditions)))
      .orderBy(desc(schema.registrations.createdAt))
      .limit(3),
  ]);

  const items: GlobalSearchResultItem[] = [];

  for (const r of registrations) {
    items.push({
      id: r.id,
      type: "REGISTRATION",
      typeLabel: "Khách đăng ký",
      label: r.fullName,
      subtitle: `${r.ticketCode || "Chưa cấp vé"} • ${r.eventName} (${r.tenantName})`,
      href: `/super/events/${r.eventId}?regSearch=${encodeURIComponent(r.ticketCode || r.fullName)}`,
    });
  }

  for (const t of tenants) {
    items.push({
      id: t.id,
      type: "TENANT",
      typeLabel: "Khách thuê",
      label: t.name,
      subtitle: `${t.slug} • ${t.status}`,
      href: `/super/tenants/${t.id}`,
    });
  }

  for (const ev of events) {
    items.push({
      id: ev.id,
      type: "EVENT",
      typeLabel: "Sự kiện",
      label: ev.name,
      subtitle: `/${ev.slug} • ${ev.status}`,
      href: `/super/events/${ev.id}`,
    });
  }

  for (const u of users) {
    items.push({
      id: u.id,
      type: "USER",
      typeLabel: "Tài khoản",
      label: u.name,
      subtitle: `${u.email} • ${u.role}`,
      href: u.tenantId ? `/super/tenants/${u.tenantId}` : `/super?tab=accounts&q=${encodeURIComponent(u.email)}`,
    });
  }

  return items.slice(0, MAX_RESULTS);
}
