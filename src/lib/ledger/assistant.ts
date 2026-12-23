import { formatDateIST, formatPaiseToINR } from "@/lib/format";
import {
  computeDirectAccountBreakdown,
  computeNetSharedBalancePaise,
  type SharedLedgerTx,
} from "@/lib/ledger/math";

export interface AssistantLineItem {
  id: string;
  date: string;
  title: string;
  detail: string;
  amountPaise: number;
  sign: "+" | "-";
}

export interface AssistantAnswer {
  headline: string;
  summary: string;
  items: AssistantLineItem[];
}

export interface AssistantTx extends SharedLedgerTx {
  description: string;
  occurred_at: string;
  created_by: string;
  delete_requested_by?: string | null;
}

function extractTargetPaise(question: string): number | null {
  const match = question.match(/(\d+(?:\.\d{1,2})?)/);
  if (!match) return null;
  const num = Number.parseFloat(match[1]);
  if (!Number.isFinite(num) || num <= 0) return null;
  return Math.round(num * 100);
}

export function answerLedgerQuestion(params: {
  question: string;
  currentUserId: string;
  currentUserName: string;
  partnerId: string;
  partnerName: string;
  transactions: AssistantTx[];
  ownAccounts: Array<{ id: string; label: string }>;
  partnerAccounts: Array<{ id: string; label: string }>;
}): AssistantAnswer {
  const {
    question,
    currentUserId,
    currentUserName,
    partnerId,
    partnerName,
    transactions,
    ownAccounts,
    partnerAccounts,
  } = params;

  const q = question.trim().toLowerCase();
  const targetPaise = extractTargetPaise(q);

  const accLabel = (accId: string | null | undefined, ownerIsMe: boolean) => {
    if (!accId) return "Unlinked / Cash";
    const list = ownerIsMe ? ownAccounts : partnerAccounts;
    return list.find((a) => a.id === accId)?.label ?? "Account";
  };

  // 1. Pending items question
  if (q.includes("pending") || q.includes("approve") || q.includes("wait")) {
    const pending = transactions.filter(
      (t) => t.status === "pending_review" || Boolean(t.delete_requested_by)
    );
    return {
      headline: `${pending.length} pending item(s) in Shared Ledger`,
      summary:
        pending.length === 0
          ? "Everything is approved and up to date."
          : "Pending entries do not affect your confirmed balance until approved.",
      items: pending.map((t) => ({
        id: t.id,
        date: formatDateIST(t.occurred_at),
        title: t.description,
        detail: t.delete_requested_by
          ? "Delete approval pending"
          : t.created_by === currentUserId
            ? `Waiting for ${partnerName} to approve`
            : "Waiting for your approval",
        amountPaise: t.amount_paise,
        sign: "+",
      })),
    };
  }

  // 2. Account-specific question (e.g. "SBI", "HDFC")
  const allAccounts = [
    ...ownAccounts.map((a) => ({ ...a, ownerIsMe: true })),
    ...partnerAccounts.map((a) => ({ ...a, ownerIsMe: false })),
  ];
  const matchedAcc = allAccounts.find((a) => {
    const labelLower = a.label.toLowerCase();
    if (q.includes(labelLower)) return true;
    const tokens = labelLower
      .split(/\s+/)
      .filter((tok) => tok.length >= 3);
    return tokens.some((tok) => q.includes(tok));
  });
  if (matchedAcc) {
    const items: AssistantLineItem[] = [];
    let total = 0;

    for (const tx of transactions) {
      if (tx.status !== "approved") continue;
      if (
        tx.transaction_type === "shared_expense" &&
        tx.account_id === matchedAcc.id
      ) {
        const share =
          tx.actual_payer_id === currentUserId
            ? (tx.splits.find((s) => s.user_id === partnerId)
                ?.share_amount_paise ?? 0)
            : (tx.splits.find((s) => s.user_id === currentUserId)
                ?.share_amount_paise ?? 0);
        if (share > 0) {
          total += share;
          items.push({
            id: tx.id,
            date: formatDateIST(tx.occurred_at),
            title: tx.description,
            detail: `${tx.actual_payer_id === currentUserId ? currentUserName : partnerName} paid ${formatPaiseToINR(tx.amount_paise)} from ${matchedAcc.label} · Share: ${formatPaiseToINR(share)}`,
            amountPaise: share,
            sign: "+",
          });
        }
      } else if (
        (tx.transaction_type === "settlement" ||
          tx.transaction_type === "reimbursement") &&
        tx.destination_account_id === matchedAcc.id
      ) {
        total -= tx.amount_paise;
        items.push({
          id: tx.id,
          date: formatDateIST(tx.occurred_at),
          title: tx.description,
          detail: `Settlement credited to ${matchedAcc.label}`,
          amountPaise: tx.amount_paise,
          sign: "-",
        });
      }
    }

    return {
      headline: `${matchedAcc.label}: ${formatPaiseToINR(Math.max(0, total))} remaining`,
      summary: matchedAcc.ownerIsMe
        ? `${partnerName} owes you ${formatPaiseToINR(Math.max(0, total))} in your ${matchedAcc.label} account.`
        : `You owe ${partnerName} ${formatPaiseToINR(Math.max(0, total))} in ${partnerName}'s ${matchedAcc.label} account.`,
      items,
    };
  }

  // 3. Build directional lists: what YOU owe PARTNER, and what PARTNER owes YOU
  const youOweItems: AssistantLineItem[] = [];
  let youOweTotal = 0;

  const partnerOwesItems: AssistantLineItem[] = [];
  let partnerOwesTotal = 0;

  for (const tx of transactions) {
    if (tx.status !== "approved") continue;

    if (tx.transaction_type === "shared_expense") {
      if (tx.actual_payer_id === partnerId) {
        const myShare =
          tx.splits.find((s) => s.user_id === currentUserId)
            ?.share_amount_paise ?? 0;
        if (myShare > 0) {
          youOweTotal += myShare;
          youOweItems.push({
            id: tx.id,
            date: formatDateIST(tx.occurred_at),
            title: tx.description,
            detail: `${partnerName} paid ${formatPaiseToINR(tx.amount_paise)} (${accLabel(tx.account_id, false)}) · Your share: ${formatPaiseToINR(myShare)}`,
            amountPaise: myShare,
            sign: "+",
          });
        }
      } else if (tx.actual_payer_id === currentUserId) {
        const partnerShare =
          tx.splits.find((s) => s.user_id === partnerId)
            ?.share_amount_paise ?? 0;
        if (partnerShare > 0) {
          partnerOwesTotal += partnerShare;
          partnerOwesItems.push({
            id: tx.id,
            date: formatDateIST(tx.occurred_at),
            title: tx.description,
            detail: `You paid ${formatPaiseToINR(tx.amount_paise)} (${accLabel(tx.account_id, true)}) · ${partnerName}'s share: ${formatPaiseToINR(partnerShare)}`,
            amountPaise: partnerShare,
            sign: "+",
          });
        }
      }
    } else if (
      tx.transaction_type === "settlement" ||
      tx.transaction_type === "reimbursement"
    ) {
      if (tx.actual_payer_id === currentUserId) {
        youOweTotal -= tx.amount_paise;
        youOweItems.push({
          id: tx.id,
          date: formatDateIST(tx.occurred_at),
          title: tx.description,
          detail: `You settled ${formatPaiseToINR(tx.amount_paise)} to ${partnerName}`,
          amountPaise: tx.amount_paise,
          sign: "-",
        });
      } else if (tx.actual_payer_id === partnerId) {
        partnerOwesTotal -= tx.amount_paise;
        partnerOwesItems.push({
          id: tx.id,
          date: formatDateIST(tx.occurred_at),
          title: tx.description,
          detail: `${partnerName} settled ${formatPaiseToINR(tx.amount_paise)} to you`,
          amountPaise: tx.amount_paise,
          sign: "-",
        });
      }
    }
  }

  const netBalance = computeNetSharedBalancePaise(
    transactions,
    currentUserId,
    partnerId
  );

  // Check if user asked about a specific amount (e.g. "67" matching ~67.50, or "214.83")
  if (targetPaise !== null) {
    const closeMatch = (a: number, b: number) =>
      Math.abs(a - b) <= 100; // matches ₹67 -> ₹67.50 or exact ₹67.50

    if (closeMatch(youOweTotal, targetPaise)) {
      return {
        headline: `Why you owe ${partnerName} ${formatPaiseToINR(youOweTotal)}`,
        summary: `Here are the exact approved entries adding up to ${formatPaiseToINR(youOweTotal)}:`,
        items: youOweItems,
      };
    }

    if (closeMatch(partnerOwesTotal, targetPaise)) {
      return {
        headline: `Why ${partnerName} owes you ${formatPaiseToINR(partnerOwesTotal)}`,
        summary: `Here are the exact approved entries adding up to ${formatPaiseToINR(partnerOwesTotal)}:`,
        items: partnerOwesItems,
      };
    }

    // Check single transaction or split matching that amount
    const matchingTxItems = [...youOweItems, ...partnerOwesItems].filter(
      (i) => closeMatch(i.amountPaise, targetPaise)
    );
    if (matchingTxItems.length > 0) {
      return {
        headline: `Found ${matchingTxItems.length} entry matching ~${formatPaiseToINR(targetPaise)}`,
        summary: `Exact breakdown for the matching amount:`,
        items: matchingTxItems,
      };
    }
  }

  // Asking why YOU owe / have to pay
  if (
    q.includes("i owe") ||
    q.includes("i have to pay") ||
    q.includes("pay") ||
    q.includes("my debt")
  ) {
    if (youOweItems.length === 0) {
      return {
        headline: `You owe ${partnerName} ₹0.00`,
        summary: `No approved shared expenses paid by ${partnerName} are owed by you.`,
        items: [],
      };
    }
    return {
      headline: `How you owe ${partnerName} ${formatPaiseToINR(Math.max(0, youOweTotal))}`,
      summary: `${youOweItems.length} approved entry(s) make up what you owe ${partnerName}:`,
      items: youOweItems,
    };
  }

  // Default: explain the full Net Balance cleanly
  const byMyAcc = computeDirectAccountBreakdown({
    transactions,
    creditorId: currentUserId,
    debtorId: partnerId,
    creditorAccounts: ownAccounts,
  }).accounts;

  const combinedItems: AssistantLineItem[] = [
    ...partnerOwesItems,
    ...youOweItems.map((i) => ({
      ...i,
      sign: (i.sign === "+" ? "-" : "+") as "+" | "-",
    })),
  ];

  const accSummary =
    byMyAcc.length > 0
      ? ` By your accounts: ${byMyAcc.map((a) => `${a.label} ${formatPaiseToINR(a.amountPaise)}`).join(", ")}.`
      : "";

  return {
    headline:
      netBalance === 0
        ? "All settled (₹0.00)"
        : netBalance > 0
          ? `${partnerName} owes you ${formatPaiseToINR(netBalance)} net`
          : `You owe ${partnerName} ${formatPaiseToINR(Math.abs(netBalance))} net`,
    summary: `${partnerName} owes you ${formatPaiseToINR(Math.max(0, partnerOwesTotal))}, and you owe ${partnerName} ${formatPaiseToINR(Math.max(0, youOweTotal))}.${accSummary}`,
    items: combinedItems,
  };
}
