export const EVENT_TIMEZONE = "Asia/Ho_Chi_Minh";

const VIETNAMESE_WEEKDAYS = [
  "Chủ Nhật",
  "Thứ Hai",
  "Thứ Ba",
  "Thứ Tư",
  "Thứ Năm",
  "Thứ Sáu",
  "Thứ Bảy",
] as const;

interface VietnamDateParts {
  day: string;
  month: string;
  monthNum: number;
  year: string;
  hour: string;
  minute: string;
  second: string;
  weekdayName: string;
}

const vnPartsFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: EVENT_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
  weekday: "short",
});

const WEEKDAY_MAP: Record<string, (typeof VIETNAMESE_WEEKDAYS)[number]> = {
  Sun: "Chủ Nhật",
  Mon: "Thứ Hai",
  Tue: "Thứ Ba",
  Wed: "Thứ Tư",
  Thu: "Thứ Năm",
  Fri: "Thứ Sáu",
  Sat: "Thứ Bảy",
};

function extractVietnamParts(input: string | Date): VietnamDateParts | null {
  const date = input instanceof Date ? input : new Date(input);
  if (isNaN(date.getTime())) return null;

  const parts = vnPartsFormatter.formatToParts(date);
  const map: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== "literal") {
      map[part.type] = part.value;
    }
  }

  const rawHour = map.hour === "24" ? "00" : map.hour || "00";
  const monthStr = map.month || "01";
  return {
    day: map.day || "01",
    month: monthStr,
    monthNum: Number.parseInt(monthStr, 10) || 1,
    year: map.year || "1970",
    hour: rawHour.padStart(2, "0"),
    minute: (map.minute || "00").padStart(2, "0"),
    second: (map.second || "00").padStart(2, "0"),
    weekdayName: WEEKDAY_MAP[map.weekday || ""] || VIETNAMESE_WEEKDAYS[0],
  };
}

/** Formats time in Asia/Ho_Chi_Minh as HH:mm (deterministic across SSR & browser). */
export function formatVietnamTime(input: string | Date): string {
  const p = extractVietnamParts(input);
  return p ? `${p.hour}:${p.minute}` : String(input);
}

/** Formats date in Asia/Ho_Chi_Minh as DD/MM/YYYY. */
export function formatVietnamShortDate(input: string | Date): string {
  const p = extractVietnamParts(input);
  return p ? `${p.day}/${p.month}/${p.year}` : String(input);
}

/** Formats full Vietnamese date for Landing Hero (e.g. "Thứ Bảy, 12 tháng 12, 2026"). */
export function formatVietnamLongDate(input: string | Date): string {
  const p = extractVietnamParts(input);
  return p
    ? `${p.weekdayName}, ${Number(p.day)} tháng ${p.monthNum}, ${p.year}`
    : String(input);
}

/** Formats event datetime for Ticket page (e.g. "00:26 • Thứ Bảy, 12/12/2026"). */
export function formatVietnamTicketDateTime(input: string | Date): string {
  const p = extractVietnamParts(input);
  return p
    ? `${p.hour}:${p.minute} • ${p.weekdayName}, ${p.day}/${p.month}/${p.year}`
    : String(input);
}

/** Formats compact event datetime (e.g. "00:26 • 12/12/2026"). */
export function formatVietnamCompactDateTime(input: string | Date): string {
  const p = extractVietnamParts(input);
  return p ? `${p.hour}:${p.minute} • ${p.day}/${p.month}/${p.year}` : String(input);
}

/** Formats datetime for rendered invitation PNG cards (e.g. "00:26 — Ngày 12/12/2026"). */
export function formatVietnamCardDateTime(input: string | Date): string {
  const p = extractVietnamParts(input);
  return p ? `${p.hour}:${p.minute} — Ngày ${p.day}/${p.month}/${p.year}` : String(input);
}

/** Formats full timestamp for logs/exports in Asia/Ho_Chi_Minh (e.g. "00:26:08 12/12/2026"). */
export function formatVietnamTimestamp(
  input: string | Date,
  includeSeconds = true
): string {
  const p = extractVietnamParts(input);
  if (!p) return String(input);
  const time = includeSeconds ? `${p.hour}:${p.minute}:${p.second}` : `${p.hour}:${p.minute}`;
  return `${time} ${p.day}/${p.month}/${p.year}`;
}

/**
 * Formats an ISO string or Date into "YYYY-MM-DDTHH:mm" in Asia/Ho_Chi_Minh
 * for <input type="datetime-local" /> without the -7h UTC shift.
 */
export function toVietnamDatetimeLocalInput(input: string | Date): string {
  const p = extractVietnamParts(input);
  if (!p) return "";
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

/**
 * Converts a "YYYY-MM-DDTHH:mm" string typed in Asia/Ho_Chi_Minh (+07:00)
 * into a standard UTC ISO string.
 */
export function fromVietnamDatetimeLocalInput(localValue: string): string {
  const trimmed = (localValue || "").trim();
  if (!trimmed) return "";
  if (/[zZ]|[+-]\d{2}:\d{2}$/.test(trimmed)) {
    const d = new Date(trimmed);
    return isNaN(d.getTime()) ? "" : d.toISOString();
  }
  const normalized = trimmed.length === 16 ? `${trimmed}:00` : trimmed;
  const parsed = new Date(`${normalized}+07:00`);
  return isNaN(parsed.getTime()) ? "" : parsed.toISOString();
}
