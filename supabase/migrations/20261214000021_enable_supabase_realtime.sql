-- DuoLedger: Enable Supabase Realtime (postgres_changes) for live cross-device sync
-- Without adding tables to supabase_realtime, postgres_changes subscriptions receive no events.

do $$
declare
  v_tbl text;
begin
  foreach v_tbl in array array[
    'transactions',
    'transaction_splits',
    'loans',
    'loan_repayments',
    'accounts',
    'workspace_members',
    'external_long_term_payments',
    'external_long_term_repayments',
    'budgets',
    'recurring_payments',
    'orders',
    'train_tickets',
    'profiles'
  ]
  loop
    if to_regclass('public.' || v_tbl) is not null then
      begin
        execute format('alter publication supabase_realtime add table public.%I', v_tbl);
      exception
        when duplicate_object then
          null;
      end;
    end if;
  end loop;
end $$;

alter table public.transactions replica identity full;
alter table public.transaction_splits replica identity full;
alter table public.loans replica identity full;
alter table public.accounts replica identity full;

NOTIFY pgrst, 'reload schema';
