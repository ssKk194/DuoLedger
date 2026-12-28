import { createClient } from "@/lib/supabase/server";
import { getAuthenticatedContext } from "@/lib/workspace/get-context";
import { ReportsClient } from "@/components/reports/reports-client";

export default async function ReportsPage() {
  const ctx = await getAuthenticatedContext({ requireWorkspace: true });
  const supabase = await createClient();

  const [
    { data: accounts },
    { data: transactions },
    { data: loans },
    { data: mySplits },
  ] = await Promise.all([
    supabase
      .from("accounts")
      .select("*")
      .eq("owner_id", ctx.user.id)
      .order("created_at", { ascending: true }),
    supabase
      .from("transactions")
      .select("*")
      .order("occurred_at", { ascending: false })
      .limit(2000),
    supabase.from("loans").select("*").order("loan_date", { ascending: false }),
    supabase
      .from("transaction_splits")
      .select("transaction_id, user_id, share_amount_paise")
      .eq("user_id", ctx.user.id),
  ]);

  return (
    <ReportsClient
      accounts={accounts ?? []}
      transactions={transactions ?? []}
      loans={loans ?? []}
      mySplits={mySplits ?? []}
      currentUserId={ctx.user.id}
      requireExportConfirm={ctx.privatePreferences?.require_reauth_for_exports ?? true}
    />
  );
}
