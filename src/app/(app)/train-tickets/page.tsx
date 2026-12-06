import { createClient } from "@/lib/supabase/server";
import { getAuthenticatedContext } from "@/lib/workspace/get-context";
import { TicketsClient } from "@/components/tickets/tickets-client";

export default async function TrainTicketsPage() {
  const ctx = await getAuthenticatedContext({ requireWorkspace: true });
  const supabase = await createClient();

  const [{ data: tickets }, { data: accounts }] = await Promise.all([
    supabase.from("train_tickets").select("*").order("journey_date", { ascending: false }),
    supabase.from("accounts").select("*").eq("owner_id", ctx.user.id),
  ]);

  return (
    <TicketsClient
      tickets={tickets ?? []}
      accounts={accounts ?? []}
      currentUserId={ctx.user.id}
    />
  );
}
