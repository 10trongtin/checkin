import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { and, desc, eq, inArray, lt } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  agencies,
  attendeeTypes,
  dataSnapshots,
  events,
  eventTimeSlots,
  registrationConsents,
  registrations,
  restoreRequests,
  tenants,
  users,
} from "@/db/schema";
import { decryptSecret, encryptSecret } from "@/lib/crypto/encryption";
import { getSupabaseServerClient } from "@/lib/storage";
import { logAudit } from "@/lib/audit/log";

const SNAPSHOT_BUCKET = "snapshots";
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
const SIX_HOURS_MS = 6 * 60 * 60 * 1000;

interface SnapshotPayload {
  version: number;
  tenantId: string;
  createdAt: string;
  events: any[];
  attendeeTypes: any[];
  agencies: any[];
  eventTimeSlots: any[];
  registrations: any[];
  registrationConsents: any[];
}

function getLocalSnapshotPath(relPath: string): string {
  const clean = relPath.replace(/^local:/, "").replace(/\.\./g, "");
  return path.join(process.cwd(), ".tmp-snapshots", clean);
}

async function storeEncryptedSnapshot(relPath: string, encryptedText: string): Promise<string> {
  const supabase = getSupabaseServerClient();
  if (supabase) {
    try {
      await supabase.storage.createBucket(SNAPSHOT_BUCKET, { public: false }).catch(() => {});
      const { error } = await supabase.storage
        .from(SNAPSHOT_BUCKET)
        .upload(relPath, Buffer.from(encryptedText, "utf8"), {
          contentType: "application/octet-stream",
          upsert: true,
        });
      if (!error) {
        return relPath;
      }
    } catch {
      // Fallback to local encrypted storage when Supabase Storage is unreachable (e.g., offline/test)
    }
  }

  const localPath = getLocalSnapshotPath(relPath);
  await fs.mkdir(path.dirname(localPath), { recursive: true });
  await fs.writeFile(localPath, encryptedText, "utf8");
  return `local:${relPath}`;
}

async function loadEncryptedSnapshot(storagePath: string): Promise<SnapshotPayload> {
  let encryptedText = "";
  if (storagePath.startsWith("local:")) {
    encryptedText = await fs.readFile(getLocalSnapshotPath(storagePath), "utf8");
  } else {
    const supabase = getSupabaseServerClient();
    if (!supabase) {
      throw Object.assign(new Error("Chưa cấu hình Supabase Storage để đọc snapshot"), {
        statusCode: 500,
        code: "STORAGE_NOT_CONFIGURED",
      });
    }
    const { data, error } = await supabase.storage.from(SNAPSHOT_BUCKET).download(storagePath);
    if (error || !data) {
      throw Object.assign(new Error("Không tải được file snapshot từ Storage"), {
        statusCode: 404,
        code: "SNAPSHOT_FILE_NOT_FOUND",
      });
    }
    encryptedText = await data.text();
  }

  const decrypted = decryptSecret(encryptedText);
  return JSON.parse(decrypted) as SnapshotPayload;
}

async function deleteSnapshotBlob(storagePath: string) {
  if (storagePath.startsWith("local:")) {
    await fs.unlink(getLocalSnapshotPath(storagePath)).catch(() => {});
    return;
  }
  const supabase = getSupabaseServerClient();
  if (supabase) {
    await supabase.storage.from(SNAPSHOT_BUCKET).remove([storagePath]).catch(() => {});
  }
}

export function getSupabasePitrInfo() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
  const match = url.match(/^https:\/\/([a-z0-9]+)\.supabase\.co/i);
  const projectRef = match?.[1] || null;
  return {
    enabled: Boolean(projectRef),
    projectRef,
    dashboardUrl: projectRef
      ? `https://supabase.com/dashboard/project/${projectRef}/database/backups/pitr`
      : "https://supabase.com/dashboard",
    retentionNote: "Snapshot tự động mỗi 6h, lưu trữ file mã hóa tối đa 30 ngày",
  };
}

