import { formatDateTimeIST, formatPaiseToINR } from "@/lib/format";
import type { Database } from "@/types/database";

type AccountRow = Database["public"]["Tables"]["accounts"]["Row"];
type TransactionRow = Database["public"]["Tables"]["transactions"]["Row"];

export interface StatementLine {
  id: string;
  dateTimeIST: string;
  type: string;
  category: string;
  description: string;
  merchant: string;
  channel: string;
  status: string;
  reference: string;
  debitPaise: number;
  creditPaise: number;
  balanceAfterPaise: number;
}

export interface AccountStatement {
  accountId: string;
  accountLabel: string;
  bankName: string;
  openingBalancePaise: number;
  closingBalancePaise: number;
  lines: StatementLine[];
}

export function computeTransactionAccountDelta(
  tx: Pick<
    TransactionRow,
    | "account_id"
    | "destination_account_id"
    | "transaction_type"
    | "amount_paise"
    | "actual_payer_id"
    | "status"
  >,
  accountId: string,
  accountOwnerId: string
): { debitPaise: number; creditPaise: number } {
  if (tx.status !== "approved" && tx.status !== "pending_review") {
    return { debitPaise: 0, creditPaise: 0 };
  }

  let creditPaise = 0;
  let debitPaise = 0;

  // Inflow rules (mirrors recalculate_account_balance in SQL)
  if (
    tx.destination_account_id === accountId &&
    (tx.transaction_type === "internal_transfer" ||
      tx.transaction_type === "settlement" ||
      tx.transaction_type === "loan_repayment")
  ) {
    creditPaise = tx.amount_paise;
  } else if (
    tx.account_id === accountId &&
    (tx.transaction_type === "income" ||
      tx.transaction_type === "refund" ||
      tx.transaction_type === "reimbursement" ||
      tx.transaction_type === "adjustment")
  ) {
    creditPaise = tx.amount_paise;
  } else if (
    tx.account_id === accountId &&
    (tx.transaction_type === "settlement" ||
      tx.transaction_type === "loan_repayment") &&
    tx.actual_payer_id !== accountOwnerId
  ) {
    creditPaise = tx.amount_paise;
  }

  // Outflow rules (mirrors recalculate_account_balance in SQL)
  if (
    tx.account_id === accountId &&
    (tx.transaction_type === "expense" ||
      tx.transaction_type === "shared_expense" ||
      tx.transaction_type === "internal_transfer" ||
      tx.transaction_type === "loan" ||
      tx.transaction_type === "advance" ||
      tx.transaction_type === "temp_holding" ||
      tx.transaction_type === "purchase_advance")
  ) {
    debitPaise = tx.amount_paise;
  } else if (
    tx.account_id === accountId &&
    (tx.transaction_type === "settlement" ||
      tx.transaction_type === "loan_repayment") &&
    tx.actual_payer_id === accountOwnerId
  ) {
    debitPaise = tx.amount_paise;
  }

  return { debitPaise, creditPaise };
}

export function buildAccountStatements(params: {
  accounts: AccountRow[];
  transactions: TransactionRow[];
  filterAccountId?: string;
}): AccountStatement[] {
  const { accounts, transactions, filterAccountId } = params;

  const targetAccounts =
    filterAccountId && filterAccountId !== "all"
      ? accounts.filter((a) => a.id === filterAccountId)
      : accounts;

  return targetAccounts.map((acc) => {
    const accountTxs = transactions
      .filter(
        (t) =>
          (t.account_id === acc.id || t.destination_account_id === acc.id) &&
          (t.status === "approved" || t.status === "pending_review")
      )
      .sort((a, b) => {
        const ta = Date.parse(a.occurred_at);
        const tb = Date.parse(b.occurred_at);
        if (ta !== tb) return ta - tb;
        return Date.parse(a.created_at) - Date.parse(b.created_at);
      });

    let running = acc.opening_balance_paise;
    const lines: StatementLine[] = accountTxs.map((tx) => {
      const { debitPaise, creditPaise } = computeTransactionAccountDelta(
        tx,
        acc.id,
        acc.owner_id
      );
      running = running + creditPaise - debitPaise;

      return {
        id: tx.id,
        dateTimeIST: formatDateTimeIST(tx.occurred_at),
        type: tx.transaction_type.replace(/_/g, " "),
        category: tx.category,
        description: tx.description,
        merchant: tx.merchant_or_source,
        channel: tx.payment_channel.replace(/_/g, " "),
        status: tx.status.replace(/_/g, " "),
        reference: tx.reference_number,
        debitPaise,
        creditPaise,
        balanceAfterPaise: running,
      };
    });

    return {
      accountId: acc.id,
      accountLabel: acc.nickname || acc.account_name,
      bankName: acc.bank_name || "Cash / Wallet",
      openingBalancePaise: acc.opening_balance_paise,
      closingBalancePaise: running,
      lines,
    };
  });
}

export function formatSignedOrBlankInr(paise: number): string {
  return paise > 0 ? (paise / 100).toFixed(2) : "";
}

export function formatStatementBalance(paise: number): string {
  return formatPaiseToINR(paise);
}
