"use server";

import { createClient } from "@/lib/supabase/server";
import { getAuthenticatedContext } from "@/lib/workspace/get-context";
import { formatDateIST, formatPaiseToINR } from "@/lib/format";
import {
  computeMonthlyIncomeExpenseSummary,
  computeNetSharedBalancePaise,
} from "@/lib/ledger/math";
import { getDueDateAlert } from "@/lib/due-date-alerts";

export interface FriendReply {
  message: string;
}

function extractAmountPaise(question: string): number | null {
  const match = question.match(/(\d+(?:\.\d{1,2})?)/);
  if (!match) return null;
  const num = Number.parseFloat(match[1]);
  if (!Number.isFinite(num) || num <= 0) return null;
  return Math.round(num * 100);
}

function joinNatural(parts: string[]): string {
  if (parts.length === 0) return "";
  if (parts.length === 1) return parts[0];
  if (parts.length === 2) return `${parts[0]} and ${parts[1]}`;
  return `${parts.slice(0, -1).join(", ")}, and ${parts[parts.length - 1]}`;
}

export async function askFriendAssistantAction(
  rawQuestion: string
): Promise<FriendReply> {
  const q = rawQuestion.trim();
  const ql = q.toLowerCase();

  const ctx = await getAuthenticatedContext({ requireWorkspace: true });
  const supabase = await createClient();
  const myName =
    ctx.profile.display_name || ctx.user.email.split("@")[0] || "friend";
  const partnerName = ctx.partner?.display_name || "your partner";

  const [
    { data: accounts },
    { data: partnerAccounts },
    { data: txs },
    { data: splits },
    { data: loans },
  ] = await Promise.all([
    supabase
      .from("accounts")
      .select("id, account_name, nickname, current_balance_paise, status")
      .eq("owner_id", ctx.user.id)
      .eq("status", "active"),
    ctx.partner
      ? supabase.rpc("get_partner_settlement_accounts", {
          p_workspace_id: ctx.workspace!.id,
        })
      : Promise.resolve({ data: [] }),
    supabase
      .from("transactions")
      .select("*")
      .order("occurred_at", { ascending: false })
      .limit(300),
    supabase.from("transaction_splits").select("*"),
    supabase.from("loans").select("*").order("loan_date", { ascending: false }),
  ]);

  const ownAccounts = (accounts ?? []).map((a) => ({
    id: a.id,
    label: a.nickname || a.account_name,
    balancePaise: a.current_balance_paise,
  }));

  const splitsByTx = new Map<string, NonNullable<typeof splits>>();
  for (const s of splits ?? []) {
    const arr = splitsByTx.get(s.transaction_id) ?? [];
    arr.push(s);
    splitsByTx.set(s.transaction_id, arr);
  }

  const targetPaise = extractAmountPaise(ql);

  // 1. If the user asks about a specific amount (e.g. "67", "which this payment for 67", "why 214.83")
  if (targetPaise !== null) {
    const closeMatch = (a: number, b: number) => Math.abs(a - b) <= 100;

    // A) Check if any single transaction (or split share) matches that amount
    for (const tx of txs ?? []) {
      const txSplits = splitsByTx.get(tx.id) ?? [];
      const myShare =
        txSplits.find((s) => s.user_id === ctx.user.id)?.share_amount_paise ??
        0;
      const partnerShare = ctx.partner
        ? (txSplits.find((s) => s.user_id === ctx.partner!.id)
            ?.share_amount_paise ?? 0)
        : 0;

      if (
        tx.transaction_type === "shared_expense" &&
        ctx.partner &&
        tx.actual_payer_id === ctx.partner.id &&
        (closeMatch(myShare, targetPaise) || closeMatch(tx.amount_paise, targetPaise))
      ) {
        return {
          message: `That ${formatPaiseToINR(myShare)} is for "${tx.description}" on ${formatDateIST(tx.occurred_at)}. ${partnerName} paid the full ${formatPaiseToINR(tx.amount_paise)}, and your share of it is ${formatPaiseToINR(myShare)}.`,
        };
      }

      if (
        tx.transaction_type === "shared_expense" &&
        ctx.partner &&
        tx.actual_payer_id === ctx.user.id &&
        (closeMatch(partnerShare, targetPaise) || closeMatch(tx.amount_paise, targetPaise))
      ) {
        const accName =
          ownAccounts.find((a) => a.id === tx.account_id)?.label ??
          "your account";
        return {
          message: `That ${formatPaiseToINR(partnerShare)} is for "${tx.description}" on ${formatDateIST(tx.occurred_at)}. You paid ${formatPaiseToINR(tx.amount_paise)} from ${accName}, so ${partnerName}'s share is ${formatPaiseToINR(partnerShare)}.`,
        };
      }

      if (closeMatch(tx.amount_paise, targetPaise)) {
        return {
          message: `That ${formatPaiseToINR(tx.amount_paise)} was for "${tx.description}" on ${formatDateIST(tx.occurred_at)} (${tx.category}).`,
        };
      }
    }

    // B) Check if it matches total owed, total receivable, or net balance with partner
    if (ctx.partner) {
      const sharedTxs = (txs ?? [])
        .filter(
          (t) =>
            t.status === "approved" &&
            ["shared_expense", "settlement", "reimbursement"].includes(
              t.transaction_type
            )
        )
        .map((t) => ({ ...t, splits: splitsByTx.get(t.id) ?? [] }));

      const youOweReasons: string[] = [];
      let youOweTotal = 0;
      const partnerOwesReasons: string[] = [];
      let partnerOwesTotal = 0;

      for (const tx of sharedTxs) {
        if (tx.transaction_type === "shared_expense") {
          if (tx.actual_payer_id === ctx.partner.id) {
            const share =
              tx.splits.find((s) => s.user_id === ctx.user.id)
                ?.share_amount_paise ?? 0;
            if (share > 0) {
              youOweTotal += share;
              youOweReasons.push(
                `"${tx.description}" (${formatPaiseToINR(share)} on ${formatDateIST(tx.occurred_at)})`
              );
            }
          } else if (tx.actual_payer_id === ctx.user.id) {
            const share =
              tx.splits.find((s) => s.user_id === ctx.partner!.id)
                ?.share_amount_paise ?? 0;
            if (share > 0) {
              partnerOwesTotal += share;
              partnerOwesReasons.push(
                `"${tx.description}" (${formatPaiseToINR(share)})`
              );
            }
          }
        }
      }

      const net = computeNetSharedBalancePaise(
        sharedTxs,
        ctx.user.id,
        ctx.partner.id
      );

      if (closeMatch(youOweTotal, targetPaise) && youOweReasons.length > 0) {
        return {
          message: `You owe ${partnerName} ${formatPaiseToINR(youOweTotal)} in total because of ${joinNatural(youOweReasons.slice(0, 4))}.`,
        };
      }

      if (closeMatch(Math.abs(net), targetPaise)) {
        if (net > 0) {
          return {
            message: `${partnerName} owes you ${formatPaiseToINR(net)} overall — that comes from ${formatPaiseToINR(partnerOwesTotal)} he owes you (for ${joinNatural(partnerOwesReasons.slice(0, 3))})${youOweTotal > 0 ? `, minus ${formatPaiseToINR(youOweTotal)} you owed him for ${joinNatural(youOweReasons.slice(0, 2))}` : ""}.`,
          };
        }
        if (net < 0) {
          return {
            message: `You owe ${partnerName} ${formatPaiseToINR(Math.abs(net))} overall — mostly for ${joinNatural(youOweReasons.slice(0, 3))}.`,
          };
        }
      }
    }

    return {
      message: `I couldn't find an entry matching ${formatPaiseToINR(targetPaise)} in your recent records. Try asking with a word from the description or account name!`,
    };
  }

  // 2. Account balance question (or specific account name like SBI / HDFC)
  const matchedOwn = ownAccounts.find((a) =>
    a.label
      .toLowerCase()
      .split(/\s+/)
      .some((tok) => tok.length >= 3 && ql.includes(tok))
  );
  if (matchedOwn && !ql.includes("owe") && !ql.includes("receive")) {
    return {
      message: `Your ${matchedOwn.label} currently has ${formatPaiseToINR(matchedOwn.balancePaise)}.`,
    };
  }

  if (
    ql.includes("balance") ||
    ql.includes("how much money") ||
    ql.includes("my account") ||
    ql.includes("how much do i have")
  ) {
    const totalPaise = ownAccounts.reduce((s, a) => s + a.balancePaise, 0);
    if (ownAccounts.length === 0) {
      return {
        message: `Hey ${myName}, you haven't added any active accounts yet.`,
      };
    }
    const parts = ownAccounts.map(
      (a) => `${formatPaiseToINR(a.balancePaise)} in ${a.label}`
    );
    return {
      message: `You have ${formatPaiseToINR(totalPaise)} in total right now — ${joinNatural(parts)}.`,
    };
  }

  // 3. This month's spending / income
  if (
    ql.includes("spend") ||
    ql.includes("spent") ||
    ql.includes("expense") ||
    ql.includes("income") ||
    ql.includes("this month")
  ) {
    const s = computeMonthlyIncomeExpenseSummary(txs ?? [], ctx.user.id);
    if (s.monthNetPaise >= 0) {
      return {
        message: `This month you've received ${formatPaiseToINR(s.monthIncomePaise)} and spent ${formatPaiseToINR(s.monthExpensePaise)}, so you're ahead by ${formatPaiseToINR(s.monthNetPaise)}.`,
      };
    }
    return {
      message: `This month you've spent ${formatPaiseToINR(s.monthExpensePaise)} against ${formatPaiseToINR(s.monthIncomePaise)} of income — ${formatPaiseToINR(Math.abs(s.monthNetPaise))} more out than in.`,
    };
  }

  // 4. Pending approvals or due dates
  if (ql.includes("pending") || ql.includes("approve") || ql.includes("due")) {
    const pendingTxs = (txs ?? []).filter(
      (t) => t.status === "pending_review" || Boolean(t.delete_requested_by)
    );
    const activeDue = (loans ?? []).filter((l) => {
      const alert = getDueDateAlert({
        dueDate: l.due_date,
        status: l.status,
        approvalStatus: l.approval_status,
      });
      return alert !== null;
    });

    if (pendingTxs.length === 0 && activeDue.length === 0) {
      return {
        message: `All clear, ${myName}! Nothing is waiting for approval and no due dates are coming up soon.`,
      };
    }

    const bits: string[] = [];
    if (pendingTxs.length > 0) {
      bits.push(
        `${pendingTxs.length} shared item(s) waiting for review (${joinNatural(pendingTxs.slice(0, 2).map((p) => `"${p.description}"`))})`
      );
    }
    if (activeDue.length > 0) {
      bits.push(
        `${activeDue.length} long-term payment due reminder(s) (${joinNatural(activeDue.slice(0, 2).map((d) => `"${d.description}"`))})`
      );
    }
    return {
      message: `You have ${joinNatural(bits)}.`,
    };
  }

  // 5. Shared balance / "how much do I owe" / "what does he owe me"
  if (ctx.partner) {
    const sharedTxs = (txs ?? [])
      .filter(
        (t) =>
          t.status === "approved" &&
          ["shared_expense", "settlement", "reimbursement"].includes(
            t.transaction_type
          )
      )
      .map((t) => ({ ...t, splits: splitsByTx.get(t.id) ?? [] }));

    // Check if user asked about a specific account name in shared context (e.g. "SBI" or "HDFC")
    const allAccs = [
      ...ownAccounts.map((a) => ({ id: a.id, label: a.label, isMine: true })),
      ...(partnerAccounts ?? []).map((a) => ({
        id: a.id,
        label: a.label,
        isMine: false,
      })),
    ];
    const matchedSharedAcc = allAccs.find((a) =>
      a.label
        .toLowerCase()
        .split(/\s+/)
        .some((tok) => tok.length >= 3 && ql.includes(tok))
    );

    if (matchedSharedAcc) {
      const reasons: string[] = [];
      let total = 0;
      for (const tx of sharedTxs) {
        if (
          tx.transaction_type === "shared_expense" &&
          tx.account_id === matchedSharedAcc.id
        ) {
          const share =
            tx.actual_payer_id === ctx.user.id
              ? (tx.splits.find((s) => s.user_id === ctx.partner!.id)
                  ?.share_amount_paise ?? 0)
              : (tx.splits.find((s) => s.user_id === ctx.user.id)
                  ?.share_amount_paise ?? 0);
          if (share > 0) {
            total += share;
            reasons.push(
              `"${tx.description}" (${formatPaiseToINR(share)} on ${formatDateIST(tx.occurred_at)})`
            );
          }
        } else if (
          (tx.transaction_type === "settlement" ||
            tx.transaction_type === "reimbursement") &&
          tx.destination_account_id === matchedSharedAcc.id
        ) {
          total -= tx.amount_paise;
        }
      }
      const remaining = Math.max(0, total);
      if (remaining === 0) {
        return {
          message: `Nothing is currently owed on ${matchedSharedAcc.label}.`,
        };
      }
      return {
        message: matchedSharedAcc.isMine
          ? `${partnerName} owes you ${formatPaiseToINR(remaining)} in your ${matchedSharedAcc.label} account for ${joinNatural(reasons.slice(0, 3))}.`
          : `You owe ${partnerName} ${formatPaiseToINR(remaining)} in his ${matchedSharedAcc.label} account for ${joinNatural(reasons.slice(0, 3))}.`,
      };
    }

    const net = computeNetSharedBalancePaise(
      sharedTxs,
      ctx.user.id,
      ctx.partner.id
    );

    if (ql.includes("owe") || ql.includes("pay") || ql.includes("receive")) {
      const iOweReasons: string[] = [];
      let iOwe = 0;
      const heOwesReasons: string[] = [];
      let heOwes = 0;

      for (const tx of sharedTxs) {
        if (tx.transaction_type === "shared_expense") {
          if (tx.actual_payer_id === ctx.partner.id) {
            const share =
              tx.splits.find((s) => s.user_id === ctx.user.id)
                ?.share_amount_paise ?? 0;
            if (share > 0) {
              iOwe += share;
              iOweReasons.push(
                `"${tx.description}" (${formatPaiseToINR(share)})`
              );
            }
          } else if (tx.actual_payer_id === ctx.user.id) {
            const share =
              tx.splits.find((s) => s.user_id === ctx.partner!.id)
                ?.share_amount_paise ?? 0;
            if (share > 0) {
              heOwes += share;
              heOwesReasons.push(
                `"${tx.description}" (${formatPaiseToINR(share)})`
              );
            }
          }
        }
      }

      if (ql.includes("i owe") || ql.includes("do i owe") || ql.includes("i have to pay")) {
        if (iOwe <= 0) {
          return {
            message: `You don't owe ${partnerName} anything right now!`,
          };
        }
        return {
          message: `You owe ${partnerName} ${formatPaiseToINR(iOwe)} for ${joinNatural(iOweReasons.slice(0, 4))}.`,
        };
      }

      if (net === 0) {
        return {
          message: `You and ${partnerName} are completely even (₹0.00).`,
        };
      }
      if (net > 0) {
        return {
          message: `${partnerName} owes you ${formatPaiseToINR(net)} net — ${formatPaiseToINR(heOwes)} from ${joinNatural(heOwesReasons.slice(0, 3))}${iOwe > 0 ? `, minus ${formatPaiseToINR(iOwe)} you owed him for ${joinNatural(iOweReasons.slice(0, 2))}` : ""}.`,
        };
      }
      return {
        message: `You owe ${partnerName} ${formatPaiseToINR(Math.abs(net))} net, mostly from ${joinNatural(iOweReasons.slice(0, 3))}.`,
      };
    }
  }

  return {
    message: `Hey ${myName}! Ask me something specific like "Which payment is ₹67 for?", "How much do I have in SBI?", "My account balances", or "Any pending items?" and I'll tell you directly in plain words.`,
  };
}