export async function createTenantSnapshot(params: {
  tenantId: string;
  type?: "AUTO" | "MANUAL";
  actorUserId?: string | null;
  ip?: string | null;
}) {
  const [tenant] = await db
    .select({ id: tenants.id, name: tenants.name })
    .from(tenants)
    .where(eq(tenants.id, params.tenantId))
    .limit(1);

  if (!tenant) {
    throw Object.assign(new Error("Không tìm thấy tổ chức"), {
      statusCode: 404,
      code: "TENANT_NOT_FOUND",
    });
  }

  const [evRows, atRows, agRows, tsRows, regRows] = await Promise.all([
    db.select().from(events).where(eq(events.tenantId, params.tenantId)),
    db.select().from(attendeeTypes).where(eq(attendeeTypes.tenantId, params.tenantId)),
    db.select().from(agencies).where(eq(agencies.tenantId, params.tenantId)),
    db.select().from(eventTimeSlots).where(eq(eventTimeSlots.tenantId, params.tenantId)),
    db.select().from(registrations).where(eq(registrations.tenantId, params.tenantId)),
  ]);

  const regIds = regRows.map((r) => r.id);
  const consentRows =
    regIds.length > 0
      ? await db
          .select()
          .from(registrationConsents)
          .where(inArray(registrationConsents.registrationId, regIds))
      : [];

  const snapshotId = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  const payload: SnapshotPayload = {
    version: 1,
    tenantId: params.tenantId,
    createdAt,
    events: evRows,
    attendeeTypes: atRows,
    agencies: agRows,
    eventTimeSlots: tsRows,
    registrations: regRows,
    registrationConsents: consentRows,
  };

  const encrypted = encryptSecret(JSON.stringify(payload));
  const relPath = `${params.tenantId}/${snapshotId}.enc`;
  const storagePath = await storeEncryptedSnapshot(relPath, encrypted);
  const sizeBytes = Buffer.byteLength(encrypted, "utf8");

  const [inserted] = await db
    .insert(dataSnapshots)
    .values({
      id: snapshotId,
      tenantId: params.tenantId,
      type: params.type ?? "MANUAL",
      storagePath,
      sizeBytes,
      registrationCount: regRows.length,
      eventCount: evRows.length,
      createdAt,
    })
    .returning();

  await logAudit({
    tenantId: params.tenantId,
    actorUserId: params.actorUserId ?? null,
    action: "SUPER_SNAPSHOT_CREATED",
    entityType: "data_snapshots",
    entityId: inserted.id,
    detail: {
      type: inserted.type,
      sizeBytes,
      eventCount: evRows.length,
      registrationCount: regRows.length,
    },
    ip: params.ip ?? null,
  });

  return inserted;
}

export async function listSnapshots(filters: { tenantId?: string; limit?: number } = {}) {
  const limit = Math.min(100, Math.max(1, Number(filters.limit || 50)));
  const rows = await db
    .select({
      id: dataSnapshots.id,
      tenantId: dataSnapshots.tenantId,
      tenantName: tenants.name,
      tenantSlug: tenants.slug,
      type: dataSnapshots.type,
      storagePath: dataSnapshots.storagePath,
      sizeBytes: dataSnapshots.sizeBytes,
      registrationCount: dataSnapshots.registrationCount,
      eventCount: dataSnapshots.eventCount,
      createdAt: dataSnapshots.createdAt,
    })
    .from(dataSnapshots)
    .leftJoin(tenants, eq(dataSnapshots.tenantId, tenants.id))
    .where(filters.tenantId ? eq(dataSnapshots.tenantId, filters.tenantId) : undefined)
    .orderBy(desc(dataSnapshots.createdAt))
    .limit(limit);

  return {
    items: rows,
    pitr: getSupabasePitrInfo(),
  };
}

