-- DuoLedger: External Long-Term Payments (for people outside the 2-user workspace)

create table if not exists public.external_long_term_payments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  owner_id uuid not null references public.profiles(id) on delete restrict,
  external_person_name text not null check (char_length(trim(external_person_name)) between 1 and 120),
  direction text not null check (direction in ('you_gave', 'you_received')),
  kind text not null default 'personal' check (kind in ('personal', 'temp_holding', 'purchase_advance', 'other_transfer')),
  principal_paise bigint not null check (principal_paise > 0),
  outstanding_paise bigint not null check (outstanding_paise >= 0),
  payment_date date not null default current_date,
  due_date date,
  interest_type text not null default 'none' check (interest_type in ('none', 'monthly', 'yearly')),
  interest_rate_bps integer not null default 0 check (interest_rate_bps >= 0),
  description text not null check (char_length(trim(description)) between 1 and 240),
  status text not null default 'active' check (status in ('active', 'partially_repaid', 'repaid', 'waived')),
  visibility public.visibility_mode not null default 'private',
  linked_transaction_id uuid references public.transactions(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_ext_ltp_workspace on public.external_long_term_payments(workspace_id);
create index if not exists idx_ext_ltp_owner on public.external_long_term_payments(owner_id);

create trigger trg_ext_ltp_updated_at
  before update on public.external_long_term_payments
  for each row execute function public.set_updated_at();

create table if not exists public.external_long_term_repayments (
  id uuid primary key default gen_random_uuid(),
  external_payment_id uuid not null references public.external_long_term_payments(id) on delete cascade,
  created_by uuid not null references public.profiles(id) on delete restrict,
  repayment_kind public.repayment_kind not null default 'flexible',
  amount_paise bigint not null check (amount_paise > 0),
  repaid_at timestamptz not null default now(),
  account_id uuid references public.accounts(id) on delete set null,
  payment_channel public.payment_channel not null default 'upi',
  linked_transaction_id uuid references public.transactions(id) on delete set null,
  note text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_ext_ltp_rep_parent on public.external_long_term_repayments(external_payment_id);

alter table public.external_long_term_payments enable row level security;
alter table public.external_long_term_repayments enable row level security;

create policy "external_ltp_select"
  on public.external_long_term_payments for select
  using (
    owner_id = auth.uid()
    or (public.is_workspace_member(workspace_id) and visibility <> 'private')
  );

create policy "external_ltp_insert"
  on public.external_long_term_payments for insert
  with check (owner_id = auth.uid() and public.is_workspace_member(workspace_id));

create policy "external_ltp_update"
  on public.external_long_term_payments for update
  using (owner_id = auth.uid());

create policy "external_ltp_delete"
  on public.external_long_term_payments for delete
  using (owner_id = auth.uid());

create policy "external_ltp_rep_select"
  on public.external_long_term_repayments for select
  using (
    exists (
      select 1 from public.external_long_term_payments p
      where p.id = external_payment_id
        and (p.owner_id = auth.uid() or (public.is_workspace_member(p.workspace_id) and p.visibility <> 'private'))
    )
  );

create policy "external_ltp_rep_insert"
  on public.external_long_term_repayments for insert
  with check (
    created_by = auth.uid()
    and exists (
      select 1 from public.external_long_term_payments p
      where p.id = external_payment_id and p.owner_id = auth.uid()
    )
  );

-- Atomic repayment / waiver for external long-term payments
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
  v_new_outstanding bigint;
  v_new_status text;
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

  if p_amount_paise <= 0 or p_amount_paise > v_ext.outstanding_paise then
    raise exception 'Payment amount must be between 1 paise and outstanding balance';
  end if;

  v_new_outstanding := v_ext.outstanding_paise - p_amount_paise;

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

    -- If you gave money originally, getting paid back is an inflow ('reimbursement').
    -- If you received money originally, paying it back is an outflow ('loan_repayment').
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
      v_ext.workspace_id,
      v_user_id,
      v_user_id,
      p_account_id,
      p_payment_channel,
      v_tx_type,
      p_amount_paise,
      now(),
      'External Long-Term Payment',
      v_ext.external_person_name,
      'Instalment (' || v_ext.external_person_name || '): ' || v_ext.description,
      coalesce(p_note, ''),
      v_ext.visibility,
      'approved'
    )
    returning id into v_tx_id;

    perform public.recalculate_account_balance(p_account_id);
  end if;

  insert into public.external_long_term_repayments (
    external_payment_id, created_by, repayment_kind, amount_paise, account_id, payment_channel, linked_transaction_id, note
  )
  values (
    p_external_payment_id, v_user_id, p_repayment_kind, p_amount_paise, p_account_id, p_payment_channel, v_tx_id, coalesce(p_note, '')
  )
  returning id into v_repayment_id;

  update public.external_long_term_payments
  set outstanding_paise = v_new_outstanding,
      status = v_new_status
  where id = p_external_payment_id;

  return v_repayment_id;
end;
$$;

NOTIFY pgrst, 'reload schema';
