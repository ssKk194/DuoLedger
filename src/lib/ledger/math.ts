import type { SplitMode, TransactionStatus, TransactionType } from "@/types/database";

/**
 * Converts a rupee string or number (e.g. "1,234.56") into exact integer paise
 * without floating-point rounding drift.
 */
export function rupeesToPaise(input: string | number): number {
  const cleaned = String(input).replace(/[,₹\s]/g, "").trim();
  if (!/^-?\d+(\.\d{1,2})?$/.test(cleaned)) {
    throw new Error(`Invalid INR amount: "${input}"`);
  }

  const negative = cleaned.startsWith("-");
  const unsigned = negative ? cleaned.slice(1) : cleaned;
  const [wholePart, fracPart = ""] = unsigned.split(".");
  const paiseStr = fracPart.padEnd(2, "0");

  const whole = Number.parseInt(wholePart, 10);
  const frac = Number.parseInt(paiseStr, 10);
  const total = whole * 100 + frac;

  if (!Number.isSafeInteger(total)) {
    throw new Error("Amount exceeds safe integer paise range");
  }

  return negative ? -total : total;
}

export interface SplitAllocation {
  userId: string;
  shareAmountPaise: number;
  sharePercentage: number | null;
  splitMode: SplitMode;
}

/**
 * Deterministically computes two-person split allocations in integer paise.
 * Guarantees that payerShare + partnerShare === totalAmountPaise.
 */
export function computeTwoPersonSplits(params: {
  totalAmountPaise: number;
  payerId: string;
  partnerId: string;
  mode: SplitMode;
  payerExactPaise?: number;
  payerPercentage?: number;
}): [SplitAllocation, SplitAllocation] {
  const { totalAmountPaise, payerId, partnerId, mode } = params;

  if (!Number.isInteger(totalAmountPaise) || totalAmountPaise <= 0) {
    throw new Error("Total amount must be a positive integer in paise");
  }
  if (payerId === partnerId) {
    throw new Error("Payer and partner must be distinct users");
  }

  let payerShare = 0;
  let partnerShare = 0;
  let payerPct: number | null = null;
  let partnerPct: number | null = null;

  switch (mode) {
    case "equal": {
      partnerShare = Math.floor(totalAmountPaise / 2);
      payerShare = totalAmountPaise - partnerShare;
      payerPct = 50;
      partnerPct = 50;
      break;
    }
    case "full_other": {
      payerShare = 0;
      partnerShare = totalAmountPaise;
      payerPct = 0;
      partnerPct = 100;
      break;
    }
    case "full_self": {
      payerShare = totalAmountPaise;
      partnerShare = 0;
      payerPct = 100;
      partnerPct = 0;
      break;
    }
    case "exact": {
      const exact = params.payerExactPaise;
      if (
        exact === undefined ||
        !Number.isInteger(exact) ||
        exact < 0 ||
        exact > totalAmountPaise
      ) {
        throw new Error("Exact payer share must be between 0 and total amount");
      }
      payerShare = exact;
      partnerShare = totalAmountPaise - exact;
      break;
    }
    case "percentage": {
      const pct = params.payerPercentage;
      if (pct === undefined || pct < 0 || pct > 100) {
        throw new Error("Percentage must be between 0 and 100");
      }
      // Convert percentage to basis points (0..10000) for deterministic rounding
      const bps = Math.round(pct * 100);
      payerShare = Math.round((totalAmountPaise * bps) / 10000);
      partnerShare = totalAmountPaise - payerShare;
      payerPct = pct;
      partnerPct = Number((100 - pct).toFixed(2));
      break;
    }
  }

  return [
    {
      userId: payerId,
      shareAmountPaise: payerShare,
      sharePercentage: payerPct,
      splitMode: mode,
    },
    {
      userId: partnerId,
      shareAmountPaise: partnerShare,
      sharePercentage: partnerPct,
      splitMode: mode,
    },
  ];
}

export interface SharedLedgerTx {
  id: string;
  transaction_type: TransactionType;
  status: TransactionStatus;
  actual_payer_id: string;
  account_id?: string | null;
  destination_account_id?: string | null;
  occurred_at?: string;
  amount_paise: number;
  splits: Array<{ user_id: string; share_amount_paise: number }>;
}

export interface PartnerAccountOwedBreakdown {
  accountId: string | null;
  label: string;
  amountPaise: number;
}

