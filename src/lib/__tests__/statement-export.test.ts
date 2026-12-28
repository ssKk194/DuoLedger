import { describe, expect, it } from "vitest";
import {
  buildAccountStatements,
  buildMySpendReport,
  categorizeSpendItem,
} from "@/lib/ledger/statement-export";
import type { Database } from "@/types/database";

type AccountRow = Database["public"]["Tables"]["accounts"]["Row"];
type TransactionRow = Database["public"]["Tables"]["transactions"]["Row"];

const USER_1 = "00000000-0000-0000-0000-000000000001";

function makeAccount(id: string, label: string, openingPaise: number): AccountRow {
  return {
    id,
    workspace_id: "ws-1",
    owner_id: USER_1,
    account_kind: "bank",
    account_name: label,
    bank_name: label,
    nickname: label,
    account_type: "savings",
    masked_number: "1234",
    currency: "INR",
    opening_balance_paise: openingPaise,
    current_balance_paise: openingPaise,
    verified_balance_paise: null,
    verified_at: null,
    status: "active",
    visibility: "private",
    created_at: "2026-12-01T00:00:00.000Z",
    updated_at: "2026-12-01T00:00:00.000Z",
  };
}

function makeTx(partial: Partial<TransactionRow> & { id: string }): TransactionRow {
  return {
    workspace_id: "ws-1",
    created_by: USER_1,
    actual_payer_id: USER_1,
    account_id: null,
    destination_account_id: null,
    payment_channel: "upi",
    transaction_type: "expense",
    amount_paise: 0,
    currency: "INR",
    occurred_at: "2026-12-10T10:00:00.000Z",
    category: "General",
    merchant_or_source: "",
    description: "Test",
    note: "",
    reference_number: "",
    visibility: "private",
    status: "approved",
    related_transaction_id: null,
    attachment_path: null,
    delete_requested_by: null,
    delete_requested_at: null,
    delete_reason: "",
    unlocked_until: null,
    unlock_requested_by: null,
    unlock_reason: "",
    unlock_requested_at: null,
    created_at: "2026-12-10T10:00:00.000Z",
    updated_at: "2026-12-10T10:00:00.000Z",
    ...partial,
  };
}

describe("buildAccountStatements", () => {
  it("separates statements by account and tracks running balance after each payment in IST", () => {
    const sbi = makeAccount("acc-sbi", "SBI Savings", 100000); // ₹1000
    const hdfc = makeAccount("acc-hdfc", "HDFC savings", 50000); // ₹500

    const txs = [
      makeTx({
        id: "tx-2",
        account_id: "acc-sbi",
        transaction_type: "expense",
        amount_paise: 25000, // -₹250 -> ₹750
        occurred_at: "2026-12-12T10:00:00.000Z",
        description: "Lunch",
      }),
      makeTx({
        id: "tx-1",
        account_id: "acc-sbi",
        transaction_type: "income",
        amount_paise: 50000, // +₹500 -> ₹1500
        occurred_at: "2026-12-10T10:00:00.000Z",
        description: "Allowance",
      }),
      makeTx({
        id: "tx-3",
        account_id: "acc-hdfc",
        transaction_type: "expense",
        amount_paise: 10000, // -₹100 -> ₹400
        occurred_at: "2026-12-11T10:00:00.000Z",
        description: "Metro",
      }),
    ];

    const statements = buildAccountStatements({
      accounts: [sbi, hdfc],
      transactions: txs,
    });

    expect(statements).toHaveLength(2);
    expect(statements[0].accountLabel).toBe("SBI Savings");
    expect(statements[0].lines[0].description).toBe("Allowance");
    expect(statements[0].lines[0].balanceAfterPaise).toBe(150000);
    expect(statements[0].lines[1].description).toBe("Lunch");
    expect(statements[0].lines[1].balanceAfterPaise).toBe(125000);
    expect(statements[0].closingBalancePaise).toBe(125000);

    expect(statements[1].accountLabel).toBe("HDFC savings");
    expect(statements[1].lines[0].balanceAfterPaise).toBe(40000);
  });
});

describe("categorizeSpendItem & buildMySpendReport", () => {
  it("auto-categorizes ChatGPT to Subscription and common merchants cleanly", () => {
    expect(
      categorizeSpendItem({
        description: "ChatGPT Plus",
        merchant_or_source: "OpenAI",
        category: "General",
      })
    ).toBe("Subscription");

    expect(
      categorizeSpendItem({
        description: "Dinner order",
        merchant_or_source: "Swiggy",
        category: "General",
      })
    ).toBe("Food & Dining");
  });

  it("includes only personal expenses and my split of shared expenses", () => {
    const txs = [
      makeTx({
        id: "tx-p1",
        transaction_type: "expense",
        amount_paise: 195000, // ₹1950 personal
        description: "ChatGPT Plus",
        category: "General",
      }),
      makeTx({
        id: "tx-s1",
        transaction_type: "shared_expense",
        amount_paise: 50000, // ₹500 total shared, my part ₹250
        description: "Swiggy Dinner",
        category: "Food",
      }),
      makeTx({
        id: "tx-settle",
        transaction_type: "settlement",
        amount_paise: 25000, // excluded from spend
        description: "Settlement",
      }),
      makeTx({
        id: "tx-other",
        created_by: "00000000-0000-0000-0000-000000000002",
        transaction_type: "expense",
        amount_paise: 99900, // partner's personal expense -> excluded
        description: "Partner expense",
      }),
    ];

    const report = buildMySpendReport({
      transactions: txs,
      mySplits: [
        {
          transaction_id: "tx-s1",
          user_id: USER_1,
          share_amount_paise: 25000,
        },
      ],
      currentUserId: USER_1,
    });

    expect(report.personalSpendPaise).toBe(195000);
    expect(report.mySharedSharePaise).toBe(25000);
    expect(report.totalMySpendPaise).toBe(220000);
    expect(report.transactionCount).toBe(2);
    expect(report.categories[0].category).toBe("Subscription");
    expect(report.categories[0].totalPaise).toBe(195000);
    expect(report.categories[1].category).toBe("Food & Dining");
    expect(report.categories[1].sharedSharePaise).toBe(25000);
  });
});
