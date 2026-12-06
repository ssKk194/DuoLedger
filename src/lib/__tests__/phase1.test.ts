import { describe, it, expect } from "vitest";
import { formatPaiseToINR } from "@/lib/format";
import { signupSchema } from "@/lib/validators/auth";
import { createWorkspaceSchema, invitePartnerSchema } from "@/lib/validators/workspace";

describe("DuoLedger Phase 1 Utilities & Validators", () => {
  it("formats integer paise to INR accurately without floating-point drift", () => {
    expect(formatPaiseToINR(0)).toBe("₹0.00");
    expect(formatPaiseToINR(150000)).toBe("₹1,500.00");
    expect(formatPaiseToINR(40050)).toBe("₹400.50");
    expect(formatPaiseToINR(10000000)).toBe("₹1,00,000.00");
  });

  it("validates signup password confirmation", () => {
    const bad = signupSchema.safeParse({
      fullName: "Aarav Sharma",
      displayName: "Aarav",
      email: "aarav@example.com",
      password: "password123",
      confirmPassword: "password456",
    });
    expect(bad.success).toBe(false);

    const good = signupSchema.safeParse({
      fullName: "Aarav Sharma",
      displayName: "Aarav",
      email: "aarav@example.com",
      password: "password123",
      confirmPassword: "password123",
    });
    expect(good.success).toBe(true);
  });

  it("validates workspace creation and partner invitation inputs", () => {
    expect(createWorkspaceSchema.safeParse({ name: "" }).success).toBe(false);
    expect(createWorkspaceSchema.safeParse({ name: "Home Ledger" }).success).toBe(true);

    expect(
      invitePartnerSchema.safeParse({
        workspaceId: "not-a-uuid",
        email: "partner@example.com",
      }).success
    ).toBe(false);
  });
});
