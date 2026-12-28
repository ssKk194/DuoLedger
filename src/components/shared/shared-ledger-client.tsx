"use client";

import { useState, useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  Users,
  Check,
  X,
  Loader2,
  ArrowRightLeft,
  Clock,
  Trash2,
  Lock,
} from "lucide-react";
import {
  createSharedExpenseSchema,
  createSettlementSchema,
} from "@/lib/validators/ledger";
import {
  createSharedExpenseAction,
  reviewSharedTransactionAction,
  createSettlementAction,
  requestSharedTransactionDeleteAction,
  reviewSharedTransactionDeleteAction,
} from "@/app/actions/ledger";
import {
  computeNetSharedBalancePaise,
  computeDirectAccountBreakdown,
} from "@/lib/ledger/math";
import {
  formatPaiseToINR,
  formatDateTimeIST,
  isWithinTwoDays,
  getNowISTInput,
} from "@/lib/format";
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
import type { Database, UpiEntry } from "@/types/database";
import { UpiPaymentHelper } from "@/components/shared/upi-payment-helper";
import { LedgerAssistant } from "@/components/shared/ledger-assistant";
import { triggerLiveSync } from "@/components/layout/realtime-sync";
import type { z } from "zod";

type AccountRow = Database["public"]["Tables"]["accounts"]["Row"];
type DebitCardRow = Database["public"]["Tables"]["debit_cards"]["Row"];
type TransactionRow = Database["public"]["Tables"]["transactions"]["Row"];
type SplitRow = Database["public"]["Tables"]["transaction_splits"]["Row"];

type SharedExpenseInput = z.input<typeof createSharedExpenseSchema>;
type SettlementInput = z.input<typeof createSettlementSchema>;

export interface SharedTransactionWithSplits extends TransactionRow {
  splits: SplitRow[];
}

