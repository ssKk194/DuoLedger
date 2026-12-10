-- DuoLedger: Allow actual payer to link their account when approving a shared expense
-- When Partner A logs a shared expense where Partner B paid, account_id is null.
-- When Partner B approves it, they can select which of their own accounts to deduct.

drop function if exists public.review_shared_transaction(uuid, public.transaction_status, text);

create or replace function public.review_shared_transaction(
  p_transaction_id uuid,
  p_decision public.transaction_status,
  p_comment text default '',
  p_account_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid;
  v_tx public.transactions%rowtype;
  v_effective_account_id uuid;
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

  if v_tx.created_by = v_user_id and p_decision in ('approved', 'rejected') then
    raise exception 'Creator cannot approve or reject their own shared transaction';
  end if;

  if p_decision not in ('approved', 'rejected', 'cancelled') then
    raise exception 'Invalid review decision';
  end if;

  v_effective_account_id := v_tx.account_id;

  if p_decision = 'approved' and p_account_id is not null then
    if v_tx.actual_payer_id <> v_user_id then
      raise exception 'Only the actual payer can link their account on approval';
    end if;

    if not exists (
      select 1
      from public.accounts
      where id = p_account_id
        and owner_id = v_user_id
        and workspace_id = v_tx.workspace_id
        and status = 'active'
    ) then
      raise exception 'Selected account is invalid or inactive';
    end if;

    v_effective_account_id := coalesce(v_tx.account_id, p_account_id);

    update public.transactions
    set status = p_decision,
        account_id = v_effective_account_id
    where id = p_transaction_id;
  else
    update public.transactions
    set status = p_decision
    where id = p_transaction_id;
  end if;

  insert into public.transaction_approvals (transaction_id, actor_id, decision, comment)
  values (p_transaction_id, v_user_id, p_decision, coalesce(p_comment, ''));

  if v_effective_account_id is not null then
    perform public.recalculate_account_balance(v_effective_account_id);
  end if;

  if v_tx.destination_account_id is not null then
    perform public.recalculate_account_balance(v_tx.destination_account_id);
  end if;
end;
$$;

NOTIFY pgrst, 'reload schema';
