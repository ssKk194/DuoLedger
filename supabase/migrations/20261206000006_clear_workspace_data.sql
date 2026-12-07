-- Temporary universal "Clear All Financial Data" RPC for testing/resetting a workspace.
-- Preserves user profiles, workspace, and workspace_members; safely skips tables from unapplied migrations.

create or replace function public.clear_workspace_financial_data(p_workspace_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid;
  v_tbl text;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  if not public.is_workspace_owner(p_workspace_id) then
    raise exception 'Only the workspace owner can clear all workspace data';
  end if;

  if to_regclass('public.recurring_payment_logs') is not null and to_regclass('public.recurring_payments') is not null then
    execute 'delete from public.recurring_payment_logs where recurring_id in (select id from public.recurring_payments where workspace_id = $1)' using p_workspace_id;
  end if;

  if to_regclass('public.loan_repayments') is not null and to_regclass('public.loans') is not null then
    execute 'delete from public.loan_repayments where loan_id in (select id from public.loans where workspace_id = $1)' using p_workspace_id;
  end if;

  foreach v_tbl in array array[
    'import_review_items',
    'statement_imports',
    'attachments',
    'train_tickets',
    'orders',
    'recurring_payments',
    'parental_funding_deposits',
    'parental_allowances',
    'budgets',
    'loans',
    'transactions',
    'debit_cards',
    'accounts'
  ]
  loop
    if to_regclass('public.' || v_tbl) is not null then
      execute format('delete from public.%I where workspace_id = $1', v_tbl) using p_workspace_id;
    end if;
  end loop;

  insert into public.audit_logs (workspace_id, actor_id, action, entity_type, entity_id, visibility, metadata)
  values (
    p_workspace_id,
    v_user_id,
    'workspace.data_cleared',
    'workspace',
    p_workspace_id,
    'shared_summary',
    jsonb_build_object('cleared_at', now())
  );
end;
$$;
