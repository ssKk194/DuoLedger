-- DuoLedger Phase 6: Bank Account Delete & Two-User Approval for Shared Ledger Deletion

alter table public.transactions
  add column if not exists delete_requested_by uuid references public.profiles(id) on delete set null,
  add column if not exists delete_requested_at timestamptz,
  add column if not exists delete_reason text not null default '';

-- Request deletion of a shared ledger transaction.
-- Unapproved (pending_review/rejected) entries created by the user can be deleted immediately;
-- approved shared entries require the other participant's explicit approval.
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

  -- If still pending_review or rejected and owned by requester, delete directly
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

  -- Approved shared entry: record delete request for partner approval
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
    jsonb_build_object('description', v_tx.description, 'amount_paise', v_tx.amount_paise, 'reason', coalesce(p_reason, ''))
  );

  return 'pending_partner_approval';
end;
$$;

-- Approve or reject a partner's request to delete a shared ledger transaction.
create or replace function public.review_shared_transaction_delete(
  p_transaction_id uuid,
  p_approve boolean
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

  if v_tx.delete_requested_by is null then
    raise exception 'No delete request is pending for this transaction';
  end if;

  if v_tx.delete_requested_by = v_user_id then
    raise exception 'The other participant must approve this deletion';
  end if;

  if p_approve then
    insert into public.audit_logs (workspace_id, actor_id, action, entity_type, entity_id, visibility, metadata)
    values (
      v_tx.workspace_id,
      v_user_id,
      'transaction.deleted_approved',
      'transaction',
      v_tx.id,
      'shared_summary',
      jsonb_build_object(
        'description', v_tx.description,
        'amount_paise', v_tx.amount_paise,
        'requested_by', v_tx.delete_requested_by
      )
    );

    delete from public.transactions where id = p_transaction_id;

    if v_tx.account_id is not null then
      perform public.recalculate_account_balance(v_tx.account_id);
    end if;

    return 'deleted';
  else
    update public.transactions
    set delete_requested_by = null,
        delete_requested_at = null,
        delete_reason = ''
    where id = p_transaction_id;

    insert into public.audit_logs (workspace_id, actor_id, action, entity_type, entity_id, visibility, metadata)
    values (
      v_tx.workspace_id,
      v_user_id,
      'transaction.delete_rejected',
      'transaction',
      v_tx.id,
      'shared_summary',
      jsonb_build_object('description', v_tx.description)
    );

    return 'rejected';
  end if;
end;
$$;
