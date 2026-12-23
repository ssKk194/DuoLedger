"use server";

import { createClient } from "@/lib/supabase/server";
import { getAuthenticatedContext } from "@/lib/workspace/get-context";
import { formatDateIST, formatPaiseToINR } from "@/lib/format";
import {
  computeMonthlyIncomeExpenseSummary,
  computeNetSharedBalancePaise,
} from "@/lib/ledger/math";
import { answerLedgerQuestion } from "@/lib/ledger/assistant";
import { getDueDateAlert } from "@/lib/due-date-alerts";

export interface FriendReply {
  greeting: string;
  explanation: string;
  highlights: Array<{
    id: string;
    label: string;
    sub: string;
    amount: string;
  }>;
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
      .select("id, account_name, nickname, bank_name, current_balance_paise, status")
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

  // 1. Balance / accounts question
  if (
    ql.includes("balance") ||
    ql.includes("how much money") ||
    ql.includes("my account") ||
    ql.includes("how much do i have")
  ) {
    const totalPaise = ownAccounts.reduce((s, a) => s + a.balancePaise, 0);
    return {
      greeting: `Hey ${myName}, here is your current balance:`,
      explanation: `You have ${formatPaiseToINR(totalPaise)} across ${ownAccounts.length} active account(s).`,
      highlights: ownAccounts.slice(0, 5).map((a) => ({
        id: a.id,
        label: a.label,
        sub: "Active balance",
        amount: formatPaiseToINR(a.balancePaise),
      })),
    };
  }

  // 2. This month spending / income question
  if (
    ql.includes("spend") ||
    ql.includes("spent") ||
    ql.includes("expense") ||
    ql.includes("income") ||
    ql.includes("this month")
  ) {
    const summary = computeMonthlyIncomeExpenseSummary(
      txs ?? [],
      ctx.user.id
    );
    const netText =
      summary.monthNetPaise >= 0
        ? `You're ahead by ${formatPaiseToINR(summary.monthNetPaise)} this month.`
        : `You've spent ${formatPaiseToINR(Math.abs(summary.monthNetPaise))} more than your income this month.`;
    return {
      greeting: `Here's your quick snapshot for this month, ${myName}:`,
      explanation: netText,
      highlights: [
        {
          id: "in",
          label: "Money In (Income)",
          sub: "This month",
          amount: formatPaiseToINR(summary.monthIncomePaise),
        },
        {
          id: "out",
          label: "Money Out (Expenses)",
          sub: "This month",
          amount: formatPaiseToINR(summary.monthExpensePaise),
        },
      ],
    };
  }

  // 3. Long-term payments / due dates question
  if (
    ql.includes("due") ||
    ql.includes("long term") ||
    ql.includes("long-term") ||
    ql.includes("instalment") ||
    ql.includes("alert")
  ) {
    const activeLoans = (loans ?? []).filter(
      (l) =>
        l.approval_status === "approved" &&
        (l.status === "active" || l.status === "partially_repaid")
    );
    const urgentOnes = activeLoans
      .map((l) => ({
        loan: l,
        alert: getDueDateAlert({
          dueDate: l.due_date,
          status: l.status,
          approvalStatus: l.approval_status,
        }),
      }))
      .filter((x) => x.alert !== null);

    return {
      greeting: `Here's what's active on Long-Term Payments:`,
      explanation:
        activeLoans.length === 0
          ? "No active long-term payments right now — you're all clear!"
          : urgentOnes.length > 0
            ? `You have ${activeLoans.length} active entry(s), and ${urgentOnes.length} need(s) attention soon.`
            : `You have ${activeLoans.length} active entry(s), none due urgently.`,
      highlights: activeLoans.slice(0, 5).map((l) => ({
        id: l.id,
        label: l.description,
        sub: l.due_date
          ? `Due ${formatDateIST(l.due_date)}`
          : "No due date set",
        amount: formatPaiseToINR(l.outstanding_paise),
      })),
    };
  }

  // 4. Shared ledger / "how do I owe 67" / "why 214.83" / account question
  if (ctx.partner) {
    const splitsByTx = new Map<string, NonNullable<typeof splits>>();
    for (const s of splits ?? []) {
      const arr = splitsByTx.get(s.transaction_id) ?? [];
      arr.push(s);
      splitsByTx.set(s.transaction_id, arr);
    }

    const sharedTxs = (txs ?? [])
      .filter((t) =>
        ["shared_expense", "settlement", "reimbursement"].includes(
          t.transaction_type
        )
      )
      .map((t) => ({
        ...t,
        splits: splitsByTx.get(t.id) ?? [],
      }));

    const ans = answerLedgerQuestion({
      question: q,
      currentUserId: ctx.user.id,
      currentUserName: myName,
      partnerId: ctx.partner.id,
      partnerName,
      transactions: sharedTxs,
      ownAccounts: ownAccounts.map((a) => ({ id: a.id, label: a.label })),
      partnerAccounts: partnerAccounts ?? [],
    });

    if (ans.items.length > 0 || /\d|owe|pay|receive|pending|sbi|hdfc|why|how/.test(ql)) {
      return {
        greeting: ans.headline,
        explanation: ans.summary,
        highlights: ans.items.slice(0, 5).map((i) => ({
          id: i.id,
          label: i.title,
          sub: `${i.date} · ${i.detail}`,
          amount: `${i.sign}${formatPaiseToINR(i.amountPaise)}`,
        })),
      };
    }

    const net = computeNetSharedBalancePaise(
      sharedTxs,
      ctx.user.id,
      ctx.partner.id
    );
    return {
      greeting: `Hey ${myName}! Ask me anything about your money.`,
      explanation:
        net === 0
          ? `You and ${partnerName} are completely settled right now.`
          : net > 0
            ? `${partnerName} owes you ${formatPaiseToINR(net)} net. Ask me "why ${ (net / 100).toFixed(2) }" or any account name to see just the relevant details!`
            : `You owe ${partnerName} ${formatPaiseToINR(Math.abs(net))} net. Ask me "how do I pay ${(Math.abs(net) / 100).toFixed(2)}" and I'll break it down simply.`,
      highlights: [],
    };
  }

  return {
    greeting: `Hey ${myName}!`,
    explanation:
      "Ask me about your account balances, this month's spending, due dates, or why you owe a specific amount.",
    highlights: [],
  };
}
