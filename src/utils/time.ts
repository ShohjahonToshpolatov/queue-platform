/**
 * Utilities for converting between business-local calendar dates/times and UTC Date objects
 * without relying on the server's OS timezone.
 */

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function getFormatter(timeZone: string): Intl.DateTimeFormat {
  let formatter = formatterCache.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
    formatterCache.set(timeZone, formatter);
  }
  return formatter;
}

function getTimeZoneOffsetMs(utcDate: Date, timeZone: string): number {
  const parts = getFormatter(timeZone).formatToParts(utcDate);
  const lookup: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      lookup[part.type] = part.value;
    }
  }
  const hour = lookup.hour === '24' ? '00' : lookup.hour;
  const asUtc = Date.UTC(
    Number(lookup.year),
    Number(lookup.month) - 1,
    Number(lookup.day),
    Number(hour),
    Number(lookup.minute),
    Number(lookup.second)
  );
  return asUtc - utcDate.getTime();
}

/**
 * Parses a YYYY-MM-DD string into numeric parts and returns its day of week (0=Sun..6=Sat).
 */
export function parseCalendarDate(dateStr: string): {
  year: number;
  month: number;
  day: number;
  dayOfWeek: number;
} {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!match) {
    throw new Error(`Invalid date format: ${dateStr}`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const probe = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    throw new Error(`Invalid calendar date: ${dateStr}`);
  }
  return { year, month, day, dayOfWeek: probe.getUTCDay() };
}

/**
 * Converts a YYYY-MM-DD date + HH:MM(:SS) wall-clock time in `timeZone` to a UTC Date.
 */
export function localDateTimeToUtc(
  dateStr: string,
  timeStr: string,
  timeZone: string
): Date {
  const { year, month, day } = parseCalendarDate(dateStr);
  const timeMatch = /^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/.exec(timeStr);
  if (!timeMatch) {
    throw new Error(`Invalid time format: ${timeStr}`);
  }
  const hour = Number(timeMatch[1]);
  const minute = Number(timeMatch[2]);
  const second = Number(timeMatch[3] || 0);

  const naiveUtcMs = Date.UTC(year, month - 1, day, hour, minute, second);
  const firstOffset = getTimeZoneOffsetMs(new Date(naiveUtcMs), timeZone);
  const adjusted = new Date(naiveUtcMs - firstOffset);
  const secondOffset = getTimeZoneOffsetMs(adjusted, timeZone);
  return new Date(naiveUtcMs - secondOffset);
}

/**
 * Formats a UTC Date as local YYYY-MM-DD and HH:MM in the target timezone.
 */
export function formatUtcInTimeZone(
  utcDate: Date,
  timeZone: string
): { date: string; time: string; dayOfWeek: number } {
  const parts = getFormatter(timeZone).formatToParts(utcDate);
  const lookup: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      lookup[part.type] = part.value;
    }
  }
  const hour = lookup.hour === '24' ? '00' : lookup.hour;
  const date = `${lookup.year}-${lookup.month}-${lookup.day}`;
  const time = `${hour}:${lookup.minute}`;
  const { dayOfWeek } = parseCalendarDate(date);
  return { date, time, dayOfWeek };
}

/**
 * Converts HH:MM(:SS) string to minutes since midnight.
 */
export function timeStringToMinutes(timeStr: string): number {
  const [hours, minutes] = timeStr.split(':').map(Number);
  return hours * 60 + minutes;
}
