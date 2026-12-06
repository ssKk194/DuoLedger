import { describe, it, expect } from "vitest";
import {
  parseCsvStatement,
  detectDuplicateTransaction,
} from "@/lib/imports/parser";

describe("DuoLedger Statement Parser & Duplicate Detection", () => {
  it("parses Indian bank CSV statements with DD/MM/YYYY dates and debit/credit columns", () => {
    const csv = [
      "Date,Narration,Debit,Credit,Reference",
      "05/12/2026,UPI/PHONEPE/SWIGGY,450.00,,UTR123456",
      "06/12/2026,NEFT SALARY,,25000.00,NEFT9988",
    ].join("\n");

    const rows = parseCsvStatement(csv);
    expect(rows).toHaveLength(2);
    expect(rows[0].amountPaise).toBe(45000);
    expect(rows[0].transactionType).toBe("expense");
    expect(rows[0].paymentChannel).toBe("phonepe");
    expect(rows[0].referenceNumber).toBe("UTR123456");

    expect(rows[1].amountPaise).toBe(2500000);
    expect(rows[1].transactionType).toBe("income");
    expect(rows[1].paymentChannel).toBe("netbanking");
  });

  it("detects duplicate transactions by reference number and by date+amount similarity", () => {
    const existing = [
      {
        id: "tx-1",
        amount_paise: 45000,
        occurred_at: "2026-12-05T10:00:00.000Z",
        reference_number: "UTR123456",
        description: "Swiggy order",
        account_id: "acc-1",
      },
    ];

    const dupByRef = detectDuplicateTransaction(
      {
        occurredAt: "2026-12-05T12:00:00.000Z",
        transactionType: "expense",
        paymentChannel: "phonepe",
        amountPaise: 45000,
        merchantOrSource: "Swiggy",
        description: "UPI/PHONEPE/SWIGGY",
        referenceNumber: "UTR123456",
      },
      "acc-1",
      existing
    );
    expect(dupByRef?.duplicateOfId).toBe("tx-1");

    const nonDup = detectDuplicateTransaction(
      {
        occurredAt: "2026-12-01T12:00:00.000Z",
        transactionType: "expense",
        paymentChannel: "upi",
        amountPaise: 99900,
        merchantOrSource: "Metro",
        description: "Metro card",
        referenceNumber: "UTR000",
      },
      "acc-1",
      existing
    );
    expect(nonDup).toBeNull();
  });
});
