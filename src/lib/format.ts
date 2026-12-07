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
