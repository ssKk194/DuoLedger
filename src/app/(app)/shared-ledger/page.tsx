import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
import { getAuthenticatedContext } from "@/lib/workspace/get-context";
import {
  SharedLedgerClient,
  type SharedTransactionWithSplits,
} from "@/components/shared/shared-ledger-client";

export default async function SharedLedgerPage() {
  const ctx = await getAuthenticatedContext({ requireWorkspace: true });
  const supabase = await createClient();

  const [{ data: accounts }, { data: debitCards }, { data: partnerAccounts }, { data: txs }, { data: splits }] =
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
      supabase.rpc("get_partner_settlement_accounts", {
        p_workspace_id: ctx.workspace!.id,
      }),
      supabase
        .from("transactions")
        .select("*")
        .in("transaction_type", ["shared_expense", "settlement", "reimbursement"])
        .order("occurred_at", { ascending: false })
        .limit(2000),
      supabase.from("transaction_splits").select("*"),
    ]);

  const splitsByTx = new Map<
    string,
    NonNullable<typeof splits>
  >();
  for (const s of splits ?? []) {
    const arr = splitsByTx.get(s.transaction_id) ?? [];
    arr.push(s);
    splitsByTx.set(s.transaction_id, arr);
  }

  const sharedTransactions: SharedTransactionWithSplits[] = (txs ?? []).map(
    (t) => ({
      ...t,
      splits: splitsByTx.get(t.id) ?? [],
    })
  );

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
    <SharedLedgerClient
      currentUserId={ctx.user.id}
      currentUserName={ctx.profile.display_name || ctx.user.email}
      partnerId={ctx.partner?.id ?? null}
      partnerName={ctx.partner?.display_name ?? null}
      partnerUpis={partnerUpis}
      accounts={accounts ?? []}
      debitCards={debitCards ?? []}
      partnerAccounts={partnerAccounts ?? []}
      sharedTransactions={sharedTransactions}
    />
  );
}
