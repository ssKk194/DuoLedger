-- DuoLedger: Two-sided Settlement Account Sync (Debit Payer Account + Credit Receiver Account)

-- Privacy-preserving RPC: returns partner's active account labels ONLY (no balances or account numbers)
-- so the payer can select which of the partner's accounts to credit during a settlement.
create or replace function public.get_partner_settlement_accounts(p_workspace_id uuid)
returns table (
  id uuid,
  label text,
  account_kind public.account_kind
)
language sql
stable
security definer
set search_path = public
as $$
  select
    a.id,
    coalesce(nullif(a.nickname, ''), a.account_name) as label,
    a.account_kind
  from public.accounts a
  where a.workspace_id = p_workspace_id
    and a.owner_id <> auth.uid()
    and a.status = 'active'
    and public.is_workspace_member(p_workspace_id)
  order by a.account_kind asc, a.created_at asc;
$$;

-- Update recalculate_account_balance:
--  - For settlement: account_id = payer's account (OUTFLOW), destination_account_id = receiver's account (INFLOW)
--  - Backward-compatible: if destination_account_id is null and actual_payer_id <> owner_id, still counts as INFLOW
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

  select coalesce(sum(
    case
      when destination_account_id = p_account_id and transaction_type in ('internal_transfer', 'settlement') then amount_paise
      when account_id = p_account_id and transaction_type in ('income', 'refund', 'reimbursement', 'adjustment') then amount_paise
      when account_id = p_account_id and transaction_type in ('settlement', 'loan_repayment') and actual_payer_id <> v_owner_id then amount_paise
      else 0
    end
  ), 0) into v_inflow
  from public.transactions
  where (account_id = p_account_id or destination_account_id = p_account_id)
    and status in ('approved', 'pending_review');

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

-- Recalculate all existing accounts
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
