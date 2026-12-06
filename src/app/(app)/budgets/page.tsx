import { createClient } from "@/lib/supabase/server";
import { getAuthenticatedContext } from "@/lib/workspace/get-context";
import { BudgetsClient } from "@/components/budgets/budgets-client";

export default async function BudgetsPage() {
  const ctx = await getAuthenticatedContext({ requireWorkspace: true });
  const supabase = await createClient();

  const currentMonth = new Date().toISOString().slice(0, 7);
  const monthStart = `${currentMonth}-01T00:00:00.000Z`;

  const [
    { data: budgets },
    { data: allowances },
    { data: deposits },
    { data: accounts },
    { data: monthTxs },
  ] = await Promise.all([
    supabase.from("budgets").select("*").order("created_at", { ascending: false }),
    supabase.from("parental_allowances").select("*").order("month_key", { ascending: false }),
    supabase.from("parental_funding_deposits").select("*").order("deposit_date", { ascending: false }),
    supabase.from("accounts").select("*").eq("owner_id", ctx.user.id),
    supabase
      .from("transactions")
      .select("category, amount_paise, transaction_type, status")
      .gte("occurred_at", monthStart),
  ]);

  const spentByCategoryPaise: Record<string, number> = {};
  for (const tx of monthTxs ?? []) {
    if (tx.status !== "approved") continue;
    if (tx.transaction_type === "expense" || tx.transaction_type === "shared_expense") {
      const key = tx.category.toLowerCase();
      spentByCategoryPaise[key] = (spentByCategoryPaise[key] ?? 0) + tx.amount_paise;
    }
  }

  return (
    <BudgetsClient
      budgets={budgets ?? []}
      allowances={allowances ?? []}
      deposits={deposits ?? []}
      accounts={accounts ?? []}
      spentByCategoryPaise={spentByCategoryPaise}
    />
  );
}
