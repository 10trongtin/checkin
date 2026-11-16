import { and, desc, eq, ilike, inArray, ne, or } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { getAccessibleTenantEventIds } from "./overview";

export interface TenantSearchResultItem {
  id: string;
  type: "EVENT" | "REGISTRATION" | "USER";
  typeLabel: string;
  label: string;
  subtitle: string;
  href: string;
}

const MAX_RESULTS = 8;

/**
 * Tenant-scoped Ctrl+K Global Search (§18.17).
 * Strictly filters by ctx.tenantId, excludes DELETED events, respects non-ADMIN event_assignments,
 * and caps output to at most 8 single-line items.
 */
export async function searchTenantPortal(
  tenantId: string,
  userId: string,
  role: string,
  query: string
): Promise<TenantSearchResultItem[]> {
  const q = query.trim();
  if (!q) return [];
  const pattern = `%${q}%`;

  const assignedIds = await getAccessibleTenantEventIds(tenantId, userId, role);

  // Non-ADMIN with zero assigned events sees zero event/registration results
  const canSearchEventsAndRegs = assignedIds === null || assignedIds.length > 0;
  const canSearchUsers = role === "ADMIN" || role === "EVENT_MANAGER";

  const eventConditions = [
    eq(schema.events.tenantId, tenantId),
    ne(schema.events.status, "DELETED"),
    or(ilike(schema.events.name, pattern), ilike(schema.events.slug, pattern)),
  ];
  if (assignedIds !== null && assignedIds.length > 0) {
    eventConditions.push(inArray(schema.events.id, assignedIds));
  }

  const regConditions = [
    eq(schema.registrations.tenantId, tenantId),
    ne(schema.events.status, "DELETED"),
    or(
      ilike(schema.registrations.fullName, pattern),
      ilike(schema.registrations.ticketCode, pattern),
      ilike(schema.registrations.phone, pattern)
    ),
  ];
  if (assignedIds !== null && assignedIds.length > 0) {
    regConditions.push(inArray(schema.registrations.eventId, assignedIds));
  }

  const [events, registrations, users] = await Promise.all([
    canSearchEventsAndRegs
      ? db
          .select({
            id: schema.events.id,
            name: schema.events.name,
            status: schema.events.status,
            location: schema.events.location,
          })
          .from(schema.events)
          .where(and(...eventConditions))
          .orderBy(desc(schema.events.startsAt))
          .limit(4)
      : Promise.resolve([]),

    canSearchEventsAndRegs
      ? db
          .select({
            id: schema.registrations.id,
            eventId: schema.registrations.eventId,
            fullName: schema.registrations.fullName,
            ticketCode: schema.registrations.ticketCode,
            phone: schema.registrations.phone,
            eventName: schema.events.name,
          })
          .from(schema.registrations)
          .innerJoin(schema.events, eq(schema.registrations.eventId, schema.events.id))
          .where(and(...regConditions))
          .orderBy(desc(schema.registrations.createdAt))
          .limit(4)
      : Promise.resolve([]),

    canSearchUsers
      ? db
          .select({
            id: schema.users.id,
            name: schema.users.name,
            email: schema.users.email,
            role: schema.users.role,
          })
          .from(schema.users)
          .where(
            and(
              eq(schema.users.tenantId, tenantId),
              or(ilike(schema.users.name, pattern), ilike(schema.users.email, pattern))
            )
          )
          .orderBy(desc(schema.users.createdAt))
          .limit(2)
      : Promise.resolve([]),
  ]);

  const results: TenantSearchResultItem[] = [];

  for (const ev of events) {
    results.push({
      id: ev.id,
      type: "EVENT",
      typeLabel: "Sự kiện",
      label: ev.name,
      subtitle: ev.location,
      href: `/admin/events/${ev.id}/dashboard`,
    });
  }

  for (const r of registrations) {
    const queryTerm = r.ticketCode || r.fullName;
    results.push({
      id: r.id,
      type: "REGISTRATION",
      typeLabel: "Khách",
      label: r.fullName,
      subtitle: `${r.ticketCode || r.phone} • ${r.eventName}`,
      href: `/admin/events/${r.eventId}/registrations?search=${encodeURIComponent(queryTerm)}`,
    });
  }

  for (const u of users) {
    results.push({
      id: u.id,
      type: "USER",
      typeLabel: "Người dùng",
      label: u.name,
      subtitle: u.email,
      href: `/admin/users/${u.id}`,
    });
  }

  return results.slice(0, MAX_RESULTS);
}
