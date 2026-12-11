import { formatDateIST, getTodayISTInput } from "@/lib/format";

export type DueAlertLevel = "critical" | "urgent" | "warning" | "info";

export interface DueDateAlert {
  level: DueAlertLevel;
  daysRemaining: number;
  badge: string;
  title: string;
  message: string;
}

function parseYMDToUTCDays(ymd: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const ms = Date.UTC(year, month - 1, day);
  if (Number.isNaN(ms)) return null;
  return Math.floor(ms / 86_400_000);
}

/**
 * Computes due-date reminder & critical alert tiers in IST calendar days:
 * - Overdue (< 0 days): critical alert
 * - Due today (0 days): critical alert
 * - 1 day before: urgent 1-day reminder
 * - 2..5 days before: urgent 5-day reminder
 * - 6..15 days before: warning 15-day reminder
 * - 16..30 days before: info 1-month reminder
 * - > 30 days before, or no due date, or closed/rejected: null
 */
export function getDueDateAlert(params: {
  dueDate: string | null | undefined;
  status: string;
  approvalStatus?: string;
  todayIST?: string;
}): DueDateAlert | null {
  const { dueDate, status, approvalStatus, todayIST } = params;

  if (!dueDate) return null;
  if (status === "repaid" || status === "waived") return null;
  if (approvalStatus === "rejected") return null;

  const dueDays = parseYMDToUTCDays(dueDate);
  const todayDays = parseYMDToUTCDays(todayIST ?? getTodayISTInput());
  if (dueDays === null || todayDays === null) return null;

  const daysRemaining = dueDays - todayDays;
  const formattedDue = formatDateIST(dueDate);

  if (daysRemaining < 0) {
    const overdueDays = Math.abs(daysRemaining);
    return {
      level: "critical",
      daysRemaining,
      badge: "CRITICAL OVERDUE",
      title: "Critical Alert: Payment Overdue",
      message: `Overdue by ${overdueDays} day${overdueDays === 1 ? "" : "s"} (was due ${formattedDue})`,
    };
  }

  if (daysRemaining === 0) {
    return {
      level: "critical",
      daysRemaining,
      badge: "DUE TODAY",
      title: "Due Today",
      message: `Payment is due today (${formattedDue})`,
    };
  }

  if (daysRemaining === 1) {
    return {
      level: "urgent",
      daysRemaining,
      badge: "1 DAY LEFT",
      title: "1-Day Reminder",
      message: `Due tomorrow (${formattedDue})`,
    };
  }

  if (daysRemaining <= 5) {
    return {
      level: "urgent",
      daysRemaining,
      badge: `${daysRemaining} DAYS LEFT`,
      title: "5-Day Reminder",
      message: `Due in ${daysRemaining} days (${formattedDue})`,
    };
  }

  if (daysRemaining <= 15) {
    return {
      level: "warning",
      daysRemaining,
      badge: `${daysRemaining} DAYS LEFT`,
      title: "15-Day Reminder",
      message: `Due in ${daysRemaining} days (${formattedDue})`,
    };
  }

  if (daysRemaining <= 30) {
    return {
      level: "info",
      daysRemaining,
      badge: `${daysRemaining} DAYS LEFT`,
      title: "1-Month Reminder",
      message: `Due in ${daysRemaining} days (${formattedDue})`,
    };
  }

  return null;
}
