import { describe, it, expect } from "vitest";
import {
  rupeesToPaise,
  computeTwoPersonSplits,
  computeNetSharedBalancePaise,
  computeIncomeExpenseSummary,
  computeMonthlyIncomeExpenseSummary,
  computePayBreakdownByPartnerAccount,
} from "@/lib/ledger/math";

const USER_A = "00000000-0000-0000-0000-000000000001";
const USER_B = "00000000-0000-0000-0000-000000000002";

describe("DuoLedger Deterministic Financial Math", () => {
  it("converts INR strings to exact integer paise without float drift", () => {
    expect(rupeesToPaise("400.55")).toBe(40055);
    expect(rupeesToPaise("1,500")).toBe(150000);
    expect(rupeesToPaise("₹ 2,499.90")).toBe(249990);
    expect(() => rupeesToPaise("abc")).toThrow();
  });

  it("splits 50/50 including odd paise without losing 1 paisa", () => {
    const [a, b] = computeTwoPersonSplits({
      totalAmountPaise: 101,
      payerId: USER_A,
      partnerId: USER_B,
      mode: "equal",
    });
    expect(a.shareAmountPaise + b.shareAmountPaise).toBe(101);
    expect(a.shareAmountPaise).toBe(51);
    expect(b.shareAmountPaise).toBe(50);
  });

  it("supports custom exact, percentage, and 100% splits", () => {
    const exact = computeTwoPersonSplits({
      totalAmountPaise: 40000,
      payerId: USER_A,
      partnerId: USER_B,
      mode: "exact",
      payerExactPaise: 15000,
    });
    expect(exact[0].shareAmountPaise).toBe(15000);
    expect(exact[1].shareAmountPaise).toBe(25000);

    const pct = computeTwoPersonSplits({
      totalAmountPaise: 10000,
      payerId: USER_A,
      partnerId: USER_B,
      mode: "percentage",
      payerPercentage: 30,
    });
    expect(pct[0].shareAmountPaise).toBe(3000);
    expect(pct[1].shareAmountPaise).toBe(7000);

    const fullOther = computeTwoPersonSplits({
      totalAmountPaise: 50000,
      payerId: USER_A,
      partnerId: USER_B,
      mode: "full_other",
    });
    expect(fullOther[0].shareAmountPaise).toBe(0);
    expect(fullOther[1].shareAmountPaise).toBe(50000);
  });

  it("calculates net shared balance ignoring pending/rejected transactions and applying settlements", () => {
    const net = computeNetSharedBalancePaise(
      [
        {
          id: "tx-1",
          transaction_type: "shared_expense",
          status: "approved",
          actual_payer_id: USER_A,
          amount_paise: 40000,
          splits: [
            { user_id: USER_A, share_amount_paise: 20000 },
            { user_id: USER_B, share_amount_paise: 20000 },
          ],
        },
        {
          id: "tx-pending",
          transaction_type: "shared_expense",
          status: "pending_review",
          actual_payer_id: USER_A,
          amount_paise: 100000,
          splits: [
            { user_id: USER_A, share_amount_paise: 50000 },
            { user_id: USER_B, share_amount_paise: 50000 },
          ],
        },
        {
          id: "tx-settle",
          transaction_type: "settlement",
          status: "approved",
          actual_payer_id: USER_B,
          amount_paise: 15000,
          splits: [],
        },
      ],
      USER_A,
      USER_B
    );
    // B owed A ₹200 (20000 paise), settled ₹150 (15000 paise) -> B owes A ₹50 (5000 paise)
    expect(net).toBe(5000);
  });

  it("excludes internal transfers, loans, and repayments from income/expense totals and reduces expense on refund", () => {
    const summary = computeIncomeExpenseSummary([
      { transaction_type: "income", status: "approved", amount_paise: 100000 },
      { transaction_type: "expense", status: "approved", amount_paise: 40000 },
      { transaction_type: "refund", status: "approved", amount_paise: 10000 },
      { transaction_type: "internal_transfer", status: "approved", amount_paise: 25000 },
      { transaction_type: "loan", status: "approved", amount_paise: 50000 },
      { transaction_type: "loan_repayment", status: "approved", amount_paise: 20000 },
    ]);

    expect(summary.totalIncomePaise).toBe(100000);
    expect(summary.totalExpensePaise).toBe(30000);
    expect(summary.netSavingsPaise).toBe(70000);
  });

  it("excludes unsettled shared_expense from monthly expense and counts settlement paid by user", () => {
    const monthly = computeMonthlyIncomeExpenseSummary(
      [
        {
          transaction_type: "income",
          status: "approved",
          amount_paise: 100000,
          actual_payer_id: USER_A,
          created_by: USER_A,
          occurred_at: "2026-12-05T10:00:00.000Z",
        },
        {
          transaction_type: "expense",
          status: "approved",
          amount_paise: 30000,
          actual_payer_id: USER_A,
          created_by: USER_A,
          occurred_at: "2026-12-06T10:00:00.000Z",
        },
        {
          transaction_type: "shared_expense",
          status: "approved",
          amount_paise: 40000,
          actual_payer_id: USER_B,
          created_by: USER_A,
          occurred_at: "2026-12-06T12:00:00.000Z",
        },
        {
          transaction_type: "settlement",
          status: "approved",
          amount_paise: 20000,
          actual_payer_id: USER_A,
          created_by: USER_A,
          occurred_at: "2026-12-07T12:00:00.000Z",
        },
        {
          transaction_type: "expense",
          status: "approved",
          amount_paise: 99900,
          actual_payer_id: USER_A,
          created_by: USER_A,
          occurred_at: "2026-11-15T10:00:00.000Z",
        },
      ],
      USER_A,
      "2026-12"
    );

    expect(monthly.monthIncomePaise).toBe(100000);
    // 30000 (personal expense) + 20000 (settlement paid) = 50000; 40000 unsettled shared_expense excluded; Nov excluded
    expect(monthly.monthExpensePaise).toBe(50000);
    expect(monthly.monthNetPaise).toBe(50000);
  });

  it("computes account-wise pay breakdown when user owes partner across multiple accounts", () => {
    const breakdown = computePayBreakdownByPartnerAccount({
      transactions: [
        {
          id: "tx-sbi",
          transaction_type: "shared_expense",
          status: "approved",
          actual_payer_id: USER_A,
          account_id: "acc-sbi",
          amount_paise: 40000,
          splits: [
            { user_id: USER_A, share_amount_paise: 20000 },
            { user_id: USER_B, share_amount_paise: 20000 },
          ],
        },
        {
          id: "tx-hdfc",
          transaction_type: "shared_expense",
          status: "approved",
          actual_payer_id: USER_A,
          account_id: "acc-hdfc",
          amount_paise: 20000,
          splits: [
            { user_id: USER_A, share_amount_paise: 10000 },
            { user_id: USER_B, share_amount_paise: 10000 },
          ],
        },
      ],
      currentUserId: USER_B,
      partnerId: USER_A,
      partnerAccounts: [
        { id: "acc-sbi", label: "SBI" },
        { id: "acc-hdfc", label: "HDFC" },
      ],
      netBalancePaise: -30000,
    });

    expect(breakdown).toEqual([
      { accountId: "acc-hdfc", label: "HDFC", amountPaise: 10000 },
      { accountId: "acc-sbi", label: "SBI", amountPaise: 20000 },
    ]);
  });

  it("handles newest-first transactions where a settlement to SBI occurs after expenses", () => {
    const breakdown = computePayBreakdownByPartnerAccount({
      transactions: [
        // Newest first (just like Supabase order("occurred_at", { ascending: false }))
        {
          id: "tx-settle-sbi",
          transaction_type: "settlement",
          status: "approved",
          actual_payer_id: USER_B,
          destination_account_id: "acc-sbi",
          occurred_at: "2026-12-12T10:00:00.000Z",
          amount_paise: 20000,
          splits: [],
        },
        {
          id: "tx-hdfc",
          transaction_type: "shared_expense",
          status: "approved",
          actual_payer_id: USER_A,
          account_id: "acc-hdfc",
          occurred_at: "2026-12-11T10:00:00.000Z",
          amount_paise: 20000,
          splits: [
            { user_id: USER_A, share_amount_paise: 10000 },
            { user_id: USER_B, share_amount_paise: 10000 },
          ],
        },
        {
          id: "tx-sbi",
          transaction_type: "shared_expense",
          status: "approved",
          actual_payer_id: USER_A,
          account_id: "acc-sbi",
          occurred_at: "2026-12-10T10:00:00.000Z",
          amount_paise: 40000,
          splits: [
            { user_id: USER_A, share_amount_paise: 20000 },
            { user_id: USER_B, share_amount_paise: 20000 },
          ],
        },
      ],
      currentUserId: USER_B,
      partnerId: USER_A,
      partnerAccounts: [
        { id: "acc-sbi", label: "SBI" },
        { id: "acc-hdfc", label: "HDFC" },
      ],
      netBalancePaise: -10000,
    });

    expect(breakdown).toEqual([
      { accountId: "acc-hdfc", label: "HDFC", amountPaise: 10000 },
    ]);
  });

  it("handles credit carry and offsetting expenses so breakdown always sums to exact net owed", () => {
    const txs = [
      {
        id: "1-you-paid",
        transaction_type: "shared_expense" as const,
        status: "approved" as const,
        actual_payer_id: USER_B,
        occurred_at: "2026-12-09T10:00:00.000Z",
        amount_paise: 10000, // Partner owes you 5000
        splits: [
          { user_id: USER_A, share_amount_paise: 5000 },
          { user_id: USER_B, share_amount_paise: 5000 },
        ],
      },
      {
        id: "2-sbi",
        transaction_type: "shared_expense" as const,
        status: "approved" as const,
        actual_payer_id: USER_A,
        account_id: "acc-sbi",
        occurred_at: "2026-12-10T10:00:00.000Z",
        amount_paise: 40000, // You owe 20000 - 5000 credit = 15000
        splits: [
          { user_id: USER_A, share_amount_paise: 20000 },
          { user_id: USER_B, share_amount_paise: 20000 },
        ],
      },
      {
        id: "3-hdfc",
        transaction_type: "shared_expense" as const,
        status: "approved" as const,
        actual_payer_id: USER_A,
        account_id: "acc-hdfc",
        occurred_at: "2026-12-11T10:00:00.000Z",
        amount_paise: 20000, // You owe 10000
        splits: [
          { user_id: USER_A, share_amount_paise: 10000 },
          { user_id: USER_B, share_amount_paise: 10000 },
        ],
      },
    ];
    const net = computeNetSharedBalancePaise(txs, USER_B, USER_A);
    expect(net).toBe(-25000);

    const breakdown = computePayBreakdownByPartnerAccount({
      transactions: txs,
      currentUserId: USER_B,
      partnerId: USER_A,
      partnerAccounts: [
        { id: "acc-sbi", label: "SBI" },
        { id: "acc-hdfc", label: "HDFC" },
      ],
      netBalancePaise: net,
    });

    expect(breakdown).toEqual([
      { accountId: "acc-hdfc", label: "HDFC", amountPaise: 10000 },
      { accountId: "acc-sbi", label: "SBI", amountPaise: 15000 },
    ]);
    expect(breakdown.reduce((s, x) => s + x.amountPaise, 0)).toBe(25000);
  });
});
