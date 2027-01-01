import { describe, expect, it } from "vitest";
import {
  computeOverdueDailyInterest,
  getDueDateAlert,
} from "@/lib/due-date-alerts";

describe("getDueDateAlert", () => {
  const today = "2026-12-12";

  it("returns null when dueDate is empty or more than 30 days away", () => {
    expect(
      getDueDateAlert({ dueDate: null, status: "active", todayIST: today })
    ).toBeNull();
    expect(
      getDueDateAlert({ dueDate: "", status: "active", todayIST: today })
    ).toBeNull();
    expect(
      getDueDateAlert({
        dueDate: "2027-01-12", // 31 days away
        status: "active",
        todayIST: today,
      })
    ).toBeNull();
  });

  it("returns 1-month, 15-day, 5-day, 1-day, and due-today reminders", () => {
    const oneMonth = getDueDateAlert({
      dueDate: "2027-01-11", // 30 days
      status: "active",
      todayIST: today,
    });
    expect(oneMonth?.level).toBe("info");
    expect(oneMonth?.title).toBe("1-Month Reminder");

    const fifteenDays = getDueDateAlert({
      dueDate: "2026-12-27", // 15 days
      status: "active",
      todayIST: today,
    });
    expect(fifteenDays?.level).toBe("warning");
    expect(fifteenDays?.title).toBe("15-Day Reminder");

    const fiveDays = getDueDateAlert({
      dueDate: "2026-12-17", // 5 days
      status: "active",
      todayIST: today,
    });
    expect(fiveDays?.level).toBe("urgent");
    expect(fiveDays?.title).toBe("5-Day Reminder");

    const oneDay = getDueDateAlert({
      dueDate: "2026-12-13", // 1 day
      status: "active",
      todayIST: today,
    });
    expect(oneDay?.level).toBe("urgent");
    expect(oneDay?.title).toBe("1-Day Reminder");

    const dueToday = getDueDateAlert({
      dueDate: "2026-12-12", // 0 days
      status: "active",
      todayIST: today,
    });
    expect(dueToday?.level).toBe("critical");
    expect(dueToday?.badge).toBe("DUE TODAY");
  });

  it("returns critical overdue alert after due date and ignores repaid/waived/rejected", () => {
    const overdue = getDueDateAlert({
      dueDate: "2026-12-09", // 3 days overdue
      status: "partially_repaid",
      approvalStatus: "approved",
      todayIST: today,
    });
    expect(overdue?.level).toBe("critical");
    expect(overdue?.badge).toBe("CRITICAL OVERDUE");
    expect(overdue?.message).toContain("Overdue by 3 days");

    expect(
      getDueDateAlert({
        dueDate: "2026-12-09",
        status: "repaid",
        todayIST: today,
      })
    ).toBeNull();
    expect(
      getDueDateAlert({
        dueDate: "2026-12-09",
        status: "waived",
        todayIST: today,
      })
    ).toBeNull();
    expect(
      getDueDateAlert({
        dueDate: "2026-12-09",
        status: "active",
        approvalStatus: "rejected",
        todayIST: today,
      })
    ).toBeNull();
  });
});

describe("computeOverdueDailyInterest", () => {
  const today = "2027-01-02";

  it("returns 0 overdue interest when not overdue, repaid, or missing due date", () => {
    expect(
      computeOverdueDailyInterest({
        outstandingPaise: 100000,
        dueDate: "2027-01-02",
        status: "active",
        todayIST: today,
      }).accruedOverdueInterestPaise
    ).toBe(0);

    expect(
      computeOverdueDailyInterest({
        outstandingPaise: 100000,
        dueDate: "2026-12-28",
        status: "repaid",
        todayIST: today,
      }).accruedOverdueInterestPaise
    ).toBe(0);

    expect(
      computeOverdueDailyInterest({
        outstandingPaise: 100000,
        dueDate: null,
        status: "active",
        todayIST: today,
      }).accruedOverdueInterestPaise
    ).toBe(0);
  });

  it("adds 0.1% interest per overdue day on outstanding balance", () => {
    const res = computeOverdueDailyInterest({
      outstandingPaise: 100000, // ₹1000.00
      dueDate: "2026-12-28", // 5 days overdue on 2027-01-02
      status: "active",
      todayIST: today,
    });

    expect(res.overdueDays).toBe(5);
    expect(res.dailyInterestPaise).toBe(100); // ₹1.00/day
    expect(res.accruedOverdueInterestPaise).toBe(500); // ₹5.00 total
    expect(res.totalPayableWithOverdueInterestPaise).toBe(100500); // ₹1005.00
  });

  it("preserves accrued interest after partial payment (420 -> 420.84, pay 200 -> 220.84)", () => {
    // 2 days overdue on ₹420.00 = ₹420.84
    const beforePay = computeOverdueDailyInterest({
      outstandingPaise: 42000,
      dueDate: "2026-12-31",
      status: "active",
      todayIST: today,
    });
    expect(beforePay.totalPayableWithOverdueInterestPaise).toBe(42084);

    // After paying ₹200.00 today (2027-01-02), SQL sets outstanding_paise = 22084 & settled_until = 2027-01-02
    const sameDayAfterPay = computeOverdueDailyInterest({
      outstandingPaise: 22084,
      dueDate: "2026-12-31",
      overdueInterestSettledUntil: today,
      status: "partially_repaid",
      todayIST: today,
    });
    expect(sameDayAfterPay.accruedOverdueInterestPaise).toBe(0);
    expect(sameDayAfterPay.totalPayableWithOverdueInterestPaise).toBe(22084);

    // Next day (2027-01-03), 0.1% accrues on ₹220.84 (+₹0.22)
    const nextDay = computeOverdueDailyInterest({
      outstandingPaise: 22084,
      dueDate: "2026-12-31",
      overdueInterestSettledUntil: today,
      status: "partially_repaid",
      todayIST: "2027-01-03",
    });
    expect(nextDay.overdueDays).toBe(1);
    expect(nextDay.accruedOverdueInterestPaise).toBe(22);
    expect(nextDay.totalPayableWithOverdueInterestPaise).toBe(22106);
  });

  it("replays historical repayments accurately when overdueInterestSettledUntil is null (420 - 220 today -> 200.84)", () => {
    const res = computeOverdueDailyInterest({
      outstandingPaise: 20000,
      principalPaise: 42000,
      repayments: [
        {
          amount_paise: 22000,
          created_at: "2027-01-01T20:00:00.000Z", // 2027-01-02 01:30 IST
        },
      ],
      dueDate: "2026-12-31",
      status: "partially_repaid",
      todayIST: "2027-01-02",
    });

    expect(res.overdueDays).toBe(2);
    expect(res.accruedOverdueInterestPaise).toBe(84);
    expect(res.totalPayableWithOverdueInterestPaise).toBe(20084);
  });
});