/**
 * Clean chronological FIFO ledger for account-wise pay breakdown.
 * Guarantees invariant: sum(breakdown.amountPaise) === Math.abs(netBalancePaise) when netBalancePaise < 0.
 */
export function computePayBreakdownByPartnerAccount(params: {
  transactions: SharedLedgerTx[];
  currentUserId: string;
  partnerId: string;
  partnerAccounts: Array<{ id: string; label: string }>;
  netBalancePaise: number;
}): PartnerAccountOwedBreakdown[] {
  const {
    transactions,
    currentUserId,
    partnerId,
    partnerAccounts,
    netBalancePaise,
  } = params;

  if (netBalancePaise >= 0) return [];

  // Process strictly in chronological order (oldest -> newest)
  const chronological = [...transactions]
    .filter((tx) => tx.status === "approved")
    .sort((a, b) => {
      const ta = a.occurred_at ? Date.parse(a.occurred_at) : 0;
      const tb = b.occurred_at ? Date.parse(b.occurred_at) : 0;
      if (ta !== tb) return ta - tb;
      return a.id.localeCompare(b.id);
    });

  // FIFO queue of active debts owed by currentUser to partner, tagged by partner account
  const debtQueue: Array<{ key: string; amount: number }> = [];
  let creditCarry = 0; // Excess credit currentUser has over partner

  function addDebt(key: string, amount: number) {
    let rem = amount;
    if (creditCarry > 0) {
      const absorbed = Math.min(creditCarry, rem);
      creditCarry -= absorbed;
      rem -= absorbed;
    }
    if (rem > 0) {
      debtQueue.push({ key, amount: rem });
    }
  }

  function reduceDebt(amount: number, preferredKey?: string | null) {
    let rem = amount;

    // 1. Reduce from preferred destination account first (if specified)
    if (preferredKey) {
      for (const entry of debtQueue) {
        if (rem <= 0) break;
        if (entry.key === preferredKey && entry.amount > 0) {
          const cut = Math.min(entry.amount, rem);
          entry.amount -= cut;
          rem -= cut;
        }
      }
    }

    // 2. Reduce any remaining amount FIFO from oldest open debts
    for (const entry of debtQueue) {
      if (rem <= 0) break;
      if (entry.amount > 0) {
        const cut = Math.min(entry.amount, rem);
        entry.amount -= cut;
        rem -= cut;
      }
    }

    // 3. Any remaining amount becomes creditCarry
    if (rem > 0) {
      creditCarry += rem;
    }
  }

  for (const tx of chronological) {
    if (tx.transaction_type === "shared_expense") {
      if (tx.actual_payer_id === partnerId) {
        const myShare =
          tx.splits.find((s) => s.user_id === currentUserId)
            ?.share_amount_paise ?? 0;
        if (myShare > 0) {
          addDebt(tx.account_id ?? "__unlinked__", myShare);
        }
      } else if (tx.actual_payer_id === currentUserId) {
        const partnerShare =
          tx.splits.find((s) => s.user_id === partnerId)
            ?.share_amount_paise ?? 0;
        if (partnerShare > 0) {
          reduceDebt(partnerShare, null);
        }
      }
    } else if (
      tx.transaction_type === "settlement" ||
      tx.transaction_type === "reimbursement"
    ) {
      if (tx.actual_payer_id === currentUserId) {
        reduceDebt(tx.amount_paise, tx.destination_account_id ?? null);
      } else if (tx.actual_payer_id === partnerId) {
        addDebt(tx.account_id ?? "__unlinked__", tx.amount_paise);
      }
    }
  }

  // Aggregate remaining open debts by partner account
  const totalsByAccount = new Map<string, number>();
  for (const entry of debtQueue) {
    if (entry.amount <= 0) continue;
    totalsByAccount.set(
      entry.key,
      (totalsByAccount.get(entry.key) ?? 0) + entry.amount
    );
  }

  const labelMap = new Map(partnerAccounts.map((a) => [a.id, a.label]));
  const result: PartnerAccountOwedBreakdown[] = [];

  for (const [key, amount] of totalsByAccount.entries()) {
    if (amount <= 0) continue;
    result.push({
      accountId: key === "__unlinked__" ? null : key,
      label:
        key === "__unlinked__"
          ? "Other / Unlinked Account"
          : (labelMap.get(key) ?? "Partner Account"),
      amountPaise: amount,
    });
  }

  result.sort((a, b) => {
    if (a.accountId === null && b.accountId !== null) return 1;
    if (a.accountId !== null && b.accountId === null) return -1;
    return a.label.localeCompare(b.label);
  });

  return result;
}

