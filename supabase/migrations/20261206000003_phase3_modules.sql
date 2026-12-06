-- DuoLedger Phase 3: Budgets, Parental Funding, Subscriptions, Orders, Train Tickets & Private Attachments

-- ---------------------------------------------------------------------------
-- 1. Enums
-- ---------------------------------------------------------------------------
do $$ begin
  create type public.budget_period as enum ('weekly', 'monthly', 'purpose');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.recurrence_interval as enum ('weekly', 'monthly', 'yearly', 'custom');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.subscription_status as enum ('active', 'paused', 'cancelled');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.order_category as enum ('food_delivery', 'shopping', 'online_purchase', 'other');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.ticket_booking_status as enum ('confirmed', 'rac', 'waitlisted', 'cancelled', 'refunded');
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------------
-- 2. Budgets
-- ---------------------------------------------------------------------------
create table if not exists public.budgets (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 80),
  category text not null default 'General',
  period public.budget_period not null default 'monthly',
  limit_paise bigint not null check (limit_paise > 0),
  rollover_enabled boolean not null default false,
  rollover_paise bigint not null default 0,
  alert_threshold_pct integer not null default 80 check (alert_threshold_pct between 1 and 100),
  purpose_note text not null default '',
  is_shared boolean not null default false,
  visibility public.visibility_mode not null default 'private',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_budgets_owner on public.budgets(owner_id);
create index if not exists idx_budgets_workspace on public.budgets(workspace_id);

