-- DuoLedger: Long-Term Payments (approval workflow, interest monthly/yearly, and two-sided repayment account sync)

-- 1. Add approval_status and interest fields to public.loans
alter table public.loans
  add column if not exists approval_status text not null default 'approved'
    check (approval_status in ('pending_review', 'approved', 'rejected')),
  add column if not exists interest_type text not null default 'none'
    check (interest_type in ('none', 'monthly', 'yearly')),
  add column if not exists interest_rate_bps integer not null default 0
    check (interest_rate_bps >= 0);

-- 2. Include loan_repayment in destination_account_id INFLOW in recalculate_account_balance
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
      when destination_account_id = p_account_id and transaction_type in ('internal_transfer', 'settlement', 'loan_repayment') then amount_paise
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

-- 3. RPC to approve/reject a long-term payment (with optional payer account deduction)
create or replace function public.review_long_term_payment(
  p_loan_id uuid,
  p_decision text,
  p_account_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid;
  v_loan public.loans%rowtype;
  v_tx_id uuid;
  v_tx_type public.transaction_type;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  select * into v_loan
  from public.loans
  where id = p_loan_id
  for update;

  if not found then
    raise exception 'Long-term payment not found';
  end if;

  if not public.is_workspace_member(v_loan.workspace_id) then
    raise exception 'Unauthorized';
  end if;

  if v_loan.created_by = v_user_id then
    raise exception 'Creator cannot approve or reject their own entry';
  end if;

  if p_decision not in ('approved', 'rejected') then
    raise exception 'Invalid review decision';
  end if;

  -- If rejected, also cancel any linked transaction and recalculate its account
  if p_decision = 'rejected' then
    update public.loans
    set approval_status = 'rejected'
    where id = p_loan_id;

    if v_loan.linked_transaction_id is not null then
      update public.transactions
      set status = 'rejected'
      where id = v_loan.linked_transaction_id;

      perform public.recalculate_account_balance(acc_id)
      from (
        select account_id as acc_id from public.transactions where id = v_loan.linked_transaction_id and account_id is not null
      ) t;
    end if;

    return;
  end if;

  -- Approved: if linked transaction already exists, mark it approved
  if v_loan.linked_transaction_id is not null then
    update public.transactions
    set status = 'approved'
    where id = v_loan.linked_transaction_id;

    perform public.recalculate_account_balance(acc_id)
    from (
      select account_id as acc_id from public.transactions where id = v_loan.linked_transaction_id and account_id is not null
    ) t;
  elsif p_account_id is not null then
    -- Payer is approving and chose an account to deduct
    if v_loan.lender_id <> v_user_id then
      raise exception 'Only the payer can link their account on approval';
    end if;

    if not exists (
      select 1
      from public.accounts
      where id = p_account_id
        and owner_id = v_user_id
        and workspace_id = v_loan.workspace_id
        and status = 'active'
    ) then
      raise exception 'Selected account is invalid or inactive';
    end if;

    v_tx_type := case
      when v_loan.loan_kind = 'temp_holding' then 'temp_holding'::public.transaction_type
      when v_loan.loan_kind = 'purchase_advance' then 'purchase_advance'::public.transaction_type
      else 'loan'::public.transaction_type
    end;

    insert into public.transactions (
      workspace_id, created_by, actual_payer_id, account_id,
      payment_channel, transaction_type, amount_paise, occurred_at,
      category, description, note, visibility, status
    )
    values (
      v_loan.workspace_id, v_user_id, v_loan.lender_id, p_account_id,
      'upi', v_tx_type, v_loan.principal_paise, v_loan.loan_date::timestamptz,
      'Long-Term Payments', v_loan.description, '', v_loan.visibility, 'approved'
    )
    returning id into v_tx_id;

    perform public.recalculate_account_balance(p_account_id);

    update public.loans
    set linked_transaction_id = v_tx_id
    where id = p_loan_id;
  end if;

  update public.loans
  set approval_status = 'approved'
  where id = p_loan_id;
end;
$$;

-- 4. Update record_loan_repayment_atomic to support p_destination_account_id
drop function if exists public.record_loan_repayment_atomic(uuid, public.repayment_kind, bigint, uuid, public.payment_channel, text);

create or replace function public.record_loan_repayment_atomic(
  p_loan_id uuid,
  p_repayment_kind public.repayment_kind,
  p_amount_paise bigint,
  p_account_id uuid,
  p_payment_channel public.payment_channel,
  p_note text default '',
  p_destination_account_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid;
  v_loan public.loans%rowtype;
  v_new_outstanding bigint;
  v_new_status public.loan_status;
  v_repayment_id uuid;
  v_tx_id uuid;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  select * into v_loan
  from public.loans
  where id = p_loan_id
  for update;

  if not found then
    raise exception 'Long-term payment not found';
  end if;

  if v_user_id not in (v_loan.lender_id, v_loan.borrower_id, v_loan.created_by) then
    raise exception 'Unauthorized to record payment for this entry';
  end if;

  if p_amount_paise <= 0 or p_amount_paise > v_loan.outstanding_paise then
    raise exception 'Payment amount must be between 1 paise and outstanding balance';
  end if;

  if p_destination_account_id is not null and not exists (
    select 1 from public.accounts
    where id = p_destination_account_id
      and owner_id = v_loan.lender_id
      and workspace_id = v_loan.workspace_id
      and status = 'active'
  ) then
    raise exception 'Destination account is invalid or inactive';
  end if;

  v_new_outstanding := v_loan.outstanding_paise - p_amount_paise;

  if p_repayment_kind = 'waiver' and v_new_outstanding = 0 then
    v_new_status := 'waived';
  elsif v_new_outstanding = 0 then
    v_new_status := 'repaid';
  else
    v_new_status := 'partially_repaid';
  end if;

  if p_repayment_kind <> 'waiver' and (p_account_id is not null or p_destination_account_id is not null) then
    insert into public.transactions (
      workspace_id, created_by, actual_payer_id, account_id, destination_account_id,
      payment_channel, transaction_type, amount_paise, occurred_at,
      category, description, note, visibility, status
    )
    values (
      v_loan.workspace_id, v_user_id, v_loan.borrower_id, p_account_id, p_destination_account_id,
      p_payment_channel, 'loan_repayment', p_amount_paise, now(),
      'Long-Term Payment',
      'Instalment: ' || v_loan.description,
      coalesce(p_note, ''),
      v_loan.visibility,
      'approved'
    )
    returning id into v_tx_id;

    if p_account_id is not null then
      perform public.recalculate_account_balance(p_account_id);
    end if;
    if p_destination_account_id is not null then
      perform public.recalculate_account_balance(p_destination_account_id);
    end if;
  end if;

  insert into public.loan_repayments (
    loan_id, created_by, repayment_kind, amount_paise, account_id, payment_channel, linked_transaction_id, note
  )
  values (
    p_loan_id, v_user_id, p_repayment_kind, p_amount_paise, p_account_id, p_payment_channel, v_tx_id, coalesce(p_note, '')
  )
  returning id into v_repayment_id;

  update public.loans
  set outstanding_paise = v_new_outstanding,
      status = v_new_status
  where id = p_loan_id;

  insert into public.audit_logs (workspace_id, actor_id, action, entity_type, entity_id, visibility, metadata)
  values (
    v_loan.workspace_id,
    v_user_id,
    case when p_repayment_kind = 'waiver' then 'loan.waived' else 'loan.repayment_recorded' end,
    'loan',
    p_loan_id,
    v_loan.visibility,
    jsonb_build_object('repayment_id', v_repayment_id, 'amount_paise', p_amount_paise, 'kind', p_repayment_kind)
  );

  return v_repayment_id;
end;
$$;

NOTIFY pgrst, 'reload schema';
