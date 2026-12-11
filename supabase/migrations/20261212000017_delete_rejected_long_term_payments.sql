-- DuoLedger: Only keep approved Long-Term Payments; delete rejected entries (and any linked transaction)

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
  v_linked_acc_id uuid;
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

  -- If rejected, remove the loan record and any linked transaction completely
  if p_decision = 'rejected' then
    if v_loan.linked_transaction_id is not null then
      select account_id into v_linked_acc_id
      from public.transactions
      where id = v_loan.linked_transaction_id;

      delete from public.transactions
      where id = v_loan.linked_transaction_id;

      if v_linked_acc_id is not null then
        perform public.recalculate_account_balance(v_linked_acc_id);
      end if;
    end if;

    delete from public.loans where id = p_loan_id;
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

-- Remove any previously rejected long-term payments
delete from public.loans where approval_status = 'rejected';

NOTIFY pgrst, 'reload schema';
