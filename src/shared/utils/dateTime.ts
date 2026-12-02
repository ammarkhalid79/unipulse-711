import type { Timestamp } from 'firebase/firestore';

export const CAMPUS_TIMEZONE = 'Asia/Karachi';

/**
 * Converts a Firestore Timestamp, Date, or ISO string to a JS Date (UTC internally).
 */
export function toDate(value: Timestamp | Date | string | null | undefined): Date | null {
  if (!value) return null;
  if (value instanceof Date) return value;
  if (typeof value === 'string') {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  if (typeof value === 'object' && 'toDate' in value && typeof value.toDate === 'function') {
    return value.toDate();
  }
  return null;
}

/**
 * Formats a UTC date/timestamp for display in Asia/Karachi timezone.
 */
export function formatKarachiDateTime(
  value: Timestamp | Date | string | null | undefined,
  options: Intl.DateTimeFormatOptions = {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }
): string {
  const date = toDate(value);
  if (!date) return '—';
  return new Intl.DateTimeFormat('en-PK', {
    ...options,
    timeZone: CAMPUS_TIMEZONE,
  }).format(date);
}

/**
 * Formats only the date portion in Asia/Karachi timezone.
 */
export function formatKarachiDate(value: Timestamp | Date | string | null | undefined): string {
  return formatKarachiDateTime(value, {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
  });
}

/**
 * Formats current time in Asia/Karachi with PKT suffix.
 */
export function getCurrentKarachiTimeLabel(): string {
  return `${formatKarachiDateTime(new Date(), {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  })} PKT`;
}

/**
 * Converts an HTML datetime-local string ("YYYY-MM-DDTHH:mm") entered in Asia/Karachi (PKT, UTC+05:00)
 * into a UTC Date object for Firestore Timestamp storage.
 */
export function karachiInputToUtcDate(localValue: string): Date | null {
  if (!localValue) return null;
  const trimmed = localValue.trim();
  const normalized = trimmed.length === 16 ? `${trimmed}:00+05:00` : `${trimmed}+05:00`;
  const parsed = new Date(normalized);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/**
 * Formats a Firestore Timestamp or Date as "YYYY-MM-DDTHH:mm" in Asia/Karachi for datetime-local inputs.
 */
export function toKarachiDateTimeInput(value: Timestamp | Date | string | null | undefined): string {
  const date = toDate(value);
  if (!date) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: CAMPUS_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);

  const lookup = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const hour = lookup.hour === '24' ? '00' : lookup.hour;
  return `${lookup.year}-${lookup.month}-${lookup.day}T${hour}:${lookup.minute}`;
}

/**
 * Returns YYYY-MM-DD in Asia/Karachi timezone for date filtering.
 */
export function toKarachiDateKey(value: Timestamp | Date | string | null | undefined): string {
  const input = toKarachiDateTimeInput(value);
  return input ? input.slice(0, 10) : '';
}
