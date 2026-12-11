-- DuoLedger: Clear any specific section (or Everything) in a workspace (Owner only)
-- Preserves user logins, profiles, workspace, and workspace membership.

create or replace function public.clear_workspace_section(
  p_workspace_id uuid,
  p_section text default 'all'
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid;
  v_acc_id uuid;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  if not public.is_workspace_owner(p_workspace_id) then
    raise exception 'Only the workspace owner can clear workspace data';
  end if;

  if p_section = 'all' then
    perform public.clear_workspace_financial_data(p_workspace_id);
    return;

  elsif p_section = 'transactions' then
    delete from public.transactions where workspace_id = p_workspace_id;
    for v_acc_id in select id from public.accounts where workspace_id = p_workspace_id
    loop
      perform public.recalculate_account_balance(v_acc_id);
    end loop;

  elsif p_section = 'shared_ledger' then
    delete from public.transactions
    where workspace_id = p_workspace_id
      and transaction_type in ('shared_expense', 'settlement', 'reimbursement');
    for v_acc_id in select id from public.accounts where workspace_id = p_workspace_id
    loop
      perform public.recalculate_account_balance(v_acc_id);
    end loop;

  elsif p_section = 'long_term_payments' then
    if to_regclass('public.loan_repayments') is not null then
      delete from public.loan_repayments
      where loan_id in (select id from public.loans where workspace_id = p_workspace_id);
    end if;
    delete from public.loans where workspace_id = p_workspace_id;

  elsif p_section = 'accounts' then
    update public.transactions
    set account_id = null,
        destination_account_id = null
    where workspace_id = p_workspace_id;
    delete from public.debit_cards where workspace_id = p_workspace_id;
    delete from public.accounts where workspace_id = p_workspace_id;

  elsif p_section = 'budgets' then
    if to_regclass('public.parental_funding_deposits') is not null then
      delete from public.parental_funding_deposits where workspace_id = p_workspace_id;
    end if;
    if to_regclass('public.parental_allowances') is not null then
      delete from public.parental_allowances where workspace_id = p_workspace_id;
    end if;
    if to_regclass('public.budgets') is not null then
      delete from public.budgets where workspace_id = p_workspace_id;
    end if;

  elsif p_section = 'recurring' then
    if to_regclass('public.recurring_payment_logs') is not null and to_regclass('public.recurring_payments') is not null then
      delete from public.recurring_payment_logs
      where recurring_id in (select id from public.recurring_payments where workspace_id = p_workspace_id);
    end if;
    if to_regclass('public.recurring_payments') is not null then
      delete from public.recurring_payments where workspace_id = p_workspace_id;
    end if;

  elsif p_section = 'orders' then
    if to_regclass('public.orders') is not null then
      delete from public.orders where workspace_id = p_workspace_id;
    end if;

  elsif p_section = 'train_tickets' then
    if to_regclass('public.train_tickets') is not null then
      delete from public.train_tickets where workspace_id = p_workspace_id;
    end if;

  elsif p_section = 'imports' then
    if to_regclass('public.import_review_items') is not null then
      delete from public.import_review_items where workspace_id = p_workspace_id;
    end if;
    if to_regclass('public.statement_imports') is not null then
      delete from public.statement_imports where workspace_id = p_workspace_id;
    end if;

  else
    raise exception 'Invalid section specified: %', p_section;
  end if;

  insert into public.audit_logs (workspace_id, actor_id, action, entity_type, entity_id, visibility, metadata)
  values (
    p_workspace_id,
    v_user_id,
    'workspace.section_cleared',
    'workspace',
    p_workspace_id,
    'shared_summary',
    jsonb_build_object('section', p_section, 'cleared_at', now())
  );
end;
$$;

NOTIFY pgrst, 'reload schema';
