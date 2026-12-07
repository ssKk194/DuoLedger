import { createClient } from "@/lib/supabase/server";
import { getAuthenticatedContext } from "@/lib/workspace/get-context";
import {
  LoansClient,
  type LoanWithRepayments,
} from "@/components/loans/loans-client";

export default async function LoansPage() {
  const ctx = await getAuthenticatedContext({ requireWorkspace: true });
  const supabase = await createClient();

  const [{ data: accounts }, { data: loans }, { data: repayments }] =
    await Promise.all([
      supabase
        .from("accounts")
        .select("*")
        .eq("owner_id", ctx.user.id)
        .order("created_at", { ascending: true }),
      supabase
        .from("loans")
        .select("*")
        .order("loan_date", { ascending: false }),
      supabase
        .from("loan_repayments")
        .select("*")
        .order("repaid_at", { ascending: false }),
    ]);

  const repsByLoan = new Map<string, NonNullable<typeof repayments>>();
  for (const r of repayments ?? []) {
    const arr = repsByLoan.get(r.loan_id) ?? [];
    arr.push(r);
    repsByLoan.set(r.loan_id, arr);
  }

  const loansWithRepayments: LoanWithRepayments[] = (loans ?? []).map((l) => ({
    ...l,
    repayments: repsByLoan.get(l.id) ?? [],
  }));

  return (
    <LoansClient
      currentUserId={ctx.user.id}
      currentUserName={ctx.profile.display_name || ctx.user.email}
      partnerId={ctx.partner?.id ?? null}
      partnerName={ctx.partner?.display_name ?? null}
      partnerUpiId={ctx.partner?.upi_id ?? ""}
      accounts={accounts ?? []}
      loans={loansWithRepayments}
    />
  );
}
