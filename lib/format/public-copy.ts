/**
 * Sanitizes technical / admin wording into guest-friendly Vietnamese copy
 * on public landing & registration views without touching underlying DB records.
 */
export function sanitizePublicEventCopy(text: string): string;
export function sanitizePublicEventCopy(text: string | null | undefined): string | null;
export function sanitizePublicEventCopy(text: string | null | undefined): string | null {
  if (!text) return text ?? null;
  return text
    .replace(/màn hình chào\s+LCD/gi, "màn hình chào sự kiện")
    .replace(/màn hình\s+LCD/gi, "màn hình chào sự kiện")
    .replace(/duyệt khung giờ/gi, "chọn khung giờ tham dự");
}
