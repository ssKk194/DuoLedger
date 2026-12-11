"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import {
  getAuthenticatedContext,
  getFastActionContext,
} from "@/lib/workspace/get-context";
import { rupeesToPaise, computeTwoPersonSplits } from "@/lib/ledger/math";
import { parseISTToISO, isFutureIST } from "@/lib/format";
import {
  createAccountSchema,
  verifyBalanceSchema,
  createDebitCardSchema,
  createTransactionSchema,
  createSharedExpenseSchema,
  createSettlementSchema,
  createLoanSchema,
  recordLoanRepaymentSchema,
} from "@/lib/validators/ledger";
import type { ActionResult } from "@/app/actions/auth";

export async function createAccountAction(
  values: unknown
): Promise<ActionResult> {
  const parsed = createAccountSchema.safeParse(values);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid account details",
    };
  }

  const { userId, workspaceId } = await getFastActionContext();
  const supabase = await createClient();

  let openingPaise = 0;
  try {
    openingPaise = rupeesToPaise(parsed.data.openingBalanceInr);
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  const { error } = await supabase.from("accounts").insert({
    workspace_id: workspaceId,
    owner_id: userId,
    account_kind: parsed.data.accountKind,
    account_name: parsed.data.accountName,
    bank_name: parsed.data.accountKind === "cash" ? "Cash" : parsed.data.bankName,
    nickname: parsed.data.nickname,
    account_type:
      parsed.data.accountKind === "cash" ? "cash" : parsed.data.accountType,
    masked_number: parsed.data.maskedNumber,
    opening_balance_paise: openingPaise,
    current_balance_paise: openingPaise,
    visibility: parsed.data.visibility,
  });

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath("/accounts");
  revalidatePath("/dashboard");
  return { ok: true, message: "Account created." };
}

export async function verifyAccountBalanceAction(
  values: unknown
): Promise<ActionResult> {
  const parsed = verifyBalanceSchema.safeParse(values);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid balance",
    };
  }

  const ctx = await getAuthenticatedContext({ requireWorkspace: true });
  const supabase = await createClient();

  let verifiedPaise = 0;
  try {
    verifiedPaise = rupeesToPaise(parsed.data.verifiedBalanceInr);
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  const { error } = await supabase
    .from("accounts")
    .update({
      verified_balance_paise: verifiedPaise,
      verified_at: new Date().toISOString(),
    })
    .eq("id", parsed.data.accountId)
    .eq("owner_id", ctx.user.id);

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath("/accounts");
  return { ok: true, message: "Manual balance verification saved." };
}

export async function createDebitCardAction(
  values: unknown
): Promise<ActionResult> {
  const parsed = createDebitCardSchema.safeParse(values);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid debit card details",
    };
  }

  const ctx = await getAuthenticatedContext({ requireWorkspace: true });
  const supabase = await createClient();

  const { error } = await supabase.from("debit_cards").insert({
    workspace_id: ctx.workspace!.id,
    owner_id: ctx.user.id,
    account_id: parsed.data.accountId,
    card_name: parsed.data.cardName,
    last_four: parsed.data.lastFour,
    network: parsed.data.network,
  });

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath("/accounts");
  return { ok: true, message: "Debit card linked." };
}

