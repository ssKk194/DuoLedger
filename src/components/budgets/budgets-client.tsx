"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { PieChart, Wallet, Loader2, AlertTriangle } from "lucide-react";
import {
  createBudgetSchema,
  createAllowanceSchema,
  recordFundingDepositSchema,
} from "@/lib/validators/modules";
import {
  createBudgetAction,
  createAllowanceAction,
  recordFundingDepositAction,
} from "@/app/actions/modules";
import { formatPaiseToINR, formatDateIST } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import type { Database } from "@/types/database";
import type { z } from "zod";

type BudgetRow = Database["public"]["Tables"]["budgets"]["Row"];
type AllowanceRow = Database["public"]["Tables"]["parental_allowances"]["Row"];
type DepositRow = Database["public"]["Tables"]["parental_funding_deposits"]["Row"];
type AccountRow = Database["public"]["Tables"]["accounts"]["Row"];

export function BudgetsClient({
  budgets,
  allowances,
  deposits,
  accounts,
  spentByCategoryPaise,
}: {
  budgets: BudgetRow[];
  allowances: AllowanceRow[];
  deposits: DepositRow[];
  accounts: AccountRow[];
  spentByCategoryPaise: Record<string, number>;
}) {
  const [msg, setMsg] = useState<{ type: "success" | "destructive"; text: string } | null>(null);

  const currentMonth = new Date().toISOString().slice(0, 7);
  const today = new Date().toISOString().slice(0, 10);

  const budgetForm = useForm<z.input<typeof createBudgetSchema>>({
    resolver: zodResolver(createBudgetSchema),
    defaultValues: {
      name: "",
      category: "Food & Dining",
      period: "monthly",
      limitInr: "",
      rolloverEnabled: false,
      alertThresholdPct: 80,
      purposeNote: "",
      isShared: false,
      visibility: "private",
    },
  });

  const allowanceForm = useForm<z.input<typeof createAllowanceSchema>>({
    resolver: zodResolver(createAllowanceSchema),
    defaultValues: {
      monthKey: currentMonth,
      source: "Parents",
      expectedInr: "1500.00",
      purpose: "Monthly Allowance",
      visibility: "private",
    },
  });

  const depositForm = useForm<z.input<typeof recordFundingDepositSchema>>({
    resolver: zodResolver(recordFundingDepositSchema),
    defaultValues: {
      allowanceId: allowances[0]?.id ?? "",
      depositDate: today,
      source: "Parents",
      amountInr: "",
      purpose: "Monthly Allowance",
      isRegular: true,
      accountId: accounts[0]?.id ?? "",
      visibility: "private",
    },
  });

  async function onCreateBudget(values: z.input<typeof createBudgetSchema>) {
    setMsg(null);
    const res = await createBudgetAction(values);
    if (res.ok) {
      setMsg({ type: "success", text: res.message ?? "Budget created." });
      budgetForm.reset();
    } else setMsg({ type: "destructive", text: res.error });
  }

  async function onCreateAllowance(values: z.input<typeof createAllowanceSchema>) {
    setMsg(null);
    const res = await createAllowanceAction(values);
    if (res.ok) {
      setMsg({ type: "success", text: res.message ?? "Allowance saved." });
    } else setMsg({ type: "destructive", text: res.error });
  }

  async function onRecordDeposit(values: z.input<typeof recordFundingDepositSchema>) {
    setMsg(null);
    const res = await recordFundingDepositAction(values);
    if (res.ok) {
      setMsg({ type: "success", text: res.message ?? "Deposit recorded." });
      depositForm.reset({ ...depositForm.getValues(), amountInr: "" });
    } else setMsg({ type: "destructive", text: res.error });
  }

  const totalExpectedPaise = allowances
    .filter((a) => a.month_key === currentMonth)
    .reduce((s, a) => s + a.expected_paise, 0);
  const totalReceivedPaise = deposits
    .filter((d) => d.deposit_date.startsWith(currentMonth))
    .reduce((s, d) => s + d.amount_paise, 0);

  return (
    <div className="space-y-6">
      {msg && <Alert variant={msg.type}>{msg.text}</Alert>}

      {/* Parental Funding Summary */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Wallet className="h-4 w-4" />
            Parental Funding &amp; Allowances ({currentMonth})
          </CardTitle>
          <CardDescription>
            Expected allowances are tracked separately from actual bank/cash balances until deposits arrive.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <p className="text-xs text-slate-500">Expected This Month</p>
            <p className="text-xl font-semibold tabular-nums">{formatPaiseToINR(totalExpectedPaise)}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Actually Received</p>
            <p className="text-xl font-semibold tabular-nums text-emerald-600">
              {formatPaiseToINR(totalReceivedPaise)}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Pending / Shortfall</p>
            <p className="text-xl font-semibold tabular-nums">
              {formatPaiseToINR(Math.max(0, totalExpectedPaise - totalReceivedPaise))}
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Active Budgets */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {budgets.length === 0 ? (
          <Card className="md:col-span-2">
            <CardContent className="py-8 text-center text-sm text-slate-500">
              No budgets configured yet. Create a monthly, weekly, or purpose-specific budget below.
            </CardContent>
          </Card>
        ) : (
          budgets.map((b) => {
            const spent = spentByCategoryPaise[b.category.toLowerCase()] ?? 0;
            const totalLimit = b.limit_paise + (b.rollover_enabled ? b.rollover_paise : 0);
            const pct = totalLimit > 0 ? Math.round((spent / totalLimit) * 100) : 0;
            const isOver = spent > totalLimit;
            const isAlert = pct >= b.alert_threshold_pct;
            return (
              <Card key={b.id}>
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-base">{b.name}</CardTitle>
                    <Badge variant={isOver ? "destructive" : isAlert ? "warning" : "secondary"}>
                      {pct}% used
                    </Badge>
                  </div>
                  <CardDescription>
                    {b.category} · {b.period} {b.is_shared ? "· Shared" : "· Private"}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-2 text-sm">
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      className={`h-full ${isOver ? "bg-rose-600" : isAlert ? "bg-amber-500" : "bg-slate-900 dark:bg-slate-100"}`}
                      style={{ width: `${Math.min(100, pct)}%` }}
                    />
                  </div>
                  <div className="flex justify-between text-xs text-slate-500 tabular-nums">
                    <span>Spent: {formatPaiseToINR(spent)}</span>
                    <span>Remaining: {formatPaiseToINR(Math.max(0, totalLimit - spent))}</span>
                  </div>
                  {isOver && (
                    <p className="flex items-center gap-1 text-xs text-rose-600">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      Over budget by {formatPaiseToINR(spent - totalLimit)}
                    </p>
                  )}
                </CardContent>
              </Card>
            );
          })
        )}
      </div>

      {/* Forms */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <PieChart className="h-4 w-4" />
              Create Budget
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={budgetForm.handleSubmit(onCreateBudget)} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label>Budget name</Label>
                  <Input placeholder="Monthly Food" {...budgetForm.register("name")} />
                </div>
                <div className="space-y-1">
                  <Label>Category</Label>
                  <Input placeholder="Food & Dining" {...budgetForm.register("category")} />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1">
                  <Label>Period</Label>
                  <select
                    {...budgetForm.register("period")}
                    className="flex h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-sm dark:border-slate-800 dark:bg-slate-950"
                  >
                    <option value="monthly">Monthly</option>
                    <option value="weekly">Weekly</option>
                    <option value="purpose">Purpose-specific</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <Label>Limit (₹)</Label>
                  <Input placeholder="5000.00" {...budgetForm.register("limitInr")} />
                </div>
                <div className="space-y-1">
                  <Label>Alert (%)</Label>
                  <Input
                    type="number"
                    {...budgetForm.register("alertThresholdPct", { valueAsNumber: true })}
                  />
                </div>
              </div>
              <div className="flex gap-4 text-xs text-slate-600 dark:text-slate-400">
                <label className="flex items-center gap-1.5">
                  <input type="checkbox" {...budgetForm.register("rolloverEnabled")} />
                  Enable rollover
                </label>
                <label className="flex items-center gap-1.5">
                  <input type="checkbox" {...budgetForm.register("isShared")} />
                  Shared workspace budget
                </label>
              </div>
              <Button type="submit" disabled={budgetForm.formState.isSubmitting} className="w-full">
                {budgetForm.formState.isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
                Save budget
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Expected Allowance &amp; Actual Deposit</CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            <form onSubmit={allowanceForm.handleSubmit(onCreateAllowance)} className="space-y-2 border-b border-slate-100 pb-4 dark:border-slate-800">
              <p className="text-xs font-semibold uppercase text-slate-500">Set Expected Monthly Allowance</p>
              <div className="grid grid-cols-3 gap-2">
                <Input placeholder="YYYY-MM" {...allowanceForm.register("monthKey")} />
                <Input placeholder="1500.00" {...allowanceForm.register("expectedInr")} />
                <Input placeholder="Purpose" {...allowanceForm.register("purpose")} />
              </div>
              <Button type="submit" size="sm" variant="outline">Save expectation</Button>
            </form>

            <form onSubmit={depositForm.handleSubmit(onRecordDeposit)} className="space-y-2">
              <p className="text-xs font-semibold uppercase text-slate-500">Record Actual Funding Deposit</p>
              <div className="grid grid-cols-2 gap-2">
                <Input type="date" {...depositForm.register("depositDate")} />
                <Input placeholder="Amount (₹)" {...depositForm.register("amountInr")} />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Input placeholder="Source (e.g. Parents)" {...depositForm.register("source")} />
                <select
                  {...depositForm.register("accountId")}
                  className="flex h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-sm dark:border-slate-800 dark:bg-slate-950"
                >
                  <option value="">No account credit</option>
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>{a.nickname || a.account_name}</option>
                  ))}
                </select>
              </div>
              <Button type="submit" size="sm">Record deposit</Button>
            </form>

            {deposits.length > 0 && (
              <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-400">
                {deposits.slice(0, 4).map((d) => (
                  <li key={d.id} className="flex justify-between">
                    <span>{formatDateIST(d.deposit_date)} · {d.source}</span>
                    <span className="font-medium tabular-nums">{formatPaiseToINR(d.amount_paise)}</span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
