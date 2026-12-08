"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { HandCoins, Loader2, CheckCircle2 } from "lucide-react";
import {
  createLoanSchema,
  recordLoanRepaymentSchema,
} from "@/lib/validators/ledger";
import {
  createLoanAction,
  recordLoanRepaymentAction,
} from "@/app/actions/ledger";
import { formatPaiseToINR, formatDateIST, getTodayISTInput } from "@/lib/format";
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
import type { z } from "zod";

type LoanRow = Database["public"]["Tables"]["loans"]["Row"];
type RepaymentRow = Database["public"]["Tables"]["loan_repayments"]["Row"];
type AccountRow = Database["public"]["Tables"]["accounts"]["Row"];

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
  loans,
}: {
  currentUserId: string;
  currentUserName: string;
  partnerId: string | null;
  partnerName: string | null;
  partnerUpis: UpiEntry[];
  accounts: AccountRow[];
  loans: LoanWithRepayments[];
}) {
  const [msg, setMsg] = useState<{
    type: "success" | "destructive";
    text: string;
  } | null>(null);
  const [activeLoanId, setActiveLoanId] = useState<string | null>(null);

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
      accountId: accounts[0]?.id ?? "",
      paymentChannel: "upi",
      visibility: "shared_summary",
    },
  });

  const repaymentForm = useForm<RecordRepaymentInput>({
    resolver: zodResolver(recordLoanRepaymentSchema),
    defaultValues: {
      loanId: "",
      repaymentKind: "flexible",
      amountInr: "",
      accountId: accounts[0]?.id ?? "",
      paymentChannel: "upi",
      note: "",
    },
  });

  if (!partnerId || !partnerName) {
    return (
      <Alert variant="warning">
        Connect your partner in <strong>Settings &amp; Security</strong> to
        track inter-person loans, temporary holdings, and purchase advances.
      </Alert>
    );
  }

  async function onCreateLoan(values: CreateLoanInput) {
    setMsg(null);
    const res = await createLoanAction(values);
    if (res.ok) {
      setMsg({ type: "success", text: res.message ?? "Loan recorded." });
      loanForm.reset({
        ...loanForm.getValues(),
        principalInr: "",
        description: "",
        repaymentSchedule: "",
        dueDate: "",
      });
    } else {
      setMsg({ type: "destructive", text: res.error });
    }
  }

  async function onRecordRepayment(values: RecordRepaymentInput) {
    setMsg(null);
    const res = await recordLoanRepaymentAction(values);
    if (res.ok) {
      setMsg({ type: "success", text: res.message ?? "Repayment recorded." });
      setActiveLoanId(null);
      repaymentForm.reset();
    } else {
      setMsg({ type: "destructive", text: res.error });
    }
  }

  function nameFor(userId: string) {
    return userId === currentUserId ? currentUserName : partnerName!;
  }

  const totalOutstandingPaise = loans
    .filter((l) => l.status === "active" || l.status === "partially_repaid")
    .reduce((s, l) => s + l.outstanding_paise, 0);

  return (
    <div className="space-y-6">
      {msg && <Alert variant={msg.type}>{msg.text}</Alert>}

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium text-slate-500">
            Total Active Outstanding Loans &amp; Advances
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-2xl font-semibold tabular-nums">
            {formatPaiseToINR(totalOutstandingPaise)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Loans and repayments do not distort income or expense totals.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <HandCoins className="h-4 w-4" />
            Record Loan or Advance
          </CardTitle>
          <CardDescription>
            Supports standard loans, temporary money holdings, and purchase advances.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={loanForm.handleSubmit(onCreateLoan)}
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
                  <option value="loan">Personal Loan</option>
                  <option value="temp_holding">Temporary Money Holding</option>
                  <option value="purchase_advance">Purchase Advance</option>
                  <option value="other_transfer">Other Inter-Person Transfer</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="lenderId">Lender (who gave)</Label>
                <select
                  id="lenderId"
                  {...loanForm.register("lenderId")}
                  onChange={(e) => {
                    const lender = e.target.value;
                    loanForm.setValue("lenderId", lender);
                    loanForm.setValue(
                      "borrowerId",
                      lender === currentUserId ? partnerId : currentUserId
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
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="loanDate">Loan date</Label>
                <Input
                  id="loanDate"
                  type="date"
                  max={today}
                  {...loanForm.register("loanDate")}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="dueDate">Due date (optional)</Label>
                <Input
                  id="dueDate"
                  type="date"
                  {...loanForm.register("dueDate")}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="repaymentSchedule">Schedule (optional)</Label>
                <Input
                  id="repaymentSchedule"
                  placeholder="Monthly ₹500, Flexible..."
                  {...loanForm.register("repaymentSchedule")}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="loanDesc">Description</Label>
                <Input
                  id="loanDesc"
                  placeholder="Train ticket advance, medical holding..."
                  {...loanForm.register("description")}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="loanAccount">Source account (optional)</Label>
                <select
                  id="loanAccount"
                  {...loanForm.register("accountId")}
                  className="flex h-9 w-full rounded-lg border border-slate-200 bg-white px-3 py-1 text-sm dark:border-slate-800 dark:bg-slate-950"
                >
                  <option value="">No account balance adjustment</option>
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.nickname || a.account_name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <Button type="submit" disabled={loanForm.formState.isSubmitting}>
              {loanForm.formState.isSubmitting && (
                <Loader2 className="h-4 w-4 animate-spin" />
              )}
              Record loan
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Loans List */}
      <div className="space-y-4">
        {loans.length === 0 ? (
          <Card>
            <CardContent className="py-8 text-center text-sm text-slate-500">
              No loans or advances recorded yet.
            </CardContent>
          </Card>
        ) : (
          loans.map((loan) => {
            const isOpen =
              loan.status === "active" || loan.status === "partially_repaid";
            return (
              <Card key={loan.id}>
                <CardHeader className="flex flex-col justify-between gap-2 pb-3 sm:flex-row sm:items-center">
                  <div>
                    <div className="flex items-center gap-2">
                      <CardTitle className="text-base">
                        {loan.description}
                      </CardTitle>
                      <Badge
                        variant={
                          loan.status === "repaid" || loan.status === "waived"
                            ? "shared"
                            : "warning"
                        }
                      >
                        {loan.status.replace("_", " ")}
                      </Badge>
                    </div>
                    <CardDescription>
                      {nameFor(loan.lender_id)} lent to{" "}
                      {nameFor(loan.borrower_id)} · {formatDateIST(loan.loan_date)}
                      {loan.due_date ? ` · Due ${formatDateIST(loan.due_date)}` : ""}
                    </CardDescription>
                  </div>

                  <div className="text-left sm:text-right">
                    <p className="text-xs text-slate-500">Outstanding</p>
                    <p className="text-lg font-semibold tabular-nums">
                      {formatPaiseToINR(loan.outstanding_paise)}
                      <span className="ml-1 text-xs font-normal text-slate-400">
                        / {formatPaiseToINR(loan.principal_paise)}
                      </span>
                    </p>
                  </div>
                </CardHeader>

                <CardContent className="space-y-3">
                  {loan.repayments.length > 0 && (
                    <div className="space-y-1.5 rounded-lg bg-slate-50 p-3 text-xs dark:bg-slate-900">
                      <p className="font-semibold text-slate-600 dark:text-slate-300">
                        Repayment &amp; Waiver History
                      </p>
                      {loan.repayments.map((rep) => (
                        <div
                          key={rep.id}
                          className="flex items-center justify-between"
                        >
                          <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400">
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                            {rep.repayment_kind === "waiver"
                              ? "Debt Forgiveness / Waiver"
                              : `${rep.repayment_kind} repayment`}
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
                            amountPaise={loan.outstanding_paise}
                            note={`Loan: ${loan.description}`}
                          />
                        )}
                      <div className="flex flex-wrap gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setActiveLoanId(loan.id);
                            repaymentForm.reset({
                              loanId: loan.id,
                              repaymentKind: "flexible",
                              amountInr: (loan.outstanding_paise / 100).toFixed(2),
                              accountId: accounts[0]?.id ?? "",
                              paymentChannel: "upi",
                              note: "",
                            });
                          }}
                        >
                          Record repayment or waiver
                        </Button>
                      </div>
                    </div>
                  )}

                  {activeLoanId === loan.id && (
                    <form
                      onSubmit={repaymentForm.handleSubmit(onRecordRepayment)}
                      className="space-y-3 rounded-lg border border-slate-200 p-3 dark:border-slate-800"
                    >
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        <div className="space-y-1">
                          <Label>Repayment type</Label>
                          <select
                            {...repaymentForm.register("repaymentKind")}
                            className="flex h-9 w-full rounded-lg border border-slate-200 bg-white px-3 py-1 text-sm dark:border-slate-800 dark:bg-slate-950"
                          >
                            <option value="quick">Quick Repayment</option>
                            <option value="full">Full Repayment</option>
                            <option value="instalment">Instalment</option>
                            <option value="flexible">Flexible</option>
                            <option value="long_term">Long-term</option>
                            <option value="waiver">
                              Debt Forgiveness / Waiver
                            </option>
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
