import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { eq, and, sql, desc } from "drizzle-orm";
import { normalizePhone } from "@/lib/registration/validation";
import * as XLSX from "xlsx";

export interface InviteImportResult {
  importId: string;
  totalRows: number;
  importedCount: number;
  duplicateCount: number;
  errorCount: number;
  errors: Array<{ row: number; reason: string }>;
}

/**
 * Generates an empty Excel template for importing invitees (§25.4, API #27).
 */
export function generateInviteTemplateBuffer(): Buffer {
  const headers = [
    {
      "Họ tên": "Nguyễn Văn A",
      "Số điện thoại": "0901234567",
      Email: "nguyenvana@example.com",
      Sàn: "Sàn Picity Miền Nam",
      "Loại người tham dự": "KHACH",
      "Khung giờ": "09:00 - 10:30",
    },
  ];

  const workbook = XLSX.utils.book_new();
  const worksheet = XLSX.utils.json_to_sheet(headers);
  XLSX.utils.book_append_sheet(workbook, worksheet, "Danh sách mời");

  return XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });
}

/**
 * Parses and processes an uploaded Excel invite list (§25.4, API #27).
 */
export async function processInviteImport(
  tenantId: string,
  eventId: string,
  userId: string,
  fileBuffer: Buffer
): Promise<InviteImportResult> {
  const workbook = XLSX.read(fileBuffer, { type: "buffer" });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    throw new Error("Tệp Excel không có trang tính");
  }

  const rawRows: any[] = XLSX.utils.sheet_to_json(workbook.Sheets[firstSheetName]);

  // Pre-load event agencies, attendee types, and time slots for fast lookups
  const agencies = await db
    .select()
    .from(schema.agencies)
    .where(and(eq(schema.agencies.tenantId, tenantId), eq(schema.agencies.eventId, eventId)));

  const agencyMap = new Map(agencies.map((a) => [a.name.toLowerCase().trim(), a.id]));

  const attendeeTypes = await db
    .select()
    .from(schema.attendeeTypes)
    .where(and(eq(schema.attendeeTypes.tenantId, tenantId), eq(schema.attendeeTypes.eventId, eventId)));

  const attendeeTypeMap = new Map(
    attendeeTypes.map((t) => [t.code.toUpperCase().trim(), t.id])
  );
  // Also support matching by attendee type name
  attendeeTypes.forEach((t) => {
    attendeeTypeMap.set(t.name.toLowerCase().trim(), t.id);
  });

  const timeSlots = await db
    .select()
    .from(schema.eventTimeSlots)
    .where(and(eq(schema.eventTimeSlots.tenantId, tenantId), eq(schema.eventTimeSlots.eventId, eventId)));

  const timeSlotMap = new Map(
    timeSlots.map((s) => [s.label.toLowerCase().trim(), s.id])
  );

  // Existing invited phones in this event
  const existingInvites = await db
    .select({ phone: schema.inviteListEntries.phone })
    .from(schema.inviteListEntries)
    .where(
      and(
        eq(schema.inviteListEntries.tenantId, tenantId),
        eq(schema.inviteListEntries.eventId, eventId),
        eq(schema.inviteListEntries.status, "INVITED")
      )
    );

  const existingPhoneSet = new Set(existingInvites.map((i) => i.phone));
  const seenInFile = new Set<string>();

  const validEntries: any[] = [];
  const errors: Array<{ row: number; reason: string }> = [];
  let duplicateCount = 0;

  let rowIdx = 1; // Header is row 1, data starts row 2
  for (const row of rawRows) {
    rowIdx++;
    const rawPhone =
      row["Số điện thoại"] ||
      row["SĐT"] ||
      row["Phone"] ||
      row["Điện thoại"] ||
      row["phone"];

    if (!rawPhone) {
      errors.push({ row: rowIdx, reason: "Thiếu số điện thoại bắt buộc" });
      continue;
    }

    const phoneCheck = normalizePhone(String(rawPhone));
    if (!phoneCheck.valid) {
      errors.push({ row: rowIdx, reason: `Số điện thoại '${rawPhone}' không hợp lệ` });
      continue;
    }
    const normPhone = phoneCheck.normalized;

    // Duplicate check in current file
    if (seenInFile.has(normPhone)) {
      duplicateCount++;
      continue;
    }
    seenInFile.add(normPhone);

    // Duplicate check in existing event invite entries
    if (existingPhoneSet.has(normPhone)) {
      duplicateCount++;
      continue;
    }

    // Agency match (optional)
    const rawAgency = row["Sàn"] || row["Sàn phân phối"] || row["Đại lý"] || row["agency"];
    let agencyId: string | null = null;
    if (rawAgency) {
      const match = agencyMap.get(String(rawAgency).toLowerCase().trim());
      if (!match) {
        errors.push({ row: rowIdx, reason: `Sàn '${rawAgency}' không có trong sự kiện` });
        continue;
      }
      agencyId = match;
    }

    // Attendee Type match (optional)
    const rawType = row["Loại người tham dự"] || row["Loại khách"] || row["type"];
    let attendeeTypeId: string | null = null;
    if (rawType) {
      const match =
        attendeeTypeMap.get(String(rawType).toUpperCase().trim()) ||
        attendeeTypeMap.get(String(rawType).toLowerCase().trim());
      if (!match) {
        errors.push({ row: rowIdx, reason: `Loại người tham dự '${rawType}' không hợp lệ` });
        continue;
      }
      attendeeTypeId = match;
    }

    // Time Slot match (optional)
    const rawSlot = row["Khung giờ"] || row["Ca"] || row["timeSlot"];
    let timeSlotId: string | null = null;
    if (rawSlot) {
      const match = timeSlotMap.get(String(rawSlot).toLowerCase().trim());
      if (!match) {
        errors.push({ row: rowIdx, reason: `Khung giờ '${rawSlot}' không có trong sự kiện` });
        continue;
      }
      timeSlotId = match;
    }

    const fullName = row["Họ tên"] || row["Họ và tên"] || row["Tên"] || row["fullName"] || null;
    const email = row["Email"] || row["email"] || null;

    validEntries.push({
      tenantId,
      eventId,
      fullName: fullName ? String(fullName).trim() : null,
      phone: normPhone,
      email: email ? String(email).trim().toLowerCase() : null,
      agencyId,
      attendeeTypeId,
      timeSlotId,
      status: "INVITED",
    });
  }

  // Transaction: insert invite_imports + invite_list_entries
  return await db.transaction(async (tx) => {
    const [importRecord] = await tx
      .insert(schema.inviteImports)
      .values({
        tenantId,
        eventId,
        importedBy: userId,
        totalRows: rawRows.length,
        importedCount: validEntries.length,
        duplicateCount,
        errorCount: errors.length,
        errors,
      })
      .returning();

    for (const entry of validEntries) {
      await tx.insert(schema.inviteListEntries).values({
        ...entry,
        importId: importRecord.id,
      });
    }

    return {
      importId: importRecord.id,
      totalRows: rawRows.length,
      importedCount: validEntries.length,
      duplicateCount,
      errorCount: errors.length,
      errors,
    };
  });
}

