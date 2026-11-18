/**
 * Injectable billing clock (§0.5).
 * All billing modules MUST read current time via `now()` instead of calling `Date.now()` or `new Date()` directly.
 */

let clockOverride: (() => Date) | null = null;

export function now(): Date {
  return clockOverride ? clockOverride() : new Date();
}

export function setBillingClock(fn: (() => Date) | null): void {
  clockOverride = fn;
}

export function resetBillingClock(): void {
  clockOverride = null;
}

export function parseBillingDate(value: string | Date | null | undefined): Date | null {
  if (value == null) return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function addDays(base: Date, days: number): Date {
  return new Date(base.getTime() + days * 24 * 60 * 60 * 1000);
}

export function addHours(base: Date, hours: number): Date {
  return new Date(base.getTime() + hours * 60 * 60 * 1000);
}

export function addSeconds(base: Date, seconds: number): Date {
  return new Date(base.getTime() + seconds * 1000);
}

export function nowIso(): string {
  return now().toISOString();
}
