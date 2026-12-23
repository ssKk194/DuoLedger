import { describe, expect, it } from "vitest";
import { answerLedgerQuestion } from "@/lib/ledger/assistant";

const ME = "00000000-0000-0000-0000-000000000001";
const PARTNER = "00000000-0000-0000-0000-000000000002";

describe("answerLedgerQuestion", () => {
  const txs = [
    {
      id: "tx-1",
      transaction_type: "shared_expense" as const,
      status: "approved" as const,
      actual_payer_id: PARTNER,
      created_by: PARTNER,
      account_id: "p-sbi",
      occurred_at: "2026-12-20T10:00:00.000Z",
      description: "Evening Snacks",
      amount_paise: 13500,
      splits: [
        { user_id: ME, share_amount_paise: 6750 },
        { user_id: PARTNER, share_amount_paise: 6750 },
      ],
    },
    {
      id: "tx-2",
      transaction_type: "shared_expense" as const,
      status: "approved" as const,
      actual_payer_id: ME,
      created_by: ME,
      account_id: "my-hdfc",
      occurred_at: "2026-12-21T10:00:00.000Z",
      description: "Groceries",
      amount_paise: 22466,
      splits: [
        { user_id: ME, share_amount_paise: 11233 },
        { user_id: PARTNER, share_amount_paise: 11233 },
      ],
    },
  ];

  it("explains how user owes 67 without searching the list", () => {
    const res = answerLedgerQuestion({
      question: "how i have to pay 67",
      currentUserId: ME,
      currentUserName: "Sourik",
      partnerId: PARTNER,
      partnerName: "Kumaresh",
      transactions: txs,
      ownAccounts: [{ id: "my-hdfc", label: "HDFC savings" }],
      partnerAccounts: [{ id: "p-sbi", label: "Kumaresh SBI" }],
    });

    expect(res.headline).toContain("₹67.50");
    expect(res.items).toHaveLength(1);
    expect(res.items[0].title).toBe("Evening Snacks");
    expect(res.items[0].amountPaise).toBe(6750);
  });

  it("explains account-specific breakdown when asked about HDFC", () => {
    const res = answerLedgerQuestion({
      question: "how much in HDFC",
      currentUserId: ME,
      currentUserName: "Sourik",
      partnerId: PARTNER,
      partnerName: "Kumaresh",
      transactions: txs,
      ownAccounts: [{ id: "my-hdfc", label: "HDFC savings" }],
      partnerAccounts: [{ id: "p-sbi", label: "Kumaresh SBI" }],
    });

    expect(res.headline).toContain("HDFC savings");
    expect(res.headline).toContain("₹112.33");
    expect(res.items[0].title).toBe("Groceries");
  });
});
