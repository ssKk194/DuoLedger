"use server";

import { revalidatePath } from "next/cache";
import { extractText } from "unpdf";
import { createClient } from "@/lib/supabase/server";
import { getAuthenticatedContext } from "@/lib/workspace/get-context";
import { rupeesToPaise } from "@/lib/ledger/math";
import { isWithinTwoDays, parseISTToISO, isFutureIST } from "@/lib/format";
import {
  parseTrainTicketPdfText,
  type ExtractedTrainTicket,
} from "@/lib/imports/pdf-parser";
import {
  createBudgetSchema,
  createAllowanceSchema,
  recordFundingDepositSchema,
  createRecurringSchema,
  createOrderSchema,
  createTrainTicketSchema,
} from "@/lib/validators/modules";
import type { ActionResult } from "@/app/actions/auth";

export async function createBudgetAction(values: unknown): Promise<ActionResult> {
  const parsed = createBudgetSchema.safeParse(values);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid budget" };
  }
  const ctx = await getAuthenticatedContext({ requireWorkspace: true });
  const supabase = await createClient();

  const limitPaise = rupeesToPaise(parsed.data.limitInr);
  const { error } = await supabase.from("budgets").insert({
    workspace_id: ctx.workspace!.id,
    owner_id: ctx.user.id,
    name: parsed.data.name,
    category: parsed.data.category,
    period: parsed.data.period,
    limit_paise: limitPaise,
    rollover_enabled: parsed.data.rolloverEnabled,
    alert_threshold_pct: parsed.data.alertThresholdPct,
    purpose_note: parsed.data.purposeNote,
    is_shared: parsed.data.isShared,
    visibility: parsed.data.isShared ? "shared_summary" : parsed.data.visibility,
  });

  if (error) return { ok: false, error: error.message };
  revalidatePath("/budgets");
  return { ok: true, message: "Budget created." };
}

export async function createAllowanceAction(values: unknown): Promise<ActionResult> {
  const parsed = createAllowanceSchema.safeParse(values);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid allowance" };
  }
  const ctx = await getAuthenticatedContext({ requireWorkspace: true });
  const supabase = await createClient();

  const { error } = await supabase.from("parental_allowances").insert({
    workspace_id: ctx.workspace!.id,
    owner_id: ctx.user.id,
    month_key: parsed.data.monthKey,
    source: parsed.data.source,
    expected_paise: rupeesToPaise(parsed.data.expectedInr),
    purpose: parsed.data.purpose,
    visibility: parsed.data.visibility,
  });

  if (error) return { ok: false, error: error.message };
  revalidatePath("/budgets");
  return { ok: true, message: "Expected allowance saved." };
}

export async function recordFundingDepositAction(values: unknown): Promise<ActionResult> {
  const parsed = recordFundingDepositSchema.safeParse(values);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid deposit" };
  }
  const ctx = await getAuthenticatedContext({ requireWorkspace: true });
  const supabase = await createClient();
  const amountPaise = rupeesToPaise(parsed.data.amountInr);

  if (isFutureIST(parsed.data.depositDate)) {
    return { ok: false, error: "Deposit date cannot be in the future." };
  }

  let linkedTxId: string | null = null;
  if (parsed.data.accountId) {
    const { data: txId, error: txErr } = await supabase.rpc("create_transaction_atomic", {
      p_workspace_id: ctx.workspace!.id,
      p_actual_payer_id: ctx.user.id,
      p_account_id: parsed.data.accountId,
      p_destination_account_id: null,
      p_payment_channel: "netbanking",
      p_transaction_type: "income",
      p_amount_paise: amountPaise,
      p_occurred_at: parseISTToISO(parsed.data.depositDate),
      p_category: "Parental Funding",
      p_merchant_or_source: parsed.data.source,
      p_description: `${parsed.data.source}: ${parsed.data.purpose || "Allowance deposit"}`,
      p_note: parsed.data.isRegular ? "Regular allowance" : "Additional funding",
      p_reference_number: "",
      p_visibility: parsed.data.visibility,
      p_splits: [],
    });
    if (txErr) return { ok: false, error: txErr.message };
    linkedTxId = txId;
  }

  const { error } = await supabase.from("parental_funding_deposits").insert({
    workspace_id: ctx.workspace!.id,
    owner_id: ctx.user.id,
    allowance_id: parsed.data.allowanceId || null,
    deposit_date: parsed.data.depositDate,
    source: parsed.data.source,
    amount_paise: amountPaise,
    purpose: parsed.data.purpose,
    is_regular: parsed.data.isRegular,
    account_id: parsed.data.accountId || null,
    linked_transaction_id: linkedTxId,
    visibility: parsed.data.visibility,
  });

  if (error) return { ok: false, error: error.message };
  revalidatePath("/budgets");
  revalidatePath("/accounts");
  revalidatePath("/transactions");
  revalidatePath("/dashboard");
  return { ok: true, message: "Funding deposit recorded." };
}