export async function createTransactionAction(
  values: unknown,
  attachmentPath?: string | null
): Promise<ActionResult> {
  const parsed = createTransactionSchema.safeParse(values);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid transaction details",
    };
  }

  const { userId, workspaceId } = await getFastActionContext();
  const supabase = await createClient();

  let amountPaise = 0;
  try {
    amountPaise = rupeesToPaise(parsed.data.amountInr);
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  if (amountPaise <= 0) {
    return { ok: false, error: "Amount must be greater than ₹0.00" };
  }

  if (
    parsed.data.transactionType === "internal_transfer" &&
    !parsed.data.destinationAccountId
  ) {
    return {
      ok: false,
      error: "Select a destination account for an internal transfer.",
    };
  }

  let occurredAtISO: string;
  try {
    if (isFutureIST(parsed.data.occurredAt)) {
      return { ok: false, error: "Future date or time is not allowed." };
    }
    occurredAtISO = parseISTToISO(parsed.data.occurredAt);
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  const { data: txId, error } = await supabase.rpc("create_transaction_atomic", {
    p_workspace_id: workspaceId,
    p_actual_payer_id: userId,
    p_account_id: parsed.data.accountId,
    p_destination_account_id: parsed.data.destinationAccountId || null,
    p_payment_channel: parsed.data.paymentChannel,
    p_transaction_type: parsed.data.transactionType,
    p_amount_paise: amountPaise,
    p_occurred_at: occurredAtISO,
    p_category: parsed.data.category,
    p_merchant_or_source: parsed.data.merchantOrSource,
    p_description: parsed.data.description,
    p_note: parsed.data.note,
    p_reference_number: parsed.data.referenceNumber,
    p_visibility: parsed.data.visibility,
    p_splits: [],
  });

  if (error) {
    return { ok: false, error: error.message };
  }

  if (attachmentPath && txId) {
    await supabase
      .from("transactions")
      .update({ attachment_path: attachmentPath })
      .eq("id", txId)
      .eq("created_by", userId);
  }

  revalidatePath("/transactions");
  revalidatePath("/accounts");
  revalidatePath("/dashboard");
  return { ok: true, message: "Transaction recorded." };
}

export async function createSharedExpenseAction(
  values: unknown
): Promise<ActionResult> {
  const parsed = createSharedExpenseSchema.safeParse(values);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid shared expense",
    };
  }

  const ctx = await getAuthenticatedContext({ requireWorkspace: true });
  if (!ctx.partner) {
    return {
      ok: false,
      error: "Connect your partner in Settings before recording shared expenses.",
    };
  }

  let amountPaise = 0;
  try {
    amountPaise = rupeesToPaise(parsed.data.amountInr);
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  if (amountPaise <= 0) {
    return { ok: false, error: "Amount must be greater than ₹0.00" };
  }

  const payerId = parsed.data.actualPayerId;
  if (payerId !== ctx.user.id && payerId !== ctx.partner.id) {
    return { ok: false, error: "Invalid payer selected." };
  }

  const otherId = payerId === ctx.user.id ? ctx.partner.id : ctx.user.id;
  // Never deduct the logged-in user's bank account if the partner paid
  const effectiveAccountId =
    payerId === ctx.user.id ? parsed.data.accountId || null : null;

  let splits;
  try {
    splits = computeTwoPersonSplits({
      totalAmountPaise: amountPaise,
      payerId,
      partnerId: otherId,
      mode: parsed.data.splitMode,
      payerExactPaise: parsed.data.payerExactInr
        ? rupeesToPaise(parsed.data.payerExactInr)
        : undefined,
      payerPercentage: parsed.data.payerPercentage
        ? Number.parseFloat(parsed.data.payerPercentage)
        : undefined,
    });
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  let occurredAtISO: string;
  try {
    if (isFutureIST(parsed.data.occurredAt)) {
      return { ok: false, error: "Future date or time is not allowed." };
    }
    occurredAtISO = parseISTToISO(parsed.data.occurredAt);
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("create_transaction_atomic", {
    p_workspace_id: ctx.workspace!.id,
    p_actual_payer_id: payerId,
    p_account_id: effectiveAccountId,
    p_destination_account_id: null,
    p_payment_channel: parsed.data.paymentChannel,
    p_transaction_type: "shared_expense",
    p_amount_paise: amountPaise,
    p_occurred_at: occurredAtISO,
    p_category: parsed.data.category,
    p_merchant_or_source: parsed.data.merchantOrSource,
    p_description: parsed.data.description,
    p_note: parsed.data.note,
    p_reference_number: "",
    p_visibility: "shared_summary",
    p_splits: splits.map((s) => ({
      user_id: s.userId,
      share_amount_paise: s.shareAmountPaise,
      share_percentage: s.sharePercentage,
      split_mode: s.splitMode,
    })),
  });

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath("/shared-ledger");
  revalidatePath("/transactions");
  revalidatePath("/accounts");
  revalidatePath("/dashboard");
  return {
    ok: true,
    message: "Shared expense recorded and sent for partner review.",
  };
}

export async function reviewSharedTransactionAction(
  transactionId: string,
  decision: "approved" | "rejected",
  comment = "",
  accountId?: string | null
): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("review_shared_transaction", {
    p_transaction_id: transactionId,
    p_decision: decision,
    p_comment: comment,
    p_account_id: decision === "approved" ? accountId || null : null,
  });

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath("/shared-ledger");
  revalidatePath("/transactions");
  revalidatePath("/accounts");
  revalidatePath("/dashboard");
  return {
    ok: true,
    message: `Transaction ${decision}.`,
  };
}

export async function createSettlementAction(
  values: unknown
): Promise<ActionResult> {
  const parsed = createSettlementSchema.safeParse(values);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid settlement",
    };
  }

  const ctx = await getAuthenticatedContext({ requireWorkspace: true });
  const supabase = await createClient();

  let amountPaise = 0;
  try {
    amountPaise = rupeesToPaise(parsed.data.amountInr);
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  const { error } = await supabase.rpc("create_transaction_atomic", {
    p_workspace_id: ctx.workspace!.id,
    p_actual_payer_id: parsed.data.payerId,
    p_account_id: parsed.data.accountId || null,
    p_destination_account_id: parsed.data.destinationAccountId || null,
    p_payment_channel: parsed.data.paymentChannel,
    p_transaction_type: "settlement",
    p_amount_paise: amountPaise,
    p_occurred_at: new Date().toISOString(),
    p_category: "Settlement",
    p_merchant_or_source: "",
    p_description: parsed.data.description,
    p_note: "",
    p_reference_number: parsed.data.referenceNumber,
    p_visibility: "shared_summary",
    p_splits: [],
  });

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath("/shared-ledger");
  revalidatePath("/transactions");
  revalidatePath("/accounts");
  revalidatePath("/dashboard");
  return { ok: true, message: "Settlement recorded." };
}

