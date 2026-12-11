-- DuoLedger: 30-Minute Temporary Unlock for 48-Hour Locked Transactions
-- Preserves the 48-hour ERP lock while allowing audited temporary unlocks (with partner approval for shared entries).

alter table public.transactions
  add column if not exists unlocked_until timestamptz,
  add column if not exists unlock_requested_by uuid references public.profiles(id) on delete set null,
  add column if not exists unlock_reason text not null default '',
  add column if not exists unlock_requested_at timestamptz;

-- 1. Personal transaction 30-min unlock (requires reason, logged to audit_logs)
create or replace function public.unlock_personal_transaction(
  p_transaction_id uuid,
  p_reason text
)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid;
  v_tx public.transactions%rowtype;
  v_until timestamptz;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  if char_length(trim(coalesce(p_reason, ''))) < 3 then
    raise exception 'Please provide a reason (at least 3 characters) to unlock this entry';
  end if;

  select * into v_tx
  from public.transactions
  where id = p_transaction_id
  for update;

  if not found then
    raise exception 'Transaction not found';
  end if;

  if v_tx.created_by <> v_user_id then
    raise exception 'Only the creator can unlock this transaction';
  end if;

  if v_tx.transaction_type in ('shared_expense', 'settlement', 'reimbursement') then
    raise exception 'Shared ledger entries require partner approval to unlock';
  end if;

  v_until := now() + interval '30 minutes';

  update public.transactions
  set unlocked_until = v_until,
      unlock_requested_by = v_user_id,
      unlock_reason = trim(p_reason),
      unlock_requested_at = now()
  where id = p_transaction_id;

  insert into public.audit_logs (workspace_id, actor_id, action, entity_type, entity_id, visibility, metadata)
  values (
    v_tx.workspace_id,
    v_user_id,
    'transaction.unlocked',
    'transaction',
    v_tx.id,
    v_tx.visibility,
    jsonb_build_object('reason', trim(p_reason), 'unlocked_until', v_until)
  );

  return v_until;
end;
$$;

-- 2. Request 30-min unlock for a shared ledger entry (requires partner approval)
create or replace function public.request_shared_transaction_unlock(
  p_transaction_id uuid,
  p_reason text
)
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

  if char_length(trim(coalesce(p_reason, ''))) < 3 then
    raise exception 'Please provide a reason (at least 3 characters) to request an unlock';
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

  update public.transactions
  set unlock_requested_by = v_user_id,
      unlock_reason = trim(p_reason),
      unlock_requested_at = now()
  where id = p_transaction_id;

  insert into public.audit_logs (workspace_id, actor_id, action, entity_type, entity_id, visibility, metadata)
  values (
    v_tx.workspace_id,
    v_user_id,
    'transaction.unlock_requested',
    'transaction',
    v_tx.id,
    'shared_summary',
    jsonb_build_object('reason', trim(p_reason))
  );
end;
$$;