export async function createRecurringAction(values: unknown): Promise<ActionResult> {
  const parsed = createRecurringSchema.safeParse(values);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid subscription" };
  }
  const ctx = await getAuthenticatedContext({ requireWorkspace: true });
  const supabase = await createClient();

  const { error } = await supabase.from("recurring_payments").insert({
    workspace_id: ctx.workspace!.id,
    owner_id: ctx.user.id,
    name: parsed.data.name,
    category: parsed.data.category,
    recurrence: parsed.data.recurrence,
    custom_days: parsed.data.customDays ?? null,
    expected_amount_paise: rupeesToPaise(parsed.data.expectedInr),
    is_variable_amount: parsed.data.isVariableAmount,
    next_renewal_date: parsed.data.nextRenewalDate,
    account_id: parsed.data.accountId || null,
    payment_channel: parsed.data.paymentChannel,
    is_shared: parsed.data.isShared,
    visibility: parsed.data.isShared ? "shared_summary" : parsed.data.visibility,
    note: parsed.data.note,
  });

  if (error) return { ok: false, error: error.message };
  revalidatePath("/recurring");
  return { ok: true, message: "Recurring payment scheduled." };
}

export async function confirmRecurringPaymentAction(
  recurringId: string,
  actionType: "confirmed" | "missed" | "cancelled"
): Promise<ActionResult> {
  const ctx = await getAuthenticatedContext({ requireWorkspace: true });
  const supabase = await createClient();

  const { data: rec, error: fetchErr } = await supabase
    .from("recurring_payments")
    .select("*")
    .eq("id", recurringId)
    .single();

  if (fetchErr || !rec) return { ok: false, error: "Subscription not found." };

  if (actionType === "cancelled") {
    const { error } = await supabase
      .from("recurring_payments")
      .update({ status: "cancelled" })
      .eq("id", recurringId);
    if (error) return { ok: false, error: error.message };
    revalidatePath("/recurring");
    return { ok: true, message: "Subscription cancelled." };
  }

  let linkedTxId: string | null = null;
  if (actionType === "confirmed" && rec.account_id) {
    const { data: txId, error: txErr } = await supabase.rpc("create_transaction_atomic", {
      p_workspace_id: ctx.workspace!.id,
      p_actual_payer_id: ctx.user.id,
      p_account_id: rec.account_id,
      p_destination_account_id: null,
      p_payment_channel: rec.payment_channel,
      p_transaction_type: "expense",
      p_amount_paise: rec.expected_amount_paise,
      p_occurred_at: new Date().toISOString(),
      p_category: rec.category,
      p_merchant_or_source: rec.name,
      p_description: `Subscription payment: ${rec.name}`,
      p_note: rec.note,
      p_reference_number: "",
      p_visibility: rec.visibility,
      p_splits: [],
    });
    if (txErr) return { ok: false, error: txErr.message };
    linkedTxId = txId;
  }

  await supabase.from("recurring_payment_logs").insert({
    recurring_id: recurringId,
    owner_id: ctx.user.id,
    status: actionType,
    paid_amount_paise: actionType === "confirmed" ? rec.expected_amount_paise : 0,
    linked_transaction_id: linkedTxId,
  });

  // Advance next renewal date
  const nextDate = new Date(rec.next_renewal_date);
  if (rec.recurrence === "weekly") nextDate.setDate(nextDate.getDate() + 7);
  else if (rec.recurrence === "monthly") nextDate.setMonth(nextDate.getMonth() + 1);
  else if (rec.recurrence === "yearly") nextDate.setFullYear(nextDate.getFullYear() + 1);
  else nextDate.setDate(nextDate.getDate() + (rec.custom_days ?? 30));

  await supabase
    .from("recurring_payments")
    .update({ next_renewal_date: nextDate.toISOString().slice(0, 10) })
    .eq("id", recurringId);

  revalidatePath("/recurring");
  revalidatePath("/transactions");
  revalidatePath("/accounts");
  revalidatePath("/dashboard");
  return {
    ok: true,
    message:
      actionType === "confirmed"
        ? "Payment confirmed and logged as expense."
        : "Marked as missed payment.",
  };
}

