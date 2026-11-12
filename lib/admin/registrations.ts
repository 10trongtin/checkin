import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { logAudit } from "@/lib/audit/log";
import { deleteFileFromStorage } from "@/lib/storage";

export async function hardDeleteRegistration(
  tenantId: string,
  actorUserId: string,
  registrationId: string
) {
  // 1. Fetch registration
  const [reg] = await db
    .select()
    .from(schema.registrations)
    .where(
      and(
        eq(schema.registrations.id, registrationId),
        eq(schema.registrations.tenantId, tenantId)
      )
    )
    .limit(1);

  if (!reg) {
    const error: any = new Error("Không tìm thấy thông tin đăng ký.");
    error.statusCode = 404;
    error.code = "REGISTRATION_NOT_FOUND";
    throw error;
  }

  // 2. Clean up storage files (avatar & invitation card) if present (§12.4)
  if (reg.avatarUrl) {
    try {
      // E.g. /api/public/uploads/avatar?path=... or storage path
      const urlParts = reg.avatarUrl.split("path=");
      const storagePath = urlParts.length > 1 ? decodeURIComponent(urlParts[1]) : reg.avatarUrl;
      await deleteFileFromStorage("avatars", storagePath);
    } catch (e) {
      console.warn("[STORAGE_CLEANUP] Could not delete avatar file:", e);
    }
  }

  if (reg.ticketCode) {
    try {
      const ticketPath = `tenants/${tenantId}/events/${reg.eventId}/invitations/Thiep-moi-${reg.ticketCode}.png`;
      await deleteFileFromStorage("invitations", ticketPath);
    } catch (e) {
      console.warn("[STORAGE_CLEANUP] Could not delete ticket file:", e);
    }
  }

  // 3. Delete associated database records in safe foreign key sequence
  await db
    .delete(schema.registrationConsents)
    .where(
      and(
        eq(schema.registrationConsents.tenantId, tenantId),
        eq(schema.registrationConsents.registrationId, registrationId)
      )
    );

  await db
    .delete(schema.integrationDeliveries)
    .where(
      and(
        eq(schema.integrationDeliveries.tenantId, tenantId),
        eq(schema.integrationDeliveries.registrationId, registrationId)
      )
    );

  await db
    .delete(schema.emailLogs)
    .where(
      and(
        eq(schema.emailLogs.tenantId, tenantId),
        eq(schema.emailLogs.registrationId, registrationId)
      )
    );

  // If this registration was linked to an invite entry, reset invite entry to INVITED (§25.4)
  if (reg.inviteEntryId) {
    await db
      .update(schema.inviteListEntries)
      .set({ status: "INVITED", registrationId: null })
      .where(
        and(
          eq(schema.inviteListEntries.id, reg.inviteEntryId),
          eq(schema.inviteListEntries.tenantId, tenantId)
        )
      );
  }

  // Delete registration record
  await db
    .delete(schema.registrations)
    .where(
      and(
        eq(schema.registrations.id, registrationId),
        eq(schema.registrations.tenantId, tenantId)
      )
    );

  // 4. Record irreversible audit log (§12.4)
  await logAudit({
    tenantId,
    actorUserId,
    action: "registration.delete",
    entityType: "registration",
    entityId: registrationId,
    detail: {
      fullName: reg.fullName,
      phone: reg.phone,
      email: reg.email,
      ticketCode: reg.ticketCode || null,
      eventId: reg.eventId,
    },
  });

  return { success: true };
}
