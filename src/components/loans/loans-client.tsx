"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { HandCoins, Loader2, CheckCircle2, Clock, Check, X, AlertTriangle, BellRing, Calendar } from "lucide-react";
import {
  createLoanSchema,
  recordLoanRepaymentSchema,
} from "@/lib/validators/ledger";
import {
  createLoanAction,
  reviewLongTermPaymentAction,
  recordLoanRepaymentAction,
  updateLongTermDueDateAction,
} from "@/app/actions/ledger";
import { formatPaiseToINR, formatDateIST, getTodayISTInput } from "@/lib/format";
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
import type { Database, UpiEntry } from "@/types/database";
import { UpiPaymentHelper } from "@/components/shared/upi-payment-helper";
import { triggerLiveSync } from "@/components/layout/realtime-sync";
import type { z } from "zod";

type LoanRow = Database["public"]["Tables"]["loans"]["Row"];
type RepaymentRow = Database["public"]["Tables"]["loan_repayments"]["Row"];
type AccountRow = Database["public"]["Tables"]["accounts"]["Row"];
type ExternalLtpRow =
  Database["public"]["Tables"]["external_long_term_payments"]["Row"];

type CreateLoanInput = z.input<typeof createLoanSchema>;
type RecordRepaymentInput = z.input<typeof recordLoanRepaymentSchema>;

export interface LoanWithRepayments extends LoanRow {
  repayments: RepaymentRow[];
}

