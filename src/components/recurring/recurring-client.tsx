"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Repeat, Check, X, Ban, Loader2, Lock } from "lucide-react";
import { createRecurringSchema } from "@/lib/validators/modules";
import {
  createRecurringAction,
  confirmRecurringPaymentAction,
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

type RecurringRow = Database["public"]["Tables"]["recurring_payments"]["Row"];
type AccountRow = Database["public"]["Tables"]["accounts"]["Row"];

export function RecurringClient({
  subscriptions,
  accounts,
}: {
  subscriptions: RecurringRow[];
  accounts: AccountRow[];
}) {
  const [msg, setMsg] = useState<{ type: "success" | "destructive"; text: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const today = new Date().toISOString().slice(0, 10);
  const form = useForm<z.input<typeof createRecurringSchema>>({
    resolver: zodResolver(createRecurringSchema),
    defaultValues: {
      name: "",
      category: "Subscriptions",
      recurrence: "monthly",
      expectedInr: "",
      isVariableAmount: false,
      nextRenewalDate: today,
      accountId: accounts[0]?.id ?? "",
      paymentChannel: "upi",
      isShared: false,
      visibility: "private",
      note: "",
    },
  });

  async function onSubmit(values: z.input<typeof createRecurringSchema>) {
    setMsg(null);
    const res = await createRecurringAction(values);
    if (res.ok) {
      setMsg({ type: "success", text: res.message ?? "Saved." });
      form.reset({ ...form.getValues(), name: "", expectedInr: "", note: "" });
    } else setMsg({ type: "destructive", text: res.error });
  }

  async function handleAction(id: string, action: "confirmed" | "missed" | "cancelled") {
    setMsg(null);
    setBusyId(id);
    const res = await confirmRecurringPaymentAction(id, action);
    if (res.ok) setMsg({ type: "success", text: res.message ?? "Updated." });
    else setMsg({ type: "destructive", text: res.error });
    setBusyId(null);
  }

  return (
    <div className="space-y-6">
      {msg && <Alert variant={msg.type}>{msg.text}</Alert>}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Repeat className="h-4 w-4" />
            Add Subscription / Recurring Payment
          </CardTitle>
          <CardDescription>
            Private by default. Scheduled payments do not affect your account balance until confirmed.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <Label>Name</Label>
                <Input placeholder="Spotify, JioFiber, Rent..." {...form.register("name")} />
              </div>
              <div className="space-y-1">
                <Label>Expected Amount (₹)</Label>
                <Input placeholder="119.00" {...form.register("expectedInr")} />
              </div>
              <div className="space-y-1">
                <Label>Next Renewal Date</Label>
                <Input type="date" {...form.register("nextRenewalDate")} />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <Label>Recurrence</Label>
                <select
                  {...form.register("recurrence")}
                  className="flex h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm dark:border-slate-800 dark:bg-slate-950"
                >
                  <option value="monthly">Monthly</option>
                  <option value="weekly">Weekly</option>
                  <option value="yearly">Yearly</option>
                  <option value="custom">Custom interval</option>
                </select>
              </div>
              <div className="space-y-1">
                <Label>Account</Label>
                <select
                  {...form.register("accountId")}
                  className="flex h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm dark:border-slate-800 dark:bg-slate-950"
                >
                  <option value="">No linked account</option>
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>{a.nickname || a.account_name}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label>Category</Label>
                <Input {...form.register("category")} />
              </div>
            </div>

            <div className="flex flex-wrap gap-4 text-xs text-slate-600 dark:text-slate-400">
              <label className="flex items-center gap-1.5">
                <input type="checkbox" {...form.register("isVariableAmount")} />
                Variable amount
              </label>
              <label className="flex items-center gap-1.5">
                <input type="checkbox" {...form.register("isShared")} />
                Explicitly share with partner
              </label>
            </div>

            <Button type="submit" disabled={form.formState.isSubmitting}>
              {form.formState.isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
              Add recurring payment
            </Button>
          </form>
        </CardContent>
      </Card>

      <div className="space-y-3">
        {subscriptions.length === 0 ? (
          <Card>
            <CardContent className="py-8 text-center text-sm text-slate-500">
              No subscriptions or recurring payments added yet.
            </CardContent>
          </Card>
        ) : (
          subscriptions.map((sub) => (
            <Card key={sub.id}>
              <CardContent className="flex flex-col justify-between gap-3 pt-5 sm:flex-row sm:items-center">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold">{sub.name}</span>
                    <Badge variant={sub.status === "active" ? "shared" : "secondary"}>
                      {sub.status}
                    </Badge>
                    {!sub.is_shared && (
                      <Badge variant="private" className="gap-1">
                        <Lock className="h-3 w-3" /> Private
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-slate-500">
                    {sub.recurrence} · Next renewal: {formatDateIST(sub.next_renewal_date)} ·{" "}
                    <span className="font-semibold tabular-nums">
                      {formatPaiseToINR(sub.expected_amount_paise)}
                    </span>
                  </p>
                </div>

                {sub.status === "active" && (
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      disabled={busyId === sub.id}
                      onClick={() => handleAction(sub.id, "confirmed")}
                    >
                      <Check className="h-3.5 w-3.5" /> Confirm Paid
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busyId === sub.id}
                      onClick={() => handleAction(sub.id, "missed")}
                    >
                      <X className="h-3.5 w-3.5" /> Missed
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busyId === sub.id}
                      onClick={() => handleAction(sub.id, "cancelled")}
                    >
                      <Ban className="h-3.5 w-3.5" /> Cancel
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          ))
        )}
      </div>
    </div>
  );
}
