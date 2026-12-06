"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  Landmark,
  Banknote,
  CreditCard,
  Plus,
  CheckCircle2,
  Loader2,
  Lock,
  Trash2,
} from "lucide-react";
import {
  createAccountSchema,
  createDebitCardSchema,
} from "@/lib/validators/ledger";
import {
  createAccountAction,
  verifyAccountBalanceAction,
  createDebitCardAction,
  deleteAccountAction,
} from "@/app/actions/ledger";
import { formatPaiseToINR, formatDateIST } from "@/lib/format";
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
import type { z } from "zod";

type AccountRow = Database["public"]["Tables"]["accounts"]["Row"];
type DebitCardRow = Database["public"]["Tables"]["debit_cards"]["Row"];

type CreateAccountInput = z.input<typeof createAccountSchema>;
type CreateDebitCardInput = z.input<typeof createDebitCardSchema>;

export function AccountsClient({
  accounts,
  debitCards,
  currentUserId,
}: {
  accounts: AccountRow[];
  debitCards: DebitCardRow[];
  currentUserId: string;
}) {
  const [msg, setMsg] = useState<{
    type: "success" | "destructive";
    text: string;
  } | null>(null);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [verifyValue, setVerifyValue] = useState<string>("");
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const accountForm = useForm<CreateAccountInput>({
    resolver: zodResolver(createAccountSchema),
    defaultValues: {
      accountKind: "bank",
      accountName: "",
      bankName: "",
      nickname: "",
      accountType: "savings",
      maskedNumber: "",
      openingBalanceInr: "0.00",
      visibility: "private",
    },
  });

  const cardForm = useForm<CreateDebitCardInput>({
    resolver: zodResolver(createDebitCardSchema),
    defaultValues: {
      accountId: accounts.find((a) => a.account_kind === "bank")?.id ?? "",
      cardName: "",
      lastFour: "",
      network: "RuPay",
    },
  });

  const accountKind = accountForm.watch("accountKind");

  async function onCreateAccount(values: CreateAccountInput) {
    setMsg(null);
    const res = await createAccountAction(values);
    if (res.ok) {
      setMsg({ type: "success", text: res.message ?? "Account created." });
      accountForm.reset({
        accountKind: "bank",
        accountName: "",
        bankName: "",
        nickname: "",
        accountType: "savings",
        maskedNumber: "",
        openingBalanceInr: "0.00",
        visibility: "private",
      });
    } else {
      setMsg({ type: "destructive", text: res.error });
    }
  }

  async function onCreateCard(values: CreateDebitCardInput) {
    setMsg(null);
    const res = await createDebitCardAction(values);
    if (res.ok) {
      setMsg({ type: "success", text: res.message ?? "Debit card linked." });
      cardForm.reset({
        accountId: accounts.find((a) => a.account_kind === "bank")?.id ?? "",
        cardName: "",
        lastFour: "",
        network: "RuPay",
      });
    } else {
      setMsg({ type: "destructive", text: res.error });
    }
  }

  async function handleVerify(accountId: string) {
    setMsg(null);
    const res = await verifyAccountBalanceAction({
      accountId,
      verifiedBalanceInr: verifyValue,
    });
    if (res.ok) {
      setMsg({ type: "success", text: res.message ?? "Verified." });
      setVerifyingId(null);
      setVerifyValue("");
    } else {
      setMsg({ type: "destructive", text: res.error });
    }
  }

  async function handleDeleteAccount(accountId: string, accountLabel: string) {
    if (
      !window.confirm(
        `Delete account "${accountLabel}"? This only succeeds if no transactions are linked to it.`
      )
    ) {
      return;
    }
    setMsg(null);
    setDeletingId(accountId);
    const res = await deleteAccountAction(accountId);
    if (res.ok) {
      setMsg({ type: "success", text: res.message ?? "Account deleted." });
    } else {
      setMsg({ type: "destructive", text: res.error });
    }
    setDeletingId(null);
  }

  const ownAccounts = accounts.filter((a) => a.owner_id === currentUserId);
  const bankAccounts = ownAccounts.filter((a) => a.account_kind === "bank");
  const cashAccounts = ownAccounts.filter((a) => a.account_kind === "cash");
  const totalOwnBalance = ownAccounts.reduce(
    (sum, a) => sum + a.current_balance_paise,
    0
  );

  return (
    <div className="space-y-6">
      {msg && <Alert variant={msg.type}>{msg.text}</Alert>}

      {/* Summary Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-slate-500">
              Total Your Balances
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold tabular-nums">
              {formatPaiseToINR(totalOwnBalance)}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Across {ownAccounts.length} private account(s)
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-slate-500">
              Bank Accounts
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold tabular-nums">
              {formatPaiseToINR(
                bankAccounts.reduce((s, a) => s + a.current_balance_paise, 0)
              )}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {bankAccounts.length} bank account(s)
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-slate-500">
              Virtual Cash Wallet
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold tabular-nums">
              {formatPaiseToINR(
                cashAccounts.reduce((s, a) => s + a.current_balance_paise, 0)
              )}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {cashAccounts.length} cash account(s)
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Accounts List */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {ownAccounts.length === 0 ? (
          <Card className="lg:col-span-2">
            <CardContent className="py-8 text-center text-sm text-slate-500">
              No bank or cash accounts added yet. Create your first account below.
            </CardContent>
          </Card>
        ) : (
          ownAccounts.map((acc) => (
            <Card key={acc.id}>
              <CardHeader className="flex flex-row items-start justify-between gap-2 pb-3">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                    {acc.account_kind === "cash" ? (
                      <Banknote className="h-4 w-4" />
                    ) : (
                      <Landmark className="h-4 w-4" />
                    )}
                  </div>
                  <div>
                    <CardTitle className="text-base">
                      {acc.nickname || acc.account_name}
                    </CardTitle>
                    <CardDescription>
                      {acc.bank_name || "Cash"}
                      {acc.masked_number ? ` · •••• ${acc.masked_number}` : ""}
                      {" · "}
                      {acc.account_type}
                    </CardDescription>
                  </div>
                </div>
                <Badge variant="private" className="gap-1">
                  <Lock className="h-3 w-3" />
                  {acc.visibility}
                </Badge>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex items-baseline justify-between">
                  <span className="text-xs text-slate-500">
                    Calculated Balance
                  </span>
                  <span className="text-xl font-semibold tabular-nums">
                    {formatPaiseToINR(acc.current_balance_paise)}
                  </span>
                </div>

                {acc.verified_balance_paise !== null && (
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span className="flex items-center gap-1 text-emerald-600">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Verified{" "}
                      {acc.verified_at ? formatDateIST(acc.verified_at) : ""}
                    </span>
                    <span className="tabular-nums font-medium">
                      {formatPaiseToINR(acc.verified_balance_paise)}
                    </span>
                  </div>
                )}

                {verifyingId === acc.id ? (
                  <div className="flex items-center gap-2 pt-1">
                    <Input
                      placeholder="Actual balance (INR)"
                      value={verifyValue}
                      onChange={(e) => setVerifyValue(e.target.value)}
                    />
                    <Button
                      size="sm"
                      onClick={() => handleVerify(acc.id)}
                      type="button"
                    >
                      Save
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setVerifyingId(null)}
                      type="button"
                    >
                      Cancel
                    </Button>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      type="button"
                      onClick={() => {
                        setVerifyingId(acc.id);
                        setVerifyValue(
                          (acc.current_balance_paise / 100).toFixed(2)
                        );
                      }}
                    >
                      Verify physical / bank balance
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      type="button"
                      disabled={deletingId === acc.id}
                      onClick={() =>
                        handleDeleteAccount(
                          acc.id,
                          acc.nickname || acc.account_name
                        )
                      }
                      className="text-rose-600 hover:bg-rose-50 hover:text-rose-700 dark:hover:bg-rose-950/40"
                    >
                      {deletingId === acc.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5" />
                      )}
                      Delete
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          ))
        )}
      </div>

      {/* Add Account & Link Debit Card */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Plus className="h-4 w-4" />
              Add Bank or Cash Account
            </CardTitle>
            <CardDescription>
              Bank accounts are private by default. Never enter PINs, passwords, or OTPs.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form
              onSubmit={accountForm.handleSubmit(onCreateAccount)}
              className="space-y-4"
            >
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="accountKind">Account kind</Label>
                  <select
                    id="accountKind"
                    {...accountForm.register("accountKind")}
                    className="flex h-9 w-full rounded-lg border border-slate-200 bg-white px-3 py-1 text-sm dark:border-slate-800 dark:bg-slate-950"
                  >
                    <option value="bank">Bank Account</option>
                    <option value="cash">Virtual Cash Wallet</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="openingBalanceInr">Opening balance (₹)</Label>
                  <Input
                    id="openingBalanceInr"
                    placeholder="0.00"
                    {...accountForm.register("openingBalanceInr")}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="accountName">Account name</Label>
                  <Input
                    id="accountName"
                    placeholder={
                      accountKind === "cash"
                        ? "My Cash Wallet"
                        : "HDFC Savings"
                    }
                    {...accountForm.register("accountName")}
                  />
                  {accountForm.formState.errors.accountName && (
                    <p className="text-xs text-rose-600">
                      {accountForm.formState.errors.accountName.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="nickname">Nickname (optional)</Label>
                  <Input
                    id="nickname"
                    placeholder="Primary UPI"
                    {...accountForm.register("nickname")}
                  />
                </div>
              </div>

              {accountKind === "bank" && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="bankName">Bank name</Label>
                    <Input
                      id="bankName"
                      placeholder="HDFC Bank"
                      {...accountForm.register("bankName")}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="accountType">Type</Label>
                    <select
                      id="accountType"
                      {...accountForm.register("accountType")}
                      className="flex h-9 w-full rounded-lg border border-slate-200 bg-white px-3 py-1 text-sm dark:border-slate-800 dark:bg-slate-950"
                    >
                      <option value="savings">Savings</option>
                      <option value="current">Current</option>
                      <option value="salary">Salary</option>
                      <option value="other">Other</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="maskedNumber">Last 4 digits</Label>
                    <Input
                      id="maskedNumber"
                      maxLength={4}
                      placeholder="4321"
                      {...accountForm.register("maskedNumber")}
                    />
                  </div>
                </div>
              )}

              <Button
                type="submit"
                disabled={accountForm.formState.isSubmitting}
                className="w-full"
              >
                {accountForm.formState.isSubmitting && (
                  <Loader2 className="h-4 w-4 animate-spin" />
                )}
                Add account
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <CreditCard className="h-4 w-4" />
              Linked Debit Cards
            </CardTitle>
            <CardDescription>
              Store masked card labels (last 4 digits only) linked to your bank accounts.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {debitCards.length > 0 && (
              <ul className="space-y-2 text-sm">
                {debitCards.map((card) => (
                  <li
                    key={card.id}
                    className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-800"
                  >
                    <div>
                      <p className="font-medium">{card.card_name}</p>
                      <p className="text-xs text-slate-500">
                        {card.network} · •••• {card.last_four}
                      </p>
                    </div>
                    <Badge variant="secondary">{card.status}</Badge>
                  </li>
                ))}
              </ul>
            )}

            <form
              onSubmit={cardForm.handleSubmit(onCreateCard)}
              className="space-y-3 border-t border-slate-100 pt-3 dark:border-slate-800"
            >
              <div className="space-y-1.5">
                <Label htmlFor="cardAccountId">Bank account</Label>
                <select
                  id="cardAccountId"
                  {...cardForm.register("accountId")}
                  className="flex h-9 w-full rounded-lg border border-slate-200 bg-white px-3 py-1 text-sm dark:border-slate-800 dark:bg-slate-950"
                >
                  <option value="">Select bank account...</option>
                  {bankAccounts.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.nickname || b.account_name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-2 space-y-1.5">
                  <Label htmlFor="cardName">Card label</Label>
                  <Input
                    id="cardName"
                    placeholder="HDFC Millennia Debit"
                    {...cardForm.register("cardName")}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="lastFour">Last 4</Label>
                  <Input
                    id="lastFour"
                    maxLength={4}
                    placeholder="8899"
                    {...cardForm.register("lastFour")}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="network">Network</Label>
                <Input
                  id="network"
                  placeholder="Visa / Mastercard / RuPay"
                  {...cardForm.register("network")}
                />
              </div>

              <Button
                type="submit"
                variant="outline"
                disabled={
                  cardForm.formState.isSubmitting || bankAccounts.length === 0
                }
                className="w-full"
              >
                {cardForm.formState.isSubmitting && (
                  <Loader2 className="h-4 w-4 animate-spin" />
                )}
                Link debit card
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
