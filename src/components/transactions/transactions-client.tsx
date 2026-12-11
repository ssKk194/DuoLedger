"use client";

import { useState, useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Plus, Loader2, Lock, Unlock, Pencil, Users, Paperclip, FileDown, Trash2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { createTransactionSchema } from "@/lib/validators/ledger";
import {
  createTransactionAction,
  deleteTransactionAction,
  unlockPersonalTransactionAction,
  updateUnlockedTransactionAction,
} from "@/app/actions/ledger";
import {
  formatPaiseToINR,
  formatDateTimeIST,
  isWithinTwoDays,
  getNowISTInput,
} from "@/lib/format";
import { rupeesToPaise } from "@/lib/ledger/math";
import { UpiPaymentHelper } from "@/components/shared/upi-payment-helper";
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
import type { z } from "zod";

type AccountRow = Database["public"]["Tables"]["accounts"]["Row"];
type DebitCardRow = Database["public"]["Tables"]["debit_cards"]["Row"];
type TransactionRow = Database["public"]["Tables"]["transactions"]["Row"];
type CreateTxInput = z.input<typeof createTransactionSchema>;

export function TransactionsClient({
  currentUserId,
  partnerName,
  partnerUpis,
  accounts,
  debitCards,
  transactions,
  defaultVisibility,
}: {
  currentUserId: string;
  partnerName: string | null;
  partnerUpis: UpiEntry[];
  accounts: AccountRow[];
  debitCards: DebitCardRow[];
  transactions: TransactionRow[];
  defaultVisibility: "private" | "shared_summary" | "fully_shared";
}) {
  const [msg, setMsg] = useState<{
    type: "success" | "destructive";
    text: string;
  } | null>(null);
  const [filterType, setFilterType] = useState<string>("all");
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [unlockingId, setUnlockingId] = useState<string | null>(null);
  const [editingTx, setEditingTx] = useState<{
    id: string;
    description: string;
    amountInr: string;
  } | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [payingPartnerUpi, setPayingPartnerUpi] = useState(false);

  const nowLocal = getNowISTInput();

  const form = useForm<CreateTxInput>({
    resolver: zodResolver(createTransactionSchema),
    defaultValues: {
      transactionType: "expense",
      accountId: accounts[0]?.id ?? "",
      destinationAccountId: "",
      paymentChannel: "upi",
      amountInr: "",
      occurredAt: nowLocal,
      category: "Food & Dining",
      merchantOrSource: "",
      description: "",
      note: "",
      referenceNumber: "",
      visibility: defaultVisibility,
    },
  });

  const txType = form.watch("transactionType");
  const selectedAccountId = form.watch("accountId");
  const paymentChannelVal = form.watch("paymentChannel");
  const amountInrVal = form.watch("amountInr");
  const descVal = form.watch("description");

  const linkedCards = debitCards.filter(
    (c) => c.account_id === selectedAccountId
  );
  const hasLinkedCard = linkedCards.length > 0;

  useEffect(() => {
    if (!hasLinkedCard && paymentChannelVal === "debit_card") {
      form.setValue("paymentChannel", "upi");
    }
  }, [hasLinkedCard, paymentChannelVal, form]);

  let parsedAmountPaise = 0;
  try {
    if (amountInrVal) parsedAmountPaise = rupeesToPaise(amountInrVal);
  } catch {
    parsedAmountPaise = 0;
  }

  const isInterPersonType =
    txType === "reimbursement" ||
    txType === "advance" ||
    txType === "temp_holding" ||
    txType === "purchase_advance";

  const showUpiHelper =
    Boolean(partnerName) &&
    partnerUpis.length > 0 &&
    parsedAmountPaise > 0 &&
    (isInterPersonType || payingPartnerUpi);

  async function onSubmit(values: CreateTxInput) {
    setMsg(null);
    let attachmentPath: string | null = null;

    if (receiptFile) {
      if (receiptFile.size > 10 * 1024 * 1024) {
        setMsg({ type: "destructive", text: "Receipt must be 10 MB or smaller." });
        return;
      }
      if (
        receiptFile.type !== "application/pdf" &&
        !receiptFile.type.startsWith("image/")
      ) {
        setMsg({
          type: "destructive",
          text: "Only image or PDF receipts are allowed.",
        });
        return;
      }
      setUploading(true);
      const supabase = createClient();
      const ext = receiptFile.name.split(".").pop() || "jpg";
      const path = `${currentUserId}/receipts/${crypto.randomUUID()}.${ext}`;
      const { error: upErr } = await supabase.storage
        .from("duoledger-attachments")
        .upload(path, receiptFile, { upsert: false });
      setUploading(false);
      if (upErr) {
        setMsg({ type: "destructive", text: `Upload failed: ${upErr.message}` });
        return;
      }
      attachmentPath = path;
    }

    const res = await createTransactionAction(values, attachmentPath);
    if (res.ok) {
      setMsg({ type: "success", text: res.message ?? "Transaction saved." });
      setReceiptFile(null);
      form.reset({
        ...form.getValues(),
        amountInr: "",
        occurredAt: getNowISTInput(),
        merchantOrSource: "",
        description: "",
        note: "",
        referenceNumber: "",
      });
    } else {
      setMsg({ type: "destructive", text: res.error });
    }
  }

  async function handleViewReceipt(path: string) {
    const supabase = createClient();
    const { data, error } = await supabase.storage
      .from("duoledger-attachments")
      .createSignedUrl(path, 60);
    if (error || !data?.signedUrl) {
      setMsg({
        type: "destructive",
        text: error?.message ?? "Could not load receipt.",
      });
      return;
    }
    window.open(data.signedUrl, "_blank", "noopener,noreferrer");
  }

  async function handleDeleteTransaction(tx: TransactionRow) {
    if (
      !window.confirm(
        `Delete recent transaction "${tx.description}" (${formatPaiseToINR(tx.amount_paise)})?`
      )
    ) {
      return;
    }
    setMsg(null);
    setDeletingId(tx.id);
    const res = await deleteTransactionAction(tx.id);
    if (res.ok) {
      setMsg({ type: "success", text: res.message ?? "Transaction deleted." });
    } else {
      setMsg({ type: "destructive", text: res.error });
    }
    setDeletingId(null);
  }

  async function handleUnlockTransaction(tx: TransactionRow) {
    const reason = window.prompt(
      `Unlock "${tx.description}" for 30 minutes to edit or delete?\nEnter a short reason (logged in audit history):`
    );
    if (!reason || reason.trim().length < 3) {
      if (reason !== null) {
        setMsg({
          type: "destructive",
          text: "Please enter a reason of at least 3 characters.",
        });
      }
      return;
    }
    setMsg(null);
    setUnlockingId(tx.id);
    const res = await unlockPersonalTransactionAction(tx.id, reason.trim());
    if (res.ok) {
      setMsg({ type: "success", text: res.message ?? "Unlocked for 30 minutes." });
    } else {
      setMsg({ type: "destructive", text: res.error });
    }
    setUnlockingId(null);
  }

  async function handleSaveEdit() {
    if (!editingTx) return;
    setMsg(null);
    setSavingEdit(true);
    const res = await updateUnlockedTransactionAction({
      transactionId: editingTx.id,
      amountInr: editingTx.amountInr,
      description: editingTx.description,
    });
    if (res.ok) {
      setMsg({ type: "success", text: res.message ?? "Transaction updated." });
      setEditingTx(null);
    } else {
      setMsg({ type: "destructive", text: res.error });
    }
    setSavingEdit(false);
  }

  const accountMap = new Map(accounts.map((a) => [a.id, a]));
  const filtered =
    filterType === "all"
      ? transactions
      : transactions.filter((t) => t.transaction_type === filterType);

  return (
    <div className="space-y-6">
      {msg && <Alert variant={msg.type}>{msg.text}</Alert>}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Plus className="h-4 w-4" />
            Record Transaction
          </CardTitle>
          <CardDescription>
            Record income, personal expenses, internal transfers (e.g., ATM withdrawal to cash), or refunds.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {accounts.length === 0 ? (
            <Alert variant="warning">
              Add at least one bank or cash account in <strong>Accounts</strong>{" "}
              before recording transactions.
            </Alert>
          ) : (
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor="transactionType">Type</Label>
                  <select
                    id="transactionType"
                    {...form.register("transactionType")}
                    className="flex h-9 w-full rounded-lg border border-slate-200 bg-white px-3 py-1 text-sm dark:border-slate-800 dark:bg-slate-950"
                  >
                    <option value="expense">Expense</option>
                    <option value="income">Income</option>
                    <option value="internal_transfer">
                      Internal Transfer (e.g. ATM → Cash)
                    </option>
                    <option value="refund">Refund / Reversal</option>
                    <option value="reimbursement">Reimbursement</option>
                    <option value="advance">Advance</option>
                    <option value="adjustment">Adjustment</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="amountInr">Amount (₹)</Label>
                  <Input
                    id="amountInr"
                    placeholder="250.00"
                    {...form.register("amountInr")}
                  />
                  {form.formState.errors.amountInr && (
                    <p className="text-xs text-rose-600">
                      {form.formState.errors.amountInr.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="occurredAt">Date &amp; time (IST)</Label>
                    <button
                      type="button"
                      onClick={() => form.setValue("occurredAt", getNowISTInput())}
                      className="text-[11px] font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                    >
                      Set Now
                    </button>
                  </div>
                  <Input
                    id="occurredAt"
                    type="datetime-local"
                    max={getNowISTInput()}
                    {...form.register("occurredAt")}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor="accountId">
                    {txType === "internal_transfer"
                      ? "From account"
                      : "Account"}
                  </Label>
                  <select
                    id="accountId"
                    {...form.register("accountId")}
                    className="flex h-9 w-full rounded-lg border border-slate-200 bg-white px-3 py-1 text-sm dark:border-slate-800 dark:bg-slate-950"
                  >
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.nickname || a.account_name} (
                        {formatPaiseToINR(a.current_balance_paise)})
                      </option>
                    ))}
                  </select>
                </div>

                {txType === "internal_transfer" ? (
                  <div className="space-y-1.5">
                    <Label htmlFor="destinationAccountId">To account</Label>
                    <select
                      id="destinationAccountId"
                      {...form.register("destinationAccountId")}
                      className="flex h-9 w-full rounded-lg border border-slate-200 bg-white px-3 py-1 text-sm dark:border-slate-800 dark:bg-slate-950"
                    >
                      <option value="">Select destination...</option>
                      {accounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.nickname || a.account_name}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <Label htmlFor="paymentChannel">Payment channel</Label>
                    <select
                      id="paymentChannel"
                      {...form.register("paymentChannel")}
                      className="flex h-9 w-full rounded-lg border border-slate-200 bg-white px-3 py-1 text-sm dark:border-slate-800 dark:bg-slate-950"
                    >
                      <option value="upi">UPI</option>
                      <option value="phonepe">PhonePe</option>
                      <option value="bhim">BHIM</option>
                      <option value="samsung_pay">Samsung Pay</option>
                      <option value="whatsapp_pay">WhatsApp Pay</option>
                      {hasLinkedCard && (
                        <option value="debit_card">
                          Debit Card ({linkedCards.map((c) => `${c.card_name} •••• ${c.last_four}`).join(", ")})
                        </option>
                      )}
                      <option value="netbanking">Netbanking</option>
                      <option value="cash">Cash</option>
                      <option value="other">Other</option>
                    </select>
                  </div>
                )}

                <div className="space-y-1.5">
                  <Label htmlFor="visibility">Visibility</Label>
                  <select
                    id="visibility"
                    {...form.register("visibility")}
                    className="flex h-9 w-full rounded-lg border border-slate-200 bg-white px-3 py-1 text-sm dark:border-slate-800 dark:bg-slate-950"
                  >
                    <option value="private">Private (Only you)</option>
                    <option value="shared_summary">Shared Summary</option>
                    <option value="fully_shared">Fully Shared</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor="category">Category</Label>
                  <Input
                    id="category"
                    placeholder="Groceries, Salary, Emergency & Unexpected Expenses..."
                    {...form.register("category")}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="merchantOrSource">Merchant / source</Label>
                  <Input
                    id="merchantOrSource"
                    placeholder="Swiggy, Employer, ATM..."
                    {...form.register("merchantOrSource")}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="description">Description</Label>
                  <Input
                    id="description"
                    placeholder="Lunch, ATM withdrawal..."
                    {...form.register("description")}
                  />
                  {form.formState.errors.description && (
                    <p className="text-xs text-rose-600">
                      {form.formState.errors.description.message}
                    </p>
                  )}
                </div>
              </div>

              {partnerName && partnerUpis.length > 0 && !isInterPersonType && (
                <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                  <input
                    type="checkbox"
                    checked={payingPartnerUpi}
                    onChange={(e) => setPayingPartnerUpi(e.target.checked)}
                  />
                  Paying {partnerName} via UPI (show PhonePe / GPay / Paytm / BHIM / QR)
                </label>
              )}

              {showUpiHelper && partnerName && (
                <UpiPaymentHelper
                  recipientName={partnerName}
                  upiList={partnerUpis}
                  amountPaise={parsedAmountPaise}
                  note={descVal || `DuoLedger ${txType.replace("_", " ")}`}
                />
              )}

              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-dashed border-slate-300 px-3 text-xs text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-400">
                  <Paperclip className="h-3.5 w-3.5" />
                  <span className="max-w-[180px] truncate">
                    {receiptFile ? receiptFile.name : "Attach Bill / Receipt (optional)"}
                  </span>
                  <input
                    type="file"
                    accept="image/*,application/pdf"
                    className="hidden"
                    onChange={(e) => setReceiptFile(e.target.files?.[0] ?? null)}
                  />
                </label>

                <Button
                  type="submit"
                  disabled={form.formState.isSubmitting || uploading}
                >
                  {(form.formState.isSubmitting || uploading) && (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  )}
                  Save transaction
                </Button>
              </div>
            </form>
          )}
        </CardContent>
      </Card>

      {/* Transactions Table */}
      <Card>
        <CardHeader className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <CardTitle>Transaction History</CardTitle>
            <CardDescription>
              Private transactions are visible only to you. Recent entries can be deleted within 48 hours; older entries are locked.
            </CardDescription>
          </div>
          <select
            value={filterType}
            onChange={(e) => setFilterType(e.target.value)}
            className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs dark:border-slate-800 dark:bg-slate-950"
          >
            <option value="all">All types</option>
            <option value="expense">Expense</option>
            <option value="income">Income</option>
            <option value="shared_expense">Shared Expense</option>
            <option value="internal_transfer">Internal Transfer</option>
            <option value="settlement">Settlement</option>
            <option value="refund">Refund</option>
            <option value="loan_repayment">Loan Repayment</option>
          </select>
        </CardHeader>
        <CardContent>
          {filtered.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">
              No transactions match this filter yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs text-slate-500 dark:border-slate-800">
                    <th className="pb-2 font-medium">Date</th>
                    <th className="pb-2 font-medium">Description</th>
                    <th className="pb-2 font-medium">Account / Channel</th>
                    <th className="pb-2 font-medium">Type</th>
                    <th className="pb-2 font-medium">Visibility</th>
                    <th className="pb-2 text-right font-medium">Amount</th>
                    <th className="pb-2 text-right font-medium">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filtered.map((tx) => {
                    const acc = tx.account_id
                      ? accountMap.get(tx.account_id)
                      : null;
                    const isPositive =
                      tx.transaction_type === "income" ||
                      tx.transaction_type === "refund" ||
                      tx.transaction_type === "reimbursement";
                    const isSharedType =
                      tx.transaction_type === "shared_expense" ||
                      tx.transaction_type === "settlement" ||
                      tx.transaction_type === "reimbursement";
                    const isTemporarilyUnlocked = Boolean(
                      tx.unlocked_until &&
                        new Date(tx.unlocked_until).getTime() > Date.now()
                    );
                    const canModify =
                      tx.created_by === currentUserId &&
                      !isSharedType &&
                      (isWithinTwoDays(tx.created_at) || isTemporarilyUnlocked);
                    const canRequestUnlock =
                      tx.created_by === currentUserId &&
                      !isSharedType &&
                      !canModify;
                    const isEditing = editingTx?.id === tx.id;
                    return (
                      <tr key={tx.id}>
                        <td className="py-3 pr-3 whitespace-nowrap text-xs text-slate-500">
                          {formatDateTimeIST(tx.occurred_at)}
                        </td>
                        <td className="py-3 pr-3">
                          {isEditing ? (
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Input
                                value={editingTx.description}
                                onChange={(e) =>
                                  setEditingTx({
                                    ...editingTx,
                                    description: e.target.value,
                                  })
                                }
                                className="h-7 w-40 text-xs"
                                placeholder="Description"
                              />
                              <Input
                                value={editingTx.amountInr}
                                onChange={(e) =>
                                  setEditingTx({
                                    ...editingTx,
                                    amountInr: e.target.value,
                                  })
                                }
                                className="h-7 w-24 text-xs"
                                placeholder="Amount"
                              />
                              <Button
                                type="button"
                                size="sm"
                                disabled={savingEdit}
                                onClick={handleSaveEdit}
                                className="h-7 px-2 text-xs"
                              >
                                {savingEdit ? "Saving..." : "Save"}
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => setEditingTx(null)}
                                className="h-7 px-2 text-xs"
                              >
                                Cancel
                              </Button>
                            </div>
                          ) : (
                            <>
                              <p className="font-medium text-slate-900 dark:text-slate-100">
                                {tx.description}
                              </p>
                              <p className="text-xs text-slate-500">
                                {tx.category}
                                {tx.merchant_or_source
                                  ? ` · ${tx.merchant_or_source}`
                                  : ""}
                              </p>
                            </>
                          )}
                          {tx.attachment_path && (
                            <button
                              type="button"
                              onClick={() =>
                                handleViewReceipt(tx.attachment_path!)
                              }
                              className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-slate-700 underline hover:text-slate-900 dark:text-slate-300"
                            >
                              <FileDown className="h-3 w-3" />
                              View receipt
                            </button>
                          )}
                        </td>
                        <td className="py-3 pr-3 text-xs text-slate-600 dark:text-slate-400">
                          {acc ? acc.nickname || acc.account_name : "—"} ·{" "}
                          {tx.payment_channel.replace("_", " ")}
                        </td>
                        <td className="py-3 pr-3">
                          <Badge variant="secondary">
                            {tx.transaction_type.replace("_", " ")}
                          </Badge>
                        </td>
                        <td className="py-3 pr-3">
                          <Badge
                            variant={
                              tx.visibility === "private" ? "private" : "shared"
                            }
                            className="gap-1"
                          >
                            {tx.visibility === "private" ? (
                              <Lock className="h-3 w-3" />
                            ) : (
                              <Users className="h-3 w-3" />
                            )}
                            {tx.visibility.replace("_", " ")}
                          </Badge>
                        </td>
                        <td
                          className={`py-3 text-right font-semibold tabular-nums ${
                            isPositive
                              ? "text-emerald-600"
                              : "text-slate-900 dark:text-slate-100"
                          }`}
                        >
                          {isPositive ? "+" : ""}
                          {formatPaiseToINR(tx.amount_paise)}
                        </td>
                        <td className="py-3 pl-3 text-right">
                          {canModify ? (
                            <div className="inline-flex items-center gap-1">
                              {isTemporarilyUnlocked && (
                                <Badge variant="warning" className="text-[10px]">
                                  Unlocked 30m
                                </Badge>
                              )}
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() =>
                                  setEditingTx({
                                    id: tx.id,
                                    description: tx.description,
                                    amountInr: (tx.amount_paise / 100).toFixed(2),
                                  })
                                }
                                title="Edit transaction"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                disabled={deletingId === tx.id}
                                onClick={() => handleDeleteTransaction(tx)}
                                className="text-rose-600 hover:bg-rose-50 hover:text-rose-700 dark:hover:bg-rose-950/40"
                                title="Delete transaction"
                              >
                                {deletingId === tx.id ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <Trash2 className="h-3.5 w-3.5" />
                                )}
                              </Button>
                            </div>
                          ) : canRequestUnlock ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={unlockingId === tx.id}
                              onClick={() => handleUnlockTransaction(tx)}
                              className="h-7 gap-1 px-2 text-xs"
                              title="Locked after 48 hours — click to unlock for 30 minutes with a reason"
                            >
                              {unlockingId === tx.id ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <Unlock className="h-3 w-3" />
                              )}
                              Unlock
                            </Button>
                          ) : (
                            <Badge variant="secondary" className="gap-1">
                              <Lock className="h-3 w-3" />
                              {isSharedType ? "Shared" : "Locked"}
                            </Badge>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