create trigger trg_budgets_updated_at
  before update on public.budgets
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 3. Parental Funding & Allowances
-- ---------------------------------------------------------------------------
create table if not exists public.parental_allowances (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  month_key text not null check (month_key ~ '^[0-9]{4}-[0-9]{2}$'),
  source text not null default 'Parents',
  expected_paise bigint not null check (expected_paise >= 0),
  purpose text not null default 'Monthly Allowance',
  visibility public.visibility_mode not null default 'private',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.parental_funding_deposits (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  allowance_id uuid references public.parental_allowances(id) on delete set null,
  deposit_date date not null default current_date,
  source text not null default 'Parents',
  amount_paise bigint not null check (amount_paise > 0),
  purpose text not null default '',
  is_regular boolean not null default true,
  account_id uuid references public.accounts(id) on delete set null,
  linked_transaction_id uuid references public.transactions(id) on delete set null,
  visibility public.visibility_mode not null default 'private',
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 4. Recurring Payments & Subscriptions (Private by default)
-- ---------------------------------------------------------------------------
create table if not exists public.recurring_payments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 80),
  category text not null default 'Subscriptions',
  recurrence public.recurrence_interval not null default 'monthly',
  custom_days integer check (custom_days is null or custom_days > 0),
  expected_amount_paise bigint not null check (expected_amount_paise > 0),
  is_variable_amount boolean not null default false,
  next_renewal_date date not null,
  account_id uuid references public.accounts(id) on delete set null,
  payment_channel public.payment_channel not null default 'upi',
  status public.subscription_status not null default 'active',
  is_shared boolean not null default false,
  visibility public.visibility_mode not null default 'private',
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_recurring_payments_updated_at
  before update on public.recurring_payments
  for each row execute function public.set_updated_at();

create table if not exists public.recurring_payment_logs (
  id uuid primary key default gen_random_uuid(),
  recurring_id uuid not null references public.recurring_payments(id) on delete cascade,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  status text not null check (status in ('confirmed', 'missed', 'skipped')),
  paid_amount_paise bigint not null check (paid_amount_paise >= 0),
  paid_at timestamptz not null default now(),
  linked_transaction_id uuid references public.transactions(id) on delete set null,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 5. Orders & Purchases
-- ---------------------------------------------------------------------------
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  created_by uuid not null references public.profiles(id) on delete cascade,
  order_category public.order_category not null default 'food_delivery',
  merchant text not null check (char_length(trim(merchant)) between 1 and 100),
  order_date timestamptz not null default now(),
  total_paise bigint not null check (total_paise > 0),
  items jsonb not null default '[]'::jsonb,
  orderer_id uuid references public.profiles(id) on delete set null,
  payer_id uuid references public.profiles(id) on delete set null,
  consumer_label text not null default '',
  payment_channel public.payment_channel not null default 'upi',
  account_id uuid references public.accounts(id) on delete set null,
  linked_transaction_id uuid references public.transactions(id) on delete set null,
  note text not null default '',
  visibility public.visibility_mode not null default 'private',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_orders_updated_at
  before update on public.orders
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 6. Train Tickets & Travel History
-- ---------------------------------------------------------------------------
create table if not exists public.train_tickets (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  created_by uuid not null references public.profiles(id) on delete cascade,
  journey_group text not null default '',
  pnr text not null default '',
  train_number text not null default '',
  train_name text not null default '',
  journey_date date not null,
  from_station text not null check (char_length(trim(from_station)) >= 2),
  to_station text not null check (char_length(trim(to_station)) >= 2),
  travel_class text not null default '3A',
  passenger_name text not null check (char_length(trim(passenger_name)) >= 1),
  coach text not null default '',
  berth text not null default '',
  fare_paise bigint not null check (fare_paise >= 0),
  booking_status public.ticket_booking_status not null default 'confirmed',
  booking_reference text not null default '',
  booked_by_label text not null default '',
  refund_paise bigint not null default 0,
  linked_transaction_id uuid references public.transactions(id) on delete set null,
  attachment_path text,
  visibility public.visibility_mode not null default 'shared_summary',
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_train_tickets_updated_at
  before update on public.train_tickets
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 7. Private Attachments Metadata & Storage Bucket
-- ---------------------------------------------------------------------------
create table if not exists public.attachments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  entity_type text not null,
  entity_id uuid not null,
  storage_path text not null,
  file_name text not null,
  mime_type text not null,
  size_bytes integer not null check (size_bytes > 0 and size_bytes <= 10485760),
  visibility public.visibility_mode not null default 'private',
  created_at timestamptz not null default now()
);

insert into storage.buckets (id, name, public)
values ('duoledger-attachments', 'duoledger-attachments', false)
on conflict (id) do nothing;

-- Storage RLS: users can upload/read/delete inside their own user_id folder
create policy "attachments_bucket_select_own"
  on storage.objects for select
  using (
    bucket_id = 'duoledger-attachments'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "attachments_bucket_insert_own"
  on storage.objects for insert
  with check (
    bucket_id = 'duoledger-attachments'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "attachments_bucket_delete_own"
  on storage.objects for delete
  using (
    bucket_id = 'duoledger-attachments'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- ---------------------------------------------------------------------------
-- 8. Row Level Security (RLS) Policies
-- ---------------------------------------------------------------------------
alter table public.budgets enable row level security;
alter table public.parental_allowances enable row level security;
alter table public.parental_funding_deposits enable row level security;
alter table public.recurring_payments enable row level security;
alter table public.recurring_payment_logs enable row level security;
alter table public.orders enable row level security;
alter table public.train_tickets enable row level security;
alter table public.attachments enable row level security;

create policy "budgets_select_authorized" on public.budgets for select
  using (owner_id = auth.uid() or (visibility <> 'private' and public.is_workspace_member(workspace_id)));
create policy "budgets_modify_own" on public.budgets for all
  using (owner_id = auth.uid()) with check (owner_id = auth.uid() and public.is_workspace_member(workspace_id));

create policy "allowances_select_authorized" on public.parental_allowances for select
  using (owner_id = auth.uid() or (visibility <> 'private' and public.is_workspace_member(workspace_id)));
create policy "allowances_modify_own" on public.parental_allowances for all
  using (owner_id = auth.uid()) with check (owner_id = auth.uid() and public.is_workspace_member(workspace_id));

create policy "deposits_select_authorized" on public.parental_funding_deposits for select
  using (owner_id = auth.uid() or (visibility <> 'private' and public.is_workspace_member(workspace_id)));
create policy "deposits_modify_own" on public.parental_funding_deposits for all
  using (owner_id = auth.uid()) with check (owner_id = auth.uid() and public.is_workspace_member(workspace_id));

create policy "recurring_select_authorized" on public.recurring_payments for select
  using (owner_id = auth.uid() or (is_shared and visibility <> 'private' and public.is_workspace_member(workspace_id)));
create policy "recurring_modify_own" on public.recurring_payments for all
  using (owner_id = auth.uid()) with check (owner_id = auth.uid() and public.is_workspace_member(workspace_id));

create policy "recurring_logs_own" on public.recurring_payment_logs for all
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());

create policy "orders_select_authorized" on public.orders for select
  using (created_by = auth.uid() or payer_id = auth.uid() or (visibility <> 'private' and public.is_workspace_member(workspace_id)));
create policy "orders_modify_own" on public.orders for all
  using (created_by = auth.uid()) with check (created_by = auth.uid() and public.is_workspace_member(workspace_id));

create policy "tickets_select_authorized" on public.train_tickets for select
  using (created_by = auth.uid() or (visibility <> 'private' and public.is_workspace_member(workspace_id)));
create policy "tickets_modify_own" on public.train_tickets for all
  using (created_by = auth.uid()) with check (created_by = auth.uid() and public.is_workspace_member(workspace_id));

create policy "attachments_select_authorized" on public.attachments for select
  using (owner_id = auth.uid() or (visibility <> 'private' and public.is_workspace_member(workspace_id)));
create policy "attachments_modify_own" on public.attachments for all
  using (owner_id = auth.uid()) with check (owner_id = auth.uid() and public.is_workspace_member(workspace_id));
