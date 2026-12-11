import { createClient } from "@/lib/supabase/server";
import { getAuthenticatedContext } from "@/lib/workspace/get-context";
import {
  LoansClient,
  type LoanWithRepayments,
} from "@/components/loans/loans-client";

export default async function LoansPage() {
  const ctx = await getAuthenticatedContext({ requireWorkspace: true });
  const supabase = await createClient();

  const [
    { data: accounts },
    { data: partnerAccounts },
    { data: loans },
    { data: repayments },
    { data: externalPayments },
  ] = await Promise.all([
      supabase
        .from("accounts")
        .select("*")
        .eq("owner_id", ctx.user.id)
        .order("created_at", { ascending: true }),
      supabase.rpc("get_partner_settlement_accounts", {
        p_workspace_id: ctx.workspace!.id,
      }),
      supabase
        .from("loans")
        .select("*")
        .order("loan_date", { ascending: false }),
      supabase
        .from("loan_repayments")
        .select("*")
        .order("repaid_at", { ascending: false }),
      supabase
        .from("external_long_term_payments")
        .select("*")
        .order("payment_date", { ascending: false }),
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
    <LoansClient
      currentUserId={ctx.user.id}
      currentUserName={ctx.profile.display_name || ctx.user.email}
      partnerId={ctx.partner?.id ?? null}
      partnerName={ctx.partner?.display_name ?? null}
      partnerUpis={partnerUpis}
      accounts={accounts ?? []}
      partnerAccounts={partnerAccounts ?? []}
      loans={loansWithRepayments}
      externalPayments={externalPayments ?? []}
    />
  );
}
