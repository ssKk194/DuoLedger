import { formatDateTimeIST, formatPaiseToINR } from "@/lib/format";
import type { Database } from "@/types/database";

type AccountRow = Database["public"]["Tables"]["accounts"]["Row"];
type TransactionRow = Database["public"]["Tables"]["transactions"]["Row"];
type TransactionSplitRow = Database["public"]["Tables"]["transaction_splits"]["Row"];

export interface SpendCategoryRule {
  category: string;
  keywords: string[];
}

const SPEND_CATEGORY_RULES: SpendCategoryRule[] = [
  {
    category: "Subscription",
    keywords: [
      "chatgpt",
      "openai",
      "claude",
      "anthropic",
      "gemini",
      "perplexity",
      "copilot",
      "cursor",
      "netflix",
      "spotify",
      "youtube",
      "prime video",
      "amazon prime",
      "hotstar",
      "jiohotstar",
      "sonyliv",
      "zee5",
      "apple one",
      "icloud",
      "google one",
      "adobe",
      "canva",
      "notion",
      "figma",
      "github",
      "vercel",
      "supabase",
      "subscription",
      "membership",
      "recharge",
      "broadband",
      "wifi",
      "fiber",
      "airtel",
      "jio",
    ],
  },
  {
    category: "Food & Dining",
    keywords: [
      "swiggy",
      "zomato",
      "blinkit",
      "zepto",
      "instamart",
      "bigbasket",
      "dmart",
      "dominos",
      "pizza",
      "kfc",
      "mcdonald",
      "burger",
      "starbucks",
      "cafe",
      "coffee",
      "chai",
      "tea",
      "restaurant",
      "dinner",
      "lunch",
      "breakfast",
      "biryani",
      "food",
      "grocery",
      "groceries",
      "bakery",
      "milk",
    ],
  },
  {
    category: "Travel & Transport",
    keywords: [
      "uber",
      "ola",
      "rapido",
      "metro",
      "irctc",
      "train",
      "rail",
      "flight",
      "indigo",
      "air india",
      "vistara",
      "akasa",
      "redbus",
      "bus",
      "cab",
      "taxi",
      "auto",
      "petrol",
      "diesel",
      "fuel",
      "hpcl",
      "bpcl",
      "iocl",
      "fastag",
      "toll",
      "parking",
    ],
  },
  {
    category: "Shopping",
    keywords: [
      "amazon",
      "flipkart",
      "myntra",
      "ajio",
      "nykaa",
      "meesho",
      "tata cliq",
      "croma",
      "reliance digital",
      "decathlon",
      "ikea",
      "zara",
      "mall",
      "clothes",
      "shoes",
      "electronics",
      "shopping",
    ],
  },
  {
    category: "Bills & Utilities",
    keywords: [
      "electricity",
      "bescom",
      "cesc",
      "tata power",
      "water bill",
      "gas bill",
      "indane",
      "hp gas",
      "bharat gas",
      "rent",
      "maintenance",
      "insurance",
      "lic",
      "emi",
      "utility",
    ],
  },
  {
    category: "Health & Medical",
    keywords: [
      "pharmacy",
      "apollo",
      "pharmeasy",
      "1mg",
      "netmeds",
      "medplus",
      "doctor",
      "clinic",
      "hospital",
      "medicine",
      "medical",
      "gym",
      "fitness",
    ],
  },
  {
    category: "Entertainment",
    keywords: [
      "bookmyshow",
      "pvr",
      "inox",
      "movie",
      "cinema",
      "concert",
      "steam",
      "playstation",
      "xbox",
      "gaming",
    ],
  },
  {
    category: "Education & Work",
    keywords: [
      "udemy",
      "coursera",
      "kindle",
      "tuition",
      "course",
      "exam",
      "stationery",
      "books",
    ],
  },
];

export function categorizeSpendItem(
  tx: Pick<TransactionRow, "category" | "description" | "merchant_or_source">
): string {
  const haystack = `${tx.description} ${tx.merchant_or_source} ${tx.category}`
    .toLowerCase()
    .trim();

  for (const rule of SPEND_CATEGORY_RULES) {
    for (const kw of rule.keywords) {
      if (haystack.includes(kw)) {
        return rule.category;
      }
    }
  }

  const raw = tx.category?.trim();
  if (!raw || raw.toLowerCase() === "general" || raw.toLowerCase() === "uncategorized") {
    return "Other";
  }
  return raw;
}

