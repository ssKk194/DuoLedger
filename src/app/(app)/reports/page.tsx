import { createClient } from "@/lib/supabase/server";
import { getAuthenticatedContext } from "@/lib/workspace/get-context";
import { ReportsClient } from "@/components/reports/reports-client";

export default async function ReportsPage() {
  const ctx = await getAuthenticatedContext({ requireWorkspace: true });
  const supabase = await createClient();

  const [{ data: transactions }, { data: loans }] = await Promise.all([
    supabase
      .from("transactions")
      .select("*")
      .order("occurred_at", { ascending: false })
      .limit(500),
    supabase.from("loans").select("*").order("loan_date", { ascending: false }),
  ]);

  return (
    <ReportsClient
      transactions={transactions ?? []}
      loans={loans ?? []}
      currentUserId={ctx.user.id}
      requireExportConfirm={ctx.privatePreferences?.require_reauth_for_exports ?? true}
    />
  );
}
