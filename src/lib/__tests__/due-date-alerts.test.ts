import { describe, expect, it } from "vitest";
import { getDueDateAlert } from "@/lib/due-date-alerts";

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
