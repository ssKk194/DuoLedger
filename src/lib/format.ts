/**
 * Deterministic currency & date formatting utilities for DuoLedger.
 * Primary currency: INR (₹), stored as integer paise.
 * Primary timezone: Asia/Kolkata (IST).
 */

export const DEFAULT_CURRENCY = "INR";
export const DEFAULT_TIMEZONE = "Asia/Kolkata";

const inrFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const inrCompactFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

/**
 * Formats an integer amount in paise as Indian Rupees (e.g. 150000 -> ₹1,500.00).
 * Never uses floating-point arithmetic for ledger math; division by 100 is solely for display.
 */
export function formatPaiseToINR(
  paise: number,
  options: { compact?: boolean } = {}
): string {
  const rupees = paise / 100;
  return options.compact
    ? inrCompactFormatter.format(rupees)
    : inrFormatter.format(rupees);
}

/**
 * Formats an ISO timestamp or Date in Asia/Kolkata timezone.
 */
export function formatDateIST(
  date: Date | string,
  options: Intl.DateTimeFormatOptions = {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }
): string {
  const d = typeof date === "string" ? new Date(date) : date;
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: DEFAULT_TIMEZONE,
    ...options,
  }).format(d);
}

export function formatDateTimeIST(date: Date | string): string {
  return formatDateIST(date, {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}

/**
 * Returns current date in Asia/Kolkata as "YYYY-MM-DD" for <input type="date">.
 */
export function getTodayISTInput(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: DEFAULT_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/**
 * Returns current date & time in Asia/Kolkata as "YYYY-MM-DDTHH:mm" for <input type="datetime-local">.
 */
export function getNowISTInput(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: DEFAULT_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(now);

  const get = (type: string) =>
    parts.find((p) => p.type === type)?.value ?? "00";
  const hour = get("hour") === "24" ? "00" : get("hour");
  return `${get("year")}-${get("month")}-${get("day")}T${hour}:${get("minute")}`;
}

/**
 * Parses a "YYYY-MM-DDTHH:mm" (or "YYYY-MM-DD") string as Asia/Kolkata (+05:30)
 * and returns a UTC ISO string safe for PostgreSQL timestamptz, regardless of server timezone.
 */
export function parseISTToISO(raw: string): string {
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(trimmed)) {
    return new Date(`${trimmed}:00+05:30`).toISOString();
  }
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(trimmed)) {
    return new Date(`${trimmed}+05:30`).toISOString();
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return new Date(`${trimmed}T12:00:00+05:30`).toISOString();
  }
  const d = new Date(trimmed);
  if (Number.isNaN(d.getTime())) {
    throw new Error(`Invalid date/time: "${raw}"`);
  }
  return d.toISOString();
}

/**
 * Returns true if the given IST date/time string is in the future (beyond a 2-minute clock-skew buffer).
 */
export function isFutureIST(raw: string, now: Date = new Date()): boolean {
  const iso = parseISTToISO(raw);
  return new Date(iso).getTime() > now.getTime() + 2 * 60 * 1000;
}

export const TWO_DAYS_MS = 48 * 60 * 60 * 1000;

/**
 * Returns true if the record was created within the last 48 hours (2 days).
 * Records older than 48 hours are locked from deletion (ERP-style audit safety).
 */
export function isWithinTwoDays(createdAt: Date | string): boolean {
  const createdMs =
    typeof createdAt === "string"
      ? new Date(createdAt).getTime()
      : createdAt.getTime();
  if (Number.isNaN(createdMs)) return false;
  return Date.now() - createdMs <= TWO_DAYS_MS;
}
