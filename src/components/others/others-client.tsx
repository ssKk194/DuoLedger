"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Layers,
  HandCoins,
  ArrowUpRight,
  ArrowDownLeft,
  ShoppingBag,
  Repeat,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  BellRing,
  ArrowRight,
  Trash2,
  Lock,
  Calendar,
} from "lucide-react";
import {
  createExternalLongTermPaymentAction,
  recordExternalLongTermRepaymentAction,
  deleteExternalLongTermPaymentAction,
  updateExternalLongTermDueDateAction,
} from "@/app/actions/others";
import { triggerLiveSync } from "@/components/layout/realtime-sync";
import { createTransactionAction } from "@/app/actions/ledger";
import { createOrderAction, createRecurringAction } from "@/app/actions/modules";
import {
  formatPaiseToINR,
  formatDateIST,
  getTodayISTInput,
  getNowISTInput,
  isWithinTwoDays,
} from "@/lib/format";
import {
  computeOverdueDailyInterest,
  getDueDateAlert,
} from "@/lib/due-date-alerts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import type { Database } from "@/types/database";

type AccountRow = Database["public"]["Tables"]["accounts"]["Row"];
type ExternalLtpRow =
  Database["public"]["Tables"]["external_long_term_payments"]["Row"];
type ExternalRepaymentRow =
  Database["public"]["Tables"]["external_long_term_repayments"]["Row"];

export interface ExternalLtpWithRepayments extends ExternalLtpRow {
  repayments: ExternalRepaymentRow[];
}

type OthersModule =
  | "long_term"
  | "expense"
  | "income"
  | "order"
  | "recurring";

const MODULES: Array<{
  id: OthersModule;
  label: string;
  desc: string;
  icon: typeof HandCoins;
  targetHref: string;
  targetLabel: string;
}> = [
  {
    id: "long_term",
    label: "Long-Term Payment (External)",
    desc: "Lend or borrow with someone outside this workspace",
    icon: HandCoins,
    targetHref: "/loans",
    targetLabel: "Long-Term Payments",
  },
  {
    id: "expense",
    label: "Pay Someone / Expense",
    desc: "Pay an outside person or expense & debit account",
    icon: ArrowUpRight,
    targetHref: "/transactions",
    targetLabel: "Transactions",
  },
  {
    id: "income",
    label: "Receive Money / Income",
    desc: "Money received from outside & credit account",
    icon: ArrowDownLeft,
    targetHref: "/transactions",
    targetLabel: "Transactions",
  },
  {
    id: "order",
    label: "Order / Purchase",
    desc: "Shopping or food order for/with someone else",
    icon: ShoppingBag,
    targetHref: "/orders",
    targetLabel: "Orders & Purchases",
  },
  {
    id: "recurring",
    label: "Subscription / Recurring",
    desc: "Schedule a recurring payment & track renewals",
    icon: Repeat,
    targetHref: "/recurring",
    targetLabel: "Recurring Payments",
  },
];

