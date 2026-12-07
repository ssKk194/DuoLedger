"use server";

import { revalidatePath } from "next/cache";
import { extractText } from "unpdf";
import { createClient } from "@/lib/supabase/server";
import { getAuthenticatedContext } from "@/lib/workspace/get-context";
import {
  parseCsvStatement,
  detectDuplicateTransaction,
} from "@/lib/imports/parser";
import { parseBankStatementPdfText } from "@/lib/imports/pdf-parser";
import { rupeesToPaise } from "@/lib/ledger/math";
import type { ActionResult } from "@/app/actions/auth";

export async function importCsvStatementAction(params: {
  accountId: string;
  sourceType:
    | "bank_csv"
    | "phonepe"
    | "bhim"
    | "samsung_pay"
    | "whatsapp_pay"
    | "debit_card"
    | "other";
  fileName: string;
  csvText: string;
  openingBalanceInr?: string;
  closingBalanceInr?: string;
}): Promise<ActionResult<{ total: number; duplicates: number }>> {
  const ctx = await getAuthenticatedContext({ requireWorkspace: true });
  const supabase = await createClient();

  const parsedRows = parseCsvStatement(params.csvText);
  if (parsedRows.length === 0) {
    return {
      ok: false,
      error: "No valid transaction rows found in CSV. Ensure Date, Description, and Debit/Credit/Amount columns exist.",
    };
  }

  const { data: existingTxs } = await supabase
    .from("transactions")
    .select("id, amount_paise, occurred_at, reference_number, description, account_id")
    .eq("created_by", ctx.user.id)
    .order("occurred_at", { ascending: false })
    .limit(500);

  let openingPaise: number | null = null;
  let closingPaise: number | null = null;
  try {
    if (params.openingBalanceInr) openingPaise = rupeesToPaise(params.openingBalanceInr);
    if (params.closingBalanceInr) closingPaise = rupeesToPaise(params.closingBalanceInr);
  } catch {
    // ignore optional invalid balance strings
  }

  const itemsToInsert = parsedRows.map((row) => {
    const dup = detectDuplicateTransaction(
      row,
      params.accountId || null,
      existingTxs ?? []
    );
    return {
      workspace_id: ctx.workspace!.id,
      owner_id: ctx.user.id,
      account_id: params.accountId || null,
      occurred_at: row.occurredAt,
      transaction_type: row.transactionType,
      payment_channel: row.paymentChannel,
      amount_paise: row.amountPaise,
      merchant_or_source: row.merchantOrSource,
      description: row.description,
      reference_number: row.referenceNumber,
      is_ocr_unverified: false,
      duplicate_of_tx_id: dup?.duplicateOfId ?? null,
      duplicate_reason: dup?.reason ?? "",
      status: dup ? ("duplicate_skipped" as const) : ("pending_review" as const),
    };
  });

  const duplicateCount = itemsToInsert.filter((i) => i.duplicate_of_tx_id !== null).length;

  const { data: importRec, error: impErr } = await supabase
    .from("statement_imports")
    .insert({
      workspace_id: ctx.workspace!.id,
      owner_id: ctx.user.id,
      account_id: params.accountId || null,
      source_type: params.sourceType,
      file_name: params.fileName,
      is_ocr: false,
      opening_balance_paise: openingPaise,
      closing_balance_paise: closingPaise,
      total_rows: itemsToInsert.length,
      duplicate_rows: duplicateCount,
      confirmed_rows: 0,
    })
    .select("id")
    .single();

  if (impErr || !importRec) {
    return { ok: false, error: impErr?.message ?? "Failed to create import batch." };
  }

  const { error: itemsErr } = await supabase.from("import_review_items").insert(
    itemsToInsert.map((item) => ({
      ...item,
      import_id: importRec.id,
    }))
  );

  if (itemsErr) {
    return { ok: false, error: itemsErr.message };
  }

  revalidatePath("/imports");
  return {
    ok: true,
    message: `Imported ${itemsToInsert.length} row(s) into review queue (${duplicateCount} potential duplicate(s) flagged).`,
    data: { total: itemsToInsert.length, duplicates: duplicateCount },
  };
}