export async function createLoanAction(values: unknown): Promise<ActionResult> {
  const parsed = createLoanSchema.safeParse(values);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid loan details",
    };
  }

  if (parsed.data.lenderId === parsed.data.borrowerId) {
    return { ok: false, error: "Payer and receiver must be different people." };
  }

  const ctx = await getAuthenticatedContext({ requireWorkspace: true });
  const supabase = await createClient();

  let principalPaise = 0;
  try {
    principalPaise = rupeesToPaise(parsed.data.principalInr);
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  if (principalPaise <= 0) {
    return { ok: false, error: "Amount must be greater than ₹0.00" };
  }

  let loanDateISO: string;
  try {
    if (isFutureIST(parsed.data.loanDate)) {
      return { ok: false, error: "Payment date cannot be in the future." };
    }
    loanDateISO = parseISTToISO(parsed.data.loanDate);
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  const interestType = parsed.data.interestType ?? "none";
  const interestRateBps =
    interestType !== "none" && parsed.data.interestRatePct
      ? Math.round(Number.parseFloat(parsed.data.interestRatePct) * 100)
      : 0;

  // Never deduct the logged-in user's bank account if the partner paid
  const effectiveAccountId =
    parsed.data.lenderId === ctx.user.id ? parsed.data.accountId || null : null;

  let linkedTxId: string | null = null;
  if (effectiveAccountId) {
    const { data: txId, error: txErr } = await supabase.rpc(
      "create_transaction_atomic",
      {
        p_workspace_id: ctx.workspace!.id,
        p_actual_payer_id: parsed.data.lenderId,
        p_account_id: effectiveAccountId,
        p_destination_account_id: null,
        p_payment_channel: parsed.data.paymentChannel,
        p_transaction_type:
          parsed.data.loanKind === "temp_holding"
            ? "temp_holding"
            : parsed.data.loanKind === "purchase_advance"
              ? "purchase_advance"
              : "loan",
        p_amount_paise: principalPaise,
        p_occurred_at: loanDateISO,
        p_category: "Long-Term Payments",
        p_merchant_or_source: "",
        p_description: parsed.data.description,
        p_note: "",
        p_reference_number: "",
        p_visibility: parsed.data.visibility,
        p_splits: [],
      }
    );
    if (txErr) {
      return { ok: false, error: txErr.message };
    }
    linkedTxId = txId;
  }

  const { error } = await supabase.from("loans").insert({
    workspace_id: ctx.workspace!.id,
    created_by: ctx.user.id,
    lender_id: parsed.data.lenderId,
    borrower_id: parsed.data.borrowerId,
    loan_kind: parsed.data.loanKind,
    principal_paise: principalPaise,
    outstanding_paise: principalPaise,
    loan_date: parsed.data.loanDate,
    due_date: parsed.data.dueDate || null,
    repayment_schedule: parsed.data.repaymentSchedule,
    description: parsed.data.description,
    approval_status: "pending_review",
    interest_type: interestType,
    interest_rate_bps: interestRateBps,
    visibility: parsed.data.visibility,
    linked_transaction_id: linkedTxId,
  });

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath("/loans");
  revalidatePath("/accounts");
  revalidatePath("/dashboard");
  return {
    ok: true,
    message: "Long-term payment recorded and sent for partner approval.",
  };
}

export async function reviewLongTermPaymentAction(
  loanId: string,
  decision: "approved" | "rejected",
  accountId?: string | null
): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("review_long_term_payment", {
    p_loan_id: loanId,
    p_decision: decision,
    p_account_id: decision === "approved" ? accountId || null : null,
  });

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath("/loans");
  revalidatePath("/accounts");
  revalidatePath("/transactions");
  revalidatePath("/dashboard");
  return {
    ok: true,
    message:
      decision === "rejected"
        ? "Long-term payment rejected and removed."
        : "Long-term payment approved.",
  };
}

