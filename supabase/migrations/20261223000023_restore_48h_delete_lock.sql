

-- DuoLedger: Remove temporary unlock and restore strict 48-hour delete lock
-- Restores the 48-hour deletion window on personal transactions, shared ledger entries,
-- and external long-term payments.

create or replace function public.delete_personal_transaction_atomic(p_transaction_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid;
  v_tx public.transactions%rowtype;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  select * into v_tx
  from public.transactions
  where id = p_transaction_id
  for update;

  if not found then
    raise exception 'Transaction not found';
  end if;

  if v_tx.created_by <> v_user_id then
    raise exception 'Only the creator can delete this transaction';
  end if;

  if v_tx.transaction_type in ('shared_expense', 'settlement', 'reimbursement') then
    raise exception 'Shared ledger entries must be deleted through Shared Ledger approval';
  end if;

  if now() - v_tx.created_at > interval '48 hours' then
    raise exception 'Transactions older than 2 days (48 hours) are locked and cannot be deleted';
  end if;

  insert into public.audit_logs (workspace_id, actor_id, action, entity_type, entity_id, visibility, metadata)
  values (
    v_tx.workspace_id,
    v_user_id,
    'transaction.deleted',
    'transaction',
    v_tx.id,
    v_tx.visibility,
    jsonb_build_object('description', v_tx.description, 'amount_paise', v_tx.amount_paise)
  );

  delete from public.transactions where id = p_transaction_id;

  if v_tx.account_id is not null then
    perform public.recalculate_account_balance(v_tx.account_id);
  end if;
  if v_tx.destination_account_id is not null then
    perform public.recalculate_account_balance(v_tx.destination_account_id);
  end if;
end;
$$;

create or replace function public.request_shared_transaction_delete(
  p_transaction_id uuid,
  p_reason text default ''
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid;
  v_tx public.transactions%rowtype;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  select * into v_tx
  from public.transactions
  where id = p_transaction_id
  for update;

  if not found then
    raise exception 'Transaction not found';
  end if;

  if not public.is_workspace_member(v_tx.workspace_id) then
    raise exception 'Unauthorized';
  end if;

  if now() - v_tx.created_at > interval '48 hours' then
    raise exception 'Shared ledger entries older than 2 days (48 hours) are locked and cannot be deleted';
  end if;

  if v_tx.status in ('pending_review', 'rejected', 'draft') and v_tx.created_by = v_user_id then
    insert into public.audit_logs (workspace_id, actor_id, action, entity_type, entity_id, visibility, metadata)
    values (
      v_tx.workspace_id,
      v_user_id,
      'transaction.deleted_unapproved',
      'transaction',
      v_tx.id,
      'shared_summary',
      jsonb_build_object('description', v_tx.description, 'amount_paise', v_tx.amount_paise)
    );

    delete from public.transactions where id = p_transaction_id;

    if v_tx.account_id is not null then
      perform public.recalculate_account_balance(v_tx.account_id);
    end if;

    return 'deleted';
  end if;

  update public.transactions
  set delete_requested_by = v_user_id,
      delete_requested_at = now(),
      delete_reason = coalesce(p_reason, '')
  where id = p_transaction_id;

  insert into public.audit_logs (workspace_id, actor_id, action, entity_type, entity_id, visibility, metadata)
  values (
    v_tx.workspace_id,
    v_user_id,
    'transaction.delete_requested',
    'transaction',
    v_tx.id,
    'shared_summary',
    jsonb_build_object('reason', coalesce(p_reason, ''))
  );

  return 'requested';
end;
$$;

create or replace function public.delete_external_long_term_payment_atomic(
  p_external_payment_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid;
  v_ext public.external_long_term_payments%rowtype;
  v_affected_accounts uuid[];
  v_acc_id uuid;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  select * into v_ext
  from public.external_long_term_payments
  where id = p_external_payment_id
  for update;

  if not found then
    raise exception 'External long-term payment not found';
  end if;

  if v_ext.owner_id <> v_user_id then
    raise exception 'Only the owner can delete this entry';
  end if;

  if now() - v_ext.created_at > interval '48 hours' then
    raise exception 'Entries older than 48 hours are locked and cannot be deleted';
  end if;

  select array_agg(distinct acc_id) into v_affected_accounts
  from (
    select account_id as acc_id
    from public.transactions
    where id = v_ext.linked_transaction_id and account_id is not null
    union all
    select t.account_id as acc_id
    from public.external_long_term_repayments r
    join public.transactions t on t.id = r.linked_transaction_id
    where r.external_payment_id = p_external_payment_id and t.account_id is not null
  ) s;

  delete from public.transactions
  where id in (
    select linked_transaction_id
    from public.external_long_term_repayments
    where external_payment_id = p_external_payment_id
      and linked_transaction_id is not null
  );

  if v_ext.linked_transaction_id is not null then
    delete from public.transactions where id = v_ext.linked_transaction_id;
  end if;

  delete from public.external_long_term_payments where id = p_external_payment_id;

  if v_affected_accounts is not null then
    foreach v_acc_id in array v_affected_accounts
    loop
      perform public.recalculate_account_balance(v_acc_id);
    end loop;
  end if;
end;
$$;

NOTIFY pgrst, 'reload schema';
