import { createClient } from "@/lib/supabase/server";
import { getAuthenticatedContext } from "@/lib/workspace/get-context";
import { RecurringClient } from "@/components/recurring/recurring-client";

export default async function RecurringPage() {
  const ctx = await getAuthenticatedContext({ requireWorkspace: true });
  const supabase = await createClient();

  const [{ data: subscriptions }, { data: accounts }] = await Promise.all([
    supabase.from("recurring_payments").select("*").order("next_renewal_date", { ascending: true }),
    supabase.from("accounts").select("*").eq("owner_id", ctx.user.id),
  ]);

  return <RecurringClient subscriptions={subscriptions ?? []} accounts={accounts ?? []} />;
}
