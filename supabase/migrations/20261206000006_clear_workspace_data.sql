-- Temporary universal "Clear All Financial Data" RPC for testing/resetting a workspace.
-- Preserves user profiles, workspace, and workspace_members; clears all financial records in the workspace.

create or replace function public.clear_workspace_financial_data(p_workspace_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  if not public.is_workspace_owner(p_workspace_id) then
    raise exception 'Only the workspace owner can clear all workspace data';
  end if;

  delete from public.import_review_items where workspace_id = p_workspace_id;
  delete from public.statement_imports where workspace_id = p_workspace_id;
  delete from public.attachments where workspace_id = p_workspace_id;
  delete from public.train_tickets where workspace_id = p_workspace_id;
  delete from public.orders where workspace_id = p_workspace_id;
  delete from public.recurring_payment_logs where recurring_id in (
    select id from public.recurring_payments where workspace_id = p_workspace_id
  );
  delete from public.recurring_payments where workspace_id = p_workspace_id;
  delete from public.parental_funding_deposits where workspace_id = p_workspace_id;
  delete from public.parental_allowances where workspace_id = p_workspace_id;
  delete from public.budgets where workspace_id = p_workspace_id;
  delete from public.loan_repayments where loan_id in (
    select id from public.loans where workspace_id = p_workspace_id
  );
  delete from public.loans where workspace_id = p_workspace_id;
  delete from public.transactions where workspace_id = p_workspace_id;
  delete from public.debit_cards where workspace_id = p_workspace_id;
  delete from public.accounts where workspace_id = p_workspace_id;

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
