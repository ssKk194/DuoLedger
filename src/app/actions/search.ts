"use server";

import { createClient } from "@/lib/supabase/server";
import { getAuthenticatedContext } from "@/lib/workspace/get-context";

export interface UniversalSearchResult {
  id: string;
  kind:
    | "transaction"
    | "long_term"
    | "external"
    | "account"
    | "subscription"
    | "order"
    | "ticket";
  title: string;
  subtitle: string;
  amountPaise?: number;
  href: string;
}

export async function universalSearchAction(
  rawQuery: string
): Promise<{ results: UniversalSearchResult[]; error?: string }> {
  const q = rawQuery.trim();
  if (q.length < 2) {
    return { results: [] };
  }

  await getAuthenticatedContext({ requireWorkspace: true });
  const supabase = await createClient();
  const pattern = `%${q.replace(/[%_]/g, "\\$&")}%`;

  const [
    { data: txs },
    { data: loans },
    { data: extLoans },
    { data: accounts },
    { data: subs },
    { data: orders },
    { data: tickets },
  ] = await Promise.all([
    supabase
      .from("transactions")
      .select("id, description, category, merchant_or_source, amount_paise, transaction_type")
      .or(
        `description.ilike.${pattern},category.ilike.${pattern},merchant_or_source.ilike.${pattern},note.ilike.${pattern}`
      )
      .order("occurred_at", { ascending: false })
      .limit(6),
    supabase
      .from("loans")
      .select("id, description, outstanding_paise, status, approval_status")
      .ilike("description", pattern)
      .neq("approval_status", "rejected")
      .order("loan_date", { ascending: false })
      .limit(5),
    supabase
      .from("external_long_term_payments")
      .select("id, external_person_name, description, outstanding_paise, status")
      .or(`external_person_name.ilike.${pattern},description.ilike.${pattern}`)
      .order("payment_date", { ascending: false })
      .limit(5),
    supabase
      .from("accounts")
      .select("id, account_name, nickname, bank_name, current_balance_paise")
      .or(
        `account_name.ilike.${pattern},nickname.ilike.${pattern},bank_name.ilike.${pattern}`
      )
      .limit(4),
    supabase
      .from("recurring_payments")
      .select("id, name, category, expected_amount_paise, recurrence")
      .or(`name.ilike.${pattern},category.ilike.${pattern}`)
      .limit(4),
    supabase
      .from("orders")
      .select("id, merchant, consumer_label, total_paise, order_category")
      .or(
        `merchant.ilike.${pattern},consumer_label.ilike.${pattern},note.ilike.${pattern}`
      )
      .order("order_date", { ascending: false })
      .limit(4),
    supabase
      .from("train_tickets")
      .select("id, pnr, train_number, train_name, from_station, to_station, fare_paise")
      .or(
        `pnr.ilike.${pattern},train_number.ilike.${pattern},train_name.ilike.${pattern},from_station.ilike.${pattern},to_station.ilike.${pattern}`
      )
      .order("journey_date", { ascending: false })
      .limit(4),
  ]);

  const results: UniversalSearchResult[] = [];

  for (const t of txs ?? []) {
    const isShared =
      t.transaction_type === "shared_expense" ||
      t.transaction_type === "settlement" ||
      t.transaction_type === "reimbursement";
    results.push({
      id: `tx-${t.id}`,
      kind: "transaction",
      title: t.description,
      subtitle: `${t.category}${t.merchant_or_source ? ` · ${t.merchant_or_source}` : ""} · ${t.transaction_type.replace("_", " ")}`,
      amountPaise: t.amount_paise,
      href: isShared ? "/shared-ledger" : "/transactions",
    });
  }

  for (const l of loans ?? []) {
    results.push({
      id: `loan-${l.id}`,
      kind: "long_term",
      title: l.description,
      subtitle: `Long-Term Payment · ${l.status.replace("_", " ")}`,
      amountPaise: l.outstanding_paise,
      href: "/loans",
    });
  }

  for (const e of extLoans ?? []) {
    results.push({
      id: `ext-${e.id}`,
      kind: "external",
      title: `${e.external_person_name} — ${e.description}`,
      subtitle: `External Long-Term · ${e.status.replace("_", " ")}`,
      amountPaise: e.outstanding_paise,
      href: "/others",
    });
  }

  for (const a of accounts ?? []) {
    results.push({
      id: `acc-${a.id}`,
      kind: "account",
      title: a.nickname || a.account_name,
      subtitle: a.bank_name || "Cash / Wallet",
      amountPaise: a.current_balance_paise,
      href: "/accounts",
    });
  }

  for (const s of subs ?? []) {
    results.push({
      id: `sub-${s.id}`,
      kind: "subscription",
      title: s.name,
      subtitle: `Subscription · ${s.recurrence} · ${s.category}`,
      amountPaise: s.expected_amount_paise,
      href: "/recurring",
    });
  }

  for (const o of orders ?? []) {
    results.push({
      id: `ord-${o.id}`,
      kind: "order",
      title: o.merchant,
      subtitle: `Order (${o.order_category.replace("_", " ")})${o.consumer_label ? ` · ${o.consumer_label}` : ""}`,
      amountPaise: o.total_paise,
      href: "/orders",
    });
  }

  for (const tk of tickets ?? []) {
    results.push({
      id: `tk-${tk.id}`,
      kind: "ticket",
      title: `${tk.train_number} ${tk.train_name}`.trim(),
      subtitle: `${tk.from_station} → ${tk.to_station}${tk.pnr ? ` · PNR ${tk.pnr}` : ""}`,
      amountPaise: tk.fare_paise,
      href: "/train-tickets",
    });
  }

  return { results };
}
