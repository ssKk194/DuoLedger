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

export interface OverdueDailyInterestResult {
  overdueDays: number;
  dailyInterestRatePct: number;
  dailyInterestPaise: number;
  accruedOverdueInterestPaise: number;
  totalPayableWithOverdueInterestPaise: number;
}

export const OVERDUE_DAILY_INTEREST_PCT = 0.1;

/**
 * When an open long-term payment goes past its due date, it accrues
 * 0.1% simple daily interest on the outstanding balance for each overdue IST day.
 */
export function computeOverdueDailyInterest(params: {
  outstandingPaise: number;
  principalPaise?: number;
  repayments?: Array<{ amount_paise: number; created_at: string }>;
  dueDate: string | null | undefined;
  overdueInterestSettledUntil?: string | null | undefined;
  status: string;
  approvalStatus?: string;
  todayIST?: string;
}): OverdueDailyInterestResult {
  const {
    outstandingPaise,
    principalPaise,
    repayments,
    dueDate,
    overdueInterestSettledUntil,
    status,
    approvalStatus,
    todayIST,
  } = params;

  const base = Math.max(0, outstandingPaise);
  const empty: OverdueDailyInterestResult = {
    overdueDays: 0,
    dailyInterestRatePct: OVERDUE_DAILY_INTEREST_PCT,
    dailyInterestPaise: 0,
    accruedOverdueInterestPaise: 0,
    totalPayableWithOverdueInterestPaise: base,
  };

  if (base <= 0 || !dueDate) return empty;
  if (status === "repaid" || status === "waived") return empty;
  if (approvalStatus === "rejected") return empty;

  const dueDays = parseYMDToUTCDays(dueDate);
  const todayDays = parseYMDToUTCDays(todayIST ?? getTodayISTInput());
  if (dueDays === null || todayDays === null) return empty;

  const totalOverdueDays = todayDays - dueDays;
  if (totalOverdueDays <= 0) return empty;

  // Replay historical repayments when overdueInterestSettledUntil is not yet stored in DB
  if (
    !overdueInterestSettledUntil &&
    principalPaise !== undefined &&
    repayments &&
    repayments.length > 0
  ) {
    let balance = Math.max(0, principalPaise);
    let cursorDay = dueDays;
    let totalAccruedInterest = 0;

    const sorted = [...repayments].sort(
      (a, b) => Date.parse(a.created_at) - Date.parse(b.created_at)
    );

    for (const rep of sorted) {
      const repYMD = getTodayISTInput(new Date(rep.created_at));
      const repDays = parseYMDToUTCDays(repYMD) ?? cursorDay;
      if (repDays > cursorDay) {
        const spanDays = Math.min(repDays, todayDays) - cursorDay;
        if (spanDays > 0 && balance > 0) {
          const spanInterest = Math.round(
            balance * (OVERDUE_DAILY_INTEREST_PCT / 100) * spanDays
          );
          balance += spanInterest;
          totalAccruedInterest += spanInterest;
        }
        cursorDay = Math.min(repDays, todayDays);
      }
      balance = Math.max(0, balance - rep.amount_paise);
    }

    if (todayDays > cursorDay && balance > 0) {
      const tailDays = todayDays - cursorDay;
      const tailInterest = Math.round(
        balance * (OVERDUE_DAILY_INTEREST_PCT / 100) * tailDays
      );
      balance += tailInterest;
      totalAccruedInterest += tailInterest;
    }

    const dailyInterestPaise = Math.round(
      balance * (OVERDUE_DAILY_INTEREST_PCT / 100)
    );

    return {
      overdueDays: totalOverdueDays,
      dailyInterestRatePct: OVERDUE_DAILY_INTEREST_PCT,
      dailyInterestPaise,
      accruedOverdueInterestPaise: Math.max(
        totalAccruedInterest,
        balance - base
      ),
      totalPayableWithOverdueInterestPaise: Math.max(base, balance),
    };
  }

  const settledDays = overdueInterestSettledUntil
    ? parseYMDToUTCDays(overdueInterestSettledUntil)
    : null;
  const effectiveStartDays =
    settledDays !== null ? Math.max(dueDays, settledDays) : dueDays;

  const overdueDays = todayDays - effectiveStartDays;
  if (overdueDays <= 0) return empty;

  const dailyInterestPaise = Math.round(base * (OVERDUE_DAILY_INTEREST_PCT / 100));
  const accruedOverdueInterestPaise = Math.round(
    base * (OVERDUE_DAILY_INTEREST_PCT / 100) * overdueDays
  );

  return {
    overdueDays,
    dailyInterestRatePct: OVERDUE_DAILY_INTEREST_PCT,
    dailyInterestPaise,
    accruedOverdueInterestPaise,
    totalPayableWithOverdueInterestPaise: base + accruedOverdueInterestPaise,
  };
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
