-- DuoLedger: Atomic delete for External Long-Term Payments (within 48h lock window)
-- Removes the external payment, any linked transactions, and recalculates affected account balances.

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

  -- Collect all affected account IDs from initial & repayment linked transactions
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

  -- Delete linked repayment transactions
  delete from public.transactions
  where id in (
    select linked_transaction_id
    from public.external_long_term_repayments
    where external_payment_id = p_external_payment_id
      and linked_transaction_id is not null
  );

  -- Delete initial linked transaction
  if v_ext.linked_transaction_id is not null then
    delete from public.transactions where id = v_ext.linked_transaction_id;
  end if;

  -- Delete parent external payment (cascades to external_long_term_repayments)
  delete from public.external_long_term_payments where id = p_external_payment_id;

  -- Recalculate every affected account balance
  if v_affected_accounts is not null then
    foreach v_acc_id in array v_affected_accounts
    loop
      perform public.recalculate_account_balance(v_acc_id);
    end loop;
  end if;
end;
$$;

NOTIFY pgrst, 'reload schema';
