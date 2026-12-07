import { describe, it, expect } from "vitest";
import {
  parseTrainTicketPdfText,
  parseBankStatementPdfText,
} from "@/lib/imports/pdf-parser";

describe("DuoLedger PDF Extraction Parsers", () => {
  it("extracts IRCTC train ticket fields from PDF text", () => {
    const sample = `
      IRCTC Electronic Reservation Slip
      PNR No: 4512896321
      Train No: 12301 / HOWRAH RAJDHANI
      Date of Journey: 15-12-2026
      From: NEW DELHI (NDLS) To: HOWRAH JN (HWH)
      Class: 3A
      Passenger Name: Aarav Sharma
      CNF/B2/42
      Total Fare: Rs. 2,450.50
    `;

    const parsed = parseTrainTicketPdfText(sample);
    expect(parsed.pnr).toBe("4512896321");
    expect(parsed.trainNumber).toBe("12301");
    expect(parsed.journeyDate).toBe("2026-12-15");
    expect(parsed.travelClass).toBe("3A");
    expect(parsed.coach).toBe("B2");
    expect(parsed.berth).toBe("42");
    expect(parsed.fareInr).toBe("2450.50");
  });

  it("extracts transaction rows from bank PDF statement text", () => {
    const sample = `
      05/12/2026 UPI/PHONEPE/SWIGGY UTR99887766 450.00 14,550.00
      06/12/2026 NEFT SALARY CR NEFT112233 25,000.00 39,550.00
    `;

    const rows = parseBankStatementPdfText(sample);
    expect(rows).toHaveLength(2);
    expect(rows[0].amountPaise).toBe(45000);
    expect(rows[0].transactionType).toBe("expense");
    expect(rows[0].paymentChannel).toBe("phonepe");
    expect(rows[0].referenceNumber).toBe("UTR99887766");

    expect(rows[1].amountPaise).toBe(2500000);
    expect(rows[1].transactionType).toBe("income");
  });
});
