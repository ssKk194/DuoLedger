-- DuoLedger Phase 2: Core Financial Ledger
-- Accounts, Cash, Debit Cards, Transactions, Internal Transfers,
-- Shared Splits, Approvals, Loans, Repayments, and Settlements.
-- All monetary amounts are stored as integer paise (bigint).

-- ---------------------------------------------------------------------------
-- 1. Enums
-- ---------------------------------------------------------------------------
do $$ begin
  create type public.account_kind as enum ('bank', 'cash');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.account_type as enum ('savings', 'current', 'salary', 'cash', 'other');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.account_status as enum ('active', 'inactive', 'closed');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.payment_channel as enum (
    'upi', 'phonepe', 'bhim', 'samsung_pay', 'whatsapp_pay',
    'debit_card', 'netbanking', 'cash', 'other'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.transaction_type as enum (
    'income', 'expense', 'internal_transfer', 'shared_expense',
    'loan', 'loan_repayment', 'reimbursement', 'settlement',
    'refund', 'advance', 'temp_holding', 'purchase_advance', 'adjustment'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.transaction_status as enum (
    'draft', 'pending_review', 'approved', 'rejected', 'cancelled'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.split_mode as enum (
    'equal', 'exact', 'percentage', 'full_other', 'full_self'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.loan_kind as enum (
    'loan', 'temp_holding', 'purchase_advance', 'other_transfer'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.loan_status as enum (
    'active', 'partially_repaid', 'repaid', 'waived'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.repayment_kind as enum (
    'quick', 'full', 'instalment', 'flexible', 'long_term', 'waiver'
  );
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------------
-- 2. Financial Accounts (Bank Accounts + Virtual Cash Accounts)
-- ---------------------------------------------------------------------------
create table if not exists public.accounts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  account_kind public.account_kind not null default 'bank',
  account_name text not null check (char_length(trim(account_name)) between 1 and 80),
  bank_name text not null default '',
  nickname text not null default '',
  account_type public.account_type not null default 'savings',
  masked_number text not null default '' check (char_length(masked_number) <= 12),
  currency text not null default 'INR',
  opening_balance_paise bigint not null default 0,
  current_balance_paise bigint not null default 0,
  verified_balance_paise bigint,
  verified_at timestamptz,
  status public.account_status not null default 'active',
  visibility public.visibility_mode not null default 'private',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_accounts_owner on public.accounts(owner_id);
create index if not exists idx_accounts_workspace on public.accounts(workspace_id);

create trigger trg_accounts_updated_at
  before update on public.accounts
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 3. Debit Cards (Linked to Bank Accounts — NO PINs, CVVs, or credentials)
-- ---------------------------------------------------------------------------
create table if not exists public.debit_cards (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  card_name text not null check (char_length(trim(card_name)) between 1 and 60),
  last_four text not null check (last_four ~ '^[0-9]{4}$'),
  network text not null default 'Visa',
  status public.account_status not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_debit_cards_owner on public.debit_cards(owner_id);
create index if not exists idx_debit_cards_account on public.debit_cards(account_id);

create trigger trg_debit_cards_updated_at
  before update on public.debit_cards
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 4. Transactions
-- ---------------------------------------------------------------------------
create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  created_by uuid not null references public.profiles(id) on delete restrict,
  actual_payer_id uuid not null references public.profiles(id) on delete restrict,
  account_id uuid references public.accounts(id) on delete restrict,
  destination_account_id uuid references public.accounts(id) on delete restrict,
  payment_channel public.payment_channel not null default 'upi',
  transaction_type public.transaction_type not null,
  amount_paise bigint not null check (amount_paise > 0),
  currency text not null default 'INR',
  occurred_at timestamptz not null default now(),
  category text not null default 'General',
  merchant_or_source text not null default '',
  description text not null check (char_length(trim(description)) between 1 and 240),
  note text not null default '',
  reference_number text not null default '',
  visibility public.visibility_mode not null default 'private',
  status public.transaction_status not null default 'approved',
  related_transaction_id uuid references public.transactions(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (destination_account_id is null or destination_account_id <> account_id)
);

create index if not exists idx_transactions_workspace_date on public.transactions(workspace_id, occurred_at desc);
create index if not exists idx_transactions_created_by on public.transactions(created_by, occurred_at desc);
create index if not exists idx_transactions_account on public.transactions(account_id);
create index if not exists idx_transactions_dest_account on public.transactions(destination_account_id);

create trigger trg_transactions_updated_at
  before update on public.transactions
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 5. Shared Expense Splits, Split Audit History, Approvals, & Settlements
-- ---------------------------------------------------------------------------
create table if not exists public.transaction_splits (
  id uuid primary key default gen_random_uuid(),
  transaction_id uuid not null references public.transactions(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  share_amount_paise bigint not null check (share_amount_paise >= 0),
  share_percentage numeric(5,2),
  split_mode public.split_mode not null default 'equal',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (transaction_id, user_id)
);

create index if not exists idx_transaction_splits_tx on public.transaction_splits(transaction_id);
create index if not exists idx_transaction_splits_user on public.transaction_splits(user_id);

create trigger trg_transaction_splits_updated_at
  before update on public.transaction_splits
  for each row execute function public.set_updated_at();

create table if not exists public.split_audit_history (
  id uuid primary key default gen_random_uuid(),
  transaction_id uuid not null references public.transactions(id) on delete cascade,
  changed_by uuid not null references public.profiles(id) on delete cascade,
  previous_splits jsonb not null default '[]'::jsonb,
  new_splits jsonb not null default '[]'::jsonb,
  reason text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.transaction_approvals (
  id uuid primary key default gen_random_uuid(),
  transaction_id uuid not null references public.transactions(id) on delete cascade,
  actor_id uuid not null references public.profiles(id) on delete cascade,
  decision public.transaction_status not null,
  comment text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.settlement_allocations (
  id uuid primary key default gen_random_uuid(),
  settlement_transaction_id uuid not null references public.transactions(id) on delete cascade,
  target_transaction_id uuid not null references public.transactions(id) on delete cascade,
  allocated_paise bigint not null check (allocated_paise > 0),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 6. Loans & Repayments
-- ---------------------------------------------------------------------------
create table if not exists public.loans (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  created_by uuid not null references public.profiles(id) on delete restrict,
  lender_id uuid not null references public.profiles(id) on delete restrict,
  borrower_id uuid not null references public.profiles(id) on delete restrict,
  loan_kind public.loan_kind not null default 'loan',
  principal_paise bigint not null check (principal_paise > 0),
  outstanding_paise bigint not null check (outstanding_paise >= 0),
  loan_date date not null default current_date,
  due_date date,
  repayment_schedule text not null default '',
  description text not null check (char_length(trim(description)) between 1 and 240),
  status public.loan_status not null default 'active',
  visibility public.visibility_mode not null default 'shared_summary',
  linked_transaction_id uuid references public.transactions(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (lender_id <> borrower_id)
);

create index if not exists idx_loans_workspace on public.loans(workspace_id);
create index if not exists idx_loans_lender on public.loans(lender_id);
create index if not exists idx_loans_borrower on public.loans(borrower_id);

create trigger trg_loans_updated_at
  before update on public.loans
  for each row execute function public.set_updated_at();

create table if not exists public.loan_repayments (
  id uuid primary key default gen_random_uuid(),
  loan_id uuid not null references public.loans(id) on delete cascade,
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

create index if not exists idx_loan_repayments_loan on public.loan_repayments(loan_id, repaid_at desc);

-- ---------------------------------------------------------------------------
-- 7. Deterministic Balance Recalculation & Transactional RPCs
-- ---------------------------------------------------------------------------
create or replace function public.recalculate_account_balance(p_account_id uuid)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_opening bigint;
  v_inflow bigint;
  v_outflow bigint;
  v_new_balance bigint;
begin
  select opening_balance_paise into v_opening
  from public.accounts
  where id = p_account_id
  for update;

  if not found then
    raise exception 'Account not found';
  end if;

  -- Inflows: income, refund, reimbursement, loan_repayment (into lender), adjustment (+),
  -- or destination_account_id of internal_transfer
  select coalesce(sum(
    case
      when destination_account_id = p_account_id and transaction_type = 'internal_transfer' then amount_paise
      when account_id = p_account_id and transaction_type in ('income', 'refund', 'reimbursement', 'settlement', 'loan_repayment', 'adjustment') then amount_paise
      else 0
    end
  ), 0) into v_inflow
  from public.transactions
  where (account_id = p_account_id or destination_account_id = p_account_id)
    and status in ('approved', 'pending_review');

  -- Outflows: expense, shared_expense, internal_transfer (source), loan, advance, temp_holding, purchase_advance
  select coalesce(sum(
    case
      when account_id = p_account_id and transaction_type in ('expense', 'shared_expense', 'internal_transfer', 'loan', 'advance', 'temp_holding', 'purchase_advance') then amount_paise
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

create or replace function public.create_transaction_atomic(
  p_workspace_id uuid,
  p_actual_payer_id uuid,
  p_account_id uuid,
  p_destination_account_id uuid,
  p_payment_channel public.payment_channel,
  p_transaction_type public.transaction_type,
  p_amount_paise bigint,
  p_occurred_at timestamptz,
  p_category text,
  p_merchant_or_source text,
  p_description text,
  p_note text,
  p_reference_number text,
  p_visibility public.visibility_mode,
  p_splits jsonb default '[]'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid;
  v_tx_id uuid;
  v_status public.transaction_status;
  v_split jsonb;
  v_split_sum bigint := 0;
  v_partner_affected boolean := false;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  if not public.is_workspace_member(p_workspace_id) then
    raise exception 'Not a member of this workspace';
  end if;

  if p_amount_paise <= 0 then
    raise exception 'Amount must be greater than zero';
  end if;

  if p_transaction_type = 'internal_transfer' and (p_account_id is null or p_destination_account_id is null) then
    raise exception 'Internal transfers require both source and destination accounts';
  end if;

  -- Check if shared expense affects partner -> pending_review until partner approves
  if p_transaction_type = 'shared_expense' then
    for v_split in select * from jsonb_array_elements(p_splits)
    loop
      v_split_sum := v_split_sum + (v_split ->> 'share_amount_paise')::bigint;
      if (v_split ->> 'user_id')::uuid <> v_user_id and (v_split ->> 'share_amount_paise')::bigint > 0 then
        v_partner_affected := true;
      end if;
    end loop;

    if v_split_sum <> p_amount_paise then
      raise exception 'Split amounts (%) must equal transaction amount (%)', v_split_sum, p_amount_paise;
    end if;
  end if;

  if v_partner_affected then
    v_status := 'pending_review';
  else
    v_status := 'approved';
  end if;

  insert into public.transactions (
    workspace_id, created_by, actual_payer_id, account_id, destination_account_id,
    payment_channel, transaction_type, amount_paise, occurred_at,
    category, merchant_or_source, description, note, reference_number,
    visibility, status
  )
  values (
    p_workspace_id, v_user_id, p_actual_payer_id, p_account_id, p_destination_account_id,
    p_payment_channel, p_transaction_type, p_amount_paise, coalesce(p_occurred_at, now()),
    coalesce(nullif(trim(p_category), ''), 'General'),
    coalesce(p_merchant_or_source, ''),
    trim(p_description),
    coalesce(p_note, ''),
    coalesce(p_reference_number, ''),
    case when p_transaction_type = 'shared_expense' and p_visibility = 'private' then 'shared_summary' else p_visibility end,
    v_status
  )
  returning id into v_tx_id;

  if p_transaction_type = 'shared_expense' then
    for v_split in select * from jsonb_array_elements(p_splits)
    loop
      insert into public.transaction_splits (
        transaction_id, user_id, share_amount_paise, share_percentage, split_mode
      )
      values (
        v_tx_id,
        (v_split ->> 'user_id')::uuid,
        (v_split ->> 'share_amount_paise')::bigint,
        (v_split ->> 'share_percentage')::numeric,
        coalesce((v_split ->> 'split_mode')::public.split_mode, 'equal')
      );
    end loop;
  end if;

  if p_account_id is not null then
    perform public.recalculate_account_balance(p_account_id);
  end if;
  if p_destination_account_id is not null then
    perform public.recalculate_account_balance(p_destination_account_id);
  end if;

  insert into public.audit_logs (workspace_id, actor_id, action, entity_type, entity_id, visibility, metadata)
  values (
    p_workspace_id,
    v_user_id,
    'transaction.created',
    'transaction',
    v_tx_id,
    case when p_transaction_type = 'shared_expense' then 'shared_summary'::public.visibility_mode else p_visibility end,
    jsonb_build_object('type', p_transaction_type, 'amount_paise', p_amount_paise, 'status', v_status)
  );

  return v_tx_id;
end;
$$;

create or replace function public.review_shared_transaction(
  p_transaction_id uuid,
  p_decision public.transaction_status,
  p_comment text default ''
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

  update public.transactions
  set status = p_decision
  where id = p_transaction_id;

  insert into public.transaction_approvals (transaction_id, actor_id, decision, comment)
  values (p_transaction_id, v_user_id, p_decision, coalesce(p_comment, ''));

  if v_tx.account_id is not null then
    perform public.recalculate_account_balance(v_tx.account_id);
  end if;
end;
$$;

create or replace function public.record_loan_repayment_atomic(
  p_loan_id uuid,
  p_repayment_kind public.repayment_kind,
  p_amount_paise bigint,
  p_account_id uuid,
  p_payment_channel public.payment_channel,
  p_note text default ''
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
    raise exception 'Loan not found';
  end if;

  if v_user_id not in (v_loan.lender_id, v_loan.borrower_id, v_loan.created_by) then
    raise exception 'Unauthorized to record repayment for this loan';
  end if;

  if p_amount_paise <= 0 or p_amount_paise > v_loan.outstanding_paise then
    raise exception 'Repayment amount must be between 1 paise and outstanding balance';
  end if;

  v_new_outstanding := v_loan.outstanding_paise - p_amount_paise;

  if p_repayment_kind = 'waiver' and v_new_outstanding = 0 then
    v_new_status := 'waived';
  elsif v_new_outstanding = 0 then
    v_new_status := 'repaid';
  else
    v_new_status := 'partially_repaid';
  end if;

  if p_repayment_kind <> 'waiver' and p_account_id is not null then
    insert into public.transactions (
      workspace_id, created_by, actual_payer_id, account_id,
      payment_channel, transaction_type, amount_paise, occurred_at,
      category, description, note, visibility, status
    )
    values (
      v_loan.workspace_id, v_user_id, v_loan.borrower_id, p_account_id,
      p_payment_channel, 'loan_repayment', p_amount_paise, now(),
      'Loan Repayment',
      'Repayment: ' || v_loan.description,
      coalesce(p_note, ''),
      v_loan.visibility,
      'approved'
    )
    returning id into v_tx_id;

    perform public.recalculate_account_balance(p_account_id);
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
    jsonb_build_object('amount_paise', p_amount_paise, 'new_outstanding_paise', v_new_outstanding, 'status', v_new_status)
  );

  return v_repayment_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- 8. Row Level Security (RLS) Policies
-- ---------------------------------------------------------------------------
alter table public.accounts enable row level security;
alter table public.debit_cards enable row level security;
alter table public.transactions enable row level security;
alter table public.transaction_splits enable row level security;
alter table public.split_audit_history enable row level security;
alter table public.transaction_approvals enable row level security;
alter table public.settlement_allocations enable row level security;
alter table public.loans enable row level security;
alter table public.loan_repayments enable row level security;

-- Accounts: strictly private to owner unless explicitly set to fully_shared
create policy "accounts_select_authorized"
  on public.accounts for select
  using (
    owner_id = auth.uid()
    or (visibility = 'fully_shared' and public.is_workspace_member(workspace_id))
  );

create policy "accounts_insert_own"
  on public.accounts for insert
  with check (owner_id = auth.uid() and public.is_workspace_member(workspace_id));

create policy "accounts_update_own"
  on public.accounts for update
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

create policy "accounts_delete_own"
  on public.accounts for delete
  using (owner_id = auth.uid());

-- Debit Cards: strictly private to owner
create policy "debit_cards_all_own"
  on public.debit_cards for all
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid() and public.is_workspace_member(workspace_id));

-- Helper to check if user is a participant in a transaction's splits
create or replace function public.is_transaction_participant(tx_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.transaction_splits
    where transaction_id = tx_id and user_id = auth.uid()
  );
$$;

-- Transactions: private records strictly isolated; shared records visible to workspace members
create policy "transactions_select_authorized"
  on public.transactions for select
  using (
    created_by = auth.uid()
    or actual_payer_id = auth.uid()
    or public.is_transaction_participant(id)
    or (visibility <> 'private' and public.is_workspace_member(workspace_id))
  );

create policy "transactions_insert_own"
  on public.transactions for insert
  with check (created_by = auth.uid() and public.is_workspace_member(workspace_id));

create policy "transactions_update_own"
  on public.transactions for update
  using (created_by = auth.uid())
  with check (created_by = auth.uid());

-- Transaction Splits, Audit History, Approvals, Settlements: inherit parent transaction visibility
create policy "splits_select_authorized"
  on public.transaction_splits for select
  using (
    exists (
      select 1 from public.transactions t
      where t.id = transaction_id
        and (
          t.created_by = auth.uid()
          or t.actual_payer_id = auth.uid()
          or (t.visibility <> 'private' and public.is_workspace_member(t.workspace_id))
        )
    )
  );

create policy "split_audit_select_authorized"
  on public.split_audit_history for select
  using (
    exists (
      select 1 from public.transactions t
      where t.id = transaction_id
        and (
          t.created_by = auth.uid()
          or (t.visibility <> 'private' and public.is_workspace_member(t.workspace_id))
        )
    )
  );

create policy "approvals_select_authorized"
  on public.transaction_approvals for select
  using (
    exists (
      select 1 from public.transactions t
      where t.id = transaction_id
        and (
          t.created_by = auth.uid()
          or (t.visibility <> 'private' and public.is_workspace_member(t.workspace_id))
        )
    )
  );

create policy "settlement_allocations_select_authorized"
  on public.settlement_allocations for select
  using (
    exists (
      select 1 from public.transactions t
      where t.id = settlement_transaction_id
        and (
          t.created_by = auth.uid()
          or (t.visibility <> 'private' and public.is_workspace_member(t.workspace_id))
        )
    )
  );

-- Loans & Repayments: visible to lender, borrower, creator, or shared workspace members
create policy "loans_select_authorized"
  on public.loans for select
  using (
    created_by = auth.uid()
    or lender_id = auth.uid()
    or borrower_id = auth.uid()
    or (visibility <> 'private' and public.is_workspace_member(workspace_id))
  );

create policy "loans_insert_member"
  on public.loans for insert
  with check (created_by = auth.uid() and public.is_workspace_member(workspace_id));

create policy "loans_update_involved"
  on public.loans for update
  using (created_by = auth.uid() or lender_id = auth.uid());

create policy "loan_repayments_select_authorized"
  on public.loan_repayments for select
  using (
    exists (
      select 1 from public.loans l
      where l.id = loan_id
        and (
          l.created_by = auth.uid()
          or l.lender_id = auth.uid()
          or l.borrower_id = auth.uid()
          or (l.visibility <> 'private' and public.is_workspace_member(l.workspace_id))
        )
    )
  );
