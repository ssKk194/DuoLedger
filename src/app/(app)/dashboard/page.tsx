import { createClient } from "@/lib/supabase/server";
import { getAuthenticatedContext } from "@/lib/workspace/get-context";
import {
  computeIncomeExpenseSummary,
  computeNetSharedBalancePaise,
} from "@/lib/ledger/math";
import { DashboardClient } from "@/components/dashboard/dashboard-client";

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

  const ownTxs = (transactions ?? []).filter(
    (t) => t.created_by === ctx.user.id || t.actual_payer_id === ctx.user.id
  );
  const { totalIncomePaise, totalExpensePaise } =
    computeIncomeExpenseSummary(ownTxs);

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

  const activeLoanOutstandingPaise = (loans ?? [])
    .filter((l) => l.status === "active" || l.status === "partially_repaid")
    .reduce((s, l) => s + l.outstanding_paise, 0);

  const pendingReviewCount = (transactions ?? []).filter(
    (t) => t.status === "pending_review" && t.created_by !== ctx.user.id
  ).length;

  const pendingDeleteCount = (transactions ?? []).filter(
    (t) =>
      Boolean(t.delete_requested_by) && t.delete_requested_by !== ctx.user.id
  ).length;

  return (
    <DashboardClient
      userId={ctx.user.id}
      userEmail={ctx.user.email}
      workspaceName={ctx.workspace?.name ?? "DuoLedger"}
      userDisplayName={ctx.profile.display_name || ctx.user.email}
      partnerDisplayName={ctx.partner?.display_name ?? null}
      memberRole={ctx.membership?.role ?? "member"}
      defaultVisibility={ctx.profile.default_visibility}
      ownAccounts={ownAccounts ?? []}
      recentTransactions={transactions ?? []}
      totalIncomePaise={totalIncomePaise}
      totalExpensePaise={totalExpensePaise}
      netSharedPaise={netSharedPaise}
      activeLoanOutstandingPaise={activeLoanOutstandingPaise}
      totalLoansCount={(loans ?? []).length}
      pendingReviewCount={pendingReviewCount}
      pendingDeleteCount={pendingDeleteCount}
    />
  );
}
