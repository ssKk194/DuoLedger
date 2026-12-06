import { z } from "zod";

export const createBudgetSchema = z.object({
  name: z.string().trim().min(2).max(80),
  category: z.string().trim().min(1).max(60),
  period: z.enum(["weekly", "monthly", "purpose"]),
  limitInr: z.string().trim().regex(/^\d+(\.\d{1,2})?$/, "Enter a positive INR amount"),
  rolloverEnabled: z.boolean(),
  alertThresholdPct: z.number().int().min(1).max(100),
  purposeNote: z.string().trim().max(200).default(""),
  isShared: z.boolean(),
  visibility: z.enum(["private", "shared_summary", "fully_shared"]),
});

export const createAllowanceSchema = z.object({
  monthKey: z.string().regex(/^[0-9]{4}-[0-9]{2}$/, "Use YYYY-MM format"),
  source: z.string().trim().min(1).max(80),
  expectedInr: z.string().trim().regex(/^\d+(\.\d{1,2})?$/, "Enter a valid INR amount"),
  purpose: z.string().trim().min(1).max(120),
  visibility: z.enum(["private", "shared_summary", "fully_shared"]),
});

export const recordFundingDepositSchema = z.object({
  allowanceId: z.string().uuid().optional().or(z.literal("")),
  depositDate: z.string().min(1),
  source: z.string().trim().min(1).max(80),
  amountInr: z.string().trim().regex(/^\d+(\.\d{1,2})?$/, "Enter a positive INR amount"),
  purpose: z.string().trim().max(120).default(""),
  isRegular: z.boolean(),
  accountId: z.string().uuid().optional().or(z.literal("")),
  visibility: z.enum(["private", "shared_summary", "fully_shared"]),
});

export const createRecurringSchema = z.object({
  name: z.string().trim().min(2).max(80),
  category: z.string().trim().min(1).max(60),
  recurrence: z.enum(["weekly", "monthly", "yearly", "custom"]),
  customDays: z.number().int().min(1).max(365).optional(),
  expectedInr: z.string().trim().regex(/^\d+(\.\d{1,2})?$/, "Enter a positive INR amount"),
  isVariableAmount: z.boolean(),
  nextRenewalDate: z.string().min(1),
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
  isShared: z.boolean(),
  visibility: z.enum(["private", "shared_summary", "fully_shared"]),
  note: z.string().trim().max(240).default(""),
});

export const createOrderSchema = z.object({
  orderCategory: z.enum(["food_delivery", "shopping", "online_purchase", "other"]),
  merchant: z.string().trim().min(1).max(100),
  orderDate: z.string().min(1),
  itemsText: z.string().trim().min(2, "Enter at least one item (e.g. Biryani - 280)"),
  totalInr: z.string().trim().regex(/^\d+(\.\d{1,2})?$/, "Enter a positive INR amount"),
  consumerLabel: z.string().trim().max(80).default(""),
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
  recordTransaction: z.boolean(),
  visibility: z.enum(["private", "shared_summary", "fully_shared"]),
  note: z.string().trim().max(300).default(""),
});

export const createTrainTicketSchema = z.object({
  journeyGroup: z.string().trim().max(80).default(""),
  pnr: z.string().trim().max(20).default(""),
  trainNumber: z.string().trim().max(15).default(""),
  trainName: z.string().trim().max(80).default(""),
  journeyDate: z.string().min(1),
  fromStation: z.string().trim().min(2).max(60),
  toStation: z.string().trim().min(2).max(60),
  travelClass: z.string().trim().min(1).max(20),
  passengerName: z.string().trim().min(1).max(80),
  coach: z.string().trim().max(15).default(""),
  berth: z.string().trim().max(20).default(""),
  fareInr: z.string().trim().regex(/^\d+(\.\d{1,2})?$/, "Enter a valid fare"),
  bookingStatus: z.enum(["confirmed", "rac", "waitlisted", "cancelled", "refunded"]),
  bookingReference: z.string().trim().max(60).default(""),
  bookedByLabel: z.string().trim().max(60).default(""),
  accountId: z.string().uuid().optional().or(z.literal("")),
  recordTransaction: z.boolean(),
  visibility: z.enum(["private", "shared_summary", "fully_shared"]),
  note: z.string().trim().max(300).default(""),
});