export async function recordLoanRepaymentAction(
  values: unknown
): Promise<ActionResult> {
  const parsed = recordLoanRepaymentSchema.safeParse(values);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid payment details",
    };
  }

  let amountPaise = 0;
  try {
    amountPaise = rupeesToPaise(parsed.data.amountInr);
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("record_loan_repayment_atomic", {
    p_loan_id: parsed.data.loanId,
    p_repayment_kind: parsed.data.repaymentKind,
    p_amount_paise: amountPaise,
    p_account_id:
      parsed.data.repaymentKind === "waiver"
        ? null
        : parsed.data.accountId || null,
    p_payment_channel: parsed.data.paymentChannel,
    p_note: parsed.data.note,
    p_destination_account_id:
      parsed.data.repaymentKind === "waiver"
        ? null
        : parsed.data.destinationAccountId || null,
  });

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath("/loans");
  revalidatePath("/accounts");
  revalidatePath("/transactions");
  revalidatePath("/dashboard");
  return {
    ok: true,
    message:
      parsed.data.repaymentKind === "waiver"
        ? "Waiver recorded."
        : "Instalment recorded.",
  };
}

export async function deleteAccountAction(
  accountId: string
): Promise<ActionResult> {
  const { userId, workspaceId } = await getFastActionContext();
  const supabase = await createClient();

  const { data: acc, error: fetchErr } = await supabase
    .from("accounts")
    .select("id, account_name, owner_id")
    .eq("id", accountId)
    .eq("owner_id", userId)
    .single();

  if (fetchErr || !acc) {
    return { ok: false, error: "Account not found." };
  }

  const { error } = await supabase
    .from("accounts")
    .delete()
    .eq("id", accountId)
    .eq("owner_id", userId);

  if (error) {
    if (error.code === "23503") {
      return {
        ok: false,
        error:
          "Cannot delete an account that has existing transactions. Remove or reassign its transactions first.",
      };
    }
    return { ok: false, error: error.message };
  }

  await supabase.from("audit_logs").insert({
    workspace_id: workspaceId,
    actor_id: userId,
    action: "account.deleted",
    entity_type: "account",
    entity_id: accountId,
    visibility: "private",
    metadata: { account_name: acc.account_name },
  });

  revalidatePath("/accounts");
  revalidatePath("/dashboard");
  return { ok: true, message: "Account deleted." };
}

