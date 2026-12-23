import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
import { getAuthenticatedContext } from "@/lib/workspace/get-context";
import { AccountsClient } from "@/components/accounts/accounts-client";

export default async function AccountsPage() {
  const ctx = await getAuthenticatedContext({ requireWorkspace: true });
  const supabase = await createClient();

  const [{ data: accounts }, { data: debitCards }] = await Promise.all([
    supabase
      .from("accounts")
      .select("*")
      .order("account_kind", { ascending: true })
      .order("created_at", { ascending: true }),
    supabase
      .from("debit_cards")
      .select("*")
      .order("created_at", { ascending: false }),
  ]);

  return (
    <AccountsClient
      accounts={accounts ?? []}
      debitCards={debitCards ?? []}
      currentUserId={ctx.user.id}
    />
  );
}
