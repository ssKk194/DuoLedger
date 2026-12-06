import { rupeesToPaise } from "@/lib/ledger/math";
import type { PaymentChannel, TransactionType } from "@/types/database";

export interface ParsedStatementRow {
  occurredAt: string;
  transactionType: TransactionType;
  paymentChannel: PaymentChannel;
  amountPaise: number;
  merchantOrSource: string;
  description: string;
  referenceNumber: string;
}

function splitCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === "," && !inQuotes) {
      result.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function normalizeDate(raw: string): string {
  const trimmed = raw.trim();
  // Support DD/MM/YYYY or DD-MM-YYYY common in Indian bank statements
  const dmy = trimmed.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmy) {
    const [, d, m, y] = dmy;
    return new Date(`${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}T12:00:00+05:30`).toISOString();
  }
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString();
  }
  return new Date().toISOString();
}

function inferChannel(text: string): PaymentChannel {
  const lower = text.toLowerCase();
  if (lower.includes("phonepe")) return "phonepe";
  if (lower.includes("bhim")) return "bhim";
  if (lower.includes("samsung")) return "samsung_pay";
  if (lower.includes("whatsapp")) return "whatsapp_pay";
  if (lower.includes("upi")) return "upi";
  if (lower.includes("atm") || lower.includes("cash")) return "cash";
  if (lower.includes("pos") || lower.includes("debit")) return "debit_card";
  if (lower.includes("neft") || lower.includes("imps") || lower.includes("rtgs")) return "netbanking";
  return "other";
}

export function parseCsvStatement(csvText: string): ParsedStatementRow[] {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length < 2) return [];

  const headers = splitCsvLine(lines[0]).map((h) => h.toLowerCase());
  const idx = {
    date: headers.findIndex((h) => h.includes("date")),
    desc: headers.findIndex(
      (h) =>
        h.includes("desc") ||
        h.includes("narration") ||
        h.includes("particular") ||
        h.includes("remark")
    ),
    debit: headers.findIndex((h) => h.includes("debit") || h.includes("withdrawal")),
    credit: headers.findIndex((h) => h.includes("credit") || h.includes("deposit")),
    amount: headers.findIndex((h) => h === "amount" || h.includes("amount")),
    ref: headers.findIndex((h) => h.includes("ref") || h.includes("utr") || h.includes("txn")),
    merchant: headers.findIndex((h) => h.includes("merchant") || h.includes("payee")),
  };

  const rows: ParsedStatementRow[] = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    const description =
      (idx.desc >= 0 ? cols[idx.desc] : "") ||
      (idx.merchant >= 0 ? cols[idx.merchant] : "") ||
      "Imported transaction";

    let amountPaise = 0;
    let transactionType: TransactionType = "expense";

    const debitRaw = idx.debit >= 0 ? cols[idx.debit] : "";
    const creditRaw = idx.credit >= 0 ? cols[idx.credit] : "";

    if (debitRaw && !/^0+(\.0+)?$/.test(debitRaw.replace(/[,₹\s]/g, ""))) {
      try {
        amountPaise = Math.abs(rupeesToPaise(debitRaw));
        transactionType = "expense";
      } catch {
        continue;
      }
    } else if (creditRaw && !/^0+(\.0+)?$/.test(creditRaw.replace(/[,₹\s]/g, ""))) {
      try {
        amountPaise = Math.abs(rupeesToPaise(creditRaw));
        transactionType = "income";
      } catch {
        continue;
      }
    } else if (idx.amount >= 0 && cols[idx.amount]) {
      try {
        const signed = rupeesToPaise(cols[idx.amount]);
        amountPaise = Math.abs(signed);
        transactionType = signed < 0 ? "expense" : "expense";
      } catch {
        continue;
      }
    }

    if (amountPaise <= 0) continue;

    rows.push({
      occurredAt: normalizeDate(idx.date >= 0 ? cols[idx.date] ?? "" : ""),
      transactionType,
      paymentChannel: inferChannel(description),
      amountPaise,
      merchantOrSource: idx.merchant >= 0 ? cols[idx.merchant] ?? "" : "",
      description: description.slice(0, 240),
      referenceNumber: idx.ref >= 0 ? cols[idx.ref] ?? "" : "",
    });
  }

  return rows;
}

export interface ExistingTxCandidate {
  id: string;
  amount_paise: number;
  occurred_at: string;
  reference_number: string;
  description: string;
  account_id: string | null;
}

export function detectDuplicateTransaction(
  row: ParsedStatementRow,
  accountId: string | null,
  existing: ExistingTxCandidate[]
): { duplicateOfId: string; reason: string } | null {
  for (const tx of existing) {
    if (
      row.referenceNumber &&
      tx.reference_number &&
      row.referenceNumber.trim().toLowerCase() ===
        tx.reference_number.trim().toLowerCase() &&
      row.amountPaise === tx.amount_paise
    ) {
      return {
        duplicateOfId: tx.id,
        reason: `Exact reference (${row.referenceNumber}) & amount match`,
      };
    }
  }

  const rowTime = new Date(row.occurredAt).getTime();
  for (const tx of existing) {
    if (tx.amount_paise !== row.amountPaise) continue;
    const txTime = new Date(tx.occurred_at).getTime();
    const diffDays = Math.abs(rowTime - txTime) / (1000 * 60 * 60 * 24);
    if (diffDays <= 1.5) {
      const sameAccount = !accountId || !tx.account_id || tx.account_id === accountId;
      if (sameAccount) {
        return {
          duplicateOfId: tx.id,
          reason: "Same amount & date (±1 day) on matching account",
        };
      }
    }
  }

  return null;
}