export function OthersClient({
  accounts,
  externalPayments,
}: {
  accounts: AccountRow[];
  externalPayments: ExternalLtpWithRepayments[];
}) {
  const activeAccounts = accounts.filter((a) => a.status === "active");
  const today = getTodayISTInput();
  const nowLocal = getNowISTInput();

  const [selectedModule, setSelectedModule] =
    useState<OthersModule>("long_term");
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [msg, setMsg] = useState<{
    type: "success" | "destructive";
    text: string;
  } | null>(null);

  // External Long-Term Payment state
  const [extPerson, setExtPerson] = useState("");
  const [extDirection, setExtDirection] = useState<"you_gave" | "you_received">(
    "you_gave"
  );
  const [extKind, setExtKind] = useState<
    "personal" | "temp_holding" | "purchase_advance" | "other_transfer"
  >("personal");
  const [extAmount, setExtAmount] = useState("");
  const [extDate, setExtDate] = useState(today);
  const [extDueDate, setExtDueDate] = useState("");
  const [showDuePicker, setShowDuePicker] = useState(false);
  const [extInterestType, setExtInterestType] = useState<
    "none" | "monthly" | "yearly"
  >("none");
  const [extInterestPct, setExtInterestPct] = useState("");
  const [extDesc, setExtDesc] = useState("");
  const [extAccountId, setExtAccountId] = useState(activeAccounts[0]?.id ?? "");
  const [extChannel, setExtChannel] = useState("upi");
  const [extVisibility, setExtVisibility] = useState<
    "private" | "shared_summary" | "fully_shared"
  >("private");

  // External Repayment state
  const [activeExtId, setActiveExtId] = useState<string | null>(null);
  const [repKind, setRepKind] = useState("flexible");
  const [repAmount, setRepAmount] = useState("");
  const [repAccountId, setRepAccountId] = useState(activeAccounts[0]?.id ?? "");
  const [repChannel, setRepChannel] = useState("upi");
  const [repNote, setRepNote] = useState("");

  // Expense / Income state
  const [editingDueExtId, setEditingDueExtId] = useState<string | null>(null);
  const [editingDueExtVal, setEditingDueExtVal] = useState("");
  const [savingExtDueDate, setSavingExtDueDate] = useState(false);

  const [txPerson, setTxPerson] = useState("");
  const [txAmount, setTxAmount] = useState("");
  const [txDesc, setTxDesc] = useState("");
  const [txCategory, setTxCategory] = useState("External Transfer");
  const [txAccountId, setTxAccountId] = useState(activeAccounts[0]?.id ?? "");
  const [txChannel, setTxChannel] = useState("upi");
  const [txOccurredAt, setTxOccurredAt] = useState(nowLocal);
  const [txVisibility, setTxVisibility] = useState<
    "private" | "shared_summary" | "fully_shared"
  >("private");

  // Order state
  const [orderType, setOrderType] = useState<
    "food_delivery" | "shopping" | "online_purchase"
  >("shopping");
  const [orderMerchant, setOrderMerchant] = useState("");
  const [orderPerson, setOrderPerson] = useState("");
  const [orderTotal, setOrderTotal] = useState("");
  const [orderItems, setOrderItems] = useState("");
  const [orderAccountId, setOrderAccountId] = useState(
    activeAccounts[0]?.id ?? ""
  );
  const [orderChannel, setOrderChannel] = useState("upi");

  // Recurring state
  const [recName, setRecName] = useState("");
  const [recCategory, setRecCategory] = useState("Subscriptions");
  const [recRecurrence, setRecRecurrence] = useState<
    "weekly" | "monthly" | "yearly" | "custom"
  >("monthly");
  const [recAmount, setRecAmount] = useState("");
  const [recNextDate, setRecNextDate] = useState(today);
  const [recAccountId, setRecAccountId] = useState(activeAccounts[0]?.id ?? "");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    setSubmitting(true);

    try {
      if (selectedModule === "long_term") {
        const res = await createExternalLongTermPaymentAction({
          externalPersonName: extPerson,
          direction: extDirection,
          kind: extKind,
          principalInr: extAmount,
          paymentDate: extDate,
          dueDate: extDueDate,
          interestType: extInterestType,
          interestRatePct: extInterestPct,
          description: extDesc,
          accountId: extAccountId,
          paymentChannel: extChannel,
          visibility: extVisibility,
        });
        if (res.ok) {
          setMsg({ type: "success", text: res.message ?? "Saved." });
          setExtPerson("");
          setExtAmount("");
          setExtDueDate("");
          setShowDuePicker(false);
          setExtInterestType("none");
          setExtInterestPct("");
          setExtDesc("");
        } else {
          setMsg({ type: "destructive", text: res.error });
        }
      } else if (selectedModule === "expense" || selectedModule === "income") {
        const res = await createTransactionAction({
          transactionType: selectedModule,
          accountId: txAccountId,
          destinationAccountId: "",
          paymentChannel: txChannel,
          amountInr: txAmount,
          occurredAt: txOccurredAt,
          category: txCategory || (selectedModule === "income" ? "Income" : "External"),
          merchantOrSource: txPerson,
          description: txDesc || `${selectedModule === "income" ? "From" : "To"} ${txPerson}`,
          note: txPerson ? `External person: ${txPerson}` : "",
          referenceNumber: "",
          visibility: txVisibility,
        });
        if (res.ok) {
          setMsg({
            type: "success",
            text: `Saved to Transactions & ${selectedModule === "income" ? "credited" : "debited"} your account.`,
          });
          setTxPerson("");
          setTxAmount("");
          setTxDesc("");
          setTxOccurredAt(getNowISTInput());
        } else {
          setMsg({ type: "destructive", text: res.error });
        }
      } else if (selectedModule === "order") {
        const res = await createOrderAction({
          orderType,
          merchantOrRestaurant: orderMerchant,
          orderDate: nowLocal,
          totalInr: orderTotal,
          itemsText: orderItems || orderMerchant,
          ordererName: orderPerson || "Me",
          consumerName: orderPerson || "External",
          accountId: orderAccountId,
          paymentChannel: orderChannel,
          recordTransaction: Boolean(orderAccountId),
          note: orderPerson ? `For/with ${orderPerson}` : "",
        });
        if (res.ok) {
          setMsg({
            type: "success",
            text: "Saved to Orders & Purchases (and Transactions if account selected).",
          });
          setOrderMerchant("");
          setOrderPerson("");
          setOrderTotal("");
          setOrderItems("");
        } else {
          setMsg({ type: "destructive", text: res.error });
        }
      } else if (selectedModule === "recurring") {
        const res = await createRecurringAction({
          name: recName,
          category: recCategory,
          recurrence: recRecurrence,
          expectedInr: recAmount,
          isVariableAmount: false,
          nextRenewalDate: recNextDate,
          accountId: recAccountId,
          paymentChannel: "upi",
          isShared: false,
          visibility: "private",
          note: "Added via Others",
        });
        if (res.ok) {
          setMsg({
            type: "success",
            text: "Saved to Recurring Payments.",
          });
          setRecName("");
          setRecAmount("");
        } else {
          setMsg({ type: "destructive", text: res.error });
        }
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRecordExternalRepayment(e: React.FormEvent) {
    e.preventDefault();
    if (!activeExtId) return;
    setMsg(null);
    setSubmitting(true);
    const res = await recordExternalLongTermRepaymentAction({
      externalPaymentId: activeExtId,
      repaymentKind: repKind,
      amountInr: repAmount,
      accountId: repAccountId,
      paymentChannel: repChannel,
      note: repNote,
    });
    setSubmitting(false);
    if (res.ok) {
      setMsg({ type: "success", text: res.message ?? "Updated." });
      setActiveExtId(null);
      setRepAmount("");
      setRepNote("");
    } else {
      setMsg({ type: "destructive", text: res.error });
    }
  }

  async function handleDeleteExternalPayment(item: ExternalLtpWithRepayments) {
    if (
      !window.confirm(
        `Delete "${item.external_person_name} — ${item.description}" (${formatPaiseToINR(item.principal_paise)}) and revert linked account changes?`
      )
    ) {
      return;
    }
    setMsg(null);
    setDeletingId(item.id);
    const res = await deleteExternalLongTermPaymentAction(item.id);
    setDeletingId(null);
    if (res.ok) {
      setMsg({ type: "success", text: res.message ?? "Deleted." });
    } else {
      setMsg({ type: "destructive", text: res.error });
    }
  }

  const activeModuleMeta = MODULES.find((m) => m.id === selectedModule)!;

  const dueAlerts = externalPayments
    .map((p) => ({
      item: p,
      alert: getDueDateAlert({
        dueDate: p.due_date,
        status: p.status,
        todayIST: today,
      }),
    }))
    .filter(
      (x): x is { item: ExternalLtpWithRepayments; alert: NonNullable<ReturnType<typeof getDueDateAlert>> } =>
        x.alert !== null
    )
    .sort((a, b) => a.alert.daysRemaining - b.alert.daysRemaining);

  return (
    <div className="space-y-6">
      {msg && <Alert variant={msg.type}>{msg.text}</Alert>}

      {/* Due Date Alerts for External Long-Term Payments */}
      {dueAlerts.length > 0 && (
        <div className="space-y-2">
          {dueAlerts.map(({ item, alert }) => (
            <Alert
              key={`ext-due-${item.id}`}
              variant={alert.level === "critical" ? "destructive" : "warning"}
              className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center"
            >
              <div className="flex items-start gap-2.5">
                {alert.level === "critical" ? (
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                ) : (
                  <BellRing className="mt-0.5 h-4 w-4 shrink-0" />
                )}
                <div>
                  <p className="text-sm font-semibold">
                    {alert.title}: {item.external_person_name} —{" "}
                    {item.description} ({formatPaiseToINR(item.outstanding_paise)})
                  </p>
                  <p className="text-xs opacity-90">{alert.message}</p>
                </div>
              </div>
              <Badge
                variant={alert.level === "critical" ? "destructive" : "warning"}
              >
                {alert.badge}
              </Badge>
            </Alert>
          ))}
        </div>
      )}

      {/* Step 1: Pick Any Section / Feature */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Layers className="h-4 w-4" />
            Others — Flexible Entry &amp; External People
          </CardTitle>
          <CardDescription>
            Record payments with people outside this workspace or create any
            flexible entry. Everything saved here also syncs to your accounts
            and appears in its original section.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div>
            <Label className="mb-2 block text-xs uppercase tracking-wider text-slate-500">
              1. Select what you want to record
            </Label>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
              {MODULES.map((m) => {
                const Icon = m.icon;
                const active = selectedModule === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setSelectedModule(m.id);
                      setMsg(null);
                    }}
                    className={`flex flex-col items-start gap-1 rounded-xl border p-3 text-left transition-all ${
                      active
                        ? "border-slate-900 bg-slate-900/5 ring-1 ring-slate-900 dark:border-slate-100 dark:bg-slate-100/10 dark:ring-slate-100"
                        : "border-slate-200 hover:border-slate-300 dark:border-slate-800 dark:hover:border-slate-700"
                    }`}
                  >
                    <Icon className="h-4 w-4 text-slate-700 dark:text-slate-300" />
                    <span className="text-xs font-semibold">{m.label}</span>
                    <span className="text-[11px] text-slate-500">
                      {m.desc}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Step 2: Dynamic Form */}
          <form
            onSubmit={handleSubmit}
            className="space-y-4 rounded-xl border border-slate-200 p-4 dark:border-slate-800"
          >
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold">
                2. {activeModuleMeta.label} Details
              </p>
              <Link
                href={activeModuleMeta.targetHref}
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 underline hover:text-slate-900 dark:text-slate-400"
              >
                Also saved in {activeModuleMeta.targetLabel}
                <ArrowRight className="h-3 w-3" />
              </Link>
            </div>

            {selectedModule === "long_term" && (
              <>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="space-y-1.5">
                    <Label>Direction</Label>
                    <select
                      value={extDirection}
                      onChange={(e) =>
                        setExtDirection(
                          e.target.value as "you_gave" | "you_received"
                        )
                      }
                      className="flex h-9 w-full rounded-lg border border-slate-200 bg-white px-3 py-1 text-sm dark:border-slate-800 dark:bg-slate-950"
                    >
                      <option value="you_gave">
                        You paid / lent to external person (debit)
                      </option>
                      <option value="you_received">
                        External person paid / lent to you (credit)
                      </option>
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <Label>External person name</Label>
                    <Input
                      value={extPerson}
                      onChange={(e) => setExtPerson(e.target.value)}
                      placeholder="e.g. Rahul, Uncle, Friend..."
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Kind</Label>
                    <select
                      value={extKind}
                      onChange={(e) =>
                        setExtKind(
                          e.target.value as
                            | "personal"
                            | "temp_holding"
                            | "purchase_advance"
                            | "other_transfer"
                        )
                      }
                      className="flex h-9 w-full rounded-lg border border-slate-200 bg-white px-3 py-1 text-sm dark:border-slate-800 dark:bg-slate-950"
                    >
                      <option value="personal">Personal</option>
                      <option value="temp_holding">
                        Temporary Money Holding
                      </option>
                      <option value="purchase_advance">Purchase Advance</option>
                      <option value="other_transfer">Other Transfer</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                  <div className="space-y-1.5">
                    <Label>Amount (₹)</Label>
                    <Input
                      value={extAmount}
                      onChange={(e) => setExtAmount(e.target.value)}
                      placeholder="1000.00"
                      required
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3 sm:col-span-2">
                    <div className="space-y-1.5">
                      <Label>Payment date</Label>
                      <Input
                        type="date"
                        max={today}
                        value={extDate}
                        onChange={(e) => setExtDate(e.target.value)}
                        required
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Due date (optional)</Label>
                    {showDuePicker || extDueDate ? (
                      <div className="flex items-center gap-1.5">
                        <Input
                          type="date"
                          value={extDueDate}
                          onChange={(e) => setExtDueDate(e.target.value)}
                        />
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setExtDueDate("");
                            setShowDuePicker(false);
                          }}
                        >
                          Clear
                        </Button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setShowDuePicker(true);
                          setExtDueDate(today);
                        }}
                        className="flex h-9 w-full items-center justify-between rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-400 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-950"
                      >
                        <span></span>
                        <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                          Set now
                        </span>
                      </button>
                    )}
                    <p className="text-[11px] text-slate-500">
                      If set, +0.1% daily overdue interest applies automatically
                      after the due date.
                    </p>
                  </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label>Interest</Label>
                    <select
                      value={extInterestType}
                      onChange={(e) =>
                        setExtInterestType(
                          e.target.value as "none" | "monthly" | "yearly"
                        )
                      }
                      className="flex h-9 w-full rounded-lg border border-slate-200 bg-white px-3 py-1 text-sm dark:border-slate-800 dark:bg-slate-950"
                    >
                      <option value="none">No interest</option>
                      <option value="monthly">Monthly (%)</option>
                      <option value="yearly">Yearly (%)</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                  {extInterestType !== "none" && (
                    <div className="space-y-1.5">
                      <Label>
                        {extInterestType === "monthly"
                          ? "Monthly Rate (%)"
                          : "Yearly Rate (%)"}
                      </Label>
                      <Input
                        value={extInterestPct}
                        onChange={(e) => setExtInterestPct(e.target.value)}
                        placeholder="e.g. 2.0"
                      />
                    </div>
                  )}
                  <div className="space-y-1.5">
                    <Label>Description</Label>
                    <Input
                      value={extDesc}
                      onChange={(e) => setExtDesc(e.target.value)}
                      placeholder="Purpose or note..."
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>
                      {extDirection === "you_gave"
                        ? "From your account (debit)"
                        : "To your account (credit)"}
                    </Label>
                    <select
                      value={extAccountId}
                      onChange={(e) => setExtAccountId(e.target.value)}
                      className="flex h-9 w-full rounded-lg border border-slate-200 bg-white px-3 py-1 text-sm dark:border-slate-800 dark:bg-slate-950"
                    >
                      <option value="">No account adjustment</option>
                      {activeAccounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.nickname || a.account_name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <Label>Payment channel</Label>
                    <select
                      value={extChannel}
                      onChange={(e) => setExtChannel(e.target.value)}
                      className="flex h-9 w-full rounded-lg border border-slate-200 bg-white px-3 py-1 text-sm dark:border-slate-800 dark:bg-slate-950"
                    >
                      <option value="upi">UPI</option>
                      <option value="phonepe">PhonePe</option>
                      <option value="bhim">BHIM</option>
                      <option value="samsung_pay">Samsung Pay</option>
                      <option value="whatsapp_pay">WhatsApp Pay</option>
                      <option value="debit_card">Debit Card</option>
                      <option value="netbanking">NetBanking</option>
                      <option value="cash">Cash</option>
                      <option value="other">Other</option>
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <Label>Visibility</Label>
                    <select
                      value={extVisibility}
                      onChange={(e) =>
                        setExtVisibility(
                          e.target.value as
                            | "private"
                            | "shared_summary"
                            | "fully_shared"
                        )
                      }
                      className="flex h-9 w-full rounded-lg border border-slate-200 bg-white px-3 py-1 text-sm dark:border-slate-800 dark:bg-slate-950"
                    >
                      <option value="private">Private (only you)</option>
                      <option value="shared_summary">Shared Summary</option>
                      <option value="fully_shared">Fully Shared</option>
                    </select>
                  </div>
                </div>
              </>
            )}

            {(selectedModule === "expense" || selectedModule === "income") && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label>
                    {selectedModule === "income"
                      ? "Received from (person/source)"
                      : "Paid to (person/merchant)"}
                  </Label>
                  <Input
                    value={txPerson}
                    onChange={(e) => setTxPerson(e.target.value)}
                    placeholder="Name..."
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Amount (₹)</Label>
                  <Input
                    value={txAmount}
                    onChange={(e) => setTxAmount(e.target.value)}
                    placeholder="500.00"
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Description</Label>
                  <Input
                    value={txDesc}
                    onChange={(e) => setTxDesc(e.target.value)}
                    placeholder="What was this for?"
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>
                    {selectedModule === "income"
                      ? "Credit to account"
                      : "Debit from account"}
                  </Label>
                  <select
                    value={txAccountId}
                    onChange={(e) => setTxAccountId(e.target.value)}
                    className="flex h-9 w-full rounded-lg border border-slate-200 bg-white px-3 py-1 text-sm dark:border-slate-800 dark:bg-slate-950"
                  >
                    {activeAccounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.nickname || a.account_name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label>Category</Label>
                  <Input
                    value={txCategory}
                    onChange={(e) => setTxCategory(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Payment channel</Label>
                  <select
                    value={txChannel}
                    onChange={(e) => setTxChannel(e.target.value)}
                    className="flex h-9 w-full rounded-lg border border-slate-200 bg-white px-3 py-1 text-sm dark:border-slate-800 dark:bg-slate-950"
                  >
                    <option value="upi">UPI</option>
                    <option value="cash">Cash</option>
                    <option value="netbanking">NetBanking</option>
                    <option value="debit_card">Debit Card</option>
                    <option value="other">Other</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label>Date &amp; Time (IST)</Label>
                  <Input
                    type="datetime-local"
                    max={nowLocal}
                    value={txOccurredAt}
                    onChange={(e) => setTxOccurredAt(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Visibility</Label>
                  <select
                    value={txVisibility}
                    onChange={(e) =>
                      setTxVisibility(
                        e.target.value as
                          | "private"
                          | "shared_summary"
                          | "fully_shared"
                      )
                    }
                    className="flex h-9 w-full rounded-lg border border-slate-200 bg-white px-3 py-1 text-sm dark:border-slate-800 dark:bg-slate-950"
                  >
                    <option value="private">Private</option>
                    <option value="shared_summary">Shared Summary</option>
                    <option value="fully_shared">Fully Shared</option>
                  </select>
                </div>
              </div>
            )}

            {selectedModule === "order" && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label>Order type</Label>
                  <select
                    value={orderType}
                    onChange={(e) =>
                      setOrderType(
                        e.target.value as
                          | "food_delivery"
                          | "shopping"
                          | "online_purchase"
                      )
                    }
                    className="flex h-9 w-full rounded-lg border border-slate-200 bg-white px-3 py-1 text-sm dark:border-slate-800 dark:bg-slate-950"
                  >
                    <option value="shopping">Shopping</option>
                    <option value="food_delivery">Food Delivery</option>
                    <option value="online_purchase">Online Purchase</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label>Merchant / Restaurant</Label>
                  <Input
                    value={orderMerchant}
                    onChange={(e) => setOrderMerchant(e.target.value)}
                    placeholder="Amazon, Swiggy..."
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>For / With external person</Label>
                  <Input
                    value={orderPerson}
                    onChange={(e) => setOrderPerson(e.target.value)}
                    placeholder="Friend name..."
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Total (₹)</Label>
                  <Input
                    value={orderTotal}
                    onChange={(e) => setOrderTotal(e.target.value)}
                    placeholder="450.00"
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Items</Label>
                  <Input
                    value={orderItems}
                    onChange={(e) => setOrderItems(e.target.value)}
                    placeholder="Item - 450"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Debit from account</Label>
                  <select
                    value={orderAccountId}
                    onChange={(e) => setOrderAccountId(e.target.value)}
                    className="flex h-9 w-full rounded-lg border border-slate-200 bg-white px-3 py-1 text-sm dark:border-slate-800 dark:bg-slate-950"
                  >
                    <option value="">No account deduction</option>
                    {activeAccounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.nickname || a.account_name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label>Payment channel</Label>
                  <select
                    value={orderChannel}
                    onChange={(e) => setOrderChannel(e.target.value)}
                    className="flex h-9 w-full rounded-lg border border-slate-200 bg-white px-3 py-1 text-sm dark:border-slate-800 dark:bg-slate-950"
                  >
                    <option value="upi">UPI</option>
                    <option value="debit_card">Debit Card</option>
                    <option value="cash">Cash</option>
                    <option value="other">Other</option>
                  </select>
                </div>
              </div>
            )}

            {selectedModule === "recurring" && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label>Name</Label>
                  <Input
                    value={recName}
                    onChange={(e) => setRecName(e.target.value)}
                    placeholder="Netflix, Gym, Tuition..."
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Category</Label>
                  <Input
                    value={recCategory}
                    onChange={(e) => setRecCategory(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Recurrence</Label>
                  <select
                    value={recRecurrence}
                    onChange={(e) =>
                      setRecRecurrence(
                        e.target.value as
                          | "weekly"
                          | "monthly"
                          | "yearly"
                          | "custom"
                      )
                    }
                    className="flex h-9 w-full rounded-lg border border-slate-200 bg-white px-3 py-1 text-sm dark:border-slate-800 dark:bg-slate-950"
                  >
                    <option value="weekly">Weekly</option>
                    <option value="monthly">Monthly</option>
                    <option value="yearly">Yearly</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label>Expected Amount (₹)</Label>
                  <Input
                    value={recAmount}
                    onChange={(e) => setRecAmount(e.target.value)}
                    placeholder="199.00"
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Next Renewal Date</Label>
                  <Input
                    type="date"
                    value={recNextDate}
                    onChange={(e) => setRecNextDate(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Default Account</Label>
                  <select
                    value={recAccountId}
                    onChange={(e) => setRecAccountId(e.target.value)}
                    className="flex h-9 w-full rounded-lg border border-slate-200 bg-white px-3 py-1 text-sm dark:border-slate-800 dark:bg-slate-950"
                  >
                    <option value="">None</option>
                    {activeAccounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.nickname || a.account_name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            <Button type="submit" disabled={submitting}>
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              Save to {activeModuleMeta.targetLabel} &amp; Sync Account
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* External Long-Term Payments List */}
      <div className="space-y-4">
        <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-300">
          External Person Long-Term Payments ({externalPayments.length})
        </h3>
        {externalPayments.length === 0 ? (
          <Card>
            <CardContent className="py-8 text-center text-sm text-slate-500">
              No external long-term payments recorded yet.
            </CardContent>
          </Card>
        ) : (
          externalPayments.map((item) => {
            const isOpen =
              item.status === "active" || item.status === "partially_repaid";
            const dueAlert = getDueDateAlert({
              dueDate: item.due_date,
              status: item.status,
              todayIST: today,
            });
            const overdueInterest = computeOverdueDailyInterest({
              outstandingPaise: item.outstanding_paise,
              principalPaise: item.principal_paise,
              repayments: item.repayments,
              dueDate: item.due_date,
              overdueInterestSettledUntil: item.overdue_interest_settled_until,
              status: item.status,
              todayIST: today,
            });
            return (
              <Card key={item.id}>
                <CardHeader className="flex flex-col justify-between gap-2 pb-3 sm:flex-row sm:items-center">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <CardTitle className="text-base">
                        {item.external_person_name} — {item.description}
                      </CardTitle>
                      <Badge
                        variant={
                          item.status === "repaid" || item.status === "waived"
                            ? "shared"
                            : "warning"
                        }
                      >
                        {item.status.replace("_", " ")}
                      </Badge>
                      {item.interest_type !== "none" &&
                        item.interest_rate_bps > 0 && (
                          <Badge variant="private">
                            {(item.interest_rate_bps / 100)
                              .toFixed(2)
                              .replace(/\.00$/, "")}
                            % {item.interest_type}
                          </Badge>
                        )}
                      {dueAlert && (
                        <Badge
                          variant={
                            dueAlert.level === "critical"
                              ? "destructive"
                              : "warning"
                          }
                        >
                          {dueAlert.badge}
                        </Badge>
                      )}
                      {overdueInterest.accruedOverdueInterestPaise > 0 && (
                        <Badge variant="destructive">
                          +0.1%/day overdue (+
                          {formatPaiseToINR(
                            overdueInterest.accruedOverdueInterestPaise
                          )}
                          )
                        </Badge>
                      )}
                    </div>
                    <CardDescription className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
                      <span>
                        {item.direction === "you_gave"
                          ? `You paid/lent to ${item.external_person_name}`
                          : `${item.external_person_name} paid/lent to you`}{" "}
                        · {formatDateIST(item.payment_date)}
                      </span>
                      <span className="font-medium text-slate-700 dark:text-slate-200">
                        ·{" "}
                        {item.due_date
                          ? `Due ${formatDateIST(item.due_date)}`
                          : "Due date: Not set"}
                      </span>
                      {isOpen &&
                        item.direction === "you_gave" &&
                        editingDueExtId !== item.id && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingDueExtId(item.id);
                              setEditingDueExtVal(item.due_date ?? "");
                            }}
                            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-slate-600 underline-offset-2 hover:bg-slate-100 hover:text-slate-900 hover:underline dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
                          >
                            <Calendar className="h-3 w-3" />
                            {item.due_date ? "Edit" : "Set due date"}
                          </button>
                        )}
                    </CardDescription>
                  </div>
                  <div className="text-left sm:text-right">
                    <p className="text-xs text-slate-500">Outstanding</p>
                    <p className="text-lg font-semibold tabular-nums">
                      {formatPaiseToINR(
                        overdueInterest.totalPayableWithOverdueInterestPaise
                      )}
                      <span className="ml-1 text-xs font-normal text-slate-400">
                        / {formatPaiseToINR(item.principal_paise)}
                      </span>
                    </p>
                    {overdueInterest.accruedOverdueInterestPaise > 0 && (
                      <p className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
                        Base {formatPaiseToINR(item.outstanding_paise)} +{" "}
                        {formatPaiseToINR(
                          overdueInterest.accruedOverdueInterestPaise
                        )}{" "}
                        ({overdueInterest.overdueDays}d × 0.1%/day)
                      </p>
                    )}
                  </div>
                </CardHeader>

                <CardContent className="space-y-3">
                  {overdueInterest.accruedOverdueInterestPaise > 0 ? (
                    <div className="rounded-lg border border-rose-200 bg-rose-50/80 px-3 py-2 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-200">
                      <span className="font-semibold">
                        Overdue by {overdueInterest.overdueDays} day
                        {overdueInterest.overdueDays === 1 ? "" : "s"}:
                      </span>{" "}
                      0.1% daily overdue interest (+
                      {formatPaiseToINR(overdueInterest.dailyInterestPaise)}
                      /day, total +
                      {formatPaiseToINR(
                        overdueInterest.accruedOverdueInterestPaise
                      )}
                      ) is added to base{" "}
                      {formatPaiseToINR(item.outstanding_paise)} ={" "}
                      <span className="font-semibold">
                        {formatPaiseToINR(
                          overdueInterest.totalPayableWithOverdueInterestPaise
                        )}{" "}
                        payable
                      </span>
                      .
                    </div>
                  ) : (
                    isOpen &&
                    item.due_date && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Due {formatDateIST(item.due_date)} · Note: +0.1% daily
                        overdue interest applies automatically if unpaid after
                        the due date.
                      </p>
                    )
                  )}

                  {item.repayments.length > 0 && (
                    <div className="space-y-1.5 rounded-lg bg-slate-50 p-3 text-xs dark:bg-slate-900">
                      <p className="font-semibold text-slate-600 dark:text-slate-300">
                        Instalment &amp; Waiver History
                      </p>
                      {item.repayments.map((rep) => (
                        <div
                          key={rep.id}
                          className="flex items-center justify-between"
                        >
                          <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400">
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                            {rep.repayment_kind === "waiver"
                              ? "Waiver"
                              : `${rep.repayment_kind.replace("_", " ")} payment`}
                            {rep.note ? ` — ${rep.note}` : ""}
                          </span>
                          <span className="font-medium tabular-nums">
                            {formatPaiseToINR(rep.amount_paise)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {activeExtId !== item.id && (
                    <div className="flex flex-wrap items-center gap-2">
                      {isOpen && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setActiveExtId(item.id);
                            setRepKind("flexible");
                            setRepAmount(
                              (
                                overdueInterest.totalPayableWithOverdueInterestPaise /
                                100
                              ).toFixed(2)
                            );
                            setRepAccountId(activeAccounts[0]?.id ?? "");
                            setRepChannel("upi");
                            setRepNote("");
                          }}
                        >
                          {item.direction === "you_gave"
                            ? "Record payment received or waiver"
                            : "Record payment back or waiver"}
                        </Button>
                      )}
                      {isOpen &&
                        item.direction === "you_gave" &&
                        editingDueExtId !== item.id && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              setEditingDueExtId(item.id);
                              setEditingDueExtVal(item.due_date ?? "");
                            }}
                          >
                            <Calendar className="h-3.5 w-3.5" />
                            {item.due_date ? "Edit due date" : "Set due date"}
                          </Button>
                        )}
                      {isWithinTwoDays(item.created_at) ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={deletingId === item.id}
                          onClick={() => handleDeleteExternalPayment(item)}
                          className="text-rose-600 hover:bg-rose-50 hover:text-rose-700 dark:hover:bg-rose-950/40"
                          title="Delete entry (within 48 hours)"
                        >
                          {deletingId === item.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="h-3.5 w-3.5" />
                          )}
                          Delete
                        </Button>
                      ) : (
                        <Badge variant="secondary" className="gap-1">
                          <Lock className="h-3 w-3" />
                          Locked (&gt;48h)
                        </Badge>
                      )}
                    </div>
                  )}

                  {activeExtId !== item.id &&
                    item.direction === "you_gave" &&
                    editingDueExtId === item.id && (
                      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-slate-900/60">
                        <Label
                          htmlFor={`ext-edit-due-${item.id}`}
                          className="text-xs"
                        >
                          Due date:
                        </Label>
                        <Input
                          id={`ext-edit-due-${item.id}`}
                          type="date"
                          value={editingDueExtVal}
                          onChange={(e) => setEditingDueExtVal(e.target.value)}
                          className="h-8 w-40 text-xs"
                        />
                        <Button
                          size="sm"
                          disabled={savingExtDueDate}
                          onClick={async () => {
                            setMsg(null);
                            setSavingExtDueDate(true);
                            const res =
                              await updateExternalLongTermDueDateAction(
                                item.id,
                                editingDueExtVal || null
                              );
                            if (res.ok) {
                              triggerLiveSync();
                              setMsg({
                                type: "success",
                                text: res.message ?? "Due date updated.",
                              });
                              setEditingDueExtId(null);
                            } else {
                              setMsg({
                                type: "destructive",
                                text: res.error ?? "Failed to update due date.",
                              });
                            }
                            setSavingExtDueDate(false);
                          }}
                        >
                          {savingExtDueDate && (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          )}
                          Save
                        </Button>
                        {item.due_date && (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={savingExtDueDate}
                            onClick={async () => {
                              setMsg(null);
                              setSavingExtDueDate(true);
                              const res =
                                await updateExternalLongTermDueDateAction(
                                  item.id,
                                  null
                                );
                              if (res.ok) {
                                triggerLiveSync();
                                setMsg({
                                  type: "success",
                                  text: res.message ?? "Due date cleared.",
                                });
                                setEditingDueExtId(null);
                              } else {
                                setMsg({
                                  type: "destructive",
                                  text:
                                    res.error ?? "Failed to clear due date.",
                                });
                              }
                              setSavingExtDueDate(false);
                            }}
                          >
                            Clear
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={savingExtDueDate}
                          onClick={() => setEditingDueExtId(null)}
                        >
                          Cancel
                        </Button>
                      </div>
                    )}

                  {activeExtId === item.id && (
                    <form
                      onSubmit={handleRecordExternalRepayment}
                      className="space-y-3 rounded-lg border border-slate-200 p-3 dark:border-slate-800"
                    >
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        <div className="space-y-1">
                          <Label>Payment type</Label>
                          <select
                            value={repKind}
                            onChange={(e) => setRepKind(e.target.value)}
                            className="flex h-9 w-full rounded-lg border border-slate-200 bg-white px-3 py-1 text-sm dark:border-slate-800 dark:bg-slate-950"
                          >
                            <option value="quick">Quick Payment</option>
                            <option value="full">Full Payment</option>
                            <option value="instalment">Instalment</option>
                            <option value="flexible">Flexible</option>
                            <option value="long_term">Long-term</option>
                            <option value="waiver">Waiver</option>
                          </select>
                        </div>
                        <div className="space-y-1">
                          <Label>Amount (₹)</Label>
                          <Input
                            value={repAmount}
                            onChange={(e) => setRepAmount(e.target.value)}
                            required
                          />
                        </div>
                        <div className="space-y-1">
                          <Label>Note (optional)</Label>
                          <Input
                            value={repNote}
                            onChange={(e) => setRepNote(e.target.value)}
                            placeholder="UPI ref..."
                          />
                        </div>
                      </div>

                      {repKind !== "waiver" && (
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          <div className="space-y-1">
                            <Label>
                              {item.direction === "you_gave"
                                ? "Credit to your account"
                                : "Debit from your account"}
                            </Label>
                            <select
                              value={repAccountId}
                              onChange={(e) => setRepAccountId(e.target.value)}
                              className="flex h-9 w-full rounded-lg border border-slate-200 bg-white px-3 py-1 text-sm dark:border-slate-800 dark:bg-slate-950"
                            >
                              <option value="">No account adjustment</option>
                              {activeAccounts.map((a) => (
                                <option key={a.id} value={a.id}>
                                  {a.nickname || a.account_name}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="space-y-1">
                            <Label>Payment channel</Label>
                            <select
                              value={repChannel}
                              onChange={(e) => setRepChannel(e.target.value)}
                              className="flex h-9 w-full rounded-lg border border-slate-200 bg-white px-3 py-1 text-sm dark:border-slate-800 dark:bg-slate-950"
                            >
                              <option value="upi">UPI</option>
                              <option value="cash">Cash</option>
                              <option value="netbanking">NetBanking</option>
                              <option value="other">Other</option>
                            </select>
                          </div>
                        </div>
                      )}

                      <div className="flex items-center gap-2">
                        <Button type="submit" size="sm" disabled={submitting}>
                          {submitting && (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          )}
                          Confirm
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => setActiveExtId(null)}
                        >
                          Cancel
                        </Button>
                      </div>
                    </form>
                  )}
                </CardContent>
              </Card>
            );
          })
        )}
      </div>
    </div>
  );
}