export async function previewTenantRestore(params: {
  snapshotId: string;
  eventId?: string;
}) {
  const [snap] = await db
    .select()
    .from(dataSnapshots)
    .where(eq(dataSnapshots.id, params.snapshotId))
    .limit(1);

  if (!snap) {
    throw Object.assign(new Error("Không tìm thấy snapshot"), {
      statusCode: 404,
      code: "SNAPSHOT_NOT_FOUND",
    });
  }

  const payload = await loadEncryptedSnapshot(snap.storagePath);
  const snapEvents = params.eventId
    ? payload.events.filter((e) => e.id === params.eventId)
    : payload.events;
  const snapRegs = params.eventId
    ? payload.registrations.filter((r) => r.eventId === params.eventId)
    : payload.registrations;

  const [currEvents, currRegs] = await Promise.all([
    db
      .select({ id: events.id, deletedAt: events.deletedAt })
      .from(events)
      .where(eq(events.tenantId, snap.tenantId)),
    db
      .select({ id: registrations.id, deletedAt: registrations.deletedAt })
      .from(registrations)
      .where(eq(registrations.tenantId, snap.tenantId)),
  ]);

  const currEventMap = new Map(currEvents.map((e) => [e.id, e]));
  const currRegMap = new Map(currRegs.map((r) => [r.id, r]));

  let eventsMissingInDb = 0;
  let eventsSoftDeletedInDb = 0;
  for (const ev of snapEvents) {
    const existing = currEventMap.get(ev.id);
    if (!existing) eventsMissingInDb += 1;
    else if (existing.deletedAt) eventsSoftDeletedInDb += 1;
  }

  let registrationsMissingInDb = 0;
  let registrationsSoftDeletedInDb = 0;
  const sampleRestorableNames: string[] = [];

  for (const reg of snapRegs) {
    const existing = currRegMap.get(reg.id);
    if (!existing) {
      registrationsMissingInDb += 1;
      if (sampleRestorableNames.length < 10) {
        sampleRestorableNames.push(`${reg.fullName} (${reg.email || reg.phone})`);
      }
    } else if (existing.deletedAt) {
      registrationsSoftDeletedInDb += 1;
      if (sampleRestorableNames.length < 10) {
        sampleRestorableNames.push(`${reg.fullName} [khôi phục từ thùng rác]`);
      }
    }
  }

  return {
    snapshotId: snap.id,
    tenantId: snap.tenantId,
    snapshotCreatedAt: snap.createdAt,
    scope: params.eventId ? "EVENT" : "TENANT",
    eventId: params.eventId ?? null,
    eventsInSnapshot: snapEvents.length,
    eventsMissingInDb,
    eventsSoftDeletedInDb,
    registrationsInSnapshot: snapRegs.length,
    registrationsMissingInDb,
    registrationsSoftDeletedInDb,
    totalRestorableRecords:
      eventsMissingInDb +
      eventsSoftDeletedInDb +
      registrationsMissingInDb +
      registrationsSoftDeletedInDb,
    sampleRestorableNames,
  };
}