export async function createOrderAction(values: unknown): Promise<ActionResult> {
  const parsed = createOrderSchema.safeParse(values);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid order" };
  }
  const ctx = await getAuthenticatedContext({ requireWorkspace: true });
  const supabase = await createClient();
  const totalPaise = rupeesToPaise(parsed.data.totalInr);

  const items = parsed.data.itemsText
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [name, price] = line.split("-").map((s) => s.trim());
      return { name: name || line, price: price || "" };
    });

  if (isFutureIST(parsed.data.orderDate)) {
    return { ok: false, error: "Order date & time cannot be in the future." };
  }

  let linkedTxId: string | null = null;
  if (parsed.data.recordTransaction && parsed.data.accountId) {
    const { data: txId, error: txErr } = await supabase.rpc("create_transaction_atomic", {
      p_workspace_id: ctx.workspace!.id,
      p_actual_payer_id: ctx.user.id,
      p_account_id: parsed.data.accountId,
      p_destination_account_id: null,
      p_payment_channel: parsed.data.paymentChannel,
      p_transaction_type: "expense",
      p_amount_paise: totalPaise,
      p_occurred_at: parseISTToISO(parsed.data.orderDate),
      p_category: parsed.data.orderCategory === "food_delivery" ? "Food Delivery" : "Shopping",
      p_merchant_or_source: parsed.data.merchant,
      p_description: `Order from ${parsed.data.merchant}`,
      p_note: parsed.data.note,
      p_reference_number: "",
      p_visibility: parsed.data.visibility,
      p_splits: [],
    });
    if (txErr) return { ok: false, error: txErr.message };
    linkedTxId = txId;
  }

  const { error } = await supabase.from("orders").insert({
    workspace_id: ctx.workspace!.id,
    created_by: ctx.user.id,
    order_category: parsed.data.orderCategory,
    merchant: parsed.data.merchant,
    order_date: parseISTToISO(parsed.data.orderDate),
    total_paise: totalPaise,
    items,
    orderer_id: ctx.user.id,
    payer_id: ctx.user.id,
    consumer_label: parsed.data.consumerLabel,
    payment_channel: parsed.data.paymentChannel,
    account_id: parsed.data.accountId || null,
    linked_transaction_id: linkedTxId,
    note: parsed.data.note,
    visibility: parsed.data.visibility,
  });

  if (error) return { ok: false, error: error.message };
  revalidatePath("/orders");
  revalidatePath("/transactions");
  revalidatePath("/accounts");
  return { ok: true, message: "Order recorded." };
}