export async function resolveImportItemAction(
  itemId: string,
  decision: "confirm" | "ignore"
): Promise<ActionResult> {
  const ctx = await getAuthenticatedContext({ requireWorkspace: true });
  const supabase = await createClient();

  const { data: item, error: fetchErr } = await supabase
    .from("import_review_items")
    .select("*")
    .eq("id", itemId)
    .eq("owner_id", ctx.user.id)
    .single();

  if (fetchErr || !item) {
    return { ok: false, error: "Import item not found." };
  }

  if (decision === "ignore") {
    await supabase
      .from("import_review_items")
      .update({ status: "ignored" })
      .eq("id", itemId);
    revalidatePath("/imports");
    return { ok: true, message: "Item ignored." };
  }

  const { data: txId, error: txErr } = await supabase.rpc("create_transaction_atomic", {
    p_workspace_id: ctx.workspace!.id,
    p_actual_payer_id: ctx.user.id,
    p_account_id: item.account_id,
    p_destination_account_id: null,
    p_payment_channel: item.payment_channel,
    p_transaction_type: item.transaction_type,
    p_amount_paise: item.amount_paise,
    p_occurred_at: item.occurred_at,
    p_category: "Imported",
    p_merchant_or_source: item.merchant_or_source,
    p_description: item.description,
    p_note: item.is_ocr_unverified ? "Confirmed from OCR import" : "Confirmed from statement import",
    p_reference_number: item.reference_number,
    p_visibility: "private",
    p_splits: [],
  });

  if (txErr) {
    return { ok: false, error: txErr.message };
  }

  await supabase
    .from("import_review_items")
    .update({ status: "confirmed", confirmed_tx_id: txId })
    .eq("id", itemId);

  revalidatePath("/imports");
  revalidatePath("/transactions");
  revalidatePath("/accounts");
  revalidatePath("/dashboard");
  return { ok: true, message: "Confirmed and added to ledger." };
}

export async function importPdfStatementAction(
  formData: FormData
): Promise<ActionResult<{ total: number; duplicates: number }>> {
  const ctx = await getAuthenticatedContext({ requireWorkspace: true });
  const supabase = await createClient();

  const file = formData.get("file");
  const accountId = String(formData.get("accountId") ?? "");
  const openingInr = String(formData.get("openingBalanceInr") ?? "");
  const closingInr = String(formData.get("closingBalanceInr") ?? "");

  if (!(file instanceof File)) {
    return { ok: false, error: "Select a PDF statement file." };
  }
  if (file.size > 10 * 1024 * 1024) {
    return { ok: false, error: "PDF statement must be 10 MB or smaller." };
  }

  let parsedRows;
  try {
    const buffer = new Uint8Array(await file.arrayBuffer());
    const { text } = await extractText(buffer, { mergePages: true });
    parsedRows = parseBankStatementPdfText(text);
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? `Could not read PDF: ${err.message}`
          : "Failed to parse PDF.",
    };
  }

  if (parsedRows.length === 0) {
    return {
      ok: false,
      error:
        "No transaction lines could be extracted from this PDF. Scanned image-only PDFs or non-standard layouts may need CSV export.",
    };
  }

  const { data: existingTxs } = await supabase
    .from("transactions")
    .select(
      "id, amount_paise, occurred_at, reference_number, description, account_id"
    )
    .eq("created_by", ctx.user.id)
    .order("occurred_at", { ascending: false })
    .limit(500);

  let openingPaise: number | null = null;
  let closingPaise: number | null = null;
  try {
    if (openingInr) openingPaise = rupeesToPaise(openingInr);
    if (closingInr) closingPaise = rupeesToPaise(closingInr);
  } catch {
    // ignore optional invalid balance strings
  }

  const itemsToInsert = parsedRows.map((row) => {
    const dup = detectDuplicateTransaction(
      row,
      accountId || null,
      existingTxs ?? []
    );
    return {
      workspace_id: ctx.workspace!.id,
      owner_id: ctx.user.id,
      account_id: accountId || null,
      occurred_at: row.occurredAt,
      transaction_type: row.transactionType,
      payment_channel: row.paymentChannel,
      amount_paise: row.amountPaise,
      merchant_or_source: row.merchantOrSource,
      description: row.description,
      reference_number: row.referenceNumber,
      is_ocr_unverified: true,
      duplicate_of_tx_id: dup?.duplicateOfId ?? null,
      duplicate_reason: dup?.reason ?? "",
      status: dup ? ("duplicate_skipped" as const) : ("pending_review" as const),
    };
  });

  const duplicateCount = itemsToInsert.filter(
    (i) => i.duplicate_of_tx_id !== null
  ).length;

  const { data: importRec, error: impErr } = await supabase
    .from("statement_imports")
    .insert({
      workspace_id: ctx.workspace!.id,
      owner_id: ctx.user.id,
      account_id: accountId || null,
      source_type: "bank_pdf",
      file_name: file.name,
      is_ocr: true,
      opening_balance_paise: openingPaise,
      closing_balance_paise: closingPaise,
      total_rows: itemsToInsert.length,
      duplicate_rows: duplicateCount,
      confirmed_rows: 0,
    })
    .select("id")
    .single();

  if (impErr || !importRec) {
    return {
      ok: false,
      error: impErr?.message ?? "Failed to create PDF import batch.",
    };
  }

  const { error: itemsErr } = await supabase.from("import_review_items").insert(
    itemsToInsert.map((item) => ({
      ...item,
      import_id: importRec.id,
    }))
  );

  if (itemsErr) {
    return { ok: false, error: itemsErr.message };
  }

  revalidatePath("/imports");
  return {
    ok: true,
    message: `Extracted ${itemsToInsert.length} row(s) from PDF into review queue (${duplicateCount} potential duplicate(s) flagged).`,
    data: { total: itemsToInsert.length, duplicates: duplicateCount },
  };
}