export async function executeTenantRestore(params: {
  snapshotId: string;
  eventId?: string;
  actorUserId: string;
  ip?: string | null;
  reason?: string;
}) {
  const [snap] = await db
    .select()
    .from(dataSnapshots)
    .where(eq(dataSnapshots.id, params.snapshotId))
    .limit(1);

  if (!snap) {
    throw Object.assign(new Error("Không tìm thấy snapshot"), {
      statusCode: 404,
      code: "SNAPSHOT_NOT_FOUND",
    });
  }

  const payload = await loadEncryptedSnapshot(snap.storagePath);
  const targetEvents = params.eventId
    ? payload.events.filter((e) => e.id === params.eventId)
    : payload.events;
  const targetEventIds = new Set(targetEvents.map((e) => e.id));

  const targetAttendeeTypes = payload.attendeeTypes.filter((a) => targetEventIds.has(a.eventId));
  const targetAgencies = payload.agencies.filter((a) => targetEventIds.has(a.eventId));
  const targetSlots = payload.eventTimeSlots.filter((s) => targetEventIds.has(s.eventId));
  const targetRegs = params.eventId
    ? payload.registrations.filter((r) => r.eventId === params.eventId)
    : payload.registrations;

  let restoredEvents = 0;
  let restoredRegistrations = 0;

  await db.transaction(async (tx) => {
    for (const ev of targetEvents) {
      const [existing] = await tx
        .select({ id: events.id, deletedAt: events.deletedAt })
        .from(events)
        .where(eq(events.id, ev.id))
        .limit(1);
      if (!existing) {
        await tx.insert(events).values(ev).onConflictDoNothing();
        restoredEvents += 1;
      } else if (existing.deletedAt) {
        await tx
          .update(events)
          .set({ deletedAt: null, updatedAt: new Date().toISOString() })
          .where(eq(events.id, ev.id));
        restoredEvents += 1;
      }
    }

    for (const at of targetAttendeeTypes) {
      await tx.insert(attendeeTypes).values(at).onConflictDoNothing();
    }
    for (const ag of targetAgencies) {
      await tx.insert(agencies).values(ag).onConflictDoNothing();
    }
    for (const slot of targetSlots) {
      await tx.insert(eventTimeSlots).values(slot).onConflictDoNothing();
    }

    for (const reg of targetRegs) {
      const [existing] = await tx
        .select({ id: registrations.id, deletedAt: registrations.deletedAt })
        .from(registrations)
        .where(eq(registrations.id, reg.id))
        .limit(1);
      if (!existing) {
        await tx.insert(registrations).values(reg).onConflictDoNothing();
        restoredRegistrations += 1;
      } else if (existing.deletedAt) {
        await tx
          .update(registrations)
          .set({ deletedAt: null, updatedAt: new Date().toISOString() })
          .where(eq(registrations.id, reg.id));
        restoredRegistrations += 1;
      }
    }
  });

  await logAudit({
    tenantId: snap.tenantId,
    actorUserId: params.actorUserId,
    action: "SUPER_SNAPSHOT_RESTORED",
    entityType: "data_snapshots",
    entityId: snap.id,
    detail: {
      snapshotId: snap.id,
      eventId: params.eventId ?? null,
      restoredEvents,
      restoredRegistrations,
      reason: params.reason ?? null,
    },
    ip: params.ip ?? null,
  });

  return {
    snapshotId: snap.id,
    tenantId: snap.tenantId,
    restoredEvents,
    restoredRegistrations,
  };
}

export async function createRestoreRequest(params: {
  tenantId: string;
  requestedBy: string;
  scope: "TENANT" | "EVENT";
  eventId?: string | null;
  snapshotId?: string | null;
  reason: string;
  ip?: string | null;
}) {
  const [created] = await db
    .insert(restoreRequests)
    .values({
      tenantId: params.tenantId,
      requestedBy: params.requestedBy,
      scope: params.scope,
      eventId: params.eventId ?? null,
      snapshotId: params.snapshotId ?? null,
      reason: params.reason.trim(),
      status: "PENDING",
    })
    .returning();

  await logAudit({
    tenantId: params.tenantId,
    actorUserId: params.requestedBy,
    action: "TENANT_RESTORE_REQUESTED",
    entityType: "restore_requests",
    entityId: created.id,
    detail: {
      scope: params.scope,
      eventId: params.eventId ?? null,
      snapshotId: params.snapshotId ?? null,
      reason: params.reason,
    },
    ip: params.ip ?? null,
  });

  return created;
}

export async function listRestoreRequests(filters: { tenantId?: string; status?: string } = {}) {
  const conds: any[] = [];
  if (filters.tenantId) conds.push(eq(restoreRequests.tenantId, filters.tenantId));
  if (filters.status) conds.push(eq(restoreRequests.status, filters.status as any));

  return db
    .select({
      id: restoreRequests.id,
      tenantId: restoreRequests.tenantId,
      tenantName: tenants.name,
      requestedBy: restoreRequests.requestedBy,
      requesterEmail: users.email,
      scope: restoreRequests.scope,
      eventId: restoreRequests.eventId,
      eventTitle: events.name,
      snapshotId: restoreRequests.snapshotId,
      reason: restoreRequests.reason,
      status: restoreRequests.status,
      handledBy: restoreRequests.handledBy,
      handledAt: restoreRequests.handledAt,
      createdAt: restoreRequests.createdAt,
    })
    .from(restoreRequests)
    .leftJoin(tenants, eq(restoreRequests.tenantId, tenants.id))
    .leftJoin(users, eq(restoreRequests.requestedBy, users.id))
    .leftJoin(events, eq(restoreRequests.eventId, events.id))
    .where(conds.length ? and(...conds) : undefined)
    .orderBy(desc(restoreRequests.createdAt))
    .limit(100);
}