-- 3. Partner approves or rejects shared unlock request
create or replace function public.review_shared_transaction_unlock(
  p_transaction_id uuid,
  p_approve boolean
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid;
  v_tx public.transactions%rowtype;
  v_until timestamptz;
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

  if v_tx.unlock_requested_by is null then
    raise exception 'No pending unlock request';
  end if;

  if v_tx.unlock_requested_by = v_user_id then
    raise exception 'Partner must approve your unlock request';
  end if;

  if p_approve then
    v_until := now() + interval '30 minutes';
    update public.transactions
    set unlocked_until = v_until,
        unlock_requested_by = null
    where id = p_transaction_id;

    insert into public.audit_logs (workspace_id, actor_id, action, entity_type, entity_id, visibility, metadata)
    values (
      v_tx.workspace_id,
      v_user_id,
      'transaction.unlock_approved',
      'transaction',
      v_tx.id,
      'shared_summary',
      jsonb_build_object('unlocked_until', v_until, 'reason', v_tx.unlock_reason)
    );
  else
    update public.transactions
    set unlock_requested_by = null,
        unlock_reason = ''
    where id = p_transaction_id;

    insert into public.audit_logs (workspace_id, actor_id, action, entity_type, entity_id, visibility, metadata)
    values (
      v_tx.workspace_id,
      v_user_id,
      'transaction.unlock_rejected',
      'transaction',
      v_tx.id,
      'shared_summary',
      jsonb_build_object('reason', v_tx.unlock_reason)
    );
  end if;
end;
$$;

-- 4. Edit transaction while within 48h OR temporarily unlocked
create or replace function public.update_unlocked_transaction_atomic(
  p_transaction_id uuid,
  p_amount_paise bigint,
  p_description text,
  p_category text default null,
  p_note text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid;
  v_tx public.transactions%rowtype;
  v_is_shared boolean;
  v_is_unlocked boolean;
  v_split record;
  v_split_count integer;
  v_idx integer := 0;
  v_running bigint := 0;
  v_new_share bigint;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  if p_amount_paise <= 0 then
    raise exception 'Amount must be greater than ₹0.00';
  end if;

  if char_length(trim(coalesce(p_description, ''))) < 1 then
    raise exception 'Description is required';
  end if;

  select * into v_tx
  from public.transactions
  where id = p_transaction_id
  for update;

  if not found then
    raise exception 'Transaction not found';
  end if;

  v_is_shared := v_tx.transaction_type in ('shared_expense', 'settlement', 'reimbursement');
  v_is_unlocked := (v_tx.unlocked_until is not null and v_tx.unlocked_until > now());

  if v_is_shared then
    if not public.is_workspace_member(v_tx.workspace_id) then
      raise exception 'Unauthorized';
    end if;
    if (now() - v_tx.created_at > interval '48 hours') and not v_is_unlocked then
      raise exception 'Shared entry is locked. Request partner unlock first.';
    end if;
    if not v_is_unlocked and v_tx.created_by <> v_user_id then
      raise exception 'Only the creator or a partner-approved unlock can edit this entry';
    end if;
  else
    if v_tx.created_by <> v_user_id then
      raise exception 'Only the creator can edit this transaction';
    end if;
    if (now() - v_tx.created_at > interval '48 hours') and not v_is_unlocked then
      raise exception 'Transaction is locked after 48 hours. Unlock it first with a reason.';
    end if;
  end if;

  update public.transactions
  set amount_paise = p_amount_paise,
      description = trim(p_description),
      category = coalesce(nullif(trim(coalesce(p_category, '')), ''), category),
      note = coalesce(p_note, note)
  where id = p_transaction_id;

  -- If shared_expense amount changed, proportionally scale existing splits deterministically
  if v_tx.transaction_type = 'shared_expense' and p_amount_paise <> v_tx.amount_paise then
    select count(*) into v_split_count from public.transaction_splits where transaction_id = p_transaction_id;
    if v_split_count > 0 then
      for v_split in
        select id, share_amount_paise
        from public.transaction_splits
        where transaction_id = p_transaction_id
        order by id asc
      loop
        v_idx := v_idx + 1;
        if v_idx = v_split_count then
          v_new_share := p_amount_paise - v_running;
        else
          v_new_share := round((v_split.share_amount_paise::numeric / v_tx.amount_paise::numeric) * p_amount_paise)::bigint;
          v_running := v_running + v_new_share;
        end if;

        update public.transaction_splits
        set share_amount_paise = v_new_share
        where id = v_split.id;
      end loop;
    end if;
  end if;

  if v_tx.account_id is not null then
    perform public.recalculate_account_balance(v_tx.account_id);
  end if;
  if v_tx.destination_account_id is not null then
    perform public.recalculate_account_balance(v_tx.destination_account_id);
  end if;

  insert into public.audit_logs (workspace_id, actor_id, action, entity_type, entity_id, visibility, metadata)
  values (
    v_tx.workspace_id,
    v_user_id,
    'transaction.edited',
    'transaction',
    v_tx.id,
    v_tx.visibility,
    jsonb_build_object(
      'old_amount_paise', v_tx.amount_paise,
      'new_amount_paise', p_amount_paise,
      'old_description', v_tx.description,
      'new_description', trim(p_description)
    )
  );
end;
$$;

-- 5. Allow delete_personal_transaction_atomic when unlocked_until > now()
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

  if now() - v_tx.created_at > interval '48 hours'
     and (v_tx.unlocked_until is null or v_tx.unlocked_until <= now()) then
    raise exception 'Transactions older than 2 days (48 hours) are locked. Unlock with a reason to delete.';
  end if;

  insert into public.audit_logs (workspace_id, actor_id, action, entity_type, entity_id, visibility, metadata)
  values (
    v_tx.workspace_id,
    v_user_id,
    'transaction.deleted',
    'transaction',
    v_tx.id,
    v_tx.visibility,
    jsonb_build_object('description', v_tx.description, 'amount_paise', v_tx.amount_paise, 'unlock_reason', v_tx.unlock_reason)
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

-- 6. Allow request_shared_transaction_delete when unlocked_until > now()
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

  if now() - v_tx.created_at > interval '48 hours'
     and (v_tx.unlocked_until is null or v_tx.unlocked_until <= now()) then
    raise exception 'Shared ledger entries older than 2 days (48 hours) are locked. Request partner unlock first.';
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

NOTIFY pgrst, 'reload schema';
