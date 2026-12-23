import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
import { getAuthenticatedContext } from "@/lib/workspace/get-context";
import { TransactionsClient } from "@/components/transactions/transactions-client";

export default async function TransactionsPage() {
  const ctx = await getAuthenticatedContext({ requireWorkspace: true });
  const supabase = await createClient();

  const [{ data: accounts }, { data: debitCards }, { data: transactions }] =
    await Promise.all([
      supabase
        .from("accounts")
        .select("*")
        .eq("owner_id", ctx.user.id)
        .order("created_at", { ascending: true }),
      supabase
        .from("debit_cards")
        .select("*")
        .eq("owner_id", ctx.user.id)
        .eq("status", "active"),
      supabase
        .from("transactions")
        .select("*")
        .order("occurred_at", { ascending: false })
        .limit(100),
    ]);

  const partnerUpis =
    Array.isArray(ctx.partner?.upi_ids) && ctx.partner.upi_ids.length > 0
      ? ctx.partner.upi_ids
      : ctx.partner?.upi_id
        ? [
            {
              id: "default-1",
              label: "Primary UPI",
              upi_id: ctx.partner.upi_id,
              is_default: true,
            },
          ]
        : [];

  return (
    <TransactionsClient
      currentUserId={ctx.user.id}
      partnerName={ctx.partner?.display_name ?? null}
      partnerUpis={partnerUpis}
      accounts={accounts ?? []}
      debitCards={debitCards ?? []}
      transactions={transactions ?? []}
      defaultVisibility={ctx.profile.default_visibility}
    />
  );
}
