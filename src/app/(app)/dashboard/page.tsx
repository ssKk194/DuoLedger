import Link from "next/link";
import {
  ShieldCheck,
  Users,
  Lock,
  Landmark,
  ArrowLeftRight,
  HandCoins,
  CheckCircle2,
  Circle,
  ArrowRight,
} from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { getAuthenticatedContext } from "@/lib/workspace/get-context";
import {
  computeIncomeExpenseSummary,
  computeNetSharedBalancePaise,
} from "@/lib/ledger/math";
import { formatPaiseToINR, formatDateIST } from "@/lib/format";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";

export default async function DashboardPage() {
  const ctx = await getAuthenticatedContext({ requireWorkspace: true });
  const supabase = await createClient();
  const partnerConnected = Boolean(ctx.partner);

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
      .order("occurred_at", { ascending: false }),
    supabase.from("transaction_splits").select("*"),
    supabase.from("loans").select("*"),
  ]);

  const totalBalancePaise = (ownAccounts ?? []).reduce(
    (s, a) => s + a.current_balance_paise,
    0
  );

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

  return (
    <div className="space-y-6">
      {/* Workspace & Privacy Status Header */}
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs sm:flex-row sm:items-center dark:border-slate-800 dark:bg-slate-950">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              {ctx.workspace?.name}
            </h2>
            <Badge variant={partnerConnected ? "shared" : "warning"}>
              {partnerConnected ? "2 / 2 Members Active" : "1 / 2 Members"}
            </Badge>
            <Badge variant="private" className="gap-1">
              <Lock className="h-3 w-3" />
              Default: {ctx.profile.default_visibility.replace("_", " ")}
            </Badge>
          </div>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Signed in as{" "}
            <span className="font-medium text-slate-700 dark:text-slate-300">
              {ctx.profile.display_name}
            </span>
            {ctx.partner
              ? ` · Connected with ${ctx.partner.display_name}`
              : " · Waiting for your partner to join"}
            {" · "}
            {formatDateIST(new Date())}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link href="/transactions">
            <Button size="sm">Record Transaction</Button>
          </Link>
          <Link href="/settings">
            <Button variant="outline" size="sm">
              {partnerConnected ? "Workspace & Privacy" : "Invite Partner"}
            </Button>
          </Link>
        </div>
      </div>

      {!partnerConnected && (
        <Alert
          variant="default"
          className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center"
        >
          <div>
            <p className="font-medium text-slate-900 dark:text-slate-100">
              Connect the second participant to unlock shared expenses and
              settlements
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Your private preferences and accounts remain strictly isolated via
              PostgreSQL Row Level Security.
            </p>
          </div>
          <Link href="/settings#partner-invite" className="shrink-0">
            <Button size="sm">
              Send invite
              <ArrowRight className="h-4 w-4" />
            </Button>
          </Link>
        </Alert>
      )}

      {/* Live Financial Summary KPIs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-slate-500 dark:text-slate-400">
              Your Account Balances
            </CardTitle>
            <Landmark className="h-4 w-4 text-slate-400" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {formatPaiseToINR(totalBalancePaise)}
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {(ownAccounts ?? []).length} private bank/cash account(s)
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-slate-500 dark:text-slate-400">
              Your Expenses / Income
            </CardTitle>
            <ArrowLeftRight className="h-4 w-4 text-slate-400" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {formatPaiseToINR(totalExpensePaise)}
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Income recorded: {formatPaiseToINR(totalIncomePaise)}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-slate-500 dark:text-slate-400">
              Shared Net Balance
            </CardTitle>
            <Users className="h-4 w-4 text-slate-400" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {formatPaiseToINR(Math.abs(netSharedPaise))}
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {netSharedPaise === 0
                ? "All settled"
                : netSharedPaise > 0
                  ? `${ctx.partner?.display_name} owes you`
                  : `You owe ${ctx.partner?.display_name}`}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-slate-500 dark:text-slate-400">
              Outstanding Loans
            </CardTitle>
            <HandCoins className="h-4 w-4 text-slate-400" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {formatPaiseToINR(activeLoanOutstandingPaise)}
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {(loans ?? []).length} total loan/advance record(s)
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Recent Transactions & Privacy Guarantees */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Recent Transactions</CardTitle>
              <CardDescription>
                Latest authorized entries in your ledger
              </CardDescription>
            </div>
            <Link href="/transactions">
              <Button variant="ghost" size="sm">
                View all
              </Button>
            </Link>
          </CardHeader>
          <CardContent>
            {(transactions ?? []).length === 0 ? (
              <p className="py-4 text-sm text-slate-500">
                No transactions recorded yet. Add an account in{" "}
                <Link href="/accounts" className="underline">
                  Accounts
                </Link>{" "}
                to begin.
              </p>
            ) : (
              <ul className="space-y-2 text-sm">
                {(transactions ?? []).slice(0, 5).map((tx) => (
                  <li
                    key={tx.id}
                    className="flex items-center justify-between rounded-lg border border-slate-100 px-3 py-2 dark:border-slate-800"
                  >
                    <div>
                      <p className="font-medium">{tx.description}</p>
                      <p className="text-xs text-slate-500">
                        {tx.transaction_type.replace("_", " ")} ·{" "}
                        {formatDateIST(tx.occurred_at)}
                      </p>
                    </div>
                    <span className="font-semibold tabular-nums">
                      {formatPaiseToINR(tx.amount_paise)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-slate-700 dark:text-slate-300" />
              Ledger &amp; Privacy Status
            </CardTitle>
            <CardDescription>
              Phase 1 &amp; Phase 2 active guarantees
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5 text-sm text-slate-600 dark:text-slate-400">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              <span>Integer paise arithmetic &amp; atomic DB RPCs</span>
            </div>
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              <span>Private accounts &amp; private transactions isolated by RLS</span>
            </div>
            <div className="flex items-center gap-2">
              {partnerConnected ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              ) : (
                <Circle className="h-4 w-4 text-slate-400" />
              )}
              <span>
                {partnerConnected
                  ? `2-user shared ledger active with ${ctx.partner?.display_name}`
                  : "Waiting for partner to join"}
              </span>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
