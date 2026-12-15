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
  amount_paise: number;
  splits: Array<{ user_id: string; share_amount_paise: number }>;
}

export interface PartnerAccountOwedBreakdown {
  accountId: string | null;
  label: string;
  amountPaise: number;
}

/**
 * When currentUser owes partner (netBalancePaise < 0), breaks down how much
 * is owed back to each of the partner's accounts based on the original payer's
 * account_id, minus any settlements already directed to that account.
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
  const totalOwedPaise = Math.abs(netBalancePaise);
  if (totalOwedPaise <= 0) return [];

  const buckets = new Map<string, number>();
  const settledByAcc = new Map<string, number>();
  let unlinkedSettled = 0;

  // Pass 1: Aggregate gross owed per partner account AND settlements per destination account
  // (Order-independent so newest-first DB queries work accurately!)
  for (const tx of transactions) {
    if (tx.status !== "approved") continue;

    if (
      tx.transaction_type === "shared_expense" &&
      tx.actual_payer_id === partnerId
    ) {
      const myShare =
        tx.splits.find((s) => s.user_id === currentUserId)
          ?.share_amount_paise ?? 0;
      if (myShare > 0) {
        const key = tx.account_id ?? "__unlinked__";
        buckets.set(key, (buckets.get(key) ?? 0) + myShare);
      }
    } else if (
      (tx.transaction_type === "settlement" ||
        tx.transaction_type === "reimbursement") &&
      tx.actual_payer_id === currentUserId
    ) {
      if (tx.destination_account_id) {
        settledByAcc.set(
          tx.destination_account_id,
          (settledByAcc.get(tx.destination_account_id) ?? 0) + tx.amount_paise
        );
      } else {
        unlinkedSettled += tx.amount_paise;
      }
    }
  }

  // Pass 2: Subtract settlements directed to each specific account
  for (const [accId, settled] of settledByAcc.entries()) {
    if (buckets.has(accId)) {
      buckets.set(accId, Math.max(0, (buckets.get(accId) ?? 0) - settled));
    } else {
      unlinkedSettled += settled;
    }
  }

  // Pass 3: Apply any unlinked settlements against __unlinked__ first, then remaining buckets
  if (unlinkedSettled > 0) {
    if (buckets.has("__unlinked__")) {
      const u = buckets.get("__unlinked__") ?? 0;
      const used = Math.min(u, unlinkedSettled);
      buckets.set("__unlinked__", u - used);
      unlinkedSettled -= used;
    }
    for (const [key, val] of buckets.entries()) {
      if (unlinkedSettled <= 0) break;
      if (val <= 0) continue;
      const used = Math.min(val, unlinkedSettled);
      buckets.set(key, val - used);
      unlinkedSettled -= used;
    }
  }

  const labelMap = new Map(partnerAccounts.map((a) => [a.id, a.label]));
  const rawPositive: PartnerAccountOwedBreakdown[] = [];
  let sumPositive = 0;

  for (const [key, amount] of buckets.entries()) {
    if (amount <= 0) continue;
    sumPositive += amount;
    rawPositive.push({
      accountId: key === "__unlinked__" ? null : key,
      label:
        key === "__unlinked__"
          ? "Other / Unlinked Account"
          : (labelMap.get(key) ?? "Partner Account"),
      amountPaise: amount,
    });
  }

  if (rawPositive.length === 0) {
    return [];
  }

  // Pass 4: Reconcile any remaining difference (e.g. offsetting expenses you paid for partner)
  // by reducing from __unlinked__ / oldest buckets first rather than distorting all amounts.
  if (sumPositive > totalOwedPaise) {
    let excess = sumPositive - totalOwedPaise;
    const adjusted = rawPositive.map((item) => ({ ...item }));
    // Prefer reducing unlinked first
    for (const item of adjusted) {
      if (excess <= 0) break;
      if (item.accountId === null && item.amountPaise > 0) {
        const cut = Math.min(item.amountPaise, excess);
        item.amountPaise -= cut;
        excess -= cut;
      }
    }
    // Then reduce remaining excess from buckets
    for (const item of adjusted) {
      if (excess <= 0) break;
      if (item.amountPaise > 0) {
        const cut = Math.min(item.amountPaise, excess);
        item.amountPaise -= cut;
        excess -= cut;
      }
    }
    return adjusted.filter((item) => item.amountPaise > 0);
  }

  return rawPositive;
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
