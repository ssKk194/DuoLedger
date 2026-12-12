"use client";

import { useState, useMemo } from "react";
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
  Eye,
  EyeOff,
  Plus,
  Sparkles,
  Clock,
  AlertTriangle,
  BellRing,
} from "lucide-react";
import type { DueAlertLevel } from "@/lib/due-date-alerts";
import { formatPaiseToINR } from "@/lib/format";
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
import { cn } from "@/lib/utils";
import type { Database } from "@/types/database";

type AccountRow = Database["public"]["Tables"]["accounts"]["Row"];
type TransactionRow = Database["public"]["Tables"]["transactions"]["Row"];

function getISTGreeting(): string {
  const hourStr = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "numeric",
    hour12: false,
  }).format(new Date());
  const hour = Number.parseInt(hourStr, 10);
  if (hour >= 5 && hour < 12) return "Good morning";
  if (hour >= 12 && hour < 17) return "Good afternoon";
  if (hour >= 17 && hour < 22) return "Good evening";
  return "Good night";
}

function getISTFormattedToday(): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date());
}

export function DashboardClient({
  workspaceName,
  userDisplayName,
  partnerDisplayName,
  memberRole,
  defaultVisibility,
  ownAccounts,
  recentTransactions,
  totalIncomePaise,
  totalExpensePaise,
  monthNetPaise,
  netSharedPaise,
  activeLoanOutstandingPaise,
  totalLoansCount,
  pendingReviewCount,
  pendingDeleteCount,
  dueAlerts = [],
}: {
  workspaceName: string;
  userDisplayName: string;
  partnerDisplayName: string | null;
  memberRole: string;
  defaultVisibility: string;
  ownAccounts: AccountRow[];
  recentTransactions: TransactionRow[];
  totalIncomePaise: number;
  totalExpensePaise: number;
  monthNetPaise: number;
  netSharedPaise: number;
  activeLoanOutstandingPaise: number;
  totalLoansCount: number;
  pendingReviewCount: number;
  pendingDeleteCount: number;
  dueAlerts?: Array<{
    id: string;
    description: string;
    outstandingPaise: number;
    level: DueAlertLevel;
    badge: string;
    title: string;
    message: string;
  }>;
}) {
  const [viewMode, setViewMode] = useState<"overview" | "private" | "shared">(
    "overview"
  );
  const [hideAmounts, setHideAmounts] = useState(false);

  const greeting = useMemo(() => getISTGreeting(), []);
  const todayLabel = useMemo(() => getISTFormattedToday(), []);
  const partnerConnected = Boolean(partnerDisplayName);

  const totalBalancePaise = useMemo(
    () => ownAccounts.reduce((s, a) => s + a.current_balance_paise, 0),
    [ownAccounts]
  );

  const visibleTransactions = useMemo(() => {
    if (viewMode === "private") {
      return recentTransactions.filter((t) => t.visibility === "private");
    }
    if (viewMode === "shared") {
      return recentTransactions.filter((t) => t.visibility !== "private");
    }
    return recentTransactions;
  }, [recentTransactions, viewMode]);

  function displayINR(paise: number) {
    if (hideAmounts) return "₹••••••";
    return formatPaiseToINR(paise);
  }

  const totalPendingActions = pendingReviewCount + pendingDeleteCount;

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Interactive Welcome Hero Card */}
      <div className="relative overflow-hidden rounded-2xl border border-slate-200/80 bg-linear-to-br from-white via-white to-[#ffa98a]/8 p-5 shadow-xs sm:p-6 lg:to-[#D9A870]/8 dark:border-slate-800 dark:from-slate-950 dark:via-slate-950 dark:to-[#D9A870]/10">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200/80 bg-white/80 px-2.5 py-0.5 text-[11px] font-medium text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
                <Sparkles className="h-3 w-3 text-[#D9A870]" />
                {todayLabel}
              </span>
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {workspaceName}
              </span>
            </div>

            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <h2 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-[26px] dark:text-slate-100">
                {greeting}, {userDisplayName}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={partnerConnected ? "shared" : "warning"} className="gap-1.5">
                <span
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    partnerConnected ? "bg-emerald-500" : "bg-amber-500"
                  )}
                />
                {partnerConnected
                  ? `Connected with ${partnerDisplayName}`
                  : "1 / 2 Members · Invite pending"}
              </Badge>
              <Badge variant="private" className="gap-1">
                <Lock className="h-3 w-3" />
                Default: {defaultVisibility.replace("_", " ")}
              </Badge>
            </div>
          </div>

          {/* Right Controls: Privacy Mask + View Switcher */}
          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setHideAmounts((prev) => !prev)}
              aria-label={hideAmounts ? "Show balances" : "Hide balances"}
              className="h-9 rounded-xl bg-white/80 dark:bg-slate-900/80"
            >
              {hideAmounts ? (
                <>
                  <Eye className="h-3.5 w-3.5" />
                  Show ₹
                </>
              ) : (
                <>
                  <EyeOff className="h-3.5 w-3.5" />
                  Hide ₹
                </>
              )}
            </Button>

            {/* Segmented View Switcher */}
            <div className="inline-flex rounded-xl border border-slate-200/80 bg-slate-100/80 p-1 dark:border-slate-800 dark:bg-slate-900">
              {(
                [
                  { id: "overview", label: "Overview" },
                  { id: "private", label: "My Private" },
                  { id: "shared", label: "Shared" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setViewMode(tab.id)}
                  className={cn(
                    "touch-manipulation rounded-lg px-3 py-1.5 text-xs font-medium transition-all duration-200",
                    viewMode === tab.id
                      ? "bg-white font-semibold text-slate-900 shadow-xs ring-1 ring-slate-200/80 dark:bg-slate-800 dark:text-slate-100 dark:ring-slate-700"
                      : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* 1-Tap Quick Actions */}
        <div className="mt-5 grid grid-cols-2 gap-2.5 border-t border-slate-200/70 pt-4 sm:grid-cols-4 dark:border-slate-800/80">
          {(
            [
              {
                href: "/transactions",
                title: "Add Transaction",
                sub: "Income or expense",
                icon: Plus,
              },
              {
                href: "/shared-ledger",
                title: "Split Expense",
                sub: "Shared & settle",
                icon: Users,
              },
              {
                href: "/accounts",
                title: "Accounts",
                sub: "Banks, cash & cards",
                icon: Landmark,
              },
              {
                href: "/loans",
                title: "Long-Term",
                sub: "Instalments & due",
                icon: HandCoins,
              },
            ] as const
          ).map((action) => {
            const Icon = action.icon;
            return (
              <Link
                key={action.href}
                href={action.href}
                className="group flex items-center gap-3 rounded-xl border border-slate-200/80 bg-white/85 px-3 py-2.5 transition-all hover:-translate-y-0.5 hover:border-[#ffa98a]/70 hover:bg-white hover:shadow-xs lg:hover:border-[#D9A870]/70 dark:border-slate-800 dark:bg-slate-900/75 dark:hover:border-[#D9A870]/60 dark:hover:bg-slate-900"
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#ffa98a]/20 text-slate-900 transition-colors group-hover:bg-[#ffa98a]/35 lg:bg-[#D9A870]/20 lg:group-hover:bg-[#D9A870]/35 dark:text-[#D9A870]">
                  <Icon className="h-4 w-4" />
                </span>
                <span className="min-w-0 leading-tight">
                  <span className="block truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {action.title}
                  </span>
                  <span className="block truncate text-[11px] text-slate-500 dark:text-slate-400">
                    {action.sub}
                  </span>
                </span>
              </Link>
            );
          })}
        </div>
      </div>

      {/* Actionable Alerts */}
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

      {totalPendingActions > 0 && (
        <Alert
          variant="warning"
          className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center"
        >
          <div className="flex items-center gap-2.5">
            <Clock className="h-4 w-4 shrink-0" />
            <p className="text-sm font-medium">
              {pendingReviewCount > 0 &&
                `${pendingReviewCount} shared expense(s) pending review`}
              {pendingReviewCount > 0 && pendingDeleteCount > 0 && " · "}
              {pendingDeleteCount > 0 &&
                `${pendingDeleteCount} delete request(s) awaiting approval`}
            </p>
          </div>
          <Link href="/shared-ledger" className="shrink-0">
            <Button size="sm" variant="outline">
              Review now
              <ArrowRight className="h-4 w-4" />
            </Button>
          </Link>
        </Alert>
      )}

      {dueAlerts.length > 0 && (
        <div className="space-y-2">
          {dueAlerts.map((item) => (
            <Alert
              key={`dash-due-${item.id}`}
              variant={item.level === "critical" ? "destructive" : "warning"}
              className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center"
            >
              <div className="flex items-start gap-2.5">
                {item.level === "critical" ? (
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                ) : (
                  <BellRing className="mt-0.5 h-4 w-4 shrink-0" />
                )}
                <div>
                  <p className="text-sm font-semibold">
                    {item.title}: {item.description} (
                    {displayINR(item.outstandingPaise)})
                  </p>
                  <p className="text-xs opacity-90">{item.message}</p>
                </div>
              </div>
              <Link href="/loans" className="shrink-0">
                <Button size="sm" variant="outline">
                  {item.badge}
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
            </Alert>
          ))}
        </div>
      )}

      {/* KPI Grid (Adapts smoothly to Overview / Private / Shared) */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {viewMode !== "shared" && (
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-slate-500 dark:text-slate-400">
                Your Account Balances
              </CardTitle>
              <Landmark className="h-4 w-4 text-slate-400" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {displayINR(totalBalancePaise)}
              </div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {ownAccounts.length} private bank/cash account(s)
              </p>
            </CardContent>
          </Card>
        )}

        {viewMode !== "shared" && (
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-slate-500 dark:text-slate-400">
                This Month Income / Expense
              </CardTitle>
              <ArrowLeftRight className="h-4 w-4 text-slate-400" />
            </CardHeader>
            <CardContent>
              <div
                className={cn(
                  "text-2xl font-semibold tabular-nums",
                  monthNetPaise > 0
                    ? "text-emerald-600 dark:text-emerald-400"
                    : monthNetPaise < 0
                      ? "text-rose-600 dark:text-rose-400"
                      : "text-slate-900 dark:text-slate-100"
                )}
              >
                {hideAmounts
                  ? "₹••••••"
                  : `${monthNetPaise > 0 ? "+" : monthNetPaise < 0 ? "-" : ""}${formatPaiseToINR(Math.abs(monthNetPaise))}`}
              </div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                In: {displayINR(totalIncomePaise)} · Out:{" "}
                {displayINR(totalExpensePaise)}
              </p>
            </CardContent>
          </Card>
        )}

        {viewMode !== "private" && (
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-slate-500 dark:text-slate-400">
                Shared Net Balance
              </CardTitle>
              <Users className="h-4 w-4 text-slate-400" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {displayINR(Math.abs(netSharedPaise))}
              </div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {netSharedPaise === 0
                  ? "All settled"
                  : netSharedPaise > 0
                    ? `To receive from ${partnerDisplayName}`
                    : `To pay to ${partnerDisplayName}`}
              </p>
            </CardContent>
          </Card>
        )}

        {viewMode !== "private" && (
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-slate-500 dark:text-slate-400">
                Long-Term Payments
              </CardTitle>
              <HandCoins className="h-4 w-4 text-slate-400" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {displayINR(activeLoanOutstandingPaise)}
              </div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {totalLoansCount} total long-term payment record(s)
              </p>
            </CardContent>
          </Card>
        )}
      </div>

      {/* Private Accounts Quick Strip (when in Private or Overview) */}
      {viewMode === "private" && ownAccounts.length > 0 && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Your Private Accounts</CardTitle>
              <CardDescription>
                Strictly isolated to your login ({memberRole})
              </CardDescription>
            </div>
            <Link href="/accounts">
              <Button variant="ghost" size="sm">
                Manage
              </Button>
            </Link>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {ownAccounts.map((acc) => (
              <div
                key={acc.id}
                className="flex items-center justify-between rounded-xl border border-slate-200/80 p-3 dark:border-slate-800"
              >
                <div>
                  <p className="text-sm font-medium">
                    {acc.nickname || acc.account_name}
                  </p>
                  <p className="text-xs text-slate-500">
                    {acc.bank_name || "Cash"} · {acc.account_type}
                  </p>
                </div>
                <span className="text-sm font-semibold tabular-nums">
                  {displayINR(acc.current_balance_paise)}
                </span>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Recent Activity & Privacy Guarantees */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>
                Recent{" "}
                {viewMode === "private"
                  ? "Private"
                  : viewMode === "shared"
                    ? "Shared"
                    : ""}{" "}
                Transactions
              </CardTitle>
              <CardDescription>
                Latest authorized entries in your ledger
              </CardDescription>
            </div>
            <Link href={viewMode === "shared" ? "/shared-ledger" : "/transactions"}>
              <Button variant="ghost" size="sm">
                View all
              </Button>
            </Link>
          </CardHeader>
          <CardContent>
            {visibleTransactions.length === 0 ? (
              <p className="py-4 text-sm text-slate-500">
                No transactions in this view yet. Add an account in{" "}
                <Link href="/accounts" className="underline">
                  Accounts
                </Link>{" "}
                to begin.
              </p>
            ) : (
              <ul className="space-y-2 text-sm">
                {visibleTransactions.slice(0, 6).map((tx) => (
                  <li
                    key={tx.id}
                    className="flex items-center justify-between rounded-lg border border-slate-100 px-3 py-2.5 dark:border-slate-800"
                  >
                    <div className="min-w-0 pr-3">
                      <p className="truncate font-medium">{tx.description}</p>
                      <p className="text-xs text-slate-500">
                        {tx.transaction_type.replace("_", " ")} · {tx.category}
                      </p>
                    </div>
                    <span className="shrink-0 font-semibold tabular-nums">
                      {displayINR(tx.amount_paise)}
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
              Active database guarantees for your workspace
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5 text-sm text-slate-600 dark:text-slate-400">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
              <span>Integer paise arithmetic &amp; atomic DB RPCs</span>
            </div>
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
              <span>Private accounts &amp; private transactions isolated by RLS</span>
            </div>
            <div className="flex items-center gap-2">
              {partnerConnected ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
              ) : (
                <Circle className="h-4 w-4 shrink-0 text-slate-400" />
              )}
              <span>
                {partnerConnected
                  ? `2-user shared ledger active with ${partnerDisplayName}`
                  : "Waiting for partner to join"}
              </span>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