export async function createTrainTicketAction(
  values: unknown,
  attachmentPath?: string | null
): Promise<ActionResult> {
  const parsed = createTrainTicketSchema.safeParse(values);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid ticket" };
  }
  const ctx = await getAuthenticatedContext({ requireWorkspace: true });
  const supabase = await createClient();
  const farePaise = rupeesToPaise(parsed.data.fareInr);

  let linkedTxId: string | null = null;
  if (parsed.data.recordTransaction && parsed.data.accountId && farePaise > 0) {
    const { data: txId, error: txErr } = await supabase.rpc("create_transaction_atomic", {
      p_workspace_id: ctx.workspace!.id,
      p_actual_payer_id: ctx.user.id,
      p_account_id: parsed.data.accountId,
      p_destination_account_id: null,
      p_payment_channel: "upi",
      p_transaction_type: "expense",
      p_amount_paise: farePaise,
      p_occurred_at: parseISTToISO(parsed.data.journeyDate),
      p_category: "Travel & Train Tickets",
      p_merchant_or_source: "IRCTC",
      p_description: `Train ${parsed.data.trainNumber || ""} (${parsed.data.fromStation} → ${parsed.data.toStation})`,
      p_note: parsed.data.note,
      p_reference_number: parsed.data.pnr,
      p_visibility: parsed.data.visibility,
      p_splits: [],
    });
    if (txErr) return { ok: false, error: txErr.message };
    linkedTxId = txId;
  }

  const { error } = await supabase.from("train_tickets").insert({
    workspace_id: ctx.workspace!.id,
    created_by: ctx.user.id,
    journey_group: parsed.data.journeyGroup,
    pnr: parsed.data.pnr,
    train_number: parsed.data.trainNumber,
    train_name: parsed.data.trainName,
    journey_date: parsed.data.journeyDate,
    from_station: parsed.data.fromStation,
    to_station: parsed.data.toStation,
    travel_class: parsed.data.travelClass,
    passenger_name: parsed.data.passengerName,
    coach: parsed.data.coach,
    berth: parsed.data.berth,
    fare_paise: farePaise,
    booking_status: parsed.data.bookingStatus,
    booking_reference: parsed.data.bookingReference,
    booked_by_label: parsed.data.bookedByLabel,
    linked_transaction_id: linkedTxId,
    attachment_path: attachmentPath ?? null,
    visibility: parsed.data.visibility,
    note: parsed.data.note,
  });

  if (error) return { ok: false, error: error.message };
  revalidatePath("/train-tickets");
  revalidatePath("/transactions");
  revalidatePath("/accounts");
  return { ok: true, message: "Train ticket saved." };
}

export async function extractTrainTicketPdfAction(
  formData: FormData
): Promise<ActionResult<ExtractedTrainTicket>> {
  await getAuthenticatedContext({ requireWorkspace: true });
  const file = formData.get("file");
  if (!(file instanceof File)) {
    return { ok: false, error: "No PDF file provided." };
  }
  if (file.size > 10 * 1024 * 1024) {
    return { ok: false, error: "PDF must be 10 MB or smaller." };
  }

  try {
    const buffer = new Uint8Array(await file.arrayBuffer());
    const { text } = await extractText(buffer, { mergePages: true });
    const extracted = parseTrainTicketPdfText(text);
    return {
      ok: true,
      message: "Extracted available fields from PDF — please review before saving.",
      data: extracted,
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? `Could not read PDF: ${err.message}`
          : "Could not extract text from PDF.",
    };
  }
}

export async function deleteOrderAction(orderId: string): Promise<ActionResult> {
  const ctx = await getAuthenticatedContext({ requireWorkspace: true });
  const supabase = await createClient();

  const { data: order, error: fetchErr } = await supabase
    .from("orders")
    .select("id, created_at, created_by")
    .eq("id", orderId)
    .eq("created_by", ctx.user.id)
    .single();

  if (fetchErr || !order) {
    return { ok: false, error: "Order not found." };
  }

  if (!isWithinTwoDays(order.created_at)) {
    return {
      ok: false,
      error: "Orders older than 2 days (48 hours) are locked and cannot be deleted.",
    };
  }

  const { error } = await supabase
    .from("orders")
    .delete()
    .eq("id", orderId)
    .eq("created_by", ctx.user.id);

  if (error) return { ok: false, error: error.message };
  revalidatePath("/orders");
  return { ok: true, message: "Recent order deleted." };
}

export async function deleteTrainTicketAction(
  ticketId: string
): Promise<ActionResult> {
  const ctx = await getAuthenticatedContext({ requireWorkspace: true });
  const supabase = await createClient();

  const { data: ticket, error: fetchErr } = await supabase
    .from("train_tickets")
    .select("id, created_at, created_by")
    .eq("id", ticketId)
    .eq("created_by", ctx.user.id)
    .single();

  if (fetchErr || !ticket) {
    return { ok: false, error: "Train ticket not found." };
  }

  if (!isWithinTwoDays(ticket.created_at)) {
    return {
      ok: false,
      error: "Tickets older than 2 days (48 hours) are locked and cannot be deleted.",
    };
  }

  const { error } = await supabase
    .from("train_tickets")
    .delete()
    .eq("id", ticketId)
    .eq("created_by", ctx.user.id);

  if (error) return { ok: false, error: error.message };
  revalidatePath("/train-tickets");
  return { ok: true, message: "Recent train ticket deleted." };
}
