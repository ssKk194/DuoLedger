"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getAuthenticatedContext } from "@/lib/workspace/get-context";
import { rupeesToPaise } from "@/lib/ledger/math";
import { isFutureIST, parseISTToISO } from "@/lib/format";
import type { ActionResult } from "@/app/actions/auth";

const createExternalLongTermSchema = z.object({
  externalPersonName: z.string().trim().min(1, "Person name is required").max(120),
  direction: z.enum(["you_gave", "you_received"]),
  kind: z.enum(["personal", "temp_holding", "purchase_advance", "other_transfer"]),
  principalInr: z
    .string()
    .trim()
    .regex(/^\d+(\.\d{1,2})?$/, "Enter a positive INR amount"),
  paymentDate: z.string().min(1, "Payment date is required"),
  dueDate: z.string().optional().or(z.literal("")),
  interestType: z.enum(["none", "monthly", "yearly"]).default("none"),
  interestRatePct: z
    .string()
    .trim()
    .regex(/^\d+(\.\d{1,2})?$/, "Enter a valid interest %")
    .optional()
    .or(z.literal("")),
  description: z.string().trim().min(2, "Description is required").max(240),
  accountId: z.string().uuid().optional().or(z.literal("")),
  paymentChannel: z.enum([
    "upi",
    "phonepe",
    "bhim",
    "samsung_pay",
    "whatsapp_pay",
    "debit_card",
    "netbanking",
    "cash",
    "other",
  ]),
  visibility: z.enum(["private", "shared_summary", "fully_shared"]).default("private"),
});

const recordExternalRepaymentSchema = z.object({
  externalPaymentId: z.string().uuid(),
  repaymentKind: z.enum([
    "quick",
    "full",
    "instalment",
    "flexible",
    "long_term",
    "waiver",
  ]),
  amountInr: z
    .string()
    .trim()
    .regex(/^\d+(\.\d{1,2})?$/, "Enter a positive INR amount"),
  accountId: z.string().uuid().optional().or(z.literal("")),
  paymentChannel: z.enum([
    "upi",
    "phonepe",
    "bhim",
    "samsung_pay",
    "whatsapp_pay",
    "debit_card",
    "netbanking",
    "cash",
    "other",
  ]),
  note: z.string().trim().max(240).default(""),
});

export async function createExternalLongTermPaymentAction(
  values: unknown
): Promise<ActionResult> {
  const parsed = createExternalLongTermSchema.safeParse(values);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid details",
    };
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

  let paymentDateISO: string;
  try {
    if (isFutureIST(parsed.data.paymentDate)) {
      return { ok: false, error: "Payment date cannot be in the future." };
    }
    paymentDateISO = parseISTToISO(parsed.data.paymentDate);
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  const interestType = parsed.data.interestType ?? "none";
  const interestRateBps =
    interestType !== "none" && parsed.data.interestRatePct
      ? Math.round(Number.parseFloat(parsed.data.interestRatePct) * 100)
      : 0;

  let linkedTxId: string | null = null;
  if (parsed.data.accountId) {
    const txType =
      parsed.data.direction === "you_gave"
        ? parsed.data.kind === "temp_holding"
          ? "temp_holding"
          : parsed.data.kind === "purchase_advance"
            ? "purchase_advance"
            : "loan"
        : "adjustment";

    const { data: txId, error: txErr } = await supabase.rpc(
      "create_transaction_atomic",
      {
        p_workspace_id: ctx.workspace!.id,
        p_actual_payer_id: ctx.user.id,
        p_account_id: parsed.data.accountId,
        p_destination_account_id: null,
        p_payment_channel: parsed.data.paymentChannel,
        p_transaction_type: txType,
        p_amount_paise: principalPaise,
        p_occurred_at: paymentDateISO,
        p_category: "External Long-Term Payment",
        p_merchant_or_source: parsed.data.externalPersonName,
        p_description: `${parsed.data.direction === "you_gave" ? "Paid to" : "Received from"} ${parsed.data.externalPersonName}: ${parsed.data.description}`,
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

  const { error } = await supabase.from("external_long_term_payments").insert({
    workspace_id: ctx.workspace!.id,
    owner_id: ctx.user.id,
    external_person_name: parsed.data.externalPersonName,
    direction: parsed.data.direction,
    kind: parsed.data.kind,
    principal_paise: principalPaise,
    outstanding_paise: principalPaise,
    payment_date: parsed.data.paymentDate,
    due_date: parsed.data.dueDate || null,
    interest_type: interestType,
    interest_rate_bps: interestRateBps,
    description: parsed.data.description,
    visibility: parsed.data.visibility,
    linked_transaction_id: linkedTxId,
  });

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath("/others");
  revalidatePath("/loans");
  revalidatePath("/transactions");
  revalidatePath("/accounts");
  revalidatePath("/dashboard");
  return {
    ok: true,
    message:
      "External long-term payment saved to Others, Long-Term Payments, and Transactions.",
  };
}

export async function recordExternalLongTermRepaymentAction(
  values: unknown
): Promise<ActionResult> {
  const parsed = recordExternalRepaymentSchema.safeParse(values);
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
  const { error } = await supabase.rpc(
    "record_external_long_term_repayment_atomic",
    {
      p_external_payment_id: parsed.data.externalPaymentId,
      p_repayment_kind: parsed.data.repaymentKind,
      p_amount_paise: amountPaise,
      p_account_id:
        parsed.data.repaymentKind === "waiver"
          ? null
          : parsed.data.accountId || null,
      p_payment_channel: parsed.data.paymentChannel,
      p_note: parsed.data.note,
    }
  );

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath("/others");
  revalidatePath("/loans");
  revalidatePath("/transactions");
  revalidatePath("/accounts");
  revalidatePath("/dashboard");
  return {
    ok: true,
    message:
      parsed.data.repaymentKind === "waiver"
        ? "External waiver recorded."
        : "External instalment recorded & account updated.",
  };
}

export async function deleteExternalLongTermPaymentAction(
  externalPaymentId: string
): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.rpc(
    "delete_external_long_term_payment_atomic",
    {
      p_external_payment_id: externalPaymentId,
    }
  );

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath("/others");
  revalidatePath("/loans");
  revalidatePath("/transactions");
  revalidatePath("/accounts");
  revalidatePath("/dashboard");
  return {
    ok: true,
    message: "External long-term payment deleted and account balances updated.",
  };
}

export async function updateExternalLongTermDueDateAction(
  externalPaymentId: string,
  dueDate: string | null
): Promise<{ ok: boolean; message?: string; error?: string }> {
  const ctx = await getAuthenticatedContext({ requireWorkspace: true });
  const trimmed = dueDate?.trim() || null;
  if (trimmed && !/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return { ok: false, error: "Invalid due date format (YYYY-MM-DD)." };
  }

  const supabase = await createClient();
  const { data: ext, error: fetchErr } = await supabase
    .from("external_long_term_payments")
    .select("id, owner_id, direction")
    .eq("id", externalPaymentId)
    .single();

  if (fetchErr || !ext) {
    return { ok: false, error: "External long-term payment not found." };
  }

  if (ext.owner_id !== ctx.user.id || ext.direction !== "you_gave") {
    return {
      ok: false,
      error: "Only the payer can set or change the due date.",
    };
  }

  const { error } = await supabase
    .from("external_long_term_payments")
    .update({ due_date: trimmed })
    .eq("id", externalPaymentId);

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath("/others");
  return {
    ok: true,
    message: trimmed ? `Due date set to ${trimmed}.` : "Due date cleared.",
  };
}
