import { createClient } from "@/lib/supabase/server";
import { getAuthenticatedContext } from "@/lib/workspace/get-context";
import { OrdersClient } from "@/components/orders/orders-client";

export default async function OrdersPage() {
  const ctx = await getAuthenticatedContext({ requireWorkspace: true });
  const supabase = await createClient();

  const [{ data: orders }, { data: accounts }] = await Promise.all([
    supabase.from("orders").select("*").order("order_date", { ascending: false }).limit(50),
    supabase.from("accounts").select("*").eq("owner_id", ctx.user.id),
  ]);

  return <OrdersClient orders={orders ?? []} accounts={accounts ?? []} />;
}