export function LoansClient({
  currentUserId,
  currentUserName,
  partnerId,
  partnerName,
  partnerUpis,
  accounts,
  partnerAccounts,
  loans,
  externalPayments = [],
}: {
  currentUserId: string;
  currentUserName: string;
  partnerId: string | null;
  partnerName: string | null;
  partnerUpis: UpiEntry[];
  accounts: AccountRow[];
  partnerAccounts: Array<{ id: string; label: string; account_kind: string }>;
  loans: LoanWithRepayments[];
  externalPayments?: ExternalLtpRow[];
}) {
  const [msg, setMsg] = useState<{
    type: "success" | "destructive";
    text: string;
  } | null>(null);
  const [activeLoanId, setActiveLoanId] = useState<string | null>(null);
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [showDueDatePicker, setShowDueDatePicker] = useState(false);
  const [approvalAccountByLoan, setApprovalAccountByLoan] = useState<
    Record<string, string>
  >({});
  const [approvalDueDateByLoan, setApprovalDueDateByLoan] = useState<
    Record<string, string>
  >({});
  const [editingDueLoanId, setEditingDueLoanId] = useState<string | null>(null);
  const [editingDueDateVal, setEditingDueDateVal] = useState("");
  const [savingDueDate, setSavingDueDate] = useState(false);

  const activeAccounts = accounts.filter((a) => a.status === "active");
  const today = getTodayISTInput();

  const loanForm = useForm<CreateLoanInput>({
    resolver: zodResolver(createLoanSchema),
    defaultValues: {
      lenderId: currentUserId,
      borrowerId: partnerId ?? "",
      loanKind: "loan",
      principalInr: "",
      loanDate: today,
      dueDate: "",
      repaymentSchedule: "",
      description: "",
      accountId: activeAccounts[0]?.id ?? "",
      paymentChannel: "upi",
      interestType: "none",
      interestRatePct: "",
      visibility: "shared_summary",
    },
  });

  const repaymentForm = useForm<RecordRepaymentInput>({
    resolver: zodResolver(recordLoanRepaymentSchema),
    defaultValues: {
      loanId: "",
      repaymentKind: "flexible",
      amountInr: "",
      accountId: activeAccounts[0]?.id ?? "",
      destinationAccountId: partnerAccounts[0]?.id ?? "",
      paymentChannel: "upi",
      note: "",
    },
  });

  if (!partnerId || !partnerName) {
    return (
      <Alert variant="warning">
        Connect your partner in <strong>Settings &amp; Security</strong> to
        track long-term payments, temporary holdings, and purchase advances.
      </Alert>
    );
  }

  const watchedLenderId = loanForm.watch("lenderId");
  const watchedInterestType = loanForm.watch("interestType");
  const watchedDueDate = loanForm.watch("dueDate");
  const watchedRepaymentKind = repaymentForm.watch("repaymentKind");

  function onInvalidLoan(errors: Record<string, { message?: string }>) {
    const first = Object.values(errors).find((e) => e?.message);
    setMsg({
      type: "destructive",
      text: first?.message ?? "Please fill in Amount (₹) and Description.",
    });
  }

  function onInvalidRepayment(errors: Record<string, { message?: string }>) {
    const first = Object.values(errors).find((e) => e?.message);
    setMsg({
      type: "destructive",
      text: first?.message ?? "Please check the payment amount and details.",
    });
  }

  async function onCreateLoan(values: CreateLoanInput) {
    setMsg(null);
    const res = await createLoanAction(values);
    if (res.ok) {
      triggerLiveSync();
      setMsg({
        type: "success",
        text: res.message ?? "Long-term payment recorded.",
      });
      loanForm.reset({
        ...loanForm.getValues(),
        principalInr: "",
        description: "",
        repaymentSchedule: "",
        dueDate: "",
        interestType: "none",
        interestRatePct: "",
      });
      setShowDueDatePicker(false);
    } else {
      setMsg({ type: "destructive", text: res.error });
    }
  }

  async function handleReview(
    loanId: string,
    decision: "approved" | "rejected",
    accountId?: string | null,
    dueDateOverride?: string
  ) {
    setMsg(null);
    setReviewingId(loanId);
    if (decision === "approved" && dueDateOverride !== undefined) {
      const dueRes = await updateLongTermDueDateAction(
        loanId,
        dueDateOverride || null
      );
      if (!dueRes.ok) {
        setMsg({ type: "destructive", text: dueRes.error });
        setReviewingId(null);
        return;
      }
    }
    const res = await reviewLongTermPaymentAction(loanId, decision, accountId);
    if (res.ok) {
      triggerLiveSync();
      setMsg({ type: "success", text: res.message ?? `Marked ${decision}.` });
    } else {
      setMsg({ type: "destructive", text: res.error });
    }
    setReviewingId(null);
  }

  async function handleSaveDueDate(loanId: string, nextDate: string | null) {
    setMsg(null);
    setSavingDueDate(true);
    const res = await updateLongTermDueDateAction(loanId, nextDate);
    if (res.ok) {
      triggerLiveSync();
      setMsg({ type: "success", text: res.message ?? "Due date updated." });
      setEditingDueLoanId(null);
    } else {
      setMsg({ type: "destructive", text: res.error });
    }
    setSavingDueDate(false);
  }

  async function onRecordRepayment(values: RecordRepaymentInput) {
    setMsg(null);
    const res = await recordLoanRepaymentAction(values);
    if (res.ok) {
      triggerLiveSync();
      setMsg({ type: "success", text: res.message ?? "Payment recorded." });
      setActiveLoanId(null);
      repaymentForm.reset();
    } else {
      setMsg({ type: "destructive", text: res.error });
    }
  }

  function nameFor(userId: string) {
    return userId === currentUserId ? currentUserName : partnerName!;
  }

  const pendingForReview = loans.filter(
    (l) => l.approval_status === "pending_review"
  );
  const confirmedLoans = loans.filter(
    (l) => l.approval_status === "approved"
  );

  const totalOutstandingPaise = confirmedLoans
    .filter(
      (l) =>
        l.approval_status === "approved" &&
        (l.status === "active" || l.status === "partially_repaid")
    )
    .reduce((s, l) => s + l.outstanding_paise, 0);

  const dueAlerts = loans
    .map((loan) => ({
      loan,
      alert: getDueDateAlert({
        dueDate: loan.due_date,
        status: loan.status,
        approvalStatus: loan.approval_status,
        todayIST: today,
      }),
    }))
    .filter(
      (item): item is { loan: LoanWithRepayments; alert: NonNullable<ReturnType<typeof getDueDateAlert>> } =>
        item.alert !== null
    )
    .sort((a, b) => a.alert.daysRemaining - b.alert.daysRemaining);

  return (
    <div className="space-y-6">
      {msg && <Alert variant={msg.type}>{msg.text}</Alert>}

      {/* Due Date Notifications & Critical Overdue Alerts */}
      {dueAlerts.length > 0 && (
        <div className="space-y-2">
          {dueAlerts.map(({ loan, alert }) => (
            <Alert
              key={`due-${loan.id}`}
              variant={
                alert.level === "critical"
                  ? "destructive"
                  : alert.level === "urgent" || alert.level === "warning"
                    ? "warning"
                    : "default"
              }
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
                    {alert.title}: {loan.description} (
                    {formatPaiseToINR(loan.outstanding_paise)})
                  </p>
                  <p className="text-xs opacity-90">
                    {alert.message} · {nameFor(loan.borrower_id)} →{" "}
                    {nameFor(loan.lender_id)}
                  </p>
                </div>
              </div>
              <Badge
                variant={
                  alert.level === "critical" ? "destructive" : "warning"
                }
                className="w-fit shrink-0"
              >
                {alert.badge}
              </Badge>
            </Alert>
          ))}
        </div>
      )}

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium text-slate-500">
            Total Active Long-Term Payments
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-2xl font-semibold tabular-nums">
            {formatPaiseToINR(totalOutstandingPaise)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Long-term payments and instalments do not distort income or expense
            totals.
          </p>
        </CardContent>
      </Card>

      {/* Pending Review Queue (same as Shared Ledger) */}
      {pendingForReview.length > 0 && (
        <Card className="border-amber-200 dark:border-amber-900/60">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Clock className="h-4 w-4 text-amber-600" />
              Pending Review ({pendingForReview.length})
            </CardTitle>
            <CardDescription>
              Pending long-term payments await partner approval before entering
              confirmed balances.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {pendingForReview.map((loan) => {
              const isCreator = loan.created_by === currentUserId;
              const needsPayerAccount =
                !isCreator &&
                loan.lender_id === currentUserId &&
                !loan.linked_transaction_id &&
                activeAccounts.length > 0;
              const selectedApproveAccount =
                approvalAccountByLoan[loan.id] ?? activeAccounts[0]?.id ?? "";

              return (
                <div
                  key={loan.id}
                  className="flex flex-col justify-between gap-3 rounded-lg border border-slate-200 p-3 sm:flex-row sm:items-center dark:border-slate-800"
                >
                  <div className="space-y-0.5 text-sm">
                    <p className="font-medium">{loan.description}</p>
                    <p className="text-xs text-slate-500">
                      {nameFor(loan.lender_id)} paid for{" "}
                      {nameFor(loan.borrower_id)} ·{" "}
                      {formatPaiseToINR(loan.principal_paise)} ·{" "}
                      {formatDateIST(loan.loan_date)}
                      {loan.interest_type !== "none" && loan.interest_rate_bps > 0
                        ? ` · ${(loan.interest_rate_bps / 100).toFixed(2).replace(/\.00$/, "")}% ${loan.interest_type}`
                        : ""}
                      {loan.due_date
                        ? ` · Due ${formatDateIST(loan.due_date)}`
                        : ""}
                    </p>
                    {loan.due_date && (
                      <p className="text-[11px] font-medium text-amber-700 dark:text-amber-400">
                        Overdue rule: +0.1% daily overdue interest applies if
                        unpaid after {formatDateIST(loan.due_date)}.
                      </p>
                    )}
                    {needsPayerAccount && (
                      <p className="text-xs font-medium text-amber-700 dark:text-amber-400">
                        You paid {formatPaiseToINR(loan.principal_paise)} —
                        select which account to deduct on approval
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
                            setApprovalAccountByLoan((prev) => ({
                              ...prev,
                              [loan.id]: e.target.value,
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
                      {!isCreator && loan.lender_id === currentUserId && (
                        <div className="flex items-center gap-1.5">
                          <span className="text-[11px] text-slate-500">
                            Due date:
                          </span>
                          <Input
                            type="date"
                            aria-label="Set due date on approval"
                            value={
                              approvalDueDateByLoan[loan.id] ??
                              loan.due_date ??
                              ""
                            }
                            onChange={(e) =>
                              setApprovalDueDateByLoan((prev) => ({
                                ...prev,
                                [loan.id]: e.target.value,
                              }))
                            }
                            className="h-8 w-36 text-xs"
                          />
                        </div>
                      )}
                      <Button
                        size="sm"
                        disabled={reviewingId === loan.id}
                        onClick={() =>
                          handleReview(
                            loan.id,
                            "approved",
                            needsPayerAccount
                              ? selectedApproveAccount || null
                              : null,
                            loan.lender_id === currentUserId
                              ? approvalDueDateByLoan[loan.id]
                              : undefined
                          )
                        }
                      >
                        <Check className="h-3.5 w-3.5" />
                        Approve
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={reviewingId === loan.id}
                        onClick={() => handleReview(loan.id, "rejected")}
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

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <HandCoins className="h-4 w-4" />
            Record Long-Term Payment
          </CardTitle>
          <CardDescription>
            Supports personal long-term payments, temporary money holdings, and
            purchase advances with optional monthly or yearly interest.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={loanForm.handleSubmit(onCreateLoan, onInvalidLoan)}
            className="space-y-4"
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="loanKind">Kind</Label>
                <select
                  id="loanKind"
                  {...loanForm.register("loanKind")}
                  className="flex h-9 w-full rounded-lg border border-slate-200 bg-white px-3 py-1 text-sm dark:border-slate-800 dark:bg-slate-950"
                >
                  <option value="loan">Personal</option>
                  <option value="temp_holding">Temporary Money Holding</option>
                  <option value="purchase_advance">Purchase Advance</option>
                  <option value="other_transfer">
                    Other Inter-Person Transfer
                  </option>
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="lenderId">Paid by (who gave)</Label>
                <select
                  id="lenderId"
                  {...loanForm.register("lenderId")}
                  onChange={(e) => {
                    const lender = e.target.value;
                    loanForm.setValue("lenderId", lender, {
                      shouldValidate: true,
                      shouldDirty: true,
                    });
                    loanForm.setValue(
                      "borrowerId",
                      lender === currentUserId ? partnerId : currentUserId,
                      { shouldValidate: true, shouldDirty: true }
                    );
                  }}
                  className="flex h-9 w-full rounded-lg border border-slate-200 bg-white px-3 py-1 text-sm dark:border-slate-800 dark:bg-slate-950"
                >
                  <option value={currentUserId}>{currentUserName}</option>
                  <option value={partnerId}>{partnerName}</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="principalInr">Amount (₹)</Label>
                <Input
                  id="principalInr"
                  placeholder="1000.00"
                  {...loanForm.register("principalInr")}
                />
                {loanForm.formState.errors.principalInr && (
                  <p className="text-xs text-rose-600">
                    {loanForm.formState.errors.principalInr.message}
                  </p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
              <div className="grid grid-cols-2 gap-3 sm:col-span-2">
                <div className="space-y-1.5">
                  <Label htmlFor="loanDate">Payment date</Label>
                  <Input
                    id="loanDate"
                    type="date"
                    max={today}
                    {...loanForm.register("loanDate")}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="dueDate">Due date (optional)</Label>
                {showDueDatePicker || watchedDueDate ? (
                  <div className="flex items-center gap-1.5">
                    <Input
                      id="dueDate"
                      type="date"
                      {...loanForm.register("dueDate")}
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        loanForm.setValue("dueDate", "");
                        setShowDueDatePicker(false);
                      }}
                    >
                      Clear
                    </Button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setShowDueDatePicker(true);
                      loanForm.setValue("dueDate", today);
                    }}
                    className="flex h-9 w-full items-center justify-between rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-400 transition-colors hover:border-slate-300 hover:text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:hover:border-slate-700 dark:hover:text-slate-300"
                  >
                    <span></span>
                    <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                      Set now
                    </span>
                  </button>
                )}
                <p className="text-[11px] text-slate-500">
                  Leave empty if none. Alerts trigger 1m, 15d, 5d, 1d before.
                  After the due date, +0.1% daily overdue interest applies
                  automatically.
                </p>
              </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="interestType">Interest</Label>
                <select
                  id="interestType"
                  {...loanForm.register("interestType")}
                  className="flex h-9 w-full rounded-lg border border-slate-200 bg-white px-3 py-1 text-sm dark:border-slate-800 dark:bg-slate-950"
                >
                  <option value="none">No interest</option>
                  <option value="monthly">Monthly (%)</option>
                  <option value="yearly">Yearly (%)</option>
                </select>
              </div>
              {watchedInterestType !== "none" ? (
                <div className="space-y-1.5">
                  <Label htmlFor="interestRatePct">
                    {watchedInterestType === "monthly"
                      ? "Monthly Rate (%)"
                      : "Yearly Rate (%)"}
                  </Label>
                  <Input
                    id="interestRatePct"
                    placeholder="e.g. 2.5"
                    {...loanForm.register("interestRatePct")}
                  />
                </div>
              ) : (
                <div className="space-y-1.5">
                  <Label htmlFor="repaymentSchedule">Schedule (optional)</Label>
                  <Input
                    id="repaymentSchedule"
                    placeholder="Monthly ₹500, Flexible..."
                    {...loanForm.register("repaymentSchedule")}
                  />
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="loanDesc">Description</Label>
                <Input
                  id="loanDesc"
                  placeholder="Train ticket advance, medical holding..."
                  {...loanForm.register("description")}
                />
                {loanForm.formState.errors.description && (
                  <p className="text-xs text-rose-600">
                    {loanForm.formState.errors.description.message}
                  </p>
                )}
              </div>

              {watchedLenderId === currentUserId ? (
                <>
                  <div className="space-y-1.5">
                    <Label htmlFor="loanAccount">From your account</Label>
                    <select
                      id="loanAccount"
                      {...loanForm.register("accountId")}
                      className="flex h-9 w-full rounded-lg border border-slate-200 bg-white px-3 py-1 text-sm dark:border-slate-800 dark:bg-slate-950"
                    >
                      <option value="">No account balance adjustment</option>
                      {activeAccounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.nickname || a.account_name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="loanChannel">Payment channel</Label>
                    <select
                      id="loanChannel"
                      {...loanForm.register("paymentChannel")}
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
                </>
              ) : (
                <div className="space-y-1.5 sm:col-span-2">
                  <Label>Source account</Label>
                  <p className="flex h-9 items-center rounded-lg border border-dashed border-slate-200 px-3 text-xs text-slate-500 dark:border-slate-800">
                    {partnerName} paid — they will pick which account to deduct
                    when approving.
                  </p>
                </div>
              )}
            </div>

            <Button type="submit" disabled={loanForm.formState.isSubmitting}>
              {loanForm.formState.isSubmitting && (
                <Loader2 className="h-4 w-4 animate-spin" />
              )}
              Record long-term payment
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Long-Term Payments List */}
      <div className="space-y-4">
        {confirmedLoans.length === 0 ? (
          <Card>
            <CardContent className="py-8 text-center text-sm text-slate-500">
              No confirmed long-term payments recorded yet.
            </CardContent>
          </Card>
        ) : (
          confirmedLoans.map((loan) => {
            const isApproved = loan.approval_status === "approved";
            const isOpen =
              isApproved &&
              (loan.status === "active" || loan.status === "partially_repaid");
            const periodicInterestPaise =
              loan.interest_type !== "none" && loan.interest_rate_bps > 0
                ? Math.round(
                    (loan.outstanding_paise * loan.interest_rate_bps) / 10000
                  )
                : 0;
            const cardDueAlert = getDueDateAlert({
              dueDate: loan.due_date,
              status: loan.status,
              approvalStatus: loan.approval_status,
              todayIST: today,
            });
            const overdueInterest = computeOverdueDailyInterest({
              outstandingPaise: loan.outstanding_paise,
              principalPaise: loan.principal_paise,
              repayments: loan.repayments,
              dueDate: loan.due_date,
              overdueInterestSettledUntil: loan.overdue_interest_settled_until,
              status: loan.status,
              approvalStatus: loan.approval_status,
              todayIST: today,
            });

            return (
              <Card key={loan.id}>
                <CardHeader className="flex flex-col justify-between gap-2 pb-3 sm:flex-row sm:items-center">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <CardTitle className="text-base">
                        {loan.description}
                      </CardTitle>
                      {!isApproved ? (
                        <Badge variant="destructive">
                          {loan.approval_status}
                        </Badge>
                      ) : (
                        <Badge
                          variant={
                            loan.status === "repaid" || loan.status === "waived"
                              ? "shared"
                              : "warning"
                          }
                        >
                          {loan.status.replace("_", " ")}
                        </Badge>
                      )}
                      {loan.interest_type !== "none" &&
                        loan.interest_rate_bps > 0 && (
                          <Badge variant="private">
                            {(loan.interest_rate_bps / 100)
                              .toFixed(2)
                              .replace(/\.00$/, "")}
                            % {loan.interest_type}
                          </Badge>
                        )}
                      {cardDueAlert && (
                        <Badge
                          variant={
                            cardDueAlert.level === "critical"
                              ? "destructive"
                              : "warning"
                          }
                        >
                          {cardDueAlert.badge}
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
                        {nameFor(loan.lender_id)} paid for{" "}
                        {nameFor(loan.borrower_id)} ·{" "}
                        {formatDateIST(loan.loan_date)}
                      </span>
                      <span className="font-medium text-slate-700 dark:text-slate-200">
                        ·{" "}
                        {loan.due_date
                          ? `Due ${formatDateIST(loan.due_date)}`
                          : "Due date: Not set"}
                      </span>
                      {isOpen &&
                        loan.lender_id === currentUserId &&
                        editingDueLoanId !== loan.id && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingDueLoanId(loan.id);
                              setEditingDueDateVal(loan.due_date ?? "");
                            }}
                            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-slate-600 underline-offset-2 hover:bg-slate-100 hover:text-slate-900 hover:underline dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
                          >
                            <Calendar className="h-3 w-3" />
                            {loan.due_date ? "Edit" : "Set due date"}
                          </button>
                        )}
                      {periodicInterestPaise > 0 && (
                        <span>
                          · Est. interest: {formatPaiseToINR(periodicInterestPaise)}/
                          {loan.interest_type === "monthly" ? "mo" : "yr"}
                        </span>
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
                        / {formatPaiseToINR(loan.principal_paise)}
                      </span>
                    </p>
                    {overdueInterest.accruedOverdueInterestPaise > 0 && (
                      <p className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
                        Base {formatPaiseToINR(loan.outstanding_paise)} +{" "}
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
                      {formatPaiseToINR(loan.outstanding_paise)} ={" "}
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
                    loan.due_date && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Due {formatDateIST(loan.due_date)} · Note: +0.1% daily
                        overdue interest applies automatically if unpaid after
                        the due date.
                      </p>
                    )
                  )}

                  {loan.repayments.length > 0 && (
                    <div className="space-y-1.5 rounded-lg bg-slate-50 p-3 text-xs dark:bg-slate-900">
                      <p className="font-semibold text-slate-600 dark:text-slate-300">
                        Instalment &amp; Waiver History
                      </p>
                      {loan.repayments.map((rep) => (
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

                  {isOpen && activeLoanId !== loan.id && (
                    <div className="space-y-3">
                      {loan.borrower_id === currentUserId &&
                        partnerUpis.length > 0 && (
                          <UpiPaymentHelper
                            recipientName={partnerName}
                            upiList={partnerUpis}
                            amountPaise={
                              overdueInterest.totalPayableWithOverdueInterestPaise
                            }
                            note={`Long-Term Payment: ${loan.description}`}
                          />
                        )}
                      <div className="flex flex-wrap gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            const isLender = loan.lender_id === currentUserId;
                            setActiveLoanId(loan.id);
                            repaymentForm.reset({
                              loanId: loan.id,
                              repaymentKind: "flexible",
                              amountInr: (
                                overdueInterest.totalPayableWithOverdueInterestPaise /
                                100
                              ).toFixed(2),
                              accountId: isLender
                                ? (partnerAccounts[0]?.id ?? "")
                                : (activeAccounts[0]?.id ?? ""),
                              destinationAccountId: isLender
                                ? (activeAccounts[0]?.id ?? "")
                                : (partnerAccounts[0]?.id ?? ""),
                              paymentChannel: "upi",
                              note: "",
                            });
                          }}
                        >
                          {loan.lender_id === currentUserId
                            ? "Record payment received or waiver"
                            : "Record instalment payment"}
                        </Button>
                        {loan.lender_id === currentUserId &&
                          editingDueLoanId !== loan.id && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => {
                                setEditingDueLoanId(loan.id);
                                setEditingDueDateVal(loan.due_date ?? "");
                              }}
                            >
                              <Calendar className="h-3.5 w-3.5" />
                              {loan.due_date ? "Edit due date" : "Set due date"}
                            </Button>
                          )}
                      </div>
                      {loan.lender_id === currentUserId &&
                        editingDueLoanId === loan.id && (
                          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-slate-900/60">
                            <Label
                              htmlFor={`edit-due-${loan.id}`}
                              className="text-xs"
                            >
                              Due date:
                            </Label>
                            <Input
                              id={`edit-due-${loan.id}`}
                              type="date"
                              value={editingDueDateVal}
                              onChange={(e) =>
                                setEditingDueDateVal(e.target.value)
                              }
                              className="h-8 w-40 text-xs"
                            />
                            <Button
                              size="sm"
                              disabled={savingDueDate}
                              onClick={() =>
                                handleSaveDueDate(
                                  loan.id,
                                  editingDueDateVal || null
                                )
                              }
                            >
                              {savingDueDate && (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              )}
                              Save
                            </Button>
                            {loan.due_date && (
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={savingDueDate}
                                onClick={() => handleSaveDueDate(loan.id, null)}
                              >
                                Clear
                              </Button>
                            )}
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={savingDueDate}
                              onClick={() => setEditingDueLoanId(null)}
                            >
                              Cancel
                            </Button>
                          </div>
                        )}
                    </div>
                  )}

                  {activeLoanId === loan.id && (() => {
                    const isLender = loan.lender_id === currentUserId;
                    return (
                    <form
                      onSubmit={repaymentForm.handleSubmit(
                        onRecordRepayment,
                        onInvalidRepayment
                      )}
                      className="space-y-3 rounded-lg border border-slate-200 p-3 dark:border-slate-800"
                    >
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        <div className="space-y-1">
                          <Label>Payment type</Label>
                          <select
                            {...repaymentForm.register("repaymentKind")}
                            className="flex h-9 w-full rounded-lg border border-slate-200 bg-white px-3 py-1 text-sm dark:border-slate-800 dark:bg-slate-950"
                          >
                            <option value="quick">Quick Payment</option>
                            <option value="full">Full Payment</option>
                            <option value="instalment">Instalment</option>
                            <option value="flexible">Flexible</option>
                            <option value="long_term">Long-term</option>
                            {isLender && (
                              <option value="waiver">Waiver</option>
                            )}
                          </select>
                        </div>

                        <div className="space-y-1">
                          <Label>Amount (₹)</Label>
                          <Input {...repaymentForm.register("amountInr")} />
                        </div>

                        <div className="space-y-1">
                          <Label>Note (optional)</Label>
                          <Input
                            placeholder="UPI ref or reason..."
                            {...repaymentForm.register("note")}
                          />
                        </div>
                      </div>

                      {watchedRepaymentKind !== "waiver" && (
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                          <div className="space-y-1">
                            <Label>
                              {isLender
                                ? `From ${partnerName}'s account (debit)`
                                : "From your account (debit)"}
                            </Label>
                            <select
                              {...repaymentForm.register("accountId")}
                              className="flex h-9 w-full rounded-lg border border-slate-200 bg-white px-3 py-1 text-sm dark:border-slate-800 dark:bg-slate-950"
                            >
                              <option value="">No account adjustment</option>
                              {(isLender ? partnerAccounts : activeAccounts).map(
                                (a) => (
                                  <option key={a.id} value={a.id}>
                                    {"label" in a
                                      ? a.label
                                      : a.nickname || a.account_name}
                                  </option>
                                )
                              )}
                            </select>
                          </div>

                          <div className="space-y-1">
                            <Label>
                              {isLender
                                ? "To your account (credit)"
                                : `To ${partnerName}'s account (credit)`}
                            </Label>
                            <select
                              {...repaymentForm.register("destinationAccountId")}
                              className="flex h-9 w-full rounded-lg border border-slate-200 bg-white px-3 py-1 text-sm dark:border-slate-800 dark:bg-slate-950"
                            >
                              <option value="">No account credit</option>
                              {(isLender ? activeAccounts : partnerAccounts).map(
                                (a) => (
                                  <option key={a.id} value={a.id}>
                                    {"label" in a
                                      ? a.label
                                      : a.nickname || a.account_name}
                                  </option>
                                )
                              )}
                            </select>
                          </div>

                          <div className="space-y-1">
                            <Label>Payment channel</Label>
                            <select
                              {...repaymentForm.register("paymentChannel")}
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
                        </div>
                      )}

                      <div className="flex items-center gap-2">
                        <Button
                          type="submit"
                          size="sm"
                          disabled={repaymentForm.formState.isSubmitting}
                        >
                          {repaymentForm.formState.isSubmitting && (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          )}
                          Confirm
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => setActiveLoanId(null)}
                        >
                          Cancel
                        </Button>
                      </div>
                    </form>
                    );
                  })()}
                </CardContent>
              </Card>
            );
          })
        )}
      </div>

      {/* External Long-Term Payments (synced from Others) */}
      {externalPayments.length > 0 && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-base">
                External Long-Term Payments ({externalPayments.length})
              </CardTitle>
              <CardDescription>
                Recorded via Others for people outside this workspace
              </CardDescription>
            </div>
            <a
              href="/others"
              className="text-xs font-medium text-slate-600 underline hover:text-slate-900 dark:text-slate-400"
            >
              Manage in Others
            </a>
          </CardHeader>
          <CardContent className="space-y-2">
            {externalPayments.map((ext) => (
              <div
                key={ext.id}
                className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-800"
              >
                <div>
                  <p className="font-medium">
                    {ext.external_person_name} — {ext.description}
                  </p>
                  <p className="text-xs text-slate-500">
                    {ext.direction === "you_gave" ? "You paid" : "You received"}{" "}
                    · {formatDateIST(ext.payment_date)} ·{" "}
                    {ext.status.replace("_", " ")}
                  </p>
                </div>
                <span className="font-semibold tabular-nums">
                  {formatPaiseToINR(ext.outstanding_paise)}
                </span>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
