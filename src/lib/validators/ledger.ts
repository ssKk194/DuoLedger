import { z } from "zod";

export const createAccountSchema = z.object({
  accountKind: z.enum(["bank", "cash"]),
  accountName: z.string().trim().min(2, "Account name is required").max(80),
  bankName: z.string().trim().max(80).default(""),
  nickname: z.string().trim().max(40).default(""),
  accountType: z.enum(["savings", "current", "salary", "cash", "other"]),
  maskedNumber: z.string().trim().max(12).default(""),
  openingBalanceInr: z
    .string()
    .trim()
    .regex(/^-?\d+(\.\d{1,2})?$/, "Enter a valid INR amount (e.g. 5000.00)"),
  visibility: z.enum(["private", "shared_summary", "fully_shared"]),
});

export const verifyBalanceSchema = z.object({
  accountId: z.string().uuid(),
  verifiedBalanceInr: z
    .string()
    .trim()
    .regex(/^-?\d+(\.\d{1,2})?$/, "Enter a valid INR amount"),
});

export const createDebitCardSchema = z.object({
  accountId: z.string().uuid("Select a bank account"),
  cardName: z.string().trim().min(2, "Card name is required").max(60),
  lastFour: z.string().trim().regex(/^[0-9]{4}$/, "Enter last 4 digits only"),
  network: z.string().trim().min(2).max(30),
});

export const createTransactionSchema = z.object({
  transactionType: z.enum([
    "income",
    "expense",
    "internal_transfer",
    "refund",
    "reimbursement",
    "adjustment",
    "advance",
    "temp_holding",
    "purchase_advance",
  ]),
  accountId: z.string().uuid("Select an account"),
  destinationAccountId: z.string().uuid().optional().or(z.literal("")),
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
  amountInr: z
    .string()
    .trim()
    .regex(/^\d+(\.\d{1,2})?$/, "Enter a positive INR amount"),
  occurredAt: z.string().min(1, "Date & time is required"),
  category: z.string().trim().min(1, "Category is required").max(60),
  merchantOrSource: z.string().trim().max(100).default(""),
  description: z.string().trim().min(2, "Description is required").max(240),
  note: z.string().trim().max(500).default(""),
  referenceNumber: z.string().trim().max(80).default(""),
  visibility: z.enum(["private", "shared_summary", "fully_shared"]),
});

export const createSharedExpenseSchema = z.object({
  actualPayerId: z.string().uuid("Select who paid"),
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
  amountInr: z
    .string()
    .trim()
    .regex(/^\d+(\.\d{1,2})?$/, "Enter a positive INR amount"),
  occurredAt: z.string().min(1, "Date & time is required"),
  category: z.string().trim().min(1, "Category is required").max(60),
  merchantOrSource: z.string().trim().max(100).default(""),
  description: z.string().trim().min(2, "Description must be at least 2 characters").max(240),
  note: z.string().trim().max(500).default(""),
  splitMode: z.enum(["equal", "exact", "percentage", "full_other", "full_self"]),
  payerExactInr: z.string().trim().optional().or(z.literal("")),
  payerPercentage: z.string().trim().optional().or(z.literal("")),
});

export const createSettlementSchema = z.object({
  payerId: z.string().uuid(),
  accountId: z.string().uuid("Select an account").optional().or(z.literal("")),
  destinationAccountId: z.string().uuid().optional().or(z.literal("")),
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
  amountInr: z
    .string()
    .trim()
    .regex(/^\d+(\.\d{1,2})?$/, "Enter a positive INR amount"),
  description: z.string().trim().min(2).max(240),
  referenceNumber: z.string().trim().max(80).default(""),
});

export const createLoanSchema = z.object({
  lenderId: z.string().uuid(),
  borrowerId: z.string().uuid(),
  loanKind: z.enum(["loan", "temp_holding", "purchase_advance", "other_transfer"]),
  principalInr: z
    .string()
    .trim()
    .regex(/^\d+(\.\d{1,2})?$/, "Enter a positive INR amount"),
  loanDate: z.string().min(1),
  dueDate: z.string().optional().or(z.literal("")),
  repaymentSchedule: z.string().trim().max(120).default(""),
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
  interestType: z.enum(["none", "monthly", "yearly"]).default("none"),
  interestRatePct: z
    .string()
    .trim()
    .regex(/^\d+(\.\d{1,2})?$/, "Enter a valid interest %")
    .optional()
    .or(z.literal("")),
  visibility: z.enum(["private", "shared_summary", "fully_shared"]),
});

export const recordLoanRepaymentSchema = z.object({
  loanId: z.string().uuid(),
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
  destinationAccountId: z.string().uuid().optional().or(z.literal("")),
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
  note: z.string().trim().max(300).default(""),
});
