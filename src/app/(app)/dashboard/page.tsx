import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
import { getAuthenticatedContext } from "@/lib/workspace/get-context";
import {
  computeMonthlyIncomeExpenseSummary,
  computeNetSharedBalancePaise,
} from "@/lib/ledger/math";
import { DashboardClient } from "@/components/dashboard/dashboard-client";
import { getDueDateAlert, type DueAlertLevel } from "@/lib/due-date-alerts";

export default async function DashboardPage() {
  const ctx = await getAuthenticatedContext({ requireWorkspace: true });
  const supabase = await createClient();

  const [
    { data: ownAccounts },
    { data: transactions },
    { data: splits },
    { data: loans },
  ] = await Promise.all([
    supabase.from("accounts").select("*").eq("owner_id", ctx.user.id),
    supabase
      .from("transactions")
      .select("*")
      .order("occurred_at", { ascending: false })
      .limit(100),
    supabase.from("transaction_splits").select("*"),
    supabase.from("loans").select("*"),
  ]);

  const { monthIncomePaise, monthExpensePaise, monthNetPaise } =
    computeMonthlyIncomeExpenseSummary(transactions ?? [], ctx.user.id);

  const splitsByTx = new Map<string, NonNullable<typeof splits>>();
  for (const s of splits ?? []) {
    const arr = splitsByTx.get(s.transaction_id) ?? [];
    arr.push(s);
    splitsByTx.set(s.transaction_id, arr);
  }

  const netSharedPaise = ctx.partner
    ? computeNetSharedBalancePaise(
        (transactions ?? []).map((t) => ({
          ...t,
          splits: splitsByTx.get(t.id) ?? [],
        })),
        ctx.user.id,
        ctx.partner.id
      )
    : 0;

  const approvedLoans = (loans ?? []).filter(
    (l) => l.approval_status === "approved"
  );

  const activeLoanOutstandingPaise = approvedLoans
    .filter((l) => l.status === "active" || l.status === "partially_repaid")
    .reduce((s, l) => s + l.outstanding_paise, 0);

  const pendingReviewCount = (transactions ?? []).filter(
    (t) => t.status === "pending_review" && t.created_by !== ctx.user.id
  ).length;

  const pendingDeleteCount = (transactions ?? []).filter(
    (t) =>
      Boolean(t.delete_requested_by) && t.delete_requested_by !== ctx.user.id
  ).length;

  const dueAlerts = (loans ?? [])
    .map((l) => {
      const alert = getDueDateAlert({
        dueDate: l.due_date,
        status: l.status,
        approvalStatus: l.approval_status,
      });
      if (!alert) return null;
      return {
        id: l.id,
        description: l.description,
        outstandingPaise: l.outstanding_paise,
        level: alert.level as DueAlertLevel,
        badge: alert.badge,
        title: alert.title,
        message: alert.message,
        daysRemaining: alert.daysRemaining,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)
    .sort((a, b) => a.daysRemaining - b.daysRemaining);

  return (
    <DashboardClient
      workspaceName={ctx.workspace?.name ?? "DuoLedger"}
      userDisplayName={ctx.profile.display_name || ctx.user.email}
      partnerDisplayName={ctx.partner?.display_name ?? null}
      memberRole={ctx.membership?.role ?? "member"}
      defaultVisibility={ctx.profile.default_visibility}
      ownAccounts={ownAccounts ?? []}
      recentTransactions={transactions ?? []}
      totalIncomePaise={monthIncomePaise}
      totalExpensePaise={monthExpensePaise}
      monthNetPaise={monthNetPaise}
      netSharedPaise={netSharedPaise}
      activeLoanOutstandingPaise={activeLoanOutstandingPaise}
      totalLoansCount={approvedLoans.length}
      pendingReviewCount={pendingReviewCount}
      pendingDeleteCount={pendingDeleteCount}
      dueAlerts={dueAlerts}
    />
  );
}
