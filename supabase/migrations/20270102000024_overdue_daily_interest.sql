-- DuoLedger: Support 0.1% daily overdue interest when long-term payments pass due_date
-- Capitalizes accrued overdue interest on partial repayments and tracks overdue_interest_settled_until
-- so previously accrued interest is preserved and future days accrue 0.1%/day on the new remaining balance.

alter table public.loans
  add column if not exists overdue_interest_settled_until date;

alter table public.external_long_term_payments
  add column if not exists overdue_interest_settled_until date;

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
  v_today_ist date;
  v_interest_start_date date;
  v_overdue_days integer := 0;
  v_overdue_interest_paise bigint := 0;
  v_effective_due_paise bigint;
  v_new_outstanding bigint;
  v_new_status public.loan_status;
  v_new_settled_until date;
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

  v_today_ist := (now() at time zone 'Asia/Kolkata')::date;
  v_new_settled_until := v_loan.overdue_interest_settled_until;

  if v_loan.due_date is not null then
    v_interest_start_date := greatest(
      v_loan.due_date,
      coalesce(v_loan.overdue_interest_settled_until, v_loan.due_date)
    );
    if v_today_ist > v_interest_start_date then
      v_overdue_days := v_today_ist - v_interest_start_date;
      v_overdue_interest_paise := round(v_loan.outstanding_paise * 0.001 * v_overdue_days)::bigint;
      v_new_settled_until := v_today_ist;
    end if;
  end if;

  v_effective_due_paise := v_loan.outstanding_paise + v_overdue_interest_paise;

  if p_amount_paise <= 0 or p_amount_paise > v_effective_due_paise then
    raise exception 'Payment amount must be between 1 paise and total due balance';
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

  v_new_outstanding := greatest(0, v_effective_due_paise - p_amount_paise);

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
      status = v_new_status,
      overdue_interest_settled_until = v_new_settled_until
  where id = p_loan_id;

  return v_repayment_id;
end;
$$;

create or replace function public.record_external_long_term_repayment_atomic(
  p_external_payment_id uuid,
  p_repayment_kind public.repayment_kind,
  p_amount_paise bigint,
  p_account_id uuid default null,
  p_payment_channel public.payment_channel default 'upi',
  p_note text default ''
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid;
  v_ext public.external_long_term_payments%rowtype;
  v_today_ist date;
  v_interest_start_date date;
  v_overdue_days integer := 0;
  v_overdue_interest_paise bigint := 0;
  v_effective_due_paise bigint;
  v_new_outstanding bigint;
  v_new_status text;
  v_new_settled_until date;
  v_repayment_id uuid;
  v_tx_id uuid;
  v_tx_type public.transaction_type;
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
    raise exception 'Only the owner can record a payment for this entry';
  end if;

  v_today_ist := (now() at time zone 'Asia/Kolkata')::date;
  v_new_settled_until := v_ext.overdue_interest_settled_until;

  if v_ext.due_date is not null then
    v_interest_start_date := greatest(
      v_ext.due_date,
      coalesce(v_ext.overdue_interest_settled_until, v_ext.due_date)
    );
    if v_today_ist > v_interest_start_date then
      v_overdue_days := v_today_ist - v_interest_start_date;
      v_overdue_interest_paise := round(v_ext.outstanding_paise * 0.001 * v_overdue_days)::bigint;
      v_new_settled_until := v_today_ist;
    end if;
  end if;

  v_effective_due_paise := v_ext.outstanding_paise + v_overdue_interest_paise;

  if p_amount_paise <= 0 or p_amount_paise > v_effective_due_paise then
    raise exception 'Payment amount must be between 1 paise and total due balance';
  end if;

  v_new_outstanding := greatest(0, v_effective_due_paise - p_amount_paise);

  if p_repayment_kind = 'waiver' and v_new_outstanding = 0 then
    v_new_status := 'waived';
  elsif v_new_outstanding = 0 then
    v_new_status := 'repaid';
  else
    v_new_status := 'partially_repaid';
  end if;

  if p_repayment_kind <> 'waiver' and p_account_id is not null then
    if not exists (
      select 1 from public.accounts
      where id = p_account_id
        and owner_id = v_user_id
        and workspace_id = v_ext.workspace_id
        and status = 'active'
    ) then
      raise exception 'Selected account is invalid or inactive';
    end if;

    v_tx_type := case
      when v_ext.direction = 'you_gave' then 'reimbursement'::public.transaction_type
      else 'loan_repayment'::public.transaction_type
    end;

    insert into public.transactions (
      workspace_id, created_by, actual_payer_id, account_id,
      payment_channel, transaction_type, amount_paise, occurred_at,
      category, merchant_or_source, description, note, visibility, status
    )
    values (
      v_ext.workspace_id, v_user_id, v_user_id, p_account_id,
      p_payment_channel, v_tx_type, p_amount_paise, now(),
      'External Long-Term', v_ext.external_person_name,
      'Instalment (' || v_ext.external_person_name || '): ' || v_ext.description,
      coalesce(p_note, ''),
      'private',
      'approved'
    )
    returning id into v_tx_id;

    perform public.recalculate_account_balance(p_account_id);
  end if;

  insert into public.external_long_term_repayments (
    external_payment_id, owner_id, repayment_kind, amount_paise, account_id, payment_channel, linked_transaction_id, note
  )
  values (
    p_external_payment_id, v_user_id, p_repayment_kind, p_amount_paise, p_account_id, p_payment_channel, v_tx_id, coalesce(p_note, '')
  )
  returning id into v_repayment_id;

  update public.external_long_term_payments
  set outstanding_paise = v_new_outstanding,
      status = v_new_status,
      overdue_interest_settled_until = v_new_settled_until
  where id = p_external_payment_id;

  return v_repayment_id;
end;
$$;

NOTIFY pgrst, 'reload schema';
