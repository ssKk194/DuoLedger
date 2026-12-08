-- DuoLedger Consolidated Fix:
-- 1. Fix settlement & loan_repayment inflow/outflow direction in recalculate_account_balance
-- 2. Ensure all recent columns & delete RPCs exist and reload PostgREST schema cache

alter table public.profiles
  add column if not exists upi_id text not null default '',
  add column if not exists upi_ids jsonb not null default '[]'::jsonb;

alter table public.transactions
  add column if not exists attachment_path text,
  add column if not exists delete_requested_by uuid references public.profiles(id) on delete set null,
  add column if not exists delete_requested_at timestamptz,
  add column if not exists delete_reason text not null default '';

create or replace function public.recalculate_account_balance(p_account_id uuid)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_opening bigint;
  v_owner_id uuid;
  v_inflow bigint;
  v_outflow bigint;
  v_new_balance bigint;
begin
  select opening_balance_paise, owner_id into v_opening, v_owner_id
  from public.accounts
  where id = p_account_id
  for update;

  if not found then
    raise exception 'Account not found';
  end if;

  -- Inflows:
  --  - destination_account_id of internal_transfer
  --  - income, refund, reimbursement, adjustment
  --  - settlement / loan_repayment ONLY when someone else paid the account owner (actual_payer_id <> owner_id)
  select coalesce(sum(
    case
      when destination_account_id = p_account_id and transaction_type = 'internal_transfer' then amount_paise
      when account_id = p_account_id and transaction_type in ('income', 'refund', 'reimbursement', 'adjustment') then amount_paise
      when account_id = p_account_id and transaction_type in ('settlement', 'loan_repayment') and actual_payer_id <> v_owner_id then amount_paise
      else 0
    end
  ), 0) into v_inflow
  from public.transactions
  where (account_id = p_account_id or destination_account_id = p_account_id)
    and status in ('approved', 'pending_review');

  -- Outflows:
  --  - expense, shared_expense, internal_transfer (source), loan, advance, temp_holding, purchase_advance
  --  - settlement / loan_repayment when the account owner paid (actual_payer_id = owner_id)
  select coalesce(sum(
    case
      when account_id = p_account_id and transaction_type in ('expense', 'shared_expense', 'internal_transfer', 'loan', 'advance', 'temp_holding', 'purchase_advance') then amount_paise
      when account_id = p_account_id and transaction_type in ('settlement', 'loan_repayment') and actual_payer_id = v_owner_id then amount_paise
      else 0
    end
  ), 0) into v_outflow
  from public.transactions
  where account_id = p_account_id
    and status in ('approved', 'pending_review');

  v_new_balance := v_opening + v_inflow - v_outflow;

  update public.accounts
  set current_balance_paise = v_new_balance
  where id = p_account_id;

  return v_new_balance;
end;
$$;

-- Ensure 48-hour personal transaction delete RPC exists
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

-- Recalculate all existing account balances using the corrected inflow/outflow rules
do $$
declare
  v_acc_id uuid;
begin
  for v_acc_id in select id from public.accounts
  loop
    perform public.recalculate_account_balance(v_acc_id);
  end loop;
end $$;

NOTIFY pgrst, 'reload schema';