export interface MySpendItem {
  id: string;
  dateTimeIST: string;
  description: string;
  merchant: string;
  category: string;
  isShared: boolean;
  fullAmountPaise: number;
  mySharePaise: number;
}

export interface SpendCategorySummary {
  category: string;
  totalPaise: number;
  personalPaise: number;
  sharedSharePaise: number;
  percentage: number;
  items: MySpendItem[];
}

export interface MySpendReport {
  totalMySpendPaise: number;
  personalSpendPaise: number;
  mySharedSharePaise: number;
  transactionCount: number;
  categories: SpendCategorySummary[];
}

export function buildMySpendReport(params: {
  transactions: TransactionRow[];
  mySplits: Pick<TransactionSplitRow, "transaction_id" | "user_id" | "share_amount_paise">[];
  currentUserId: string;
  filterAccountId?: string;
}): MySpendReport {
  const { transactions, mySplits, currentUserId, filterAccountId } = params;

  const splitByTxId = new Map<string, number>();
  for (const sp of mySplits) {
    if (sp.user_id === currentUserId) {
      splitByTxId.set(sp.transaction_id, sp.share_amount_paise);
    }
  }

  const categoryMap = new Map<
    string,
    {
      personalPaise: number;
      sharedSharePaise: number;
      items: MySpendItem[];
    }
  >();

  let personalSpendPaise = 0;
  let mySharedSharePaise = 0;
  let transactionCount = 0;

  const sortedTxs = [...transactions].sort(
    (a, b) => Date.parse(b.occurred_at) - Date.parse(a.occurred_at)
  );

  for (const tx of sortedTxs) {
    if (tx.status !== "approved") continue;
    if (
      filterAccountId &&
      filterAccountId !== "all" &&
      tx.account_id !== filterAccountId
    ) {
      continue;
    }

    let mySharePaise = 0;
    let isShared = false;

    if (tx.transaction_type === "expense") {
      if (tx.created_by !== currentUserId) continue;
      mySharePaise = tx.amount_paise;
    } else if (tx.transaction_type === "shared_expense") {
      isShared = true;
      mySharePaise = splitByTxId.get(tx.id) ?? 0;
    } else {
      continue;
    }

    if (mySharePaise <= 0) continue;

    const category = categorizeSpendItem(tx);
    const bucket = categoryMap.get(category) ?? {
      personalPaise: 0,
      sharedSharePaise: 0,
      items: [],
    };

    if (isShared) {
      bucket.sharedSharePaise += mySharePaise;
      mySharedSharePaise += mySharePaise;
    } else {
      bucket.personalPaise += mySharePaise;
      personalSpendPaise += mySharePaise;
    }

    bucket.items.push({
      id: tx.id,
      dateTimeIST: formatDateTimeIST(tx.occurred_at),
      description: tx.description,
      merchant: tx.merchant_or_source,
      category,
      isShared,
      fullAmountPaise: tx.amount_paise,
      mySharePaise,
    });

    categoryMap.set(category, bucket);
    transactionCount += 1;
  }

  const totalMySpendPaise = personalSpendPaise + mySharedSharePaise;
  const categories: SpendCategorySummary[] = Array.from(categoryMap.entries())
    .map(([category, bucket]) => {
      const totalPaise = bucket.personalPaise + bucket.sharedSharePaise;
      return {
        category,
        totalPaise,
        personalPaise: bucket.personalPaise,
        sharedSharePaise: bucket.sharedSharePaise,
        percentage:
          totalMySpendPaise > 0
            ? Number(((totalPaise / totalMySpendPaise) * 100).toFixed(1))
            : 0,
        items: bucket.items,
      };
    })
    .sort((a, b) => b.totalPaise - a.totalPaise);

  return {
    totalMySpendPaise,
    personalSpendPaise,
    mySharedSharePaise,
    transactionCount,
    categories,
  };
}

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
