import { createClient } from "@/lib/supabase/server";
import { getAuthenticatedContext } from "@/lib/workspace/get-context";
import {
  OthersClient,
  type ExternalLtpWithRepayments,
} from "@/components/others/others-client";

export default async function OthersPage() {
  const ctx = await getAuthenticatedContext({ requireWorkspace: true });
  const supabase = await createClient();

  const [{ data: accounts }, { data: externalRows }, { data: externalReps }] =
    await Promise.all([
      supabase
        .from("accounts")
        .select("*")
        .eq("owner_id", ctx.user.id)
        .order("created_at", { ascending: true }),
      supabase
        .from("external_long_term_payments")
        .select("*")
        .order("payment_date", { ascending: false }),
      supabase
        .from("external_long_term_repayments")
        .select("*")
        .order("repaid_at", { ascending: false }),
    ]);

  const repsByParent = new Map<string, NonNullable<typeof externalReps>>();
  for (const r of externalReps ?? []) {
    const arr = repsByParent.get(r.external_payment_id) ?? [];
    arr.push(r);
    repsByParent.set(r.external_payment_id, arr);
  }

  const externalPayments: ExternalLtpWithRepayments[] = (
    externalRows ?? []
  ).map((p) => ({
    ...p,
    repayments: repsByParent.get(p.id) ?? [],
  }));

  return (
    <OthersClient
      accounts={accounts ?? []}
      externalPayments={externalPayments}
    />
  );
}
