import { createClient } from "@/lib/supabase/server";
import { getAuthenticatedContext } from "@/lib/workspace/get-context";
import { ImportsClient } from "@/components/imports/imports-client";

export default async function ImportsPage() {
  const ctx = await getAuthenticatedContext({ requireWorkspace: true });
  const supabase = await createClient();

  const [{ data: accounts }, { data: imports }, { data: reviewItems }] =
    await Promise.all([
      supabase.from("accounts").select("*").eq("owner_id", ctx.user.id),
      supabase
        .from("statement_imports")
        .select("*")
        .eq("owner_id", ctx.user.id)
        .order("created_at", { ascending: false })
        .limit(20),
      supabase
        .from("import_review_items")
        .select("*")
        .eq("owner_id", ctx.user.id)
        .order("occurred_at", { ascending: false })
        .limit(100),
    ]);

  return (
    <ImportsClient
      accounts={accounts ?? []}
      imports={imports ?? []}
      reviewItems={reviewItems ?? []}
    />
  );
}