export async function resolveRestoreRequest(params: {
  requestId: string;
  action: "APPROVE" | "REJECT";
  actorUserId: string;
  ip?: string | null;
}) {
  const [reqRow] = await db
    .select()
    .from(restoreRequests)
    .where(eq(restoreRequests.id, params.requestId))
    .limit(1);

  if (!reqRow) {
    throw Object.assign(new Error("Không tìm thấy yêu cầu khôi phục"), {
      statusCode: 404,
      code: "RESTORE_REQUEST_NOT_FOUND",
    });
  }

  let restoreResult: any = null;
  let nextStatus: "DONE" | "APPROVED" | "REJECTED" =
    params.action === "REJECT" ? "REJECTED" : "APPROVED";

  if (params.action === "APPROVE") {
    let targetSnapshotId = reqRow.snapshotId;
    if (!targetSnapshotId) {
      const [latestSnap] = await db
        .select({ id: dataSnapshots.id })
        .from(dataSnapshots)
        .where(eq(dataSnapshots.tenantId, reqRow.tenantId))
        .orderBy(desc(dataSnapshots.createdAt))
        .limit(1);
      targetSnapshotId = latestSnap?.id ?? null;
    }

    if (targetSnapshotId) {
      restoreResult = await executeTenantRestore({
        snapshotId: targetSnapshotId,
        eventId: reqRow.eventId ?? undefined,
        actorUserId: params.actorUserId,
        ip: params.ip,
        reason: `Duyệt yêu cầu khôi phục #${reqRow.id}: ${reqRow.reason}`,
      });
      nextStatus = "DONE";
    }
  }

  const [updated] = await db
    .update(restoreRequests)
    .set({
      status: nextStatus,
      handledBy: params.actorUserId,
      handledAt: new Date().toISOString(),
    })
    .where(eq(restoreRequests.id, reqRow.id))
    .returning();

  await logAudit({
    tenantId: reqRow.tenantId,
    actorUserId: params.actorUserId,
    action: "SUPER_RESTORE_REQUEST_RESOLVED",
    entityType: "restore_requests",
    entityId: reqRow.id,
    detail: {
      action: params.action,
      status: nextStatus,
      restoreResult,
    },
    ip: params.ip ?? null,
  });

  return { request: updated, restoreResult };
}

export async function runAutoSnapshotsAndCleanup() {
  const now = new Date();
  const sixHoursAgo = new Date(now.getTime() - SIX_HOURS_MS).toISOString();
  const thirtyDaysAgo = new Date(now.getTime() - THIRTY_DAYS_MS).toISOString();

  const activeTenants = await db
    .select({ id: tenants.id })
    .from(tenants)
    .where(eq(tenants.status, "ACTIVE"));

  let createdCount = 0;
  for (const t of activeTenants) {
    const [latest] = await db
      .select({ createdAt: dataSnapshots.createdAt })
      .from(dataSnapshots)
      .where(and(eq(dataSnapshots.tenantId, t.id), eq(dataSnapshots.type, "AUTO")))
      .orderBy(desc(dataSnapshots.createdAt))
      .limit(1);

    if (!latest || latest.createdAt < sixHoursAgo) {
      await createTenantSnapshot({ tenantId: t.id, type: "AUTO" });
      createdCount += 1;
    }
  }

  const expiredSnapshots = await db
    .select({ id: dataSnapshots.id, storagePath: dataSnapshots.storagePath })
    .from(dataSnapshots)
    .where(lt(dataSnapshots.createdAt, thirtyDaysAgo));

  for (const snap of expiredSnapshots) {
    await deleteSnapshotBlob(snap.storagePath);
    await db.delete(dataSnapshots).where(eq(dataSnapshots.id, snap.id));
  }

  return {
    snapshotsCreated: createdCount,
    snapshotsCleaned: expiredSnapshots.length,
  };
}