/**
 * Computes net balance between userA and userB from APPROVED shared transactions only.
 * Returns integer paise:
 *  > 0 => userB owes userA
 *  < 0 => userA owes userB
 *  = 0 => settled
 */
export function computeNetSharedBalancePaise(
  transactions: SharedLedgerTx[],
  userAId: string,
  userBId: string
): number {
  let netAOwedByB = 0;

  for (const tx of transactions) {
    if (tx.status !== "approved") continue;

    if (tx.transaction_type === "shared_expense") {
      const splitA =
        tx.splits.find((s) => s.user_id === userAId)?.share_amount_paise ?? 0;
      const splitB =
        tx.splits.find((s) => s.user_id === userBId)?.share_amount_paise ?? 0;

      if (tx.actual_payer_id === userAId) {
        netAOwedByB += splitB;
      } else if (tx.actual_payer_id === userBId) {
        netAOwedByB -= splitA;
      }
    } else if (
      tx.transaction_type === "settlement" ||
      tx.transaction_type === "reimbursement"
    ) {
      // If userB pays userA a settlement, userB's debt to userA decreases.
      if (tx.actual_payer_id === userBId) {
        netAOwedByB -= tx.amount_paise;
      } else if (tx.actual_payer_id === userAId) {
        netAOwedByB += tx.amount_paise;
      }
    }
  }

  return netAOwedByB;
}

/**
 * Summarizes income and expense totals without counting internal transfers,
 * loans, loan repayments, or refunds as income/expense.
 */
export function computeIncomeExpenseSummary(
  transactions: Array<{
    transaction_type: TransactionType;
    status: TransactionStatus;
    amount_paise: number;
  }>
): {
  totalIncomePaise: number;
  totalExpensePaise: number;
  netSavingsPaise: number;
} {
  let totalIncomePaise = 0;
  let totalExpensePaise = 0;

  for (const tx of transactions) {
    if (tx.status !== "approved") continue;

    if (tx.transaction_type === "income") {
      totalIncomePaise += tx.amount_paise;
    } else if (
      tx.transaction_type === "expense" ||
      tx.transaction_type === "shared_expense"
    ) {
      totalExpensePaise += tx.amount_paise;
    } else if (tx.transaction_type === "refund") {
      totalExpensePaise = Math.max(0, totalExpensePaise - tx.amount_paise);
    }
  }

  return {
    totalIncomePaise,
    totalExpensePaise,
    netSavingsPaise: totalIncomePaise - totalExpensePaise,
  };
}

/**
 * Computes THIS MONTH (Asia/Kolkata) income vs expense summary for a user.
 * Unsettled shared expenses ("owe" amounts) are NOT counted as expense;
 * settlements paid by the user ARE counted as expense once settled.
 */
export function computeMonthlyIncomeExpenseSummary(
  transactions: Array<{
    transaction_type: TransactionType;
    status: TransactionStatus;
    amount_paise: number;
    actual_payer_id: string;
    created_by: string;
    occurred_at: string;
  }>,
  userId: string,
  monthKeyIST?: string
): {
  monthIncomePaise: number;
  monthExpensePaise: number;
  monthNetPaise: number;
} {
  const targetMonth =
    monthKeyIST ??
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
    }).format(new Date()); // YYYY-MM

  let monthIncomePaise = 0;
  let monthExpensePaise = 0;

  for (const tx of transactions) {
    if (tx.status !== "approved") continue;

    const txMonth = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
    }).format(new Date(tx.occurred_at));

    if (txMonth !== targetMonth) continue;

    if (tx.transaction_type === "income" && tx.created_by === userId) {
      monthIncomePaise += tx.amount_paise;
    } else if (tx.transaction_type === "expense" && tx.created_by === userId) {
      monthExpensePaise += tx.amount_paise;
    } else if (tx.transaction_type === "settlement" && tx.actual_payer_id === userId) {
      monthExpensePaise += tx.amount_paise;
    } else if (tx.transaction_type === "refund" && tx.created_by === userId) {
      monthExpensePaise = Math.max(0, monthExpensePaise - tx.amount_paise);
    }
  }

  return {
    monthIncomePaise,
    monthExpensePaise,
    monthNetPaise: monthIncomePaise - monthExpensePaise,
  };
}