/**
 * List paginated invite list entries for an event.
 */
export async function listEventInvites(
  tenantId: string,
  eventId: string,
  options?: { page?: number; pageSize?: number; search?: string }
) {
  const page = Math.max(1, options?.page || 1);
  const pageSize = Math.min(100, Math.max(10, options?.pageSize || 20));
  const offset = (page - 1) * pageSize;

  let conditions: any[] = [
    eq(schema.inviteListEntries.tenantId, tenantId),
    eq(schema.inviteListEntries.eventId, eventId),
  ];

  const totalResult = await db
    .select({ count: sql<number>`count(*)` })
    .from(schema.inviteListEntries)
    .where(and(...conditions));

  const total = Number(totalResult[0]?.count) || 0;

  const items = await db
    .select({
      id: schema.inviteListEntries.id,
      phone: schema.inviteListEntries.phone,
      fullName: schema.inviteListEntries.fullName,
      email: schema.inviteListEntries.email,
      status: schema.inviteListEntries.status,
      registrationId: schema.inviteListEntries.registrationId,
      createdAt: schema.inviteListEntries.createdAt,
      agencyName: schema.agencies.name,
      attendeeTypeName: schema.attendeeTypes.name,
      timeSlotLabel: schema.eventTimeSlots.label,
    })
    .from(schema.inviteListEntries)
    .leftJoin(schema.agencies, eq(schema.inviteListEntries.agencyId, schema.agencies.id))
    .leftJoin(schema.attendeeTypes, eq(schema.inviteListEntries.attendeeTypeId, schema.attendeeTypes.id))
    .leftJoin(schema.eventTimeSlots, eq(schema.inviteListEntries.timeSlotId, schema.eventTimeSlots.id))
    .where(and(...conditions))
    .orderBy(desc(schema.inviteListEntries.createdAt))
    .limit(pageSize)
    .offset(offset);

  return { items, total, page, pageSize };
}