export function SharedLedgerClient({
  currentUserId,
  currentUserName,
  partnerId,
  partnerName,
  partnerUpis,
  accounts,
  debitCards,
  partnerAccounts,
  sharedTransactions,
}: {
  currentUserId: string;
  currentUserName: string;
  partnerId: string | null;
  partnerName: string | null;
  partnerUpis: UpiEntry[];
  accounts: AccountRow[];
  debitCards: DebitCardRow[];
  partnerAccounts: Array<{ id: string; label: string; account_kind: string }>;
  sharedTransactions: SharedTransactionWithSplits[];
}) {
  const [msg, setMsg] = useState<{
    type: "success" | "destructive";
    text: string;
  } | null>(null);
  const [expenseFeedback, setExpenseFeedback] = useState<{
    type: "success" | "destructive";
    text: string;
  } | null>(null);
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [selectedPayAccount, setSelectedPayAccount] = useState<{
    accountId: string | null;
    amountPaise: number;
    label: string;
  } | null>(null);
  const activeAccounts = accounts.filter((a) => a.status === "active");
  const [plannedFromAccountId, setPlannedFromAccountId] = useState<string>(
    activeAccounts[0]?.id ?? ""
  );
  const [awaitingPayConfirm, setAwaitingPayConfirm] = useState(false);
  const [changingPayAccount, setChangingPayAccount] = useState(false);
  const [confirmingPay, setConfirmingPay] = useState(false);
  const [assistantQuestion, setAssistantQuestion] = useState<{
    text: string;
    key: number;
  } | null>(null);
  const [approvalAccountByTx, setApprovalAccountByTx] = useState<
    Record<string, string>
  >({});

  const nowLocal = getNowISTInput();

  const expenseForm = useForm<SharedExpenseInput>({
    resolver: zodResolver(createSharedExpenseSchema),
    defaultValues: {
      actualPayerId: currentUserId,
      accountId: accounts[0]?.id ?? "",
      paymentChannel: "upi",
      amountInr: "",
      occurredAt: nowLocal,
      category: "Food & Groceries",
      merchantOrSource: "",
      description: "",
      note: "",
      splitMode: "equal",
      payerExactInr: "",
      payerPercentage: "50",
    },
  });

  const settlementForm = useForm<SettlementInput>({
    resolver: zodResolver(createSettlementSchema),
    defaultValues: {
      payerId: currentUserId,
      accountId: accounts[0]?.id ?? "",
      destinationAccountId: partnerAccounts[0]?.id ?? "",
      paymentChannel: "upi",
      amountInr: "",
      description: "Shared ledger settlement",
      referenceNumber: "",
    },
  });

  const splitMode = expenseForm.watch("splitMode");
  const actualPayerId = expenseForm.watch("actualPayerId");
  const isSelfPayer = actualPayerId === currentUserId;
  const selectedSharedAccountId = expenseForm.watch("accountId");
  const sharedChannelVal = expenseForm.watch("paymentChannel");
  const linkedSharedCards = isSelfPayer
    ? debitCards.filter((c) => c.account_id === selectedSharedAccountId)
    : [];
  const hasLinkedSharedCard = linkedSharedCards.length > 0;

  useEffect(() => {
    if (!hasLinkedSharedCard && sharedChannelVal === "debit_card") {
      expenseForm.setValue("paymentChannel", "upi");
    }
  }, [hasLinkedSharedCard, sharedChannelVal, expenseForm]);

  const settlePayerId = settlementForm.watch("payerId");
  const isSelfSettlementPayer = settlePayerId === currentUserId;

  const netBalancePaise = partnerId
    ? computeNetSharedBalancePaise(sharedTransactions, currentUserId, partnerId)
    : 0;

  const toPayByPartnerAccount = partnerId
    ? computeDirectAccountBreakdown({
        transactions: sharedTransactions,
        creditorId: partnerId,
        debtorId: currentUserId,
        creditorAccounts: partnerAccounts,
      }).accounts
    : [];

  const toReceiveByMyAccount = partnerId
    ? computeDirectAccountBreakdown({
        transactions: sharedTransactions,
        creditorId: currentUserId,
        debtorId: partnerId,
        creditorAccounts: accounts.map((a) => ({
          id: a.id,
          label: a.nickname || a.account_name,
        })),
      }).accounts
    : [];

  const pendingForReview = sharedTransactions.filter(
    (t) => t.status === "pending_review"
  );
  const pendingDeleteRequests = sharedTransactions.filter(
    (t) => Boolean(t.delete_requested_by)
  );

  async function onCreateSharedExpense(values: SharedExpenseInput) {
    setMsg(null);
    setExpenseFeedback(null);
    try {
      const cleanedValues: SharedExpenseInput = {
        ...values,
        amountInr: values.amountInr.replace(/[₹,\s]/g, ""),
        payerExactInr: values.payerExactInr
          ? values.payerExactInr.replace(/[₹,\s]/g, "")
          : values.payerExactInr,
      };
      const res = await createSharedExpenseAction(cleanedValues);
      if (res.ok) {
        triggerLiveSync();
        const text = res.message ?? "Shared expense saved.";
        setMsg({ type: "success", text });
        setExpenseFeedback({ type: "success", text });
        expenseForm.reset({
          ...expenseForm.getValues(),
          amountInr: "",
          occurredAt: getNowISTInput(),
          merchantOrSource: "",
          description: "",
          note: "",
          payerExactInr: "",
        });
      } else {
        setMsg({ type: "destructive", text: res.error });
        setExpenseFeedback({ type: "destructive", text: res.error });
      }
    } catch (err) {
      const text =
        err instanceof Error ? err.message : "Failed to record shared expense.";
      setMsg({ type: "destructive", text });
      setExpenseFeedback({ type: "destructive", text });
    }
  }

  function onInvalidSharedExpense(
    errors: Partial<Record<keyof SharedExpenseInput, { message?: string }>>
  ) {
    const firstMsg =
      Object.values(errors).find((e) => e?.message)?.message ??
      "Please check all required shared expense fields.";
    setExpenseFeedback({ type: "destructive", text: firstMsg });
    setMsg({ type: "destructive", text: firstMsg });
  }

  async function onCreateSettlement(values: SettlementInput) {
    setMsg(null);
    const res = await createSettlementAction(values);
    if (res.ok) {
      triggerLiveSync();
      setMsg({ type: "success", text: res.message ?? "Settlement recorded." });
      settlementForm.reset({
        ...settlementForm.getValues(),
        amountInr: "",
        referenceNumber: "",
      });
    } else {
      setMsg({ type: "destructive", text: res.error });
    }
  }

  async function handleReview(
    txId: string,
    decision: "approved" | "rejected",
    accountId?: string | null
  ) {
    setMsg(null);
    setReviewingId(txId);
    const res = await reviewSharedTransactionAction(
      txId,
      decision,
      "",
      accountId
    );
    if (res.ok) {
      triggerLiveSync();
      setMsg({ type: "success", text: res.message ?? `Marked ${decision}.` });
    } else {
      setMsg({ type: "destructive", text: res.error });
    }
    setReviewingId(null);
  }

  async function handleRequestDelete(tx: SharedTransactionWithSplits) {
    const needsPartnerApproval = tx.status === "approved";
    const confirmed = window.confirm(
      needsPartnerApproval
        ? `Request to delete "${tx.description}"? ${partnerName} will need to approve this deletion.`
        : `Delete unapproved entry "${tx.description}" immediately?`
    );
    if (!confirmed) return;

    setMsg(null);
    setReviewingId(tx.id);
    const res = await requestSharedTransactionDeleteAction(tx.id);
    if (res.ok) {
      triggerLiveSync();
      setMsg({ type: "success", text: res.message ?? "Updated." });
    } else {
      setMsg({ type: "destructive", text: res.error });
    }
    setReviewingId(null);
  }

  async function handleReviewDelete(txId: string, approve: boolean) {
    setMsg(null);
    setReviewingId(txId);
    const res = await reviewSharedTransactionDeleteAction(txId, approve);
    if (res.ok) {
      triggerLiveSync();
      setMsg({ type: "success", text: res.message ?? "Updated." });
    } else {
      setMsg({ type: "destructive", text: res.error });
    }
    setReviewingId(null);
  }

  if (!partnerId || !partnerName) {
    return (
      <Alert variant="warning">
        Connect your partner in <strong>Settings &amp; Security</strong> before
        recording shared expenses or settlements.
      </Alert>
    );
  }

  return (
    <div className="space-y-6">
      {msg && <Alert variant={msg.type}>{msg.text}</Alert>}

      {/* Net Balance Banner */}
      <Card>
        <CardContent className="space-y-4 pt-6">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div className="space-y-1">
              <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
                Confirmed Shared Net Balance
              </p>
              <p className="text-2xl font-semibold tabular-nums">
                {netBalancePaise === 0
                  ? "All settled (₹0.00)"
                  : netBalancePaise > 0
                    ? `${partnerName} has to pay you ${formatPaiseToINR(netBalancePaise)}`
                    : `You have to pay ${partnerName} ${formatPaiseToINR(Math.abs(netBalancePaise))}`}
              </p>
              <p className="text-xs text-slate-500">
                Calculated from approved shared expenses and settlements only.
              </p>
            </div>
            <Badge variant={netBalancePaise === 0 ? "shared" : "warning"}>
              <Users className="mr-1 h-3.5 w-3.5" />
              {currentUserName} &amp; {partnerName}
            </Badge>
          </div>

          {(toReceiveByMyAccount.length > 0 ||
            toPayByPartnerAccount.length > 0) && (
            <div className="space-y-3 rounded-xl border border-amber-200/80 bg-amber-50/60 p-3 dark:border-amber-900/50 dark:bg-amber-950/20">
              {toReceiveByMyAccount.length > 0 && (
                <div>
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                      {partnerName} owes you (by your account)
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        setAssistantQuestion({
                          text: `Why does ${partnerName} owe me?`,
                          key: Date.now(),
                        })
                      }
                      className="text-[11px] font-medium text-emerald-700 underline hover:text-emerald-900 dark:text-emerald-400"
                    >
                      Why?
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {toReceiveByMyAccount.map((item) => (
                      <span
                        key={`recv-${item.accountId ?? "unlinked"}`}
                        className="inline-flex items-center gap-2 rounded-lg border border-emerald-300/80 bg-white px-3 py-1.5 text-xs font-medium text-slate-900 shadow-2xs dark:border-emerald-800 dark:bg-slate-900 dark:text-slate-100"
                      >
                        <span>
                          Receive{" "}
                          <strong className="tabular-nums">
                            {formatPaiseToINR(item.amountPaise)}
                          </strong>{" "}
                          in <strong>{item.label}</strong>
                        </span>
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {toPayByPartnerAccount.length > 0 && (
                <div>
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-amber-900 dark:text-amber-300">
                      You owe {partnerName} (by {partnerName}&apos;s account — tap
                      to pay)
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        setAssistantQuestion({
                          text: "How much do I owe?",
                          key: Date.now(),
                        })
                      }
                      className="text-[11px] font-medium text-amber-800 underline hover:text-amber-950 dark:text-amber-400"
                    >
                      Why?
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {toPayByPartnerAccount.map((item) => (
                      <button
                        key={`pay-${item.accountId ?? "unlinked"}`}
                        type="button"
                        onClick={() => {
                          setSelectedPayAccount({
                            accountId: item.accountId,
                            amountPaise: item.amountPaise,
                            label: item.label,
                          });
                          settlementForm.setValue("payerId", currentUserId);
                          settlementForm.setValue(
                            "amountInr",
                            (item.amountPaise / 100).toFixed(2)
                          );
                          if (item.accountId) {
                            settlementForm.setValue(
                              "destinationAccountId",
                              item.accountId
                            );
                          }
                          document
                            .getElementById("record-settlement-card")
                            ?.scrollIntoView({
                              behavior: "smooth",
                              block: "center",
                            });
                        }}
                        className="inline-flex items-center gap-2 rounded-lg border border-amber-300/80 bg-white px-3 py-1.5 text-xs font-medium text-slate-900 shadow-2xs transition-colors hover:bg-amber-100/60 dark:border-amber-800 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-amber-950/50"
                        title="Click to pre-fill settlement for this account"
                      >
                        <span>
                          Pay{" "}
                          <strong className="tabular-nums">
                            {formatPaiseToINR(item.amountPaise)}
                          </strong>{" "}
                          to <strong>{item.label}</strong>
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {netBalancePaise < 0 && partnerUpis.length > 0 && (
            <div className="space-y-3">
              {activeAccounts.length > 1 && (
                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-900/50">
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    Paying from your account:
                  </span>
                  <select
                    aria-label="Select which of your accounts you will pay from"
                    value={plannedFromAccountId}
                    onChange={(e) => {
                      setPlannedFromAccountId(e.target.value);
                      settlementForm.setValue("accountId", e.target.value);
                    }}
                    className="h-7 rounded-lg border border-slate-200 bg-white px-2 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  >
                    {activeAccounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.nickname || a.account_name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <UpiPaymentHelper
                recipientName={partnerName}
                upiList={partnerUpis}
                amountPaise={
                  selectedPayAccount?.amountPaise ?? Math.abs(netBalancePaise)
                }
                note={
                  selectedPayAccount
                    ? `DuoLedger Settlement (${selectedPayAccount.label})`
                    : "DuoLedger Settlement"
                }
                preferredAccountId={selectedPayAccount?.accountId ?? null}
                onUpiLaunch={() => {
                  setAwaitingPayConfirm(true);
                  setChangingPayAccount(false);
                }}
              />

              {awaitingPayConfirm && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs dark:border-emerald-900/50 dark:bg-emerald-950/30">
                  {(() => {
                    const chosenAcc = activeAccounts.find(
                      (a) => a.id === plannedFromAccountId
                    );
                    const chosenLabel = chosenAcc
                      ? chosenAcc.nickname || chosenAcc.account_name
                      : "Selected account";
                    const payAmtPaise =
                      selectedPayAccount?.amountPaise ??
                      Math.abs(netBalancePaise);
                    const destAccId =
                      selectedPayAccount?.accountId ??
                      partnerAccounts[0]?.id ??
                      "";

                    return (
                      <div className="space-y-2.5">
                        <p className="font-semibold text-emerald-900 dark:text-emerald-200">
                          Confirm payment of {formatPaiseToINR(payAmtPaise)}{" "}
                          from <strong>{chosenLabel}</strong>?
                        </p>

                        {changingPayAccount && activeAccounts.length > 0 && (
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-slate-600 dark:text-slate-300">
                              Actual account used:
                            </span>
                            <select
                              value={plannedFromAccountId}
                              onChange={(e) => {
                                setPlannedFromAccountId(e.target.value);
                                settlementForm.setValue(
                                  "accountId",
                                  e.target.value
                                );
                              }}
                              className="h-7 rounded-lg border border-slate-200 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                            >
                              {activeAccounts.map((a) => (
                                <option key={a.id} value={a.id}>
                                  {a.nickname || a.account_name}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}

                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            type="button"
                            size="sm"
                            disabled={confirmingPay}
                            onClick={async () => {
                              setConfirmingPay(true);
                              await onCreateSettlement({
                                payerId: currentUserId,
                                accountId: plannedFromAccountId,
                                destinationAccountId: destAccId,
                                paymentChannel: "upi",
                                amountInr: (payAmtPaise / 100).toFixed(2),
                                description: selectedPayAccount
                                  ? `Settlement to ${selectedPayAccount.label}`
                                  : "Shared ledger settlement",
                                referenceNumber: "",
                              });
                              setConfirmingPay(false);
                              setAwaitingPayConfirm(false);
                              setChangingPayAccount(false);
                              setSelectedPayAccount(null);
                            }}
                          >
                            {confirmingPay && (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            )}
                            {changingPayAccount
                              ? "Confirm with Changed Account"
                              : "Yes, That Was Right"}
                          </Button>
                          {!changingPayAccount && activeAccounts.length > 1 && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => setChangingPayAccount(true)}
                            >
                              I Changed Account
                            </Button>
                          )}
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              setAwaitingPayConfirm(false);
                              setChangingPayAccount(false);
                            }}
                          >
                            Cancel
                          </Button>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Ask Ledger Assistant (Explain why you owe or receive any amount) */}
      <LedgerAssistant
        currentUserId={currentUserId}
        currentUserName={currentUserName}
        partnerId={partnerId}
        partnerName={partnerName}
        transactions={sharedTransactions}
        ownAccounts={accounts.map((a) => ({
          id: a.id,
          label: a.nickname || a.account_name,
        }))}
        partnerAccounts={partnerAccounts}
        externalQuestion={assistantQuestion}
      />

      {/* Pending Approvals Queue */}
      {pendingForReview.length > 0 && (
        <Card className="border-amber-200 dark:border-amber-900/60">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Clock className="h-4 w-4 text-amber-600" />
              Pending Review ({pendingForReview.length})
            </CardTitle>
            <CardDescription>
              Pending shared expenses do not affect the confirmed net balance until approved by the other participant.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {pendingForReview.map((tx) => {
              const isCreator = tx.created_by === currentUserId;
              const partnerSplit = tx.splits.find(
                (s) => s.user_id === currentUserId
              );
              const needsPayerAccount =
                !isCreator &&
                tx.actual_payer_id === currentUserId &&
                !tx.account_id &&
                activeAccounts.length > 0;
              const selectedApproveAccount =
                approvalAccountByTx[tx.id] ?? activeAccounts[0]?.id ?? "";

              return (
                <div
                  key={tx.id}
                  className="flex flex-col justify-between gap-3 rounded-lg border border-slate-200 p-3 sm:flex-row sm:items-center dark:border-slate-800"
                >
                  <div className="space-y-0.5 text-sm">
                    <p className="font-medium">{tx.description}</p>
                    <p className="text-xs text-slate-500">
                      Total: {formatPaiseToINR(tx.amount_paise)} · Your share:{" "}
                      {formatPaiseToINR(partnerSplit?.share_amount_paise ?? 0)} ·{" "}
                      {formatDateTimeIST(tx.occurred_at)}
                    </p>
                    {needsPayerAccount && (
                      <p className="text-xs font-medium text-amber-700 dark:text-amber-400">
                        You paid {formatPaiseToINR(tx.amount_paise)} — select which account to deduct on approval
                      </p>
                    )}
                  </div>
                  {isCreator ? (
                    <Badge variant="warning">Waiting for {partnerName}</Badge>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      {needsPayerAccount && (
                        <select
                          aria-label="Account to deduct on approval"
                          value={selectedApproveAccount}
                          onChange={(e) =>
                            setApprovalAccountByTx((prev) => ({
                              ...prev,
                              [tx.id]: e.target.value,
                            }))
                          }
                          className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                        >
                          {activeAccounts.map((acc) => (
                            <option key={acc.id} value={acc.id}>
                              Deduct: {acc.nickname || acc.account_name}
                            </option>
                          ))}
                          <option value="">Don&apos;t deduct an account</option>
                        </select>
                      )}
                      <Button
                        size="sm"
                        disabled={reviewingId === tx.id}
                        onClick={() =>
                          handleReview(
                            tx.id,
                            "approved",
                            needsPayerAccount ? selectedApproveAccount || null : null
                          )
                        }
                      >
                        <Check className="h-3.5 w-3.5" />
                        Approve
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={reviewingId === tx.id}
                        onClick={() => handleReview(tx.id, "rejected")}
                      >
                        <X className="h-3.5 w-3.5" />
                        Reject
                      </Button>
                    </div>
                  )}
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}

      {/* Pending Delete Requests (Requires Partner Approval) */}
      {pendingDeleteRequests.length > 0 && (
        <Card className="border-rose-200 dark:border-rose-900/60">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Trash2 className="h-4 w-4 text-rose-600" />
              Pending Delete Approvals ({pendingDeleteRequests.length})
            </CardTitle>
            <CardDescription>
              Deleting an approved shared ledger entry requires the other participant&apos;s approval.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {pendingDeleteRequests.map((tx) => {
              const requestedByMe = tx.delete_requested_by === currentUserId;
              return (
                <div
                  key={tx.id}
                  className="flex flex-col justify-between gap-3 rounded-lg border border-slate-200 p-3 sm:flex-row sm:items-center dark:border-slate-800"
                >
                  <div className="space-y-0.5 text-sm">
                    <p className="font-medium">{tx.description}</p>
                    <p className="text-xs text-slate-500">
                      Amount: {formatPaiseToINR(tx.amount_paise)} · Requested by{" "}
                      {requestedByMe ? currentUserName : partnerName}
                    </p>
                  </div>
                  {requestedByMe ? (
                    <Badge variant="warning">
                      Waiting for {partnerName}&apos;s approval
                    </Badge>
                  ) : (
                    <div className="flex items-center gap-2">
                      <Button
                        size="sm"
                        variant="destructive"
                        disabled={reviewingId === tx.id}
                        onClick={() => handleReviewDelete(tx.id, true)}
                      >
                        <Check className="h-3.5 w-3.5" />
                        Approve Delete
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={reviewingId === tx.id}
                        onClick={() => handleReviewDelete(tx.id, false)}
                      >
                        <X className="h-3.5 w-3.5" />
                        Keep Entry
                      </Button>
                    </div>
                  )}
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}

      {/* Forms: Add Shared Expense & Record Settlement */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Add Shared Expense</CardTitle>
            <CardDescription>
              Choose who paid, or select &quot;Do not deduct from any account&quot; so your own balance never goes negative.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form
              noValidate
              onSubmit={expenseForm.handleSubmit(
                onCreateSharedExpense,
                onInvalidSharedExpense
              )}
              className="space-y-4"
            >
              <div className="space-y-1.5">
                <Label htmlFor="actualPayerId">Who Paid?</Label>
                <select
                  id="actualPayerId"
                  {...expenseForm.register("actualPayerId")}
                  className="flex h-9 w-full rounded-lg border border-slate-200 bg-white px-3 py-1 text-sm dark:border-slate-800 dark:bg-slate-950"
                >
                  <option value={currentUserId}>
                    You ({currentUserName}) paid
                  </option>
                  {partnerId && (
                    <option value={partnerId}>{partnerName} paid</option>
                  )}
                </select>
                {expenseForm.formState.errors.actualPayerId && (
                  <p className="text-xs text-rose-600">
                    {expenseForm.formState.errors.actualPayerId.message}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="sharedAmount">Total Amount (₹)</Label>
                  <Input
                    id="sharedAmount"
                    inputMode="decimal"
                    placeholder="400.00"
                    {...expenseForm.register("amountInr")}
                  />
                  {expenseForm.formState.errors.amountInr && (
                    <p className="text-xs text-rose-600">
                      {expenseForm.formState.errors.amountInr.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="splitMode">Split Mode</Label>
                  <select
                    id="splitMode"
                    {...expenseForm.register("splitMode")}
                    className="flex h-9 w-full rounded-lg border border-slate-200 bg-white px-3 py-1 text-sm dark:border-slate-800 dark:bg-slate-950"
                  >
                    <option value="equal">50 / 50 Equal</option>
                    <option value="exact">Custom Amount (INR)</option>
                    <option value="percentage">Percentage (%)</option>
                    <option value="full_other">
                      {isSelfPayer
                        ? `100% ${partnerName} has to pay you`
                        : `100% You have to pay ${partnerName}`}
                    </option>
                    <option value="full_self">
                      {isSelfPayer
                        ? "100% Your own expense"
                        : `100% ${partnerName}'s own expense`}
                    </option>
                  </select>
                </div>
              </div>

              {splitMode === "exact" && (
                <div className="space-y-1.5">
                  <Label htmlFor="payerExactInr">
                    {isSelfPayer
                      ? `Your share (₹) — ${partnerName} pays the rest`
                      : `${partnerName}'s share (₹) — you pay the rest`}
                  </Label>
                  <Input
                    id="payerExactInr"
                    placeholder="150.00"
                    {...expenseForm.register("payerExactInr")}
                  />
                </div>
              )}

              {splitMode === "percentage" && (
                <div className="space-y-1.5">
                  <Label htmlFor="payerPercentage">
                    {isSelfPayer
                      ? `Your percentage (%) — ${partnerName} pays the rest`
                      : `${partnerName}'s percentage (%) — you pay the rest`}
                  </Label>
                  <Input
                    id="payerPercentage"
                    type="number"
                    min={0}
                    max={100}
                    {...expenseForm.register("payerPercentage")}
                  />
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                {isSelfPayer ? (
                  <div className="space-y-1.5">
                    <Label htmlFor="sharedAccount">Paid from account</Label>
                    <select
                      id="sharedAccount"
                      {...expenseForm.register("accountId")}
                      className="flex h-9 w-full rounded-lg border border-slate-200 bg-white px-3 py-1 text-sm dark:border-slate-800 dark:bg-slate-950"
                    >
                      <option value="">
                        Do not deduct from any account
                      </option>
                      {accounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.nickname || a.account_name}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <Label>Account Impact</Label>
                    <div className="flex h-9 items-center rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                      No deduction from your accounts
                    </div>
                  </div>
                )}

                <div className="space-y-1.5">
                  <Label htmlFor="sharedChannel">Channel</Label>
                  <select
                    id="sharedChannel"
                    {...expenseForm.register("paymentChannel")}
                    className="flex h-9 w-full rounded-lg border border-slate-200 bg-white px-3 py-1 text-sm dark:border-slate-800 dark:bg-slate-950"
                  >
                    <option value="upi">UPI</option>
                    <option value="phonepe">PhonePe</option>
                    <option value="bhim">BHIM</option>
                    <option value="samsung_pay">Samsung Pay</option>
                    <option value="whatsapp_pay">WhatsApp Pay</option>
                    {hasLinkedSharedCard && (
                      <option value="debit_card">
                        Debit Card ({linkedSharedCards.map((c) => `${c.card_name} •••• ${c.last_four}`).join(", ")})
                      </option>
                    )}
                    <option value="cash">Cash</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="sharedCategory">Category</Label>
                  <Input
                    id="sharedCategory"
                    {...expenseForm.register("category")}
                  />
                  {expenseForm.formState.errors.category && (
                    <p className="text-xs text-rose-600">
                      {expenseForm.formState.errors.category.message}
                    </p>
                  )}
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="sharedDate">Date &amp; time (IST)</Label>
                    <button
                      type="button"
                      onClick={() =>
                        expenseForm.setValue("occurredAt", getNowISTInput(), {
                          shouldValidate: true,
                        })
                      }
                      className="text-[11px] font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                    >
                      Set Now
                    </button>
                  </div>
                  <Input
                    id="sharedDate"
                    type="datetime-local"
                    {...expenseForm.register("occurredAt")}
                  />
                  {expenseForm.formState.errors.occurredAt && (
                    <p className="text-xs text-rose-600">
                      {expenseForm.formState.errors.occurredAt.message}
                    </p>
                  )}
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="sharedDesc">Description</Label>
                <Input
                  id="sharedDesc"
                  placeholder="Dinner, groceries, electricity bill..."
                  {...expenseForm.register("description")}
                />
                {expenseForm.formState.errors.description && (
                  <p className="text-xs text-rose-600">
                    {expenseForm.formState.errors.description.message}
                  </p>
                )}
              </div>

              {expenseFeedback && (
                <Alert variant={expenseFeedback.type}>
                  {expenseFeedback.text}
                </Alert>
              )}

              <Button
                type="submit"
                className="w-full"
                disabled={expenseForm.formState.isSubmitting}
              >
                {expenseForm.formState.isSubmitting && (
                  <Loader2 className="h-4 w-4 animate-spin" />
                )}
                Record shared expense
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card id="record-settlement-card">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ArrowRightLeft className="h-4 w-4" />
              Record Settlement
            </CardTitle>
            <CardDescription>
              Settle outstanding shared expenses without erasing individual history.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form
              onSubmit={settlementForm.handleSubmit(onCreateSettlement)}
              className="space-y-4"
            >
              <div className="space-y-1.5">
                <Label htmlFor="settlePayer">Who is paying?</Label>
                <select
                  id="settlePayer"
                  {...settlementForm.register("payerId")}
                  onChange={(e) => {
                    const nextPayer = e.target.value;
                    settlementForm.setValue("payerId", nextPayer);
                    if (nextPayer === currentUserId) {
                      settlementForm.setValue("accountId", accounts[0]?.id ?? "");
                      settlementForm.setValue(
                        "destinationAccountId",
                        partnerAccounts[0]?.id ?? ""
                      );
                    } else {
                      settlementForm.setValue(
                        "accountId",
                        partnerAccounts[0]?.id ?? ""
                      );
                      settlementForm.setValue(
                        "destinationAccountId",
                        accounts[0]?.id ?? ""
                      );
                    }
                  }}
                  className="flex h-9 w-full rounded-lg border border-slate-200 bg-white px-3 py-1 text-sm dark:border-slate-800 dark:bg-slate-950"
                >
                  <option value={currentUserId}>
                    {currentUserName} → {partnerName}
                  </option>
                  <option value={partnerId}>
                    {partnerName} → {currentUserName}
                  </option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="settleAmount">Amount (₹)</Label>
                  <Input
                    id="settleAmount"
                    placeholder="200.00"
                    {...settlementForm.register("amountInr")}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="settleChannel">Channel</Label>
                  <select
                    id="settleChannel"
                    {...settlementForm.register("paymentChannel")}
                    className="flex h-9 w-full rounded-lg border border-slate-200 bg-white px-3 py-1 text-sm dark:border-slate-800 dark:bg-slate-950"
                  >
                    <option value="upi">UPI</option>
                    <option value="phonepe">PhonePe</option>
                    <option value="bhim">BHIM</option>
                    <option value="cash">Cash</option>
                    <option value="netbanking">Netbanking</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="settleAccount">
                    {isSelfSettlementPayer
                      ? "Paid from your account (deducts ₹)"
                      : `Paid from ${partnerName}'s account`}
                  </Label>
                  <select
                    id="settleAccount"
                    {...settlementForm.register("accountId")}
                    className="flex h-9 w-full rounded-lg border border-slate-200 bg-white px-3 py-1 text-sm dark:border-slate-800 dark:bg-slate-950"
                  >
                    <option value="">No account deduction</option>
                    {isSelfSettlementPayer
                      ? accounts.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.nickname || a.account_name} (
                            {formatPaiseToINR(a.current_balance_paise)})
                          </option>
                        ))
                      : partnerAccounts.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.label} ({a.account_kind})
                          </option>
                        ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="settleDestAccount">
                    {isSelfSettlementPayer
                      ? `Pay to ${partnerName}'s account (credits ₹)`
                      : "Received into your account (credits ₹)"}
                  </Label>
                  <select
                    id="settleDestAccount"
                    {...settlementForm.register("destinationAccountId")}
                    className="flex h-9 w-full rounded-lg border border-slate-200 bg-white px-3 py-1 text-sm dark:border-slate-800 dark:bg-slate-950"
                  >
                    <option value="">No account credit</option>
                    {isSelfSettlementPayer
                      ? partnerAccounts.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.label} ({a.account_kind})
                          </option>
                        ))
                      : accounts.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.nickname || a.account_name} (
                            {formatPaiseToINR(a.current_balance_paise)})
                          </option>
                        ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="settleDesc">Description</Label>
                <Input
                  id="settleDesc"
                  {...settlementForm.register("description")}
                />
              </div>

              <Button
                type="submit"
                variant="outline"
                className="w-full"
                disabled={settlementForm.formState.isSubmitting}
              >
                {settlementForm.formState.isSubmitting && (
                  <Loader2 className="h-4 w-4 animate-spin" />
                )}
                Record settlement
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>

      {/* Shared History */}
      <Card>
        <CardHeader>
          <CardTitle>Shared Ledger History</CardTitle>
        </CardHeader>
        <CardContent>
          {sharedTransactions.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">
              No shared expenses or settlements recorded yet.
            </p>
          ) : (
            <div className="space-y-2">
              {sharedTransactions.map((tx) => {
                const payerLabel =
                  tx.actual_payer_id === currentUserId
                    ? currentUserName
                    : partnerName;
                return (
                  <div
                    key={tx.id}
                    className="flex flex-col justify-between gap-2 rounded-lg border border-slate-200 p-3 text-sm sm:flex-row sm:items-center dark:border-slate-800"
                  >
                    <div>
                      <p className="font-medium">{tx.description}</p>
                      <p className="text-xs text-slate-500">
                        Paid by {payerLabel} ·{" "}
                        {tx.transaction_type.replace("_", " ")} ·{" "}
                        {formatDateTimeIST(tx.occurred_at)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 sm:gap-3">
                      <Badge
                        variant={
                          tx.status === "approved"
                            ? "shared"
                            : tx.status === "rejected"
                              ? "destructive"
                              : "warning"
                        }
                      >
                        {tx.status.replace("_", " ")}
                      </Badge>
                      <span className="font-semibold tabular-nums">
                        {formatPaiseToINR(tx.amount_paise)}
                      </span>
                      {tx.delete_requested_by ? (
                        <Badge variant="warning">Delete pending</Badge>
                      ) : isWithinTwoDays(tx.created_at) ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={reviewingId === tx.id}
                          onClick={() => handleRequestDelete(tx)}
                          className="text-rose-600 hover:bg-rose-50 hover:text-rose-700 dark:hover:bg-rose-950/40"
                          title="Delete shared entry (within 48 hours)"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      ) : (
                        <Badge variant="secondary" className="gap-1">
                          <Lock className="h-3 w-3" />
                          Locked
                        </Badge>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Ask Ledger Assistant (Explain why you owe or receive any amount) */}
      <LedgerAssistant
        currentUserId={currentUserId}
        currentUserName={currentUserName}
        partnerId={partnerId}
        partnerName={partnerName}
        transactions={sharedTransactions}
        ownAccounts={accounts.map((a) => ({
          id: a.id,
          label: a.nickname || a.account_name,
        }))}
        partnerAccounts={partnerAccounts}
        externalQuestion={assistantQuestion}
      />
    </div>
  );
}