export async function requestSharedTransactionDeleteAction(
  transactionId: string,
  reason = ""
): Promise<ActionResult> {
  const supabase = await createClient();
  const { data: result, error } = await supabase.rpc(
    "request_shared_transaction_delete",
    {
      p_transaction_id: transactionId,
      p_reason: reason,
    }
  );

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath("/shared-ledger");
  revalidatePath("/transactions");
  revalidatePath("/accounts");
  revalidatePath("/dashboard");

  return {
    ok: true,
    message:
      result === "deleted"
        ? "Unapproved shared entry deleted."
        : "Delete request sent. Waiting for your partner's approval.",
  };
}

export async function reviewSharedTransactionDeleteAction(
  transactionId: string,
  approve: boolean
): Promise<ActionResult> {
  const supabase = await createClient();
  const { data: result, error } = await supabase.rpc(
    "review_shared_transaction_delete",
    {
      p_transaction_id: transactionId,
      p_approve: approve,
    }
  );

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath("/shared-ledger");
  revalidatePath("/transactions");
  revalidatePath("/accounts");
  revalidatePath("/dashboard");

  return {
    ok: true,
    message:
      result === "deleted"
        ? "Shared entry deleted with both participants' approval."
        : "Delete request rejected. Entry kept in shared ledger.",
  };
}

export async function deleteTransactionAction(
  transactionId: string
): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("delete_personal_transaction_atomic", {
    p_transaction_id: transactionId,
  });

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath("/transactions");
  revalidatePath("/accounts");
  revalidatePath("/dashboard");
  return { ok: true, message: "Transaction deleted." };
}

export async function unlockPersonalTransactionAction(
  transactionId: string,
  reason: string
): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("unlock_personal_transaction", {
    p_transaction_id: transactionId,
    p_reason: reason,
  });

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath("/transactions");
  return {
    ok: true,
    message: "Unlocked for 30 minutes. You can now edit or delete it.",
  };
}

export async function requestSharedUnlockAction(
  transactionId: string,
  reason: string
): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("request_shared_transaction_unlock", {
    p_transaction_id: transactionId,
    p_reason: reason,
  });

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath("/shared-ledger");
  return {
    ok: true,
    message: "Unlock request sent to your partner for approval.",
  };
}

export async function reviewSharedUnlockAction(
  transactionId: string,
  approve: boolean
): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("review_shared_transaction_unlock", {
    p_transaction_id: transactionId,
    p_approve: approve,
  });

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath("/shared-ledger");
  return {
    ok: true,
    message: approve
      ? "Unlocked for 30 minutes. Either participant can now edit or request delete."
      : "Unlock request rejected.",
  };
}

export async function updateUnlockedTransactionAction(params: {
  transactionId: string;
  amountInr: string;
  description: string;
  category?: string;
  note?: string;
}): Promise<ActionResult> {
  let amountPaise = 0;
  try {
    amountPaise = rupeesToPaise(params.amountInr);
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("update_unlocked_transaction_atomic", {
    p_transaction_id: params.transactionId,
    p_amount_paise: amountPaise,
    p_description: params.description,
    p_category: params.category ?? null,
    p_note: params.note ?? null,
  });

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath("/transactions");
  revalidatePath("/shared-ledger");
  revalidatePath("/accounts");
  revalidatePath("/dashboard");
  return { ok: true, message: "Transaction updated." };
}
