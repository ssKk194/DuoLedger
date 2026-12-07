import { rupeesToPaise } from "@/lib/ledger/math";
import type { ParsedStatementRow } from "@/lib/imports/parser";
import type { PaymentChannel, TransactionType } from "@/types/database";

export interface ExtractedTrainTicket {
  pnr: string;
  trainNumber: string;
  trainName: string;
  journeyDate: string;
  fromStation: string;
  toStation: string;
  travelClass: string;
  passengerName: string;
  coach: string;
  berth: string;
  fareInr: string;
}

const MONTHS: Record<string, string> = {
  jan: "01",
  feb: "02",
  mar: "03",
  apr: "04",
  may: "05",
  jun: "06",
  jul: "07",
  aug: "08",
  sep: "09",
  oct: "10",
  nov: "11",
  dec: "12",
};

function toIsoDate(raw: string): string {
  const clean = raw.trim();
  const dmyNum = clean.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmyNum) {
    const [, d, m, y] = dmyNum;
    return `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
  }
  const dmyMon = clean.match(/^(\d{1,2})[\s\-]([A-Za-z]{3})[\s\-](\d{4})$/);
  if (dmyMon) {
    const [, d, mon, y] = dmyMon;
    const m = MONTHS[mon.toLowerCase()];
    if (m) return `${y}-${m}-${d.padStart(2, "0")}`;
  }
  return "";
}

/**
 * Extracts common IRCTC / Indian Railways ticket fields from PDF text.
 * Leaves unmatched fields empty for manual review.
 */
export function parseTrainTicketPdfText(text: string): ExtractedTrainTicket {
  const pnrMatch = text.match(/PNR(?:\s*No\.?)?[\s:]*([0-9]{10})/i);
  const trainMatch = text.match(
    /Train(?:\s*(?:No\.?(?:\/Name)?|Number))?[\s:]*([0-9]{5})(?:\s*[\/\-]\s*([A-Z0-9\s]+))?/i
  );
  const dateMatch = text.match(
    /(?:Date\s*of\s*Journey|Journey\s*Date|Departure)[\s:]*([0-9]{1,2}[\-\/\s](?:[0-9]{1,2}|[A-Za-z]{3})[\-\/\s][0-9]{4})/i
  );
  const routeMatch = text.match(
    /From[\s:]*([A-Za-z0-9\s\(\)]+?)\s+(?:To|→)[\s:]*([A-Za-z0-9\s\(\)]+?)(?:\n|$)/i
  );
  const stationCodes = text.match(/\(([A-Z]{2,5})\)/g);
  const classMatch = text.match(/\b(1A|2A|3A|3E|SL|CC|EC|2S)\b/);
  const fareMatch = text.match(
    /(?:Total\s*Fare|Ticket\s*Fare|Grand\s*Total)[\s:]*(?:₹|Rs\.?|INR)?\s*([0-9,]+(?:\.[0-9]{1,2})?)/i
  );
  const berthMatch = text.match(
    /\b(?:CNF|RAC|WL)[\/\s]+([A-Z][0-9]{1,2})[\/\s]+([0-9]{1,3})/i
  );
  const passengerMatch = text.match(
    /(?:Passenger\s*Name|Name)[\s:]+([A-Za-z][A-Za-z\s]{2,40})/i
  );

  const fromStation = routeMatch?.[1]?.trim() || stationCodes?.[0]?.replace(/[()]/g, "") || "";
  const toStation = routeMatch?.[2]?.trim() || stationCodes?.[1]?.replace(/[()]/g, "") || "";

  return {
    pnr: pnrMatch?.[1] ?? "",
    trainNumber: trainMatch?.[1] ?? "",
    trainName: trainMatch?.[2]?.trim().slice(0, 80) ?? "",
    journeyDate: dateMatch?.[1] ? toIsoDate(dateMatch[1]) : "",
    fromStation: fromStation.slice(0, 60),
    toStation: toStation.slice(0, 60),
    travelClass: classMatch?.[1] ?? "3A",
    passengerName: passengerMatch?.[1]?.trim().slice(0, 80) ?? "",
    coach: berthMatch?.[1] ?? "",
    berth: berthMatch?.[2] ?? "",
    fareInr: fareMatch?.[1]?.replace(/,/g, "") ?? "",
  };
}

function inferPdfChannel(text: string): PaymentChannel {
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

/**
 * Extracts transaction-like lines from a bank/UPI statement PDF text.
 */
export function parseBankStatementPdfText(text: string): ParsedStatementRow[] {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const rows: ParsedStatementRow[] = [];

  for (const line of lines) {
    const datePrefix = line.match(
      /^(\d{1,2}[\/\-](?:\d{1,2}|[A-Za-z]{3})[\/\-]\d{4}|\d{1,2}\s+[A-Za-z]{3}\s+\d{4})\s+(.+)$/
    );
    if (!datePrefix) continue;

    const [, rawDate, rest] = datePrefix;
    const isoDate = toIsoDate(rawDate);
    if (!isoDate) continue;

    const amountMatches = rest.match(/([0-9]{1,3}(?:,[0-9]{2,3})*\.[0-9]{2}|[0-9]+\.[0-9]{2})/g);
    if (!amountMatches || amountMatches.length === 0) continue;

    // Usually first decimal number is transaction amount (last may be running balance)
    const rawAmount = amountMatches[0];
    let amountPaise = 0;
    try {
      amountPaise = Math.abs(rupeesToPaise(rawAmount));
    } catch {
      continue;
    }
    if (amountPaise <= 0) continue;

    const isCredit = /\b(CR|CREDIT|DEPOSIT|REFUND|SALARY)\b/i.test(rest);
    const transactionType: TransactionType = isCredit ? "income" : "expense";
    const refMatch = rest.match(/\b((?:UTR|REF|TXN|IMPS|NEFT)[\s:\/\-]*[A-Z0-9]{4,24})\b/i);

    const cleanDesc = rest
      .replace(/([0-9]{1,3}(?:,[0-9]{2,3})*\.[0-9]{2}|[0-9]+\.[0-9]{2})/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 240);

    rows.push({
      occurredAt: new Date(`${isoDate}T12:00:00+05:30`).toISOString(),
      transactionType,
      paymentChannel: inferPdfChannel(rest),
      amountPaise,
      merchantOrSource: "",
      description: cleanDesc || "PDF Statement Entry",
      referenceNumber: refMatch?.[1] ?? "",
    });
  }

  return rows;
}
